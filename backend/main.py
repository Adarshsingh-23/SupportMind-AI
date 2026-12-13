
from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

# Request Model
class ChatRequest(BaseModel):
    message: str

# FastAPI Application
app = FastAPI(
    title="SupportMind AI",
    description="AI-powered customer support assistant",
    version="0.1.0"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# Chatbot Response Logic
def generate_reply(message: str):
    message = message.lower()

    if "hyy" in message or "hi" in message:
        return "Good day! Welcome to SupportMind AI."

    elif "password" in message:
        return "You can reset your password using the Forgot Password option."

    elif "refund" in message:
        return "Please share your order details to help with your refund."

    elif "order" in message:
        return "Please provide your order ID so we can check your order."

    else:
        return "Thanks for contacting SupportMind AI. How can I assist you?"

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
    return {
        "status": "healthy"
    }

# Chat API
@app.post("/chat")
def chat(request: ChatRequest):
    return {
        "user_message": request.message,
        "reply": generate_reply(request.message),
        "status": "success"
    }
