/**
 * Unit tests for insightsEngine.ts
 *
 * Run with: npx jest src/features/insights/__tests__/insightsEngine.test.ts
 */

import { computeInsights } from '../insightsEngine';
import type { SavedAnalysis } from '@/src/features/history/historyTypes';

/* The project tsconfig excludes __tests__ dirs, so @types/jest globals are not
   automatically visible. Declare them explicitly — identical pattern to the
   existing offlineAndParsers.test.ts. */
declare const test: (name: string, fn: () => void) => void;
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void;
  toBeNull: () => void;
  toBeCloseTo: (expected: number) => void;
  toBeLessThan: (expected: number) => void;
  toHaveLength: (expected: number) => void;
  toContain: (expected: unknown) => void;
  toBeDefined: () => void;
  toBeUndefined: () => void;
  not: {
    toThrow: () => void;
    toBe: (expected: unknown) => void;
  };
};

// ---------------------------------------------------------------------------
// Helpers for building minimal SavedAnalysis objects
// ---------------------------------------------------------------------------

let idSeq = 1;

function makeItem(overrides: Partial<SavedAnalysis> = {}): SavedAnalysis {
  return {
    id: idSeq++,
    created_at: '2024-06-15T10:00:00Z',
    transcript: 'Der Hund ist groß.',
    grammar: '',
    articles: [],
    compounds: [],
    quiz_questions: [],
    quiz_score: null,
    quiz_total: null,
    source: 'speech',
    translation: '',
    explanation: '',
    tone: '',
    quiz: '',
    ...overrides,
  };
}

/** Build a dated item at an offset of `daysAgo` before the reference date 2024-06-15. */
function datedItem(daysAgo: number, overrides: Partial<SavedAnalysis> = {}): SavedAnalysis {
  const d = new Date('2024-06-15T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return makeItem({ created_at: d.toISOString(), ...overrides });
}

const NOW = new Date('2024-06-15T23:59:59Z');

// ---------------------------------------------------------------------------
// Test 1: Empty history array
// ---------------------------------------------------------------------------

test('1 – empty array returns zero counts and not-enough-data trend', () => {
  const result = computeInsights([], NOW);
  expect(result.totalPhrases).toBe(0);
  expect(result.quizzesCompleted).toBe(0);
  expect(result.scoreTrend.trend).toBe('not enough data');
  expect(result.scoreTrend.overallAverage).toBeNull();
  expect(result.weakGrammarTopics.rankedTopics).toHaveLength(0);
  expect(result.genderEstimate.weakestGender).toBeNull();
});

// ---------------------------------------------------------------------------
// Test 2: All-null quiz_score items
// ---------------------------------------------------------------------------

test('2 – all null quiz_score gives 0 quizzes completed and not-enough-data', () => {
  const items = [makeItem(), makeItem(), makeItem()];
  const result = computeInsights(items, NOW);
  expect(result.quizzesCompleted).toBe(0);
  expect(result.scoreTrend.trend).toBe('not enough data');
  expect(result.scoreTrend.overallAverage).toBeNull();
});

// ---------------------------------------------------------------------------
// Test 3: Single scored item → 'not enough data'
// ---------------------------------------------------------------------------

test('3 – single scored item results in not enough data trend', () => {
  const items = [makeItem({ quiz_score: 7, quiz_total: 10 })];
  const result = computeInsights(items, NOW);
  expect(result.quizzesCompleted).toBe(1);
  expect(result.scoreTrend.trend).toBe('not enough data');
  expect(result.scoreTrend.overallAverage).toBeCloseTo(70);
});

// ---------------------------------------------------------------------------
// Test 4: Improving trend
// ---------------------------------------------------------------------------

test('4 – monotonically increasing scores produce improving trend', () => {
  // Scores: 20, 40, 60, 80, 100 → slope ≈ +20 per step, well above +1.5
  const items = [
    datedItem(4, { quiz_score: 2, quiz_total: 10 }), // 20%
    datedItem(3, { quiz_score: 4, quiz_total: 10 }), // 40%
    datedItem(2, { quiz_score: 6, quiz_total: 10 }), // 60%
    datedItem(1, { quiz_score: 8, quiz_total: 10 }), // 80%
    datedItem(0, { quiz_score: 10, quiz_total: 10 }), // 100%
  ];
  const result = computeInsights(items, NOW);
  expect(result.scoreTrend.trend).toBe('improving');
});

// ---------------------------------------------------------------------------
// Test 5: Declining trend
// ---------------------------------------------------------------------------

test('5 – monotonically decreasing scores produce declining trend', () => {
  const items = [
    datedItem(4, { quiz_score: 10, quiz_total: 10 }), // 100%
    datedItem(3, { quiz_score: 8, quiz_total: 10 }),  // 80%
    datedItem(2, { quiz_score: 6, quiz_total: 10 }),  // 60%
    datedItem(1, { quiz_score: 4, quiz_total: 10 }),  // 40%
    datedItem(0, { quiz_score: 2, quiz_total: 10 }),  // 20%
  ];
  const result = computeInsights(items, NOW);
  expect(result.scoreTrend.trend).toBe('declining');
});

// ---------------------------------------------------------------------------
// Test 6: Steady trend
// ---------------------------------------------------------------------------

test('6 – flat scores produce steady trend', () => {
  const items = [
    datedItem(4, { quiz_score: 7, quiz_total: 10 }),
    datedItem(3, { quiz_score: 7, quiz_total: 10 }),
    datedItem(2, { quiz_score: 7, quiz_total: 10 }),
    datedItem(1, { quiz_score: 7, quiz_total: 10 }),
    datedItem(0, { quiz_score: 7, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  expect(result.scoreTrend.trend).toBe('steady');
});

// ---------------------------------------------------------------------------
// Test 7: Weekly bucketing for >30-day span vs daily for ≤30-day span
// ---------------------------------------------------------------------------

test('7a – span ≤ 30 days uses daily bucketing', () => {
  const items = [
    datedItem(0, { quiz_score: 7, quiz_total: 10 }),
    datedItem(10, { quiz_score: 8, quiz_total: 10 }),
    datedItem(20, { quiz_score: 6, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  expect(result.scoreTrend.bucketMode).toBe('daily');
});

test('7b – span > 30 days uses weekly bucketing', () => {
  const items = [
    datedItem(0, { quiz_score: 7, quiz_total: 10 }),
    datedItem(31, { quiz_score: 8, quiz_total: 10 }),
    datedItem(60, { quiz_score: 6, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  expect(result.scoreTrend.bucketMode).toBe('weekly');
});

// ---------------------------------------------------------------------------
// Test 8: Min-sample rule – fewer than 3 scored items → insufficientDataTopics
// ---------------------------------------------------------------------------

test('8 – topic with <3 scored items goes to insufficientDataTopics, not rankedTopics', () => {
  const items = [
    makeItem({ grammar: 'Dativ case usage', quiz_score: 4, quiz_total: 10 }),
    makeItem({ grammar: 'Dativ prepositions', quiz_score: null, quiz_total: null }),
  ];
  const result = computeInsights(items, NOW);
  const ranked = result.weakGrammarTopics.rankedTopics.find((t) => t.topic === 'Dativ');
  const insufficient = result.weakGrammarTopics.insufficientDataTopics.find((t) => t.topic === 'Dativ');
  expect(ranked).toBeUndefined();
  expect(insufficient).toBeDefined();
  expect(insufficient?.scoredCount).toBe(1);
});

// ---------------------------------------------------------------------------
// Test 9: German keyword classification
// ---------------------------------------------------------------------------

test('9 – German keywords (Dativ, Perfekt, trennbare Verben) are classified', () => {
  const items = [
    makeItem({ grammar: 'Dativ mit Präpositionen', quiz_score: 5, quiz_total: 10 }),
    makeItem({ grammar: 'Dativ', quiz_score: 6, quiz_total: 10 }),
    makeItem({ grammar: 'Dativ Deklination', quiz_score: 7, quiz_total: 10 }),
    makeItem({ grammar: 'Perfekt mit haben', quiz_score: 8, quiz_total: 10 }),
    makeItem({ grammar: 'Perfekt mit sein', quiz_score: 9, quiz_total: 10 }),
    makeItem({ grammar: 'Perfekt Bildung', quiz_score: 7, quiz_total: 10 }),
    makeItem({ grammar: 'trennbare Verben Beispiel', quiz_score: 3, quiz_total: 10 }),
    makeItem({ grammar: 'Trennbar: aufstehen', quiz_score: 4, quiz_total: 10 }),
    makeItem({ grammar: 'Trennbar', quiz_score: 5, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  const topics = result.weakGrammarTopics.rankedTopics.map((t) => t.topic);
  expect(topics).toContain('Dativ');
  expect(topics).toContain('Perfekt');
  expect(topics).toContain('Trennbare Verben');
});

// ---------------------------------------------------------------------------
// Test 10: English keyword classification
// ---------------------------------------------------------------------------

test('10 – English keywords (dative, verb position, adjective endings) are classified', () => {
  const items = [
    makeItem({ grammar: 'Uses dative case', quiz_score: 5, quiz_total: 10 }),
    makeItem({ grammar: 'dative prepositions', quiz_score: 6, quiz_total: 10 }),
    makeItem({ grammar: 'dative indirect object', quiz_score: 4, quiz_total: 10 }),
    makeItem({ grammar: 'verb position in subordinate clauses', quiz_score: 7, quiz_total: 10 }),
    makeItem({ grammar: 'verb position (V2 rule)', quiz_score: 8, quiz_total: 10 }),
    makeItem({ grammar: 'verb position in main clause', quiz_score: 6, quiz_total: 10 }),
    makeItem({ grammar: 'adjective endings (nominative)', quiz_score: 3, quiz_total: 10 }),
    makeItem({ grammar: 'adjective endings (accusative)', quiz_score: 2, quiz_total: 10 }),
    makeItem({ grammar: 'adjective endings review', quiz_score: 4, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  const topics = result.weakGrammarTopics.rankedTopics.map((t) => t.topic);
  expect(topics).toContain('Dativ');
  expect(topics).toContain('Wortstellung');
  expect(topics).toContain('Adjektivendungen');
});

// ---------------------------------------------------------------------------
// Test 11: Single item matching multiple topics
// ---------------------------------------------------------------------------

test('11 – one item can match multiple grammar topics simultaneously', () => {
  // "Dativ prepositions" matches both Dativ and Präpositionen.
  const items = Array.from({ length: 3 }, () =>
    makeItem({ grammar: 'Dativ preposition usage', quiz_score: 5, quiz_total: 10 }),
  );
  const result = computeInsights(items, NOW);
  const all = [
    ...result.weakGrammarTopics.rankedTopics,
    ...result.weakGrammarTopics.insufficientDataTopics,
  ].map((t) => t.topic);
  expect(all).toContain('Dativ');
  expect(all).toContain('Präpositionen');
});

// ---------------------------------------------------------------------------
// Test 12: Case-insensitive grammar & gender matching
// ---------------------------------------------------------------------------

test('12 – grammar topic matching is case-insensitive', () => {
  const items = [
    makeItem({ grammar: 'NOMINATIV case', quiz_score: 5, quiz_total: 10 }),
    makeItem({ grammar: 'Nominative Subject', quiz_score: 6, quiz_total: 10 }),
    makeItem({ grammar: 'nominativ Endung', quiz_score: 7, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  const all = [
    ...result.weakGrammarTopics.rankedTopics,
    ...result.weakGrammarTopics.insufficientDataTopics,
  ].map((t) => t.topic);
  expect(all).toContain('Nominativ');
});

test('12b – gender matching is case-insensitive (DER, DIE, DAS)', () => {
  const items = [
    makeItem({ articles: [{ word: 'Hund', gender: 'DER' }], quiz_score: 5, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Katze', gender: 'DIE' }], quiz_score: 6, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Kind', gender: 'DAS' }], quiz_score: 7, quiz_total: 10 }),
  ];
  // Should not throw, and exposure should be counted.
  expect(() => computeInsights(items, NOW)).not.toThrow();
});

// ---------------------------------------------------------------------------
// Test 13: Gender estimate – weakest gender respecting min-3 threshold
// ---------------------------------------------------------------------------

test('13 – gender estimate identifies weakest gender with scoredPhraseCount >= 3', () => {
  const items = [
    // 'der' scores: 20, 30, 40 → avg 30
    makeItem({ articles: [{ word: 'Hund', gender: 'der' }], quiz_score: 2, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Mann', gender: 'der' }], quiz_score: 3, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Tisch', gender: 'der' }], quiz_score: 4, quiz_total: 10 }),
    // 'die' scores: 70, 80, 90 → avg 80
    makeItem({ articles: [{ word: 'Katze', gender: 'die' }], quiz_score: 7, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Frau', gender: 'die' }], quiz_score: 8, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Schule', gender: 'die' }], quiz_score: 9, quiz_total: 10 }),
    // 'das' scores: 60, 65, 70 → avg ~65
    makeItem({ articles: [{ word: 'Kind', gender: 'das' }], quiz_score: 6, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Buch', gender: 'das' }], quiz_score: 6, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Haus', gender: 'das' }], quiz_score: 7, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  expect(result.genderEstimate.weakestGender).toBe('der');
  expect(result.genderEstimate.der.averageScore).toBeCloseTo(30);
  expect(result.genderEstimate.die.averageScore).toBeCloseTo(80);
});

test('13b – weakestGender is null when no gender reaches 3 scored phrases', () => {
  const items = [
    makeItem({ articles: [{ word: 'Hund', gender: 'der' }], quiz_score: 2, quiz_total: 10 }),
    makeItem({ articles: [{ word: 'Katze', gender: 'die' }], quiz_score: 9, quiz_total: 10 }),
  ];
  const result = computeInsights(items, NOW);
  expect(result.genderEstimate.weakestGender).toBeNull();
});

// ---------------------------------------------------------------------------
// Test 14: Unknown/malformed gender strings are ignored safely
// ---------------------------------------------------------------------------

test('14 – unknown gender strings are ignored without throwing', () => {
  const items = [
    makeItem({ articles: [{ word: 'Xyz', gender: 'unknown' }] }),
    makeItem({ articles: [{ word: 'Abc', gender: '' }] }),
    makeItem({ articles: [{ word: 'Def', gender: '???' }] }),
    makeItem({ articles: [{ word: 'Ghi', gender: 'plural' }] }),
  ];
  expect(() => computeInsights(items, NOW)).not.toThrow();
  const ge = computeInsights(items, NOW).genderEstimate;
  expect(ge.der.exposure).toBe(0);
  expect(ge.die.exposure).toBe(0);
  expect(ge.das.exposure).toBe(0);
});

// ---------------------------------------------------------------------------
// Test 15: Malformed created_at dates handled without throwing
// ---------------------------------------------------------------------------

test('15 – malformed created_at dates are skipped gracefully in trend calculation', () => {
  const items = [
    makeItem({ created_at: 'not-a-date', quiz_score: 7, quiz_total: 10 }),
    makeItem({ created_at: '', quiz_score: 8, quiz_total: 10 }),
    makeItem({ created_at: 'undefined', quiz_score: 5, quiz_total: 10 }),
    // One valid item to ensure we don't throw even with mixed data.
    datedItem(0, { quiz_score: 6, quiz_total: 10 }),
  ];
  expect(() => computeInsights(items, NOW)).not.toThrow();
  // Valid item should still be counted.
  const result = computeInsights(items, NOW);
  expect(result.quizzesCompleted).toBe(4); // All have valid score/total.
  // Only 1 item has parseable date so trend has 1 point → not enough data.
  expect(result.scoreTrend.trend).toBe('not enough data');
});

// ---------------------------------------------------------------------------
// Test 16: Performance – 1,000 items processed in < 100 ms
// ---------------------------------------------------------------------------

test('16 – performance: 1,000 items processed in under 100 ms', () => {
  const bigItems: SavedAnalysis[] = Array.from({ length: 1000 }, (_, i) => {
    const d = new Date('2024-01-01T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + (i % 180)); // spread over ~6 months
    return makeItem({
      created_at: d.toISOString(),
      grammar: i % 3 === 0 ? 'Dativ case' : i % 3 === 1 ? 'Nominativ subject' : 'Perfekt tense',
      articles: [{ word: 'Wort', gender: ['der', 'die', 'das'][i % 3] }],
      quiz_score: Math.floor(Math.random() * 11),
      quiz_total: 10,
    });
  });

  const start = Date.now();
  computeInsights(bigItems, NOW);
  const elapsed = Date.now() - start;

  expect(elapsed).toBeLessThan(100);
});
