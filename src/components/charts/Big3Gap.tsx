import { alignPair, fmtMoneyOnGrid } from '@/lib/format';

/**
 * One cost-versus-funding pair as two bars and the gap between them. The
 * District Explorer's Big 3 and "Beyond the Big 3" cards and the statewide
 * profile all draw their programs with it.
 *
 * Amounts and gaps go through alignPair so each pair of printed bars subtracts
 * to its own printed gap - same convention as the district brief.
 */
export default function Big3Gap({
  title,
  detail,
  cost,
  funding,
}: {
  title: string;
  detail: string;
  cost: number;
  funding: number;
}) {
  const covered = cost <= funding;
  const pair = alignPair(Math.max(cost, funding), Math.min(cost, funding), 3, 10_000);
  const money = (n: number) => fmtMoneyOnGrid(n, pair.step);
  const rows = covered
    ? [
        { label: 'Funding it receives', amount: pair.a, tone: 'full' as const },
        { label: 'What it really costs', amount: pair.b, tone: 'short' as const },
      ]
    : [
        { label: 'What it really costs', amount: pair.a, tone: 'full' as const },
        { label: 'Funding it receives', amount: pair.b, tone: 'short' as const },
      ];

  return (
    <figure
      role="img"
      aria-label={`${title}. ${rows[0].label}: ${money(rows[0].amount)}. ${rows[1].label}: ${money(rows[1].amount)}. ${
        covered
          ? 'Its funding covered it.'
          : `${money(pair.gap)} short.`
      }`}
    >
      <figcaption>
        <p className="font-semibold text-ink">{title}</p>
        <p className="text-xs text-ink-muted">{detail}</p>
      </figcaption>
      <div className="mt-3 space-y-2.5">
        {rows.map((row) => (
          <div key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-xs text-ink-secondary">
              <span>{row.label}</span>
              <span className="font-bold tabular-nums text-ink">{money(row.amount)}</span>
            </div>
            <div className="mt-1 h-5 w-full rounded-md bg-paper">
              <div
                className={`h-full rounded-md ${row.tone === 'full' ? 'bg-accent' : 'bg-accent-soft'}`}
                style={{ width: `${Math.max(2, (100 * row.amount) / (pair.a || 1))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <p
        aria-hidden
        className={`mt-2 text-sm font-bold ${covered ? 'text-good' : 'text-critical'}`}
      >
        {covered ? 'Covered by its funding' : `${money(pair.gap)} short`}
      </p>
    </figure>
  );
}
