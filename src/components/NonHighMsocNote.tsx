import Trans from '@/components/Trans';

/**
 * A note under the Big 3 figures of a district with no high school, for the
 * districts big3.json marks `msocCostDiffers` only - the ones whose MSOC cost
 * is not the one on AESD's dashboard (see "Not exact" in
 * scripts/build-big3.py).
 */
export default function NonHighMsocNote({ name }: { name: string }) {
  return (
    <Trans
      t="{name} has no high school of its own and pays another district to teach its high school students."
      values={{ name }}
    />
  );
}
