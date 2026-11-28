import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { GENDER_COLORS, GENDERS } from '@/src/shared/german/gender';
import type { Gender } from '@/src/shared/german/gender';
import type { Palette } from '@/src/shared/theme/brand';
import { useTheme } from '@/src/shared/theme/useTheme';
import { Section } from '@/src/shared/ui/Section';
import type { GenderStats, Insights, ScoreBucket, TopicStats, TrendLabel } from './insightsTypes';
import { useInsights } from './useInsights';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmt(n: number | null): string {
  if (n === null) return '—';
  return `${Math.round(n)}%`;
}

function trendIcon(label: TrendLabel): { name: keyof typeof Ionicons.glyphMap; color: string } {
  switch (label) {
    case 'improving':
      return { name: 'trending-up-outline', color: GENDER_COLORS.das }; // green
    case 'declining':
      return { name: 'trending-down-outline', color: '#EF4444' };
    case 'steady':
      return { name: 'remove-outline', color: GENDER_COLORS.die }; // pink/neutral
    default:
      return { name: 'help-circle-outline', color: '#8b93a7' };
  }
}

function trendLabel(label: TrendLabel): string {
  switch (label) {
    case 'improving':
      return 'Improving';
    case 'declining':
      return 'Declining';
    case 'steady':
      return 'Steady';
    default:
      return 'Not enough data';
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

/** Thin horizontal progress bar 0–100. */
function ProgressBar({ value, color, colors }: { value: number; color: string; colors: Palette }) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <View
      style={{ height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' }}
      accessibilityLabel={`Progress: ${Math.round(pct)} percent`}
    >
      <View style={{ height: 8, borderRadius: 4, width: `${pct}%`, backgroundColor: color }} />
    </View>
  );
}

/** Sparkline built from plain RN Views — no chart libraries. */
function Sparkline({ buckets, colors }: { buckets: ScoreBucket[]; colors: Palette }) {
  if (buckets.length === 0) {
    return <Text style={{ color: colors.muted, fontSize: 13 }}>No data yet.</Text>;
  }
  const height = 48;
  const barWidth = Math.min(28, Math.floor(260 / buckets.length) - 4);

  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height }}
      accessibilityLabel="Score trend chart"
      accessibilityRole="image"
    >
      {buckets.map((b, i) => (
        <View key={i} style={{ alignItems: 'center', gap: 2 }}>
          <View
            style={{
              width: barWidth,
              height: Math.max(4, (b.averageScore / 100) * height),
              borderRadius: 3,
              backgroundColor: colors.accent,
              opacity: 0.75 + 0.25 * (i / Math.max(buckets.length - 1, 1)),
            }}
            accessibilityLabel={`${b.label}: ${Math.round(b.averageScore)}%`}
          />
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Section: Header summary
// ---------------------------------------------------------------------------

function HeaderSummary({
  insights,
  colors,
  styles,
}: {
  insights: Insights;
  colors: Palette;
  styles: ReturnType<typeof createStyles>;
}) {
  const avg = insights.scoreTrend.overallAverage;
  return (
    <View
      style={styles.summaryRow}
      accessibilityLabel={`${insights.totalPhrases} phrases analysed, ${insights.quizzesCompleted} quizzes completed, overall average ${fmt(avg)}`}
    >
      <View style={styles.summaryItem}>
        <Text style={[styles.summaryValue, { color: colors.accent }]}>{insights.totalPhrases}</Text>
        <Text style={styles.summaryLabel}>Phrases{'\n'}analysed</Text>
      </View>
      <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
      <View style={styles.summaryItem}>
        <Text style={[styles.summaryValue, { color: colors.accent }]}>{insights.quizzesCompleted}</Text>
        <Text style={styles.summaryLabel}>Quizzes{'\n'}completed</Text>
      </View>
      <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
      <View style={styles.summaryItem}>
        <Text style={[styles.summaryValue, { color: colors.accent }]}>{fmt(avg)}</Text>
        <Text style={styles.summaryLabel}>Overall{'\n'}average</Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Section: Score Trend
// ---------------------------------------------------------------------------

function ScoreTrendCard({ insights, colors }: { insights: Insights; colors: Palette }) {
  const { scoreTrend } = insights;
  const icon = trendIcon(scoreTrend.trend);
  const label = trendLabel(scoreTrend.trend);

  return (
    <Section title="Score trend" icon="analytics-outline">
      {/* Trend badge */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Ionicons name={icon.name} size={20} color={icon.color} />
        <Text
          style={{ color: icon.color, fontSize: 16, fontWeight: '700' }}
          accessibilityLabel={`Trend: ${label}`}
        >
          {label}
        </Text>
      </View>

      {/* Sparkline */}
      <Sparkline buckets={scoreTrend.buckets} colors={colors} />

      {/* Last 7 vs prev 7 */}
      <View style={{ flexDirection: 'row', gap: 16, marginTop: 14 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginBottom: 2 }}>
            LAST 7 DAYS
          </Text>
          <Text
            style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}
            accessibilityLabel={`Last 7 days average: ${fmt(scoreTrend.last7DaysAverage)}`}
          >
            {fmt(scoreTrend.last7DaysAverage)}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginBottom: 2 }}>
            PREV 7 DAYS
          </Text>
          <Text
            style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}
            accessibilityLabel={`Previous 7 days average: ${fmt(scoreTrend.prev7DaysAverage)}`}
          >
            {fmt(scoreTrend.prev7DaysAverage)}
          </Text>
        </View>
        {scoreTrend.delta !== null && (
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.muted, fontSize: 11, fontWeight: '600', marginBottom: 2 }}>
              CHANGE
            </Text>
            <Text
              style={{
                color: scoreTrend.delta >= 0 ? GENDER_COLORS.das : '#EF4444',
                fontSize: 20,
                fontWeight: '800',
              }}
              accessibilityLabel={`Change: ${scoreTrend.delta >= 0 ? '+' : ''}${Math.round(scoreTrend.delta)} percent`}
            >
              {scoreTrend.delta >= 0 ? '+' : ''}{Math.round(scoreTrend.delta)}%
            </Text>
          </View>
        )}
      </View>

      {scoreTrend.bucketMode === 'weekly' && (
        <Text style={{ color: colors.muted, fontSize: 11, marginTop: 10 }}>
          Grouped by week because your history spans more than 30 days.
        </Text>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Section: Weak Grammar Topics
// ---------------------------------------------------------------------------

function WeakGrammarCard({ insights, colors }: { insights: Insights; colors: Palette }) {
  const { rankedTopics, insufficientDataTopics } = insights.weakGrammarTopics;
  const topThree = rankedTopics.slice(0, 3);

  return (
    <Section title="Grammar weak spots" icon="school-outline" tint={GENDER_COLORS.die}>
      {topThree.length === 0 && insufficientDataTopics.length === 0 && (
        <Text style={{ color: colors.muted, fontSize: 14 }}>
          No grammar topics detected yet. Keep analysing phrases!
        </Text>
      )}

      {topThree.map((t, i) => (
        <View key={t.topic} style={{ marginBottom: i < topThree.length - 1 ? 14 : 0 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text
              style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}
              accessibilityLabel={`${t.topic}: ${fmt(t.averageScore)} average`}
            >
              {i + 1}. {t.topic}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>{fmt(t.averageScore)}</Text>
          </View>
          <ProgressBar
            value={t.averageScore ?? 0}
            color={
              (t.averageScore ?? 100) < 50
                ? '#EF4444'
                : (t.averageScore ?? 100) < 75
                  ? GENDER_COLORS.die
                  : GENDER_COLORS.das
            }
            colors={colors}
          />
          <Text style={{ color: colors.muted, fontSize: 11, marginTop: 3 }}>
            {t.scoredCount} scored phrase{t.scoredCount !== 1 ? 's' : ''}
          </Text>
        </View>
      ))}

      {insufficientDataTopics.length > 0 && (
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: topThree.length > 0 ? 12 : 0 }}>
          Need more data: {insufficientDataTopics.map((t) => t.topic).join(', ')}.
        </Text>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Section: Gender Estimate
// ---------------------------------------------------------------------------

function GenderChip({
  stats,
  isWeakest,
  colors,
}: {
  stats: GenderStats;
  isWeakest: boolean;
  colors: Palette;
}) {
  const color = GENDER_COLORS[stats.gender];
  return (
    <View
      style={{
        flex: 1,
        borderRadius: 14,
        borderWidth: isWeakest ? 2 : 1,
        borderColor: isWeakest ? color : colors.border,
        backgroundColor: isWeakest ? `${color}18` : colors.card,
        padding: 12,
        alignItems: 'center',
        gap: 4,
      }}
      accessibilityLabel={`${stats.gender}: ${fmt(stats.averageScore)} average, ${stats.scoredPhraseCount} scored phrases${isWeakest ? ', weakest gender' : ''}`}
    >
      <Text style={{ color, fontSize: 22, fontWeight: '800' }}>{stats.gender}</Text>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>
        {fmt(stats.averageScore)}
      </Text>
      <Text style={{ color: colors.muted, fontSize: 11 }}>
        {stats.scoredPhraseCount} phrase{stats.scoredPhraseCount !== 1 ? 's' : ''}
      </Text>
      {isWeakest && (
        <View
          style={{
            backgroundColor: color,
            borderRadius: 999,
            paddingVertical: 2,
            paddingHorizontal: 8,
            marginTop: 2,
          }}
        >
          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>Weakest</Text>
        </View>
      )}
    </View>
  );
}

function GenderEstimateCard({ insights, colors }: { insights: Insights; colors: Palette }) {
  const { der, die, das, weakestGender } = insights.genderEstimate;

  return (
    <Section title="Noun gender estimate" icon="male-female-outline" tint={GENDER_COLORS.der}>
      <Text style={{ color: colors.muted, fontSize: 12, marginBottom: 12, fontStyle: 'italic' }}>
        Estimated from your quiz results — not a word-by-word assessment.
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([der, die, das] as GenderStats[]).map((s) => (
          <GenderChip
            key={s.gender}
            stats={s}
            isWeakest={weakestGender === s.gender}
            colors={colors}
          />
        ))}
      </View>
      {weakestGender === null && (
        <Text style={{ color: colors.muted, fontSize: 12, marginTop: 12 }}>
          Finish at least 3 quizzes that include each gender to unlock the weakest-gender insight.
        </Text>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Main Screen
// ---------------------------------------------------------------------------

export function InsightsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { insights, isLoading, error, refresh } = useInsights();

  // ---- Empty state ----
  if (!isLoading && !error && insights.quizzesCompleted === 0 && insights.totalPhrases === 0) {
    return (
      <View style={styles.centred} accessibilityLabel="No data yet">
        <Ionicons name="bar-chart-outline" size={56} color={colors.muted} />
        <Text style={styles.emptyTitle}>Nothing here yet</Text>
        <Text style={styles.emptyBody}>
          Finish a few quizzes to see your progress here.
        </Text>
      </View>
    );
  }

  // ---- Loading state ----
  if (isLoading && insights.totalPhrases === 0) {
    return (
      <View style={styles.centred} accessibilityLabel="Loading your progress">
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.emptyBody, { marginTop: 16 }]}>Loading your progress…</Text>
      </View>
    );
  }

  // ---- Error state ----
  if (error && insights.totalPhrases === 0) {
    return (
      <View style={styles.centred} accessibilityLabel="Error loading progress">
        <Ionicons name="cloud-offline-outline" size={56} color={colors.muted} />
        <Text style={styles.emptyTitle}>Could not load data</Text>
        <Text style={styles.emptyBody}>{error}</Text>
        <Pressable
          style={[styles.retryBtn, { borderColor: colors.accent }]}
          onPress={refresh}
          accessibilityRole="button"
          accessibilityLabel="Retry loading progress"
        >
          <Text style={{ color: colors.accent, fontWeight: '700' }}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isLoading}
          onRefresh={refresh}
          tintColor={colors.accent}
          accessibilityLabel="Pull to refresh progress data"
        />
      }
    >
      <HeaderSummary insights={insights} colors={colors} styles={styles} />
      <ScoreTrendCard insights={insights} colors={colors} />
      <WeakGrammarCard insights={insights} colors={colors} />
      <GenderEstimateCard insights={insights} colors={colors} />

      {isLoading && (
        <View style={{ alignItems: 'center', paddingVertical: 12 }}>
          <ActivityIndicator size="small" color={colors.muted} />
          <Text style={{ color: colors.muted, fontSize: 12, marginTop: 4 }}>
            Loading more data…
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const createStyles = (c: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 16, gap: 16, paddingBottom: 40 },
    centred: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
    emptyTitle: { color: c.text, fontSize: 20, fontWeight: '700', textAlign: 'center' },
    emptyBody: { color: c.muted, fontSize: 15, textAlign: 'center', lineHeight: 22 },
    retryBtn: {
      marginTop: 8,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 24,
      paddingVertical: 10,
    },
    summaryRow: {
      flexDirection: 'row',
      backgroundColor: c.card,
      borderRadius: 18,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      paddingVertical: 20,
    },
    summaryItem: { flex: 1, alignItems: 'center', gap: 4 },
    summaryValue: { fontSize: 24, fontWeight: '800' },
    summaryLabel: { color: c.muted, fontSize: 11, textAlign: 'center', lineHeight: 15 },
    summaryDivider: { width: 1, marginVertical: 4 },
  });
