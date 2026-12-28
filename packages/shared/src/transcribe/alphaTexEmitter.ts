import type {
  AlphaTexEmitOptions,
  FrettedNote,
  FrettedSlice,
  MultiTrackAlphaTexTrack,
  QuantizedDrumSlice,
  QuantizedNoteSlice,
  SupportedTimeSignature,
  TempoGrid,
} from './types';

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const DEFAULT_TEMPO_CHANGE_THRESHOLD_BPM = 4;

export function midiToAlphaTexPitch(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const name = SHARP_NAMES[clamped % 12];
  const octave = Math.floor(clamped / 12) - 1;
  return `${name}${octave}`;
}

function defaultStringLabels(tuningMidi: readonly number[]): string[] {
  if (
    tuningMidi.length === 6 &&
    tuningMidi[0] === 64 &&
    tuningMidi[1] === 59 &&
    tuningMidi[2] === 55 &&
    tuningMidi[3] === 50 &&
    tuningMidi[4] === 45 &&
    tuningMidi[5] === 40
  ) {
    return ['e', 'B', 'G', 'D', 'A', 'E'];
  }
  return tuningMidi.map((midi, idx) => {
    const pitch = SHARP_NAMES[Math.round(midi) % 12];
    if (idx === 0 && tuningMidi.length >= 6) return pitch.toLowerCase();
    return pitch;
  });
}

function meterToTsTokens(ts: SupportedTimeSignature): { num: number; denom: number } {
  const raw =
    ts === '3/4'
      ? { num: 3, denom: 4 }
      : ts === '5/4'
        ? { num: 5, denom: 4 }
        : ts === '6/8'
          ? { num: 6, denom: 8 }
          : ts === '7/8'
            ? { num: 7, denom: 8 }
            : { num: 4, denom: 4 };
  // Enforce alphaTab compatibility: numerator <= 32, denominator >= 4.
  return {
    num: Math.max(1, Math.min(32, raw.num)),
    denom: Math.max(4, raw.denom),
  };
}

function formatAlphaTexNote(note: FrettedNote): string {
  const base = `${note.fret}.${note.alphaString}`;
  const effects: string[] = [];
  if (note.bendQuarterTones !== undefined && note.bendQuarterTones > 0) {
    const peak = Math.min(8, Math.max(1, Math.round(note.bendQuarterTones)));
    if (note.bendRelease) {
      effects.push(`b (0 ${peak} 0)`);
    } else {
      effects.push(`b (0 ${peak})`);
    }
  }
  if (note.vibrato) {
    effects.push('v');
  }
  return effects.length > 0 ? `${base}{${effects.join(' ')}}` : base;
}

function formatAlphaTexSlice(slice: FrettedSlice): string {
  const dur = `:${slice.durationDenom}`;
  const dot = slice.dotted ? '{d}' : '';
  if (slice.isRest || slice.notes.length === 0) {
    return `${dur} r${dot}`;
  }
  if (slice.notes.length === 1) {
    return `${dur} ${formatAlphaTexNote(slice.notes[0])}${dot}`;
  }
  const inside = slice.notes.map(formatAlphaTexNote).join(' ');
  return `${dur} (${inside})${dot}`;
}

function groupByBar(slices: readonly FrettedSlice[]): FrettedSlice[][] {
  if (slices.length === 0) return [];
  const barMap = new Map<number, FrettedSlice[]>();
  let maxBar = 0;
  for (const s of slices) {
    if (s.barIndex > maxBar) maxBar = s.barIndex;
    const list = barMap.get(s.barIndex) ?? [];
    list.push(s);
    barMap.set(s.barIndex, list);
  }
  const bars: FrettedSlice[][] = [];
  for (let b = 0; b <= maxBar; b++) {
    bars.push(barMap.get(b) ?? []);
  }
  return bars;
}

/**
 * Emit valid alphaTex compatible with alphaTab's `AlphaTexImporter`,
 * `Gp7Exporter`, `MidiFileGenerator`, and `HiddenSynthBridge`.
 *
 * Supports mixed meters (`3/4`, `4/4`, `5/4`, `6/8`, `7/8`) and mid-song
 * variable `\tempo` markers when driven by a neural `TempoGrid`.
 */
export function emitAlphaTex(
  slices: readonly FrettedSlice[],
  grid: TempoGrid,
  options: AlphaTexEmitOptions,
): string {
  const safeTitle = (options.title ?? 'Transcribed Solo')
    .replace(/["\\\r\n]/g, ' ')
    .trim();
  const initialTempo = Math.round(
    Math.max(40, Math.min(240, slices[0]?.barBpm ?? grid.bars?.[0]?.bpm ?? grid.bpm)),
  );
  const tuningNames =
    options.tuningNames && options.tuningNames.length === options.tuningMidi.length
      ? [...options.tuningNames]
      : options.tuningMidi.map(midiToAlphaTexPitch);
  const capo = Math.max(0, Math.min(12, Math.round(options.capo ?? 0)));
  const program =
    options.program ?? (options.tuningMidi.length === 4 ? 33 : 25);
  const tempoThreshold =
    options.tempoChangeThresholdBpm ?? DEFAULT_TEMPO_CHANGE_THRESHOLD_BPM;

  const headerLines = [
    `\\title "${safeTitle || 'Transcribed Solo'}"`,
    `\\tempo ${initialTempo}`,
    `\\instrument ${program}`,
    `\\tuning (${tuningNames.join(' ')})`,
  ];
  if (capo > 0) {
    headerLines.push(`\\capo ${capo}`);
  }

  const bars = groupByBar(slices);
  if (bars.length === 0) {
    const ts = meterToTsTokens(grid.timeSignature);
    headerLines.push(`\\ts ${ts.num} ${ts.denom} :1 r`);
    return `${headerLines.join('\n')}\n`;
  }

  const barStrings: string[] = [];
  let activeTs: SupportedTimeSignature | null = null;
  let activeTempo = initialTempo;

  for (let b = 0; b < bars.length; b++) {
    const barSlices = bars[b];
    const barTs = barSlices[0]?.timeSignature ?? grid.bars?.[b]?.timeSignature ?? grid.timeSignature;
    const rawBarBpm = barSlices[0]?.barBpm ?? grid.bars?.[b]?.bpm;
    const barBpm =
      rawBarBpm !== undefined
        ? Math.round(Math.max(40, Math.min(240, rawBarBpm)))
        : activeTempo;

    const prefixes: string[] = [];
    if (barTs !== activeTs) {
      const ts = meterToTsTokens(barTs);
      prefixes.push(`\\ts ${ts.num} ${ts.denom}`);
      activeTs = barTs;
    }
    if (b > 0 && Math.abs(barBpm - activeTempo) >= tempoThreshold) {
      prefixes.push(`\\tempo ${barBpm}`);
      activeTempo = barBpm;
    }
    const prefix = prefixes.length > 0 ? `${prefixes.join(' ')} ` : '';

    if (barSlices.length === 0) {
      barStrings.push(`${prefix}:1 r`);
      continue;
    }

    const tokens = barSlices.map(formatAlphaTexSlice).join(' ');
    barStrings.push(`${prefix}${tokens}`);
  }

  return `${headerLines.join('\n')}\n${barStrings.join(' |\n')}\n`;
}

function formatAsciiNoteToken(note: FrettedNote): string {
  let token = String(note.fret);
  if (note.bendQuarterTones !== undefined && note.bendQuarterTones > 0) {
    const semitones = Math.max(1, Math.round(note.bendQuarterTones / 2));
    const targetFret = note.fret + semitones;
    if (note.bendRelease) {
      token = `${note.fret}b${targetFret}r${note.fret}`;
    } else {
      token = `${note.fret}b${targetFret}`;
    }
  }
  if (note.vibrato) {
    token = `${token}~`;
  }
  return token;
}

/**
 * Render quantized `FrettedSlice[]` into cleanly aligned N-string ASCII tab
 * (`.txt`) that round-trips cleanly through `parseAsciiTab()`, emitting section
 * annotations whenever meter or tempo shifts significantly.
 */
export function frettedBarsToAsciiTab(
  slices: readonly FrettedSlice[],
  grid: TempoGrid,
  options: AlphaTexEmitOptions,
): string {
  const numStrings = options.tuningMidi.length;
  const rawLabels =
    options.stringLabels && options.stringLabels.length === numStrings
      ? [...options.stringLabels]
      : defaultStringLabels(options.tuningMidi);
  const labelWidth = Math.max(...rawLabels.map((l) => l.length), 1);
  const labels = rawLabels.map((l) => l.padEnd(labelWidth, ' '));

  const tuningNames =
    options.tuningNames && options.tuningNames.length === numStrings
      ? [...options.tuningNames]
      : options.tuningMidi.map(midiToAlphaTexPitch);
  const capo = Math.max(0, Math.min(12, Math.round(options.capo ?? 0)));
  const barsPerLine = Math.max(1, options.barsPerLine ?? 4);
  const tempoThreshold =
    options.tempoChangeThresholdBpm ?? DEFAULT_TEMPO_CHANGE_THRESHOLD_BPM;

  const initialBpm = Math.round(slices[0]?.barBpm ?? grid.bars?.[0]?.bpm ?? grid.bpm);
  const header: string[] = [];
  if (options.title) header.push(`Song: ${options.title.trim()}`);
  header.push(`Tempo: ${initialBpm} BPM`);
  header.push(`Tuning: ${tuningNames.join(' ')}`);
  if (capo > 0) header.push(`Capo: ${capo}`);

  const bars = groupByBar(slices);
  if (bars.length === 0) return `${header.join('\n')}\n`;

  const systems: string[] = [];
  let activeTs: SupportedTimeSignature =
    bars[0]?.[0]?.timeSignature ?? grid.bars?.[0]?.timeSignature ?? grid.timeSignature;
  let activeBpm = initialBpm;

  let startBar = 0;
  while (startBar < bars.length) {
    // Emit a clean section heading before bars that shift meter or tempo
    const firstSlice = bars[startBar]?.[0];
    const sysTs = firstSlice?.timeSignature ?? grid.bars?.[startBar]?.timeSignature ?? activeTs;
    const rawSysBpm = firstSlice?.barBpm ?? grid.bars?.[startBar]?.bpm;
    const sysBpm = rawSysBpm !== undefined ? Math.round(rawSysBpm) : activeBpm;

    let sectionHeader: string | null = null;
    if (startBar > 0 && (sysTs !== activeTs || Math.abs(sysBpm - activeBpm) >= tempoThreshold)) {
      sectionHeader = `[Bar ${startBar + 1} - ${sysTs}, ${sysBpm} BPM]`;
      activeTs = sysTs;
      activeBpm = sysBpm;
    }

    // Break system early if a subsequent bar within `barsPerLine` shifts meter/tempo
    let endBar = Math.min(bars.length, startBar + barsPerLine);
    for (let probe = startBar + 1; probe < endBar; probe++) {
      const pSlice = bars[probe]?.[0];
      const pTs = pSlice?.timeSignature ?? grid.bars?.[probe]?.timeSignature ?? activeTs;
      const pRawBpm = pSlice?.barBpm ?? grid.bars?.[probe]?.bpm;
      const pBpm = pRawBpm !== undefined ? Math.round(pRawBpm) : activeBpm;
      if (pTs !== activeTs || Math.abs(pBpm - activeBpm) >= tempoThreshold) {
        endBar = probe;
        break;
      }
    }

    const rows = labels.map((lbl) => `${lbl}|`);

    for (let b = startBar; b < endBar; b++) {
      const barSlices = bars[b];
      const barRows = new Array<string>(numStrings).fill('-');

      if (barSlices.length === 0) {
        const emptyWidth = Math.max(8, grid.sixteenthsPerBar);
        for (let s = 0; s < numStrings; s++) {
          barRows[s] = '-'.repeat(emptyWidth);
        }
      } else {
        for (const slice of barSlices) {
          const perString = new Array<string>(numStrings).fill('-');
          let maxTokenLen = 1;
          if (!slice.isRest) {
            for (const note of slice.notes) {
              if (note.stringIndex >= 0 && note.stringIndex < numStrings) {
                const tok = formatAsciiNoteToken(note);
                perString[note.stringIndex] = tok;
                if (tok.length > maxTokenLen) maxTokenLen = tok.length;
              }
            }
          }
          const cellWidth = Math.max(maxTokenLen + 1, Math.min(12, slice.durationSixteenths * 2));
          for (let s = 0; s < numStrings; s++) {
            barRows[s] += perString[s].padEnd(cellWidth, '-');
          }
        }
      }

      for (let s = 0; s < numStrings; s++) {
        rows[s] += `${barRows[s]}|`;
      }
    }

    systems.push(sectionHeader ? `${sectionHeader}\n${rows.join('\n')}` : rows.join('\n'));
    startBar = endBar;
  }

  return `${header.join('\n')}\n\n${systems.join('\n\n')}\n`;
}

/* -------------------------------------------------------------------------- */
/*                    Multi-Track Band alphaTex Emitter                       */
/* -------------------------------------------------------------------------- */

/**
 * Exact GM MIDI percussion note -> `alphaTab` default articulation name
 * (`\articulation defaults` verified against bundled `alphaTab v1.9.0`).
 */
const GM_DRUM_TO_ALPHATAB_ARTICULATION: Readonly<Record<number, string>> = {
  35: 'Kick (hit)',
  36: 'Kick (hit) 2',
  37: 'Snare (side stick)',
  38: 'Snare (hit)',
  39: 'Snare (hit)',
  40: 'Snare (rim shot)',
  41: 'Very Low Tom (hit)',
  42: 'Hi-Hat (closed)',
  43: 'Very Low Tom (hit)',
  44: 'Pedal Hi-Hat (hit)',
  45: 'Low Tom (hit)',
  46: 'Hi-Hat (open)',
  47: 'Mid Tom (hit)',
  48: 'High Tom (hit)',
  49: 'Crash high (hit)',
  50: 'High Floor Tom (hit)',
  51: 'Ride (middle)',
  52: 'China (hit)',
  53: 'Ride (bell)',
  54: 'Tambourine (hit)',
  55: 'Splash (hit)',
  56: 'Cowbell medium (hit)',
  57: 'Crash medium (hit)',
  58: 'Vibraslap (hit)',
  59: 'Ride (edge)',
  60: 'Bongo High (hit)',
  61: 'Bongo Low (hit)',
  62: 'Conga high (mute)',
  63: 'Conga high (hit)',
  64: 'Conga low (hit)',
  65: 'Timbale high (hit)',
  66: 'Timbale low (hit)',
  67: 'Agogo high (hit)',
  68: 'Agogo low (hit)',
  71: 'Whistle high (hit)',
  72: 'Whistle low (hit)',
  73: 'Guiro (hit)',
  74: 'Guiro (scrap-return)',
  76: 'Woodblock high (hit)',
  77: 'Woodblock low (hit)',
  78: 'Cuica (mute)',
  79: 'Cuica (open)',
  86: 'Surdo (hit)',
  87: 'Surdo (mute)',
};

export function gmDrumMidiToArticulation(midi: number): string {
  const rounded = Math.round(midi);
  const direct = GM_DRUM_TO_ALPHATAB_ARTICULATION[rounded];
  if (direct) return direct;
  if (rounded < 38) return 'Kick (hit) 2';
  if (rounded < 42) return 'Snare (hit)';
  if (rounded < 47) return 'Hi-Hat (closed)';
  if (rounded < 51) return 'Mid Tom (hit)';
  return 'Ride (middle)';
}

function escapeAlphaTexQuoted(raw: string): string {
  return raw.replace(/["\\\r\n]/g, ' ').trim();
}

function groupSlicesByBar<T extends { barIndex: number }>(
  slices: readonly T[],
  totalBars: number,
): T[][] {
  const map = new Map<number, T[]>();
  for (const s of slices) {
    const list = map.get(s.barIndex) ?? [];
    list.push(s);
    map.set(s.barIndex, list);
  }
  const out: T[][] = [];
  for (let b = 0; b < totalBars; b++) {
    out.push(map.get(b) ?? []);
  }
  return out;
}

function formatPitchedSlice(slice: QuantizedNoteSlice): string {
  const dur = `:${slice.durationDenom}`;
  const dot = slice.dotted ? '{d}' : '';
  if (slice.isRest || slice.notes.length === 0) {
    return `${dur} r${dot}`;
  }
  if (slice.notes.length === 1) {
    return `${dur} ${midiToAlphaTexPitch(slice.notes[0].midi)}${dot}`;
  }
  const pitches = slice.notes.map((n) => midiToAlphaTexPitch(n.midi)).join(' ');
  return `${dur} (${pitches})${dot}`;
}

function formatDrumSlice(slice: QuantizedDrumSlice): string {
  const dur = `:${slice.durationDenom}`;
  const dot = slice.dotted ? '{d}' : '';
  if (slice.isRest || slice.hits.length === 0) {
    return `${dur} r${dot}`;
  }
  const uniqueNames = Array.from(new Set(slice.hits.map(gmDrumMidiToArticulation)));
  if (uniqueNames.length === 1) {
    return `${dur} "${uniqueNames[0]}"${dot}`;
  }
  return `${dur} (${uniqueNames.map((n) => `"${n}"`).join(' ')})${dot}`;
}

function emitTrackBars(
  track: MultiTrackAlphaTexTrack,
  totalBars: number,
  grid: TempoGrid,
  initialTempo: number,
  tempoThreshold: number,
): string {
  const bars: Array<Array<FrettedSlice | QuantizedNoteSlice | QuantizedDrumSlice>> =
    track.kind === 'tab'
      ? groupSlicesByBar(track.frettedSlices ?? [], totalBars)
      : track.kind === 'drums'
        ? groupSlicesByBar(track.drumSlices ?? [], totalBars)
        : groupSlicesByBar(track.pitchedSlices ?? [], totalBars);

  const barStrings: string[] = [];
  let activeTs: SupportedTimeSignature | null = null;
  let activeTempo = initialTempo;

  for (let b = 0; b < totalBars; b++) {
    const barSlices = bars[b] ?? [];
    const barTs =
      barSlices[0]?.timeSignature ?? grid.bars?.[b]?.timeSignature ?? grid.timeSignature;
    const rawBarBpm = barSlices[0]?.barBpm ?? grid.bars?.[b]?.bpm;
    const barBpm =
      rawBarBpm !== undefined
        ? Math.round(Math.max(40, Math.min(240, rawBarBpm)))
        : activeTempo;

    const prefixes: string[] = [];
    if (barTs !== activeTs) {
      const ts = meterToTsTokens(barTs);
      prefixes.push(`\\ts (${ts.num} ${ts.denom})`);
      activeTs = barTs;
    }
    if (b > 0 && Math.abs(barBpm - activeTempo) >= tempoThreshold) {
      prefixes.push(`\\tempo ${barBpm}`);
      activeTempo = barBpm;
    }
    const prefix = prefixes.length > 0 ? `${prefixes.join(' ')} ` : '';

    if (barSlices.length === 0) {
      barStrings.push(`${prefix}:1 r`);
      continue;
    }

    const tokens =
      track.kind === 'tab'
        ? (barSlices as FrettedSlice[]).map(formatAlphaTexSlice).join(' ')
        : track.kind === 'drums'
          ? (barSlices as QuantizedDrumSlice[]).map(formatDrumSlice).join(' ')
          : (barSlices as QuantizedNoteSlice[]).map(formatPitchedSlice).join(' ');

    barStrings.push(`${prefix}${tokens}`);
  }

  return barStrings.join(' |\n');
}

export interface MultiTrackAlphaTexOptions {
  title?: string;
  tempoChangeThresholdBpm?: number;
}

/**
 * Emit valid multi-track `alphaTex` combining Guitar/Bass tabs, Keys/Synth
 * pitched staves, and GM Drums (`\instrument percussion` + `\articulation defaults`).
 * Every track is padded to identical bar counts for clean `AlphaTexImporter`,
 * `Gp7Exporter`, and `MidiFileGenerator` compilation.
 */
export function emitMultiTrackAlphaTex(
  tracks: readonly MultiTrackAlphaTexTrack[],
  grid: TempoGrid,
  options: MultiTrackAlphaTexOptions = {},
): string {
  const safeTitle = escapeAlphaTexQuoted(options.title ?? 'Transcribed Band') || 'Transcribed Band';
  const initialTempo = Math.round(
    Math.max(40, Math.min(240, grid.bars?.[0]?.bpm ?? grid.bpm)),
  );
  const tempoThreshold =
    options.tempoChangeThresholdBpm ?? DEFAULT_TEMPO_CHANGE_THRESHOLD_BPM;

  if (tracks.length === 0) {
    const ts = meterToTsTokens(grid.timeSignature);
    return [
      `\\title "${safeTitle}"`,
      `\\tempo ${initialTempo}`,
      `\\track "Guitar" "Gtr"`,
      `\\staff{tabs}`,
      `\\instrument 25`,
      `\\tuning (E4 B3 G3 D3 A2 E2)`,
      `\\ts (${ts.num} ${ts.denom}) :1 r`,
      '',
    ].join('\n');
  }

  // If only one tab track is present, emit standard single-track alphaTex cleanly.
  if (tracks.length === 1 && tracks[0].kind === 'tab' && tracks[0].tuningMidi) {
    return emitAlphaTex(tracks[0].frettedSlices ?? [], grid, {
      title: safeTitle,
      tuningMidi: tracks[0].tuningMidi,
      tuningNames: tracks[0].tuningNames,
      capo: tracks[0].capo,
      program: tracks[0].program,
      tempoChangeThresholdBpm: tempoThreshold,
    });
  }

  let maxBarIdx = 0;
  for (const t of tracks) {
    const slices =
      t.kind === 'tab'
        ? t.frettedSlices ?? []
        : t.kind === 'drums'
          ? t.drumSlices ?? []
          : t.pitchedSlices ?? [];
    for (const s of slices) {
      if (s.barIndex > maxBarIdx) maxBarIdx = s.barIndex;
    }
  }
  const totalBars = Math.max(1, maxBarIdx + 1, grid.bars?.length ?? 0);

  const lines: string[] = [
    `\\title "${safeTitle}"`,
    `\\tempo ${initialTempo}`,
  ];

  for (const track of tracks) {
    const safeName = escapeAlphaTexQuoted(track.name) || 'Track';
    const safeShort = escapeAlphaTexQuoted(track.shortName) || safeName.slice(0, 4);
    lines.push(`\\track "${safeName}" "${safeShort}"`);

    if (track.kind === 'tab') {
      const tuningMidi = track.tuningMidi ?? [64, 59, 55, 50, 45, 40];
      const tuningNames =
        track.tuningNames && track.tuningNames.length === tuningMidi.length
          ? [...track.tuningNames]
          : tuningMidi.map(midiToAlphaTexPitch);
      const capo = Math.max(0, Math.min(12, Math.round(track.capo ?? 0)));
      lines.push(`\\staff{tabs}`);
      lines.push(`\\instrument ${Math.max(0, Math.min(127, Math.round(track.program)))}`);
      lines.push(`\\tuning (${tuningNames.join(' ')})`);
      if (capo > 0) lines.push(`\\capo ${capo}`);
    } else if (track.kind === 'drums') {
      lines.push(`\\staff{score}`);
      lines.push(`\\instrument percussion`);
      lines.push(`\\articulation defaults`);
    } else {
      lines.push(`\\staff{score}`);
      lines.push(`\\instrument ${Math.max(0, Math.min(127, Math.round(track.program)))}`);
      lines.push(`\\tuning piano`);
    }

    lines.push(emitTrackBars(track, totalBars, grid, initialTempo, tempoThreshold));
  }

  return `${lines.join('\n')}\n`;
}
