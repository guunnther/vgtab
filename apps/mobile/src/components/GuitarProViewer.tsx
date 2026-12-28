import type React from 'react';
import type { TabPersonalPrefs } from '@/lib/overridesStorage';

export interface GuitarProViewerHandle {
  exportScore: (format: 'gp' | 'mid' | 'tex') => Promise<string>;
  pause: () => void;
}

export interface GuitarProViewerProps {
  fileUrl?: string | null;
  base64Data?: string | null;
  alphaTexData?: string | null;
  title: string;
  isDarkMode: boolean;
  initialPrefs?: TabPersonalPrefs;
  onPrefsChange?: (patch: Partial<Omit<TabPersonalPrefs, 'tabId'>>) => void;
  onPracticeStateChange?: (isActive: boolean, tempoPct: number) => void;
  studioMode?: boolean;
  studioPanelWidth?: number;
  headerSlot?: React.ReactNode;
  notesAndOstSlot?: React.ReactNode;
}

export { GuitarProViewer } from './GuitarProViewer.web';
