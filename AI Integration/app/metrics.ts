export type Row = Record<string, any>;
export const day = 86400;
export function mean(ns: number[]) {
  return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : null;
}
export function percent(a: number, b: number) {
  return b ? +((100 * a) / b).toFixed(2) : null;
}
export function uptime(ms: Row[]) {
  return percent(ms.filter((m) => m.status != "Outage").length, ms.length);
}
export function duration(i: Row) {
  return (i.resolved - i.created_at) / 60;
}
export function minutes(n: number | null) {
  return n == null ? "—" : Math.round(n) + "m";
}
export function start(time: number) {
  let d = new Date(time * 1000);
  return d.setHours(0, 0, 0, 0) / 1000;
}
export function trend(data: Row[], days: number, now: number) {
  return Array.from({ length: days }, (_, j) => {
    const from = start(now) - (days - 1 - j) * day;
    return {
      date: new Date(from * 1000).toLocaleDateString(
        "en-US",
        days == 7 ? { weekday: "short" } : { month: "short", day: "numeric" },
      ),
      Resolved: data.filter(
        (i) => i.resolved >= from && i.resolved < from + day,
      ).length,
      Created: data.filter(
        (i) => i.created_at >= from && i.created_at < from + day,
      ).length,
    };
  });
}
