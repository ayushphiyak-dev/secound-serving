import type { ImpactPanelProps, MetricProps } from "../types";

/** Shows verified community impact and separately tracked practice rescues. */
export function ImpactPanel({ community, sample }: ImpactPanelProps) {
  return (
    <>
      <div className="metrics">
        <Metric value={community.portions} label="Portions collected" />
        <Metric value={community.rescues} label="Verified handovers" />
      </div>
      <section className="info-block">
        <h3>Practice collections</h3>
        <p>
          {sample.rescues} demo handover{sample.rescues === 1 ? "" : "s"} ·{" "}
          {sample.portions} demo portion{sample.portions === 1 ? "" : "s"}. Practice
          collections are tracked separately.
        </p>
      </section>
    </>
  );
}

function Metric({ value, label }: MetricProps) {
  return (
    <div className="metric">
      <strong>{value.toLocaleString()}</strong>
      <p>{label}</p>
    </div>
  );
}
