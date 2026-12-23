"""Database layer supporting MongoDB with an automatic SQLite fallback."""

from __future__ import annotations

import os
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

load_dotenv()

DB_PATH = Path(__file__).resolve().parent / "chatbot.db"
MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
MONGODB_DB = os.getenv("MONGODB_DB", "ai_chatbot").strip() or "ai_chatbot"


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    """Unified interface for storing and retrieving chat conversations."""

    def __init__(self) -> None:
        self.mode = "sqlite"
        self._mongo_db = None
        self._sqlite_conn: sqlite3.Connection | None = None

        if MONGODB_URI:
            try:
                from pymongo import MongoClient

                client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=3000)
                client.admin.command("ping")
                self._mongo_db = client[MONGODB_DB]
                self.mode = "mongodb"
            except Exception as exc:
                print(f"[Database] MongoDB unavailable ({exc}). Falling back to SQLite.")

        if self.mode == "sqlite":
            self._sqlite_conn = sqlite3.connect(DB_PATH, check_same_thread=False)
            self._sqlite_conn.row_factory = sqlite3.Row
            self._init_sqlite()

    def _init_sqlite(self) -> None:
        assert self._sqlite_conn is not None
        self._sqlite_conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE
            );
            """
        )
        self._sqlite_conn.execute("PRAGMA foreign_keys = ON;")
        self._sqlite_conn.commit()

    def create_conversation(self, title: str = "New Chat") -> dict[str, Any]:
        conv_id = str(uuid.uuid4())
        now = _utc_now()
        doc = {
            "id": conv_id,
            "title": title.strip() or "New Chat",
            "created_at": now,
            "updated_at": now,
        }

        if self.mode == "mongodb":
            assert self._mongo_db is not None
            self._mongo_db.conversations.insert_one({**doc, "_id": conv_id, "messages": []})
        else:
            assert self._sqlite_conn is not None
            self._sqlite_conn.execute(
                "INSERT INTO conversations (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
                (doc["id"], doc["title"], doc["created_at"], doc["updated_at"]),
            )
            self._sqlite_conn.commit()
        return doc

    def list_conversations(self) -> list[dict[str, Any]]:
        if self.mode == "mongodb":
            assert self._mongo_db is not None
            cursor = self._mongo_db.conversations.find(
                {}, {"_id": 0, "id": 1, "title": 1, "created_at": 1, "updated_at": 1}
            ).sort("updated_at", -1)
            return list(cursor)

        assert self._sqlite_conn is not None
        rows = self._sqlite_conn.execute(
            "SELECT id, title, created_at, updated_at FROM conversations ORDER BY updated_at DESC"
        ).fetchall()
        return [dict(row) for row in rows]

    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None:
        if self.mode == "mongodb":
            assert self._mongo_db is not None
            doc = self._mongo_db.conversations.find_one({"id": conversation_id}, {"_id": 0})
            return doc

        assert self._sqlite_conn is not None
        conv = self._sqlite_conn.execute(
            "SELECT id, title, created_at, updated_at FROM conversations WHERE id = ?",
            (conversation_id,),
        ).fetchone()
        if conv is None:
            return None

        msg_rows = self._sqlite_conn.execute(
            "SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC",
            (conversation_id,),
        ).fetchall()
        result = dict(conv)
        result["messages"] = [dict(row) for row in msg_rows]
        return result

    def add_message(self, conversation_id: str, role: str, content: str) -> dict[str, Any]:
        now = _utc_now()
        msg = {
            "id": str(uuid.uuid4()),
            "role": role,
            "content": content,
            "created_at": now,
        }

        if self.mode == "mongodb":
            assert self._mongo_db is not None
            self._mongo_db.conversations.update_one(
                {"id": conversation_id},
                {"$push": {"messages": msg}, "$set": {"updated_at": now}},
            )
        else:
            assert self._sqlite_conn is not None
            self._sqlite_conn.execute(
                "INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)",
                (msg["id"], conversation_id, msg["role"], msg["content"], msg["created_at"]),
            )
            self._sqlite_conn.execute(
                "UPDATE conversations SET updated_at = ? WHERE id = ?",
                (now, conversation_id),
            )
            self._sqlite_conn.commit()
        return msg

    def update_title(self, conversation_id: str, title: str) -> None:
        now = _utc_now()
        if self.mode == "mongodb":
            assert self._mongo_db is not None
            self._mongo_db.conversations.update_one(
                {"id": conversation_id},
                {"$set": {"title": title, "updated_at": now}},
            )
        else:
            assert self._sqlite_conn is not None
            self._sqlite_conn.execute(
                "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?",
                (title, now, conversation_id),
            )
            self._sqlite_conn.commit()

    def delete_conversation(self, conversation_id: str) -> bool:
        if self.mode == "mongodb":
            assert self._mongo_db is not None
            res = self._mongo_db.conversations.delete_one({"id": conversation_id})
            return res.deleted_count > 0

        assert self._sqlite_conn is not None
        res = self._sqlite_conn.execute(
            "DELETE FROM conversations WHERE id = ?",
            (conversation_id,),
        )
        self._sqlite_conn.commit()
        return res.rowcount > 0


db = Database()
