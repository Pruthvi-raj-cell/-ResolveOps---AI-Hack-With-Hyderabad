import { test, expect } from "@playwright/test";

test("HTTP fault stays private and recovery requires approval", async ({ browser }) => {
  const first = await browser.newPage();
  const second = await browser.newPage();
  for (const page of [first, second]) {
    await page.goto(process.env.JUDGE_URL || "/", { timeout: 90000 });
    await page.getByRole("link", { name: "Services", exact: true }).click();
    await page.getByRole("button", { name: "Failure Lab" }).click();
    await expect(page.getByText("Real-time Failure Lab")).toBeVisible();
  }
  const click = (name: string) =>
    first.getByRole("button", { name, exact: true }).click();
  await click("Measure baseline");
  await expect(first.getByText("HTTP 200", { exact: true })).toBeVisible();
  await click("Return HTTP 503");
  await expect(first.getByText("HTTP 503", { exact: true })).toBeVisible();
  await expect(first.getByRole("button", { name: "Inject 1.2 s delay" })).toBeDisabled();
  await second.getByRole("button", { name: "Measure baseline" }).click();
  await expect(second.getByText("HTTP 200", { exact: true })).toBeVisible();
  await expect(second.getByText("HTTP 503", { exact: true })).toHaveCount(0);
  await click("Check again");
  await expect(first.getByText("Recheck", { exact: true })).toBeVisible();
  await first.getByRole("link", { name: "Investigate incident" }).click();
  await click("Review recovery");
  first.once("dialog", (d) => d.dismiss());
  await click("Approve HTTP recovery");
  await click("Overview");
  await expect(first.getByText("Open", { exact: true })).toBeVisible();
  await expect(first.getByText("Postmortem", { exact: true })).toHaveCount(0);
  await click("Review recovery");
  first.once("dialog", (d) => d.accept());
  await click("Approve HTTP recovery");
  await expect(first.getByText("Postmortem", { exact: true })).toBeVisible();
  for (const phase of ["Recovery 1", "Recovery 2"]) {
    await expect(first.getByRole("listitem").filter({ hasText: phase })).toContainText("HTTP 200");
  }
  await first.getByRole("link", { name: "Back to Failure Lab" }).click();
  await expect(first.getByRole("button", { name: "Inject 1.2 s delay" })).toBeEnabled();
  await first.close();
  await second.close();
});
