import { test, expect } from "@playwright/test";

// All tests run against the fixture experiment (status "completed", 4 organisms).
// They exercise the control-plane UI and read paths only — never starting or
// killing anything, so they are deterministic and run no organism code.

test("dashboard shows the completed experiment and its metrics", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Command Center" })).toBeVisible();
  // sidebar status badge
  await expect(page.getByText("Completed").first()).toBeVisible();
  // a completed experiment offers Resume, and Kill is enabled
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Kill / Reset…" })).toBeEnabled();
  await expect(page.getByText("Population").first()).toBeVisible();
});

test("top nav routes to each page", async ({ page }) => {
  await page.goto("/");
  const routes: [string, string][] = [
    ["Tree", "Family Tree"],
    ["Organisms", "Organisms"],
    ["Stats", "Global Statistics"],
    ["System", "System Monitor"],
    ["Settings", "Settings"],
    ["Logs", "Event Log"],
    ["Dashboard", "Command Center"],
  ];
  for (const [link, heading] of routes) {
    await page.getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
});

test("organism table opens the detail drawer and shows read-only source", async ({ page }) => {
  await page.goto("/organisms");
  await expect(page.getByRole("heading", { name: "Organisms" })).toBeVisible();
  await page.getByRole("cell", { name: "seed", exact: true }).click();
  // drawer tabs appear; open Source
  await page.getByRole("button", { name: "source", exact: true }).click();
  await expect(page.getByText("#!/usr/bin/perl")).toBeVisible();
  // a Download link exists; no editable textarea (read-only)
  await expect(page.getByRole("link", { name: "Download" })).toBeVisible();
  await expect(page.locator("textarea")).toHaveCount(0);
});

test("source tab diffs against the seed by default and offers a tree picker", async ({ page }) => {
  await page.goto("/organisms");
  await page.getByRole("cell", { name: "child-000001", exact: true }).click();
  await page.getByRole("button", { name: "source", exact: true }).click();

  // diff controls present; defaults to diffing against the seed
  await expect(page.getByText("Diff vs:")).toBeVisible();
  // the changed lines from the fixture (seed "my $x = 1;" -> child "# mutant")
  await expect(page.getByText("# mutant")).toBeVisible();
  await expect(page.getByText("my $x = 1;")).toBeVisible();

  // the tree picker opens
  await page.getByRole("button", { name: /pick from tree/ }).click();
  await expect(page.getByText("pick a viable organism")).toBeVisible();
});

test("family tree renders nodes", async ({ page }) => {
  await page.goto("/tree");
  await expect(page.getByRole("heading", { name: "Family Tree" })).toBeVisible();
  await expect(page.locator("svg circle").first()).toBeVisible();
});

test("kill dialog enforces typing KILL", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Kill / Reset…" }).click();
  const confirm = page.getByRole("button", { name: "Kill experiment" });
  await expect(confirm).toBeDisabled();
  await page.getByPlaceholder("KILL").fill("KILL");
  await expect(confirm).toBeEnabled();
  await page.getByRole("button", { name: "Cancel" }).click(); // do not destroy the fixture
});

test("settings exposes editable config when the experiment is stopped", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByText("Mutation rate (per char)")).toBeVisible();
});
