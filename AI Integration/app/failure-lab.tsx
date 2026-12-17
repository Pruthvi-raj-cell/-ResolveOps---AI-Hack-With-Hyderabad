import { Activity, ArrowRight, Clock3, Radio, TriangleAlert } from "lucide-react";

type Reading = {
  phase: string;
  at: number;
  latency: number;
  code: number;
  body: string;
};

export type Lab = {
  active: number | null;
  service: number | null;
  limit: number;
  readings: Reading[];
};

export function ProbeHistory({ lab }: { lab: Lab }) {
  const highest = Math.max(lab.limit, ...lab.readings.map((r) => r.latency));
  return (
    <div className="lab-history">
      <h3>HTTP measurements</h3>
      <p>GET /health · HTTP 200 required · Latency below {lab.limit} ms</p>
      {!lab.readings.length && (
        <p className="lab-empty">Run a baseline check or inject a fault to see the first response.</p>
      )}
      <ol aria-label="HTTP measurements">
        {lab.readings.map((r) => {
          const ok = r.code === 200 && r.latency < lab.limit;
          return (
            <li key={r.at} className={ok ? "passed" : "breached"}>
              <div>
                <b>{r.phase}</b>
                <small>{new Date(r.at * 1000).toLocaleTimeString()}</small>
              </div>
              <div>
                <b>HTTP {r.code}</b>
                <code>{r.body}</code>
              </div>
              <div>
                <b>{r.latency} ms</b>
                <div className="lab-track" aria-hidden="true">
                  <div style={{ width: Math.max(1, (100 * r.latency) / highest) + "%" }} />
                </div>
              </div>
              <strong>{ok ? "Healthy" : r.code !== 200 ? "Unavailable" : "Slow"}</strong>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function FailureLab({
  lab, busy, measure,
}: {
  lab: Lab;
  busy: boolean;
  measure: (mode: "check" | "delay" | "error") => void;
}) {
  return (
    <section className="panel stack">
      <h2>Real-time Failure Lab <Radio /></h2>
      <p>
        Test a private HTTP service inside your sandbox. Each fault starts with
        a healthy request, then the monitor measures the affected response.
        No traffic goes to external systems.
      </p>
      <div className="row">
        <button disabled={busy} onClick={() => measure("check")}>
          <Activity /> {lab.active ? "Check again" : "Measure baseline"}
        </button>
        <button disabled={busy || !!lab.active} onClick={() => measure("delay")}>
          <Clock3 /> Inject 1.2 s delay
        </button>
        <button disabled={busy || !!lab.active} onClick={() => measure("error")}>
          <TriangleAlert /> Return HTTP 503
        </button>
      </div>
      <div aria-live="polite">
        {busy ? (
          <p>Waiting for the HTTP response…</p>
        ) : lab.active ? (
          <div className="lab-alert">
            <div>
              <b>Incident detected · INC-{String(lab.active).padStart(4, "0")}</b>
              <p>Review the evidence and approve recovery in Remediation.</p>
            </div>
            <a href={"#Incidents/" + lab.active}>Investigate incident <ArrowRight /></a>
          </div>
        ) : (
          <small>Checks run on demand. Each measurement includes the full response body.</small>
        )}
      </div>
      <ProbeHistory lab={lab} />
    </section>
  );
}
