import { useState } from "react";
import { ArrowRight, CircleCheck, FileSearch, Radio } from "lucide-react";
import { ProbeHistory, type Lab } from "./failure-lab";
import type { Row } from "./metrics";

type Tools = {
  api: (path: string, data?: Row) => Promise<any>;
  services: Row[];
  reload: () => void;
};
const code = (n: number) => "INC-" + String(n).padStart(4, "0");
const example = [
  "ERROR Connection acquisition timed out after 30000 ms",
  "Active connections: 100/100",
  "Pending requests: 247",
  "CPU utilization: 34%",
  "Memory utilization: 52%",
].join("\n");

export function Memory({ item }: { item: Row }) {
  return (
    <div className="memory-match">
      <a href={"#Incidents/" + item.id}>{code(item.id)} · {item.title}</a>
      <small>{item.repeat ? "Same service and failure signature" : "Related symptoms"} · {item.score}% similarity
        {item.feedback && " · Last rating " + item.feedback}</small>
      <p>{item.report.cause}</p>
      <b>Recorded fix</b> · {item.report.fix}
      {item.feedback === "Incorrect" && <p>Flagged as incorrect. Check the evidence before reuse.</p>}
    </div>
  );
}

export function LogDesk({ api, services, reload, complete }: Tools & { complete?: () => void }) {
  const [text, setText] = useState(complete ? example : "");
  const [service, choose] = useState<number>(services[0]?.id || 0);
  const [result, show] = useState<Row>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function analyze(save: boolean) {
    wait(true);
    warn("");
    try {
      show(await api("analyze-logs", { text, service, save }));
      if (save) reload();
    } catch (err) {
      warn((err as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="panel stack">
      <h2>Bring your own logs <FileSearch /></h2>
      <p>Paste a sanitized excerpt or try the sample. Remove credentials and personal data first.
        The server uses pattern matching and incident history. Only saving an incident stores the excerpt.</p>
      <label>Affected service
        <select disabled={busy} value={service} onChange={e => {choose(+e.target.value);show(undefined);}}>
          {services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label>Log excerpt
        <textarea className="log-input" rows={7} spellCheck={false} maxLength={20000}
          disabled={busy} value={text} placeholder="Paste application errors or metrics here"
          onChange={e => {setText(e.target.value);show(undefined);}} />
      </label>
      <div className="row">
        <button className="primary" disabled={busy || !text.trim() || !service}
          onClick={() => analyze(false)}>{busy ? "Working…" : "Analyze logs"}</button>
        <button disabled={busy} onClick={() => {setText(example);show(undefined);}}>Load sample</button>
        <small>{text.length.toLocaleString()} / 20,000 characters</small>
      </div>
      {error && <p role="alert">{error}</p>}
      {result && <div className="stack" aria-live="polite">
        <h2>{result.title}</h2>
        <small>{result.lines} normalized lines · Rule-based analysis · {result.service}</small>
        <h3>Observed evidence</h3>
        {result.matches.map((m: Row) => <p key={m.name}>{m.name} · {m.count} matching line(s)</p>)}
        {result.signals.map((s: string) => <b key={s}>{s}</b>)}
        {result.evidence.length ? <div className="log-excerpt">{result.evidence.map((e: Row) =>
          <div key={e.line}>{e.line} · {e.text}</div>)}</div> : <p>No recognized error markers.</p>}
        <h3>Leading hypothesis</h3><p>{result.cause}</p>
        <h3>Next check</h3><p>{result.check}</p>
        <h3>Verification</h3><p>{result.verify}</p>
        {result.history.length > 0 && <><h3>Related resolutions</h3>
          {result.history.slice(0, 2).map((h: Row) => <Memory key={h.id} item={h} />)}</>}
        <div className="row">
          {result.case ? <a href={"#Incidents/" + result.case}>Open {code(result.case)}</a> :
            <button disabled={busy} onClick={() => analyze(true)}>Save as incident</button>}
          {complete && <button className="primary" onClick={complete}>Finish walkthrough <ArrowRight /></button>}
        </div>
      </div>}
    </section>
  );
}

const stages = ["Baseline", "Failure", "Recovery", "Memory", "Logs", "Summary"];
export function Walkthrough(props: Tools & { lab: Lab }) {
  const { api, lab, reload } = props;
  const [step, advance] = useState(0);
  const [busy, wait] = useState("");
  const [error, warn] = useState("");
  const [current, setCurrent] = useState<Row>();
  const [original, remember] = useState<Row>();
  const [probe, setProbe] = useState<Lab>();
  const [rating, rate] = useState("Helpful");
  const [matched, setMatched] = useState<Row>();
  const action = current?.steps?.[0];
  const prior = current?.analysis?.result.evidence.history.find((h: Row) => h.id === original?.case.id);
  async function run(label: string, fn: () => Promise<void>) {
    if (busy) return;
    wait(label);
    warn("");
    try { await fn(); reload(); }
    catch (err) { warn((err as Error).message); }
    finally { wait(""); }
  }
  async function inspect(id: number, repeat: boolean) {
    for (let attempt = 0; attempt < 15; attempt++) {
      const d = await api("incidents/" + id);
      if (d.steps.length) {
        setCurrent(d);
        advance(repeat ? 3 : 2);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw Error("The investigation is still running. Resume this incident to retry.");
  }
  function trigger(mode: string, repeat = false) {
    run("Measuring HTTP responses…", async () => {
      const id = lab.active || (await api("lab", { mode })).incident;
      await inspect(id, repeat);
    });
  }
  function recover() {
    if (!action || !confirm("Remove this sandbox fault and run two HTTP checks?")) return;
    run("Verifying two HTTP responses…", async () => {
      const endpoint = "recommendations/" + action.id;
      const outcome = await api(endpoint, { rating: "Approve sandbox" });
      const updated = await api("incidents/" + current!.case.id);
      setCurrent(updated);
      if (!outcome.verified || !updated.case.resolved) {
        throw Error("Verification failed. Review the measurements and retry.");
      }
      if (step === 2) remember(updated);
      else { setMatched(prior); advance(4); }
    });
  }
  return <>
    <h1>Guided investigation <a href="#Dashboard">Exit walkthrough</a></h1>
    <div className="tour-track" aria-label="Walkthrough progress">
      {stages.map((label, n) => <span key={label} aria-current={n === step ? "step" : undefined}
        className={n < step ? "done" : ""}>{n < step ? "✓" : n + 1} · {label}</span>)}
    </div>
    {busy && <p role="status">{busy}</p>}
    {error && <p className="panel" role="alert">{error}</p>}
    {step < 2 && <section className="panel stack">
      <h2>{lab.active ? "Resume the open lab incident" : step ? "Choose a controlled fault" : "Measure a healthy response"} <Radio /></h2>
      <p>Use your private sandbox to compare actual HTTP requests. Then approve recovery,
        repeat the fault and test the log analyzer. No external infrastructure changes.</p>
      {lab.active ? <button className="primary" disabled={!!busy} onClick={() => trigger("check")}>Resume {code(lab.active)}</button>
        : step === 0 ? <button className="primary" disabled={!!busy}
          onClick={() => run("Checking service…", async () => {setProbe(await api("lab", {mode:"check"}));advance(1);})}>Measure baseline</button>
        : <><ProbeHistory lab={probe!} /><p>Delay a successful response or make the responder unavailable.
          Both should open an incident automatically.</p><div className="row">
          <button className="primary" disabled={!!busy} onClick={() => trigger("delay")}>Inject 1.2 s delay</button>
          <button disabled={!!busy} onClick={() => trigger("error")}>Return HTTP 503</button>
        </div></>}
    </section>}
    {(step === 2 || step === 3) && current && <section className="panel stack">
      <h2>{code(current.case.id)} · {current.case.title}</h2>
      <ProbeHistory lab={current.lab} />
      {step === 3 && <><h3>What changed on recurrence?</h3>
        {prior ? <Memory item={prior} /> : <p>No matching resolution was retrieved from the first run.</p>}
        <p>The first investigation created a resolution record. This investigation searches those records
          and considers your feedback when ranking matches. The model weights stay unchanged.</p></>}
      {!current.case.resolved ? <>
        <h3>Controlled diagnosis</h3><p>{current.analysis.result.causes.join(", ")}</p>
        <h3>{action.data.action} · {action.data.risk} risk</h3>
        <p>{action.data.explanation} {action.data.verification} {action.data.rollback}</p>
        <button className="primary" disabled={!!busy} onClick={recover}>Approve HTTP recovery</button>
      </> : <><h3>Recovery verified <CircleCheck /></h3>
        <p>{current.reports[0]?.body}</p>
        <label>How useful was this recommendation?
          <select value={rating} onChange={e => rate(e.target.value)}>
            <option>Helpful</option><option>Partial</option><option>Incorrect</option>
          </select>
        </label>
        <button className="primary" disabled={!!busy} onClick={() => run("Retrieving the previous resolution…", async () => {
          await api("recommendations/" + action.id, {rating});
          const mode = current.case.signature.includes("Latency") ? "delay" : "error";
          const next = lab.active && lab.active !== current.case.id ? lab.active : (await api("lab", {mode})).incident;
          await inspect(next, true);
        })}>Save rating and repeat the fault</button>
      </>}
    </section>}
    {step === 4 && <LogDesk {...props} complete={() => advance(5)} />}
    {step === 5 && <section className="panel stack">
      <h2>Investigation complete <CircleCheck /></h2>
      <p>Both incidents passed their recovery checks. {matched
        ? "The second investigation retrieved the first resolution."
        : "The first resolution was absent from the second investigation’s matches."}</p>
      {[original, current].map(d => d && <a key={d.case.id} href={"#Incidents/"+d.case.id}>
        {code(d.case.id)} · View timeline and postmortem <ArrowRight /></a>)}
      <div className="row"><a href="#Knowledge%20Base">Browse incident memory</a>
        <a href="#Logs">Analyze another log</a><a href="#Dashboard">Dashboard</a></div>
    </section>}
  </>;
}
