import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'samples');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cadencelab-samples-'));
const tempFiles = [];

function trackTemp(name) {
  const fullPath = path.join(TMP_DIR, name);
  tempFiles.push(fullPath);
  return fullPath;
}

function run(cmd, args) {
  execFileSync(cmd, args, { stdio: 'pipe' });
}

function synthesizeClip({ voice, rate, text, name }) {
  const aiffPath = trackTemp(`${name}.aiff`);
  const wavPath = trackTemp(`${name}.wav`);
  run('say', ['-v', voice, '-r', String(rate), '-o', aiffPath, text]);
  run('ffmpeg', [
    '-y',
    '-i',
    aiffPath,
    '-ar',
    '16000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    wavPath,
  ]);
  return wavPath;
}

function makeRoomTone({ durationSec, amplitude, name }) {
  const wavPath = trackTemp(`${name}.wav`);
  run('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `anoisesrc=color=pink:amplitude=${amplitude}:sample_rate=16000:duration=${durationSec}`,
    '-af',
    'lowpass=f=1400',
    '-ar',
    '16000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    wavPath,
  ]);
  return wavPath;
}

function concatAndNormalize(inputWavPaths, outPath, extraFilter = '') {
  const listFile = trackTemp(`concat-${path.basename(outPath)}.txt`);
  const lines = inputWavPaths.map((p) => `file '${p.replaceAll("'", "'\\''")}'`);
  fs.writeFileSync(listFile, `${lines.join('\n')}\n`, 'utf8');

  const filterChain = extraFilter
    ? `${extraFilter},alimiter=limit=0.92`
    : 'highpass=f=70,lowpass=f=7200,loudnorm=I=-18:TP=-1.5:LRA=9';

  run('ffmpeg', [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    listFile,
    '-af',
    filterChain,
    '-ar',
    '16000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    outPath,
  ]);
}

function probeDuration(filePath) {
  const raw = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ],
    { encoding: 'utf8' },
  ).trim();
  return Number.parseFloat(raw);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

try {
  // 1. Rushed Startup Pitch (~17s, >205 WPM, minimal breath)
  const rushedLead = makeRoomTone({ durationSec: 0.2, amplitude: 0.002, name: 'rushed-lead' });
  const rushedSpeech = synthesizeClip({
    voice: 'Samantha',
    rate: 260,
    name: 'rushed-speech',
    text: 'Hi everyone we built CadenceLab because founders rehearse their two minute demo alone and never notice how fast they sprint past the core insight when adrenaline hits. Cloud speech coaches force you to upload confidential slides and private rehearsal audio to remote servers just for a generic score. Our engine runs Whisper right inside your browser tab combines live pitch tracking with pace heatmaps and pinpoints the exact second you start rushing past the room.',
  });
  const rushedTail = makeRoomTone({ durationSec: 0.25, amplitude: 0.002, name: 'rushed-tail' });
  const rushedOut = path.join(OUT_DIR, 'rushed-pitch.wav');
  concatAndNormalize([rushedLead, rushedSpeech, rushedTail], rushedOut);

  // 2. Filler-Heavy Defense (~21s, Daniel UK voice, clear fillers + 2.45s dead-air stall)
  const defLead = makeRoomTone({ durationSec: 0.25, amplitude: 0.0025, name: 'def-lead' });
  const defPart1 = synthesizeClip({
    voice: 'Daniel',
    rate: 205,
    name: 'def-part1',
    text: 'So, um, for my thesis defense, I basically want to show how, like, our local cache cuts memory overhead. Actually, you know, the cold start was sort of slow.',
  });
  const defStall = makeRoomTone({ durationSec: 2.45, amplitude: 0.003, name: 'def-stall' });
  const defPart2 = synthesizeClip({
    voice: 'Daniel',
    rate: 200,
    name: 'def-part2',
    text: 'Uh, sorry, let me find that slide. Basically, like, once the weights stay cached, the second run finishes fast, you know, with zero server upload.',
  });
  const defTail = makeRoomTone({ durationSec: 0.3, amplitude: 0.0025, name: 'def-tail' });
  const defenseOut = path.join(OUT_DIR, 'filler-defense.wav');
  concatAndNormalize([defLead, defPart1, defStall, defPart2, defTail], defenseOut);

  // 3. Balanced Executive Keynote (~18s, ~145 WPM, deliberate 0.9s pauses, zero fillers)
  const balLead = makeRoomTone({ durationSec: 0.25, amplitude: 0.002, name: 'bal-lead' });
  const bal1 = synthesizeClip({
    voice: 'Samantha',
    rate: 158,
    name: 'bal-1',
    text: 'Great technical demos rarely fail on code.',
  });
  const balP1 = makeRoomTone({ durationSec: 0.95, amplitude: 0.002, name: 'bal-p1' });
  const bal2 = synthesizeClip({
    voice: 'Samantha',
    rate: 156,
    name: 'bal-2',
    text: 'They fail when the speaker rushes past the problem and leaves the audience behind.',
  });
  const balP2 = makeRoomTone({ durationSec: 1.0, amplitude: 0.002, name: 'bal-p2' });
  const bal3 = synthesizeClip({
    voice: 'Samantha',
    rate: 155,
    name: 'bal-3',
    text: 'CadenceLab runs speech recognition and pitch tracking directly inside your browser.',
  });
  const balP3 = makeRoomTone({ durationSec: 0.95, amplitude: 0.002, name: 'bal-p3' });
  const bal4 = synthesizeClip({
    voice: 'Samantha',
    rate: 152,
    name: 'bal-4',
    text: 'You see every rushed phrase and every pause, completely offline.',
  });
  const balTail = makeRoomTone({ durationSec: 0.3, amplitude: 0.002, name: 'bal-tail' });
  const balancedOut = path.join(OUT_DIR, 'balanced-keynote.wav');
  concatAndNormalize(
    [balLead, bal1, balP1, bal2, balP2, bal3, balP3, bal4, balTail],
    balancedOut,
  );

  // 4. Intentional AI Failure Stress Sample (~13s, fast mumbled speech + heavy cafe noise + clipping)
  const failClean = synthesizeClip({
    voice: 'Daniel',
    rate: 230,
    name: 'fail-clean',
    text: 'Um we benchmarked WebGPU quantization on quantized transformer tensors and uh acoustic autocorrelation frames under noisy cafe conditions to expose real transcription drift, missed fillers, and pitch tracking limits.',
  });
  const failDur = probeDuration(failClean) + 0.9;
  const failBgNoise = trackTemp('fail-bg.wav');
  run('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `anoisesrc=color=pink:amplitude=0.26:sample_rate=16000:duration=${failDur.toFixed(2)}`,
    '-f',
    'lavfi',
    '-i',
    `anoisesrc=color=brown:amplitude=0.22:sample_rate=16000:duration=${failDur.toFixed(2)}`,
    '-filter_complex',
    '[0:a]bandpass=f=1150:w=1700,tremolo=f=3.6:d=0.5[n1];[1:a]lowpass=f=650[n2];[n1][n2]amix=inputs=2:normalize=0',
    '-ar',
    '16000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    failBgNoise,
  ]);
  const failOut = path.join(OUT_DIR, 'noisy-mumble-failure.wav');
  run('ffmpeg', [
    '-y',
    '-i',
    failClean,
    '-i',
    failBgNoise,
    '-filter_complex',
    '[0:a]adelay=400|400,highpass=f=380,lowpass=f=2050,volume=2.4,asoftclip=type=hard:threshold=0.45,volume=0.46[speech];[1:a]volume=0.66[noise];[speech][noise]amix=inputs=2:duration=longest:normalize=0,volume=1.75,asoftclip=type=hard:threshold=0.96',
    '-ar',
    '16000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    failOut,
  ]);

  const outputs = [rushedOut, defenseOut, balancedOut, failOut];
  for (const file of outputs) {
    const stat = fs.statSync(file);
    const dur = probeDuration(file);
    console.log(
      `${path.basename(file).padEnd(28)} ${dur.toFixed(2)}s  ${(stat.size / 1024).toFixed(1)} KB`,
    );
  }
} finally {
  for (const file of tempFiles) {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
  if (fs.existsSync(TMP_DIR)) {
    fs.rmdirSync(TMP_DIR);
  }
}
