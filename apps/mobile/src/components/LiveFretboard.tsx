import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import type { FretboardNote } from '@/lib/playbackTypes';

const WINDOW_FRETS = 12;
const INLAY_FRETS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21, 24]);

interface LiveFretboardProps {
  /** Top-to-bottom string labels (e.g. `['E', 'B', 'G', 'D', 'A', 'E']`) */
  stringLabels: string[];
  activeNotes: FretboardNote[];
  isLeftHanded: boolean;
  isPercussion?: boolean;
}

/**
 * Pure React Native 12-fret sliding-window live fretboard.
 * Renders zero WebView/SVG overhead, highlights open/fretted/harmonic-bend notes,
 * and mirrors horizontally (nut on right, frets descending left) in left-handed mode.
 */
export function LiveFretboard({
  stringLabels,
  activeNotes,
  isLeftHanded,
  isPercussion = false,
}: LiveFretboardProps) {
  const { palette } = useReaderPrefs();

  const effectiveLabels =
    stringLabels.length > 0 ? stringLabels : ['E', 'B', 'G', 'D', 'A', 'E'];

  const { windowStart, frets, notesByKey, openStrings } = useMemo(() => {
    const fretted = activeNotes.filter((n) => n.fret > 0).map((n) => n.fret);
    let start = 1;
    if (fretted.length > 0) {
      const maxF = Math.max(...fretted);
      const minF = Math.min(...fretted);
      if (maxF > WINDOW_FRETS) {
        start = Math.max(1, Math.min(13, Math.min(maxF - (WINDOW_FRETS - 1), minF)));
      }
    }
    const fretNums = Array.from({ length: WINDOW_FRETS }, (_, i) => start + i);
    const byKey = new Map<string, FretboardNote>();
    const opens = new Map<number, FretboardNote>();
    for (const note of activeNotes) {
      if (note.fret === 0) {
        opens.set(note.stringIndex, note);
      } else if (note.fret >= start && note.fret < start + WINDOW_FRETS) {
        byKey.set(`${note.stringIndex}:${note.fret}`, note);
      }
    }
    return {
      windowStart: start,
      frets: fretNums,
      notesByKey: byKey,
      openStrings: opens,
    };
  }, [activeNotes]);

  if (isPercussion) {
    return (
      <View
        style={[
          styles.container,
          styles.percussionBox,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[styles.percussionText, { color: palette.textMuted }]}>
          Percussion track — fretboard inactive
        </Text>
      </View>
    );
  }

  const rowDir = isLeftHanded ? 'row-reverse' : 'row';
  const nutIsVisible = windowStart === 1;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
      testID="live-fretboard"
    >
      {windowStart > 1 ? (
        <Text style={[styles.windowLabel, { color: palette.textMuted }]}>
          Frets {windowStart}–{windowStart + WINDOW_FRETS - 1}
        </Text>
      ) : null}

      <View style={[styles.boardRow, { flexDirection: rowDir }]}>
        {/* String pitch labels + open string indicators beside the nut */}
        <View style={styles.nutColumn}>
          {effectiveLabels.map((label, sIdx) => {
            const openNote = openStrings.get(sIdx);
            const openColor =
              openNote?.kind === 'special' ? palette.accentAlt : palette.accent;
            return (
              <View key={`lbl-${sIdx}`} style={styles.nutCell}>
                <View
                  style={[
                    styles.openDot,
                    {
                      borderColor: openNote ? openColor : palette.border,
                      backgroundColor: openNote
                        ? openNote.kind === 'special'
                          ? palette.accentAltSoft
                          : palette.accentSoft
                        : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.stringLabel,
                      {
                        color: openNote ? openColor : palette.textMuted,
                        fontWeight: openNote ? '800' : '600',
                      },
                    ]}
                  >
                    {label || sIdx + 1}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Thick nut bar (or subtle shifted edge) */}
        <View
          style={[
            styles.nutBar,
            {
              width: nutIsVisible ? 4 : 1.5,
              backgroundColor: nutIsVisible ? palette.textSecondary : palette.border,
            },
          ]}
        />

        {/* 12 sliding fret columns */}
        <View style={[styles.fretsGrid, { flexDirection: rowDir }]}>
          {frets.map((fretNum) => {
            const isInlay = INLAY_FRETS.has(fretNum);
            const isDoubleInlay = fretNum === 12 || fretNum === 24;
            return (
              <View
                key={fretNum}
                style={[
                  styles.fretCol,
                  {
                    borderRightWidth: isLeftHanded ? 0 : 1,
                    borderLeftWidth: isLeftHanded ? 1 : 0,
                    borderColor: palette.border,
                  },
                ]}
              >
                {isInlay ? (
                  <View pointerEvents="none" style={styles.inlayWrap}>
                    {isDoubleInlay ? (
                      <>
                        <View style={[styles.inlayDot, { backgroundColor: palette.border }]} />
                        <View style={[styles.inlayDot, { backgroundColor: palette.border }]} />
                      </>
                    ) : (
                      <View style={[styles.inlayDot, { backgroundColor: palette.border }]} />
                    )}
                  </View>
                ) : null}

                {effectiveLabels.map((_, sIdx) => {
                  const hit = notesByKey.get(`${sIdx}:${fretNum}`);
                  const gauge = 1 + (sIdx / Math.max(1, effectiveLabels.length - 1)) * 1.4;
                  const dotColor =
                    hit?.kind === 'special' ? palette.accentAlt : palette.accent;
                  return (
                    <View key={`${sIdx}-${fretNum}`} style={styles.stringCell}>
                      <View
                        style={[
                          styles.stringLine,
                          { height: gauge, backgroundColor: palette.textMuted },
                        ]}
                      />
                      {hit ? (
                        <View
                          style={[
                            styles.noteDot,
                            { backgroundColor: dotColor },
                          ]}
                        >
                          <Text
                            style={[
                              styles.noteDotText,
                              { color: palette.onAccent },
                            ]}
                          >
                            {hit.fret}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            );
          })}
        </View>
      </View>

      {/* Fret number footer */}
      <View style={[styles.fretNumbersRow, { flexDirection: rowDir }]}>
        <View style={styles.nutColumnSpacer} />
        <View style={{ width: nutIsVisible ? 4 : 1.5 }} />
        <View style={[styles.fretsGrid, { flexDirection: rowDir }]}>
          {frets.map((fretNum) => (
            <Text
              key={`fn-${fretNum}`}
              style={[
                styles.fretNumberText,
                {
                  color: INLAY_FRETS.has(fretNum) ? palette.textSecondary : palette.textMuted,
                  fontWeight: INLAY_FRETS.has(fretNum) ? '700' : '500',
                },
              ]}
            >
              {fretNum}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 3,
  },
  percussionBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  percussionText: {
    fontSize: 11,
    fontWeight: '600',
    fontStyle: 'italic',
  },
  windowLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  boardRow: {
    alignItems: 'stretch',
    width: '100%',
  },
  nutColumn: {
    width: 24,
    justifyContent: 'space-between',
  },
  nutColumnSpacer: {
    width: 24,
  },
  nutCell: {
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openDot: {
    width: 17,
    height: 16,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stringLabel: {
    fontSize: 9,
  },
  nutBar: {
    borderRadius: 1,
  },
  fretsGrid: {
    flex: 1,
  },
  fretCol: {
    flex: 1,
    position: 'relative',
    justifyContent: 'space-between',
  },
  inlayWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  inlayDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    opacity: 0.7,
  },
  stringCell: {
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  stringLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    opacity: 0.42,
  },
  noteDot: {
    minWidth: 15,
    height: 15,
    borderRadius: 999,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  noteDotText: {
    fontSize: 8.5,
    fontWeight: '800',
  },
  fretNumbersRow: {
    alignItems: 'center',
  },
  fretNumberText: {
    flex: 1,
    fontSize: 9,
    textAlign: 'center',
  },
});
