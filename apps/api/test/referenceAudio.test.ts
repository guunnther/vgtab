import { describe, expect, it } from 'vitest';
import { extractYouTubeVideoId, formatTimeSec } from '@vgtab/shared';

describe('referenceAudio helpers', () => {
  it('extracts 11-char IDs from supported YouTube URL formats and rejects invalid strings', () => {
    const id = 'dQw4w9WgXcQ';
    expect(extractYouTubeVideoId(`https://www.youtube.com/watch?v=${id}`)).toBe(id);
    expect(extractYouTubeVideoId(`https://youtu.be/${id}?t=42`)).toBe(id);
    expect(extractYouTubeVideoId(`https://music.youtube.com/watch?v=${id}&list=RD123`)).toBe(id);
    expect(extractYouTubeVideoId(`https://www.youtube.com/shorts/${id}`)).toBe(id);
    expect(extractYouTubeVideoId(`https://www.youtube.com/embed/${id}`)).toBe(id);
    expect(extractYouTubeVideoId(id)).toBe(id);

    expect(extractYouTubeVideoId('')).toBeNull();
    expect(extractYouTubeVideoId('not-a-valid-url')).toBeNull();
    expect(extractYouTubeVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('https://youtube.com/watch?v=short')).toBeNull();
  });

  it('formats durations safely as m:ss', () => {
    expect(formatTimeSec(0)).toBe('0:00');
    expect(formatTimeSec(65.9)).toBe('1:05');
    expect(formatTimeSec(-10)).toBe('0:00');
    expect(formatTimeSec(Number.NaN)).toBe('0:00');
  });
});
