import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Modal } from './AdminLayout'
import { resolveBackendImageUrl } from '../services/images'
import {
  confirmCheckIn as confirmQrCheckInApi,
  previewCheckIn as previewQrCheckInApi,
  type CheckInPreview,
} from '../services/checkins'
import { formatDate } from '../services/members'
import {
  confirmFaceCheckIn,
  enrollMemberFace,
  getFaceMembers,
  getFaceOverview,
  recognizeFace,
  removeMemberFace,
  updateFaceSettings,
  type FaceMember,
  type FaceMode,
  type FaceOverview,
  type FaceRecognizeResult,
  type FaceSettings,
} from '../services/face-checkins'
import {
  detectLiveFaces,
  extractFaceDescriptor,
  extractFaceFromImageUrl,
  loadFaceModels,
  type FaceBox,
} from '../services/face-recognition'
import './FaceCheckInPanel.css'

export type FaceSummary = {
  mode: FaceMode
  qrEnabled: boolean
  enrolledCount: number
  totalActiveMembers: number
}

const MODE_LABELS: Record<FaceMode, string> = {
  OFF: 'Camera: Đang tắt',
  FACE_VERIFY: 'Camera: Chờ xác nhận',
  FACE_AUTO: 'Camera: Tự động Check-In',
}

const PREFERRED_MODE_KEY = 'qa-face-preferred-mode'

function readPreferredMode(): 'FACE_VERIFY' | 'FACE_AUTO' {
  try {
    return localStorage.getItem(PREFERRED_MODE_KEY) === 'FACE_VERIFY' ? 'FACE_VERIFY' : 'FACE_AUTO'
  } catch {
    return 'FACE_AUTO'
  }
}

function faceLabel(face: FaceBox, hasMatch: boolean) {
  if (face.selected) return 'Mặt được nhận'
  return hasMatch ? 'Không chọn' : 'Phát hiện'
}

function MemberAvatarBox({
  name,
  avatarPath,
}: {
  name: string
  avatarPath?: string | null
}) {
  const [failedSrc, setFailedSrc] = useState<string>()
  const avatarUrl = resolveBackendImageUrl(avatarPath)
  return (
    <div className="face-qr-avatar-box">
      {avatarUrl && avatarUrl !== failedSrc ? (
        <img
          src={avatarUrl}
          alt={`Ảnh đại diện ${name}`}
          onError={() => setFailedSrc(avatarUrl)}
        />
      ) : (
        <span>{name.trim().charAt(0) || '?'}</span>
      )}
    </div>
  )
}

function MemberIdentityCard({
  name,
  memberId,
  phone,
  avatarPath,
}: {
  name: string
  memberId: number
  phone?: string | null
  avatarPath?: string | null
}) {
  const [failedSrc, setFailedSrc] = useState<string>()
  const avatarUrl = resolveBackendImageUrl(avatarPath)
  return (
    <div className="face-member-identity">
      <div className="face-member-avatar">
        {avatarUrl && avatarUrl !== failedSrc ? (
          <img
            src={avatarUrl}
            alt={`Ảnh đại diện ${name}`}
            onError={() => setFailedSrc(avatarUrl)}
          />
        ) : (
          <span>{name.trim().charAt(0) || '?'}</span>
        )}
      </div>
      <div className="face-member-identity-info">
        <h4>{name}</h4>
        <p>
          HV{String(memberId).padStart(5, '0')} (HV-{memberId}) ·{' '}
          {phone || 'Chưa cập nhật SĐT'}
        </p>
      </div>
    </div>
  )
}

export default function FaceCheckInPanel({
  onCheckInSuccess,
  onSummaryChange,
}: {
  onCheckInSuccess: () => void
  onSummaryChange?: (summary: FaceSummary) => void
}) {
  const [overview, setOverview] = useState<FaceOverview | null>(null)
  const [draftSettings, setDraftSettings] = useState<FaceSettings | null>(null)
  const [preferredMode, setPreferredMode] = useState<'FACE_VERIFY' | 'FACE_AUTO'>(readPreferredMode)
  const [members, setMembers] = useState<FaceMember[]>([])
  const [showSettings, setShowSettings] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [memberSearch, setMemberSearch] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncProgress, setSyncProgress] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  // Live camera recognition state
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const processingRef = useRef(false)
  const cooldownUntilRef = useRef(0)
  const stableHitsRef = useRef(0)
  const [cameraReady, setCameraReady] = useState(false)
  const [modelsReady, setModelsReady] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [liveFaces, setLiveFaces] = useState<FaceBox[]>([])
  const [stableHits, setStableHits] = useState(0)
  const [processingFrame, setProcessingFrame] = useState(false)
  const [capturedImage, setCapturedImage] = useState<string | null>(null)
  const [capturedFaces, setCapturedFaces] = useState<FaceBox[]>([])
  const [scanResult, setScanResult] = useState<FaceRecognizeResult | null>(null)
  const [confirmingCheckIn, setConfirmingCheckIn] = useState(false)

  // Enrollment capture modal state
  const [enrollingMember, setEnrollingMember] = useState<FaceMember | null>(null)
  const enrollVideoRef = useRef<HTMLVideoElement>(null)
  const [enrollShot, setEnrollShot] = useState<string | null>(null)
  const [enrollDescriptor, setEnrollDescriptor] = useState<number[] | null>(null)
  const [enrollFaces, setEnrollFaces] = useState<FaceBox[]>([])
  const [enrollBusy, setEnrollBusy] = useState(false)
  const [enrollError, setEnrollError] = useState('')

  // Simultaneous QR Check-In state
  const [qrCode, setQrCode] = useState('')
  const [qrAutoConfirm, setQrAutoConfirm] = useState(false)
  const [qrBusy, setQrBusy] = useState(false)
  const qrBusyRef = useRef(false)
  const qrTimerRef = useRef<number | null>(null)
  const [qrError, setQrError] = useState('')
  const [qrNotice, setQrNotice] = useState('')
  const [qrPreview, setQrPreview] = useState<CheckInPreview | null>(null)
  const [qrCheckedInMember, setQrCheckedInMember] = useState<CheckInPreview | null>(null)

  const loadData = useCallback(async () => {
    try {
      const [nextOverview, nextMembers] = await Promise.all([
        getFaceOverview(),
        getFaceMembers(),
      ])
      setOverview(nextOverview)
      setDraftSettings((current) => current || nextOverview.settings)
      setMembers(nextMembers)
      onSummaryChange?.({
        mode: nextOverview.settings.FaceMode,
        qrEnabled: nextOverview.settings.QrEnabled,
        enrolledCount: nextOverview.stats.enrolledCount,
        totalActiveMembers: nextOverview.stats.totalActiveMembers,
      })
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải cấu hình nhận diện khuôn mặt.')
    }
  }, [onSummaryChange])

  useEffect(() => {
    let active = true
    void Promise.all([getFaceOverview(), getFaceMembers()])
      .then(([nextOverview, nextMembers]) => {
        if (!active) return
        setOverview(nextOverview)
        setDraftSettings((current) => current || nextOverview.settings)
        setMembers(nextMembers)
        onSummaryChange?.({
          mode: nextOverview.settings.FaceMode,
          qrEnabled: nextOverview.settings.QrEnabled,
          enrolledCount: nextOverview.stats.enrolledCount,
          totalActiveMembers: nextOverview.stats.totalActiveMembers,
        })
        if (nextOverview.settings.FaceMode !== 'OFF') {
          setPreferredMode(nextOverview.settings.FaceMode)
          setCameraOpen(true)
        }
        setError('')
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải cấu hình nhận diện khuôn mặt.'
          )
        }
      })
    return () => {
      active = false
    }
  }, [onSummaryChange])

  const settings = overview?.settings

  const saveSettings = async (override?: Partial<FaceSettings>) => {
    const base = draftSettings || settings
    if (!base || savingSettings) return
    const next = { ...base, ...override }
    setSavingSettings(true)
    setError('')
    setNotice('')
    try {
      const response = await updateFaceSettings({
        FaceMode: next.FaceMode,
        QrEnabled: true,
        SimilarityThreshold: Number(next.SimilarityThreshold),
        DistanceThreshold: Number(next.DistanceThreshold),
        AutoCapture: Boolean(next.AutoCapture),
        RequiredStableHits: Number(next.RequiredStableHits),
        CooldownSeconds: Number(next.CooldownSeconds),
      })
      setDraftSettings(response.settings)
      setNotice(response.message)
      if (response.settings.FaceMode === 'OFF') {
        setCameraOpen(false)
      }
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cài đặt.')
    } finally {
      setSavingSettings(false)
    }
  }

  const toggleCamera = async () => {
    if (savingSettings) return
    if (cameraOpen) {
      setCameraOpen(false)
      setScanResult(null)
      setCapturedImage(null)
      await saveSettings({ FaceMode: 'OFF' })
      return
    }
    setCameraError('')
    setScanResult(null)
    setCapturedImage(null)
    setCameraOpen(true)
    if (!settings || settings.FaceMode === 'OFF') {
      await saveSettings({ FaceMode: preferredMode })
    }
  }

  const syncFromAvatars = async (resyncAll: boolean) => {
    if (syncing) return
    setSyncing(true)
    setError('')
    setNotice('')
    setSyncProgress('Đang tải mô hình AI nhận diện khuôn mặt...')
    try {
      await loadFaceModels()
      const targets = members.filter(
        (member) =>
          member.TrangThai === 'ACTIVE' &&
          member.AnhDaiDien &&
          (resyncAll || !member.HasFace)
      )
      if (!targets.length) {
        setNotice('Tất cả hội viên có ảnh đại diện đều đã được đồng bộ khuôn mặt.')
        return
      }
      let synced = 0
      let noFace = 0
      let failed = 0
      for (let i = 0; i < targets.length; i += 1) {
        const member = targets[i]
        setSyncProgress(`Đang đồng bộ ${i + 1}/${targets.length}: ${member.HoTen}...`)
        const imageUrl = resolveBackendImageUrl(member.AnhDaiDien)
        if (!imageUrl) {
          failed += 1
          continue
        }
        try {
          const descriptor = await extractFaceFromImageUrl(imageUrl)
          if (!descriptor) {
            noFace += 1
            continue
          }
          await enrollMemberFace(member.HoiVienID, descriptor, member.AnhDaiDien || undefined)
          synced += 1
        } catch {
          failed += 1
        }
      }
      await loadData()
      setNotice(
        `Đồng bộ hoàn tất: ${synced} thành công` +
          (noFace ? `, ${noFace} ảnh chưa phát hiện rõ khuôn mặt` : '') +
          (failed ? `, ${failed} lỗi tải ảnh` : '') +
          '.'
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đồng bộ khuôn mặt.')
    } finally {
      setSyncProgress('')
      setSyncing(false)
    }
  }

  const handleRemoveFace = async (member: FaceMember) => {
    setError('')
    setNotice('')
    try {
      await removeMemberFace(member.HoiVienID)
      setNotice(`Đã xóa dữ liệu khuôn mặt của ${member.HoTen}.`)
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa dữ liệu khuôn mặt.')
    }
  }

  // Open / close main monitoring camera
  useEffect(() => {
    if (!cameraOpen || settings?.FaceMode === 'OFF') return

    let mounted = true
    let stream: MediaStream | null = null

    const init = async () => {
      try {
        const [media] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: { width: 1280, height: 720, facingMode: 'user' },
            audio: false,
          }),
          loadFaceModels().then(() => {
            if (mounted) setModelsReady(true)
          }),
        ])
        if (!mounted) {
          media.getTracks().forEach((track) => track.stop())
          return
        }
        stream = media
        if (videoRef.current) {
          videoRef.current.srcObject = media
          await videoRef.current.play().catch(() => undefined)
          if (mounted) setCameraReady(true)
        }
      } catch (err) {
        if (!mounted) return
        const message = err instanceof Error ? err.message : String(err)
        setCameraError(
          message.includes('Permission') || message.includes('NotAllowed')
            ? 'Trình duyệt chưa được cấp quyền truy cập Camera.'
            : 'Không thể khởi động Camera hoặc tải mô hình nhận diện.'
        )
      }
    }

    void init()

    return () => {
      mounted = false
      stream?.getTracks().forEach((track) => track.stop())
      setCameraReady(false)
      setLiveFaces([])
      setStableHits(0)
      stableHitsRef.current = 0
    }
  }, [cameraOpen, settings?.FaceMode])

  const captureAndRecognize = useCallback(async () => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas || processingRef.current || !video.videoWidth) return
    processingRef.current = true
    setProcessingFrame(true)
    setError('')
    try {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const shotUrl = canvas.toDataURL('image/jpeg', 0.85)
      setCapturedImage(shotUrl)

      const extracted = await extractFaceDescriptor(canvas)
      if (!extracted) {
        setCapturedFaces([])
        setScanResult({
          matched: false,
          eligible: false,
          checkedIn: false,
          requiresConfirmation: false,
          similarity: 0,
          distance: 1,
          reason: 'Không phát hiện rõ khuôn mặt trong khung hình vừa chụp.',
          member: null,
          checkin: null,
        })
        return
      }

      setCapturedFaces(extracted.boxes)
      const result = await recognizeFace(extracted.descriptor)
      setScanResult(result)
      if (result.checkedIn) {
        onCheckInSuccess()
      }
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi khi nhận diện khuôn mặt.')
    } finally {
      const cooldownSec = settings?.CooldownSeconds ?? 5
      cooldownUntilRef.current = Date.now() + cooldownSec * 1000
      stableHitsRef.current = 0
      setStableHits(0)
      processingRef.current = false
      setProcessingFrame(false)
    }
  }, [loadData, onCheckInSuccess, settings?.CooldownSeconds])

  // Live face box detection & optional auto-capture loop
  useEffect(() => {
    if (!cameraOpen || !cameraReady || !modelsReady || settings?.FaceMode === 'OFF') return
    let active = true
    let timer: number | null = null

    const tick = async () => {
      if (!active) return
      const video = videoRef.current
      if (video && !processingRef.current) {
        try {
          const faces = await detectLiveFaces(video)
          if (!active) return
          setLiveFaces(faces)
          const bestProb = faces.reduce((best, f) => Math.max(best, f.probability), 0)
          const canAuto =
            Boolean(settings?.AutoCapture) &&
            !scanResult?.requiresConfirmation &&
            Date.now() >= cooldownUntilRef.current
          if (canAuto && bestProb >= 0.65) {
            stableHitsRef.current += 1
          } else {
            stableHitsRef.current = 0
          }
          setStableHits(stableHitsRef.current)
          if (canAuto && stableHitsRef.current >= (settings?.RequiredStableHits || 2)) {
            await captureAndRecognize()
          }
        } catch {
          // Ignore transient frame detection errors
        }
      }
      if (active) {
        timer = window.setTimeout(() => void tick(), 900)
      }
    }

    timer = window.setTimeout(() => void tick(), 400)
    return () => {
      active = false
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [
    cameraOpen,
    cameraReady,
    modelsReady,
    settings?.FaceMode,
    settings?.AutoCapture,
    settings?.RequiredStableHits,
    scanResult?.requiresConfirmation,
    captureAndRecognize,
  ])

  const handleManualConfirm = async () => {
    if (!scanResult?.member || confirmingCheckIn) return
    setConfirmingCheckIn(true)
    setError('')
    try {
      const response = await confirmFaceCheckIn(
        scanResult.member.HoiVienID,
        scanResult.similarity,
        scanResult.distance
      )
      setScanResult((prev) =>
        prev
          ? {
              ...prev,
              checkedIn: true,
              requiresConfirmation: false,
              checkin: response.data,
              member: response.member,
              reason: response.message,
            }
          : null
      )
      onCheckInSuccess()
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xác nhận Check-In.')
    } finally {
      setConfirmingCheckIn(false)
    }
  }

  // Enrollment modal webcam lifecycle
  useEffect(() => {
    if (!enrollingMember || enrollShot) return
    let mounted = true
    let stream: MediaStream | null = null

    const start = async () => {
      try {
        const [media] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: { width: 960, height: 720, facingMode: 'user' },
            audio: false,
          }),
          loadFaceModels(),
        ])
        if (!mounted) {
          media.getTracks().forEach((track) => track.stop())
          return
        }
        stream = media
        if (enrollVideoRef.current) {
          enrollVideoRef.current.srcObject = media
          await enrollVideoRef.current.play().catch(() => undefined)
        }
      } catch {
        if (mounted) setEnrollError('Không thể mở camera để chụp ảnh khuôn mặt.')
      }
    }

    void start()
    return () => {
      mounted = false
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [enrollingMember, enrollShot])

  const captureEnrollPhoto = async () => {
    const video = enrollVideoRef.current
    if (!video || !video.videoWidth || enrollBusy) return
    setEnrollBusy(true)
    setEnrollError('')
    try {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext('2d')?.drawImage(video, 0, 0)
      const shot = canvas.toDataURL('image/jpeg', 0.9)
      const extracted = await extractFaceDescriptor(canvas)
      if (!extracted) {
        setEnrollError('Không tìm thấy khuôn mặt rõ nét trong ảnh. Vui lòng nhìn thẳng và chụp lại.')
        return
      }
      setEnrollShot(shot)
      setEnrollDescriptor(extracted.descriptor)
      setEnrollFaces(extracted.boxes)
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : 'Không thể phân tích khuôn mặt.')
    } finally {
      setEnrollBusy(false)
    }
  }

  const saveEnrolledFace = async () => {
    if (!enrollingMember || !enrollDescriptor || enrollBusy) return
    setEnrollBusy(true)
    setEnrollError('')
    try {
      await enrollMemberFace(enrollingMember.HoiVienID, enrollDescriptor, 'CAMERA')
      setNotice(`Đã đăng ký khuôn mặt từ camera cho ${enrollingMember.HoTen}.`)
      setEnrollingMember(null)
      setEnrollShot(null)
      setEnrollDescriptor(null)
      setEnrollFaces([])
      await loadData()
    } catch (err) {
      setEnrollError(err instanceof Error ? err.message : 'Không thể lưu dữ liệu khuôn mặt.')
    } finally {
      setEnrollBusy(false)
    }
  }

  const runQrLookup = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim()
      if (!code || qrBusyRef.current) return
      if (qrTimerRef.current !== null) {
        window.clearTimeout(qrTimerRef.current)
        qrTimerRef.current = null
      }
      qrBusyRef.current = true
      setQrBusy(true)
      setQrError('')
      setQrNotice('')
      setQrPreview(null)
      setQrCheckedInMember(null)
      try {
        const preview = await previewQrCheckInApi(code)
        if (qrAutoConfirm && preview.eligible) {
          const result = await confirmQrCheckInApi(preview.token)
          setQrNotice(`${result.message}: ${preview.HoTen} (HV-${preview.HoiVienID}).`)
          setQrCheckedInMember(preview)
          setQrCode('')
          onCheckInSuccess()
        } else {
          setQrPreview(preview)
        }
      } catch (err) {
        setQrError(err instanceof Error ? err.message : 'Không thể kiểm tra mã QR.')
      } finally {
        qrBusyRef.current = false
        setQrBusy(false)
      }
    },
    [onCheckInSuccess, qrAutoConfirm]
  )

  const submitQrLookup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void runQrLookup(qrCode)
  }

  useEffect(() => {
    return () => {
      if (qrTimerRef.current !== null) window.clearTimeout(qrTimerRef.current)
    }
  }, [])

  const confirmQr = async () => {
    if (!qrPreview?.eligible || qrBusy) return
    setQrBusy(true)
    setQrError('')
    try {
      const confirmedMember = qrPreview
      const result = await confirmQrCheckInApi(qrPreview.token)
      setQrNotice(`${result.message}: ${confirmedMember.HoTen} (HV-${confirmedMember.HoiVienID}).`)
      setQrCheckedInMember(confirmedMember)
      setQrPreview(null)
      setQrCode('')
      onCheckInSuccess()
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'Không thể xác nhận Check-In QR.')
    } finally {
      setQrBusy(false)
    }
  }

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    if (!q) return members
    return members.filter((m) =>
      `${m.HoTen} HV-${m.HoiVienID} ${m.SoDienThoai || ''}`.toLowerCase().includes(q)
    )
  }, [members, memberSearch])

  const hasCapturedMatch = capturedFaces.some((f) => f.selected)
  const hasLiveMatch = liveFaces.some((f) => f.selected)
  const mode = settings?.FaceMode || 'OFF'

  return (
    <section className="face-checkin-panel" aria-label="Check-In khuôn mặt và mã QR">
      <div className="face-checkin-header">
        <div className="face-checkin-title">
          <div className="face-checkin-title-row">
            <h2>CHECK-IN KHUÔN MẶT & MÃ QR</h2>
            <span className="face-mode-pill active">● Mã QR: Mặc định (Luôn bật)</span>
            <span
              className={`face-mode-pill ${
                cameraOpen && mode === 'FACE_AUTO'
                  ? 'auto'
                  : cameraOpen && mode === 'FACE_VERIFY'
                    ? 'active'
                    : ''
              }`}
            >
              ● {cameraOpen ? MODE_LABELS[mode] : 'Camera: Đang tắt'}
            </span>
          </div>
          <p>
            Quét mã QR luôn sẵn sàng · Bật Camera để chạy song song nhận diện khuôn mặt · Đã đồng bộ{' '}
            <strong>
              {overview?.stats.enrolledCount ?? 0}/{overview?.stats.totalActiveMembers ?? 0}
            </strong>{' '}
            khuôn mặt · Ngưỡng tương đồng{' '}
            <strong>{settings?.SimilarityThreshold ?? 70}%</strong>
          </p>
        </div>

        <div className="face-checkin-controls">
          <button
            type="button"
            className={cameraOpen ? 'face-danger' : 'face-primary'}
            disabled={savingSettings || !settings}
            onClick={() => void toggleCamera()}
          >
            {cameraOpen ? 'Tắt Camera' : 'Bật Camera'}
          </button>

          <button type="button" onClick={() => setShowSettings((value) => !value)}>
            {showSettings ? 'Ẩn cài đặt' : '⚙ Cài đặt & Dữ liệu mặt'}
          </button>
        </div>
      </div>

      {notice && (
        <p className="face-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="face-error" role="alert">
          {error}
        </p>
      )}

      {showSettings && draftSettings && (
        <div className="face-settings-grid">
          <div className="face-card">
            <h3>Cài đặt Nhận diện khuôn mặt</h3>
            <div className="face-form-fields">
              <p style={{ margin: 0, fontSize: 12, color: 'var(--qa-muted)' }}>
                Quét mã QR luôn bật mặc định để nhân viên và hội viên có thể check-in bất kỳ lúc nào.
              </p>

              <label>
                Chế độ xử lý khi bật Camera
                <select
                  value={preferredMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as 'FACE_VERIFY' | 'FACE_AUTO'
                    setPreferredMode(nextMode)
                    try {
                      localStorage.setItem(PREFERRED_MODE_KEY, nextMode)
                    } catch {
                      /* ignore storage errors */
                    }
                    setDraftSettings({
                      ...draftSettings,
                      FaceMode: cameraOpen ? nextMode : draftSettings.FaceMode,
                    })
                  }}
                >
                  <option value="FACE_AUTO">Tự động Check-In ngay khi khuôn mặt hợp lệ</option>
                  <option value="FACE_VERIFY">Nhận diện & chờ nhân viên bấm xác nhận</option>
                </select>
              </label>

              <label>
                Ngưỡng tương đồng tối thiểu (%)
                <div className="face-range-row">
                  <input
                    type="range"
                    min={50}
                    max={95}
                    step={1}
                    value={draftSettings.SimilarityThreshold}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        SimilarityThreshold: Number(e.target.value),
                      })
                    }
                  />
                  <strong>{draftSettings.SimilarityThreshold}%</strong>
                </div>
              </label>

              <label>
                Ngưỡng khoảng cách vector (nhỏ hơn = chặt hơn)
                <div className="face-range-row">
                  <input
                    type="range"
                    min={0.35}
                    max={0.75}
                    step={0.05}
                    value={draftSettings.DistanceThreshold}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        DistanceThreshold: Number(e.target.value),
                      })
                    }
                  />
                  <strong>{Number(draftSettings.DistanceThreshold).toFixed(2)}</strong>
                </div>
              </label>

              <label className="face-checkbox-row">
                <input
                  type="checkbox"
                  checked={draftSettings.AutoCapture}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, AutoCapture: e.target.checked })
                  }
                />
                Tự động chụp khi phát hiện khuôn mặt ổn định
              </label>

              <div className="face-inline-fields">
                <label>
                  Số khung hình ổn định (1–5)
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={draftSettings.RequiredStableHits}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        RequiredStableHits: Number(e.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  Thời gian nghỉ giữa các lượt (giây)
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={draftSettings.CooldownSeconds}
                    onChange={(e) =>
                      setDraftSettings({
                        ...draftSettings,
                        CooldownSeconds: Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
            </div>
            <div>
              <button
                type="button"
                className="face-primary"
                disabled={savingSettings}
                onClick={() =>
                  void saveSettings({
                    FaceMode: cameraOpen ? preferredMode : 'OFF',
                  })
                }
              >
                {savingSettings ? 'Đang lưu…' : 'Lưu cài đặt'}
              </button>
            </div>
          </div>

          <div className="face-card">
            <h3>Đồng bộ & Đăng ký khuôn mặt hội viên</h3>
            <div className="face-sync-actions">
              <button
                type="button"
                className="face-primary"
                disabled={syncing}
                onClick={() => void syncFromAvatars(false)}
              >
                {syncing ? 'Đang đồng bộ…' : '⟳ Đồng bộ hội viên chưa có mặt'}
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void syncFromAvatars(true)}
              >
                Đồng bộ lại tất cả ảnh đại diện
              </button>
            </div>
            {syncProgress && <p className="face-notice">{syncProgress}</p>}

            <input
              type="search"
              placeholder="Tìm hội viên theo tên, SĐT hoặc HV-..."
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
            />

            <div className="face-member-list">
              {filteredMembers.map((member) => (
                <div className="face-member-row" key={member.HoiVienID}>
                  <div className="face-member-meta">
                    <strong>
                      {member.HoTen} <small>HV-{member.HoiVienID}</small>
                    </strong>
                    <small>
                      {member.HasFace ? (
                        <span className="face-badge-ok">
                          Đã lưu mặt ({member.AnhNguon === 'CAMERA' ? 'Camera' : 'Ảnh hồ sơ'})
                        </span>
                      ) : (
                        <span className="face-badge-miss">Chưa có dữ liệu mặt</span>
                      )}
                    </small>
                  </div>
                  <div className="face-member-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setEnrollingMember(member)
                        setEnrollShot(null)
                        setEnrollDescriptor(null)
                        setEnrollFaces([])
                        setEnrollError('')
                      }}
                    >
                      Chụp từ Camera
                    </button>
                    {member.HasFace && (
                      <button
                        type="button"
                        className="face-danger"
                        onClick={() => void handleRemoveFace(member)}
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!filteredMembers.length && (
                <p style={{ margin: 0, color: 'var(--qa-muted)', fontSize: 13 }}>
                  Không có hội viên phù hợp.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {cameraOpen && mode !== 'OFF' && (
        <div className="face-monitor-grid">
          <div style={{ display: 'grid', gap: 10 }}>
            <div className="face-camera-stage">
              <video ref={videoRef} autoPlay playsInline muted />
              <canvas ref={canvasRef} style={{ display: 'none' }} />

              {liveFaces.length > 0 && (
                <div className="face-live-count">{liveFaces.length} khuôn mặt trong khung</div>
              )}

              {liveFaces.map((face, index) => (
                <div
                  key={`${face.x}-${face.y}-${index}`}
                  className={`face-box ${face.selected ? 'selected' : ''}`}
                  style={{
                    left: `${face.x * 100}%`,
                    top: `${face.y * 100}%`,
                    width: `${face.width * 100}%`,
                    height: `${face.height * 100}%`,
                  }}
                >
                  <span>{faceLabel(face, hasLiveMatch)}</span>
                </div>
              ))}

              {cameraReady && modelsReady && !cameraError && (
                <div className="face-camera-overlay">
                  <div className="face-corner tl" />
                  <div className="face-corner tr" />
                  <div className="face-corner bl" />
                  <div className="face-corner br" />
                  {!processingFrame && <div className="face-scan-line" />}
                </div>
              )}

              {(!cameraReady || !modelsReady) && !cameraError && (
                <div className="face-camera-loading">
                  [ ĐANG KHỞI ĐỘNG CAMERA & MÔ HÌNH AI... ]
                </div>
              )}

              {cameraError && <div className="face-camera-loading">{cameraError}</div>}
            </div>

            <div className="face-camera-toolbar">
              <small>
                {processingFrame
                  ? 'Đang trích xuất đặc trưng & đối chiếu...'
                  : settings?.AutoCapture
                    ? `Tự động quét: ổn định ${stableHits}/${settings.RequiredStableHits} khung hình`
                    : 'Chế độ quét thủ công'}
              </small>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="face-primary"
                  disabled={!cameraReady || !modelsReady || processingFrame}
                  onClick={() => void captureAndRecognize()}
                >
                  {processingFrame ? 'Đang nhận diện…' : 'Quét & Nhận diện ngay'}
                </button>
              </div>
            </div>
          </div>

          <div className="face-result-card">
            <h3 style={{ margin: 0, fontSize: 15 }}>Kết quả nhận diện & Check-In</h3>
            {capturedImage ? (
              <div className="face-captured-preview">
                <img src={capturedImage} alt="Ảnh vừa chụp nhận diện khuôn mặt" />
                {capturedFaces.map((face, index) => (
                  <div
                    key={`${face.x}-${face.y}-${index}`}
                    className={`face-box ${face.selected ? 'selected' : ''}`}
                    style={{
                      left: `${face.x * 100}%`,
                      top: `${face.y * 100}%`,
                      width: `${face.width * 100}%`,
                      height: `${face.height * 100}%`,
                    }}
                  >
                    <span>{faceLabel(face, hasCapturedMatch)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, color: 'var(--qa-muted)', fontSize: 13 }}>
                Đưa khuôn mặt vào khung hình camera hoặc bấm “Quét & Nhận diện ngay”.
              </p>
            )}

            {scanResult && (
              <>
                <div
                  className={`face-result-banner ${
                    scanResult.checkedIn
                      ? 'success'
                      : scanResult.requiresConfirmation
                        ? 'pending'
                        : 'rejected'
                  }`}
                >
                  <strong>
                    {scanResult.checkedIn
                      ? '✓ HỢP LỆ — ĐÃ CHECK-IN'
                      : scanResult.requiresConfirmation
                        ? '● NHẬN DIỆN HỢP LỆ — CHỜ XÁC NHẬN'
                        : '✕ TỪ CHỐI'}
                  </strong>
                  <p>{scanResult.reason}</p>
                  {scanResult.similarity > 0 && (
                    <small>
                      Độ tương đồng: <b>{scanResult.similarity.toFixed(2)}%</b> · Khoảng cách:{' '}
                      <b>{scanResult.distance.toFixed(4)}</b>
                    </small>
                  )}
                </div>

                {scanResult.member && (
                  <>
                    <MemberIdentityCard
                      key={scanResult.member.HoiVienID}
                      name={scanResult.member.HoTen}
                      memberId={scanResult.member.HoiVienID}
                      phone={scanResult.member.SoDienThoai}
                      avatarPath={scanResult.member.AnhDaiDien}
                    />
                    <dl className="face-member-summary">
                      <div>
                        <dt>Gói tập</dt>
                        <dd>{scanResult.member.TenGoi}</dd>
                      </div>
                      <div>
                        <dt>Hạn sử dụng</dt>
                        <dd>
                          {scanResult.member.NgayKetThuc || '—'} ({scanResult.member.SoNgayConLai}{' '}
                          ngày)
                        </dd>
                      </div>
                    </dl>
                  </>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {scanResult.requiresConfirmation && scanResult.member && (
                    <button
                      type="button"
                      className="face-primary"
                      disabled={confirmingCheckIn}
                      onClick={() => void handleManualConfirm()}
                    >
                      {confirmingCheckIn ? 'Đang xác nhận…' : '✓ Xác nhận Check-In'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setScanResult(null)
                      setCapturedImage(null)
                      setCapturedFaces([])
                      cooldownUntilRef.current = 0
                    }}
                  >
                    Quét lượt tiếp theo
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="face-qr-card">
        <div className="face-checkin-header">
          <h3 style={{ margin: 0, fontSize: 15 }}>
            Check-In bằng Mã QR {cameraOpen && mode !== 'OFF' ? '(Hoạt động song song cùng Camera)' : ''}
          </h3>
          <label className="face-checkbox-row">
            <input
              type="checkbox"
              checked={qrAutoConfirm}
              onChange={(e) => setQrAutoConfirm(e.target.checked)}
            />
            Tự động Check-In ngay khi mã QR hợp lệ
          </label>
        </div>
        <form className="face-qr-form" onSubmit={submitQrLookup}>
          <input
            type="text"
            aria-label="Mã QR hoặc mã ngắn Check-In"
            placeholder="Dán hoặc quét mã QR-…-… / token QR hội viên (tự động kiểm tra)"
            maxLength={255}
            value={qrCode}
            disabled={qrBusy}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text').trim()
              if (!pasted) return
              e.preventDefault()
              setQrCode(pasted)
              setQrError('')
              setQrNotice('')
              void runQrLookup(pasted)
            }}
            onChange={(e) => {
              const value = e.target.value
              setQrCode(value)
              setQrError('')
              setQrNotice('')
              if (qrTimerRef.current !== null) {
                window.clearTimeout(qrTimerRef.current)
                qrTimerRef.current = null
              }
              const trimmed = value.trim()
              if (!trimmed) {
                setQrPreview(null)
                return
              }
              if (
                /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(trimmed) ||
                /^QR-[0-9A-Z]{1,10}-[0-9A-F]{8}$/i.test(trimmed)
              ) {
                void runQrLookup(trimmed)
              } else if (trimmed.length >= 6) {
                qrTimerRef.current = window.setTimeout(() => {
                  void runQrLookup(trimmed)
                }, 450)
              }
            }}
          />
          {qrBusy && (
            <small style={{ color: 'var(--qa-primary)', fontWeight: 600 }}>
              Đang kiểm tra mã QR…
            </small>
          )}
        </form>
        {qrNotice && (
          <div className="face-result-card">
            <p className="face-notice" role="status">
              {qrNotice}
            </p>
            {qrCheckedInMember && (
              <div className="face-qr-result-layout">
                <MemberAvatarBox
                  key={qrCheckedInMember.HoiVienID}
                  name={qrCheckedInMember.HoTen}
                  avatarPath={qrCheckedInMember.AnhDaiDien}
                />
                <div className="face-qr-details-col">
                  <div className="face-qr-member-head">
                    <h4>{qrCheckedInMember.HoTen}</h4>
                    <p>
                      HV{String(qrCheckedInMember.HoiVienID).padStart(5, '0')} (HV-
                      {qrCheckedInMember.HoiVienID}) ·{' '}
                      {qrCheckedInMember.SoDienThoai || 'Chưa cập nhật SĐT'}
                    </p>
                  </div>
                  <dl className="face-member-summary">
                    <div>
                      <dt>Gói tập</dt>
                      <dd>{qrCheckedInMember.TenGoi}</dd>
                    </div>
                    <div>
                      <dt>Hạn sử dụng</dt>
                      <dd>
                        {formatDate(qrCheckedInMember.NgayKetThuc)} (
                        {qrCheckedInMember.SoNgayConLai} ngày)
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}
          </div>
        )}
        {qrError && (
          <p className="face-error" role="alert">
            {qrError}
          </p>
        )}
        {qrPreview && (
          <div className="face-result-card">
            <div
              className={`face-result-banner ${
                qrPreview.eligible ? 'pending' : 'rejected'
              }`}
            >
              <strong>
                {qrPreview.eligible ? '● MÃ QR HỢP LỆ — CHỜ XÁC NHẬN' : '✕ TỪ CHỐI MÃ QR'}
              </strong>
              <p>
                {qrPreview.reasons.length
                  ? qrPreview.reasons[0].message
                  : 'Hội viên đủ điều kiện vào phòng tập.'}
              </p>
            </div>
            <div className="face-qr-result-layout">
              <MemberAvatarBox
                key={qrPreview.HoiVienID}
                name={qrPreview.HoTen}
                avatarPath={qrPreview.AnhDaiDien}
              />
              <div className="face-qr-details-col">
                <div className="face-qr-member-head">
                  <h4>{qrPreview.HoTen}</h4>
                  <p>
                    HV{String(qrPreview.HoiVienID).padStart(5, '0')} (HV-{qrPreview.HoiVienID}) ·{' '}
                    {qrPreview.SoDienThoai || 'Chưa cập nhật SĐT'}
                  </p>
                </div>
                <dl className="face-member-summary">
                  <div>
                    <dt>Gói tập</dt>
                    <dd>{qrPreview.TenGoi}</dd>
                  </div>
                  <div>
                    <dt>Hạn sử dụng</dt>
                    <dd>
                      {formatDate(qrPreview.NgayKetThuc)} ({qrPreview.SoNgayConLai} ngày)
                    </dd>
                  </div>
                  <div>
                    <dt>Thanh toán</dt>
                    <dd>{qrPreview.TrangThaiThanhToan}</dd>
                  </div>
                  <div>
                    <dt>Trạng thái gói</dt>
                    <dd>{qrPreview.TrangThaiDangKy}</dd>
                  </div>
                </dl>
                <div style={{ display: 'flex', gap: 8 }}>
                  {qrPreview.eligible && (
                    <button
                      type="button"
                      className="face-primary"
                      disabled={qrBusy}
                      onClick={() => void confirmQr()}
                    >
                      {qrBusy ? 'Đang xác nhận…' : '✓ Xác nhận Check-In QR'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={qrBusy}
                    onClick={() => {
                      setQrPreview(null)
                      setQrCode('')
                    }}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {(overview?.recentLogs?.length ?? 0) > 0 && (
        <div className="face-logs">
          <div className="face-logs-header">
            <h3>Nhật ký nhận diện gần đây</h3>
          </div>
          <div className="face-logs-list">
            {overview!.recentLogs.slice(0, 6).map((log) => (
              <div className="face-log-item" key={log.LogID}>
                <div>
                  <strong>{log.HoTen || 'Chưa xác định'}</strong> ·{' '}
                  <span style={{ color: log.KetQua === 'SUCCESS' ? '#85dfad' : '#ffb4ac' }}>
                    {log.KetQua === 'SUCCESS' ? 'Hợp lệ' : 'Từ chối'}
                  </span>{' '}
                  <small>
                    ({log.DoTuongDong.toFixed(1)}%) — {log.LyDo}
                  </small>
                </div>
                <small>{log.ThoiGian}</small>
              </div>
            ))}
          </div>
        </div>
      )}

      {enrollingMember && (
        <Modal
          title={`Đăng ký khuôn mặt: ${enrollingMember.HoTen} (HV-${enrollingMember.HoiVienID})`}
          onClose={() => {
            if (!enrollBusy) {
              setEnrollingMember(null)
              setEnrollShot(null)
            }
          }}
        >
          <div className="face-enroll-modal">
            <div className="face-camera-stage">
              {!enrollShot ? (
                <video ref={enrollVideoRef} autoPlay playsInline muted />
              ) : (
                <>
                  <img
                    src={enrollShot}
                    alt="Ảnh khuôn mặt vừa chụp"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  {enrollFaces.map((face, index) => (
                    <div
                      key={`${face.x}-${face.y}-${index}`}
                      className={`face-box ${face.selected ? 'selected' : ''}`}
                      style={{
                        left: `${face.x * 100}%`,
                        top: `${face.y * 100}%`,
                        width: `${face.width * 100}%`,
                        height: `${face.height * 100}%`,
                      }}
                    >
                      <span>{face.selected ? 'Mặt được chọn' : 'Phát hiện'}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
            {enrollError && <p className="face-error">{enrollError}</p>}
            <footer>
              {!enrollShot ? (
                <>
                  <button
                    type="button"
                    disabled={enrollBusy}
                    onClick={() => setEnrollingMember(null)}
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    className="face-primary"
                    disabled={enrollBusy}
                    onClick={() => void captureEnrollPhoto()}
                  >
                    {enrollBusy ? 'Đang xử lý…' : 'Chụp khuôn mặt'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={enrollBusy}
                    onClick={() => {
                      setEnrollShot(null)
                      setEnrollDescriptor(null)
                      setEnrollFaces([])
                    }}
                  >
                    Chụp lại
                  </button>
                  <button
                    type="button"
                    className="face-primary"
                    disabled={enrollBusy}
                    onClick={() => void saveEnrolledFace()}
                  >
                    {enrollBusy ? 'Đang lưu…' : 'Lưu dữ liệu khuôn mặt'}
                  </button>
                </>
              )}
            </footer>
          </div>
        </Modal>
      )}
    </section>
  )
}
