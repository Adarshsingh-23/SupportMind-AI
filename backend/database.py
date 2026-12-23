import os
from pathlib import Path
import certifi
from dotenv import load_dotenv
from pymongo import MongoClient

BASE_DIR = Path(__file__).resolve().parent

load_dotenv(BASE_DIR / ".env", override=True)

MONGODB_URL = os.getenv("MONGODB_URL")
DATABASE_NAME = os.getenv("DATABASE_NAME")

if not MONGODB_URL:
    raise ValueError("MONGODB_URL not found in .env")

client = MongoClient(
    MONGODB_URL,
    tlsCAFile=certifi.where(),
    serverSelectionTimeoutMS=10000,
)

db = client[DATABASE_NAME]

users_collection = db["users"]
sessions_collection = db["sessions"]
conversations_collection = db["conversations"]
messages_collection = db["messages"]