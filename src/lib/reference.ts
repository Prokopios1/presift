import type { ReferenceMeans } from '@/components/ResultSummary';

/**
 * Turns the aggregate returned by the `getReferenceMeans` callable into the
 * values the report can draw.
 *
 * Rules, in order:
 *  - pick the group that matches the candidate's declared sex; fall back to the
 *    whole account only when sex is unknown;
 *  - never draw a mean from fewer than `minGroupN` completions — the label still
 *    states the n, so the reader sees why the line is missing;
 *  - name the group in words, including the date window, because "sample mean"
 *    without a who/when is a claim nobody can check.
 */

export interface RawReference {
  scope?: string;
  minGroupN?: number;
  counts?: { all?: number; male?: number; female?: number; unknown?: number };
  means?: {
    all?: Record<string, { mean: number; n: number }>;
    male?: Record<string, { mean: number; n: number }>;
    female?: Record<string, { mean: number; n: number }>;
  };
  smile?: {
    all?: { mean: number; n: number } | null;
    male?: { mean: number; n: number } | null;
    female?: { mean: number; n: number } | null;
  };
  window?: { from?: string | null; to?: string | null };
}

type TFn = (key: string, fallback?: string) => string;

const fmtDate = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
};

export function buildReference(
  raw: RawReference | null | undefined,
  sex: 'male' | 'female' | null,
  t: TFn
): ReferenceMeans | null {
  if (!raw || !raw.means) return null;

  const bucketKey: 'male' | 'female' | 'all' = sex === 'male' ? 'male' : sex === 'female' ? 'female' : 'all';
  const bucket = raw.means[bucketKey] ?? {};
  const n = bucketKey === 'male'
    ? raw.counts?.male ?? 0
    : bucketKey === 'female'
      ? raw.counts?.female ?? 0
      : raw.counts?.all ?? 0;

  if (n <= 0) return null;

  const group = bucketKey === 'male'
    ? t('results.group_male', 'Men')
    : bucketKey === 'female'
      ? t('results.group_female', 'Women')
      : t('results.group_all', 'All candidates');

  const from = fmtDate(raw.window?.from);
  const to = fmtDate(raw.window?.to);
  const span = from && to ? `${from}–${to}` : from || to || '';
  const label = span ? `${group} · ${span}` : group;

  const minN = raw.minGroupN ?? 10;
  const means: Record<string, number> = {};
  if (n >= minN) {
    for (const [code, cell] of Object.entries(bucket)) {
      if (typeof cell?.mean === 'number') means[code] = cell.mean;
    }
  }

  const smileCell = raw.smile?.[bucketKey] ?? null;
  const smileMean = n >= minN && smileCell && typeof smileCell.mean === 'number' ? smileCell.mean : null;

  return { means, n, label, smileMean };
}
