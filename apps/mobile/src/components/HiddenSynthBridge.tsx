import type { ToneProfileId } from '@vgtab/shared';

export interface SynthCursorState {
  currentTime: number;
  endTime: number;
  barIndex: number;
  barProgress: number;
  barDurationMs: number;
  playbackSpeed: number;
  totalBars: number;
}

export interface HiddenSynthBridgeHandle {
  playPause: () => void;
  pause: () => void;
  stop: () => void;
  seekTime: (ms: number) => void;
  setLoop: (loop: boolean) => void;
  setLoopRange: (startBar: number | null, endBar: number | null) => void;
  setMetronome: (on: boolean) => void;
  setCountIn: (on: boolean) => void;
  setSpeed: (speed: number) => void;
  setToneProfile: (profile: ToneProfileId) => void;
  exportScore: (format: 'gp' | 'mid' | 'tex') => Promise<string>;
}

export interface HiddenSynthBridgeProps {
  alphaTex: string | null;
  looping: boolean;
  metronome: boolean;
  countIn: boolean;
  toneProfile?: ToneProfileId;
  onPlayerReady?: (ready: boolean) => void;
  onPlayingChange?: (playing: boolean) => void;
  onBarChange?: (barIndex: number) => void;
  onPositionChange?: (currentMs: number, endMs: number) => void;
  onCursorChange?: (cursor: SynthCursorState) => void;
  onError?: (message: string) => void;
}

export { HiddenSynthBridge } from './HiddenSynthBridge.web';
