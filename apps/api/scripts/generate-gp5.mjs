import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as alphaTab from '@coderline/alphatab';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '../fixtures/sample-vgm.gp5');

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

function buildSampleGp5() {
  const w = new Gp5Writer();

  // 1. Version header (GP 5.10)
  w.strByteSize('FICHIER GUITAR PRO v5.10', 30);

  // 2. Score metadata
  w.intByteStr('Hyrule Overworld (VGTab Demo)');
  w.intByteStr('Synthetic 4-Bar VGM Riff');
  w.intByteStr('Koji Kondo (Arr. VGTab)');
  w.intByteStr('The Legend of Zelda: A Link to the Past');
  w.intByteStr('');
  w.intByteStr('Koji Kondo');
  w.intByteStr('');
  w.intByteStr('VGTab Demo Arranger');
  w.intByteStr('Standard tuning, 128 BPM');
  w.i32(0); // notice lines

  // 3. Lyrics (track 0 + 5 empty pairs)
  w.i32(0);
  for (let i = 0; i < 5; i++) {
    w.i32(1);
    w.intStr('');
  }

  // 4. GP5.10 RSE master effect placeholder (19 bytes)
  w.zeros(19);

  // 5. Page setup
  w.zeros(28); // width, height, margins, score size %
  w.i16(0x01ff); // header/footer flags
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

  // 6. Initial tempo
  w.intByteStr('Moderato');
  w.i32(128);
  w.bool(false); // hide tempo

  // 7. Key signature (i32) + octave (u8)
  w.i32(0);
  w.u8(0);

  // 8. 64 MIDI channels (4 ports x 16 channels)
  for (let i = 0; i < 64; i++) {
    w.i32(i === 0 ? 25 : 0); // Acoustic Guitar (steel)
    w.u8(15);
    w.u8(8);
    w.u8(0);
    w.u8(0);
    w.u8(0);
    w.u8(0);
    w.zeros(2);
  }

  // 9. Directions (19 x i16, -1 = unset) + master reverb (i32)
  for (let i = 0; i < 19; i++) w.i16(-1);
  w.i32(0);

  // 10. Bar & track counts
  const bars = [
    // Heroic 4-bar overworld-style riff in A/G: [string(1=high e..6=low E), fret, dur(-1=half,0=quarter,1=eighth)]
    [
      [3, 2, -1],
      [2, 2, 0],
      [1, 0, 0],
    ],
    [
      [1, 2, 0],
      [1, 0, 1],
      [1, 2, 1],
      [1, 5, -1],
    ],
    [
      [1, 4, 0],
      [1, 2, 0],
      [1, 0, 0],
      [2, 3, 0],
    ],
    [
      [2, 2, 0],
      [2, 0, 0],
      [3, 2, -1],
    ],
  ];

  w.i32(bars.length);
  w.i32(1); // 1 track

  // 11. Master bars
  for (let m = 0; m < bars.length; m++) {
    const flags = m === 0 ? 0x03 : 0x00; // time sig on bar 1
    w.u8(flags);
    if (flags & 0x01) w.i8(4); // numerator 4
    if (flags & 0x02) w.i8(4); // denominator 4
    if (flags & 0x03) w.zeros(4); // beams
    w.u8(0); // alternateEndings
    w.u8(0); // tripletFeel
    w.u8(0); // GP5 reserved byte
  }

  // 12. Track 1 header
  w.u8(0); // track flags
  w.strByteSize('Hero Lead Guitar', 40);
  w.i32(6); // string count
  const tuning = [64, 59, 55, 50, 45, 40, 0]; // Standard E A D G B E
  for (const midiNote of tuning) w.i32(midiNote);
  w.i32(1); // port (1-indexed)
  w.i32(1); // primary channel (1-indexed)
  w.i32(2); // effect channel (1-indexed)
  w.i32(24); // frets
  w.i32(0); // capo
  w.zeros(4); // RGB + 1 unused byte (gpReadColor)

  // GP5 staff flags & tail (exact match to alphaTab Gp3To5Importer.readTrack)
  w.u8(0x03); // showTablature (1) | showStandardNotation (2)
  w.u8(0); // unknown byte
  w.u8(0); // unknown byte
  w.u8(0); // bank
  w.u8(0); // unknown byte
  w.i32(0); // tuning clef selector
  w.i32(0); // unknown i32
  w.i32(0); // unknown i32
  w.zeros(10); // skip(10)
  w.u8(0);
  w.u8(0);
  w.zeros(16); // _readRseBank (4 x i32)
  // GP5.10 extra track fields
  w.zeros(4);
  w.intByteStr('');
  w.intByteStr('');

  // 13. Measure x Track voices (2 voices per bar in GP5)
  for (let m = 0; m < bars.length; m++) {
    // GP5 bar prefix byte before reading the 2 voices
    w.u8(0);
    const beats = bars[m];
    // Voice 1
    w.i32(beats.length);
    for (const [strNum, fret, dur] of beats) {
      w.u8(0); // beat flags
      w.i8(dur); // duration
      const strMask = 1 << (7 - strNum);
      w.u8(strMask);
      // Note
      w.u8(0x20); // note flags: noteType present
      w.u8(1); // normal note
      w.i8(fret);
      w.u8(0); // GP5 note flags2
      // GP5 beat flags2 (i16)
      w.i16(0);
    }
    // Voice 2 (empty)
    w.i32(0);
  }

  return w.toBuffer();
}

const buf = buildSampleGp5();
fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, buf);

const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buf));
if (score.masterBars.length !== 4 || score.tracks.length !== 1) {
  throw new Error('Unexpected parsed GP5 structure');
}
console.log(
  `Generated & verified ${OUT_PATH} (${buf.length} bytes): "${score.title}" | ${score.tracks[0].name} | ${score.masterBars.length} bars | ${score.tempo} BPM`,
);
