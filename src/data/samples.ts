import type { BuiltInSample } from '../types';

export const BUILT_IN_SAMPLES: readonly BuiltInSample[] = [
  {
    id: 'filler-defense',
    title: 'Filler-Heavy Defense',
    shortLabel: 'Defense + Stall',
    subtitle: 'Thesis Q&A with verbal fillers and a 2.4s dead-air stall',
    badge: 'FILLERS + STALL',
    badgeTone: 'coral',
    url: '/samples/filler-defense.wav',
    expectedBehavior: 'Triggers lexical filler pins, 2.4s stall alert, and tighter script cleanup.',
    isFailureStressCase: false,
    groundTruth:
      'So, um, for my thesis defense, I basically want to show how, like, our local cache cuts memory overhead. Actually, you know, the cold start was sort of slow. Uh, sorry, let me find that slide. Basically, like, once the weights stay cached, the second run finishes fast, you know, with zero server upload.',
  },
  {
    id: 'rushed-pitch',
    title: 'Rushed Startup Pitch',
    shortLabel: 'Rushed Pitch',
    subtitle: '230+ WPM hackathon demo sprint with minimal breathing room',
    badge: 'PACE RUSH',
    badgeTone: 'amber',
    url: '/samples/rushed-pitch.wav',
    expectedBehavior: 'Triggers sustained amber/coral pace rush zones and low pause ratio.',
    isFailureStressCase: false,
    groundTruth:
      'Hi everyone we built CadenceLab because founders rehearse their two minute demo alone and never notice how fast they sprint past the core insight when adrenaline hits. Cloud speech coaches force you to upload confidential slides and private rehearsal audio to remote servers just for a generic score. Our engine runs Whisper right inside your browser tab combines live pitch tracking with pace heatmaps and pinpoints the exact second you start rushing past the room.',
  },
  {
    id: 'balanced-keynote',
    title: 'Balanced Keynote',
    shortLabel: 'Balanced Baseline',
    subtitle: 'Controlled ~150 WPM delivery with deliberate 0.95s pauses',
    badge: 'IDEAL BASELINE',
    badgeTone: 'mint',
    url: '/samples/balanced-keynote.wav',
    expectedBehavior: 'High cadence score baseline ideal for Take A vs Take B comparison.',
    isFailureStressCase: false,
    groundTruth:
      'Great technical demos rarely fail on code. They fail when the speaker rushes past the problem and leaves the audience behind. CadenceLab runs speech recognition and pitch tracking directly inside your browser. You see every rushed phrase and every pause, completely offline.',
  },
  {
    id: 'noisy-mumble-failure',
    title: 'Noisy Stress Test',
    shortLabel: 'AI Failure Case',
    subtitle: 'Clipped rapid speech + low-SNR cafe noise to expose Whisper limits',
    badge: 'STRESS TEST',
    badgeTone: 'cyan',
    url: '/samples/noisy-mumble-failure.wav',
    expectedBehavior: 'Exposes real Whisper-tiny.en WER spikes, dropped um/uh fillers, and low SNR.',
    isFailureStressCase: true,
    groundTruth:
      'Um we benchmarked WebGPU quantization on quantized transformer tensors and uh acoustic autocorrelation frames under noisy cafe conditions to expose real transcription drift, missed fillers, and pitch tracking limits.',
  },
] as const;

export function getSampleById(id: string): BuiltInSample | undefined {
  return BUILT_IN_SAMPLES.find((sample) => sample.id === id);
}
