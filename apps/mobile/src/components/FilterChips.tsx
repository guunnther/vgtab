import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { darkPalette } from '@/theme/tokens';

interface FilterChipsProps {
  items: string[];
  selected: string;
  onSelect: (item: string) => void;
  accessibilityLabel?: string;
}

export function FilterChips({
  items,
  selected,
  onSelect,
  accessibilityLabel,
}: FilterChipsProps) {
  return (
    <View style={styles.wrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        accessibilityLabel={accessibilityLabel}
      >
        {items.map((item) => {
          const active = item === selected;
          return (
            <Pressable
              key={item}
              onPress={() => onSelect(item)}
              style={({ pressed }) => [
                styles.chip,
                active && styles.chipActive,
                pressed && styles.chipPressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.label, active && styles.labelActive]}>{item}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexGrow: 0,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: darkPalette.border,
    backgroundColor: darkPalette.surface,
  },
  chipActive: {
    backgroundColor: darkPalette.accentSoft,
    borderColor: darkPalette.accent,
  },
  chipPressed: {
    opacity: 0.78,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: darkPalette.textSecondary,
  },
  labelActive: {
    color: darkPalette.accent,
  },
});
