# CadenceLab

**CadenceLab** is a 100% browser-local AI speech and pitch cadence diagnostic workstation built for the **Devpost AI OpenBuild Hackathon**.

Founders, students, and engineers rehearse two-minute demos, thesis defenses, and technical interviews alone, rarely noticing when adrenaline pushes their pace past 200 WPM, when verbal crutches cluster, or when their voice flattens into monotone. Cloud speech coaches require uploading private rehearsals to remote servers and hand back opaque scores. CadenceLab brings DAW-grade acoustic diagnostics and real on-device Whisper speech recognition directly into a single static browser tab, with zero uploads and zero API keys.

## Live Demo

- **Cloudflare Pages Deployment:** [https://cadencelab-70w.pages.dev](https://cadencelab-70w.pages.dev) (0 login, 0 API key, 0 bytes uploaded)
- **88-Second Walkthrough Video:** [https://youtu.be/eu6D29S7SC0](https://youtu.be/eu6D29S7SC0)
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
   - Runs `Xenova/whisper-tiny.en` via `@huggingface/transformers` v3 inside a dedicated ES module Web Worker with `env.allowLocalModels = false`, `env.useBrowserCache = true`, and a strictly monotonic cold-load progress tracker (`src/workers/progress.ts`) plus a live `0.1s` transcription timer.
   - Probes `navigator.gpu.requestAdapter()` and runs on **WebGPU** (`encoder_model: fp32`, `decoder_model_merged: q4`), falling back cleanly to **WASM `q8`** if WebGPU is unavailable or throws during init/inference.
   - Returns word-level timestamps (`return_timestamps: 'word'`), sanitized through `src/lib/analysis/cadence.ts` to produce rolling 3-second WPM heatmaps, clickable filler-word pins (`um`, `uh`, `like`, `basically`, `actually`, `you know`, `sort of`, `kind of`), dynamic sub-dimension cadence grades (`Trim Fillers`, `Ease Pace`, `Fix Stalls`, `Add Inflection`), deterministic script cleanup with `[PAUSE 0.8s]` cues, one-click `Run Quick A/B Demo (Rushed vs. Balanced)` Take A/B deltas, and live Levenshtein Word Error Rate (WER) diffs.

3. **Stage 3: Cross-Modal Acoustic-Lexical Fusion (`src/lib/analysis/fusion.ts`)**
   - Runs in under 3 ms with zero extra model downloads by aligning Whisper word timestamps directly against Stage 1 50 ms YIN `F0` frames and 25 ms RMS energy frames:
   - **Acoustic Hesitation Catcher:** Scans un-transcribed gaps (`0.22s–1.8s` between words and leading/trailing voiced edges) for sustained voiced runs (`>=160ms`, YIN clarity `>=0.62`, elevated RMS above adaptive noise floor, flat pitch std `<1.4 st`) to flag soft `"ummm / uhhh"` filled pauses that Whisper strips from text as clickable amber hollow diamond pins on the timeline.
   - **Word-Aligned Prosody Coach:** Surfaces up to 3 clickable cross-modal coaching moments above the transcript, including **Rushed Monotone Bursts** (`>=180 WPM` with `<2.8 st` local F0 spread, clickable to audition at `0.75x` speed), **Statement-End Uptalk (`↗`)** (`>=+2.2 st` rising F0 slope across the final 350 ms of declarative sentences), and **Filler / Dead-Air Stall Clusters**.

## Verified Browser Benchmarks & Real Failure Cases

All metrics below were measured end-to-end in a real Chromium browser running the production Vite bundle (`dist/`) on macOS with WebGPU enabled (`Xenova/whisper-tiny.en`, reproducible 16 kHz mono spoken-voice WAV benchmarks synthesized via macOS `say` + `ffmpeg` in `scripts/generate-samples.mjs`; live microphone recording and file upload analyze any real human speech locally):

| Built-In Sample | Duration | Inference (WebGPU) | Avg / Peak WPM | Fillers Detected | Stalls (>2s) | Pitch Range | Measured SNR | Measured WER (S/D/I) | Cadence Score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Filler-Heavy Defense** (`filler-defense.wav`) | 23.1 s | 800–1038 ms warm | 140 / 200 | 10 (26.0/min) | 1 (2.6 s) | 5.4 st (121 Hz) | 55.3 dB | **1.9%** (1S, 0D, 0I) | 67 / 100 (`Trim Fillers`) |
| **Rushed Startup Pitch** (`rushed-pitch.wav`) | 18.6 s | ~959 ms warm | 246 / 320 | 0 (0.0/min) | 0 | 2.8 st (175 Hz, Monotone) | 19.3 dB | **5.3%** (3S, 0D, 1I) | 58 / 100 (`Ease Pace`) |
| **Balanced Keynote** (`balanced-keynote.wav`) | 19.4 s | 588–671 ms warm | 133 / 240 | 0 (0.0/min) | 0 (3 delib) | 5.2 st (173 Hz) | 60.0 dB | **4.8%** (1S, 0D, 1I) | 94 / 100 (`Broadcast Ready`) |
| **Noisy Stress Test** (`noisy-mumble-failure.wav`) | 12.2 s | ~675 ms warm | 152 / 220 | 0 (masked by noise) | 0 | 13.9 st (4 octave jumps) | **12.5 dB** | **41.4%** (10S, 0D, 2I) | 89* (`LOW SNR CAUTION`) |

*One-click `Run Quick A/B Demo (Rushed vs. Balanced)` measured delta in-app: `+36 pts` Cadence Score, `-113 WPM` average pace, `-80 WPM` peak pace, `+2.4 st` pitch expressiveness.*

*Cross-modal fusion highlights observed live on built-in clips: `Filler-Heavy Defense` flags the 4-crutch opening filler cluster (`0:02.7–0:08.8`) and 2.6 s dead-air stall (`0:09.7–0:13.2`); `Rushed Startup Pitch` flags a 262 WPM / 2.2 st rushed monotone burst (`0:00.5–0:04.0`, clickable for `0.75x` audition); `Balanced Keynote` catches one brief 200 WPM / 2.1 st phrase (`0:04.5–0:07.0`). All four clips report `0` un-transcribed acoustic hesitations because clean clips transcribe every filler word and the noisy stress clip substitutes `um -> and` / `uh -> tic` rather than leaving empty gaps; un-transcribed voiced hesitation catching is verified by unit tests in `tests/fusion.test.ts` and active on live mic/upload audio.*

### Documented AI & DSP Limitations (Inspectable Live in Failure Lab)

1. **Implicit Disfluency Smoothing:** Whisper models are trained on edited transcripts and frequently drop or rewrite soft hesitations under noise. On `noisy-mumble-failure.wav`, real inference rewrote `um` -> `and` and `uh` -> `tic`. CadenceLab pairs lexical filler pins with cross-modal Acoustic Hesitation Detection (flagging flat-pitch voiced audio inside un-transcribed gaps as amber diamonds) and Web Audio pause/stall bands so hesitations stay visible even when text tokens are cleaned.
2. **Low-SNR & Muffled Jargon Drift:** On `noisy-mumble-failure.wav` (12.5 dB SNR, muffled rapid speech + cafe noise, `0.00%` clipping), `Xenova/whisper-tiny.en` reached **41.4% WER** (58.6% word accuracy), garbling domain terms (`webgpu` -> `webgp`, `quantization` -> `equalization`, `autocorrelation` -> `tocorrelation`) while even clean audio can exhibit homophone swaps (`cache` -> `cash` on `Filler-Heavy Defense`, 1.9% WER). Because masked fillers can falsely inflate a naive score, CadenceLab monitors live SNR (dB) and clipping (%) and flags clips below 14 dB SNR with a `LOW SNR CAUTION` warning on the score card.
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
pnpm test            # 25 Vitest checks covering DSP, YIN pitch, VAD, fillers, fusion, progress, WER, and A/B deltas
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
