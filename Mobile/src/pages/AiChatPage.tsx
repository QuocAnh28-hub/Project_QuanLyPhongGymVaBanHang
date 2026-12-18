import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AppIcon } from '@/components/AppIcon';
import { SubPageHeader } from '@/components/SubPageHeader';
import { usePageTitle } from '@/hooks/use-page-title';
import { sendAiMessage } from '@/lib/ai-agent-api';

type ChatMessage = {
  id: string;
  role: 'user' | 'model';
  text: string;
};

const WELCOME_TEXT =
  'Xin chào! Tôi là QA-Gym AI.\n\nTôi có thể tra cứu gói tập của bạn, tư vấn chọn gói & PT theo mục tiêu, kiểm tra lịch PT trống, máy tập, độ đông phòng gym, đơn hàng, sản phẩm và mã khuyến mãi. Bạn cần hỏi gì?';

const SUGGESTIONS = [
  'Gói tập của tôi còn hạn đến khi nào?',
  'Tư vấn gói tập phù hợp với mục tiêu của tôi',
  'Phòng tập có những PT và lịch trống nào?',
  'Hiện tại có mã khuyến mãi hoặc sản phẩm gì?',
];

export default function AiChatPage() {
  usePageTitle('QA-Gym AI');
  const endRef = useRef<HTMLDivElement | null>(null);

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'welcome', role: 'model', text: WELCOME_TEXT },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  function resetChat() {
    if (loading) return;
    setConversationId(null);
    setInput('');
    setMessages([{ id: `welcome-${Date.now()}`, role: 'model', text: WELCOME_TEXT }]);
  }

  async function submitQuestion(rawQuestion: string) {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await sendAiMessage(trimmed, conversationId);
      setConversationId(response.conversationId);
      setMessages((prev) => [
        ...prev,
        { id: `model-${Date.now()}`, role: 'model', text: response.answer },
      ]);
    } catch (caught) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text:
            caught instanceof Error
              ? caught.message
              : 'Đã xảy ra lỗi khi kết nối AI Agent.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    void submitQuestion(input);
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#101210', display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          width: '100%',
          maxWidth: 560,
          margin: '0 auto',
          padding: '8px 16px 18px',
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <SubPageHeader
          title="QA-Gym AI"
          fallbackTo="/"
          rightSlot={
            <button
              type="button"
              className="qa-icon-btn"
              disabled={loading}
              aria-label="Cuộc trò chuyện mới"
              onClick={resetChat}
            >
              <AppIcon name="add" size={20} color="#c3f400" />
            </button>
          }
        />

        <div
          style={{
            padding: '10px 14px',
            borderRadius: 12,
            backgroundColor: '#1c2417',
            border: '1px solid #48552d',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span className="qa-kicker" style={{ fontSize: 11 }}>
            TRÒ CHUYỆN VỚI QA-GYM AI
          </span>
          <span style={{ color: '#9ca599', fontSize: 11 }}>
            Trợ lý tư vấn trực tuyến
          </span>
        </div>

        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            paddingBottom: 8,
          }}
          aria-live="polite"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                style={{
                  alignSelf: isUser ? 'flex-end' : 'flex-start',
                  maxWidth: '88%',
                  padding: '12px 14px',
                  borderRadius: 14,
                  backgroundColor: isUser ? '#c3f400' : '#1e2023',
                  color: isUser ? '#182000' : '#e2e2e6',
                  border: isUser ? 'none' : '1px solid #2e3437',
                  fontSize: 14,
                  lineHeight: 1.55,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {msg.text}
              </div>
            );
          })}

          {loading ? (
            <div style={{ color: '#c3f400', fontSize: 13, fontWeight: 600 }}>
              QA-Gym AI đang trả lời...
            </div>
          ) : null}

          {messages.length === 1 && !loading ? (
            <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
              <span className="qa-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                Bạn có thể hỏi tôi
              </span>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="qa-btn-choice"
                  onClick={() => void submitQuestion(s)}
                  style={{ minHeight: 42, padding: '10px 14px', fontSize: 13 }}
                >
                  {s}
                </button>
              ))}
            </div>
          ) : null}

          <div ref={endRef} />
        </div>

        <form onSubmit={handleFormSubmit} style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <label htmlFor="qa-ai-input" className="qa-sr-only">
              Câu hỏi cho trợ lý QA-Gym AI
            </label>
            <textarea
              id="qa-ai-input"
              rows={2}
              maxLength={3000}
              disabled={loading}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitQuestion(input);
                }
              }}
              placeholder="Hỏi về gói tập, PT, máy tập, đơn hàng..."
              className="qa-input-standalone"
              style={{ flex: 1, resize: 'none' }}
            />
            <button
              type="submit"
              aria-label="Gửi câu hỏi"
              disabled={!input.trim() || loading}
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                border: 0,
                backgroundColor: '#c3f400',
                color: '#182000',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                opacity: !input.trim() || loading ? 0.45 : 1,
              }}
            >
              <AppIcon name="send" size={18} color="#182000" />
            </button>
          </div>
          <p style={{ margin: 0, color: '#7d867e', fontSize: 11, textAlign: 'center' }}>
            QA-Gym AI có thể cung cấp thông tin chưa chính xác. Vui lòng kiểm tra lại khi cần thiết.
          </p>
        </form>
      </div>
    </div>
  );
}
