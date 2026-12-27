const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function comparePageNames(a: string, b: string): number {
  return natural.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

export function movePage<T>(pages: T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) ||
      from < 0 || to < 0 || from >= pages.length || to >= pages.length || from === to) return pages;
  const copy = [...pages];
  copy.splice(to, 0, copy.splice(from, 1)[0]);
  return copy;
}

/** Require a complete 1-based permutation so an invalid flag cannot silently drop a page. */
export function orderPages<T>(pages: T[], order?: string): T[] {
  if (order === undefined) return pages;
  const indices = order.split(',').map(v => Number(v.trim()) - 1);
  if (indices.length !== pages.length || new Set(indices).size !== pages.length ||
      indices.some(i => !Number.isInteger(i) || i < 0 || i >= pages.length)) {
    throw new Error(`--order must list every page from 1 to ${pages.length} exactly once.`);
  }
  return indices.map(i => pages[i]);
}
