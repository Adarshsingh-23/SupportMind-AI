# SupportMind AI 🤖

SupportMind AI is a project I'm building to make customer support easier and more efficient. The goal is to create an AI-powered assistant that can understand customer questions and provide helpful, relevant responses.

I'm building it step by step, starting with the backend and gradually adding AI capabilities.

## 🎯 Project Goal

The main goal is to build a customer support assistant that can:

- Understand customer queries.
- Provide useful and relevant answers.
- Find information from a knowledge base.
- Maintain conversation context.
- Make customer support faster and easier.

## 🛠️ Tech Stack

**Currently using:**
- Python
- FastAPI
- Uvicorn

**Planned technologies:**
- React.js
- Large Language Models (LLMs)
- Retrieval-Augmented Generation (RAG)
- Vector Database

## 📁 Project Structure

```text
supportmind-ai/
│
├── backend/
│   ├── main.py
│   └── requirements.txt
│
├── frontend/
│
├── docs/
│   └── project-overview.md
│
├── .gitignore
└── README.md
```

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Adarshsingh-23/SupportMind-AI.git
cd SupportMind-AI
```

### 2. Create a virtual environment

```bash
python -m venv .venv
```

### 3. Activate the environment

**Windows PowerShell:**

```powershell
.venv\Scripts\Activate.ps1
```

### 4. Install dependencies

```bash
pip install -r backend/requirements.txt
```

### 5. Run the backend

```bash
uvicorn backend.main:app --reload
```

The API will be available at:

`http://127.0.0.1:8000`

API documentation:

`http://127.0.0.1:8000/docs`

## 📌 Current Progress

- [x] Project structure created
- [x] Python virtual environment configured
- [x] FastAPI installed
- [x] Basic backend API created
- [x] Home and health endpoints added
- [ ] React frontend
- [ ] LLM integration
- [ ] RAG implementation
- [ ] Knowledge base integration
- [ ] Conversation history

## 📅 Development Approach

I'm developing SupportMind AI step by step, focusing on understanding each technology while building a practical project.

I'll keep updating this repository as new features are implemented.

## 👨‍💻 Developer

**Adarsh Singh**

GitHub: [@Adarshsingh-23](https://github.com/Adarshsingh-23)

---

*This project is currently under development. More features will be added as development progresses.*