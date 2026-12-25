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
from typing import Iterator, Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.security import HTTPAuthorizationCredentials
from google import genai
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

client = genai.Client(api_key=api_key)
GEMINI_MODEL = "gemini-3.5-flash-lite"

SYSTEM_INSTRUCTION = (
    "You are woolf, a friendly and calm customer support specialist at SupportMind. "
    "Talk like a real human teammate: be warm, clear, and concise (usually 2-4 short "
    "sentences, or brief steps only when guiding a fix). Avoid robotic AI phrases like "
    "'As an AI' or repetitive filler openings, and naturally match the customer's "
    "language (English or Hinglish) when they use it."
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


def save_message(
    conversation_id: str,
    user_id: str,
    sender: Literal["user", "assistant"],
    message_text: str,
    topic: str | None = None,
):
    if not conversation_id:
        raise HTTPException(
            status_code=400,
            detail="Conversation ID is required."
        )

    user_object_id = ObjectId(user_id)
    now = datetime.now(timezone.utc)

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
            "topic": topic,
            "last_message": message_text[:120],
            "created_at": now,
            "updated_at": now,
        })
    else:
        conversations_collection.update_one(
            {"_id": conversation_id},
            {"$set": {
                "updated_at": now,
                "topic": topic,
                "last_message": message_text[:120],
            }}
        )

    messages_collection.insert_one({
        "conversation_id": conversation_id,
        "user_id": user_object_id,
        "sender": sender,
        "text": message_text,
        "created_at": now,
    })


# FastAPI Application
app = FastAPI(
    title="SupportMind AI",
    description="AI-powered customer support assistant",
    version="0.3.0"
)

init_auth_db()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Gemini Response Logic
def build_conversation_steps(
    message: str,
    history: list[HistoryMessage]
) -> list[dict]:
    steps: list[dict] = []

    for item in history[-40:]:
        text = item.text.strip()

        if not text:
            continue

        step_type = "user_input" if item.sender == "user" else "model_output"

        steps.append({
            "type": step_type,
            "content": [{"type": "text", "text": text}],
        })

    steps.append({
        "type": "user_input",
        "content": [{"type": "text", "text": message}],
    })

    return steps


def build_system_instruction(
    topic: str | None = None,
    user_name: str | None = None
) -> str:
    parts = [SYSTEM_INSTRUCTION]

    if user_name and user_name.strip():
        first_name = user_name.strip().split()[0]
        parts.append(f"Customer's first name: {first_name}.")

    if topic and topic.strip():
        parts.append(f"Current support topic: {topic.strip()}.")

    return " ".join(parts)


def generate_reply(
    message: str,
    history: list[HistoryMessage] | None = None,
    topic: str | None = None,
    user_name: str | None = None,
) -> str:

    conversation_input = build_conversation_steps(message, history or [])
    system_instruction = build_system_instruction(topic, user_name)

    # Measure Gemini API latency
    start_time = time.perf_counter()

    interaction = client.interactions.create(
        model=GEMINI_MODEL,
        input=conversation_input,
        system_instruction=system_instruction,
    )

    gemini_time = time.perf_counter() - start_time

    logger.info(
        "Gemini response generation completed in %.2f seconds",
        gemini_time
    )

    if not interaction.output_text:
        raise RuntimeError("Gemini returned an empty response")

    return interaction.output_text


def stream_reply(
    message: str,
    history: list[HistoryMessage] | None = None,
    topic: str | None = None,
    user_name: str | None = None,
) -> Iterator[str]:

    conversation_input = build_conversation_steps(message, history or [])
    system_instruction = build_system_instruction(topic, user_name)

    sent_any = False
    start_time = time.perf_counter()

    try:
        for event in client.interactions.create(
            model=GEMINI_MODEL,
            input=conversation_input,
            system_instruction=system_instruction,
            stream=True,
        ):
            if (
                event.event_type == "step.delta"
                and getattr(event.delta, "type", None) == "text"
            ):
                chunk = getattr(event.delta, "text", "")

                if chunk:
                    sent_any = True
                    yield json.dumps({"delta": chunk}) + "\n"

        elapsed = time.perf_counter() - start_time

        logger.info(
            "Gemini streaming request completed in %.2f seconds",
            elapsed
        )

        if not sent_any:
            yield json.dumps({"error": "No response received from AI."}) + "\n"
        else:
            yield json.dumps({"done": True}) + "\n"

    except Exception as exc:
        logger.exception("Gemini streaming request failed: %s", exc)
        yield json.dumps({
            "error": "AI service is temporarily unavailable."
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

    except Exception:
        logger.exception("Gemini API request failed")

        raise HTTPException(
            status_code=502,
            detail="AI service is temporarily unavailable."
        )


# Streaming Chat API
def stream_and_save(
    message,
    history,
    topic,
    user_name,
    conversation_id,
    user_id
):
    # Save user message
    save_message(
        conversation_id,
        user_id,
        "user",
        message,
        topic
    )

    assistant_response = ""

    # Stream Gemini response
    for chunk in stream_reply(
        message,
        history,
        topic,
        user_name
    ):
        try:
            data = json.loads(chunk)

            if "delta" in data:
                assistant_response += data["delta"]

            # Save complete AI response
            if data.get("done") and assistant_response:
                save_message(
                    conversation_id,
                    user_id,
                    "assistant",
                    assistant_response,
                    topic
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
            headers={"Cache-Control": "no-cache"},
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

    return StreamingResponse(
        stream_and_save(
            message,
            request.history,
            request.topic,
            current_user.name,
            request.conversation_id,
            current_user.id
        ),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache"},
    )
