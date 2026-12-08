export type WhisperBackend = 'webgpu' | 'wasm';

export type PaceZone = 'slow' | 'ideal' | 'fast' | 'rush';

export type PauseKind = 'deliberate' | 'stall';

export type AudioSource =
  | {
      readonly kind: 'sample';
      readonly sampleId: string;
      readonly title: string;
      readonly subtitle: string;
      readonly isFailureStressCase: boolean;
      readonly groundTruth?: string;
    }
  | {
      readonly kind: 'recording';
      readonly title: string;
      readonly recordedAt: number;
    }
  | {
      readonly kind: 'upload';
      readonly title: string;
      readonly fileName: string;
    };

export interface BuiltInSample {
  readonly id: string;
  readonly title: string;
  readonly shortLabel: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly badgeTone: 'amber' | 'coral' | 'mint' | 'cyan';
  readonly url: string;
  readonly expectedBehavior: string;
  readonly isFailureStressCase: boolean;
  readonly groundTruth: string;
}

export interface RmsFrame {
  readonly timeSec: number;
  readonly rms: number;
  readonly db: number;
  readonly isSpeech: boolean;
}

export interface PauseSegment {
  readonly startSec: number;
  readonly endSec: number;
  readonly durationSec: number;
  readonly kind: PauseKind;
}

export interface PitchPoint {
  readonly timeSec: number;
  readonly hz: number | null;
  readonly semitone: number | null;
  readonly clarity: number;
}

export interface PitchStats {
  readonly medianHz: number | null;
  readonly minHz: number | null;
  readonly maxHz: number | null;
  readonly p10Hz: number | null;
  readonly p90Hz: number | null;
  readonly rangeSemitones: number;
  readonly voicedRatio: number;
  readonly monotoneWarning: boolean;
  readonly octaveJumpCount: number;
}

export interface DspAnalysis {
  readonly durationSec: number;
  readonly sampleRate: number;
  readonly peaks: Float32Array;
  readonly rmsFrames: readonly RmsFrame[];
  readonly pauses: readonly PauseSegment[];
  readonly stallCount: number;
  readonly deliberatePauseCount: number;
  readonly pitchTrack: readonly PitchPoint[];
  readonly pitchStats: PitchStats;
  readonly snrDb: number;
  readonly clippingRatio: number;
  readonly speechSec: number;
  readonly pauseRatio: number;
}

export interface RawWhisperChunk {
  readonly text: string;
  readonly timestamp: readonly [number | null, number | null];
}

export interface TranscriptWord {
  readonly index: number;
  readonly text: string;
  readonly normalized: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly isFiller: boolean;
  readonly fillerId: string | null;
  readonly paceZone: PaceZone;
}

export interface FillerEvent {
  readonly id: string;
  readonly phrase: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly wordIndices: readonly number[];
}

export interface PaceBucket {
  readonly startSec: number;
  readonly endSec: number;
  readonly wpm: number;
  readonly zone: PaceZone;
}

export type ScoreGrade =
  | 'Broadcast Ready'
  | 'Strong Cadence'
  | 'Trim Fillers'
  | 'Fix Stalls'
  | 'Ease Pace'
  | 'Pick Up Pace'
  | 'Add Inflection'
  | 'Needs Polish'
  | 'High Friction';

export interface ScoreBreakdown {
  readonly total: number;
  readonly grade: ScoreGrade;
  readonly paceScore: number;
  readonly fillerScore: number;
  readonly pauseScore: number;
  readonly expressivenessScore: number;
  readonly weights: {
    readonly pace: number;
    readonly filler: number;
    readonly pause: number;
    readonly expressiveness: number;
  };
  readonly notes: readonly string[];
}

export interface TightenedRewrite {
  readonly script: string;
  readonly removedFillers: number;
  readonly insertedPauseCues: number;
  readonly beats: readonly string[];
}

export type WerOp = 'match' | 'sub' | 'del' | 'ins';

export interface WerDiffToken {
  readonly op: WerOp;
  readonly reference: string | null;
  readonly hypothesis: string | null;
}

export interface WerResult {
  readonly wer: number;
  readonly accuracyPct: number;
  readonly substitutions: number;
  readonly deletions: number;
  readonly insertions: number;
  readonly referenceWordCount: number;
  readonly hypothesisWordCount: number;
  readonly diffTokens: readonly WerDiffToken[];
}

export interface AcousticHesitation {
  readonly id: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly durationSec: number;
  readonly medianHz: number;
  readonly clarity: number;
  readonly pitchStdSt: number;
  readonly reason: string;
}

export type ProsodyCoachingKind = 'rushed-monotone' | 'statement-uptalk' | 'hesitation-cluster';

export interface ProsodyCoachingMoment {
  readonly id: string;
  readonly kind: ProsodyCoachingKind;
  readonly label: string;
  readonly startSec: number;
  readonly endSec: number;
  readonly summary: string;
  readonly detail: string;
  readonly auditionRate: 0.75 | 1;
  readonly actionLabel: string;
  readonly severity: number;
}

export interface CrossModalFusion {
  readonly acousticHesitations: readonly AcousticHesitation[];
  readonly coachingMoments: readonly ProsodyCoachingMoment[];
}

export interface CadenceAnalysis {
  readonly transcriptText: string;
  readonly words: readonly TranscriptWord[];
  readonly fillers: readonly FillerEvent[];
  readonly topFillerCounts: readonly { readonly phrase: string; readonly count: number }[];
  readonly fillersPerMin: number;
  readonly avgWpm: number;
  readonly activeWpm: number;
  readonly peakWpm: number;
  readonly paceBuckets: readonly PaceBucket[];
  readonly rushedPct: number;
  readonly score: ScoreBreakdown;
  readonly tightened: TightenedRewrite;
  readonly wer: WerResult | null;
  readonly fusion: CrossModalFusion;
}

export type WhisperJobState =
  | { readonly status: 'idle' }
  | {
      readonly status: 'loading-model';
      readonly progressPct: number;
      readonly file: string;
      readonly backend: WhisperBackend;
      readonly note?: string;
    }
  | {
      readonly status: 'transcribing';
      readonly backend: WhisperBackend;
      readonly startedAt: number;
    }
  | {
      readonly status: 'ready';
      readonly backend: WhisperBackend;
      readonly inferenceMs: number;
      readonly fallbackReason?: string;
    }
  | {
      readonly status: 'error';
      readonly message: string;
      readonly recoverable: boolean;
    };

export interface TakeSnapshot {
  readonly id: string;
  readonly label: string;
  readonly savedAt: number;
  readonly sourceTitle: string;
  readonly durationSec: number;
  readonly scoreTotal: number;
  readonly avgWpm: number;
  readonly peakWpm: number;
  readonly fillersPerMin: number;
  readonly fillerCount: number;
  readonly stallCount: number;
  readonly pauseRatio: number;
  readonly pitchRangeSemitones: number;
  readonly snrDb: number;
}

export interface TakeDeltaRow {
  readonly metric: string;
  readonly unit: string;
  readonly takeA: number;
  readonly takeB: number;
  readonly delta: number;
  readonly improved: boolean | null;
  readonly formattedA: string;
  readonly formattedB: string;
  readonly formattedDelta: string;
}

export type WorkerInboundMessage =
  | {
      readonly type: 'transcribe';
      readonly jobId: number;
      readonly audio: Float32Array;
      readonly preferredBackend?: WhisperBackend;
    }
  | {
      readonly type: 'warmup';
      readonly preferredBackend?: WhisperBackend;
    };

export type WorkerOutboundMessage =
  | {
      readonly type: 'model-progress';
      readonly jobId: number | null;
      readonly progressPct: number;
      readonly file: string;
      readonly backend: WhisperBackend;
      readonly note?: string;
    }
  | {
      readonly type: 'transcribing';
      readonly jobId: number;
      readonly backend: WhisperBackend;
    }
  | {
      readonly type: 'result';
      readonly jobId: number;
      readonly backend: WhisperBackend;
      readonly inferenceMs: number;
      readonly fallbackReason?: string;
      readonly text: string;
      readonly chunks: readonly RawWhisperChunk[];
    }
  | {
      readonly type: 'error';
      readonly jobId: number | null;
      readonly message: string;
    };
