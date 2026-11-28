# Insights Feature — Architecture & Design Document

> **LinguaEar · University Group Project**
> Module: `src/features/insights/`
> Branch: `feature/learning-insights`
> Author: Mariyam Zaidi
> Date: 2026-11-28

---

## 1. Overview

The **My Progress** (Insights) screen gives LinguaEar learners a data-driven view of their own quiz performance, surfacing:

1. **Score trends** over time
2. **Weak grammar topics** ranked weakest-first
3. **Estimated noun gender performance** (`der` / `die` / `das`)

All analytics are computed entirely on-device from the user's existing saved quiz history. No new backend endpoints, no new dependencies, and no changes to existing Redux slices are required.

---

## 2. Functional Requirements

| ID | Requirement |
|----|-------------|
| FR-1 | Display overall average score, total phrases analysed, and quizzes completed. |
| FR-2 | Show a score trend sparkline grouped by calendar day (≤ 30-day span) or ISO week (> 30-day span). |
| FR-3 | Classify the trend as *Improving*, *Steady*, *Declining*, or *Not enough data* using OLS linear regression. |
| FR-4 | Show last-7-days vs. previous-7-days average with a delta indicator. |
| FR-5 | Rank grammar topics weakest-first; topics with fewer than 3 scored items are shown as "need more data". |
| FR-6 | Show estimated noun gender performance as three chips (`der`, `die`, `das`) highlighting the weakest gender. |
| FR-7 | Display a loading state, an error/retry state, and a friendly empty state. |
| FR-8 | Support pull-to-refresh and auto-load up to 200 history items. |

---

## 3. Non-Functional Requirements

| ID | Requirement |
|----|-------------|
| NFR-1 | `computeInsights` must process 1,000 items in < 100 ms (see test #16). |
| NFR-2 | The engine must never throw on malformed or missing data. |
| NFR-3 | Zero hard-coded hex colours — all colours from `Palette` tokens or `GENDER_COLORS`. |
| NFR-4 | Zero new npm dependencies. |
| NFR-5 | The engine is a pure TypeScript module (no React, no Redux, no network calls). |
| NFR-6 | All interactive and summary elements carry `accessibilityLabel` props. |

---

## 4. Architecture & Data Flow

```
Redux Store (historySlice)
        │
        ▼
  useHistory()           ← src/features/history/index.ts
  (items, status, hasMore, clearFilter, loadMore, refresh)
        │
        ▼
  useInsights()          ← src/features/insights/useInsights.ts
  • clears filter on mount
  • auto-pages while hasMore && items.length < 200
  • memoises computeInsights(items)
        │
        ├─── computeInsights()  ← src/features/insights/insightsEngine.ts
        │      (pure function; deterministic when given a fixed `now` date)
        │      ├── computeScoreTrend()
        │      ├── computeWeakGrammarTopics()
        │      └── computeGenderEstimate()
        │
        ▼
  InsightsScreen         ← src/features/insights/InsightsScreen.tsx
  (renders Insights object; no analytics logic here)
        │
        ▼
  app/insights.tsx       ← Expo Router entry-point (re-exports InsightsScreen)
```

**Navigation entry points (pending approval):**

- `app/_layout.tsx` — registers the `insights` route in the authenticated `Stack.Protected` group.
- `src/features/profile/ProfileScreen.tsx` — adds a *My progress* navigation row identical in style to the existing *Settings* row.

---

## 5. Algorithms & Thresholds

### 5.1 Score Trend (OLS Linear Regression)

Each scored item's quiz percentage is computed as:

```
pct = clamp(quiz_score / quiz_total × 100, 0, 100)
```

The items are sorted chronologically and the OLS slope is computed over the sequence of `pct` values (x = 0-based index, y = pct).

**Thresholds** (documented in `insightsEngine.ts` and enforced in test #4–#6):

| Slope | Label |
|-------|-------|
| < 3 scored points | `'not enough data'` |
| > **+1.5** pp/step | `'improving'` |
| < **−1.5** pp/step | `'declining'` |
| otherwise | `'steady'` |

The ±1.5 threshold was chosen to tolerate natural score variation (a user who consistently scores ~70% will produce a slope near 0) while clearly catching directional learning trends.

### 5.2 Bucketing Cutoff (30 days)

If the calendar-day span between the earliest and latest **valid** (parseable date, scored) item exceeds **30 days**, items are grouped by **ISO week** (`YYYY-Www`) instead of by calendar day (`YYYY-MM-DD`). This prevents the sparkline from becoming unreadably wide for users with long histories.

### 5.3 Minimum-Sample Rule (≥ 3 scored items)

Both grammar topics and noun genders require **at least 3 scored items** before they can be meaningfully ranked or identified as the weakest:

- Grammar topics with `scoredCount < 3` appear in `insufficientDataTopics` (shown with a "need more data" note).
- Noun genders with `scoredPhraseCount < 3` are excluded from the `weakestGender` selection (which becomes `null`).

This prevents one unlucky quiz result from unfairly labelling a topic or gender as weak.

### 5.4 Grammar Keyword Taxonomy

Topics are matched by case-insensitive regex against the `grammar` text field. A single item can match **multiple** topics (e.g., *"Dativ prepositions"* matches both `Dativ` and `Präpositionen`).

Supported topics and representative patterns:

| Topic | Sample patterns |
|-------|----------------|
| Nominativ | `nominativ`, `nominative` |
| Akkusativ | `akkusativ`, `accusative` |
| Dativ | `dativ`, `dative` |
| Genitiv | `genitiv`, `genitive` |
| Perfekt | `perfekt`, `present perfect` |
| Präteritum | `präteritum`, `preterite`, `simple past`, `imperfekt` |
| Futur | `futur`, `future tense` |
| Modalverben | `modalverb`, `modal verb`, `können`, `müssen`, `dürfen`, `sollen`, `wollen`, `mögen` |
| Wortstellung | `wortstellung`, `verb position`, `word order`, `verb-second`, `v2`, `nebensatz` |
| Präpositionen | `präposition`, `preposition`, `wechselpräposition` |
| Negation | `negation`, `nicht`, `kein` |
| Konjunktiv | `konjunktiv`, `subjunctive` |
| Trennbare Verben | `trennbar`, `separable verb` |
| Relativsätze | `relativsatz`, `relativsätze`, `relative clause` |
| Adjektivendungen | `adjektivendung`, `adjektivdeklination`, `adjective ending` |
| Artikel | `artikel`, `article`, `bestimmter artikel`, `unbestimmter artikel` |

### 5.5 Noun Gender Estimate

Gender is determined per article using `parseGender()` from `src/shared/german/gender.ts`, with an additional English-synonym fallback (`masculine`→`der`, `feminine`→`die`, `neuter`→`das`). Unknown strings are silently ignored.

To avoid inflating sample sizes, each history item contributes **at most one scored phrase per gender**: if an item contains two `der` nouns, it still counts as one `der` scored phrase (tracked via `Set<Gender>`).

---

## 6. Known Limitations

1. **Phrase-level gender estimation, not per-word:** The weakest-gender insight is derived from quiz scores on phrases that *contain* certain-gender nouns. A phrase with both a `der` and `die` noun counts towards both genders. This is a deliberate simplification — per-word correctness tracking would require redesigning the quiz answer format.

2. **Keyword-based grammar classification:** The engine matches free-text grammar explanations with regexes. It cannot understand nuance or paraphrase — an unusual explanation may go unclassified.

3. **Maximum 200 items:** `useInsights` auto-loads up to 200 history items. Users with very large histories will receive insights based on their most recent 200 phrases only.

4. **No real-time updates:** Insights are computed once per render cycle from the memoised items list. Live quiz results appear only after the next history refresh.

---

## 7. Future Work

| Idea | Description |
|------|-------------|
| **Per-question answer tracking** | Store which individual questions the user got wrong; enables word-level weak-spot detection instead of phrase-level. |
| **AI-generated study plans** | Use Gemini to generate a personalised grammar study plan based on the ranked weak topics. |
| **Spaced repetition scheduling** | Surface phrases the user historically scores lowest on at optimal review intervals (e.g., SM-2 algorithm). |
| **Longer history window** | Paginate beyond 200 items or switch to server-side aggregation for users with extensive histories. |
| **Sentence-level grammar parsing** | Replace keyword matching with an NLP-based grammar parser for more accurate topic classification. |

---

## 8. File Inventory

| File | Purpose |
|------|---------|
| `src/features/insights/insightsTypes.ts` | TypeScript type definitions for all Insights data structures |
| `src/features/insights/insightsEngine.ts` | Pure analytics functions; no side effects |
| `src/features/insights/useInsights.ts` | React hook; wires history loading to `computeInsights` |
| `src/features/insights/InsightsScreen.tsx` | React Native UI screen |
| `src/features/insights/index.ts` | Barrel exports |
| `src/features/insights/__tests__/insightsEngine.test.ts` | 16 Jest unit tests + performance benchmark |
| `app/insights.tsx` | Expo Router screen entry-point |
| `docs/insights-design.md` | This document |
