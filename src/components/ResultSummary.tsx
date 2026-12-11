import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useI18n } from '@/contexts/I18nContext';
import { REFERENCE_SCORE, SMILE_REFERENCE, scalePercent, smileReferencePercent } from '@/lib/referenceMeans';
import { hitMiss, sensitivity, sensitivityBand, wilsonPercent, type StoredSmileResult } from '@/lib/results';

/**
 * One results panel, two audiences.
 *
 * `candidate` shows what the person is entitled to see about themselves: their
 * accuracy, the four counts behind it, their own profile, and a plain statement
 * of what the numbers cannot support.
 *
 * `recruiter` adds the per-clip strip and the response-bias reading, because a
 * hiring decision needs to know whether a low score came from missing posed
 * clips or from calling everything posed.
 *
 * Neither variant prints a verdict, a percentile or a "fit" label: the IPIP-EI
 * has no Greek norms and 20 clips cannot rank people.
 */

export interface FacetMeta {
  code: string;
  el: string;
  en: string;
  directional: boolean;
}

interface Props {
  variant: 'candidate' | 'recruiter';
  smile?: StoredSmileResult | null;
  ipipFacets?: Record<string, { mean: number | null }> | null;
  directionalMean?: number | null;
  facets: FacetMeta[];
}

export const ResultSummary = ({ variant, smile, ipipFacets, directionalMean, facets }: Props) => {
  const { t } = useI18n();
  const table = hitMiss(smile);
  const sens = sensitivity(table);
  const accuracy = typeof smile?.accuracy === 'number' ? smile.accuracy : null;
  const answered = typeof smile?.answeredCount === 'number' ? smile.answeredCount : table?.answered ?? 0;
  const correct = typeof smile?.score === 'number' ? smile.score : null;
  const ci = accuracy !== null && answered > 0 ? wilsonPercent(Math.round(accuracy * answered), answered) : null;

  return (
    <div className="space-y-4">
      {accuracy !== null && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-slate-500">
              {t('results.smile_title', 'Expression reading (20 clips)')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-end gap-3">
              <div className="text-4xl font-bold">{Math.round(accuracy * 100)}<span className="text-base font-normal text-slate-500">%</span></div>
              <div className="text-sm text-slate-500 pb-1">
                {correct !== null ? `${correct}/${answered}` : `${Math.round(accuracy * answered)}/${answered}`}{' '}
                {t('results.correct', 'correct')}
              </div>
            </div>

            <p className="text-xs text-slate-500">
              {ci
                ? t('results.ci_line', '95% range: {lo}–{hi}%. Chance is 50%.')
                    .replace('{lo}', String(ci[0]))
                    .replace('{hi}', String(ci[1]))
                : t('results.chance_line', 'Chance is 50%.')}
            </p>

            {table && (
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Stat
                  label={t('results.hits', 'Spontaneous clips recognised')}
                  value={`${table.hits}/${table.hits + table.misses}`}
                  tone="good"
                />
                <Stat
                  label={t('results.misses', 'Spontaneous clips missed')}
                  value={`${table.misses}/${table.hits + table.misses}`}
                  tone="bad"
                />
                <Stat
                  label={t('results.cr', 'Posed clips recognised')}
                  value={`${table.correctRejections}/${table.correctRejections + table.falseAlarms}`}
                  tone="good"
                />
                <Stat
                  label={t('results.fa', 'Posed clips taken as genuine')}
                  value={`${table.falseAlarms}/${table.correctRejections + table.falseAlarms}`}
                  tone="bad"
                />
              </div>
            )}

            <p className="text-xs text-slate-500">
              {t('results.smile_reference', 'Reference mean: {hits}/{outOf} ({pct} %).')
                .replace('{hits}', String(SMILE_REFERENCE.hits))
                .replace('{outOf}', String(SMILE_REFERENCE.outOf))
                .replace('{pct}', String(smileReferencePercent()))}
            </p>

            {sens && (
              <p className="text-xs text-slate-500">
                {t('results.dprime_line', 'Sensitivity d′ = {d} ({band}).')
                  .replace('{d}', sens.dPrime.toFixed(2))
                  .replace('{band}', sensitivityBand(sens.dPrime, t))}{' '}
                {variant === 'recruiter' &&
                  t('results.bias_line', 'Response bias c = {c}: positive leans "posed", negative leans "spontaneous".')
                    .replace('{c}', sens.biasC.toFixed(2))}
              </p>
            )}

            {smile?.answers?.length ? (
              <div className="pt-1">
                <p className="text-xs text-slate-500 mb-1.5">{t('results.clip_strip', 'Clip by clip (left to right)')}</p>
                <div className="flex flex-wrap gap-1" data-testid="clip-strip">
                  {smile.answers.map((a) => (
                    <span
                      key={a.trialId}
                      data-testid={`clip-cell-${a.trialId}`}
                      data-outcome={
                        a.status === 'timeout' || a.perceived === null
                          ? 'timeout'
                          : a.correct
                            ? 'correct'
                            : 'wrong'
                      }
                      title={`${a.trialId} · ${a.perceived ?? 'timeout'} · ${a.rtMs ?? '—'} ms`}
                      className={`h-4 w-4 rounded-sm ${
                        a.status === 'timeout' || a.perceived === null
                          ? 'bg-slate-300 dark:bg-slate-600'
                          : a.correct
                            ? 'bg-emerald-500'
                            : 'bg-rose-500'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex gap-3 mt-1.5 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500 inline-block" />{t('results.legend_correct', 'correct')}</span>
                  <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-rose-500 inline-block" />{t('results.legend_wrong', 'wrong')}</span>
                  <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-slate-300 dark:bg-slate-600 inline-block" />{t('results.legend_timeout', 'no answer')}</span>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}

      {ipipFacets && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-slate-500">
              {t('results.ipip_title', 'Self-report profile (7 facets, 1–5)')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {typeof directionalMean === 'number' && (
              <p className="text-xs text-slate-500 mb-2">
                {t('results.ipip_mean', 'Score across the six directional facets: {v}').replace('{v}', directionalMean.toFixed(1))}
              </p>
            )}
            {facets.map((facet) => {
              const mean = ipipFacets[facet.code]?.mean;
              const value = typeof mean === 'number' ? mean : null;
              // One reference mean for the whole profile (P.: no per-facet mean).
              return (
                <div key={facet.code} className="flex items-center gap-2 text-sm">
                  <span className="w-56 shrink-0 truncate">{t(`candidate_detail.facet.${facet.code}`, facet.en)}</span>
                  <div className="flex-1 relative h-2.5 rounded bg-slate-200 dark:bg-slate-700">
                    <div
                      className={`h-full rounded ${facet.directional ? 'bg-blue-500' : 'bg-slate-400'}`}
                      style={{ width: value !== null ? `${((value - 1) / 4) * 100}%` : '0%' }}
                    />
                    {(
                      <span
                        data-testid={`reference-tick-${facet.code}`}
                        title={`${t('results.sample_marker', 'Sample mean')}: ${REFERENCE_SCORE.toFixed(1)}`}
                        className="absolute -top-1 h-4.5 w-0.5 bg-rose-500"
                        style={{
                          left: `${scalePercent(REFERENCE_SCORE)}%`,
                          height: '1.05rem',
                          marginTop: '-0.15rem',
                        }}
                      />
                    )}
                  </div>
                  <span className="w-10 text-right font-mono text-xs">{value !== null ? value.toFixed(1) : '—'}</span>
                  <span className="w-24 text-right text-xs text-slate-500">
                    {value !== null
                      ? t('results.scale_percent', '{p} %').replace('{p}', scalePercent(value).toFixed(1))
                      : ''}
                  </span>
                </div>
              );
            })}
            <p className="text-xs text-slate-500 pt-1">
              {t('results.reference_note', 'The red line is the mean for men/women of an English-speaking sample.')}
            </p>
          </CardContent>
        </Card>
      )}

      {variant === 'recruiter' && (
        <p className="text-xs text-slate-500">
          {t('results.recruiter_caveat', 'Use this as an interview probe, not a ranking. Twenty clips carry about ±14 points of uncertainty; compare within the candidate, not against an invented norm.')}
        </p>
      )}
    </div>
  );
};

const Stat = ({ label, value, tone }: { label: string; value: string; tone: 'good' | 'bad' }) => (
  <div className="rounded border border-slate-200 dark:border-slate-700 p-2">
    <div className={`text-lg font-semibold ${tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{value}</div>
    <div className="text-[11px] leading-tight text-slate-500">{label}</div>
  </div>
);
