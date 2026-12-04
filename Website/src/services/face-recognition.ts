type FaceApiModule = typeof import('@vladmandic/face-api')

export interface FaceBox {
  x: number
  y: number
  width: number
  height: number
  probability: number
  selected: boolean
}

const MODEL_BASE_URL = '/face-models'
let faceApiPromise: Promise<FaceApiModule> | null = null
let modelsPromise: Promise<void> | null = null

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api').catch((error) => {
      faceApiPromise = null
      throw error
    })
  }
  return faceApiPromise
}

export async function loadFaceModels(): Promise<void> {
  if (!modelsPromise) {
    modelsPromise = (async () => {
      const faceapi = await getFaceApi()
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE_URL),
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_BASE_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_BASE_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE_URL),
      ])
    })().catch((error) => {
      modelsPromise = null
      throw error
    })
  }
  return modelsPromise
}

function normalizeBox(
  box: { x: number; y: number; width: number; height: number },
  frameWidth: number,
  frameHeight: number,
  probability: number,
  selected: boolean
): FaceBox | null {
  if (!frameWidth || !frameHeight || box.width <= 1 || box.height <= 1) return null
  if (box.width >= frameWidth * 0.98 && box.height >= frameHeight * 0.98) return null
  return {
    x: Math.max(0, Math.min(1, box.x / frameWidth)),
    y: Math.max(0, Math.min(1, box.y / frameHeight)),
    width: Math.max(0, Math.min(1, box.width / frameWidth)),
    height: Math.max(0, Math.min(1, box.height / frameHeight)),
    probability,
    selected,
  }
}

export async function detectLiveFaces(video: HTMLVideoElement): Promise<FaceBox[]> {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return []
  const [faceapi] = await Promise.all([getFaceApi(), loadFaceModels()])
  const detections = await faceapi.detectAllFaces(
    video,
    new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 })
  )
  const sorted = [...detections].sort(
    (a, b) => b.box.width * b.box.height - a.box.width * a.box.height
  )
  return sorted
    .map((item, index) =>
      normalizeBox(item.box, video.videoWidth, video.videoHeight, item.score, index === 0)
    )
    .filter((item): item is FaceBox => item !== null)
}

function sourceDimensions(source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement) {
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight }
  }
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height }
  }
  return { width: source.width, height: source.height }
}

export async function extractFaceDescriptor(
  source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement
): Promise<{ descriptor: number[]; boxes: FaceBox[] } | null> {
  const [faceapi] = await Promise.all([getFaceApi(), loadFaceModels()])
  const { width, height } = sourceDimensions(source)
  if (!width || !height) return null

  let results = await faceapi
    .detectAllFaces(source, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45 }))
    .withFaceLandmarks()
    .withFaceDescriptors()

  if (!results.length) {
    results = await faceapi
      .detectAllFaces(source, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }))
      .withFaceLandmarks()
      .withFaceDescriptors()
  }

  if (!results.length) return null

  const sorted = [...results].sort(
    (a, b) =>
      b.detection.box.width * b.detection.box.height -
      a.detection.box.width * a.detection.box.height
  )
  const best = sorted[0]
  const boxes = sorted
    .map((item, index) =>
      normalizeBox(item.detection.box, width, height, item.detection.score, index === 0)
    )
    .filter((item): item is FaceBox => item !== null)

  return {
    descriptor: Array.from(best.descriptor),
    boxes,
  }
}

export async function extractFaceFromImageUrl(url: string): Promise<number[] | null> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Không thể tải ảnh hội viên.'))
    img.src = url
  })
  const result = await extractFaceDescriptor(image)
  return result?.descriptor || null
}
