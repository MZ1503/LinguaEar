/**
 * insightsEngine.ts — Pure analytics functions; no React, no Redux, no network.
 *
 * Key thresholds (documented here and in docs/insights-design.md):
 *   - Trend slope threshold:  > +1.5 pp/step → 'improving'; < −1.5 pp/step → 'declining'
 *   - Minimum scored items for trend:  3
 *   - Daily vs weekly bucketing cutoff:  > 30 calendar days between first and last scored item
 *   - Minimum scored items per grammar topic to rank:  3
 *   - Minimum scored phrases per gender to identify weakest:  3
 */

import { parseGender, GENDERS } from '@/src/shared/german/gender';
import type { Gender } from '@/src/shared/german/gender';
import type { SavedAnalysis } from '@/src/features/history/historyTypes';
import type {
  BucketMode,
  GenderEstimate,
  GenderStats,
  GrammarTopic,
  Insights,
  ScoreBucket,
  ScoreTrend,
  TopicStats,
  TrendLabel,
  WeakGrammarTopics,
} from './insightsTypes';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Clamp a number to [0, 100]. */
function clamp100(v: number): number {
  return Math.min(100, Math.max(0, v));
}

/** Parse a date string safely; returns null for invalid/missing values. */
function safeDate(value: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

/** Format a Date as YYYY-MM-DD. */
function toYMD(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Format a Date as ISO week label: YYYY-Www. */
function toISOWeek(d: Date): string {
  // Clone to avoid mutation.
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  // ISO 8601: week 1 is the week containing the first Thursday.
  tmp.setUTCDate(tmp.getUTCDate() + 4 - (tmp.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Ordinary least-squares linear regression slope.
 * Returns the slope of y = a + b*x where x is the 0-based index.
 * Returns 0 when there are fewer than 2 points.
 */
function olsSlope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

/** Average of an array; returns null for empty array. */
function avg(arr: number[]): number | null {
  if (arr.length === 0) return null;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

// ---------------------------------------------------------------------------
// Grammar keyword taxonomy
// (case-insensitive; each item can match multiple topics)
// ---------------------------------------------------------------------------

type KeywordEntry = { topic: GrammarTopic; patterns: RegExp[] };

const GRAMMAR_KEYWORDS: KeywordEntry[] = [
  {
    topic: 'Nominativ',
    patterns: [/nominativ/i, /nominative/i],
  },
  {
    topic: 'Akkusativ',
    patterns: [/akkusativ/i, /accusative/i],
  },
  {
    topic: 'Dativ',
    patterns: [/dativ/i, /\bdative\b/i],
  },
  {
    topic: 'Genitiv',
    patterns: [/genitiv/i, /genitive/i],
  },
  {
    topic: 'Perfekt',
    patterns: [/perfekt/i, /present perfect/i],
  },
  {
    topic: 'Präteritum',
    patterns: [/präteritum/i, /prateritum/i, /\bpreterite\b/i, /simple past/i, /imperfekt/i],
  },
  {
    topic: 'Futur',
    patterns: [/\bfutur\b/i, /future tense/i],
  },
  {
    topic: 'Modalverben',
    patterns: [
      /modalverb/i,
      /modal verb/i,
      /\bkönnen\b/i,
      /\bkonnen\b/i,
      /\bmüssen\b/i,
      /\bmussen\b/i,
      /\bdürfen\b/i,
      /\bdurfen\b/i,
      /\bsollen\b/i,
      /\bwollen\b/i,
      /\bmögen\b/i,
      /\bmogen\b/i,
    ],
  },
  {
    topic: 'Wortstellung',
    patterns: [/wortstellung/i, /verb position/i, /word order/i, /verb-second/i, /\bv2\b/i, /nebensatz/i],
  },
  {
    topic: 'Präpositionen',
    patterns: [/präposition/i, /praposition/i, /\bpreposition/i, /wechselpräposition/i, /wechselpraposition/i],
  },
  {
    topic: 'Negation',
    patterns: [/\bnegation\b/i, /\bnicht\b/i, /\bkein\b/i],
  },
  {
    topic: 'Konjunktiv',
    patterns: [/konjunktiv/i, /subjunctive/i],
  },
  {
    topic: 'Trennbare Verben',
    patterns: [/trennbar/i, /separable verb/i],
  },
  {
    topic: 'Relativsätze',
    patterns: [/relativsatz/i, /relativsätze/i, /relativsatze/i, /relative clause/i],
  },
  {
    topic: 'Adjektivendungen',
    patterns: [/adjektivendung/i, /adjektivdeklination/i, /adjective ending/i],
  },
  {
    topic: 'Artikel',
    patterns: [/\bartikel\b/i, /\barticle\b/i, /bestimmter artikel/i, /unbestimmter artikel/i],
  },
];

/** Returns the set of topics whose patterns match the given grammar text. */
function matchTopics(grammar: string): GrammarTopic[] {
  if (!grammar || typeof grammar !== 'string') return [];
  return GRAMMAR_KEYWORDS.filter((e) => e.patterns.some((rx) => rx.test(grammar))).map((e) => e.topic);
}

// ---------------------------------------------------------------------------
// Gender normalization with safe fallback beyond parseGender
// ---------------------------------------------------------------------------

function normalizeGender(value: string): Gender | null {
  // Try the shared helper first (expects 'der'|'die'|'das').
  const direct = parseGender(value);
  if (direct) return direct;
  // Accept English synonyms as a defensive fallback.
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (v === 'masculine' || v === 'm') return 'der';
  if (v === 'feminine' || v === 'f') return 'die';
  if (v === 'neuter' || v === 'n') return 'das';
  return null;
}

// ---------------------------------------------------------------------------
// Score Trend computation
// ---------------------------------------------------------------------------

function computeScoreTrend(
  items: SavedAnalysis[],
  now: Date,
): ScoreTrend {
  // Filter to items with a valid score.
  const scored = items.filter(
    (it) =>
      it.quiz_score !== null &&
      it.quiz_total !== null &&
      typeof it.quiz_score === 'number' &&
      typeof it.quiz_total === 'number' &&
      it.quiz_total > 0,
  );

  if (scored.length === 0) {
    return {
      bucketMode: 'daily',
      buckets: [],
      overallAverage: null,
      last7DaysAverage: null,
      prev7DaysAverage: null,
      delta: null,
      trend: 'not enough data',
    };
  }

  // Compute percentage per item (clamped 0–100).
  type ScoredItem = { pct: number; date: Date; dateStr: string };
  const withPct: ScoredItem[] = [];
  for (const it of scored) {
    const d = safeDate(it.created_at);
    if (!d) continue; // skip malformed dates
    const pct = clamp100((it.quiz_score! / it.quiz_total!) * 100);
    withPct.push({ pct, date: d, dateStr: toYMD(d) });
  }

  if (withPct.length === 0) {
    return {
      bucketMode: 'daily',
      buckets: [],
      overallAverage: null,
      last7DaysAverage: null,
      prev7DaysAverage: null,
      delta: null,
      trend: 'not enough data',
    };
  }

  // Sort chronologically.
  withPct.sort((a, b) => a.date.getTime() - b.date.getTime());

  // Overall average.
  const overallAverage = avg(withPct.map((x) => x.pct))!;

  // Determine bucketing mode: use weekly if span > 30 days.
  const spanMs = withPct[withPct.length - 1].date.getTime() - withPct[0].date.getTime();
  const spanDays = spanMs / 86400000;
  const bucketMode: BucketMode = spanDays > 30 ? 'weekly' : 'daily';

  // Group into buckets.
  const bucketMap = new Map<string, number[]>();
  for (const item of withPct) {
    const key = bucketMode === 'daily' ? item.dateStr : toISOWeek(item.date);
    const existing = bucketMap.get(key) ?? [];
    existing.push(item.pct);
    bucketMap.set(key, existing);
  }

  // Sort bucket keys and build ScoreBucket array.
  const buckets: ScoreBucket[] = Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, scores]) => ({
      label,
      averageScore: avg(scores)!,
      count: scores.length,
    }));

  // Last-7 and prev-7 day windows (always calendar-day based, not bucket-based).
  const nowMs = now.getTime();
  const last7Start = nowMs - 7 * 86400000;
  const prev7Start = nowMs - 14 * 86400000;

  const last7Scores = withPct.filter((x) => x.date.getTime() >= last7Start).map((x) => x.pct);
  const prev7Scores = withPct
    .filter((x) => x.date.getTime() >= prev7Start && x.date.getTime() < last7Start)
    .map((x) => x.pct);

  const last7DaysAverage = avg(last7Scores);
  const prev7DaysAverage = avg(prev7Scores);
  const delta =
    last7DaysAverage !== null && prev7DaysAverage !== null
      ? last7DaysAverage - prev7DaysAverage
      : null;

  // Trend: OLS linear regression slope over chronological percentage points.
  // Threshold: slope > +1.5 → 'improving'; < −1.5 → 'declining'; else 'steady'.
  // Requires ≥ 3 scored points.
  let trend: TrendLabel;
  if (withPct.length < 3) {
    trend = 'not enough data';
  } else {
    const slope = olsSlope(withPct.map((x) => x.pct));
    if (slope > 1.5) trend = 'improving';
    else if (slope < -1.5) trend = 'declining';
    else trend = 'steady';
  }

  return { bucketMode, buckets, overallAverage, last7DaysAverage, prev7DaysAverage, delta, trend };
}

// ---------------------------------------------------------------------------
// Weak Grammar Topics computation
// ---------------------------------------------------------------------------

function computeWeakGrammarTopics(items: SavedAnalysis[]): WeakGrammarTopics {
  // Accumulate stats per topic.
  const statsMap = new Map<
    GrammarTopic,
    { phraseCount: number; scoredScores: number[] }
  >();

  for (const item of items) {
    const matched = matchTopics(item.grammar ?? '');
    if (matched.length === 0) continue;

    const isScored =
      item.quiz_score !== null &&
      item.quiz_total !== null &&
      typeof item.quiz_score === 'number' &&
      typeof item.quiz_total === 'number' &&
      item.quiz_total > 0;
    const pct = isScored ? clamp100((item.quiz_score! / item.quiz_total!) * 100) : null;

    for (const topic of matched) {
      const existing = statsMap.get(topic) ?? { phraseCount: 0, scoredScores: [] };
      existing.phraseCount += 1;
      if (pct !== null) existing.scoredScores.push(pct);
      statsMap.set(topic, existing);
    }
  }

  const rankedTopics: TopicStats[] = [];
  const insufficientDataTopics: TopicStats[] = [];

  for (const [topic, { phraseCount, scoredScores }] of statsMap) {
    const stat: TopicStats = {
      topic,
      phraseCount,
      scoredCount: scoredScores.length,
      averageScore: avg(scoredScores),
    };
    if (scoredScores.length >= 3) {
      rankedTopics.push(stat);
    } else {
      insufficientDataTopics.push(stat);
    }
  }

  // Sort ranked topics weakest first (ascending averageScore); null sorts last.
  rankedTopics.sort((a, b) => {
    if (a.averageScore === null && b.averageScore === null) return 0;
    if (a.averageScore === null) return 1;
    if (b.averageScore === null) return -1;
    return a.averageScore - b.averageScore;
  });

  return { rankedTopics, insufficientDataTopics };
}

// ---------------------------------------------------------------------------
// Gender Estimate computation
// ---------------------------------------------------------------------------

function computeGenderEstimate(items: SavedAnalysis[]): GenderEstimate {
  // Per-gender accumulator: exposure count + per-item scored percentages.
  type GenderAcc = { exposure: number; scoredScores: number[] };
  const acc: Record<Gender, GenderAcc> = {
    der: { exposure: 0, scoredScores: [] },
    die: { exposure: 0, scoredScores: [] },
    das: { exposure: 0, scoredScores: [] },
  };

  for (const item of items) {
    if (!Array.isArray(item.articles)) continue;

    // Determine unique genders in this item (so one item with two masculine
    // nouns counts as one scored phrase for 'der', not two).
    const gendersInItem = new Set<Gender>();
    for (const article of item.articles) {
      const g = normalizeGender(article?.gender ?? '');
      if (g) gendersInItem.add(g);
    }

    if (gendersInItem.size === 0) continue;

    const isScored =
      item.quiz_score !== null &&
      item.quiz_total !== null &&
      typeof item.quiz_score === 'number' &&
      typeof item.quiz_total === 'number' &&
      item.quiz_total > 0;
    const pct = isScored ? clamp100((item.quiz_score! / item.quiz_total!) * 100) : null;

    for (const g of gendersInItem) {
      acc[g].exposure += 1;
      if (pct !== null) acc[g].scoredScores.push(pct);
    }
  }

  const toStats = (gender: Gender): GenderStats => ({
    gender,
    exposure: acc[gender].exposure,
    scoredPhraseCount: acc[gender].scoredScores.length,
    averageScore: avg(acc[gender].scoredScores),
  });

  const der = toStats('der');
  const die = toStats('die');
  const das = toStats('das');

  // Weakest gender: lowest averageScore among those with scoredPhraseCount >= 3.
  const eligible = ([der, die, das] as GenderStats[]).filter(
    (s) => s.scoredPhraseCount >= 3 && s.averageScore !== null,
  );
  let weakestGender: Gender | null = null;
  if (eligible.length > 0) {
    eligible.sort((a, b) => a.averageScore! - b.averageScore!);
    weakestGender = eligible[0].gender;
  }

  return { der, die, das, weakestGender };
}

// ---------------------------------------------------------------------------
// Main exported function
// ---------------------------------------------------------------------------

/**
 * Compute all learning insights from the user's saved history.
 *
 * @param items  The full history array from the Redux store.
 * @param now    Optional reference date for time-window calculations (defaults to new Date()).
 *               Passing a fixed date makes unit tests deterministic.
 */
export function computeInsights(items: SavedAnalysis[], now: Date = new Date()): Insights {
  // Defensive: treat non-array input as empty.
  const safeItems = Array.isArray(items) ? items : [];

  const scoredCount = safeItems.filter(
    (it) =>
      it.quiz_score !== null &&
      it.quiz_total !== null &&
      typeof it.quiz_score === 'number' &&
      typeof it.quiz_total === 'number' &&
      it.quiz_total > 0,
  ).length;

  return {
    totalPhrases: safeItems.length,
    quizzesCompleted: scoredCount,
    scoreTrend: computeScoreTrend(safeItems, now),
    weakGrammarTopics: computeWeakGrammarTopics(safeItems),
    genderEstimate: computeGenderEstimate(safeItems),
  };
}
