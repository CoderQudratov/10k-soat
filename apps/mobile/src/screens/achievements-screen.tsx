import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { computeValorRank, getAchievementCrest } from '@10k-soat/domain';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { ProgressBar } from '@/components/progress-bar';
import { ValorCrest } from '@/components/valor-crest';

const CATEGORIES = ['ALL', 'HOURS', 'STREAK', 'SESSIONS', 'SKILLS', 'JOURNAL'] as const;

export function AchievementsScreen() {
  const { hasToken } = useMobileAuth();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('ALL');

  const query = useQuery({
    queryKey: ['achievements'],
    queryFn: () => mobileApiClient.listAchievements(),
    enabled: hasToken,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => mobileApiClient.getAnalyticsOverview(),
    enabled: hasToken,
  });

  const all = query.data?.data ?? [];
  const unlockedCount = all.filter((a) => a.unlocked).length;
  const overview = overviewQuery.data?.data;

  const rank = useMemo(
    () =>
      computeValorRank({
        totalFocusedHours: overview?.totalFocusedHours ?? 0,
        currentStreak: overview?.streak.currentStreak ?? 0,
        unlockedAchievements: unlockedCount,
      }),
    [overview, unlockedCount],
  );

  const filtered = useMemo(
    () => all.filter((a) => category === 'ALL' || a.category === category),
    [all, category],
  );

  return (
    <FlatList
      data={filtered}
      keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.sm, paddingBottom: spacing.xxl }}
      ListHeaderComponent={
        <View style={{ gap: spacing.md, marginBottom: spacing.xs }}>
          {/* Mastery Hall of Valor Hero Card */}
          <Card
            style={{
              backgroundColor: '#0F172A',
              borderColor: '#1E293B',
              gap: spacing.md,
              padding: spacing.lg,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <ValorCrest crest={rank.crest} size={68} unlocked />
              <View style={{ flex: 1, gap: 4 }}>
                <ThemedText variant="micro" style={{ color: '#7BC38F', fontWeight: '700', letterSpacing: 1 }}>
                  TIER {rank.tier} · {unlockedCount}/{all.length || 15} CRESTS
                </ThemedText>
                <ThemedText variant="title" style={{ color: '#FFFFFF' }}>
                  {rank.title}
                </ThemedText>
                <ThemedText variant="caption" style={{ color: '#CBD5E1' }}>
                  {rank.motto}
                </ThemedText>
              </View>
            </View>
            {rank.nextTierTitle ? (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <ThemedText variant="micro" style={{ color: '#94A3B8' }}>
                    Next: {rank.nextTierTitle} ({rank.nextTierHours}h)
                  </ThemedText>
                  <ThemedText variant="micro" style={[{ color: '#7BC38F', fontWeight: '700' }, tabularNums]}>
                    {rank.hoursRemaining}h to go
                  </ThemedText>
                </View>
                <ProgressBar percent={rank.progressPercent} color="#4F9A66" height={7} />
              </View>
            ) : null}
          </Card>

          {/* Filter Pills */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {CATEGORIES.map((c) => {
              const active = category === c;
              return (
                <Pressable
                  key={c}
                  onPress={() => setCategory(c)}
                  style={{
                    minHeight: 34,
                    paddingHorizontal: spacing.md,
                    borderRadius: radius.full,
                    borderWidth: 1,
                    borderColor: active ? colors.green500 : colors.borderDefault,
                    backgroundColor: active ? colors.green50 : colors.bgSurface,
                    justifyContent: 'center',
                  }}
                >
                  <ThemedText
                    variant="micro"
                    style={{
                      fontWeight: '600',
                      color: active ? colors.green700 : colors.textSecondary,
                    }}
                  >
                    {c === 'ALL' ? 'All' : c.charAt(0) + c.slice(1).toLowerCase()}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </View>
      }
      renderItem={({ item }) => (
        <Card
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            borderColor: item.unlocked ? colors.green100 : colors.borderDefault,
            backgroundColor: item.unlocked ? colors.bgSurface : colors.bgCanvas,
          }}
        >
          <ValorCrest
            crest={getAchievementCrest(item.category, item.thresholdValue)}
            size={48}
            unlocked={item.unlocked}
          />
          <View style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <ThemedText
                variant="bodyMedium"
                style={{
                  fontWeight: '700',
                  color: item.unlocked ? colors.textPrimary : colors.textSecondary,
                  flexShrink: 1,
                }}
              >
                {item.name}
              </ThemedText>
              {item.unlocked ? <Badge label="Unlocked" tone="green" /> : null}
            </View>
            <ThemedText variant="caption" style={{ color: colors.textSecondary }}>
              {item.description}
            </ThemedText>
            <ThemedText variant="micro" style={{ color: colors.textMuted }}>
              {item.unlocked && item.unlockedAt
                ? `Forged ${new Date(item.unlockedAt).toLocaleDateString()}`
                : item.category}
            </ThemedText>
          </View>
        </Card>
      )}
    />
  );
}
