"""AI service supporting OpenAI, Google Gemini, and an offline Demo mode."""

from __future__ import annotations

import os
from typing import Any

import httpx
from dotenv import load_dotenv

load_dotenv()

SYSTEM_PROMPT = (
    "You are a helpful, clear, and friendly AI assistant built for a college "
    "Computer Science project. Give accurate, well-structured answers."
)


def active_provider() -> str:
    provider = os.getenv("AI_PROVIDER", "auto").strip().lower()
    has_openai = bool(os.getenv("OPENAI_API_KEY", "").strip())
    has_gemini = bool(os.getenv("GEMINI_API_KEY", "").strip())

    if provider == "openai" and has_openai:
        return "openai"
    if provider == "gemini" and has_gemini:
        return "gemini"
    if provider == "auto":
        if has_openai:
            return "openai"
        if has_gemini:
            return "gemini"
    return "demo"


async def generate_ai_reply(history: list[dict[str, Any]], user_message: str) -> tuple[str, str]:
    """Generate an AI response given conversation history and the latest user message."""
    provider = active_provider()

    if provider == "openai":
        reply = await _call_openai(history, user_message)
        return reply, "openai"

    if provider == "gemini":
        reply = await _call_gemini(history, user_message)
        return reply, "gemini"

    return _demo_reply(user_message), "demo"


async def _call_openai(history: list[dict[str, Any]], user_message: str) -> str:
    api_key = os.getenv("OPENAI_API_KEY", "").strip()
    model = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for msg in history[-12:]:
        messages.append({"role": msg["role"], "content": msg["content"]})
    messages.append({"role": "user", "content": user_message})

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={"model": model, "messages": messages, "temperature": 0.7},
        )
        response.raise_for_status()
        data = response.json()
        return data["choices"][0]["message"]["content"].strip()


async def _call_gemini(history: list[dict[str, Any]], user_message: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash"

    contents = []
    for msg in history[-12:]:
        role = "model" if msg["role"] == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": msg["content"]}]})
    contents.append({"role": "user", "parts": [{"text": user_message}]})

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.post(
            url,
            params={"key": api_key},
            json={
                "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                "contents": contents,
            },
        )
        response.raise_for_status()
        data = response.json()
        return data["candidates"][0]["content"]["parts"][0]["text"].strip()


def _demo_reply(user_message: str) -> str:
    text = user_message.lower().strip()

    if any(greet in text for greet in ("hello", "hi", "hey")):
        return (
            "Hello! I am running in **Demo Mode** right now because no `OPENAI_API_KEY` "
            "or `GEMINI_API_KEY` is set in `backend/.env`.\n\n"
            "Everything else—your React UI, FastAPI backend, and chat history database—is "
            "fully working! Ask me about how this app works, or add an API key to `.env` "
            "to connect a live LLM."
        )

    if "api" in text or "backend" in text:
        return (
            "Your message traveled from the **React frontend** to the **FastAPI backend** "
            "at `POST /api/chat`, was saved in the database, and returned as JSON.\n\n"
            "To enable real AI responses, copy `backend/.env.example` to `backend/.env` "
            "and paste your `OPENAI_API_KEY` or `GEMINI_API_KEY`."
        )

    if "database" in text or "mongodb" in text or "history" in text:
        return (
            "Every conversation and message is persisted in the backend database "
            "(MongoDB if `MONGODB_URI` is configured, or local SQLite `chatbot.db` by default). "
            "Try refreshing the page—your chat history will still be in the sidebar!"
        )

    return (
        f"You said: *\"{user_message}\"*\n\n"
        "*(Demo Mode)* Your full-stack pipeline is working end-to-end! "
        "Add `OPENAI_API_KEY` or `GEMINI_API_KEY` inside `backend/.env` and restart "
        "the backend to switch from Demo Mode to a live AI model."
    )
