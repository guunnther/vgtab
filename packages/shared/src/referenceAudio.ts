export interface SectionBookmark {
  id: string;
  label: string;
  timeSec: number;
  staffIndex?: number;
}

export interface TabReferenceAudio {
  tabId: string;
  kind: 'youtube' | 'local-file';
  youtubeVideoId?: string;
  localFileUri?: string;
  localFileName?: string;
  bookmarks: SectionBookmark[];
}

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts and validates an 11-character YouTube video ID from standard
 * `youtube.com/watch?v=`, `youtu.be/`, `music.youtube.com/watch?v=`,
 * `youtube.com/shorts/`, `youtube.com/embed/`, or raw ID strings.
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YT_ID_RE.test(trimmed)) return trimmed;

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return YT_ID_RE.test(seg) ? seg : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = url.searchParams.get('v') ?? '';
      if (YT_ID_RE.test(vParam)) return vParam;

      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live')) {
        return YT_ID_RE.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function formatTimeSec(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
