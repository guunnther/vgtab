import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  useWindowDimensions: () => ({ width: 800, height: 600 }),
}));

import {
  classifyLayoutMode,
  getStudioPanelWidth,
} from '../../mobile/src/hooks/useLayoutMode';

describe('useLayoutMode breakpoints', () => {
  it('classifies compact, studio, and wide widths at exact boundaries', () => {
    expect(classifyLayoutMode(390)).toBe('compact');
    expect(classifyLayoutMode(599)).toBe('compact');
    expect(classifyLayoutMode(600)).toBe('studio');
    expect(classifyLayoutMode(768)).toBe('studio');
    expect(classifyLayoutMode(919)).toBe('studio');
    expect(classifyLayoutMode(920)).toBe('wide');
    expect(classifyLayoutMode(1280)).toBe('wide');
    expect(classifyLayoutMode(Number.NaN)).toBe('compact');
  });

  it('computes clamped studio side-panel widths for each mode', () => {
    expect(getStudioPanelWidth('compact', 390)).toBe(0);
    expect(getStudioPanelWidth('studio', 600)).toBe(260);
    expect(getStudioPanelWidth('studio', 768)).toBe(276);
    expect(getStudioPanelWidth('studio', 919)).toBe(300);
    expect(getStudioPanelWidth('wide', 920)).toBe(320);
    expect(getStudioPanelWidth('wide', 1440)).toBe(320);
  });
});
