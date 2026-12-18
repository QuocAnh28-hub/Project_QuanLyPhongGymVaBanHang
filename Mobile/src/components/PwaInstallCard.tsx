import { useState, useSyncExternalStore } from 'react';
import {
  getPwaSnapshot,
  promptPwaInstall,
  subscribePwaState,
} from '@/lib/pwa';
import { AppIcon } from './AppIcon';
import { ModalDialog } from './ModalDialog';
import { useUiFeedback } from './UiFeedback';

export function PwaInstallCard() {
  const pwa = useSyncExternalStore(subscribePwaState, getPwaSnapshot, getPwaSnapshot);
  const { toast } = useUiFeedback();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (pwa.isStandalone) {
    return (
      <div
        className="qa-card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          borderColor: 'rgba(78, 222, 163, 0.35)',
          background: 'rgba(78, 222, 163, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <AppIcon name="shield-checkmark-outline" size={20} color="#4edea3" />
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e2e6' }}>
              Đã cài đặt QA-Gym PWA
            </div>
            <div className="qa-muted" style={{ fontSize: 12 }}>
              Ứng dụng đang chạy ở chế độ độc lập trên thiết bị.
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!pwa.canPromptInstall && !pwa.isIosSafari) return null;

  return (
    <>
      <div
        className="qa-card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          borderColor: '#52652d',
          background: '#1c2417',
        }}
      >
        <div style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: '#f0f4ec' }}>
            Cài đặt ứng dụng QA-Gym
          </span>
          <span className="qa-muted" style={{ fontSize: 12 }}>
            Mở nhanh mã QR check-in và lịch tập ngay từ màn hình chính.
          </span>
        </div>

        {pwa.canPromptInstall ? (
          <button
            type="button"
            className="qa-btn-primary"
            style={{ width: 'auto', minHeight: 40, padding: '8px 14px', whiteSpace: 'nowrap' }}
            onClick={async () => {
              const outcome = await promptPwaInstall();
              if (outcome === 'accepted') {
                toast('Đang cài đặt ứng dụng QA-Gym vào màn hình chính.');
              }
            }}
          >
            <AppIcon name="download" size={16} color="#182000" />
            <span>Cài đặt</span>
          </button>
        ) : (
          <button
            type="button"
            className="qa-btn-secondary"
            style={{ width: 'auto', minHeight: 40, padding: '8px 14px', whiteSpace: 'nowrap' }}
            onClick={() => setIosGuideOpen(true)}
          >
            Hướng dẫn iOS
          </button>
        )}
      </div>

      <ModalDialog
        open={iosGuideOpen}
        title="Thêm QA-Gym vào màn hình chính"
        onClose={() => setIosGuideOpen(false)}
      >
        <div style={{ display: 'grid', gap: 12, fontSize: 14, color: 'var(--muted)', lineHeight: 1.6 }}>
          <p style={{ margin: 0 }}>
            Trên Safari iOS, bạn có thể cài đặt QA-Gym thành ứng dụng PWA qua 3 bước:
          </p>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6, color: 'var(--text)' }}>
            <li>Chạm nút Chia sẻ (Share) ở thanh công cụ Safari.</li>
            <li>Cuộn xuống và chọn &ldquo;Thêm vào MH chính&rdquo; (Add to Home Screen).</li>
            <li>Chạm &ldquo;Thêm&rdquo; (Add) ở góc trên bên phải.</li>
          </ol>
          <button
            type="button"
            className="qa-btn-primary"
            onClick={() => setIosGuideOpen(false)}
          >
            ĐÃ HIỂU
          </button>
        </div>
      </ModalDialog>
    </>
  );
}
