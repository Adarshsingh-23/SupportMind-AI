import { useState } from "react";
import {
  Send,
  PenLine,
  MessageSquare,
  Settings,
  User,
  Menu,
  Search,
  Headphones,
  KeyRound,
  CreditCard,
  PackageCheck,
  MoreHorizontal,
  ChevronDown,
} from "lucide-react";
import "./App.css";

function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTopic, setActiveTopic] = useState("Account help");

  
const handleSend = async () => {
  const message = input.trim();

  if (!message) return;

  setMessages((prev) => [
    ...prev,
    { id: Date.now(), text: message, sender: "user" },
  ]);

  setInput("");

  try {
    const response = await fetch("http://localhost:8000/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: message,
      }),
    });

    if (!response.ok) {
      throw new Error("Backend request failed");
    }

    const data = await response.json();

    setMessages((prev) => [
      ...prev,
      {
        id: Date.now(),
        text: data.reply,
        sender: "assistant",
      },
    ]);

  } catch (error) {
    console.error("Error:", error);

    setMessages((prev) => [
      ...prev,
      {
        id: Date.now(),
        text: "Sorry, something went wrong. Please try again.",
        sender: "assistant",
      },
    ]);
  }
};

  const handleNewChat = () => {
    setMessages([]);
    setInput("");
    setActiveTopic("New conversation");
  };

  return (
    <div className={`app ${sidebarOpen ? "" : "sidebar-collapsed"}`}>
      <aside className={`sidebar ${sidebarOpen ? "" : "closed"}`}>
        <div className="brand">
          <div className="brand-mark"><Headphones size={21} strokeWidth={2.2} /></div>
          <div>
            <strong>SupportMind</strong>
            <span>Customer care</span>
          </div>
        </div>

        <button className="new-chat" onClick={handleNewChat}>
          <PenLine size={17} />
          Start a conversation
        </button>

        <nav className="conversation-list" aria-label="Recent conversations">
          <p className="section-title">Recent</p>
          {[
            ["Account help", "Billing question"],
            ["Order update", "Where is my package?"],
            ["Password reset", "Yesterday"],
          ].map(([title, detail]) => (
            <button
              className={`conversation-item ${activeTopic === title ? "active" : ""}`}
              key={title}
              onClick={() => {
                setActiveTopic(title);
                setMessages([]);
              }}
            >
              <MessageSquare size={16} />
              <span>
                <strong>{title}</strong>
                <small>{detail}</small>
              </span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button className="settings-btn">
            <Settings size={18} />
            Settings
          </button>
          <button className="profile" aria-label="Open account menu">
            <span className="avatar">AS</span>
            <span className="profile-copy">
              <strong>Adarsh Singh</strong>
              <small>Personal account</small>
            </span>
            <MoreHorizontal size={18} />
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="menu-btn"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label="Toggle sidebar"
            >
              <Menu size={21} />
            </button>
            <div className="agent-heading">
              <span className="agent-avatar"><Headphones size={18} /></span>
              <div>
                <strong>SupportMind assistant</strong>
                <span><i /> Demo mode · replies are simulated</span>
              </div>
            </div>
          </div>
          <button className="topic-button">
            {activeTopic}
            <ChevronDown size={15} />
          </button>
        </header>

        <section className="chat-area">
          {messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-eyebrow">
                <span><Search size={14} /></span>
                SUPPORT DESK
              </div>
              <h1>What can we help you with?</h1>
              <p className="welcome-subtitle">
                Tell us what is going on. We’ll help you find a clear next step.
              </p>

              <div className="help-grid">
                <button onClick={() => setInput("I need help resetting my password.")}>
                  <span className="help-icon peach"><KeyRound size={20} /></span>
                  <span className="help-copy">
                    <strong>Reset password</strong>
                    <small>Regain access to your account</small>
                  </span>
                </button>
                <button onClick={() => setInput("I have a question about my bill.")}>
                  <span className="help-icon lavender"><CreditCard size={20} /></span>
                  <span className="help-copy">
                    <strong>Billing & payments</strong>
                    <small>Invoices, refunds, and plans</small>
                  </span>
                </button>
                <button onClick={() => setInput("I need an update on my order.")}>
                  <span className="help-icon mint"><PackageCheck size={20} /></span>
                  <span className="help-copy">
                    <strong>Track an order</strong>
                    <small>Shipping and delivery updates</small>
                  </span>
                </button>
                <button onClick={() => setInput("I need help with another account issue.")}>
                  <span className="help-icon blue"><User size={20} /></span>
                  <span className="help-copy">
                    <strong>Account support</strong>
                    <small>Profile, settings, and access</small>
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="messages">
              {messages.map((message) => (
                <div className={`message-row ${message.sender}`} key={message.id}>
                  {message.sender === "assistant" && (
                    <span className="message-avatar"><Headphones size={16} /></span>
                  )}
                  <div className="message-content">
                    <span>{message.sender === "assistant" ? "SupportMind demo" : "You"}</span>
                    <p>{message.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="input-wrapper">
          <div className="input-box">
            <input
              type="text"
              placeholder="Write a message..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
            />
            <button
              className="send-btn"
              onClick={handleSend}
              disabled={!input.trim()}
              aria-label="Send message"
            >
              <Send size={18} />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
