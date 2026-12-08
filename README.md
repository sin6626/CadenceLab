# CadenceLab

**CadenceLab** is a 100% browser-local AI speech and pitch cadence diagnostic workstation built for the **Devpost AI OpenBuild Hackathon**.

Founders, students, and engineers rehearse two-minute demos, thesis defenses, and technical interviews alone, rarely noticing when adrenaline pushes their pace past 200 WPM, when verbal crutches cluster, or when their voice flattens into monotone. Cloud speech coaches require uploading private rehearsals to remote servers and hand back opaque scores. CadenceLab brings DAW-grade acoustic diagnostics and real on-device Whisper speech recognition directly into a single static browser tab, with zero uploads and zero API keys.

## Live Demo

- **Cloudflare Pages Deployment:** [https://cadencelab-70w.pages.dev](https://cadencelab-70w.pages.dev) (0 login, 0 API key, 0 bytes uploaded)
- **Zero-Setup 5-Second Test:** Open the app and it immediately loads a real spoken speech clip (`Filler-Heavy Defense`), renders Stage 1 Web Audio DSP in under 50 ms, and runs Stage 2 local Whisper alignment in a Web Worker. No microphone required.

## Architecture

CadenceLab separates instant signal processing from neural speech recognition so the workspace never blocks the UI thread:

1. **Stage 1: Synchronous Web Audio DSP (`src/lib/audio/dsp.ts`)**
   - Downmixes and linearly resamples any decoded audio (`wav`, `mp3`, `m4a`, `webm`, `ogg`, or live `MediaRecorder` mic capture) to 16 kHz mono PCM.
   - Extracts normalized bipolar waveform peaks for the HiDPI Canvas 2D timeline.
   - Runs adaptive energy-threshold VAD with hysteresis smoothing to classify interior pauses (`0.8s–2.0s` deliberate pauses vs `>=2.0s` dead-air stalls).
   - Estimates fundamental frequency (`F0`, 75–380 Hz) using the YIN cumulative mean normalized difference algorithm with parabolic interpolation and a 5-frame median filter, measuring robust 10th-to-90th percentile pitch expressiveness in semitones.
   - Measures acoustic SNR (dB), full-scale clipping ratio, and raw F0 octave jump counts.

2. **Stage 2: Browser-Local Whisper Web Worker (`src/workers/whisper.worker.ts`)**
   - Runs `Xenova/whisper-tiny.en` via `@huggingface/transformers` v3 inside a dedicated ES module Web Worker with `env.allowLocalModels = false` and `env.useBrowserCache = true`.
   - Probes `navigator.gpu.requestAdapter()` and runs on **WebGPU** (`encoder_model: fp32`, `decoder_model_merged: q4`), falling back cleanly to **WASM `q8`** if WebGPU is unavailable or throws during init/inference.
   - Returns word-level timestamps (`return_timestamps: 'word'`), sanitized through `src/lib/analysis/cadence.ts` to produce rolling 3-second WPM heatmaps, clickable filler-word pins (`um`, `uh`, `like`, `basically`, `actually`, `you know`, `sort of`, `kind of`), transparent weighted cadence scoring, deterministic script cleanup with `[PAUSE 0.8s]` cues, Take A vs Take B deltas, and live Levenshtein Word Error Rate (WER) diffs.

## Verified Browser Benchmarks & Real Failure Cases

All metrics below were measured end-to-end in a real Chromium browser running the production Vite bundle (`dist/`) on macOS with WebGPU enabled (`Xenova/whisper-tiny.en`, real spoken 16 kHz WAV samples generated via `scripts/generate-samples.mjs`):

| Built-In Sample | Duration | Inference (WebGPU) | Avg / Peak WPM | Fillers Detected | Stalls (>2s) | Pitch Range | Measured SNR | Measured WER | Cadence Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Filler-Heavy Defense** (`filler-defense.wav`) | 23.1 s | 1861 ms cold / 850–1013 ms warm | 140 / 200 | 10 (26.0/min) | 1 (2.6 s) | 5.4 st (121 Hz) | 55.3 dB | **2.0%** | 67 / 100 |
| **Rushed Startup Pitch** (`rushed-pitch.wav`) | 18.6 s | ~750–900 ms warm | 246 / 320 | 0 (0.0/min) | 0 | 2.8 st (175 Hz, Monotone) | 19.3 dB | Clean baseline | 58 / 100 |
| **Balanced Keynote** (`balanced-keynote.wav`) | 19.4 s | ~670–900 ms warm | 133 / 240 | 0 (0.0/min) | 0 (3 delib) | 5.2 st (173 Hz) | 60.0 dB | Clean baseline | 94 / 100 |
| **Noisy Stress Test** (`noisy-mumble-failure.wav`) | 12.2 s | 566–712 ms warm | 152 / 220 | 0 (masked by noise) | 0 | 13.9 st (4 octave jumps) | **12.5 dB** | **41.4%** (10S, 0D, 2I) | 89* (`LOW SNR CAUTION`) |

*Take A (`Rushed Startup Pitch`) vs Take B (`Balanced Keynote`) measured delta in-app: `+36 pts` Cadence Score, `-113 WPM` average pace, `-80 WPM` peak pace, `+2.4 st` pitch expressiveness.*

### Documented AI & DSP Limitations (Inspectable Live in Failure Lab)

1. **Implicit Disfluency Smoothing:** Whisper models are trained on edited transcripts and frequently drop or rewrite soft hesitations under noise. On `noisy-mumble-failure.wav`, real inference rewrote `um` -> `and` and `uh` -> `tic`. CadenceLab surfaces raw Web Audio pause/stall intervals alongside lexical filler pins so hesitations stay visible even when text tokens are cleaned.
2. **Low-SNR Jargon Drift & Confidence Gating:** On `noisy-mumble-failure.wav` (12.5 dB SNR), `Xenova/whisper-tiny.en` reached **41.4% WER** (58.6% word accuracy), garbling domain terms (`webgpu` -> `webgp`, `quantization` -> `equalization`, `autocorrelation` -> `tocorrelation`). Because masked fillers can falsely inflate a naive score, CadenceLab flags clips below 14 dB SNR with a `LOW SNR CAUTION` warning on the score card.
3. **Time-Domain F0 Octave Jumps:** YIN autocorrelation can briefly halve or double pitch during creaky voice or broadband cafe noise (4 raw octave jumps detected on the stress sample). CadenceLab applies a 5-frame median smoother, computes 10th-to-90th percentile spread instead of brittle min/max, and exposes raw octave-jump counts in the Failure Lab.

## Local Development

Requires Node.js 20+ and **pnpm** (this repository uses `pnpm` exclusively).

```bash
pnpm install
pnpm run dev
```

### Verification Commands

```bash
pnpm run typecheck   # Strict TypeScript check (tsc --noEmit)
pnpm test            # Vitest suite covering DSP, YIN pitch, VAD, fillers, WER, and A/B deltas
pnpm run build       # Production static bundle in dist/
pnpm run preview     # Serve dist/ locally on http://127.0.0.1:4173
```

### Reproducing the Built-In Speech Samples

The four 16 kHz mono WAV samples in `public/samples/` are real spoken audio generated reproducibly on macOS with system voices (`say`) and `ffmpeg`:

```bash
pnpm run generate:samples
```

## Credits & AI Assistance Disclosure

- **Core Stack:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Radix UI Primitives (`radix-ui`), Motion physics springs (`motion/react`), Lucide Icons, Web Audio API, and `@huggingface/transformers` (`Xenova/whisper-tiny.en` on ONNX Runtime Web).
- **Privacy:** Zero backend servers, zero analytics scripts, and zero audio bytes leave the user's browser tab.
- **Hackathon Disclosure:** AI coding assistants were used to accelerate project scaffolding, unit test authoring, and UI implementation. Every DSP calculation, Whisper Web Worker inference run, WER benchmark, and responsive layout check was verified directly against the built production application in a real browser.
