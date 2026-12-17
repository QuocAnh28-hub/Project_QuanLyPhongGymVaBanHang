const { randomUUID } = require("node:crypto");
const { getBinding } = require("../common/runtime-env");

const conversations = new Map();

const MAX_MESSAGES = 24;
const MAX_CONVERSATIONS = 1000;
const CONVERSATION_TTL_MS = 24 * 60 * 60 * 1000;
const CONVERSATION_TTL_SEC = 24 * 60 * 60;

function getChatKv() {
  return getBinding("CHAT_KV") || getBinding("AUTH_KV");
}

function pruneExpiredConversations(now = Date.now()) {
  for (const [id, conv] of conversations.entries()) {
    if (now - conv.updatedAt.getTime() > CONVERSATION_TTL_MS) {
      conversations.delete(id);
    }
  }
  while (conversations.size > MAX_CONVERSATIONS) {
    const oldestKey = conversations.keys().next().value;
    if (!oldestKey) break;
    conversations.delete(oldestKey);
  }
}

function createConversation(accountId) {
  if (!accountId) {
    throw new Error("Không xác định được tài khoản.");
  }

  pruneExpiredConversations();
  const conversationId = randomUUID();
  const now = new Date();

  conversations.set(conversationId, {
    accountId: String(accountId),
    messages: [],
    createdAt: now,
    updatedAt: now,
  });

  return conversationId;
}

function getConversation(conversationId, accountId) {
  const conversation = conversations.get(conversationId);
  if (!conversation) return null;

  if (Date.now() - conversation.updatedAt.getTime() > CONVERSATION_TTL_MS) {
    conversations.delete(conversationId);
    return null;
  }

  if (conversation.accountId !== String(accountId)) {
    return null;
  }

  return conversation;
}

function getConversationHistory(conversationId, accountId) {
  const conversation = getConversation(conversationId, accountId);
  if (!conversation) return null;

  return conversation.messages.map(({ role, text }) => ({
    role,
    text,
  }));
}

function saveMessage(conversationId, accountId, role, text) {
  const conversation = getConversation(conversationId, accountId);

  if (!conversation) {
    throw Object.assign(new Error("Cuộc trò chuyện không tồn tại hoặc bạn không có quyền truy cập."), {
      status: 404,
    });
  }

  if (!["user", "model"].includes(role)) {
    throw new Error("Vai trò tin nhắn không hợp lệ.");
  }

  conversation.messages.push({
    role,
    text: String(text),
    createdAt: new Date(),
  });

  if (conversation.messages.length > MAX_MESSAGES) {
    conversation.messages = conversation.messages.slice(-MAX_MESSAGES);
  }

  conversation.updatedAt = new Date();
  conversations.delete(conversationId);
  conversations.set(conversationId, conversation);
}

function deleteConversation(conversationId, accountId) {
  const conversation = getConversation(conversationId, accountId);
  if (!conversation) return false;

  conversations.delete(conversationId);
  return true;
}

async function createConversationAsync(accountId) {
  const kv = getChatKv();
  if (!kv) return createConversation(accountId);
  if (!accountId) throw new Error("Không xác định được tài khoản.");
  const conversationId = randomUUID();
  const payload = {
    accountId: String(accountId),
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  await kv.put(`chat:${conversationId}`, JSON.stringify(payload), { expirationTtl: CONVERSATION_TTL_SEC });
  return conversationId;
}

async function getConversationAsync(conversationId, accountId) {
  const kv = getChatKv();
  if (!kv) return getConversation(conversationId, accountId);
  const raw = await kv.get(`chat:${conversationId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.accountId !== String(accountId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function getConversationHistoryAsync(conversationId, accountId) {
  const kv = getChatKv();
  if (!kv) return getConversationHistory(conversationId, accountId);
  const conv = await getConversationAsync(conversationId, accountId);
  if (!conv) return null;
  return (conv.messages || []).map(({ role, text }) => ({ role, text }));
}

async function saveMessageAsync(conversationId, accountId, role, text) {
  const kv = getChatKv();
  if (!kv) return saveMessage(conversationId, accountId, role, text);
  const conv = await getConversationAsync(conversationId, accountId);
  if (!conv) {
    throw Object.assign(new Error("Cuộc trò chuyện không tồn tại hoặc bạn không có quyền truy cập."), {
      status: 404,
    });
  }
  if (!["user", "model"].includes(role)) {
    throw new Error("Vai trò tin nhắn không hợp lệ.");
  }
  conv.messages = Array.isArray(conv.messages) ? conv.messages : [];
  conv.messages.push({ role, text: String(text), createdAt: Date.now() });
  if (conv.messages.length > MAX_MESSAGES) {
    conv.messages = conv.messages.slice(-MAX_MESSAGES);
  }
  conv.updatedAt = Date.now();
  await kv.put(`chat:${conversationId}`, JSON.stringify(conv), { expirationTtl: CONVERSATION_TTL_SEC });
}

module.exports = {
  createConversation,
  getConversation,
  getConversationHistory,
  saveMessage,
  deleteConversation,
  createConversationAsync,
  getConversationAsync,
  getConversationHistoryAsync,
  saveMessageAsync,
};
