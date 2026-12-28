import type { QuantizedNoteSlice } from './types';

export interface OpenFretTokenizerJson {
  model?: {
    vocab?: Record<string, number>;
  };
  vocab?: Record<string, number>;
  added_tokens?: Array<{ id: number; content: string }>;
}

export interface DecodedTabSlot {
  /** 0-based index into `tuningMidi` (0 = highest string). */
  stringIndex: number;
  fret: number;
}

/**
 * Pure-TS WordLevel tokenizer compatible with `mylonasc/open-fret-tab`
 * (`CAPO_*`, `TUNING_*`, `NO_*`, `NF_*`, `TS_*`, `TAB_<string>_<fret>`).
 */
export class OpenFretTokenizer {
  readonly vocab: Map<string, number>;
  readonly idToToken: Map<number, string>;
  readonly padId: number;
  readonly bosId: number;
  readonly eosId: number;
  readonly unkId: number;

  constructor(vocabMap: Record<string, number>) {
    this.vocab = new Map(Object.entries(vocabMap));
    this.idToToken = new Map();
    for (const [tok, id] of this.vocab) {
      this.idToToken.set(id, tok);
    }
    this.padId = this.vocab.get('[PAD]') ?? 0;
    this.unkId = this.vocab.get('[UNK]') ?? 1;
    this.bosId = this.vocab.get('[BOS]') ?? 2;
    this.eosId = this.vocab.get('[EOS]') ?? 3;
  }

  static fromJson(raw: string | OpenFretTokenizerJson): OpenFretTokenizer {
    const parsed: OpenFretTokenizerJson = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const baseVocab: Record<string, number> = {
      ...(parsed.model?.vocab ?? parsed.vocab ?? {}),
    };
    if (Array.isArray(parsed.added_tokens)) {
      for (const entry of parsed.added_tokens) {
        if (entry && typeof entry.content === 'string' && typeof entry.id === 'number') {
          baseVocab[entry.content] = entry.id;
        }
      }
    }
    return new OpenFretTokenizer(baseVocab);
  }

  private tokenId(token: string): number {
    return this.vocab.get(token) ?? this.unkId;
  }

  /**
   * Encode a window of quantized note slices into conditioned Open-Fret input
   * token IDs (`CAPO_<c>`, `TUNING_<m>`, `NO_<midi>`, `TS_<sixteenths>`, `NF_<midi>`).
   */
  encodeWindowToTokenIds(
    slices: readonly QuantizedNoteSlice[],
    tuningMidi: readonly number[],
    capo: number,
  ): number[] {
    const tokens: string[] = [`CAPO_${Math.max(0, Math.min(12, Math.round(capo)))}`];
    // Open-Fret lists strings from lowest to highest or exact tuning pitch tags
    for (let s = tuningMidi.length - 1; s >= 0; s--) {
      tokens.push(`TUNING_${Math.round(tuningMidi[s])}`);
    }

    for (const slice of slices) {
      if (!slice.isRest && slice.notes.length > 0) {
        for (const n of slice.notes) {
          tokens.push(`NO_${Math.round(n.midi)}`);
        }
        tokens.push(`TS_${slice.durationSixteenths}`);
        for (const n of slice.notes) {
          tokens.push(`NF_${Math.round(n.midi)}`);
        }
      } else {
        tokens.push(`TS_${slice.durationSixteenths}`);
      }
    }

    return [this.bosId, ...tokens.map((t) => this.tokenId(t)), this.eosId];
  }

  /**
   * Parse generated token IDs into ordered `TAB_<string>_<fret>` attacks,
   * preserving attack grouping across `TS_*` delimiters.
   */
  decodeTabTokensToGroups(
    tokenIds: readonly number[],
    numStrings: number,
  ): DecodedTabSlot[][] {
    const groups: DecodedTabSlot[][] = [];
    let current: DecodedTabSlot[] = [];

    for (const id of tokenIds) {
      if (id === this.eosId) break;
      const tok = this.idToToken.get(id);
      if (!tok || tok === '[PAD]' || tok === '[BOS]') continue;

      if (tok.startsWith('TS_')) {
        if (current.length > 0) {
          groups.push(current);
          current = [];
        }
        continue;
      }

      const match = /^TAB_(\d+)_(\d+)$/.exec(tok);
      if (match) {
        const rawString = Number(match[1]);
        const fret = Number(match[2]);
        // Normalize 1-based string index (1..numStrings) -> 0-based (0..numStrings-1)
        const stringIndex =
          rawString >= 1 && rawString <= numStrings
            ? rawString - 1
            : rawString >= 0 && rawString < numStrings
              ? rawString
              : -1;
        if (stringIndex >= 0 && Number.isFinite(fret)) {
          current.push({ stringIndex, fret });
        }
      }
    }

    if (current.length > 0) {
      groups.push(current);
    }

    return groups;
  }
}
