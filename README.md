# Pulse Lens · 脉搏信号实验

An in-browser experiment in remote photoplethysmography (rPPG). Compare a simulated waveform with estimates derived from changes in facial color. A changing signal is useful for studying noise and motion, but it cannot establish a medical diagnosis.

![Pulse Lens in simulation mode with a synthetic waveform](docs/preview.webp)

## Try it without a camera

Use Node.js 24. From the repository root, run

```sh
npm ci
npm run dev
```

Open the local URL and choose **先看模拟效果**. The demonstration uses a synthetic signal and does not request camera access.

## Camera mode

摄像头模式需要在本机地址或 HTTPS 下运行，并由你授予权限。让脸部保持稳定，避免背光，再观察移动和光照变化怎样影响波形。读数仅供信号处理实验，不能用于诊断、治疗或紧急判断。

- [Signal pipeline and interface](src/main.ts) · Face detection, color sampling and signal analysis.
- [Local assets](public/) · Face model and MediaPipe WebAssembly runtime.
- `npm run build` · TypeScript validation and a Vite production build.
