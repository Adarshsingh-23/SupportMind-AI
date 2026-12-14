# SupportMind AI

SupportMind AI is a full-stack customer-support chat assistant built with **React + Vite** and **FastAPI**, powered by the **Google Gemini Interactions API** (`google-genai`).

## What is implemented

- **Authentication (Sign Up / Log In / Log Out):** SQLite-backed user accounts (`POST /auth/signup`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`) with salted `scrypt` password hashing and Bearer session tokens protecting `/chat` and `/chat/stream`.
- **Real-Time Streaming Chat (`POST /chat/stream` & `POST /chat`):** Connects to `gemini-4-hydrogen` via the official `google-genai` Interactions API with a warm, human-like support persona (`Riya`) personalized with the user's name.
- **Multi-Turn Conversation Memory:** Sends prior conversation turns (`history`) so the assistant remembers earlier messages in the thread.
- **Topic-Aware Support Context:** Allows selecting a support topic (`Account help`, `Billing & payments`, `Order update`, `Password reset`, `General support`) and passes it to the backend.
- **Polished Chat UX:** Animated typing dots, message timestamps, Markdown rendering (`react-markdown`), Copy/Retry actions, sidebar chat search, and Light/Dark mode toggle.
- **Saved Recent Chats:** Persists recent conversations in browser `localStorage` with one-click switching and deletion.
- **Interactive API Docs:** Available at `/docs` (`GET /`, `GET /health`, `POST /chat`).

## Project structure

```text
backend/
  __init__.py             Marks backend as a Python package
  .env                    Local environment file containing GEMINI_API_KEY (gitignored)
  auth.py                 SQLite user accounts, password hashing, and session tokens
  main.py                 FastAPI app, auth routes, Gemini Interactions chat, and health endpoints
  requirements.txt        Python backend dependencies
frontend/
  index.html              Vite HTML entry point
  package.json            Frontend scripts and dependencies
  src/
    main.jsx              React entry point
    AuthScreen.jsx        Login and sign-up screen
    App.jsx               Auth gate, chat interface, Markdown rendering, and localStorage history
    App.css               Auth, chat layout, and component styles
    index.css             Global styles
.gitignore                Generated and local-only files to ignore
README.md                 Project setup and documentation
```

## Run locally

### 1. Configure Gemini API Key

Create `backend/.env` and add your API key from [Google AI Studio](https://aistudio.google.com/):

```env
GEMINI_API_KEY=your_api_key_here
```

### 2. Backend

From the repository root, create and activate a virtual environment, install dependencies, and start FastAPI:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
uvicorn backend.main:app --reload
```

The API runs at `http://127.0.0.1:8000`. Open `http://127.0.0.1:8000/docs` for the interactive API docs.

### 3. Frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

## Developer

Adarsh Singh · [@Adarshsingh-23](https://github.com/Adarshsingh-23)
