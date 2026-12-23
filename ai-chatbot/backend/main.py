"""FastAPI backend server for the AI Chatbot Website."""

from __future__ import annotations

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from ai_service import active_provider, generate_ai_reply
from database import db

app = FastAPI(title="AI Chatbot API", version="1.0.0")

# Allow the React development server to call this backend.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CreateConversationRequest(BaseModel):
    title: str = Field(default="New Chat", max_length=120)


class ChatRequest(BaseModel):
    conversation_id: str | None = None
    message: str = Field(..., min_length=1, max_length=4000)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {
        "status": "ok",
        "database": db.mode,
        "ai_provider": active_provider(),
    }


@app.get("/api/conversations")
def list_conversations() -> list[dict]:
    return db.list_conversations()


@app.post("/api/conversations")
def create_conversation(payload: CreateConversationRequest | None = None) -> dict:
    title = payload.title if payload else "New Chat"
    return db.create_conversation(title=title)


@app.get("/api/conversations/{conversation_id}")
def get_conversation(conversation_id: str) -> dict:
    conv = db.get_conversation(conversation_id)
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


@app.delete("/api/conversations/{conversation_id}")
def delete_conversation(conversation_id: str) -> dict[str, bool]:
    deleted = db.delete_conversation(conversation_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return {"deleted": True}


@app.post("/api/chat")
async def chat(payload: ChatRequest) -> dict:
    user_text = payload.message.strip()
    if not user_text:
        raise HTTPException(status_code=400, detail="Message cannot be empty")

    conv_id = payload.conversation_id
    if conv_id:
        conv = db.get_conversation(conv_id)
        if conv is None:
            raise HTTPException(status_code=404, detail="Conversation not found")
    else:
        title = user_text[:40] + ("..." if len(user_text) > 40 else "")
        conv = db.create_conversation(title=title)
        conv_id = conv["id"]
        conv["messages"] = []

    history = conv.get("messages", [])
    if conv.get("title") == "New Chat" and len(history) == 0:
        new_title = user_text[:40] + ("..." if len(user_text) > 40 else "")
        db.update_title(conv_id, new_title)

    user_msg = db.add_message(conv_id, "user", user_text)

    try:
        reply_text, provider = await generate_ai_reply(history, user_text)
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"AI provider error ({exc.response.status_code}). Check your API key and quota.",
        ) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"AI service failed: {exc}") from exc

    assistant_msg = db.add_message(conv_id, "assistant", reply_text)

    return {
        "conversation_id": conv_id,
        "provider": provider,
        "user_message": user_msg,
        "assistant_message": assistant_msg,
    }
