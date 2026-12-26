export interface HiddenSynthBridgeHandle {
  playPause: () => void;
  stop: () => void;
  setLoop: (loop: boolean) => void;
  setMetronome: (on: boolean) => void;
  setCountIn: (on: boolean) => void;
  setSpeed: (speed: number) => void;
}

export interface HiddenSynthBridgeProps {
  alphaTex: string | null;
  looping: boolean;
  metronome: boolean;
  countIn: boolean;
  onPlayerReady?: (ready: boolean) => void;
  onPlayingChange?: (playing: boolean) => void;
  onBarChange?: (barIndex: number) => void;
  onPositionChange?: (currentMs: number, endMs: number) => void;
  onError?: (message: string) => void;
}

export { HiddenSynthBridge } from './HiddenSynthBridge.web';
