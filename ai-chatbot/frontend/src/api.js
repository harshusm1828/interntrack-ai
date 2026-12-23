const API_BASE = "/api";

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.detail) detail = data.detail;
    } catch {
      // Ignore JSON parse failure
    }
    throw new Error(detail);
  }

  return response.json();
}

export function getHealth() {
  return request("/health");
}

export function listConversations() {
  return request("/conversations");
}

export function createConversation(title = "New Chat") {
  return request("/conversations", {
    method: "POST",
    body: JSON.stringify({ title }),
  });
}

export function getConversation(conversationId) {
  return request(`/conversations/${conversationId}`);
}

export function deleteConversation(conversationId) {
  return request(`/conversations/${conversationId}`, {
    method: "DELETE",
  });
}

export function sendChatMessage(conversationId, message) {
  return request("/chat", {
    method: "POST",
    body: JSON.stringify({
      conversation_id: conversationId,
      message,
    }),
  });
}
