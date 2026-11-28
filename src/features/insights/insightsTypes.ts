import type { Gender } from '@/src/shared/german/gender';

// ---------------------------------------------------------------------------
// Score Trend
// ---------------------------------------------------------------------------

/** How scores are grouped for the sparkline chart. */
export type BucketMode = 'daily' | 'weekly';

/** A single data-point on the trend chart. */
export type ScoreBucket = {
  /** Label shown on the axis (YYYY-MM-DD for daily, YYYY-Www for weekly). */
  label: string;
  /** Average score percentage (0–100) for items in this bucket. */
  averageScore: number;
  /** Number of scored items in this bucket. */
  count: number;
};

/** Trend direction derived from linear regression slope over chronological scored points.
 *
 * Thresholds:
 *   slope >  +1.5 percentage points per step → 'improving'
 *   slope <  −1.5 percentage points per step → 'declining'
 *   otherwise                                 → 'steady'
 *   fewer than 3 scored items                 → 'not enough data'
 */
export type TrendLabel = 'improving' | 'steady' | 'declining' | 'not enough data';

export type ScoreTrend = {
  bucketMode: BucketMode;
  buckets: ScoreBucket[];
  /** Overall average across all scored items (0–100), or null if none. */
  overallAverage: number | null;
  /** Average for the last 7 calendar days, or null if no scored items in window. */
  last7DaysAverage: number | null;
  /** Average for days 8–14 prior, or null if no scored items in that window. */
  prev7DaysAverage: number | null;
  /** Difference: last7DaysAverage − prev7DaysAverage, or null if either window is empty. */
  delta: number | null;
  trend: TrendLabel;
};

// ---------------------------------------------------------------------------
// Grammar Topics
// ---------------------------------------------------------------------------

export type GrammarTopic =
  | 'Nominativ'
  | 'Akkusativ'
  | 'Dativ'
  | 'Genitiv'
  | 'Perfekt'
  | 'Präteritum'
  | 'Futur'
  | 'Modalverben'
  | 'Wortstellung'
  | 'Präpositionen'
  | 'Negation'
  | 'Konjunktiv'
  | 'Trennbare Verben'
  | 'Relativsätze'
  | 'Adjektivendungen'
  | 'Artikel';

export type TopicStats = {
  topic: GrammarTopic;
  /** Total items whose grammar field matched this topic (scored + unscored). */
  phraseCount: number;
  /** Items that also had a valid quiz_score. */
  scoredCount: number;
  /** Average quiz percentage across scored items (0–100), or null if scoredCount === 0. */
  averageScore: number | null;
};

export type WeakGrammarTopics = {
  /**
   * Topics with scoredCount >= 3, sorted by averageScore ascending (weakest first).
   */
  rankedTopics: TopicStats[];
  /**
   * Topics that matched at least one item but have fewer than 3 scored items.
   * These cannot be reliably ranked yet.
   */
  insufficientDataTopics: TopicStats[];
};

// ---------------------------------------------------------------------------
// Gender Estimate
// ---------------------------------------------------------------------------

export type GenderStats = {
  gender: Gender;
  /** Total items that contained at least one article of this gender. */
  exposure: number;
  /**
   * Count of distinct phrases (by item id) containing this gender that were scored.
   * We count per-item rather than per-article to avoid a single item with two
   * masculine nouns inflating the sample size.
   */
  scoredPhraseCount: number;
  /** Average quiz percentage across scored phrases, or null if scoredPhraseCount === 0. */
  averageScore: number | null;
};

export type GenderEstimate = {
  der: GenderStats;
  die: GenderStats;
  das: GenderStats;
  /**
   * Gender with the lowest averageScore among those reaching scoredPhraseCount >= 3,
   * or null if no gender reaches the minimum sample.
   */
  weakestGender: Gender | null;
};

// ---------------------------------------------------------------------------
// Top-level result
// ---------------------------------------------------------------------------

export type Insights = {
  /** Total number of items in history (scored + unscored). */
  totalPhrases: number;
  /** Items with a valid quiz_score and quiz_total > 0. */
  quizzesCompleted: number;
  scoreTrend: ScoreTrend;
  weakGrammarTopics: WeakGrammarTopics;
  genderEstimate: GenderEstimate;
};
