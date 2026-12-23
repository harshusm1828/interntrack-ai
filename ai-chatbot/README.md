# NovaChat AI — Full-Stack AI Chatbot Website

A full-stack AI Chatbot web application built with **React + Vite** (Frontend), **Python + FastAPI** (Backend), **OpenAI / Gemini API** (AI Integration with Demo Mode fallback), and **MongoDB / SQLite** (Chat History Database).

## Folder Structure

```text
ai-chatbot/
├── backend/
│   ├── ai_service.py      # OpenAI, Gemini, and Demo Mode integration
│   ├── database.py        # MongoDB with automatic SQLite fallback
│   ├── main.py            # FastAPI server & REST API endpoints
│   ├── requirements.txt   # Python dependencies
│   └── .env.example       # Environment variable template
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js     # Proxies /api requests to FastAPI on port 8000
    └── src/
        ├── App.jsx
        ├── api.js
        ├── index.css
        └── components/
            ├── MessageBubble.jsx
            └── Sidebar.jsx
```

## Quick Start

### 1. Start the Backend (FastAPI)
```powershell
cd "C:\Users\Harshith\Downloads\mini project\ai-chatbot\backend"
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

### 2. Start the Frontend (React + Vite)
```powershell
cd "C:\Users\Harshith\Downloads\mini project\ai-chatbot\frontend"
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173` in your browser!
