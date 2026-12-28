import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import type { SpeedTrainerConfig } from '@/lib/playbackTypes';

interface SpeedTrainerControlsProps {
  config: SpeedTrainerConfig;
  onUpdateConfig: (patch: Partial<SpeedTrainerConfig>) => void;
  onToggleEnabled: () => void;
  completedLoops: number;
  activePct: number;
  hasLoopRange: boolean;
}

interface MiniStepperProps {
  label: string;
  valueText: string;
  onDecrement: () => void;
  onIncrement: () => void;
  canDecrement: boolean;
  canIncrement: boolean;
  accessibilityPrefix: string;
}

function MiniStepper({
  label,
  valueText,
  onDecrement,
  onIncrement,
  canDecrement,
  canIncrement,
  accessibilityPrefix,
}: MiniStepperProps) {
  const { palette } = useReaderPrefs();
  return (
    <View style={[styles.stepperWrap, { borderColor: palette.border, backgroundColor: palette.bg }]}>
      <Text style={[styles.stepperLabel, { color: palette.textMuted }]}>{label}</Text>
      <Pressable
        onPress={onDecrement}
        disabled={!canDecrement}
        hitSlop={6}
        style={[styles.stepBtn, { opacity: canDecrement ? 1 : 0.35 }]}
        accessibilityLabel={`Decrease ${accessibilityPrefix}`}
      >
        <Ionicons name="remove" size={12} color={palette.textSecondary} />
      </Pressable>
      <Text style={[styles.stepValue, { color: palette.text }]}>{valueText}</Text>
      <Pressable
        onPress={onIncrement}
        disabled={!canIncrement}
        hitSlop={6}
        style={[styles.stepBtn, { opacity: canIncrement ? 1 : 0.35 }]}
        accessibilityLabel={`Increase ${accessibilityPrefix}`}
      >
        <Ionicons name="add" size={12} color={palette.textSecondary} />
      </Pressable>
    </View>
  );
}

/**
 * Compact Speed Trainer row shared by AsciiTabReader and GuitarProViewer.
 */
export function SpeedTrainerControls({
  config,
  onUpdateConfig,
  onToggleEnabled,
  completedLoops,
  activePct,
  hasLoopRange,
}: SpeedTrainerControlsProps) {
  const { palette } = useReaderPrefs();
  const loopMod = config.loopsPerStep > 0 ? completedLoops % config.loopsPerStep : 0;
  const atTarget = activePct >= config.targetPct;

  return (
    <View style={[styles.container, { borderTopColor: palette.border }]}>
      <View style={styles.topRow}>
        <Pressable
          onPress={onToggleEnabled}
          style={[
            styles.toggleChip,
            {
              borderColor: config.enabled ? palette.accentAlt : palette.border,
              backgroundColor: config.enabled ? palette.accentAltSoft : 'transparent',
            },
          ]}
          accessibilityRole="switch"
          accessibilityState={{ checked: config.enabled }}
          accessibilityLabel="Toggle speed trainer"
          testID="speed-trainer-toggle"
        >
          <Ionicons
            name="trending-up"
            size={12}
            color={config.enabled ? palette.accentAlt : palette.textMuted}
          />
          <Text
            style={[
              styles.toggleText,
              { color: config.enabled ? palette.accentAlt : palette.textSecondary },
            ]}
          >
            Trainer {config.enabled ? 'ON' : 'OFF'}
          </Text>
        </Pressable>

        {config.enabled ? (
          hasLoopRange ? (
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: atTarget ? palette.accentAltSoft : palette.accentSoft,
                  borderColor: atTarget ? palette.accentAlt : palette.accent,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  { color: atTarget ? palette.accentAlt : palette.accent },
                ]}
              >
                {atTarget
                  ? `Target ${activePct}%`
                  : `${activePct}% • Loop ${loopMod + 1}/${config.loopsPerStep}`}
              </Text>
            </View>
          ) : (
            <Text style={[styles.hintText, { color: palette.textMuted }]}>
              Set A–B range to start
            </Text>
          )
        ) : (
          <Text style={[styles.summaryText, { color: palette.textMuted }]}>
            {config.startPct}% → {config.targetPct}%, +{config.stepPct}% / {config.loopsPerStep}x
          </Text>
        )}
      </View>

      {config.enabled ? (
        <View style={styles.stepperRow}>
          <MiniStepper
            label="Start"
            valueText={`${config.startPct}%`}
            onDecrement={() => onUpdateConfig({ startPct: Math.max(30, config.startPct - 5) })}
            onIncrement={() => onUpdateConfig({ startPct: Math.min(config.targetPct, config.startPct + 5) })}
            canDecrement={config.startPct > 30}
            canIncrement={config.startPct < config.targetPct}
            accessibilityPrefix="trainer start percent"
          />
          <MiniStepper
            label="Goal"
            valueText={`${config.targetPct}%`}
            onDecrement={() => onUpdateConfig({ targetPct: Math.max(config.startPct, config.targetPct - 5) })}
            onIncrement={() => onUpdateConfig({ targetPct: Math.min(150, config.targetPct + 5) })}
            canDecrement={config.targetPct > config.startPct}
            canIncrement={config.targetPct < 150}
            accessibilityPrefix="trainer target percent"
          />
          <MiniStepper
            label="+"
            valueText={`${config.stepPct}%`}
            onDecrement={() => onUpdateConfig({ stepPct: Math.max(1, config.stepPct - 1) })}
            onIncrement={() => onUpdateConfig({ stepPct: Math.min(25, config.stepPct + 1) })}
            canDecrement={config.stepPct > 1}
            canIncrement={config.stepPct < 25}
            accessibilityPrefix="trainer step percent"
          />
          <MiniStepper
            label="Every"
            valueText={`${config.loopsPerStep}×`}
            onDecrement={() => onUpdateConfig({ loopsPerStep: Math.max(1, config.loopsPerStep - 1) })}
            onIncrement={() => onUpdateConfig({ loopsPerStep: Math.min(8, config.loopsPerStep + 1) })}
            canDecrement={config.loopsPerStep > 1}
            canIncrement={config.loopsPerStep < 8}
            accessibilityPrefix="loops per speed step"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    paddingTop: 6,
    gap: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  toggleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  toggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  summaryText: {
    fontSize: 11,
    fontWeight: '600',
  },
  hintText: {
    fontSize: 11,
    fontWeight: '600',
    fontStyle: 'italic',
  },
  stepperRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  stepperLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  stepBtn: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    fontSize: 11,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'center',
  },
});
