import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Menu, Send, Sparkles } from "lucide-react";
import {
  createConversation,
  deleteConversation,
  getConversation,
  getHealth,
  listConversations,
  sendChatMessage,
} from "./api";
import MessageBubble from "./components/MessageBubble";
import Sidebar from "./components/Sidebar";

const STARTER_PROMPTS = [
  "Explain how an AI chatbot works in simple terms",
  "How do React and FastAPI communicate with each other?",
  "Give me 3 study tips for Computer Science exams",
  "Write a short Python function to reverse a string",
];

export default function App() {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("novachat_theme") || "dark";
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusInfo, setStatusInfo] = useState({ provider: "demo", database: "sqlite" });

  const messagesEndRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("novachat_theme", theme);
  }, [theme]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  useEffect(() => {
    async function init() {
      try {
        const [health, convs] = await Promise.all([getHealth(), listConversations()]);
        setStatusInfo({
          provider: health.ai_provider,
          database: health.database,
        });
        setConversations(convs);
        if (convs.length > 0) {
          setActiveId(convs[0].id);
          const full = await getConversation(convs[0].id);
          setMessages(full.messages || []);
        }
      } catch (err) {
        setError(
          `Cannot reach backend server (${err.message}). Make sure FastAPI is running on port 8000.`
        );
      }
    }
    init();
  }, []);

  const refreshConversations = async () => {
    const convs = await listConversations();
    setConversations(convs);
  };

  const handleSelectConversation = async (id) => {
    setError("");
    setActiveId(id);
    setSidebarOpen(false);
    try {
      const conv = await getConversation(id);
      setMessages(conv.messages || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleNewChat = async () => {
    setError("");
    setSidebarOpen(false);
    try {
      const created = await createConversation("New Chat");
      setConversations((prev) => [created, ...prev]);
      setActiveId(created.id);
      setMessages([]);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteConversation = async (id) => {
    setError("");
    try {
      await deleteConversation(id);
      const remaining = conversations.filter((c) => c.id !== id);
      setConversations(remaining);

      if (activeId === id) {
        if (remaining.length > 0) {
          setActiveId(remaining[0].id);
          const full = await getConversation(remaining[0].id);
          setMessages(full.messages || []);
        } else {
          setActiveId(null);
          setMessages([]);
        }
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSend = async (customText) => {
    const text = (typeof customText === "string" ? customText : input).trim();
    if (!text || isLoading) return;

    setError("");
    if (typeof customText !== "string") {
      setInput("");
    }

    const tempUserMsg = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setIsLoading(true);

    try {
      const data = await sendChatMessage(activeId, text);
      setActiveId(data.conversation_id);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUserMsg.id),
        data.user_message,
        data.assistant_message,
      ]);
      await refreshConversations();
    } catch (err) {
      setError(err.message);
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="app-layout">
      <Sidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={handleSelectConversation}
        onNewChat={handleNewChat}
        onDelete={handleDeleteConversation}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="chat-main">
        <header className="chat-header">
          <div className="header-left">
            <button
              className="icon-btn mobile-only"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
            >
              <Menu size={20} />
            </button>
            <div>
              <h1>AI Chatbot Assistant</h1>
              <p className="status-subtitle">
                AI: <strong>{statusInfo.provider}</strong> · DB:{" "}
                <strong>{statusInfo.database}</strong>
              </p>
            </div>
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
        )}

        <section className="messages-container">
          {messages.length === 0 && !isLoading ? (
            <div className="welcome-screen">
              <div className="welcome-icon">
                <Sparkles size={28} />
              </div>
              <h2>How can I help you today?</h2>
              <p>
                Ask a question below or pick a starter prompt to begin a conversation.
              </p>

              <div className="starter-grid">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    className="starter-card"
                    onClick={() => handleSend(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages-list">
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}

              {isLoading && (
                <div className="message-row assistant">
                  <div className="avatar assistant">
                    <Sparkles size={18} />
                  </div>
                  <div className="bubble assistant typing-bubble">
                    <span className="dot" />
                    <span className="dot" />
                    <span className="dot" />
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </section>

        <footer className="composer-wrapper">
          <div className="composer-box">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type your message... (Press Enter to send, Shift+Enter for new line)"
              disabled={isLoading}
            />
            <button
              className="send-btn"
              onClick={() => handleSend()}
              disabled={!input.trim() || isLoading}
              aria-label="Send message"
            >
              <Send size={18} />
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
