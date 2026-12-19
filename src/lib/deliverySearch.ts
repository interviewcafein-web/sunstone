// The /delivery page's address: which tab, term ("2027-even") and campus.

export interface DeliverySearch {
  tab?: string;
  term?: string;
  campus?: number;
}

export const validateDeliverySearch = (search: Record<string, unknown>): DeliverySearch => ({
  tab: typeof search.tab === 'string' ? search.tab : undefined,
  term:
    typeof search.term === 'string' && /^20\d\d-(odd|even)$/.test(search.term)
      ? search.term
      : undefined,
  campus: Number(search.campus) || undefined,
});
