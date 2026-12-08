# CadenceLab — AI OpenBuild Hackathon Project

## Project Overview
**CadenceLab** is a 100% browser-local AI speech & pitch cadence diagnostic workstation built for the **Devpost AI OpenBuild Hackathon** (deadline: Dec 10, 2026 @ 11:45pm EST / Dec 11, 2026 12:45 CST).

Core value proposition:
- **Zero-upload, zero-API-key local AI**: runs real Whisper (`@huggingface/transformers`, WebGPU with automatic WASM fallback) directly inside the browser tab via Web Worker, paired with real Web Audio API DSP (RMS energy envelope, silence/pause segmentation, autocorrelation/YIN fundamental frequency pitch contour, speaking-rate rolling WPM heatmap).
- **5-second judge experience**: supports live microphone recording, audio file upload (`.wav/.mp3/.m4a/.webm`), AND **3 built-in real speech demo samples** (e.g., *Rushed Startup Pitch*, *Filler-Heavy Defense*, *Balanced Executive Cadence*) plus **1 intentional AI failure-case stress sample** (noisy/clipped rapid mumble) so judges with no microphone can immediately test both real AI accuracy and honest model limitations.
- **DAW-grade diagnostic timeline**: interactive Canvas waveform + overlaid filler-word pins (`um`, `uh`, `like`, `you know`, `actually`, `basically`, `sort of`, `kind of`), pace heatmap bands (slow / ideal / rushed / stall), pitch contour curve, click-to-seek instant playback, A/B take comparison (Take 1 vs Take 2 delta), and a dedicated **Honest AI Limitations & Failure Cases** inspection panel.

## Hard Engineering & Workflow Rules
1. **Package Manager**: Strictly use `pnpm` (`pnpm install`, `pnpm run ...`, `pnpm dlx`). **NEVER** run `npm` or `npx`.
2. **File Deletion**: **NEVER** run `rm -rf`, `rmdir /s`, or batch recursive deletes. Delete single explicit paths only (`rm -- "/exact/path"`).
3. **Git & Commits**: Use Conventional Commits with **Chinese descriptions** (e.g., `feat: 实现浏览器端 Whisper Web Worker 与声学诊断时间轴`). **NEVER** include `Co-Authored-By: Claude ...` or AI co-author trailers.
4. **Honesty & Verification**:
   - No fake/mocked AI transcription or hardcoded fake waveforms for live/uploaded audio. Every audio input (built-in WAV samples, uploaded files, mic recordings) must go through the real Web Audio DSP + real `@huggingface/transformers` Whisper pipeline (with clear model download progress, WebGPU/WASM indicator, and graceful error/retry state).
   - Built-in audio samples must be real spoken-voice WAV/MP3/OGG recordings (compact, e.g., 16kHz mono speech) generated/recorded genuinely so Whisper produces real word-level timestamps and real filler/pace/pitch diagnostics.
   - All judge-facing UI text, README, and documentation must be in crisp, idiomatic, human-sounding **English** (avoid AI cliches and em-dash overuse).
5. **UI & Design Bar**:
   - Warm Ceramic Acoustic Studio × Swiss Editorial aesthetic (bright warm architectural paper `#F5F4EF`, pure white elevated cards `#FFFFFF`, recessed stone acoustic bay `#ECEAE3`/`#F2F0EA`, `Instrument Serif` editorial headline + `Plus Jakarta Sans` UI + `JetBrains Mono` telemetry, disciplined International Vermilion / Studio Emerald / Precision Cobalt / Warm Amber signal accents, zero dark-dashboard cliché, zero generic AI purple-gradient slop, zero CSS/SVG fake illustrations; use Canvas 2D for audio waveforms, pitch contours, and telemetry charts).
   - **Primitives UI Layer**: Always use accessible Radix UI primitives (`radix-ui`: Tabs, Tooltip, Switch, Slider, Popover, Dialog) wrapped in `src/components/ui/` alongside `lucide-react` icons. Do NOT hand-roll raw ad-hoc tabs, tooltips, toggles, sliders, popovers, or modals.
   - **Motion (`motion/react`)**: Use shared physics-based spring presets (`src/lib/motion.ts`, `type: "spring"`) for `layoutId` active indicators, `AnimatePresence` panel transitions, and tactile `whileTap` controls, wrapped in `<MotionConfig reducedMotion="user">`. Keep the 60fps Canvas 2D waveform & playhead driven by native `requestAnimationFrame`.
   - Responsive across desktop (1440px / 1280px) and mobile (375px), zero horizontal overflow, clean accessibility (keyboard controls, ARIA labels, focus rings, reduced motion support).
6. **Hosting**: Static build (`dist/`) deployable directly to Cloudflare Pages with zero backend required. Ensure `vite` / worker bundling works cleanly in production builds (`pnpm run build` + `pnpm run preview`).
