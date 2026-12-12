
import { useState } from "react";
import {
  Bot,
  Send,
  Plus,
  MessageSquare,
  Settings,
  User,
  Sparkles,
  Menu,
  Trash2
} from "lucide-react";

import "./App.css";

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const handleSend = () => {
    const message = input.trim();

    if (!message) return;

    setMessages((prev) => [
      ...prev,
      {
        id: Date.now(),
        text: message,
        sender: "user",
      },
    ]);

    setInput("");
  };

  const handleNewChat = () => {
    setMessages([]);
    setInput("");
  };

  return (
    <div className="app">

      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? "" : "closed"}`}>
        <div className="logo">
          <div className="logo-icon">
            <Bot size={25} />
          </div>
          <span>SupportMind <b>AI</b></span>
        </div>

        <button className="new-chat" onClick={handleNewChat}>
          <Plus size={19} />
          New Chat
        </button>

        <div className="history">
          <p className="section-title">YOUR CONVERSATIONS</p>

          <div className="history-item">
            <MessageSquare size={17} />
            <span>Previous conversations</span>
          </div>
        </div>

        <div className="sidebar-bottom">
          <button className="settings">
            <Settings size={18} />
            Settings
          </button>

          <div className="profile">
            <div className="avatar">A</div>
            <div>
              <h4>My Account</h4>
              <p>Free Plan</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Chat */}
      <main className="main">

        <header className="topbar">
          <div className="topbar-left">
            <button
              className="menu-btn"
              onClick={() => setSidebarOpen(!sidebarOpen)}
            >
              <Menu size={21} />
            </button>

            <span>SupportMind AI</span>
          </div>

          <div className="status">
            <span className="online-dot"></span>
            Online
          </div>
        </header>

        {/* Chat Messages */}
        <section className="chat-area">

          {messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-icon">
                <Sparkles size={35} />
              </div>

              <h1>How can I help you today?</h1>

              <p>
                Your intelligent support assistant is ready
                to help you find answers.
              </p>

              <div className="suggestions">
                <button onClick={() => setInput("How can I reset my password?")}>
                  <MessageSquare size={17} />
                  How can I reset my password?
                </button>

                <button onClick={() => setInput("I need help with my account")}>
                  <User size={17} />
                  Help with my account
                </button>
              </div>
            </div>
          ) : (
            <div className="messages">
              {messages.map((message) => (
                <div className="message-row" key={message.id}>
                  <div className="user-avatar">
                    <User size={18} />
                  </div>

                  <div className="message-content">
                    <span>You</span>
                    <p>{message.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

        </section>

        {/* Input Area */}
        <div className="input-wrapper">
          <div className="input-box">
            <input
              type="text"
              placeholder="Message SupportMind AI..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSend();
              }}
            />

            <button
              className="send-btn"
              onClick={handleSend}
              disabled={!input.trim()}
              aria-label="Send message"
            >
              <Send size={19} />
            </button>
          </div>

          <p className="input-note">
            SupportMind AI can make mistakes. Please verify important information.
          </p>
        </div>

      </main>
    </div>
  );
}

export default App;
