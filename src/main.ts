import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision'
import './styles.css'

type AppMode = 'idle' | 'starting' | 'camera' | 'simulation' | 'error'

type FaceBox = {
  x: number
  y: number
  width: number
  height: number
}

type Rgb = {
  r: number
  g: number
  b: number
}

type SignalSample = Rgb & {
  t: number
  motion: number
  brightness: number
}

type SignalResult = {
  bpm: number | null
  quality: number
  waveform: number[]
  duration: number
  stability: number
  brightness: number
}

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('Missing app root')
}

app.innerHTML = `
  <div class="app-shell">
    <header class="topbar">
      <a class="brand" href="#" aria-label="Pulse Lens 首页">
        <span class="brand-mark" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span>
        </span>
        <span class="brand-copy">
          <strong>PULSE / LENS</strong>
          <small>REMOTE PHOTOPLETHYSMOGRAPHY</small>
        </span>
      </a>
      <div class="topbar-meta">
        <span class="privacy-chip">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2M6 10h12v10H6z"/></svg>
          仅在此设备处理
        </span>
        <span class="build-label">实验原型 · 01</span>
      </div>
    </header>

    <main>
      <section class="intro" aria-labelledby="page-title">
        <div>
          <p class="eyebrow"><span></span> 摄像头生理信号实验</p>
          <h1 id="page-title">看见藏在<br />脸上的<span>心跳</span></h1>
        </div>
        <div class="intro-copy">
          <p>普通摄像头捕捉肉眼不可见的肤色变化，估算你的脉搏节律。</p>
          <p class="quiet">无需穿戴设备。无需上传视频。</p>
        </div>
      </section>

      <section class="workspace" aria-label="脉搏测量工作区">
        <div class="camera-panel">
          <div class="panel-heading">
            <div>
              <span class="panel-index">01</span>
              <h2>面部采样</h2>
            </div>
            <div class="live-status" id="live-status" data-state="idle">
              <span></span><b>等待开始</b>
            </div>
          </div>

          <div class="camera-stage" id="camera-stage">
            <video id="camera-video" muted playsinline aria-label="摄像头实时画面"></video>
            <canvas id="magnified-video" aria-label="经过算法显色放大的摄像头画面"></canvas>
            <canvas id="face-overlay" aria-hidden="true"></canvas>

            <div class="camera-placeholder" id="camera-placeholder">
              <div class="placeholder-visual" aria-hidden="true">
                <span class="face-oval"></span>
                <span class="face-axis axis-x"></span>
                <span class="face-axis axis-y"></span>
                <i class="roi-dot dot-one"></i>
                <i class="roi-dot dot-two"></i>
                <i class="roi-dot dot-three"></i>
              </div>
              <div class="placeholder-copy">
                <h3>准备读取微弱肤色变化</h3>
                <p>请正对摄像头，保持环境光稳定</p>
              </div>
              <div class="start-actions">
                <button class="primary-button" id="start-camera" type="button">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 10l4.5-2.5v9L15 14M4 6h11v12H4z"/></svg>
                  开启摄像头
                </button>
                <button class="text-button" id="start-simulation" type="button">先看模拟效果</button>
              </div>
            </div>

            <div class="stage-hud" id="stage-hud" hidden>
              <div class="hud-label"><span>ROI</span> 三点皮肤采样</div>
              <div class="hud-boost" id="hud-boost" hidden><span></span> 算法显色 ×40</div>
              <div class="hud-timer" id="hud-timer">00:00</div>
            </div>

            <div class="permission-error" id="permission-error" hidden>
              <span class="error-code">CAM / ERROR</span>
              <h3>无法开启摄像头</h3>
              <p id="error-message">请在浏览器地址栏中允许摄像头权限，然后重试。</p>
              <button class="secondary-button" id="retry-camera" type="button">重新尝试</button>
            </div>
          </div>

          <div class="camera-controls">
            <div class="condition" id="condition-face">
              <span class="condition-icon">◎</span>
              <div><small>人脸</small><b>等待</b></div>
            </div>
            <div class="condition" id="condition-light">
              <span class="condition-icon">☼</span>
              <div><small>光线</small><b>等待</b></div>
            </div>
            <div class="condition" id="condition-motion">
              <span class="condition-icon">⌁</span>
              <div><small>稳定度</small><b>等待</b></div>
            </div>
            <div class="control-actions">
              <button class="boost-button" id="toggle-boost" type="button" aria-pressed="false" disabled>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.5-5 9-5 9 5 9 5-3.5 5-9 5-9-5-9-5Z"/><circle cx="12" cy="12" r="2.5"/></svg>
                <span>微脉搏显色</span><b>×40</b>
              </button>
              <button class="icon-button" id="switch-camera" type="button" title="切换摄像头" disabled>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8a8 8 0 0 1 13-3l2 2M20 16a8 8 0 0 1-13 3l-2-2M19 3v4h-4M5 21v-4h4"/></svg>
              </button>
              <button class="stop-button" id="stop-camera" type="button" disabled>停止</button>
            </div>
          </div>
        </div>

        <aside class="signal-panel" aria-label="实时信号">
          <div class="panel-heading signal-heading">
            <div>
              <span class="panel-index">02</span>
              <h2>实时信号</h2>
            </div>
            <span class="sample-rate" id="sample-rate">0 FPS</span>
          </div>

          <div class="bpm-block">
            <div class="bpm-orbit" id="bpm-orbit">
              <span class="orbit-dot"></span>
              <div class="bpm-value">
                <strong id="bpm-value">--</strong>
                <small>BPM</small>
              </div>
            </div>
            <div class="bpm-copy">
              <p id="reading-label">等待信号</p>
              <span id="reading-help">开始后保持静止 10–20 秒</span>
            </div>
          </div>

          <div class="wave-card">
            <div class="wave-meta">
              <span>rPPG / CHROMINANCE</span>
              <span id="window-length">窗口 0.0s</span>
            </div>
            <canvas id="signal-chart" aria-label="实时脉搏波形"></canvas>
            <div class="chart-axis"><span>-10s</span><span>-5s</span><span>现在</span></div>
          </div>

          <div class="quality-block">
            <div class="quality-heading">
              <div>
                <span>信号质量</span>
                <small id="quality-note">等待有效采样</small>
              </div>
              <strong id="quality-value">0%</strong>
            </div>
            <div class="quality-track" aria-hidden="true"><span id="quality-bar"></span></div>
          </div>

          <div class="how-it-works">
            <p class="section-label">正在发生什么</p>
            <ol>
              <li data-step="1"><span>1</span><div><b>定位皮肤区域</b><small>额头与双颊</small></div></li>
              <li data-step="2"><span>2</span><div><b>追踪颜色微变</b><small>RGB 时序采样</small></div></li>
              <li data-step="3"><span>3</span><div><b>寻找周期峰值</b><small>42–180 BPM</small></div></li>
            </ol>
          </div>
        </aside>
      </section>

      <section class="notes" aria-label="使用说明">
        <div class="note-lead">
          <span>获得更好结果</span>
          <p>让脸部占据画面中央，避免说话与晃动。柔和、稳定的正面光线效果最好。</p>
        </div>
        <div class="note-item"><b>01</b><p>摘下反光眼镜<br />避开强烈背光</p></div>
        <div class="note-item"><b>02</b><p>保持头部稳定<br />至少测量 10 秒</p></div>
        <div class="note-item"><b>03</b><p>仅供技术演示<br />不可用于医疗判断</p></div>
      </section>
    </main>

    <footer>
      <span>PULSE LENS / BROWSER RPPG LAB</span>
      <p>实验性心率估算，不是医疗器械。若身体不适，请使用合规设备并咨询专业人员。</p>
    </footer>
  </div>
`

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Missing element: ${id}`)
  return element as T
}

const video = byId<HTMLVideoElement>('camera-video')
const magnifiedVideo = byId<HTMLCanvasElement>('magnified-video')
const faceOverlay = byId<HTMLCanvasElement>('face-overlay')
const signalChart = byId<HTMLCanvasElement>('signal-chart')
const cameraStage = byId<HTMLDivElement>('camera-stage')
const placeholder = byId<HTMLDivElement>('camera-placeholder')
const stageHud = byId<HTMLDivElement>('stage-hud')
const hudBoost = byId<HTMLDivElement>('hud-boost')
const permissionError = byId<HTMLDivElement>('permission-error')
const errorMessage = byId<HTMLParagraphElement>('error-message')
const startCameraButton = byId<HTMLButtonElement>('start-camera')
const simulationButton = byId<HTMLButtonElement>('start-simulation')
const retryButton = byId<HTMLButtonElement>('retry-camera')
const stopButton = byId<HTMLButtonElement>('stop-camera')
const switchButton = byId<HTMLButtonElement>('switch-camera')
const boostButton = byId<HTMLButtonElement>('toggle-boost')
const liveStatus = byId<HTMLDivElement>('live-status')
const hudTimer = byId<HTMLDivElement>('hud-timer')
const sampleRate = byId<HTMLSpanElement>('sample-rate')
const bpmValue = byId<HTMLElement>('bpm-value')
const bpmOrbit = byId<HTMLDivElement>('bpm-orbit')
const readingLabel = byId<HTMLParagraphElement>('reading-label')
const readingHelp = byId<HTMLSpanElement>('reading-help')
const windowLength = byId<HTMLSpanElement>('window-length')
const qualityNote = byId<HTMLElement>('quality-note')
const qualityValue = byId<HTMLElement>('quality-value')
const qualityBar = byId<HTMLSpanElement>('quality-bar')
const conditionFace = byId<HTMLDivElement>('condition-face')
const conditionLight = byId<HTMLDivElement>('condition-light')
const conditionMotion = byId<HTMLDivElement>('condition-motion')

const captureCanvas = document.createElement('canvas')
const captureContext = captureCanvas.getContext('2d', { willReadFrequently: true })!
const magnifiedContext = magnifiedVideo.getContext('2d')!
const overlayContext = faceOverlay.getContext('2d')!
const chartContext = signalChart.getContext('2d')!

if (!captureContext || !magnifiedContext || !overlayContext || !chartContext) {
  throw new Error('Canvas is not supported in this browser')
}

let mode: AppMode = 'idle'
let stream: MediaStream | null = null
let faceDetector: FaceDetector | null = null
let detectorPromise: Promise<FaceDetector> | null = null
let faceBox: FaceBox | null = null
let previousFaceBox: FaceBox | null = null
let animationFrame = 0
let lastFrameAt = 0
let lastDetectionAt = 0
let lastAnalysisAt = 0
let sessionStartedAt = 0
let activeDeviceId: string | undefined
let samples: SignalSample[] = []
let smoothedBpm: number | null = null
let fpsHistory: number[] = []
let latestWaveform: number[] = []
let magnificationEnabled = false
let magnifyFast = new Float32Array(0)
let magnifySlow = new Float32Array(0)

const resolveAsset = (path: string) =>
  new URL(`${import.meta.env.BASE_URL}${path}`, window.location.href).toString()

const detectorReady = () => {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(resolveAsset('wasm'))
      const detector = await FaceDetector.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: resolveAsset('models/blaze_face_short_range.tflite'),
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.55,
        minSuppressionThreshold: 0.3,
      })
      faceDetector = detector
      return detector
    })()
  }
  return detectorPromise
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

const mix = (from: number, to: number, amount: number) =>
  from + (to - from) * amount

const setStatus = (state: string, label: string) => {
  liveStatus.dataset.state = state
  const copy = liveStatus.querySelector('b')
  if (copy) copy.textContent = label
}

const setCondition = (
  element: HTMLDivElement,
  label: string,
  state: 'idle' | 'good' | 'warn',
) => {
  element.dataset.state = state
  const copy = element.querySelector('b')
  if (copy) copy.textContent = label
}

const setActiveStep = (activeStep: number) => {
  document.querySelectorAll<HTMLElement>('.how-it-works li').forEach((item) => {
    const step = Number(item.dataset.step)
    item.dataset.state = step <= activeStep ? 'active' : 'idle'
  })
}

const resetMagnification = () => {
  magnifyFast = new Float32Array(0)
  magnifySlow = new Float32Array(0)
  magnifiedContext.clearRect(0, 0, magnifiedVideo.width, magnifiedVideo.height)
}

const setMagnification = (enabled: boolean) => {
  magnificationEnabled = enabled && mode === 'camera'
  boostButton.setAttribute('aria-pressed', String(magnificationEnabled))
  boostButton.classList.toggle('active', magnificationEnabled)
  magnifiedVideo.classList.toggle('visible', magnificationEnabled)
  hudBoost.hidden = !magnificationEnabled
  cameraStage.classList.toggle('boost-active', magnificationEnabled)
  resetMagnification()
}

const resetMeasurement = () => {
  samples = []
  smoothedBpm = null
  faceBox = null
  previousFaceBox = null
  fpsHistory = []
  latestWaveform = []
  setMagnification(false)
  lastAnalysisAt = 0
  bpmValue.textContent = '--'
  bpmOrbit.classList.remove('has-pulse')
  bpmOrbit.style.removeProperty('--pulse-duration')
  readingLabel.textContent = '等待信号'
  readingHelp.textContent = '开始后保持静止 10–20 秒'
  qualityValue.textContent = '0%'
  qualityBar.style.width = '0%'
  qualityNote.textContent = '等待有效采样'
  windowLength.textContent = '窗口 0.0s'
  sampleRate.textContent = '0 FPS'
  hudTimer.textContent = '00:00'
  setActiveStep(0)
  setCondition(conditionFace, '等待', 'idle')
  setCondition(conditionLight, '等待', 'idle')
  setCondition(conditionMotion, '等待', 'idle')
  drawChart([])
}

const prepareRunningUi = (simulation: boolean) => {
  placeholder.hidden = true
  permissionError.hidden = true
  stageHud.hidden = false
  cameraStage.dataset.mode = simulation ? 'simulation' : 'camera'
  stopButton.disabled = false
  switchButton.disabled = simulation
  boostButton.disabled = simulation
  setStatus('live', simulation ? '模拟信号' : '正在采样')
  readingLabel.textContent = '建立信号窗口'
  readingHelp.textContent = '请自然呼吸并保持头部稳定'
  setActiveStep(1)
}

const formatTimer = (elapsedMs: number) => {
  const totalSeconds = Math.floor(elapsedMs / 1000)
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0')
  const seconds = (totalSeconds % 60).toString().padStart(2, '0')
  return `${minutes}:${seconds}`
}

const getFaceRegions = (box: FaceBox): FaceBox[] => {
  const { x, y, width, height } = box
  return [
    { x: x + width * 0.3, y: y + height * 0.12, width: width * 0.4, height: height * 0.17 },
    { x: x + width * 0.16, y: y + height * 0.48, width: width * 0.24, height: height * 0.18 },
    { x: x + width * 0.6, y: y + height * 0.48, width: width * 0.24, height: height * 0.18 },
  ]
}

const smoothFaceBox = (next: FaceBox): FaceBox => {
  if (!faceBox) return next
  const amount = 0.28
  return {
    x: mix(faceBox.x, next.x, amount),
    y: mix(faceBox.y, next.y, amount),
    width: mix(faceBox.width, next.width, amount),
    height: mix(faceBox.height, next.height, amount),
  }
}

const detectFace = (timestamp: number) => {
  if (!faceDetector || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
  const result = faceDetector.detectForVideo(video, timestamp)
  const detected = result.detections[0]?.boundingBox
  if (!detected) {
    faceBox = null
    return
  }
  faceBox = smoothFaceBox({
    x: clamp(detected.originX, 0, video.videoWidth),
    y: clamp(detected.originY, 0, video.videoHeight),
    width: clamp(detected.width, 0, video.videoWidth),
    height: clamp(detected.height, 0, video.videoHeight),
  })
}

const averageRegion = (region: FaceBox, scaleX: number, scaleY: number): Rgb => {
  const x = clamp(Math.floor(region.x * scaleX), 0, captureCanvas.width - 1)
  const y = clamp(Math.floor(region.y * scaleY), 0, captureCanvas.height - 1)
  const width = clamp(Math.floor(region.width * scaleX), 1, captureCanvas.width - x)
  const height = clamp(Math.floor(region.height * scaleY), 1, captureCanvas.height - y)
  const pixels = captureContext.getImageData(x, y, width, height).data

  let r = 0
  let g = 0
  let b = 0
  let count = 0

  for (let index = 0; index < pixels.length; index += 16) {
    const red = pixels[index]
    const green = pixels[index + 1]
    const blue = pixels[index + 2]
    const maximum = Math.max(red, green, blue)
    const minimum = Math.min(red, green, blue)
    const chroma = maximum - minimum
    const looksLikeSkin = red > 35 && green > 25 && blue > 18 && maximum < 248 && chroma > 4

    if (looksLikeSkin) {
      r += red
      g += green
      b += blue
      count += 1
    }
  }

  if (count === 0) return { r: 0, g: 0, b: 0 }
  return { r: r / count, g: g / count, b: b / count }
}

const faceMotion = (box: FaceBox) => {
  if (!previousFaceBox) {
    previousFaceBox = { ...box }
    return 0
  }
  const currentCenterX = box.x + box.width / 2
  const currentCenterY = box.y + box.height / 2
  const previousCenterX = previousFaceBox.x + previousFaceBox.width / 2
  const previousCenterY = previousFaceBox.y + previousFaceBox.height / 2
  const positionDelta = Math.hypot(currentCenterX - previousCenterX, currentCenterY - previousCenterY)
  const sizeDelta = Math.abs(box.width - previousFaceBox.width) + Math.abs(box.height - previousFaceBox.height)
  previousFaceBox = { ...box }
  return clamp((positionDelta + sizeDelta * 0.35) / Math.max(1, box.width * 0.025), 0, 1)
}

const sampleCamera = (timestamp: number) => {
  if (!faceBox || video.videoWidth === 0 || video.videoHeight === 0) return

  captureCanvas.width = 320
  captureCanvas.height = Math.max(180, Math.round(320 * (video.videoHeight / video.videoWidth)))
  captureContext.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height)

  if (magnificationEnabled) renderMagnifiedFrame()

  const scaleX = captureCanvas.width / video.videoWidth
  const scaleY = captureCanvas.height / video.videoHeight
  const readings = getFaceRegions(faceBox).map((region) => averageRegion(region, scaleX, scaleY))
  const valid = readings.filter((reading) => reading.r + reading.g + reading.b > 0)
  if (valid.length < 2) return

  const rgb = valid.reduce(
    (total, reading) => ({
      r: total.r + reading.r / valid.length,
      g: total.g + reading.g / valid.length,
      b: total.b + reading.b / valid.length,
    }),
    { r: 0, g: 0, b: 0 },
  )
  const brightness = (rgb.r + rgb.g + rgb.b) / 3

  samples.push({
    ...rgb,
    t: timestamp,
    motion: faceMotion(faceBox),
    brightness,
  })
  samples = samples.filter((sample) => timestamp - sample.t <= 20_000)
}

const renderMagnifiedFrame = () => {
  const width = captureCanvas.width
  const height = captureCanvas.height
  if (!width || !height) return

  if (magnifiedVideo.width !== width || magnifiedVideo.height !== height) {
    magnifiedVideo.width = width
    magnifiedVideo.height = height
    resetMagnification()
  }

  const frame = captureContext.getImageData(0, 0, width, height)
  const pixels = frame.data
  const channelCount = width * height * 3
  const initializing = magnifyFast.length !== channelCount

  if (initializing) {
    magnifyFast = new Float32Array(channelCount)
    magnifySlow = new Float32Array(channelCount)
  }

  const scaledFace = faceBox
    ? {
        x: faceBox.x * (width / video.videoWidth),
        y: faceBox.y * (height / video.videoHeight),
        width: faceBox.width * (width / video.videoWidth),
        height: faceBox.height * (height / video.videoHeight),
      }
    : null
  const centerX = scaledFace ? scaledFace.x + scaledFace.width / 2 : 0
  const centerY = scaledFace ? scaledFace.y + scaledFace.height * 0.48 : 0
  const radiusX = scaledFace ? scaledFace.width * 0.43 : 1
  const radiusY = scaledFace ? scaledFace.height * 0.43 : 1
  const fastAlpha = 0.42
  const slowAlpha = 0.075
  const gain = 40

  for (let pixelIndex = 0, channelIndex = 0; pixelIndex < pixels.length; pixelIndex += 4, channelIndex += 3) {
    const red = pixels[pixelIndex]
    const green = pixels[pixelIndex + 1]
    const blue = pixels[pixelIndex + 2]

    if (initializing) {
      magnifyFast[channelIndex] = red
      magnifyFast[channelIndex + 1] = green
      magnifyFast[channelIndex + 2] = blue
      magnifySlow[channelIndex] = red
      magnifySlow[channelIndex + 1] = green
      magnifySlow[channelIndex + 2] = blue
      continue
    }

    magnifyFast[channelIndex] += fastAlpha * (red - magnifyFast[channelIndex])
    magnifyFast[channelIndex + 1] += fastAlpha * (green - magnifyFast[channelIndex + 1])
    magnifyFast[channelIndex + 2] += fastAlpha * (blue - magnifyFast[channelIndex + 2])
    magnifySlow[channelIndex] += slowAlpha * (red - magnifySlow[channelIndex])
    magnifySlow[channelIndex + 1] += slowAlpha * (green - magnifySlow[channelIndex + 1])
    magnifySlow[channelIndex + 2] += slowAlpha * (blue - magnifySlow[channelIndex + 2])

    if (!scaledFace) continue
    const flatIndex = pixelIndex / 4
    const x = flatIndex % width
    const y = Math.floor(flatIndex / width)
    const ellipseDistance = ((x - centerX) / radiusX) ** 2 + ((y - centerY) / radiusY) ** 2
    const maximum = Math.max(red, green, blue)
    const minimum = Math.min(red, green, blue)
    const looksLikeSkin = red > 35 && green > 25 && blue > 18 && maximum < 248 && maximum - minimum > 4

    if (ellipseDistance <= 1 && looksLikeSkin) {
      const bandR = magnifyFast[channelIndex] - magnifySlow[channelIndex]
      const bandG = magnifyFast[channelIndex + 1] - magnifySlow[channelIndex + 1]
      const bandB = magnifyFast[channelIndex + 2] - magnifySlow[channelIndex + 2]
      const luminanceBand = bandR * 0.299 + bandG * 0.587 + bandB * 0.114
      pixels[pixelIndex] = red + (bandR - luminanceBand) * gain
      pixels[pixelIndex + 1] = green + (bandG - luminanceBand) * gain
      pixels[pixelIndex + 2] = blue + (bandB - luminanceBand) * gain
    }
  }

  magnifiedContext.putImageData(frame, 0, 0)
}

const standardDeviation = (values: number[]) => {
  if (values.length === 0) return 0
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length)
}

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0

const extractPulseWave = (windowSamples: SignalSample[]) => {
  const meanR = mean(windowSamples.map((sample) => sample.r)) || 1
  const meanG = mean(windowSamples.map((sample) => sample.g)) || 1
  const meanB = mean(windowSamples.map((sample) => sample.b)) || 1
  const s1 = windowSamples.map((sample) => sample.g / meanG - sample.b / meanB)
  const s2 = windowSamples.map(
    (sample) => sample.g / meanG + sample.b / meanB - 2 * (sample.r / meanR),
  )
  const alpha = standardDeviation(s1) / Math.max(standardDeviation(s2), 0.000001)
  const raw = s1.map((value, index) => value + alpha * s2[index])

  return raw.map((value, index) => {
    const timestamp = windowSamples[index].t
    let localSum = 0
    let localCount = 0
    for (let cursor = index; cursor >= 0; cursor -= 1) {
      if (timestamp - windowSamples[cursor].t > 1200) break
      localSum += raw[cursor]
      localCount += 1
    }
    const detrended = value - localSum / Math.max(localCount, 1)
    const before = raw[Math.max(0, index - 1)]
    const after = raw[Math.min(raw.length - 1, index + 1)]
    return detrended * 0.6 + ((before + after) / 2 - localSum / Math.max(localCount, 1)) * 0.4
  })
}

const spectralPower = (
  wave: number[],
  windowSamples: SignalSample[],
  bpm: number,
) => {
  const omega = 2 * Math.PI * (bpm / 60)
  const start = windowSamples[0].t
  let cosine = 0
  let sine = 0
  for (let index = 0; index < wave.length; index += 1) {
    const seconds = (windowSamples[index].t - start) / 1000
    cosine += wave[index] * Math.cos(omega * seconds)
    sine += wave[index] * Math.sin(omega * seconds)
  }
  return (cosine ** 2 + sine ** 2) / Math.max(wave.length, 1)
}

const analyzeSignal = (timestamp: number): SignalResult => {
  const windowSamples = samples.filter((sample) => timestamp - sample.t <= 12_000)
  const duration = windowSamples.length > 1
    ? (windowSamples.at(-1)!.t - windowSamples[0].t) / 1000
    : 0
  const averageMotion = mean(windowSamples.map((sample) => sample.motion))
  const averageBrightness = mean(windowSamples.map((sample) => sample.brightness))
  const stability = clamp(1 - averageMotion * 1.6, 0, 1)
  const lightQuality = clamp(1 - Math.abs(125 - averageBrightness) / 115, 0, 1)

  if (windowSamples.length < 60 || duration < 2) {
    return {
      bpm: null,
      quality: clamp((duration / 8) * 30, 0, 30),
      waveform: [],
      duration,
      stability,
      brightness: averageBrightness,
    }
  }

  const waveform = extractPulseWave(windowSamples)
  const spectrum: { bpm: number; power: number }[] = []
  for (let bpm = 42; bpm <= 180; bpm += 1) {
    spectrum.push({ bpm, power: spectralPower(waveform, windowSamples, bpm) })
  }
  spectrum.sort((a, b) => b.power - a.power)
  let peak = spectrum[0]

  if (peak.bpm > 105) {
    const half = spectrum.find((item) => Math.abs(item.bpm - peak.bpm / 2) <= 1)
    if (half && half.power > peak.power * 0.42) peak = half
  }

  const totalPower = spectrum.reduce((sum, item) => sum + item.power, 0)
  const nearPeakPower = spectrum
    .filter((item) => Math.abs(item.bpm - peak.bpm) <= 4)
    .reduce((sum, item) => sum + item.power, 0)
  const prominence = nearPeakPower / Math.max(totalPower, 0.000001)
  const signalStrength = clamp((prominence - 0.04) / 0.22, 0, 1)
  const timeQuality = clamp((duration - 3) / 7, 0, 1)
  const quality = clamp(
    (signalStrength * 0.5 + stability * 0.25 + lightQuality * 0.15 + timeQuality * 0.1) * 100,
    0,
    99,
  )

  return {
    bpm: duration >= 6 && signalStrength > 0.12 ? peak.bpm : null,
    quality,
    waveform,
    duration,
    stability,
    brightness: averageBrightness,
  }
}

const updateSignalUi = (result: SignalResult) => {
  const roundedQuality = Math.round(result.quality)
  qualityValue.textContent = `${roundedQuality}%`
  qualityBar.style.width = `${roundedQuality}%`
  windowLength.textContent = `窗口 ${result.duration.toFixed(1)}s`

  if (result.bpm !== null) {
    if (smoothedBpm === null || Math.abs(smoothedBpm - result.bpm) > 26) {
      smoothedBpm = result.bpm
    } else {
      smoothedBpm = mix(smoothedBpm, result.bpm, 0.22)
    }
    const roundedBpm = Math.round(smoothedBpm)
    bpmValue.textContent = String(roundedBpm)
    bpmOrbit.classList.add('has-pulse')
    bpmOrbit.style.setProperty('--pulse-duration', `${60 / roundedBpm}s`)
    readingLabel.textContent = result.quality >= 55 ? '检测到稳定节律' : '检测到可能节律'
    readingHelp.textContent = result.quality >= 55 ? '继续保持，结果会逐渐稳定' : '减少移动可提高信号质量'
    setActiveStep(3)
  } else {
    bpmValue.textContent = '--'
    bpmOrbit.classList.remove('has-pulse')
    readingLabel.textContent = result.duration < 6 ? '正在积累样本' : '正在寻找周期'
    readingHelp.textContent = result.duration < 6
      ? `再保持约 ${Math.max(0, Math.ceil(6 - result.duration))} 秒`
      : '请保持静止并改善正面光线'
    setActiveStep(result.duration > 2 ? 2 : 1)
  }

  qualityNote.textContent = roundedQuality >= 65
    ? '信号清晰'
    : roundedQuality >= 35
      ? '信号正在改善'
      : '减少移动并保持光线稳定'

  const brightnessGood = result.brightness >= 55 && result.brightness <= 215
  setCondition(conditionLight, brightnessGood ? '良好' : result.brightness < 55 ? '偏暗' : '过亮', brightnessGood ? 'good' : 'warn')
  setCondition(conditionMotion, result.stability > 0.72 ? '稳定' : '请勿移动', result.stability > 0.72 ? 'good' : 'warn')
  latestWaveform = result.waveform
  drawChart(latestWaveform)
}

const drawCorners = (context: CanvasRenderingContext2D, box: FaceBox, length: number) => {
  const { x, y, width, height } = box
  context.beginPath()
  context.moveTo(x + length, y)
  context.lineTo(x, y)
  context.lineTo(x, y + length)
  context.moveTo(x + width - length, y)
  context.lineTo(x + width, y)
  context.lineTo(x + width, y + length)
  context.moveTo(x, y + height - length)
  context.lineTo(x, y + height)
  context.lineTo(x + length, y + height)
  context.moveTo(x + width - length, y + height)
  context.lineTo(x + width, y + height)
  context.lineTo(x + width, y + height - length)
  context.stroke()
}

const drawFaceOverlay = (timestamp: number, virtual = false) => {
  const width = virtual ? 1280 : video.videoWidth
  const height = virtual ? 720 : video.videoHeight
  if (!width || !height) return
  if (faceOverlay.width !== width || faceOverlay.height !== height) {
    faceOverlay.width = width
    faceOverlay.height = height
  }

  overlayContext.clearRect(0, 0, width, height)
  const box = virtual
    ? { x: width * 0.34, y: height * 0.13, width: width * 0.32, height: height * 0.72 }
    : faceBox
  if (!box) return

  overlayContext.save()
  overlayContext.strokeStyle = '#9de8c8'
  overlayContext.lineWidth = Math.max(2, width / 640)
  overlayContext.shadowColor = 'rgba(157, 232, 200, 0.35)'
  overlayContext.shadowBlur = 10
  drawCorners(overlayContext, box, Math.min(box.width, box.height) * 0.09)

  overlayContext.setLineDash([8, 8])
  overlayContext.lineWidth = Math.max(1, width / 960)
  overlayContext.shadowBlur = 0
  overlayContext.strokeStyle = 'rgba(223, 255, 241, 0.52)'
  getFaceRegions(box).forEach((region) => {
    overlayContext.strokeRect(region.x, region.y, region.width, region.height)
  })
  overlayContext.setLineDash([])

  const scanProgress = ((timestamp / 1000) % 2.4) / 2.4
  const scanY = box.y + box.height * (0.14 + scanProgress * 0.65)
  overlayContext.strokeStyle = 'rgba(157, 232, 200, 0.78)'
  overlayContext.beginPath()
  overlayContext.moveTo(box.x + box.width * 0.12, scanY)
  overlayContext.lineTo(box.x + box.width * 0.88, scanY)
  overlayContext.stroke()
  overlayContext.restore()
}

const fitChart = () => {
  const rect = signalChart.getBoundingClientRect()
  const ratio = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.max(1, Math.round(rect.width * ratio))
  const height = Math.max(1, Math.round(rect.height * ratio))
  if (signalChart.width !== width || signalChart.height !== height) {
    signalChart.width = width
    signalChart.height = height
  }
}

function drawChart(waveform: number[]) {
  fitChart()
  const width = signalChart.width
  const height = signalChart.height
  chartContext.clearRect(0, 0, width, height)

  chartContext.strokeStyle = 'rgba(201, 229, 216, 0.1)'
  chartContext.lineWidth = 1
  for (let index = 1; index < 4; index += 1) {
    const y = (height / 4) * index
    chartContext.beginPath()
    chartContext.moveTo(0, y)
    chartContext.lineTo(width, y)
    chartContext.stroke()
  }
  for (let index = 1; index < 6; index += 1) {
    const x = (width / 6) * index
    chartContext.beginPath()
    chartContext.moveTo(x, 0)
    chartContext.lineTo(x, height)
    chartContext.stroke()
  }

  const displayWave = waveform.length > 2
    ? waveform.slice(-Math.min(waveform.length, 360))
    : Array.from({ length: 100 }, (_, index) => Math.sin(index * 0.18) * 0.02)
  const deviation = standardDeviation(displayWave) || 1
  const center = mean(displayWave)

  chartContext.beginPath()
  displayWave.forEach((value, index) => {
    const x = (index / Math.max(1, displayWave.length - 1)) * width
    const normalized = clamp((value - center) / (deviation * 3), -0.46, 0.46)
    const y = height / 2 - normalized * height
    if (index === 0) chartContext.moveTo(x, y)
    else chartContext.lineTo(x, y)
  })
  chartContext.strokeStyle = waveform.length > 2 ? '#9de8c8' : 'rgba(157, 232, 200, 0.28)'
  chartContext.lineWidth = Math.max(2, width / 320)
  chartContext.lineJoin = 'round'
  chartContext.stroke()

  if (waveform.length > 2) {
    const tail = displayWave.at(-1) ?? 0
    const tailY = height / 2 - clamp((tail - center) / (deviation * 3), -0.46, 0.46) * height
    chartContext.fillStyle = '#dffff1'
    chartContext.beginPath()
    chartContext.arc(width - 3, tailY, Math.max(3, width / 180), 0, Math.PI * 2)
    chartContext.fill()
  }
}

const updateFps = (timestamp: number) => {
  if (lastFrameAt > 0) {
    const fps = 1000 / Math.max(1, timestamp - lastFrameAt)
    fpsHistory.push(fps)
    if (fpsHistory.length > 30) fpsHistory.shift()
    sampleRate.textContent = `${Math.round(mean(fpsHistory))} FPS`
  }
  lastFrameAt = timestamp
}

const addSimulationSample = (timestamp: number) => {
  const seconds = (timestamp - sessionStartedAt) / 1000
  const pulse = Math.sin(seconds * Math.PI * 2 * 1.2)
  const harmonic = Math.sin(seconds * Math.PI * 2 * 2.4 + 0.4) * 0.28
  const noise = Math.sin(seconds * 17.3) * 0.08 + Math.sin(seconds * 7.7) * 0.05
  const variation = pulse + harmonic + noise
  samples.push({
    t: timestamp,
    r: 138 - variation * 0.4,
    g: 112 + variation * 1.1,
    b: 93 + variation * 0.2,
    motion: 0.035 + Math.abs(Math.sin(seconds * 0.5)) * 0.01,
    brightness: 114,
  })
  samples = samples.filter((sample) => timestamp - sample.t <= 20_000)
}

const loop = (timestamp: number) => {
  if (mode !== 'camera' && mode !== 'simulation') return
  const frameInterval = timestamp - lastFrameAt

  if (frameInterval >= 30) {
    updateFps(timestamp)

    if (mode === 'camera') {
      if (timestamp - lastDetectionAt >= 180) {
        detectFace(timestamp)
        lastDetectionAt = timestamp
      }

      if (faceBox) {
        sampleCamera(timestamp)
        setCondition(conditionFace, '已定位', 'good')
      } else {
        setCondition(conditionFace, '未检测到', 'warn')
      }
      drawFaceOverlay(timestamp)
    } else {
      addSimulationSample(timestamp)
      setCondition(conditionFace, '模拟人脸', 'good')
      drawFaceOverlay(timestamp, true)
    }

    if (timestamp - lastAnalysisAt >= 450) {
      updateSignalUi(analyzeSignal(timestamp))
      lastAnalysisAt = timestamp
    }
    hudTimer.textContent = formatTimer(timestamp - sessionStartedAt)
  }

  animationFrame = requestAnimationFrame(loop)
}

const cameraConstraints = (deviceId?: string): MediaStreamConstraints => ({
  audio: false,
  video: {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    facingMode: deviceId ? undefined : 'user',
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30, min: 20 },
  },
})

const stopTracks = () => {
  stream?.getTracks().forEach((track) => track.stop())
  stream = null
  video.srcObject = null
}

const stopSession = () => {
  cancelAnimationFrame(animationFrame)
  stopTracks()
  mode = 'idle'
  cameraStage.dataset.mode = 'idle'
  video.classList.remove('visible')
  placeholder.hidden = false
  stageHud.hidden = true
  permissionError.hidden = true
  stopButton.disabled = true
  switchButton.disabled = true
  boostButton.disabled = true
  faceOverlay.width = 1
  faceOverlay.height = 1
  resetMeasurement()
  setStatus('idle', '等待开始')
}

const startCamera = async (deviceId?: string) => {
  if (!navigator.mediaDevices?.getUserMedia) {
    showCameraError('当前浏览器不支持摄像头访问。请使用最新版 Chrome、Edge 或 Safari。')
    return
  }

  cancelAnimationFrame(animationFrame)
  stopTracks()
  resetMeasurement()
  mode = 'starting'
  permissionError.hidden = true
  placeholder.hidden = false
  startCameraButton.disabled = true
  startCameraButton.classList.add('loading')
  setStatus('loading', '正在准备模型')

  try {
    await detectorReady()
    setStatus('loading', '等待摄像头权限')
    stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(deviceId))
    video.srcObject = stream
    await video.play()
    activeDeviceId = stream.getVideoTracks()[0]?.getSettings().deviceId
    mode = 'camera'
    sessionStartedAt = performance.now()
    video.classList.add('visible')
    prepareRunningUi(false)
    switchButton.disabled = false
    animationFrame = requestAnimationFrame(loop)
  } catch (error) {
    const message = error instanceof DOMException && error.name === 'NotAllowedError'
      ? '摄像头权限被拒绝。请在浏览器地址栏中允许访问后重新尝试。'
      : error instanceof Error
        ? `启动失败：${error.message}`
        : '无法开启摄像头，请检查系统权限后重试。'
    showCameraError(message)
  } finally {
    startCameraButton.disabled = false
    startCameraButton.classList.remove('loading')
  }
}

const showCameraError = (message: string) => {
  cancelAnimationFrame(animationFrame)
  stopTracks()
  mode = 'error'
  placeholder.hidden = true
  stageHud.hidden = true
  permissionError.hidden = false
  errorMessage.textContent = message
  setStatus('error', '需要处理')
  stopButton.disabled = true
  switchButton.disabled = true
  boostButton.disabled = true
}

const startSimulation = () => {
  cancelAnimationFrame(animationFrame)
  stopTracks()
  resetMeasurement()
  mode = 'simulation'
  sessionStartedAt = performance.now()
  prepareRunningUi(true)
  animationFrame = requestAnimationFrame(loop)
}

const switchCamera = async () => {
  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
      (device) => device.kind === 'videoinput',
    )
    if (devices.length < 2) {
      readingHelp.textContent = '只检测到一个摄像头'
      return
    }
    const currentIndex = devices.findIndex((device) => device.deviceId === activeDeviceId)
    const next = devices[(currentIndex + 1) % devices.length]
    await startCamera(next.deviceId)
  } catch {
    readingHelp.textContent = '切换摄像头失败'
  }
}

startCameraButton.addEventListener('click', () => void startCamera())
retryButton.addEventListener('click', () => void startCamera())
simulationButton.addEventListener('click', startSimulation)
boostButton.addEventListener('click', () => setMagnification(!magnificationEnabled))
stopButton.addEventListener('click', stopSession)
switchButton.addEventListener('click', () => void switchCamera())
window.addEventListener('beforeunload', stopTracks)
window.addEventListener('resize', () => drawChart(latestWaveform))

new ResizeObserver(() => drawChart(latestWaveform)).observe(signalChart)
resetMeasurement()
void detectorReady().catch(() => {
  setStatus('idle', '模型将在开始时重试')
  detectorPromise = null
})
