import React, { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { getHeatmapLevel } from '@10k-soat/design-tokens';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from './themed-text';

export interface MobileHeatmapDay {
  date: string;
  focusedSeconds: number;
  sessionsCount: number;
}

export function ActivityHeatmap({
  days,
  weeks = 16,
  cellSize = 13,
  selectedDate,
  onSelectDate,
}: {
  days: MobileHeatmapDay[];
  weeks?: number;
  cellSize?: number;
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
}) {
  const columns = useMemo(() => {
    const map = new Map(days.map((d) => [d.date, d]));
    const today = new Date();
    const endUtc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    const endDow = endUtc.getUTCDay();
    const endOfCurrentWeek = new Date(endUtc.getTime() + (6 - endDow) * 86_400_000);
    const gridStart = new Date(endOfCurrentWeek.getTime() - (weeks * 7 - 1) * 86_400_000);

    const cols: Array<Array<MobileHeatmapDay & { isFuture: boolean }>> = [];
    for (let w = 0; w < weeks; w++) {
      const col: Array<MobileHeatmapDay & { isFuture: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(gridStart.getTime() + (w * 7 + d) * 86_400_000);
        const iso = cur.toISOString().slice(0, 10);
        const entry = map.get(iso);
        col.push({
          date: iso,
          focusedSeconds: entry?.focusedSeconds ?? 0,
          sessionsCount: entry?.sessionsCount ?? 0,
          isFuture: cur.getTime() > endUtc.getTime(),
        });
      }
      cols.push(col);
    }
    return cols;
  }, [days, weeks]);

  return (
    <View style={{ gap: spacing.sm }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {columns.map((col, wIdx) => (
            <View key={wIdx} style={{ gap: 4 }}>
              {col.map((cell) => {
                const level = cell.isFuture ? 0 : getHeatmapLevel(cell.focusedSeconds);
                const bg = cell.isFuture ? 'transparent' : colors.heatmap[level];
                const isSelected = selectedDate === cell.date;
                return (
                  <Pressable
                    key={cell.date}
                    disabled={cell.isFuture || !onSelectDate}
                    onPress={() => !cell.isFuture && onSelectDate?.(cell.date)}
                    style={{
                      width: cellSize,
                      height: cellSize,
                      borderRadius: radius.xs - 1,
                      backgroundColor: bg,
                      borderWidth: isSelected ? 1.5 : 0,
                      borderColor: colors.textPrimary,
                    }}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 4,
        }}
      >
        <ThemedText variant="micro">Less</ThemedText>
        {colors.heatmap.map((hex, idx) => (
          <View
            key={idx}
            style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: hex }}
          />
        ))}
        <ThemedText variant="micro">More</ThemedText>
      </View>
    </View>
  );
}
