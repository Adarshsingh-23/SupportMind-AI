# SupportMind AI

SupportMind AI is a customer-support chat interface prototype with a small FastAPI service. The frontend currently demonstrates the chat experience with local, simulated replies; it is **not yet connected to an AI model or the backend**.

## What is implemented

- React and Vite chat interface with suggested support topics and a responsive layout.
- Local in-memory message state for the current browser session.
- FastAPI welcome, health, and `POST /chat` endpoints. The chat route selects canned replies with basic keyword matching.
- Interactive API documentation at `/docs`.

LLM responses, a knowledge base, conversation persistence, and frontend-to-backend integration are not implemented yet. The chat endpoint is rule-based, not an AI model.

## Project structure

```text
backend/
  __init__.py             Marks backend as a Python package
  main.py                 FastAPI app, keyword-based replies, and endpoints
  requirements.txt        Python backend dependencies
frontend/
  index.html              Vite HTML entry point
  package.json            Frontend scripts and dependencies
  src/
    main.jsx              React entry point
    App.jsx               Chat interface and local state
    App.css               Chat layout and component styles
    index.css             Global styles
.gitignore                Generated and local-only files to ignore
README.md                 Project setup and status
```

## Run locally

### Backend

From the repository root, create and activate a virtual environment, then install the backend dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
uvicorn backend.main:app --reload
```

The API runs at `http://127.0.0.1:8000`. Open `http://127.0.0.1:8000/docs` for the interactive API docs.

### Frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite. The frontend currently runs independently from the backend.

## Developer

Adarsh Singh · [@Adarshsingh-23](https://github.com/Adarshsingh-23)