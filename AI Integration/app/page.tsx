"use client";
import { useEffect, useState, FormEvent } from "react";
import {
  LayoutDashboard,
  TriangleAlert,
  Server,
  ChartNoAxesCombined,
  BookOpen,
  Settings,
  Bell,
  Search,
  Menu,
  ChevronDown,
  Plus,
  ArrowRight,
  Activity,
  CircleCheck,
  Clock3,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  CalendarDays,
  LogOut,
  Radio,
  ChevronRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
} from "recharts";
import { Dialog } from "./ui/dialog";
import { FailureLab, ProbeHistory, type Lab } from "./failure-lab";
import { LogDesk, Walkthrough } from "./judge-tools";
import {
  mean,
  percent,
  uptime,
  minutes,
  duration,
  start,
  trend,
  day,
  Row,
} from "./metrics";
const nav = [
    "Dashboard",
    "Incidents",
    "Services",
    "Analytics",
    "Knowledge Base",
    "Settings",
  ],
  icons = [
    LayoutDashboard,
    TriangleAlert,
    Server,
    ChartNoAxesCombined,
    BookOpen,
    Settings,
  ],
  roles = ["", "Administrator", "Engineer", "Viewer"],
  statuses = [
    "Open",
    "Investigating",
    "Identified",
    "In Progress",
    "Monitoring",
    "Resolved",
  ],
  levels = ["P1", "P2", "P3", "P4"],
  health = ["Operational", "Degraded", "Outage"],
  colors = ["#19b885", "#ffb442", "#f05462", "#5149ef"];
const stamp = (s: number) => new Date(s * 1000).toLocaleString(),
  code = (id: number) => "INC-" + String(id).padStart(4, "0"),
  pct = (n: number | null) => (n == null ? "—" : n + "%"),
  match = (s: string, q: string) => s.toLowerCase().includes(q.toLowerCase());
let refreshing: Promise<any> | undefined;
async function api(path: string, data?: Row, retry = true): Promise<any> {
  let res = await fetch(
    "/api/v1/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Resolve": "1" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (res.status === 401 && retry && path !== "login") {
    await (refreshing ??= api("refresh", {}, false)
      .catch(async (error) => {
        if (error.message !== "Unauthorized") throw error;
        const result = await api("sandbox", {}, false);
        if (!result) throw error;
      })
      .finally(() => (refreshing = undefined)));
    return api(path, data, false);
  }
  let r = await res.json();
  if (!res.ok)
    throw Error(
      res.status === 401 && path !== "login"
        ? "Unauthorized"
        : Array.isArray(r.detail)
          ? r.detail[0].loc.at(-1) + " — " + r.detail[0].msg
          : r.detail || "Unable to save",
    );
  return r;
}
function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 40 40">
        <path
          d="M20 2 36 11V29L20 38 4 29V11Z"
          stroke="#918aff"
          strokeWidth="3.6"
          fill="none"
        />
        <path
          d="M5 21h9l4-9 5 16 4-8h9"
          stroke="white"
          fill="none"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </svg>
      <b>
        ResolveOps <em>AI</em>
      </b>
    </div>
  );
}
function Art() {
  return (
    <svg className="art" viewBox="0 0 320 220" aria-hidden>
      <defs>
        <linearGradient id="lid" x2="1" y2="1">
          <stop stopColor="#b3bdff" />
          <stop offset="1" stopColor="#5954e8" />
        </linearGradient>
        <linearGradient id="rack">
          <stop stopColor="#6967ef" />
          <stop offset=".5" stopColor="#4341c4" />
          <stop offset=".51" stopColor="#222080" />
          <stop offset="1" stopColor="#3937b0" />
        </linearGradient>
      </defs>
      {[0, 24, 48, 72, 96].map((n) => (
        <path
          key={n}
          d={`M0 ${90 + n}l240 120m-120 0L320 ${110 + n}M90 ${220 - n}l230 -115`}
          stroke="#9897ff"
          opacity=".18"
        />
      ))}
      <path
        d="M0 130l60 30 76-38m57 15 62 31 65-33M30 201l116-58M209 98l90-45"
        stroke="#9896ff"
        strokeWidth="1.5"
        fill="none"
      />
      {[
        [60, 160],
        [255, 168],
        [272, 67],
        [66, 183],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="4" fill="#bfcaff" />
      ))}
      {[92, 63, 34].map((n) => (
        <g
          key={n}
          transform={`translate(97 ${n})`}
          stroke="#aaaaff"
          strokeWidth="1.1"
        >
          <path d="M0 32 68 0 136 32v22L68 88 0 54Z" fill="url(#rack)" />
          <path d="M0 32 68 0 136 32 68 66Z" fill="url(#lid)" />
          <path d="M80 70l42-21" stroke="#8085ff" strokeWidth="4" />
          {[12, 21, 30].map((x) => (
            <circle
              key={x}
              cx={x}
              cy={43 + x / 2}
              r="2.3"
              fill="#83ffef"
              stroke="none"
            />
          ))}
        </g>
      ))}
      <path d="M155 65l10-14 6 12 14 3-15 5-6 12-5-12-14-4Z" fill="white" />
    </svg>
  );
}
function Tag({ value }: { value: string }) {
  return <span className={"tag " + value.split(" ")[0]}>{value}</span>;
}
function Empty() {
  return <p className="p-6 text-center">No matching records</p>;
}
function Ring({
  values,
  labels,
  center,
}: {
  values: number[];
  labels: string[];
  center: string;
}) {
  return (
    <div className="health-ring">
      <div>
        <PieChart width={150} height={150}>
          <Pie
            isAnimationActive={false}
            data={values.map((value, j) => ({ value, name: labels[j] }))}
            dataKey="value"
            innerRadius={53}
            outerRadius={68}
            startAngle={90}
            endAngle={-270}
            paddingAngle={2}
            stroke="none"
          >
            {values.map((_, j) => (
              <Cell key={j} fill={colors[j]} />
            ))}
          </Pie>
        </PieChart>
        <strong>
          {center}
          <small>{labels === health ? "Healthy" : "Incidents"}</small>
        </strong>
      </div>
      <div>
        {labels.map((l, j) => (
          <div className="legend" key={l}>
            <i style={{ background: colors[j] }} />
            {l}
            <b>{values[j]}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
function Chart({ data, bars = false }: { data: Row[]; bars?: boolean }) {
  const Container = bars ? BarChart : AreaChart;
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height="100%">
        <Container data={data} margin={{ right: 14, top: 12, left: -25 }}>
          <defs>
            <linearGradient id="fill" x2="0" y2="1">
              <stop stopColor="#655bf6" stopOpacity={0.27} />
              <stop offset="100%" stopColor="#655bf6" stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            strokeDasharray="4 4"
            stroke="#e2e6ef"
          />
          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            dy={9}
            minTickGap={10}
          />
          <YAxis axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip contentStyle={{ color: "#182238" }} />
          {bars ? (
            <Bar dataKey="Created" fill="#6366f1" />
          ) : (
            <Area
              isAnimationActive={false}
              type="monotone"
              dataKey="Resolved"
              stroke="#594df4"
              strokeWidth={3}
              fill="url(#fill)"
              dot={
                data.length <= 7
                  ? { r: 3.5, fill: "#fff", strokeWidth: 2 }
                  : false
              }
            />
          )}
        </Container>
      </ResponsiveContainer>
    </div>
  );
}
type State = {
  lab: Lab | null;
  user: Row;
  team: Row[];
  services: Row[];
  incidents: Row[];
  settings: Row;
  scenarios: string[];
  alerts: Row[];
  notifications: Row[];
  actions: Row[];
  recommendations: Row[];
  feedback: Row[];
};
function field(
  name: string,
  label: string,
  value: any = "",
  options?: any[],
  type = "text",
  required = true,
) {
  return (
    <label key={name}>
      {label}
      {options ? (
        <select name={name} defaultValue={value ?? ""} required={required}>
          {options.map((o) => (
            <option key={o.id ?? o} value={o.id ?? o}>
              {o.name ?? o}
            </option>
          ))}
        </select>
      ) : type === "textarea" ? (
        <textarea required={required} name={name} defaultValue={value} />
      ) : (
        <input
          type={type}
          required={required}
          name={name}
          defaultValue={value}
        />
      )}
    </label>
  );
}
export default function Page() {
  const [state, setState] = useState<State>(),
    [requiresAccount, setRequiresAccount] = useState(false),
    [path, setPath] = useState("Dashboard"),
    [modal, show] = useState(""),
    [toast, msg] = useState(""),
    [busy, setBusy] = useState(false),
    [fold, toggle] = useState(false),
    [menu, setMenu] = useState(""),
    [search, query] = useState(""),
    [filters, filter] = useState<Row>({}),
    [page, paginate] = useState(0),
    [days, period] = useState(7),
    [tab, select] = useState("Overview"),
    [detail, setDetail] = useState<Row>(),
    [library, setLibrary] = useState<Row>(),
    [article, edit] = useState<Row>({}),
    [semantic, mode] = useState(false),
    [revision, refresh] = useState(0),
    [online, connect] = useState(false);
  const [area, param] = path.split("/"),
    id = Number(param),
    q = filters.q || "";
  function fail(e: Error) {
    if (e.message === "Unauthorized") {
      setRequiresAccount(true);
      setState(undefined);
    } else msg(e.message);
  }
  useEffect(() => {
    function route() {
      const [dest, params] = location.hash.slice(1).split("?");
      setPath(decodeURI(dest) || nav[0]);
      select(dest === "Services" && params === "lab=1" ? "Failure Lab" : "Overview");
      filter({ Service: new URLSearchParams(params).get("service") || "" });
      paginate(0);
      setMenu("");
      toggle(false);
      show("");
      if (!location.hash.startsWith("#Incidents/")) setDetail(undefined);
    }
    route();
    addEventListener("hashchange", route);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        show("Search");
      }
      if (e.key === "Escape") setMenu("");
    };
    addEventListener("keydown", key);
    return () => {
      removeEventListener("hashchange", route);
      removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    let active = true;
    api("state")
      .then((s) => {
        if (active) {
          setState(s);
          setRequiresAccount(false);
        }
      })
      .catch(fail);
    if (id)
      api("incidents/" + id)
        .then((d) => active && setDetail(d))
        .catch((e) => {
          if (active && e.message === "Record not found")
            location.hash = "Incidents";
          fail(e);
        });
    return () => {
      active = false;
    };
  }, [revision, id]);
  useEffect(() => {
    if (area !== "Knowledge Base") return;
    let active = true;
    let t = setTimeout(
      () =>
        api("knowledge?q=" + encodeURIComponent(q) + "&semantic=" + semantic)
          .then((d) => active && setLibrary(d))
          .catch(fail),
      200,
    );
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q, area, semantic, revision]);
  useEffect(() => {
    if (!state?.user.id) return;
    let closed = false,
      ws: WebSocket,
      timer: number;
    function startWS() {
      ws = new WebSocket(
        location.origin.replace(/^http/, "ws") + "/api/v1/live",
      );
      ws.onopen = () => connect(true);
      ws.onmessage = (e) => {
        if (e.data === "refresh") refresh((r) => r + 1);
      };
      ws.onclose = () => {
        connect(false);
        if (!closed)
          timer = window.setTimeout(() => {
            refresh((r) => r + 1);
            startWS();
          }, 8000);
      };
    }
    startWS();
    let t = setInterval(() => refresh((r) => r + 1), 60000);
    return () => {
      closed = true;
      ws.close();
      clearTimeout(timer);
      clearInterval(t);
    };
  }, [state?.user.id]);
  useEffect(() => {
    document.documentElement.classList.toggle(
      "dark",
      state?.user.theme === "Dark",
    );
  }, [state?.user.theme]);
  useEffect(() => {
    let t = setTimeout(() => msg(""), 4200);
    return () => clearTimeout(t);
  }, [toast]);
  async function act(url: string, data: Row = {}, done?: (v: any) => void) {
    if (busy) return;
    setBusy(true);
    try {
      let result = await api(url, data);
      show("");
      setMenu("");
      if (result?.verified === false) {
        msg("Verification failed. The fault was restored and the incident remains open.");
      } else if (result?.verified === true) {
        msg("Two healthy HTTP responses verified. Incident resolved.");
      } else if (!["login", "logout", "lab"].includes(url)) {
        msg("Saved successfully");
      }
      if (url === "logout") {
        setState(undefined);
        setRequiresAccount(false);
        refresh((r) => r + 1);
        location.hash = "Dashboard";
      } else refresh((r) => r + 1);
      done?.(result);
    } catch (e) {
      fail(e as Error);
    } finally {
      setBusy(false);
    }
  }
  function form(url: string, cb?: (r: any) => void) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      let data: Row = Object.fromEntries(new FormData(e.currentTarget));
      if ("owner" in data) data.owner = data.owner || null;
      if (url === "profile") data.notify = !!data.notify;
      act(url, data, cb);
    };
  }
  let notice = toast && (
    <div role="status" className="toast" style={{ zIndex: 100 }}>
      {toast}
    </div>
  );
  if (!state)
    return (
      <div className="splash">
        <div>
          <Logo />
          {requiresAccount && process.env.NEXT_PUBLIC_JUDGE !== "1" ? (
            <form className="panel" onSubmit={form("login")}>
              <h1>Sign in</h1>
              {field("email", "Email", "", undefined, "email")}
              {field("password", "Password", "", undefined, "password")}
              <button disabled={busy} className="primary">
                Sign in <ArrowRight />
              </button>
            </form>
          ) : (
            <p>Connecting to ResolveOps…</p>
          )}
        </div>
        {notice}
      </div>
    );
  const {
      user,
      team,
      services,
      lab,
      incidents: list,
      settings,
      scenarios,
      alerts,
      notifications,
    } = state,
    admin = user.role === 1,
    write = user.role !== 3,
    now = Date.now() / 1000,
    today = start(now),
    samples = services.flatMap((s) => s.samples),
    live = services.map((s) => s.samples[0]?.status),
    counts = health.map((h) => live.filter((l) => l === h).length),
    svc = (n: number) => services.find((s) => s.id === n)?.name,
    owner = (n: number) => team.find((s) => s.id === n)?.name || "Unassigned",
    go = (n: number) => (location.hash = "Incidents/" + n),
    dialog = (name: string) => {
      setMenu("");
      show(name);
    };
  const tools = {api, services, reload: () => refresh(r => r + 1)};
  const create = write && (
      <button className="primary" onClick={() => dialog("Create incident")}>
        <Plus />
        Create Incident
      </button>
    ),
    save = (
      <button disabled={busy} className="primary">
        {busy ? "Saving…" : "Save changes"}
      </button>
    );
  function table(items: Row[], full = false) {
    return !items.length ? (
      <Empty />
    ) : (
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Incident ID",
                "Incident name",
                "Affected service",
                ...(full ? ["Severity", "Assigned to", "Created"] : []),
                "Status",
              ].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} onClick={() => go(i.id)}>
                <td>
                  <a href={"#Incidents/" + i.id}>{code(i.id)}</a>
                </td>
                <td title={i.title}>{i.title}</td>
                <td>{svc(i.service)}</td>
                {full && (
                  <>
                    <td>{i.severity}</td>
                    <td>{owner(i.owner)}</td>
                    <td>{stamp(i.created_at)}</td>
                  </>
                )}
                <td>
                  <Tag value={i.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const range = (
    <select
      aria-label="Period"
      value={days}
      onChange={(e) => period(+e.target.value)}
    >
      {[7, 30, 90].map((n) => (
        <option key={n} value={n}>
          Last {n} days
        </option>
      ))}
    </select>
  );
  function dashboard() {
    const open = list.filter((i) => !i.resolved).length,
      before = list.filter(
        (i) => i.created_at < today && (!i.resolved || i.resolved >= today),
      ).length,
      res = list.filter((i) => i.resolved >= today),
      prev = list.filter(
        (i) => i.resolved >= today - day && i.resolved < today,
      ),
      avg = mean(res.map(duration)),
      old = mean(prev.map(duration)),
      up = uptime(samples.filter((m) => m.created_at >= now - day)),
      past = uptime(
        samples.filter(
          (m) => m.created_at >= now - 2 * day && m.created_at < now - day,
        ),
      );
    let metrics = [
      ["Open Incidents", open, open - before, TriangleAlert, "#ea544c", ""],
      [
        "Resolved Today",
        res.length,
        res.length - prev.length,
        CircleCheck,
        "#10a574",
        "",
      ],
      [
        "Avg. Resolution Time",
        minutes(avg),
        avg != null && old != null ? Math.round(avg - old) : null,
        Clock3,
        "#534cea",
        "m",
      ],
      [
        "System Uptime",
        pct(up),
        up != null && past != null ? +(up - past).toFixed(2) : null,
        Activity,
        "#2683ed",
        " pp",
      ],
    ] as const;
    return (
      <>
        <div className="heading">
          <div>
            <h1>
              Good{" "}
              {new Date().getHours() < 12
                ? "morning"
                : new Date().getHours() < 18
                  ? "afternoon"
                  : "evening"}
              , {user.name}
            </h1>
            <p>Here’s what’s happening across your systems today.</p>
          </div>
          {lab ? <div className="row">
            <a href="#Logs">Analyze logs</a>
            <a className="primary tour-start" href="#Walkthrough">Start guided demo <ArrowRight /></a>
          </div> : <span>
            <CalendarDays />
            {new Date().toLocaleDateString("en-US", {
              weekday: "short", month: "short", day: "numeric", year: "numeric",
            })}
          </span>}
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          {metrics.map(([label, value, d, I, color, unit], j) => (
            <section className="panel kpi" key={label}>
              <div>
                <span style={{ color, background: color + "15" }}>
                  <I />
                </span>
                {label}
              </div>
              <strong>{value}</strong>
              <small>
                <b
                  style={{
                    color: !d
                      ? "inherit"
                      : d > 0 === (j % 2 === 1)
                        ? "#099669"
                        : "#dc4040",
                  }}
                >
                  {d ? d > 0 ? <ArrowUpRight /> : <ArrowDownRight /> : null}
                  {d == null ? "—" : d === 0 ? "No change" : Math.abs(d) + unit}
                </b>{" "}
                vs yesterday
              </small>
            </section>
          ))}
        </div>
        <div className="split">
          <section className="banner">
            <Art />
            <div>
              <small>
                <Sparkles />
                AI-Powered Operations
              </small>
              <h2>Detect · Diagnose · Resolve</h2>
              <p>
                Find root causes faster with AI insights
                <br />
                and proven fixes from past incidents.
              </p>
              {process.env.NEXT_PUBLIC_JUDGE === "1" ? (
                <button
                  className="primary"
                  onClick={() => dialog("Simulate incident")}
                >
                  Simulate incident <ArrowRight />
                </button>
              ) : (
                create
              )}
            </div>
          </section>
          <section className="panel">
            <h2>System Health</h2>
            <Ring
              labels={health}
              values={counts}
              center={pct(percent(counts[0], live.filter(Boolean).length))}
            />
          </section>
        </div>
        <div className="split">
          <section className="panel recent">
            <h2>
              Recent Incidents
              <a href="#Incidents">
                View All <ArrowRight />
              </a>
            </h2>
            {table(list.slice(0, 5))}
          </section>
          <section className="panel">
            <h2>Resolution Trend{range}</h2>
            <Chart data={trend(list, days, now)} />
          </section>
        </div>
      </>
    );
  }

  function tabs(labels: string[]) {
    return (
      <div className="tabs">
        {labels.map((l) => (
          <button
            key={l}
            className={l === tab ? "active" : ""}
            onClick={() => select(l)}
          >
            {l}
          </button>
        ))}
      </div>
    );
  }
  function change(k: string, v: string) {
    filter({ ...filters, [k]: v });
    paginate(0);
  }
  function dropdown(k: string, opts: any[]) {
    return (
      <select
        aria-label={k}
        value={filters[k] || ""}
        onChange={(e) => change(k, e.target.value)}
      >
        <option value="">{k}</option>
        {opts.map((o) => (
          <option key={o.id ?? o} value={o.id ?? o}>
            {o.name ?? o}
          </option>
        ))}
      </select>
    );
  }
  const find = (
    <input
      placeholder="Search records…"
      type="search"
      value={q}
      onChange={(e) => change("q", e.target.value)}
    />
  );
  function incidents() {
    const f = filters;
    let data = list.filter(
      (i) =>
        match(
          [code(i.id), i.title, i.description, svc(i.service)].join(" "),
          q,
        ) &&
        (!f.Severity || f.Severity === i.severity) &&
        (!f.Status || f.Status === i.status) &&
        (!f.Service || f.Service == i.service) &&
        (!f.Engineer || f.Engineer == (i.owner || 0)) &&
        (!f.from || i.created_at >= +new Date(f.from + "T00:00") / 1000) &&
        (!f.to || i.created_at <= +new Date(f.to + "T23:59:59") / 1000),
    );
    if (f.Sort === "Oldest") data.reverse();
    if (f.Sort === "Priority")
      data.sort((a, b) => a.severity.localeCompare(b.severity));
    return (
      <>
        <h1>Incidents<div className="row">{write && <a href="#Logs">Analyze logs</a>}{create}</div></h1>
        <section className="panel">
          <div className="row">
            {find}
            {dropdown("Severity", levels)}
            {dropdown("Status", statuses)}
            {dropdown("Service", services)}
            {dropdown("Engineer", [{ id: 0, name: "Unassigned" }, ...team])}
            {dropdown("Sort", ["Newest", "Oldest", "Priority"])}
            {["from", "to"].map((k) => (
              <label key={k}>
                {k}
                <input
                  type="date"
                  value={f[k] || ""}
                  onChange={(e) => change(k, e.target.value)}
                />
              </label>
            ))}
            <button
              onClick={() => {
                filter({});
                paginate(0);
              }}
            >
              Clear
            </button>
          </div>
          {table(data.slice(page * 12, page * 12 + 12), true)}
          <div className="row mt-4">
            {data.length} incidents · Page {page + 1}
            <button disabled={!page} onClick={() => paginate(page - 1)}>
              Previous
            </button>
            <button
              disabled={data.length <= page * 12 + 12}
              onClick={() => paginate(page + 1)}
            >
              Next
            </button>
          </div>
        </section>
      </>
    );
  }
  function history(h: Row[]) {
    return h.length ? (
      h.map((r) => (
        <div className="entry" key={r.id}>
          <a href={"#Incidents/" + r.id}>
            {code(r.id)} · {r.title}
          </a>{" "}
          · {r.score}% similarity · {minutes(r.report.duration / 60)}
            {r.repeat && <small>Same service and failure signature</small>}
            {r.feedback && <small>Last recommendation rating · {r.feedback}</small>}
          <p>{r.report.cause}</p>
          {r.report.fix}
        </div>
      ))
    ) : (
      <Empty />
    );
  }
  function investigation() {
    if (!detail || detail.case.id !== id) return <p>Loading incident…</p>;
    const i = detail.case,
      a = detail.analysis,
      r = a?.result,
      e = r?.evidence;
    const analyze = write && !detail.lab && (
      <button
        className="primary"
        disabled={busy}
        onClick={() =>
          act("investigate/" + id, {}, () => msg("Investigation requested"))
        }
      >
        <Sparkles />
        {a ? "Analyze again" : "Run investigation"}
      </button>
    );
    return (
      <>
        <a href="#Incidents">Incidents / {code(id)}</a>
        <h1>
          {i.title}
          {detail.lab && <a href="#Services?lab=1">Back to Failure Lab</a>}
          {write && !detail.lab && (
            <button onClick={() => dialog("Update incident")}>
              Update incident
            </button>
          )}
        </h1>
        {tabs([
          "Overview",
          "Event Timeline",
          "AI Investigation",
          "Similar Incidents",
          "Remediation",
        ])}
        <section className="panel stack">
          {tab === "Overview" ? (
            <>
              <div className="row">
                <Tag value={i.status} />
                {i.severity} · {svc(i.service)} · {owner(i.owner)}
                {i.demo ? " · Sandbox" : ""}
              </div>
              <p>{i.description}</p>
              {detail.lab && (
                <>
                  <ProbeHistory lab={detail.lab} />
                  {!i.resolved && (
                    <button className="primary" onClick={() => select("Remediation")}>
                      Review recovery <ArrowRight />
                    </button>
                  )}
                </>
              )}
              <small>
                Created {stamp(i.created_at)} · Updated {stamp(i.updated_at)}{" "}
                {i.resolved && " · Resolved " + stamp(i.resolved)}
              </small>
              {detail.reports.map((p: Row) => (
                <div key={p.id}>
                  <h2>Postmortem</h2>
                  <p>{p.body}</p>
                </div>
              ))}
            </>
          ) : tab === "Event Timeline" ? (
            detail.timeline.map((t: Row) => (
              <div className="entry" key={t.id}>
                <small>{stamp(t.created_at)}</small>
                <p>{t.message}</p>
              </div>
            ))
          ) : tab === "Similar Incidents" ? (
            history(detail.similar)
          ) : !a ? (
            <>
              <p>{detail.lab ? "Preparing the HTTP investigation…" :
                "No completed investigation yet. Simulations run automatically."}</p>
              {analyze}
            </>
          ) : tab === "AI Investigation" ? (
            <>
              <h2>
                {a.source}
                {analyze}
              </h2>
              <small>{stamp(a.created_at)} · Snapshot at analysis time</small>
              <h3>Observed evidence</h3>
              <p>{e.symptoms}</p>
              <p>Dependencies · {e.dependencies || "None registered"}</p>
              {e.metrics.map((m: Row) => (
                <small key={m.id}>
                  {stamp(m.created_at)} · {m.status} · {m.latency} ms · Errors{" "}
                  {pct(m.errors)} · CPU {pct(m.cpu)} · Memory {pct(m.memory)}
                </small>
              ))}
              <h3>Hypotheses · {r.confidence} confidence (qualitative)</h3>
              {[
                ["Summary", r.summary],
                [
                  "Classification",
                  r.classification + " · Suggested " + r.suggested,
                ],
                ["Possible causes", r.causes.join(", ")],
                ["Components", r.components.join(", ")],
                ["Potential impact", r.impact],
                ["Missing information", r.missing.join(", ")],
                [
                  "Next steps",
                  r.recommendations.map((s: Row) => s.action).join(" → "),
                ],
              ].map(([k, v]) => (
                <div key={k}>
                  <b>{k}</b>
                  <p>{v}</p>
                </div>
              ))}
              <h3>Historical sources</h3>
              {history(e.history)}
            </>
          ) : (
            <>
              <h2>{a.source}</h2>
              {detail.steps.map((s: Row, j: number) => (
                <div key={s.id} className="entry stack">
                  <h3>
                    {j + 1}. {s.data.action}
                  </h3>
                  {Object.keys(s.data)
                    .slice(1)
                    .map((k) => (
                      <div className="capitalize-first" key={k}>
                        <b>{k}</b> · {s.data[k]}
                      </div>
                    ))}
                  {write && (
                    <div className="row">
                      {["Helpful", "Partial", "Incorrect", "Failed"].map(
                        (rating) => (
                          <button
                            key={rating}
                            disabled={busy}
                            onClick={() =>
                              act("recommendations/" + s.id, { rating })
                            }
                          >
                            {rating === "Failed"
                              ? "Log failed attempt"
                              : rating}
                          </button>
                        ),
                      )}
                      {!!i.demo && !i.resolved && (
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() =>
                            confirm(
                              detail.lab
                                ? "Remove the private HTTP fault and run two checks? The incident closes only if both pass."
                                : "Approve sandbox recovery and resolve this simulated incident? No external changes will be made.",
                            ) &&
                            act(
                              "recommendations/" + s.id,
                              { rating: "Approve sandbox" },
                              () => select("Overview"),
                            )
                          }
                        >
                          {detail.lab ? "Approve HTTP recovery" : "Approve sandbox recovery"}
                        </button>
                      )}
                    </div>
                  )}
                  <small>
                    {detail.feedback
                      .filter((f: Row) => f.recommendation === s.id)
                      .map((f: Row) => owner(f.actor) + " · " + f.rating)
                      .join(", ")}
                  </small>
                </div>
              ))}
              <h3>Historical sources</h3>
              {history(e.history)}
            </>
          )}
        </section>
      </>
    );
  }
  function monitoring() {
    return (
      <>
        <h1>
          Services
          <div className="row">
            {admin && (
              <button onClick={() => dialog("Register endpoint")}>
                Register endpoint
              </button>
            )}
            {write && scenarios.length > 0 && (
              <button
                className="primary"
                onClick={() => dialog("Simulate incident")}
              >
                Simulate incident
              </button>
            )}
          </div>
        </h1>
        {tabs(lab ? ["Overview", "Failure Lab", "Incident Radar"] : ["Overview", "Incident Radar"])}
        {tab === "Failure Lab" && lab ? (
          <FailureLab lab={lab} busy={busy} measure={(mode) => act("lab", { mode })} />
        ) : tab !== "Incident Radar" ? (
          <section className="panel scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Service",
                    "Status",
                    "Uptime",
                    "Latency",
                    "Errors",
                    "CPU",
                    "Memory",
                    "Last check",
                    "Incidents",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {services.map((s) => {
                  let m = s.samples[0];
                  return (
                    <tr key={s.id}>
                      <td>
                        {s.name}
                        <small>{lab?.service === s.id ? "HTTP lab" : s.url ? "HTTP" : "Simulated"}</small>
                      </td>
                      <td>
                        <Tag value={m?.status || "Pending"} />
                      </td>
                      <td>{pct(uptime(s.samples))}</td>
                      <td>{m ? m.latency + " ms" : "—"}</td>
                      {["errors", "cpu", "memory"].map((k) => (
                        <td key={k}>{pct(m?.[k])}</td>
                      ))}
                      <td>{m ? stamp(m.created_at) : "—"}</td>
                      <td>
                        <button
                          onClick={() => {
                            location.hash = "Incidents?service=" + s.id;
                          }}
                        >
                          {list.filter((i) => i.service === s.id).length}{" "}
                          incidents
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!services.length && <Empty />}
          </section>
        ) : (
          <>
            <p>
              Warning signals from the last 24 hours. Rising values or outliers
              above 60% of a threshold merit investigation.
            </p>
            {alerts.length ? (
              alerts.map((a) => (
                <section key={a.id} className="panel stack">
                  <h2>
                    {svc(a.service)} · {a.pattern}
                    <Radio />
                  </h2>
                  <small>{stamp(a.created_at)}</small>
                  {a.evidence}
                  <p>{a.action}</p>
                  {history(a.history)}
                </section>
              ))
            ) : (
              <Empty />
            )}
          </>
        )}
      </>
    );
  }
  function analytics() {
    let from = today - (days - 1) * day,
      items = list.filter((i) => i.created_at >= from),
      resolved = items.filter((i) => i.resolved),
      detected = items.filter((i) => i.signature && i.started),
      steps = state!.recommendations.filter((r) => r.created_at >= from),
      actions = state!.actions.filter((r) => r.created_at >= from),
      success = actions.filter((a) => a.outcome !== "Failed");
    let stats = [
      [
        "MTTD",
        minutes(mean(detected.map((i) => (i.created_at - i.started) / 60))),
      ],
      ["MTTR", minutes(mean(resolved.map(duration)))],
      ["Incidents", items.length],
      [
        "Recurrence",
        pct(
          percent(
            items.filter((i) =>
              list.some(
                (j) =>
                  j.id < i.id && j.service === i.service && j.title === i.title,
              ),
            ).length,
            items.length,
          ),
        ),
      ],
      [
        "Sandbox acceptance",
        pct(
          percent(
            steps.filter((r) => success.some((s) => s.recommendation === r.id))
              .length,
            steps.length,
          ),
        ),
      ],
      ["Action success", pct(percent(success.length, actions.length))],
      ["Resolution rate", pct(percent(resolved.length, items.length))],
    ];
    let reliability = services
      .map((s) => ({
        name: s.name,
        total: items.filter((i) => i.service === s.id).length,
        uptime: pct(uptime(s.samples.filter((m: Row) => m.created_at >= from))),
      }))
      .sort((a, b) => b.total - a.total);
    let timeline = trend(list, days, now);
    function download() {
      let a = document.createElement("a");
      a.href =
        "data:text/csv;charset=utf-8," +
        encodeURIComponent(
          [
            ...stats,
            ["Service", "Incidents", "Uptime"],
            ...reliability.map((r) => Object.values(r)),
            ["Day", "Resolved", "Created"],
            ...timeline.map((t) => Object.values(t)),
          ]
            .map((row) =>
              row
                .map(
                  (v) =>
                    '"' +
                    String(v)
                      .replace(/^[=+@-]/, "'$&")
                      .replaceAll('"', '""') +
                    '"',
                )
                .join(","),
            )
            .join("\n"),
        );
      a.download = "ResolveOps.csv";
      a.click();
    }
    return (
      <>
        <h1>
          Analytics
          <div className="row">
            {range}
            <button onClick={download}>Export CSV</button>
          </div>
        </h1>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {stats.map(([k, v]) => (
            <div className="panel" key={k}>
              {k}
              <h1>{v}</h1>
            </div>
          ))}
        </div>
        <div className="split">
          <section className="panel">
            <h2>Incident frequency</h2>
            <Chart data={timeline} bars />
          </section>
          <section className="panel">
            <h2>Severity</h2>
            <Ring
              values={levels.map(
                (l) => items.filter((i) => i.severity === l).length,
              )}
              center={String(items.length)}
              labels={levels}
            />
          </section>
        </div>
        <section className="panel">
          <h2>Service reliability</h2>
          {reliability.map((r) => (
            <div className="entry" key={r.name}>
              {r.name} · {r.total} incidents · {r.uptime} uptime
            </div>
          ))}
        </section>
      </>
    );
  }
  function knowledge() {
    return (
      <>
        <h1>
          Knowledge Base
          {write && (
            <button
              className="primary"
              onClick={() => {
                edit({});
                dialog("Article");
              }}
            >
              New article
            </button>
          )}
        </h1>
        <div className="row">
          {find}
          <label>
            <input
              type="checkbox"
              checked={semantic}
              onChange={() => mode(!semantic)}
            />{" "}
            Semantic search
          </label>
          {dropdown("Status", ["Draft", "Reviewed", "Archived"])}
        </div>
        {library && (
          <>
            <section className="panel">
              <h2>Articles</h2>
              {library.articles
                .filter((a: Row) =>
                  filters.Status
                    ? a.status === filters.Status
                    : a.status !== "Archived",
                )
                .map((a: Row) => (
                  <div key={a.id} className="entry">
                    <h3>{a.title}</h3>
                    <small>
                      {a.kind} · {a.status} · {owner(a.author)}
                    </small>
                    <p>{a.body}</p>
                    {write && (
                      <button
                        onClick={() => {
                          edit(a);
                          dialog("Article");
                        }}
                      >
                        Edit or review
                      </button>
                    )}
                  </div>
                ))}
              {!library.articles.length && <Empty />}
            </section>
            <section className="panel">
              <h2>Incident postmortems</h2>
              {library.history.map((h: Row) => (
                <details key={h.report.id} className="entry">
                  <summary>
                    {code(h.id)} · {h.report.body.split("\n")[0]}
                  </summary>
                  <p>{h.report.body}</p>
                  <a href={"#Incidents/" + h.id}>Investigate</a>
                </details>
              ))}
              {!library.history.length && <Empty />}
            </section>
          </>
        )}
      </>
    );
  }
  function preferences() {
    return (
      <>
        <h1>Settings</h1>
        <div className="grid md:grid-cols-2 gap-5 items-start">
          <form className="panel" onSubmit={form("profile")}>
            <h2>My account</h2>
            <p>
              {user.email} · {roles[user.role]}
            </p>
            {field("name", "Display name", user.name)}
            {field("theme", "Theme", user.theme, ["Light", "Dark"])}
            <label>
              <input
                name="notify"
                type="checkbox"
                defaultChecked={!!user.notify}
              />{" "}
              Incident notifications
            </label>
            {field(
              "currentPassword",
              "Current password",
              "",
              undefined,
              "password",
              false,
            )}
            {field(
              "password",
              "New password (optional)",
              "",
              undefined,
              "password",
              false,
            )}
            {save}
          </form>
          {admin && (
            <>
              <form className="panel" onSubmit={form("settings")}>
                <h2>AI & monitoring</h2>
                {field("provider", "Provider", settings.provider, [
                  "Rules",
                  "Ollama",
                  "OpenAI",
                ])}
                {field("model", "Model", settings.model)}
                {Object.keys(settings)
                  .slice(2)
                  .map((k) =>
                    field(
                      k,
                      k +
                        (["interval", "cooldown"].includes(k)
                          ? " (seconds)"
                          : k === "latency"
                            ? " (ms)"
                            : " (%)"),
                      settings[k],
                      undefined,
                      "number",
                    ),
                  )}
                {save}
              </form>
              <section className="panel stack">
                <h2>Team</h2>
                {team.map((t) => (
                  <div key={t.id}>
                    {t.email} · {roles[t.role]}
                  </div>
                ))}
                <button onClick={() => dialog("Manage user")}>
                  Manage user
                </button>
              </section>
              {!!scenarios.length && (
                <section className="panel stack">
                  <h2>Demo data</h2>
                  <p>
                    Replace simulated incidents and metrics with a healthy
                    baseline and six historical cases.
                  </p>
                  <button
                    onClick={() =>
                      confirm(
                        "Reset all demo incidents, history and metrics?",
                      ) && act("reset")
                    }
                  >
                    Reset demo
                  </button>
                </section>
              )}
            </>
          )}
        </div>
      </>
    );
  }

  function content() {
    let i = modal === "Update incident" ? detail?.case : {};
    if (modal === "Search")
      return (
        <div className="stack">
          <input
            autoFocus
            placeholder="Search incidents, services and pages"
            value={search}
            onChange={(e) => query(e.target.value)}
          />
          {nav
            .filter((l) => match(l, search))
            .map((l) => (
              <a key={l} href={"#" + l} onClick={() => show("")}>
                {l}
              </a>
            ))}
          {list
            .filter((i) =>
              match(code(i.id) + " " + i.title + " " + svc(i.service), search),
            )
            .slice(0, 10)
            .map((i) => (
              <a
                href={"#Incidents/" + i.id}
                onClick={() => show("")}
                key={i.id}
              >
                {code(i.id)} · {i.title} · {svc(i.service)}
              </a>
            ))}
        </div>
      );
    if (modal === "Notifications")
      return notifications.length ? (
        notifications.map((n) => (
          <a
            key={n.id}
            className="entry"
            onClick={() => show("")}
            href={"#Incidents/" + n.incident}
          >
            {n.message}
            <small>{stamp(n.created_at)}</small>
          </a>
        ))
      ) : (
        <Empty />
      );
    if (modal === "Simulate incident")
      return (
        <div className="stack">
          {lab && (
            <a href="#Services?lab=1" onClick={() => { show(""); select("Failure Lab"); }}>
              <Radio /> Open the live HTTP Failure Lab <ArrowRight />
            </a>
          )}
          <p>
            Sandbox only. Choose a failure to inject into simulated service
            metrics.
          </p>
          {scenarios.map((s, j) => (
            <button
              key={s}
              disabled={busy}
              onClick={() => act("simulate/" + j, {}, go)}
            >
              {s}
              <ChevronRight />
            </button>
          ))}
        </div>
      );
    if (modal === "Register endpoint")
      return (
        <form onSubmit={form("services")}>
          {field("name", "Service name")}
          {field(
            "url",
            "Health URL (allowlisted hosts only)",
            "",
            undefined,
            "url",
          )}
          {field("dependencies", "Dependencies", "", undefined, "text", false)}
          {save}
        </form>
      );
    if (modal === "Manage user")
      return (
        <form onSubmit={form("users")}>
          <p>
            Use an existing email to change its role. Name and password apply to
            new users only.
          </p>
          {field("email", "Email", "", undefined, "email")}
          {field("name", "Name", "", undefined, "text", false)}
          {field(
            "role",
            "Role",
            3,
            roles.map((name, id) => ({ name, id })).slice(1),
          )}
          {field(
            "password",
            "Initial password",
            "",
            undefined,
            "password",
            false,
          )}
          {save}
        </form>
      );
    if (modal === "Article")
      return (
        <form
          onSubmit={form("articles" + (article.id ? "/" + article.id : ""))}
        >
          {field("title", "Title", article.title)}
          {field("kind", "Category", article.kind, [
            "Playbook",
            "Guide",
            "Procedure",
          ])}
          {field("body", "Content", article.body, undefined, "textarea")}
          {field("status", "Status", article.status, [
            "Draft",
            "Reviewed",
            "Archived",
          ])}
          {save}
        </form>
      );
    return (
      <form onSubmit={form("incidents" + (i.id ? "/" + i.id : ""), go)}>
        {field("title", "Incident name", i.title)}
        {field(
          "description",
          "Description",
          i.description,
          undefined,
          "textarea",
        )}
        {field(
          "service",
          "Affected service",
          i.service,
          i.demo ? services.filter((s) => s.id === i.service) : services,
        )}
        {field(
          "severity",
          "Severity",
          i.severity || "P2",
          levels.map((id, j) => ({
            id,
            name: id + " — " + ["Critical", "High", "Medium", "Low"][j],
          })),
        )}
        {field(
          "owner",
          "Assigned engineer",
          i.owner,
          [{ id: "", name: "Unassigned" }, ...team.filter((u) => u.role !== 3)],
          "text",
          false,
        )}
        {field(
          "log",
          "Add log excerpt (optional)",
          "",
          undefined,
          "textarea",
          false,
        )}
        {i.id && (
          <>
            {field("status", "Status", i.status, statuses)}
            {!i.resolved && (
              <>
                {field(
                  "cause",
                  "Verified cause (required to resolve)",
                  "",
                  undefined,
                  "text",
                  false,
                )}
                {field(
                  "fix",
                  "Verified fix (required to resolve)",
                  "",
                  undefined,
                  "text",
                  false,
                )}
              </>
            )}
          </>
        )}
        {save}
      </form>
    );
  }
  let status = counts[2]
    ? "Service outage"
    : counts[1]
      ? "Partial degradation"
      : counts[0]
        ? "All systems operational"
        : "Awaiting checks";
  return (
    <div className={fold ? "fold" : ""}>
      {fold && (
        <button
          className="veil"
          aria-label="Close sidebar"
          onClick={() => toggle(false)}
        />
      )}
      <aside>
        <Logo />
        {nav.map((label, j) => {
          let Icon = icons[j];
          return (
            <a
              href={"#" + label}
              key={label}
              className={area === label ? "active" : ""}
              onClick={() => toggle(false)}
            >
              <Icon />
              {label}
            </a>
          );
        })}
        <footer>
          <small>System status</small>
          <span>
            <i
              style={{
                background: online
                  ? colors[counts[2] ? 2 : counts[1] ? 1 : 0]
                  : "#9399b5",
              }}
            />
            {online ? status : "Reconnecting…"}
          </span>
        </footer>
      </aside>
      <main>
        <header>
          <button
            className="hamb"
            aria-label="Toggle navigation"
            onClick={() => toggle(!fold)}
          >
            <Menu />
          </button>
          <button className="search" onClick={() => dialog("Search")}>
            <Search />
            <span>Search incidents, services…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="bell"
            aria-label="Notifications"
            onClick={() => dialog("Notifications")}
          >
            <Bell />
            {!!notifications.length && <i />}
          </button>
          <button
            className="user"
            onClick={() => setMenu(menu ? "" : "account")}
          >
            <b>{(user.name.trim().includes(" ")
              ? user.name.trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join("")
              : user.name.slice(0, 2)).toUpperCase()}</b>
            <span>
              {user.name}
              <small>{roles[user.role]}</small>
            </span>
            <ChevronDown />
          </button>
          {menu && (
            <div className="panel account">
              <a onClick={() => setMenu("")} href="#Settings">
                Account settings
              </a>
              {!user.sandbox && (
                <button onClick={() => act("logout")}>
                  <LogOut />
                  Sign out
                </button>
              )}
            </div>
          )}
        </header>
        <article>
          {area === "Walkthrough" && lab ? <Walkthrough {...tools} lab={lab} />
            : area === "Logs" && write ? <>
              <h1>Log analysis <a href="#Dashboard">Dashboard</a></h1>
              <LogDesk {...tools} />
            </> : id
            ? investigation()
            : [
                dashboard,
                incidents,
                monitoring,
                analytics,
                knowledge,
                preferences,
              ][Math.max(0, nav.indexOf(area))]()}
        </article>
      </main>
      {modal && (
        <Dialog title={modal} close={() => show("")}>
          {content()}
        </Dialog>
      )}
      {notice}
    </div>
  );
}
