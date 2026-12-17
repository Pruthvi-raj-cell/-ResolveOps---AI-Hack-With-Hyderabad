import { test, expect } from "@playwright/test";
test("judges work independently through recovery", async ({ browser }) => {
  test.skip(!process.env.JUDGE_URL);
  const a = await browser.newPage(),
    b = await browser.newPage();
  let updates = 0;
  a.on("websocket", (ws) =>
    ws.on("framereceived", (f) => {
      if (f.payload === "refresh") updates++;
    }),
  );
  for (const p of [a, b]) {
    await p.goto(process.env.JUDGE_URL!, { timeout: 90000 });
    await expect(p.getByText("Open Incidents", { exact: true })).toBeVisible();
    await expect(p.getByText("Open dashboard", { exact: true })).toHaveCount(0);
    await expect(p.getByLabel("Password")).toHaveCount(0);
  }
  const state = async (p: typeof a) =>
    (await p.request.get(new URL("/api/v1/state", p.url()).href)).json();
  const initial = await state(b);
  expect(initial.user.role).toBe(2);
  await a.getByText("Simulate incident", { exact: true }).click();
  await a.getByRole("button", { name: "Memory leak" }).click();
  await a.getByRole("button", { name: "AI Investigation" }).click();
  await expect(a.getByText("Observed evidence")).toBeVisible();
  expect((await state(a)).incidents.length).toBe(initial.incidents.length + 1);
  await a.reload();
  await expect(a.getByRole("button", { name: "Remediation" })).toBeVisible();
  expect((await state(a)).incidents.length).toBe(initial.incidents.length + 1);
  expect((await state(b)).incidents.length).toBe(initial.incidents.length);
  await a.getByRole("button", { name: "Remediation" }).click();
  a.once("dialog", (d) => d.accept());
  await a.getByText("Approve sandbox recovery").first().click();
  await expect(a.getByText("Postmortem", { exact: true })).toBeVisible();
  expect((await state(b)).actions.length).toBe(initial.actions.length);
  expect(updates).toBeGreaterThan(0);
  await a.close();
  await b.close();
});
