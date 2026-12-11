import { fmtSignedMoney } from '@/lib/format';

/**
 * Revenue minus spending, one bar per year on a shared baseline: surpluses
 * grow up from it, deficits grow down. Used for one district's years and for
 * the whole state's.
 */
export default function NetByYearStrip({
  points,
  ariaLabel,
}: {
  points: { label: string; value: number | null }[];
  ariaLabel: string;
}) {
  const maxAbs = Math.max(1, ...points.map((p) => Math.abs(p.value ?? 0)));
  return (
    <div className="flex items-stretch gap-2" role="img" aria-label={ariaLabel}>
      {points.map((p) => {
        const v = p.value ?? 0;
        const h = (Math.abs(v) / maxAbs) * 40;
        const neg = v < 0;
        return (
          <div key={p.label} className="flex-1 flex flex-col items-center" title={`${p.label}: ${fmtSignedMoney(v)}`}>
            {/* fixed top zone: surplus bars grow up to the shared baseline */}
            <div className="w-full flex items-end justify-center" style={{ height: 40 }}>
              {!neg && <div className="w-6 rounded-t bg-good" style={{ height: h }} />}
            </div>
            {/* shared baseline across all years */}
            <div className="w-full h-px bg-baseline" />
            {/* fixed bottom zone: deficit bars grow down from the baseline */}
            <div className="w-full flex items-start justify-center" style={{ height: 40 }}>
              {neg && <div className="w-6 rounded-b bg-critical" style={{ height: h }} />}
            </div>
            <div className="mt-1 text-[10px] text-ink-muted tabular-nums">{p.label.slice(2)}</div>
          </div>
        );
      })}
    </div>
  );
}
