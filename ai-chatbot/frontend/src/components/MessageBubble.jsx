import React, { useState } from "react";
import { Bot, Check, Copy, User } from "lucide-react";

function formatTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderFormattedText(text) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={index} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

export default function MessageBubble({ message }) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
  };

  return (
    <div className={`message-row ${isUser ? "user" : "assistant"}`}>
      <div className={`avatar ${isUser ? "user" : "assistant"}`}>
        {isUser ? <User size={18} /> : <Bot size={18} />}
      </div>

      <div className={`bubble ${isUser ? "user" : "assistant"}`}>
        <div className="bubble-content">
          {message.content.split("\n").map((line, idx) => (
            <p key={idx} className={line.trim() === "" ? "spacer-line" : ""}>
              {renderFormattedText(line)}
            </p>
          ))}
        </div>

        <div className="bubble-meta">
          <span>{formatTime(message.created_at)}</span>
          {!isUser && (
            <button
              className="copy-btn"
              onClick={handleCopy}
              title="Copy response"
              aria-label="Copy response"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
