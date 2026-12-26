import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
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
  ChevronDown,
  Copy,
  Check,
  RotateCcw,
  Trash2,
  LogOut,
  Moon,
  Sun,
  Square,
  AlertCircle,
  X,
} from "lucide-react";
import AuthScreen from "./AuthScreen";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";
const TOKEN_KEY = "supportmind_token";
const THEME_KEY = "supportmind_theme";
const TOPICS = [
  "Account help",
  "Billing & payments",
  "Order update",
  "Password reset",
  "General support",
];

function getCurrentTimestamp() {
  return Date.now();
}

function createChatId() {
  return `chat-${Date.now()}`;
}

function createMessageId(suffix) {
  return `${Date.now()}-${suffix}`;
}

function parseStreamLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  return JSON.parse(trimmed);
}

function buildConversationTitle(messages, fallbackTopic) {
  const firstUser = messages.find((m) => m.sender === "user");
  if (!firstUser) return fallbackTopic || "New conversation";
  const clean = firstUser.text.trim();
  return clean.length > 34 ? `${clean.slice(0, 34)}...` : clean;
}

function getConversationPreview(conv) {
  const messages = conv.messages || [];
  const last = [...messages].reverse().find((m) => !m.isError && m.text?.trim());
  const raw = last ? last.text : conv.lastMessage;
  if (!raw?.trim()) return "No messages yet";
  const clean = raw.replace(/\s+/g, " ").trim();
  return clean.length > 40 ? `${clean.slice(0, 40)}...` : clean;
}

function mapConversationFromApi(conv) {
  return {
    id: conv._id,
    title: conv.title || conv.topic || "New conversation",
    topic: conv.topic || "Account help",
    lastMessage: conv.last_message || "",
    createdAt: conv.created_at,
    updatedAt: conv.updated_at,
    messages: null,
  };
}

async function fetchUserConversations(authToken) {
  const response = await fetch(`${API_URL}/conversations`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (response.status === 401) {
    return { unauthorized: true, items: [] };
  }
  if (!response.ok) {
    return { unauthorized: false, items: null };
  }
  const data = await response.json();
  return {
    unauthorized: false,
    items: Array.isArray(data) ? data.map(mapConversationFromApi) : [],
  };
}

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getFirstName(name = "") {
  return name.trim().split(/\s+/)[0] || "there";
}

function formatMessageTime(timestamp) {
  if (!timestamp) return "";
  try {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "light");
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || "");
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  const [conversations, setConversations] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [conversationsError, setConversationsError] = useState("");
  const [activeChatId, setActiveChatId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState("");
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [streamPhase, setStreamPhase] = useState("idle");
  const [deletingChatId, setDeletingChatId] = useState(null);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTopic, setActiveTopic] = useState("Account help");
  const [topicMenuOpen, setTopicMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const messagesEndRef = useRef(null);
  const activeChatIdRef = useRef(null);
  const streamAbortRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const abortActiveStream = () => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
  };

  const clearAuthState = () => {
    abortActiveStream();
    localStorage.removeItem(TOKEN_KEY);
    activeChatIdRef.current = null;
    setToken("");
    setUser(null);
    setCheckingAuth(false);
    setConversations([]);
    setLoadingConversations(false);
    setConversationsError("");
    setActiveChatId(null);
    setMessages([]);
    setLoadingMessages(false);
    setMessagesError("");
    setIsLoading(false);
    setStreamPhase("idle");
    setInput("");
  };

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!token || user) return;

    let cancelled = false;

    const verifySession = async () => {
      setLoadingConversations(true);
      setConversationsError("");
      try {
        const response = await fetch(`${API_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          throw new Error("Invalid session");
        }
        const data = await response.json();
        const convResult = await fetchUserConversations(token);
        if (!cancelled) {
          if (convResult.unauthorized) {
            localStorage.removeItem(TOKEN_KEY);
            setToken("");
            setUser(null);
            setConversations([]);
            return;
          }
          setUser(data.user);
          if (convResult.items) {
            setConversations(convResult.items);
          } else {
            setConversationsError("Could not load recent conversations.");
          }
        }
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          setToken("");
          setUser(null);
          setConversations([]);
        }
      } finally {
        if (!cancelled) {
          setCheckingAuth(false);
          setLoadingConversations(false);
        }
      }
    };

    verifySession();
    return () => {
      cancelled = true;
    };
  }, [token, user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const filteredConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter((conv) => {
      const titleMatch = conv.title?.toLowerCase().includes(query);
      const previewMatch = conv.lastMessage?.toLowerCase().includes(query);
      const bodyMatch = (conv.messages || []).some((m) =>
        m.text?.toLowerCase().includes(query)
      );
      return titleMatch || previewMatch || bodyMatch;
    });
  }, [conversations, searchQuery]);

  const refreshConversations = async (authToken = token) => {
    if (!authToken) return;
    setLoadingConversations(true);
    setConversationsError("");
    try {
      const convResult = await fetchUserConversations(authToken);
      if (convResult.unauthorized) {
        clearAuthState();
        return;
      }
      if (convResult.items) {
        setConversations(convResult.items);
      } else {
        setConversationsError("Could not load recent conversations.");
      }
    } catch {
      setConversationsError("Network error while loading conversations.");
    } finally {
      setLoadingConversations(false);
    }
  };

  const handleAuthSuccess = async ({ token: nextToken, user: nextUser }) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setConversations([]);
    setConversationsError("");
    setActiveChatId(null);
    setMessages([]);
    setMessagesError("");
    setCheckingAuth(false);
    await refreshConversations(nextToken);
  };

  const handleLogout = async () => {
    const activeToken = token;
    clearAuthState();
    if (!activeToken) return;

    try {
      await fetch(`${API_URL}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${activeToken}` },
      });
    } catch {
      // Session already cleared locally
    }
  };

  const upsertConversation = (chatId, nextMessages, topic) => {
    if (!chatId || nextMessages.length === 0) return;

    const cleanMessages = nextMessages.map((item) => {
      const copy = { ...item };
      delete copy.isStreaming;
      return copy;
    });

    const lastNonError = [...cleanMessages]
      .reverse()
      .find((m) => !m.isError && m.text?.trim());

    const summary = {
      id: chatId,
      title: buildConversationTitle(cleanMessages, topic),
      topic,
      lastMessage: lastNonError ? lastNonError.text : "",
      messages: cleanMessages,
      updatedAt: getCurrentTimestamp(),
    };

    setConversations((prev) => {
      const remaining = prev.filter((item) => item.id !== chatId);
      return [summary, ...remaining];
    });
  };

  const requestAssistantReply = async (
    chatId,
    prompt,
    history,
    topic,
    baseMessages,
    isRetry = false
  ) => {
    abortActiveStream();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setIsLoading(true);
    setStreamPhase("connecting");
    setMessagesError("");
    const assistantId = createMessageId("assistant");
    const createdAt = getCurrentTimestamp();
    const placeholderMessage = {
      id: assistantId,
      text: "",
      sender: "assistant",
      createdAt,
      isStreaming: true,
    };

    if (activeChatIdRef.current === chatId) {
      setMessages([...baseMessages, placeholderMessage]);
    }

    let fullReply = "";

    try {
      const response = await fetch(`${API_URL}/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          message: prompt,
          history,
          topic,
          conversation_id: chatId,
          is_retry: isRetry,
        }),
      });

      if (response.status === 401) {
        clearAuthState();
        return;
      }

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.detail || "Unable to reach support assistant.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamError = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        let receivedDelta = false;
        for (const line of lines) {
          const payload = parseStreamLine(line);
          if (!payload) continue;
          if (payload.error) {
            streamError = payload.error;
          } else if (payload.delta) {
            fullReply += payload.delta;
            receivedDelta = true;
          }
        }

        if (receivedDelta) {
          setStreamPhase("streaming");
          if (activeChatIdRef.current === chatId) {
            const nextText = fullReply;
            setMessages((prev) =>
              prev.map((item) =>
                item.id === assistantId ? { ...item, text: nextText } : item
              )
            );
          }
        }
      }

      if (buffer.trim()) {
        const payload = parseStreamLine(buffer);
        if (payload?.error) {
          streamError = payload.error;
        } else if (payload?.delta) {
          fullReply += payload.delta;
          setStreamPhase("streaming");
        }
      }

      if (streamError || !fullReply.trim()) {
        throw new Error(streamError || "No response received from AI. Please try again.");
      }

      const finalAssistantMessage = {
        ...placeholderMessage,
        text: fullReply,
        isStreaming: false,
      };
      const finalMessages = [...baseMessages, finalAssistantMessage];

      if (activeChatIdRef.current === chatId) {
        setMessages(finalMessages);
      }
      upsertConversation(chatId, finalMessages, topic);
    } catch (error) {
      if (error?.name === "AbortError") {
        if (fullReply.trim()) {
          const stoppedMessage = {
            ...placeholderMessage,
            text: fullReply,
            isStreaming: false,
            isStopped: true,
          };
          const finalMessages = [...baseMessages, stoppedMessage];
          if (activeChatIdRef.current === chatId) {
            setMessages(finalMessages);
          }
          upsertConversation(chatId, finalMessages, topic);
        } else if (activeChatIdRef.current === chatId) {
          setMessages(baseMessages);
        }
        return;
      }

      console.error("Error:", error);
      const errorMessage = {
        id: createMessageId("error"),
        text:
          error?.message ||
          "Sorry, something went wrong. Please check your connection and try again.",
        sender: "assistant",
        createdAt: getCurrentTimestamp(),
        isError: true,
        retryPrompt: prompt,
      };
      const finalMessages = [...baseMessages, errorMessage];

      if (activeChatIdRef.current === chatId) {
        setMessages(finalMessages);
      }
      upsertConversation(chatId, finalMessages, topic);
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setIsLoading(false);
        setStreamPhase("idle");
      }
    }
  };

  const handleStopGenerating = () => {
    abortActiveStream();
  };

  const handleSend = async () => {
    const message = input.trim();
    if (!message || isLoading || loadingMessages) return;

    const chatId = activeChatId || createChatId();
    if (!activeChatId) {
      activeChatIdRef.current = chatId;
      setActiveChatId(chatId);
    }

    const history = messages
      .filter((item) => !item.isError && item.text?.trim())
      .map(({ sender, text }) => ({ sender, text }));

    const userMessage = {
      id: createMessageId("user"),
      text: message,
      sender: "user",
      createdAt: getCurrentTimestamp(),
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setMessagesError("");
    upsertConversation(chatId, nextMessages, activeTopic);
    setInput("");
    setTopicMenuOpen(false);

    await requestAssistantReply(chatId, message, history, activeTopic, nextMessages, false);
  };

  const handleRetry = async (errorMsg) => {
    if (isLoading || !errorMsg.retryPrompt) return;

    const chatId = activeChatId || createChatId();
    if (!activeChatId) {
      activeChatIdRef.current = chatId;
      setActiveChatId(chatId);
    }
    const withoutError = messages.filter((item) => item.id !== errorMsg.id);
    const history = withoutError
      .slice(0, -1)
      .filter((item) => !item.isError && item.text?.trim())
      .map(({ sender, text }) => ({ sender, text }));

    setMessages(withoutError);
    await requestAssistantReply(
      chatId,
      errorMsg.retryPrompt,
      history,
      activeTopic,
      withoutError,
      true
    );
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1500);
    } catch {
      // Clipboard access unavailable
    }
  };

  const handleNewChat = () => {
    abortActiveStream();
    activeChatIdRef.current = null;
    setActiveChatId(null);
    setMessages([]);
    setLoadingMessages(false);
    setMessagesError("");
    setIsLoading(false);
    setStreamPhase("idle");
    setInput("");
    setActiveTopic("Account help");
    setTopicMenuOpen(false);
  };

  const handleSelectConversation = async (conv) => {
    if (activeChatIdRef.current !== conv.id) {
      abortActiveStream();
      setIsLoading(false);
      setStreamPhase("idle");
    }

    activeChatIdRef.current = conv.id;
    setActiveChatId(conv.id);
    setActiveTopic(conv.topic || "Account help");
    setTopicMenuOpen(false);
    setMessagesError("");

    if (Array.isArray(conv.messages)) {
      setLoadingMessages(false);
      setMessages(conv.messages);
      return;
    }

    setMessages([]);
    setLoadingMessages(true);

    try {
      const response = await fetch(`${API_URL}/conversations/${conv.id}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401) {
        clearAuthState();
        return;
      }

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.detail || "Failed to load conversation messages.");
      }

      const data = await response.json();
      const loadedMessages = Array.isArray(data)
        ? data.map((msg) => ({
            id: msg._id,
            sender: msg.sender,
            text: msg.text,
            createdAt: msg.created_at,
          }))
        : [];

      setConversations((prev) =>
        prev.map((item) =>
          item.id === conv.id ? { ...item, messages: loadedMessages } : item
        )
      );
      if (activeChatIdRef.current === conv.id) {
        setMessages(loadedMessages);
      }
    } catch (error) {
      console.error("Failed to load messages:", error);
      if (activeChatIdRef.current === conv.id) {
        setMessagesError(error?.message || "Could not load messages for this chat.");
      }
    } finally {
      if (activeChatIdRef.current === conv.id) {
        setLoadingMessages(false);
      }
    }
  };

  const handleDeleteConversation = async (event, chatId) => {
    event.stopPropagation();
    if (deletingChatId === chatId) return;

    setDeletingChatId(chatId);
    setConversationsError("");
    try {
      const response = await fetch(`${API_URL}/conversations/${chatId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401) {
        clearAuthState();
        return;
      }

      if (!response.ok && response.status !== 404) {
        throw new Error("Could not delete conversation.");
      }

      setConversations((prev) => prev.filter((item) => item.id !== chatId));
      if (activeChatId === chatId) {
        handleNewChat();
      }
    } catch (error) {
      console.error("Failed to delete conversation:", error);
      setConversationsError("Could not delete conversation. Please try again.");
    } finally {
      setDeletingChatId((current) => (current === chatId ? null : current));
    }
  };

  const handleClearHistory = async () => {
    if (clearingHistory || conversations.length === 0) return;

    setClearingHistory(true);
    setConversationsError("");
    try {
      const response = await fetch(`${API_URL}/conversations`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.status === 401) {
        clearAuthState();
        return;
      }

      if (!response.ok) {
        throw new Error("Could not clear chat history.");
      }

      setConversations([]);
      handleNewChat();
    } catch (error) {
      console.error("Failed to clear conversations:", error);
      setConversationsError("Could not clear chat history. Please try again.");
    } finally {
      setClearingHistory(false);
    }
  };

  const handleQuickPrompt = (promptText, topic) => {
    setActiveTopic(topic);
    setInput(promptText);
  };

  if (checkingAuth) {
    return (
      <div className="auth-page">
        <div className="auth-loading">
          <div className="brand-mark">
            <Headphones size={22} strokeWidth={2.2} />
          </div>
          <p>Loading SupportMind...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen apiUrl={API_URL} onAuthSuccess={handleAuthSuccess} />;
  }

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

        <div className="sidebar-search">
          <Search size={14} />
          <input
            type="text"
            placeholder="Search chats..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search recent conversations"
          />
        </div>

        <nav className="conversation-list" aria-label="Recent conversations">
          <p className="section-title">Recent</p>
          {conversationsError && (
            <div className="sidebar-alert" role="alert">
              <span>{conversationsError}</span>
              <div className="sidebar-alert-actions">
                <button type="button" onClick={() => refreshConversations()}>
                  Retry
                </button>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => setConversationsError("")}
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          )}
          {loadingConversations ? (
            <p className="empty-history">Loading conversations...</p>
          ) : filteredConversations.length === 0 ? (
            <p className="empty-history">
              {searchQuery.trim()
                ? "No matching conversations."
                : "Your recent conversations will appear here."}
            </p>
          ) : (
            filteredConversations.map((conv) => (
              <div
                className={`conversation-item ${activeChatId === conv.id ? "active" : ""}`}
                key={conv.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectConversation(conv)}
                onKeyDown={(e) => e.key === "Enter" && handleSelectConversation(conv)}
              >
                <MessageSquare size={16} />
                <span className="conversation-copy">
                  <strong>{conv.title}</strong>
                  <small>{getConversationPreview(conv)}</small>
                </span>
                <button
                  type="button"
                  className="delete-chat-btn"
                  aria-label="Delete conversation"
                  disabled={deletingChatId === conv.id}
                  onClick={(e) => handleDeleteConversation(e, conv.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </nav>

        <div className="sidebar-footer">
          <button
            className="settings-btn"
            onClick={handleClearHistory}
            disabled={clearingHistory || conversations.length === 0}
            title="Clear saved chat history"
          >
            <Settings size={18} />
            {clearingHistory ? "Clearing history..." : "Clear chat history"}
          </button>
          <div className="profile">
            <span className="avatar">{getInitials(user.name)}</span>
            <span className="profile-copy">
              <strong>{user.name}</strong>
              <small>{user.email}</small>
            </span>
            <button
              type="button"
              className="logout-btn"
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out"
            >
              <LogOut size={16} />
            </button>
          </div>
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
                <strong>Riya · SupportMind Care</strong>
                <span>
                  <i />{" "}
                  {streamPhase === "connecting"
                    ? "Connecting..."
                    : streamPhase === "streaming" || isLoading
                      ? "Typing a reply..."
                      : "Online · replies in seconds"}
                </span>
              </div>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="theme-btn"
              onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
              aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              title={theme === "light" ? "Dark mode" : "Light mode"}
            >
              {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
            </button>

            <div className="topic-picker">
              <button
                className="topic-button"
                onClick={() => setTopicMenuOpen((prev) => !prev)}
                aria-expanded={topicMenuOpen}
              >
                {activeTopic}
                <ChevronDown size={15} />
              </button>
              {topicMenuOpen && (
                <div className="topic-menu" role="menu">
                  {TOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      className={activeTopic === topic ? "active" : ""}
                      onClick={() => {
                        setActiveTopic(topic);
                        setTopicMenuOpen(false);
                      }}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </header>

        <section className="chat-area">
          {loadingMessages ? (
            <div className="chat-state-card" role="status">
              <div className="typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <p>Loading conversation...</p>
            </div>
          ) : messagesError ? (
            <div className="chat-state-card error" role="alert">
              <AlertCircle size={22} />
              <p>{messagesError}</p>
              <button
                type="button"
                className="action-btn"
                onClick={() => {
                  const selected = conversations.find((c) => c.id === activeChatId);
                  if (selected) {
                    handleSelectConversation(selected);
                  }
                }}
              >
                <RotateCcw size={13} />
                Retry loading
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-eyebrow">
                <span><Search size={14} /></span>
                SUPPORT DESK
              </div>
              <h1>Hi {getFirstName(user.name)}, how can we help?</h1>
              <p className="welcome-subtitle">
                Tell us what is going on. We’ll help you find a clear next step.
              </p>

              <div className="help-grid">
                <button onClick={() => handleQuickPrompt("I need help resetting my password.", "Password reset")}>
                  <span className="help-icon peach"><KeyRound size={20} /></span>
                  <span className="help-copy">
                    <strong>Reset password</strong>
                    <small>Regain access to your account</small>
                  </span>
                </button>
                <button onClick={() => handleQuickPrompt("I have a question about my bill.", "Billing & payments")}>
                  <span className="help-icon lavender"><CreditCard size={20} /></span>
                  <span className="help-copy">
                    <strong>Billing & payments</strong>
                    <small>Invoices, refunds, and plans</small>
                  </span>
                </button>
                <button onClick={() => handleQuickPrompt("I need an update on my order.", "Order update")}>
                  <span className="help-icon mint"><PackageCheck size={20} /></span>
                  <span className="help-copy">
                    <strong>Track an order</strong>
                    <small>Shipping and delivery updates</small>
                  </span>
                </button>
                <button onClick={() => handleQuickPrompt("I need help with another account issue.", "Account help")}>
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
              {messages.map((message) => {
                const timeLabel = formatMessageTime(message.createdAt);
                const senderLabel =
                  message.sender === "assistant" ? "Riya · SupportMind" : "You";

                return (
                  <div className={`message-row ${message.sender}`} key={message.id}>
                    {message.sender === "assistant" && (
                      <span className="message-avatar"><Headphones size={16} /></span>
                    )}
                    <div className="message-content">
                      <span>
                        {senderLabel}
                        {timeLabel ? ` · ${timeLabel}` : ""}
                        {message.isStopped ? " · Stopped" : ""}
                      </span>
                      <div
                        className={`message-bubble ${
                          message.sender === "assistant" ? "markdown-body" : ""
                        } ${message.isError ? "error" : ""}`}
                      >
                        {message.isStreaming && !message.text ? (
                          <div className="typing-status" aria-label="Preparing reply">
                            <div className="typing-dots">
                              <span />
                              <span />
                              <span />
                            </div>
                            <span>
                              {streamPhase === "connecting" ? "Connecting..." : "Thinking..."}
                            </span>
                          </div>
                        ) : message.isError ? (
                          <div className="error-message-copy">
                            <AlertCircle size={15} />
                            <p>{message.text}</p>
                          </div>
                        ) : message.sender === "assistant" ? (
                          <ReactMarkdown>{message.text}</ReactMarkdown>
                        ) : (
                          <p>{message.text}</p>
                        )}
                      </div>
                      {message.sender === "assistant" && !message.isStreaming && (
                        <div className="message-actions">
                          {!message.isError && (
                            <button
                              type="button"
                              className="action-btn"
                              onClick={() => handleCopy(message.id, message.text)}
                            >
                              {copiedId === message.id ? <Check size={12} /> : <Copy size={12} />}
                              {copiedId === message.id ? "Copied" : "Copy"}
                            </button>
                          )}
                          {message.isError && (
                            <button
                              type="button"
                              className="action-btn"
                              onClick={() => handleRetry(message)}
                              disabled={isLoading}
                            >
                              <RotateCcw size={12} />
                              Retry
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </section>

        <div className="input-wrapper">
          <div className="input-box">
            <input
              type="text"
              placeholder={
                loadingMessages
                  ? "Loading conversation..."
                  : "Write a message..."
              }
              value={input}
              maxLength={4000}
              disabled={loadingMessages}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !isLoading && handleSend()}
            />
            {isLoading ? (
              <button
                type="button"
                className="send-btn stop-btn"
                onClick={handleStopGenerating}
                aria-label="Stop generating"
                title="Stop generating"
              >
                <Square size={15} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                className="send-btn"
                onClick={handleSend}
                disabled={!input.trim() || loadingMessages}
                aria-label="Send message"
              >
                <Send size={18} />
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
