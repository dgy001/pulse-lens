# 💓 Pulse Lens

> **Your ordinary webcam can read your heartbeat through invisible RGB skin micro-shifts—running 100% locally in your browser.**
>
> *不需要手环、不需要服务器：纯浏览器摄像头 rPPG 无接触脉搏测算 + 40 倍微脉搏显色可视化实验。*

Every heartbeat pushes a tiny pulse of blood through the capillaries in your face, changing your skin's RGB reflectance by fractions of a percent—invisible to the naked eye, yet recoverable with signal processing.

**Pulse Lens** runs **MediaPipe BlazeFace (WASM)** and a **POS-like chrominance rPPG pipeline** entirely inside your browser tab. Zero backend. Zero telemetry. Zero frames ever leave your device.

---

### ✨ Highlights

* **100% Local & Private:** Face detection (`.tflite` + WASM) and spectral BPM estimation execute completely client-side.
* **40× Micro-Pulse Color Magnification:** Toggle **"微脉搏显色 ×40"** to render a real-time bandpass-amplified canvas showing your pulse wave pulsing across your forehead and cheeks.
* **Signal Quality Scoring:** Evaluates periodicity prominence, lighting stability, head motion, and sample window duration (42–180 BPM range).
* **No Camera? Try Sim Mode:** Built-in simulated signal mode lets you inspect the full waveform & spectral pipeline immediately.

---

### 🔬 Pipeline

```mermaid
flowchart LR
    C["Webcam Frame"] --> D["MediaPipe BlazeFace (Local WASM)"]
    D --> R["3 Skin ROIs (Forehead + Left/Right Cheeks)"]
    R --> P["POS Chrominance Projection + Detrending"]
    P --> F["Spectral Peak Search (42–180 BPM)"]
    P --> M["40x Temporal Bandpass Color Visualizer"]
```

---

### 🚀 Quick Start

```bash
npm install
npm run dev
```

Open the local Vite URL (typically `http://127.0.0.1:5173`), allow camera access, sit in soft even front lighting, and stay still for 10–20 seconds.

---

### ⚠️ Important Disclaimer

This is a **computer-vision & signal-processing research demo**, **not a medical device**. Webcam rPPG is sensitive to motion, auto-exposure, ambient flicker, skin tone, makeup, and camera compression. Never use it for medical diagnosis or health decisions.
