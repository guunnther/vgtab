import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as alphaTab from '@coderline/alphatab';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '../fixtures/multi-track-demo.gp5');

class Gp5Writer {
  constructor() {
    this.chunks = [];
  }
  u8(v) {
    this.chunks.push(Buffer.from([v & 0xff]));
  }
  i8(v) {
    const b = Buffer.alloc(1);
    b.writeInt8(v, 0);
    this.chunks.push(b);
  }
  i16(v) {
    const b = Buffer.alloc(2);
    b.writeInt16LE(v, 0);
    this.chunks.push(b);
  }
  i32(v) {
    const b = Buffer.alloc(4);
    b.writeInt32LE(v, 0);
    this.chunks.push(b);
  }
  bool(v) {
    this.u8(v ? 1 : 0);
  }
  zeros(n) {
    if (n > 0) this.chunks.push(Buffer.alloc(n));
  }
  strByteSize(s, total) {
    const raw = Buffer.from(s, 'latin1').subarray(0, total);
    this.u8(raw.length);
    this.chunks.push(raw);
    if (raw.length < total) this.zeros(total - raw.length);
  }
  intByteStr(s) {
    const raw = Buffer.from(s, 'latin1');
    this.i32(raw.length + 1);
    this.u8(raw.length);
    this.chunks.push(raw);
  }
  intStr(s) {
    const raw = Buffer.from(s, 'latin1');
    this.i32(raw.length);
    this.chunks.push(raw);
  }
  toBuffer() {
    return Buffer.concat(this.chunks);
  }
}

function writeTrackHeader(w, { name, isPercussion, tuning, primaryChannel, secondaryChannel, frets = 24 }) {
  // Flags: bit 0 = percussion, bit 3 = visible on multi-track
  const flags = (isPercussion ? 0x01 : 0x00) | 0x08;
  w.u8(flags);
  w.strByteSize(name, 40);
  w.i32(tuning.length);
  const padded = [...tuning];
  while (padded.length < 7) padded.push(0);
  for (let i = 0; i < 7; i++) w.i32(padded[i]);

  w.i32(1); // port (1-indexed)
  w.i32(primaryChannel + 1); // GP5 channels are 1-indexed
  w.i32(secondaryChannel + 1);
  w.i32(frets);
  w.i32(0); // capo
  w.zeros(4); // RGB + unused byte

  // GP5 staff flags & tail (matches alphaTab Gp3To5Importer.readTrack)
  w.u8(isPercussion ? 0x02 : 0x03); // showTablature (1) | showStandardNotation (2)
  w.u8(0);
  w.u8(0);
  w.u8(0); // bank
  w.u8(0);
  w.i32(0); // clef selector
  w.i32(0);
  w.i32(0);
  w.zeros(10);
  w.u8(0);
  w.u8(0);
  w.zeros(16); // RSE bank
  // GP5.10 extra track fields
  w.zeros(4);
  w.intByteStr('');
  w.intByteStr('');
}

function writeMeasureVoice(w, beats) {
  // GP5 bar prefix byte before reading the 2 voices
  w.u8(0);
  // Voice 1
  w.i32(beats.length);
  for (const beat of beats) {
    // beat: Array<[strNum(1=top..N=bottom), fret, dur]> or single [strNum, fret, dur]
    const notes = Array.isArray(beat[0]) ? beat : [beat];
    const dur = notes[0][2];
    w.u8(0); // beat flags
    w.i8(dur); // duration (-1=half, 0=quarter, 1=eighth)
    let strMask = 0;
    for (const [strNum] of notes) {
      strMask |= 1 << (7 - strNum);
    }
    w.u8(strMask);
    // Notes must be written in ascending string index (top/highest string first)
    const sorted = [...notes].sort((a, b) => a[0] - b[0]);
    for (const [, fret] of sorted) {
      w.u8(0x20); // note flags: noteType present
      w.u8(1); // normal note
      w.i8(fret);
      w.u8(0); // GP5 note flags2
    }
    w.i16(0); // GP5 beat flags2
  }
  // Voice 2 (empty)
  w.i32(0);
}

function buildMultiTrackGp5() {
  const w = new Gp5Writer();

  // 1. Version header (GP 5.10)
  w.strByteSize('FICHIER GUITAR PRO v5.10', 30);

  // 2. Score metadata
  w.intByteStr('Dungeon Trio (VGTab Multi-Track Demo)');
  w.intByteStr('Lead, Bass & Drums 4-Bar Loop');
  w.intByteStr('VGTab Demo');
  w.intByteStr('VGTab Test Suite');
  w.intByteStr('');
  w.intByteStr('VGTab');
  w.intByteStr('');
  w.intByteStr('VGTab Test Generator');
  w.intByteStr('3-track GP5 fixture for mixer & A-B loop tests');
  w.i32(0);

  // 3. Lyrics
  w.i32(0);
  for (let i = 0; i < 5; i++) {
    w.i32(1);
    w.intStr('');
  }

  // 4. GP5.10 RSE master effect placeholder
  w.zeros(19);

  // 5. Page setup
  w.zeros(28);
  w.i16(0x01ff);
  const pageTemplates = [
    '%TITLE%',
    '%SUBTITLE%',
    '%ARTIST%',
    '%ALBUM%',
    'Words by %WORDS%',
    'Music by %MUSIC%',
    'Words & Music by %WORDSMUSIC%',
    'Copyright %COPYRIGHT%',
    'All Rights Reserved',
    'Page %N%/%P%',
  ];
  for (const tpl of pageTemplates) w.intByteStr(tpl);

  // 6. Tempo
  w.intByteStr('Moderato');
  w.i32(120);
  w.bool(false);

  // 7. Key signature + octave
  w.i32(0);
  w.u8(0);

  // 8. 64 MIDI channels (0-indexed: ch 0/1 Lead steel, ch 2/3 Bass finger, ch 9 Drums)
  const programs = new Map([
    [0, 25], // Acoustic Guitar (steel)
    [1, 25],
    [2, 33], // Electric Bass (finger)
    [3, 33],
    [9, 0], // Standard drum kit on GM percussion channel 10 (0-indexed 9)
  ]);
  for (let i = 0; i < 64; i++) {
    w.i32(programs.get(i) ?? 0);
    w.u8(15); // volume
    w.u8(8); // balance
    w.u8(0);
    w.u8(0);
    w.u8(0);
    w.u8(0);
    w.zeros(2);
  }

  // 9. Directions + master reverb
  for (let i = 0; i < 19; i++) w.i16(-1);
  w.i32(0);

  const barCount = 4;
  const trackCount = 3;

  // Lead Guitar (6 strings, E minor motif)
  const leadBars = [
    [
      [1, 0, 0],
      [1, 3, 0],
      [1, 7, 0],
      [1, 5, 0],
    ],
    [
      [1, 3, 0],
      [1, 2, 0],
      [1, 0, -1],
    ],
    [
      [2, 3, 0],
      [2, 5, 0],
      [1, 0, 0],
      [1, 2, 0],
    ],
    [
      [1, 3, 0],
      [1, 2, 0],
      [1, 0, -1],
    ],
  ];

  // Bass Guitar (4 strings, root-fifth quarters)
  const bassBars = [
    [
      [4, 0, 0],
      [4, 0, 0],
      [3, 2, 0],
      [4, 0, 0],
    ],
    [
      [4, 3, 0],
      [4, 3, 0],
      [3, 0, 0],
      [4, 3, 0],
    ],
    [
      [3, 3, 0],
      [3, 3, 0],
      [3, 5, 0],
      [3, 5, 0],
    ],
    [
      [3, 2, 0],
      [3, 2, 0],
      [4, 0, -1],
    ],
  ];

  // Drums (6-string dummy tuning, GM drum MIDI note numbers: 36 kick, 38 snare, 42 closed hat)
  const drumBar = [
    [
      [1, 42, 0],
      [6, 36, 0],
    ],
    [
      [1, 42, 0],
      [4, 38, 0],
    ],
    [
      [1, 42, 0],
      [6, 36, 0],
    ],
    [
      [1, 42, 0],
      [4, 38, 0],
    ],
  ];
  const drumBars = [drumBar, drumBar, drumBar, drumBar];

  // 10. Counts
  w.i32(barCount);
  w.i32(trackCount);

  // 11. Master bars
  for (let m = 0; m < barCount; m++) {
    const flags = m === 0 ? 0x03 : 0x00;
    w.u8(flags);
    if (flags & 0x01) w.i8(4);
    if (flags & 0x02) w.i8(4);
    if (flags & 0x03) w.zeros(4);
    w.u8(0); // alternateEndings
    w.u8(0); // tripletFeel
    w.u8(0); // reserved
  }

  // 12. Track headers
  writeTrackHeader(w, {
    name: 'Lead Guitar',
    isPercussion: false,
    tuning: [64, 59, 55, 50, 45, 40],
    primaryChannel: 0,
    secondaryChannel: 1,
  });
  writeTrackHeader(w, {
    name: 'Bass Guitar',
    isPercussion: false,
    tuning: [43, 38, 33, 28],
    primaryChannel: 2,
    secondaryChannel: 3,
  });
  writeTrackHeader(w, {
    name: 'Drums',
    isPercussion: true,
    tuning: [0, 0, 0, 0, 0, 0],
    primaryChannel: 9,
    secondaryChannel: 9,
    frets: 24,
  });

  // 13. Measure x Track ordering (bar outer loop, track inner loop)
  for (let m = 0; m < barCount; m++) {
    writeMeasureVoice(w, leadBars[m]);
    writeMeasureVoice(w, bassBars[m]);
    writeMeasureVoice(w, drumBars[m]);
  }

  return w.toBuffer();
}

const buf = buildMultiTrackGp5();
fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, buf);

const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buf));
if (score.masterBars.length !== 4 || score.tracks.length !== 3) {
  throw new Error(
    `Unexpected parsed multi-track GP5: bars=${score.masterBars.length}, tracks=${score.tracks.length}`,
  );
}
const summary = score.tracks
  .map(
    (t) =>
      `${t.name} (ch ${t.playbackInfo.primaryChannel}/${t.playbackInfo.secondaryChannel}, prog ${t.playbackInfo.program}, perc=${t.isPercussion})`,
  )
  .join(' | ');
console.log(
  `Generated & verified ${OUT_PATH} (${buf.length} bytes): "${score.title}" | ${score.masterBars.length} bars | ${score.tempo} BPM | ${summary}`,
);
