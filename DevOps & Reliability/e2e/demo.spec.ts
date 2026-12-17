import { test, expect } from "@playwright/test";
test("operations dashboard and sandbox lifecycle", async ({ page: p }) => {
  const errors: string[] = [];
  let updates = 0;
  p.on("websocket", (ws) =>
    ws.on("framereceived", (f) => {
      if (f.payload === "refresh") updates++;
    }),
  );
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  await p.goto("/");
  await expect(p.getByLabel("Password")).toHaveCount(0);
  await expect(p.getByText("Open Incidents", { exact: true })).toBeVisible();
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1440, 950],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(500);
    await p.screenshot({
      path: "test-results/layout" + width + ".png",
      fullPage: true,
    });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  const nav = (name: string) =>
    p.getByRole("link", { name, exact: true }).first().click();
  await nav("Services");
  await click("Simulate incident");
  await click("Database connection pool exhaustion");
  await click("AI Investigation");
  await expect(p.getByText("Observed evidence")).toBeVisible();
  await click("Similar Incidents");
  await expect(p.getByText(/% similarity/).first()).toBeVisible();
  await click("Remediation");
  p.once("dialog", (d) => d.accept());
  await p.getByText("Approve sandbox recovery").first().click();
  await expect(p.getByText("Postmortem", { exact: true })).toBeVisible();
  for (const name of [
    "Analytics",
    "Knowledge Base",
    "Settings",
    "Incidents",
    "Dashboard",
  ]) {
    await nav(name);
    await expect(p.locator("article h1").first()).toContainText(
      name === "Dashboard" ? "Good" : name,
    );
  }
  expect(errors).toEqual([]);
  expect(updates).toBeGreaterThan(0);
});
