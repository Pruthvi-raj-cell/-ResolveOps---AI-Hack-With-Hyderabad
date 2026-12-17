import { it, expect } from "vitest";
import { mean, percent, uptime, trend, duration } from "./metrics";
it("handles empty denominators", () => {
  expect(mean([])).toBeNull();
  expect(percent(1, 0)).toBeNull();
  expect(uptime([])).toBeNull();
});
it("counts activity and durations", () => {
  const i = { created_at: 1700000000, resolved: 1700000600 };
  expect(duration(i)).toBe(10);
  expect(trend([i], 7, i.resolved).at(-1)?.Resolved).toBe(1);
  expect(uptime([{ status: "Operational" }, { status: "Outage" }])).toBe(50);
});
