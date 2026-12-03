const { randomUUID } = require("crypto");

const conversations = new Map();

const MAX_MESSAGES = 24;
const MAX_CONVERSATIONS = 1000;
const CONVERSATION_TTL_MS = 24 * 60 * 60 * 1000;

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
  // Đẩy cuộc trò chuyện vừa dùng xuống cuối Map để giữ thứ tự LRU.
  conversations.delete(conversationId);
  conversations.set(conversationId, conversation);
}

function deleteConversation(conversationId, accountId) {
  const conversation = getConversation(conversationId, accountId);
  if (!conversation) return false;

  conversations.delete(conversationId);
  return true;
}

module.exports = {
  createConversation,
  getConversation,
  getConversationHistory,
  saveMessage,
  deleteConversation,
};
