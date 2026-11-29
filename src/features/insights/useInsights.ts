import { useEffect, useMemo, useRef } from 'react';

import { useHistory } from '@/src/features/history';
import { computeInsights } from './insightsEngine';
import type { Insights } from './insightsTypes';

export type UseInsightsResult = {
  insights: Insights;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
};

/**
 * Loads the full history (up to 200 items) and derives Insights from it.
 *
 * - Calls clearFilter() once on mount so any active filter doesn't skew analytics.
 * - Pages through history automatically while hasMore && items.length < 200,
 *   guarding against duplicate concurrent fetches with a ref flag.
 */
export function useInsights(): UseInsightsResult {
  const { items, status, hasMore, clearFilter, loadMore, refresh } = useHistory();

  // Clear any active filter once on mount so the full history feeds analytics.
  const didClearFilter = useRef(false);
  useEffect(() => {
    if (!didClearFilter.current) {
      didClearFilter.current = true;
      clearFilter();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-load more pages while there is more data and we haven't hit the cap.
  const isFetching = useRef(false);
  useEffect(() => {
    if (hasMore && items.length < 200 && status !== 'loading' && !isFetching.current) {
      isFetching.current = true;
      loadMore();
    }
    if (status !== 'loading') {
      isFetching.current = false;
    }
  }, [hasMore, items.length, status, loadMore]);

  const insights = useMemo(() => computeInsights(items), [items]);

  const isLoading = status === 'loading';
  const error = status === 'failed' ? 'Could not load your history. Pull down to retry.' : null;

  return { insights, isLoading, error, refresh: () => refresh() };
}
