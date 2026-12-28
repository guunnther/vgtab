import { useWindowDimensions } from 'react-native';

export type LayoutMode = 'compact' | 'studio' | 'wide';

export const STUDIO_BREAKPOINT = 600;
export const WIDE_BREAKPOINT = 920;

/**
 * Pure breakpoint classifier shared across hooks and Vitest tests.
 * - `compact` (`< 600`): single-pane phone UI (e.g. cover screen)
 * - `studio` (`600..919`): 2-pane Reader Studio (e.g. unfolded foldable inner screen)
 * - `wide` (`>= 920`): 2-pane Reader Studio (320px panel) + Master-Detail Browse
 */
export function classifyLayoutMode(width: number): LayoutMode {
  if (!Number.isFinite(width) || width < STUDIO_BREAKPOINT) return 'compact';
  if (width < WIDE_BREAKPOINT) return 'studio';
  return 'wide';
}

/**
 * Computes the right-hand `ReaderStudioPanel` width in dp for each layout mode.
 */
export function getStudioPanelWidth(mode: LayoutMode, width: number): number {
  if (mode === 'compact') return 0;
  if (mode === 'wide') return 320;
  return Math.round(Math.min(300, Math.max(260, width * 0.36)));
}

export interface LayoutModeState {
  mode: LayoutMode;
  width: number;
  height: number;
  isCompact: boolean;
  isStudioLayout: boolean;
  isWide: boolean;
  studioPanelWidth: number;
}

export function useLayoutMode(): LayoutModeState {
  const { width, height } = useWindowDimensions();
  const mode = classifyLayoutMode(width);
  return {
    mode,
    width,
    height,
    isCompact: mode === 'compact',
    isStudioLayout: mode !== 'compact',
    isWide: mode === 'wide',
    studioPanelWidth: getStudioPanelWidth(mode, width),
  };
}
