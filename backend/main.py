from datetime import datetime, timezone
from bson import ObjectId

try:
    from backend.database import conversations_collection, messages_collection
except ImportError:
    from database import conversations_collection, messages_collection

import json
import logging
import os
import time
from pathlib import Path
from typing import Any, Iterator, Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from google import genai
from google.genai import errors as genai_errors
from pydantic import BaseModel, Field

try:
    from backend.auth import (
        LoginRequest,
        SignupRequest,
        UserOut,
        bearer_scheme,
        get_current_user,
        init_auth_db,
        login_user,
        revoke_session,
        signup_user,
    )
except ImportError:
    from auth import (
        LoginRequest,
        SignupRequest,
        UserOut,
        bearer_scheme,
        get_current_user,
        init_auth_db,
        login_user,
        revoke_session,
        signup_user,
    )

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Load environment variables
load_dotenv(Path(__file__).resolve().with_name(".env"))
load_dotenv()

# Gemini client
api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise RuntimeError("GEMINI_API_KEY missing from .env")

client = genai.Client(
    api_key=api_key,
    http_options={"timeout": 60_000},
)
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
DEFAULT_THINKING_LEVEL = (
    "minimal"
    if any(tag in GEMINI_MODEL for tag in ("3.5-flash-lite", "3.1-flash-lite", "3.6-flash"))
    else "low"
)
DEFAULT_GENERATION_CONFIG: dict[str, Any] = {
    "thinking_level": DEFAULT_THINKING_LEVEL,
    "max_output_tokens": 1024,
}
MAX_MESSAGE_CHARS = 4000
MAX_HISTORY_MESSAGES = 30
MAX_HISTORY_CHARS = 24000

TOPIC_GUIDANCE: dict[str, str] = {
    "Account help": "Focus on account access, profile settings, and verification steps.",
    "Billing & payments": "Focus on invoices, charges, refunds, and subscription plans without inventing billing records.",
    "Order update": "Ask for the order ID if missing and explain tracking or delivery status checks clearly.",
    "Password reset": "Guide the customer safely through password reset and account recovery steps.",
    "General support": "Identify the customer's exact goal quickly and provide clear next steps.",
}

SYSTEM_INSTRUCTION = (
    "You are woolf, a friendly, calm, and knowledgeable customer support specialist at SupportMind. "
    "Respond like a real human teammate: be empathetic, clear, and concise (2-4 sentences for simple answers, "
    "or short numbered steps when guiding troubleshooting). Ask 1-2 targeted clarifying questions if essential "
    "details (such as an order ID or specific error message) are missing. Never invent account records, refund "
    "confirmations, or order statuses—clearly state what the customer should check or share next. Avoid robotic "
    "filler like 'As an AI', and naturally match the customer's language (English or Hinglish) when they use it."
)


# Request Models
class HistoryMessage(BaseModel):
    sender: Literal["user", "assistant"]
    text: str


class ChatRequest(BaseModel):
    message: str
    history: list[HistoryMessage] = Field(default_factory=list)
    topic: str | None = None
    conversation_id: str | None = None
    is_retry: bool = False


def init_chat_db() -> None:
    """Create indexes required for fast conversation and message history lookups."""
    conversations_collection.create_index([("user_id", 1), ("updated_at", -1)])
    messages_collection.create_index(
        [("conversation_id", 1), ("user_id", 1), ("created_at", 1)]
    )


def save_message(
    conversation_id: str,
    user_id: str,
    sender: Literal["user", "assistant"],
    message_text: str,
    topic: str | None = None,
    dedupe_retry: bool = False,
):
    if not conversation_id:
        raise HTTPException(
            status_code=400,
            detail="Conversation ID is required."
        )

    user_object_id = ObjectId(user_id)
    now = datetime.now(timezone.utc)
    clean_topic = topic.strip() if topic and topic.strip() else None

    conversation = conversations_collection.find_one(
        {"_id": conversation_id}
    )

    if conversation and conversation.get("user_id") != user_object_id:
        raise HTTPException(
            status_code=403,
            detail="You cannot access this conversation."
        )

    if not conversation:
        conversations_collection.insert_one({
            "_id": conversation_id,
            "user_id": user_object_id,
            "title": message_text[:60] if sender == "user" else "New Chat",
            "topic": clean_topic,
            "last_message": message_text[:120],
            "created_at": now,
            "updated_at": now,
        })
    else:
        update_fields: dict[str, Any] = {
            "updated_at": now,
            "last_message": message_text[:120],
        }
        if clean_topic:
            update_fields["topic"] = clean_topic
        conversations_collection.update_one(
            {"_id": conversation_id},
            {"$set": update_fields}
        )

    if dedupe_retry and sender == "user":
        latest_message = messages_collection.find_one(
            {"conversation_id": conversation_id, "user_id": user_object_id},
            sort=[("created_at", -1)],
        )
        if (
            latest_message
            and latest_message.get("sender") == "user"
            and latest_message.get("text", "").strip() == message_text
        ):
            return

    messages_collection.insert_one({
        "conversation_id": conversation_id,
        "user_id": user_object_id,
        "sender": sender,
        "text": message_text,
        "created_at": now,
    })


def update_conversation_interaction(
    conversation_id: str,
    user_id: str,
    interaction_id: str | None,
) -> None:
    if not conversation_id:
        return

    user_object_id = ObjectId(user_id)
    if interaction_id:
        conversations_collection.update_one(
            {"_id": conversation_id, "user_id": user_object_id},
            {"$set": {"last_interaction_id": interaction_id}},
        )
    else:
        conversations_collection.update_one(
            {"_id": conversation_id, "user_id": user_object_id},
            {"$unset": {"last_interaction_id": ""}},
        )


def load_authoritative_history(
    conversation_id: str,
    user_id: str,
    pending_message: str | None = None,
    is_retry: bool = False,
) -> list[HistoryMessage]:
    user_object_id = ObjectId(user_id)
    cursor = messages_collection.find(
        {"conversation_id": conversation_id, "user_id": user_object_id}
    ).sort("created_at", 1)

    loaded: list[HistoryMessage] = []
    for doc in cursor:
        sender = doc.get("sender")
        text = (doc.get("text") or "").strip()
        if sender in ("user", "assistant") and text:
            loaded.append(HistoryMessage(sender=sender, text=text))

    if (
        loaded
        and loaded[-1].sender == "user"
        and (is_retry or (pending_message and loaded[-1].text == pending_message))
    ):
        loaded.pop()

    return loaded


# FastAPI Application
app = FastAPI(
    title="SupportMind AI",
    description="AI-powered customer support assistant",
    version="0.4.0"
)

init_auth_db()
init_chat_db()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Gemini Response Logic
def trim_history(history: list[HistoryMessage]) -> tuple[list[HistoryMessage], int]:
    """Keep the most recent conversation turns within count and character budgets."""
    cleaned = [
        HistoryMessage(sender=item.sender, text=item.text.strip())
        for item in history
        if item.text and item.text.strip()
    ]

    kept: list[HistoryMessage] = []
    total_chars = 0

    for item in reversed(cleaned):
        if len(kept) >= MAX_HISTORY_MESSAGES:
            break
        item_len = len(item.text)
        if kept and total_chars + item_len > MAX_HISTORY_CHARS:
            break
        kept.append(item)
        total_chars += item_len

    kept.reverse()
    omitted_count = len(cleaned) - len(kept)
    return kept, omitted_count


def build_conversation_steps(
    message: str,
    history: list[HistoryMessage]
) -> tuple[list[dict[str, Any]], int]:
    kept_history, omitted_count = trim_history(history)
    steps: list[dict[str, Any]] = []

    for item in kept_history:
        step_type = "user_input" if item.sender == "user" else "model_output"
        steps.append({
            "type": step_type,
            "content": [{"type": "text", "text": item.text}],
        })

    steps.append({
        "type": "user_input",
        "content": [{"type": "text", "text": message}],
    })

    return steps, omitted_count


def build_system_instruction(
    topic: str | None = None,
    user_name: str | None = None,
    omitted_turns: int = 0,
    conversation_title: str | None = None,
) -> str:
    parts = [SYSTEM_INSTRUCTION]

    if user_name and user_name.strip():
        first_name = user_name.strip().split()[0]
        parts.append(f"Customer's first name: {first_name}.")

    if topic and topic.strip():
        clean_topic = topic.strip()
        parts.append(f"Current support topic: {clean_topic}.")
        guidance = TOPIC_GUIDANCE.get(clean_topic)
        if guidance:
            parts.append(guidance)

    if conversation_title and conversation_title.strip():
        parts.append(f"Conversation subject: {conversation_title.strip()}.")

    if omitted_turns > 0:
        parts.append(
            f"Note: {omitted_turns} earlier messages were trimmed for brevity; "
            "rely on the active turns and ask if you need earlier details repeated."
        )

    return " ".join(parts)


def classify_gemini_error(exc: Exception) -> tuple[int, str, str]:
    """Map Gemini SDK and transport exceptions to HTTP status, code, and user message."""
    if isinstance(exc, genai_errors.APIError):
        code = getattr(exc, "code", None)
        if code in (401, 403):
            return (
                502,
                "auth_error",
                "AI service authentication failed. Please check the API configuration.",
            )
        if code == 429:
            return (
                429,
                "rate_limited",
                "AI service is receiving too many requests right now. Please wait a moment and try again.",
            )
        if code in (408, 504):
            return (
                504,
                "timeout",
                "The AI response took too long. Please try again.",
            )
        if code == 400:
            return (
                502,
                "invalid_request",
                "Unable to process this request right now. Please rephrase and try again.",
            )
        return (
            502,
            "service_unavailable",
            "AI service is temporarily unavailable. Please try again.",
        )

    msg = str(exc).lower()
    if isinstance(exc, TimeoutError) or "timeout" in msg or "timed out" in msg:
        return (
            504,
            "timeout",
            "The AI response timed out. Please try again.",
        )

    return (
        502,
        "service_unavailable",
        "AI service is temporarily unavailable. Please try again.",
    )


def generate_reply(
    message: str,
    history: list[HistoryMessage] | None = None,
    topic: str | None = None,
    user_name: str | None = None,
    previous_interaction_id: str | None = None,
    conversation_title: str | None = None,
) -> str:
    conversation_input, omitted_turns = build_conversation_steps(message, history or [])
    system_instruction = build_system_instruction(
        topic=topic,
        user_name=user_name,
        omitted_turns=omitted_turns if not previous_interaction_id else 0,
        conversation_title=conversation_title,
    )

    start_time = time.perf_counter()
    interaction = None

    if previous_interaction_id:
        try:
            interaction = client.interactions.create(
                model=GEMINI_MODEL,
                input=message,
                previous_interaction_id=previous_interaction_id,
                system_instruction=system_instruction,
                generation_config=DEFAULT_GENERATION_CONFIG,
            )
        except Exception as exc:
            logger.warning(
                "Stateful interaction %s failed (%s); falling back to full history.",
                previous_interaction_id,
                exc,
            )

    if interaction is None:
        interaction = client.interactions.create(
            model=GEMINI_MODEL,
            input=conversation_input,
            system_instruction=system_instruction,
            generation_config=DEFAULT_GENERATION_CONFIG,
        )

    gemini_time = time.perf_counter() - start_time
    logger.info("Gemini response generation completed in %.2f seconds", gemini_time)

    if not interaction.output_text:
        raise RuntimeError("Gemini returned an empty response")

    return interaction.output_text


def _stream_interaction_events(
    *,
    model_input: str | list[dict[str, Any]],
    system_instruction: str,
    previous_interaction_id: str | None = None,
):
    kwargs: dict[str, Any] = {
        "model": GEMINI_MODEL,
        "input": model_input,
        "system_instruction": system_instruction,
        "generation_config": DEFAULT_GENERATION_CONFIG,
        "stream": True,
    }
    if previous_interaction_id:
        kwargs["previous_interaction_id"] = previous_interaction_id

    return client.interactions.create(**kwargs)


def stream_reply(
    message: str,
    history: list[HistoryMessage] | None = None,
    topic: str | None = None,
    user_name: str | None = None,
    previous_interaction_id: str | None = None,
    conversation_title: str | None = None,
) -> Iterator[str]:
    conversation_input, omitted_turns = build_conversation_steps(message, history or [])
    system_instruction_stateful = build_system_instruction(
        topic=topic,
        user_name=user_name,
        omitted_turns=0,
        conversation_title=conversation_title,
    )
    system_instruction_full = build_system_instruction(
        topic=topic,
        user_name=user_name,
        omitted_turns=omitted_turns,
        conversation_title=conversation_title,
    )

    sent_any = False
    start_time = time.perf_counter()
    first_token_time: float | None = None
    interaction_id: str | None = None
    usage_summary: dict[str, Any] | None = None
    stream_error_message: str | None = None
    stream_error_code: str = "service_unavailable"

    def consume_stream(
        model_input: str | list[dict[str, Any]],
        sys_inst: str,
        prev_id: str | None = None,
    ):
        nonlocal sent_any, first_token_time, interaction_id, usage_summary
        nonlocal stream_error_message, stream_error_code

        for event in _stream_interaction_events(
            model_input=model_input,
            system_instruction=sys_inst,
            previous_interaction_id=prev_id,
        ):
            event_type = getattr(event, "event_type", None)

            if event_type == "interaction.created":
                created_interaction = getattr(event, "interaction", None)
                if created_interaction and getattr(created_interaction, "id", None):
                    interaction_id = created_interaction.id

            elif (
                event_type == "step.delta"
                and getattr(getattr(event, "delta", None), "type", None) == "text"
            ):
                chunk = getattr(event.delta, "text", "")
                if chunk:
                    if first_token_time is None:
                        first_token_time = time.perf_counter() - start_time
                    sent_any = True
                    yield json.dumps({"delta": chunk}) + "\n"

            elif event_type == "interaction.completed":
                completed = getattr(event, "interaction", None)
                if completed:
                    if getattr(completed, "id", None):
                        interaction_id = completed.id
                    usage = getattr(completed, "usage", None)
                    if usage is not None:
                        usage_summary = {
                            "input_tokens": getattr(usage, "total_input_tokens", None),
                            "output_tokens": getattr(usage, "total_output_tokens", None),
                            "total_tokens": getattr(usage, "total_tokens", None),
                        }

            elif event_type == "error":
                err_obj = getattr(event, "error", None)
                raw_msg = getattr(err_obj, "message", None) or "AI stream encountered an error."
                raw_code = getattr(err_obj, "code", None) or "stream_error"
                logger.error("Gemini stream error event (%s): %s", raw_code, raw_msg)
                stream_error_code = str(raw_code)
                if "rate" in raw_msg.lower() or "quota" in raw_msg.lower():
                    stream_error_message = (
                        "AI service is receiving too many requests right now. Please wait a moment and try again."
                    )
                    stream_error_code = "rate_limited"
                elif "deadline" in raw_msg.lower() or "timeout" in raw_msg.lower():
                    stream_error_message = "The AI response took too long. Please try again."
                    stream_error_code = "timeout"
                else:
                    stream_error_message = "AI service is temporarily unavailable. Please try again."

    try:
        used_fallback = False
        if previous_interaction_id:
            try:
                yield from consume_stream(
                    message,
                    system_instruction_stateful,
                    previous_interaction_id,
                )
            except Exception as exc:
                if sent_any:
                    raise
                logger.warning(
                    "Stateful stream %s failed before output (%s); falling back to history steps.",
                    previous_interaction_id,
                    exc,
                )
                used_fallback = True
                stream_error_message = None

        if not previous_interaction_id or used_fallback:
            yield from consume_stream(
                conversation_input,
                system_instruction_full,
                None,
            )

        elapsed = time.perf_counter() - start_time
        logger.info(
            "Gemini stream completed in %.2fs (ttft=%.2fs, tokens=%s)",
            elapsed,
            first_token_time or elapsed,
            usage_summary.get("total_tokens") if usage_summary else None,
        )

        if stream_error_message and not sent_any:
            yield json.dumps({
                "error": stream_error_message,
                "code": stream_error_code,
                "clear_interaction": bool(previous_interaction_id),
            }) + "\n"
            return

        if not sent_any:
            yield json.dumps({
                "error": "No response received from AI. Please try again.",
                "code": "empty_response",
            }) + "\n"
            return

        done_payload: dict[str, Any] = {"done": True}
        if interaction_id:
            done_payload["interaction_id"] = interaction_id
        if usage_summary:
            done_payload["usage"] = usage_summary
        yield json.dumps(done_payload) + "\n"

    except Exception as exc:
        logger.exception("Gemini streaming request failed: %s", exc)
        _, err_code, err_message = classify_gemini_error(exc)
        yield json.dumps({
            "error": err_message,
            "code": err_code,
            "clear_interaction": bool(previous_interaction_id),
        }) + "\n"


# Home API
@app.get("/")
def home():
    return {
        "message": "Welcome to SupportMind AI",
        "status": "running"
    }


# Health API
@app.get("/health")
def health():
    return {"status": "healthy"}


# Auth APIs
@app.post("/auth/signup")
def signup(payload: SignupRequest):
    return signup_user(payload)


@app.post("/auth/login")
def login(payload: LoginRequest):
    return login_user(payload)


@app.get("/auth/me")
def me(current_user: UserOut = Depends(get_current_user)):
    return {"user": current_user}


@app.post("/auth/logout")
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)
):
    if credentials and credentials.scheme.lower() == "bearer":
        revoke_session(credentials.credentials)

    return {"status": "logged_out"}


# Chat API
@app.post("/chat")
def chat(
    request: ChatRequest,
    current_user: UserOut = Depends(get_current_user)
):
    message = request.message.strip()

    if not message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty."
        )
    if len(message) > MAX_MESSAGE_CHARS:
        raise HTTPException(
            status_code=400,
            detail=f"Message is too long (maximum {MAX_MESSAGE_CHARS} characters)."
        )

    try:
        reply = generate_reply(
            message,
            request.history,
            request.topic,
            current_user.name
        )

        return {
            "user_message": message,
            "reply": reply,
            "user": current_user.name,
            "status": "success"
        }

    except Exception as exc:
        logger.exception("Gemini API request failed")
        status_code, _, detail = classify_gemini_error(exc)

        raise HTTPException(
            status_code=status_code,
            detail=detail,
        )


# Streaming Chat API
def stream_and_save(
    message: str,
    history: list[HistoryMessage],
    topic: str | None,
    user_name: str,
    conversation_id: str,
    user_id: str,
    previous_interaction_id: str | None = None,
    conversation_title: str | None = None,
    is_retry: bool = False,
):
    # Save user message (avoiding duplicate user rows on retry)
    save_message(
        conversation_id,
        user_id,
        "user",
        message,
        topic,
        dedupe_retry=is_retry,
    )

    assistant_response = ""
    saved_interaction_id: str | None = None

    # Stream Gemini response
    for chunk in stream_reply(
        message,
        history,
        topic,
        user_name,
        previous_interaction_id=previous_interaction_id,
        conversation_title=conversation_title,
    ):
        try:
            data = json.loads(chunk)

            if "delta" in data:
                assistant_response += data["delta"]

            if data.get("clear_interaction"):
                update_conversation_interaction(conversation_id, user_id, None)

            if data.get("done") and assistant_response:
                saved_interaction_id = data.get("interaction_id")
                save_message(
                    conversation_id,
                    user_id,
                    "assistant",
                    assistant_response,
                    topic
                )
                if saved_interaction_id:
                    update_conversation_interaction(
                        conversation_id,
                        user_id,
                        saved_interaction_id,
                    )

        except (json.JSONDecodeError, TypeError):
            pass

        yield chunk

@app.get("/conversations")
def get_conversations(
    current_user: UserOut = Depends(get_current_user)
):
    user_object_id = ObjectId(current_user.id)

    conversations = conversations_collection.find(
        {"user_id": user_object_id}
    ).sort("updated_at", -1)

    result = []

    for conversation in conversations:
        result.append({
            "_id": str(conversation["_id"]),
            "title": conversation.get("title", "New Chat"),
            "topic": conversation.get("topic"),
            "last_message": conversation.get("last_message", ""),
            "created_at": conversation.get("created_at"),
            "updated_at": conversation.get("updated_at"),
        })

    return result

@app.get("/conversations/{conversation_id}/messages")
def get_conversation_messages(
    conversation_id: str,
    current_user: UserOut = Depends(get_current_user)
):
    user_object_id = ObjectId(current_user.id)
    print("DEBUG USER ID:", user_object_id)
    print("DEBUG CONVERSATION ID:", conversation_id)

    conversation = conversations_collection.find_one({
        "_id": conversation_id,
        "user_id": user_object_id
    })

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found."
        )

    messages = messages_collection.find({
        "conversation_id": conversation_id,
        "user_id": user_object_id
    }).sort("created_at", 1)

    result = []

    for message in messages:
        result.append({
            "_id": str(message["_id"]),
            "sender": message.get("sender"),
            "text": message.get("text"),
            "created_at": message.get("created_at"),
        })

    return result



@app.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    current_user: UserOut = Depends(get_current_user)
):
    user_object_id = ObjectId(current_user.id)

    conversation = conversations_collection.find_one({
        "_id": conversation_id,
        "user_id": user_object_id
    })

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found."
        )

    messages_collection.delete_many({
        "conversation_id": conversation_id,
        "user_id": user_object_id
    })

    conversations_collection.delete_one({
        "_id": conversation_id,
        "user_id": user_object_id
    })

    return {
        "status": "deleted",
        "conversation_id": conversation_id
    }


@app.delete("/conversations")
def delete_all_conversations(
    current_user: UserOut = Depends(get_current_user)
):
    user_object_id = ObjectId(current_user.id)

    conversations_collection.delete_many({"user_id": user_object_id})
    messages_collection.delete_many({"user_id": user_object_id})

    return {"status": "cleared"}


@app.post("/chat/stream")
def chat_stream(
    request: ChatRequest,
    current_user: UserOut = Depends(get_current_user)
):
    message = request.message.strip()

    if not message:
        raise HTTPException(
            status_code=400,
            detail="Message cannot be empty."
        )
    if len(message) > MAX_MESSAGE_CHARS:
        raise HTTPException(
            status_code=400,
            detail=f"Message is too long (maximum {MAX_MESSAGE_CHARS} characters)."
        )

    stream_headers = {
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
    }

    # Keep existing streaming working until frontend sends conversation_id
    if not request.conversation_id:
        return StreamingResponse(
            stream_reply(
                message,
                request.history,
                request.topic,
                current_user.name
            ),
            media_type="application/x-ndjson",
            headers=stream_headers,
        )

    existing_conversation = conversations_collection.find_one(
        {"_id": request.conversation_id}
    )
    if (
        existing_conversation
        and existing_conversation.get("user_id") != ObjectId(current_user.id)
    ):
        raise HTTPException(
            status_code=403,
            detail="You cannot access this conversation."
        )

    authoritative_history = (
        load_authoritative_history(
            request.conversation_id,
            current_user.id,
            pending_message=message,
            is_retry=request.is_retry,
        )
        if existing_conversation
        else request.history
    )
    previous_interaction_id = (
        existing_conversation.get("last_interaction_id")
        if existing_conversation and not request.is_retry
        else None
    )
    conversation_title = (
        existing_conversation.get("title")
        if existing_conversation
        else None
    )

    return StreamingResponse(
        stream_and_save(
            message,
            authoritative_history,
            request.topic,
            current_user.name,
            request.conversation_id,
            current_user.id,
            previous_interaction_id=previous_interaction_id,
            conversation_title=conversation_title,
            is_retry=request.is_retry,
        ),
        media_type="application/x-ndjson",
        headers=stream_headers,
    )
