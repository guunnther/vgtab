export interface LoopRange {
  /** 0-based inclusive start bar index */
  startBar: number;
  /** 0-based inclusive end bar index */
  endBar: number;
}

export interface ScoreTrackInfo {
  index: number;
  name: string;
  shortName: string;
  isPercussion: boolean;
  program: number;
  primaryChannel: number;
  secondaryChannel: number;
  /** Top-to-bottom string pitch labels (e.g. `['E', 'B', 'G', 'D', 'A', 'E']`) */
  tuningLabels?: string[];
}

export interface FretboardNote {
  /** 0-based string index from top/highest string (0 = high e) to bottom/lowest string */
  stringIndex: number;
  fret: number;
  kind: 'open' | 'fretted' | 'special';
}

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function midiNoteToPitchName(midi: number): string {
  if (!Number.isFinite(midi) || midi < 0) return '';
  return PITCH_NAMES[Math.round(midi) % 12];
}

/**
 * Converts alphaTab's 1-based bottom-to-top `Note.string` (1 = lowest string)
 * into `LiveFretboard`'s 0-based top-to-bottom `stringIndex` (0 = highest string).
 */
export function alphaTabStringToIndex(alphaTabString: number, stringCount: number): number {
  return stringCount - alphaTabString;
}

export interface TrackMixerChannelState {
  muted: boolean;
  solo: boolean;
  /** Volume multiplier in range 0.0–2.0 (1.0 = 100%) */
  volume: number;
}

export const DEFAULT_TRACK_MIXER_STATE: TrackMixerChannelState = {
  muted: false,
  solo: false,
  volume: 1,
};

export interface SpeedTrainerConfig {
  enabled: boolean;
  startPct: number;
  targetPct: number;
  stepPct: number;
  loopsPerStep: number;
}

/**
 * Returns the set of 0-based MIDI primaryChannel numbers shared by two or more tracks
 * so the mixer UI can warn the user when controls affect multiple tracks together.
 */
export function findSharedPrimaryChannels(tracks: ScoreTrackInfo[]): Set<number> {
  const counts = new Map<number, number>();
  for (const t of tracks) {
    counts.set(t.primaryChannel, (counts.get(t.primaryChannel) ?? 0) + 1);
  }
  const shared = new Set<number>();
  for (const [ch, count] of counts) {
    if (count > 1) shared.add(ch);
  }
  return shared;
}
