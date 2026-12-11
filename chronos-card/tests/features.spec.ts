// Behaviour of the card against the fake backend: what the user sees and
// which API calls a click produces. Playwright locators pierce shadow DOM.
import { expect, test } from "@playwright/test";

/** Overview card by schedule name: the grid order depends on the groups. */
const card = (page, name: string) => page.locator("chronos-overview .sched-card").filter({ hasText: name });
const S1 = "Irrigazione mattina zona 1", S2 = "Luci sera con presenza simulata", S3 = "Riscaldamento soggiorno inverno";

async function mount(page, screen: string) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => typeof (window as any).__mount === "function");
  const m = await page.evaluate(() => (window as any).__mount({ host: "card" }));
  expect(m.error).toBe("");
  await page.evaluate((s) => (window as any).__open(s), screen);
}

test("the editor flags a device shared with another schedule", async ({ page }) => {
  await mount(page, "editor");
  const box = page.locator("chronos-editor [data-conflicts]");
  await expect(box).toHaveAttribute("data-conflicts", "1");
  await expect(box).toContainText("Irrigazione zona 1 bis");
  await expect(box).toContainText("Valvola giardino 1");
});

test("the overview shows conflicts and pauses, and pause buttons call the API", async ({ page }) => {
  await mount(page, "overview");
  await expect(card(page, S1)).toContainText("Conflitti: 1");
  await expect(card(page, S2)).toContainText("In pausa fino a");
  await expect(card(page, S3)).not.toContainText("In pausa");

  // Resume s2 straight from its card.
  await card(page, S2).locator('button[data-action="pause"]').click();
  await expect(card(page, S2)).not.toContainText("In pausa fino a");
  const log = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/schedules/pause"));
  expect(log).toEqual([{ type: "chronos/schedules/pause", schedule_id: "s2", until: null }]);

  // Skip today on s1 through the modal.
  await card(page, S1).locator('button[data-action="pause"]').click();
  const modal = page.locator("chronos-pause-modal");
  await expect(modal).toContainText("Metti in pausa Irrigazione mattina zona 1");
  await modal.locator('button[data-preset="skip_today"]').click();
  await expect(modal).toHaveCount(0);
  await expect(card(page, S1)).toContainText("In pausa fino a");
  const last = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/schedules/pause").pop());
  expect(last.schedule_id).toBe("s1");
  expect(last.until).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00$/);
});

test("the editor pause button resumes a paused schedule", async ({ page }) => {
  await mount(page, "editor");
  await page.evaluate(() => (window as any).__card.selectSchedule("s2", "editor"));
  const btn = page.locator('chronos-editor button[data-action="pause"]');
  await expect(btn).toContainText("Riprendi");
  await btn.click();
  await expect(btn).toContainText("Pausa");
});

test("the mode selector switches the mode and idles the schedules of other modes", async ({ page }) => {
  await mount(page, "overview");
  await expect(card(page, S2).locator('[data-role="idle"]')).toContainText("Ferma in Casa");
  await page.locator('chronos-overview [data-role="mode"] button[data-mode="away"]').click();
  await expect(page.locator('chronos-overview [data-role="mode"] button[data-mode="away"]')).toHaveAttribute("data-active", "true");
  await expect(card(page, S2).locator('[data-role="idle"]')).toHaveCount(0);
  const log = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/mode/set"));
  expect(log).toEqual([{ type: "chronos/mode/set", mode: "away" }]);
});

test("the editor offers to limit a presence block to Away", async ({ page }) => {
  await mount(page, "editor");
  await page.evaluate(() => (window as any).__card.selectSchedule("s2", "editor"));
  const modes = page.locator('chronos-editor [data-role="modes"]');
  await expect(modes.locator('button[data-mode="away"]')).toHaveAttribute("data-active", "true");
  await expect(modes.locator('button[data-mode="home"]')).toHaveAttribute("data-active", "false");
  // s1 is unrestricted: all three active, and the presence hint is not shown.
  await page.evaluate(() => (window as any).__card.selectSchedule("s1", "editor"));
  await expect(page.locator('chronos-editor [data-role="modes"] button[data-active="true"]')).toHaveCount(3);
});

test("a rule can compare an on/off entity to one of its states", async ({ page }) => {
  await mount(page, "weatherRule");
  const rule = page.locator("chronos-weather-rule");
  const sensorSelect = rule.locator("select").filter({ has: page.locator('option[value="binary_sensor.workday_sensor"]') }).first();
  await sensorSelect.selectOption("binary_sensor.workday_sensor");
  const value = rule.locator('select[data-role="state-value"]').first();
  await expect(value).toHaveCount(1);
  await expect(value.locator("option")).toHaveText(["on", "off"]);
  await expect(rule).toContainText("Giorno lavorativo");
});

test("the legacy navigation inside the panel offers the HA menu on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.waitForFunction(() => typeof (window as any).__mount === "function");
  const m = await page.evaluate(() => (window as any).__mount({ host: "panel", narrow: true, settings: { nav_style: "sidebar" } }));
  expect(m.error).toBe("");
  await page.evaluate(() => { (window as any).__menu = 0; document.addEventListener("hass-toggle-menu", () => { (window as any).__menu++; }); });
  const btn = page.locator('chronos-card .topbar button[data-role="ha-menu"]');
  await expect(btn).toHaveCount(1);
  await btn.click();
  expect(await page.evaluate(() => (window as any).__menu)).toBe(1);
});

test("the map source is selectable and a custom template gets its own field", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => typeof (window as any).__mount === "function");
  const m = await page.evaluate(() => (window as any).__mount({ host: "card", settings: { live_map: true } }));
  expect(m.error).toBe("");
  await page.evaluate(() => (window as any).__open("settings"));
  const select = page.locator('chronos-settings-screen select[data-role="map-source"]');
  await expect(select).toHaveCount(1);
  await expect(select.locator("option")).toHaveCount(4);
  await expect(select).toHaveValue("esri");
  await select.selectOption("custom");
  const url = page.locator('chronos-settings-screen input[data-role="map-custom-url"]');
  await expect(url).toHaveCount(1);
  await url.fill("https://tiles.example.org/{z}/{x}/{y}.png");
  await url.press("Tab");
  const log = await page.evaluate(() => (window as any).__wsLog.filter((x) => x.type === "chronos/settings/update").map((x) => x.patch));
  expect(log[0]).toEqual({ map_source: "custom" });
  expect(log[log.length - 1]).toEqual({ map_custom_url: "https://tiles.example.org/{z}/{x}/{y}.png" });
});

test("the overview groups schedules under collapsible headers and remembers the state", async ({ page }) => {
  await mount(page, "overview");
  const heads = page.locator("chronos-overview .group-head");
  await expect(heads).toHaveText([/Giardino/, /Riscaldamento/, /Senza gruppo/]);
  await expect(heads.nth(0).locator(".tag")).toHaveText("2/2");
  await expect(page.locator("chronos-overview .sched-card")).toHaveCount(5);
  await heads.nth(0).click();
  await expect(heads.nth(0)).toHaveAttribute("data-collapsed", "true");
  await expect(page.locator("chronos-overview .sched-card")).toHaveCount(3);
  // A fresh mount on the same origin reads the collapsed state back.
  await page.evaluate(() => (window as any).__mount({ host: "card" }));
  await page.evaluate(() => (window as any).__open("overview"));
  await expect(page.locator("chronos-overview .group-head").nth(0)).toHaveAttribute("data-collapsed", "true");
  await page.locator("chronos-overview .group-head").nth(0).click();
  await expect(page.locator("chronos-overview .sched-card")).toHaveCount(5);
});

test("grouping by device type and flat layout follow the setting", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => typeof (window as any).__mount === "function");
  await page.evaluate(() => (window as any).__mount({ host: "card", settings: { overview_group_by: "type" } }));
  await page.evaluate(() => (window as any).__open("overview"));
  await expect(page.locator("chronos-overview .group-head")).toHaveText([/Luce/, /Presa/, /Termostato/]);
  await expect(page.locator('chronos-overview [data-key="light"] .sched-card')).toHaveCount(2);
  await page.evaluate(() => (window as any).__mount({ host: "card", settings: { overview_group_by: "none" } }));
  await page.evaluate(() => (window as any).__open("overview"));
  await expect(page.locator("chronos-overview .group-head")).toHaveCount(0);
  await expect(page.locator("chronos-overview .sched-card")).toHaveCount(5);
});

test("the week view filters by group and the editor offers the groups in use", async ({ page }) => {
  await mount(page, "week");
  await page.locator('chronos-week [data-role="group-filter"] button[data-group="Riscaldamento"]').click();
  const schedChip = (name: string) => page.locator("chronos-week .chip:not([data-group])").filter({ hasText: name });
  await expect(schedChip(S3).locator("svg")).toHaveCount(1, { timeout: 5000 });
  await expect(schedChip(S1).locator("svg")).toHaveCount(0);

  await page.evaluate(() => (window as any).__card.selectSchedule("s2", "editor"));
  const field = page.locator('chronos-editor [data-role="group"]');
  await expect(field.locator("button[data-group]")).toHaveText(["Giardino", "Riscaldamento"]);
  await field.locator('button[data-group="Giardino"]').click();
  expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s2").group)).toBe("Giardino");
  await expect(field.locator("button[data-group]")).toHaveText(["Riscaldamento"]);
});

test("a group has a colour, shown on its header, its tags and the week chips", async ({ page }) => {
  await mount(page, "overview");
  const giardino = page.locator('chronos-overview [data-role="group"][data-key="Giardino"] .group-head .group-dot');
  await expect(giardino).toHaveCSS("background-color", "rgb(67, 160, 71)");
  await expect(page.locator('chronos-overview [data-role="group"][data-key="Riscaldamento"] .group-head .group-dot')).toHaveCount(0);
  // Under its own header the card carries no tag; grouped by type it does.
  await expect(page.locator('chronos-overview [data-role="group-tag"]')).toHaveCount(0);
  await page.evaluate(() => (window as any).__mount({ host: "card", settings: { overview_group_by: "type" } }));
  await page.evaluate(() => (window as any).__open("overview"));
  const tag = card(page, S1).locator('[data-role="group-tag"]');
  await expect(tag).toHaveText(/Giardino/);
  await expect(tag).toHaveCSS("background-color", "rgb(67, 160, 71)");

  // The editor palette writes the colour to the settings.
  await page.evaluate(() => (window as any).__card.selectSchedule("s3", "editor"));
  const palette = page.locator('chronos-editor [data-role="group-color"]');
  await expect(palette.locator('.group-swatch[data-active="true"]')).toHaveAttribute("data-color", "");
  await palette.locator('.group-swatch[data-color="#1e88e5"]').click();
  await expect(palette.locator('.group-swatch[data-active="true"]')).toHaveAttribute("data-color", "#1e88e5");
  const last = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/settings/update").pop());
  expect(last.patch.group_colors).toEqual({ Giardino: "#43a047", Riscaldamento: "#1e88e5" });

  await page.evaluate(() => (window as any).__open("week"));
  await expect(page.locator('chronos-week [data-role="group-filter"] button[data-group="Riscaldamento"]')).toHaveCSS("background-color", "rgb(30, 136, 229)");
});

test("rules are no longer called weather rules, and the safety-off field is offered", async ({ page }) => {
  await mount(page, "overview");
  for (const screen of ["overview", "weatherRulesList", "editor"]) {
    await page.evaluate((s) => (window as any).__open(s), screen);
    const text = await page.locator("chronos-card").innerText();
    expect(text, screen).not.toMatch(/regol[ae] meteo/i);
  }
  await expect(page.locator("chronos-card .topnav")).toContainText("Regole");
  const field = page.locator('chronos-editor [data-role="manual-off"] input');
  await expect(field).toHaveValue("45");
  await field.fill("30");
  await field.dispatchEvent("change");
  expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s1").manual_off_min)).toBe(30);
});

test("schedules of different modes are not in conflict, and the warnings can be switched off", async ({ page }) => {
  await mount(page, "editor");
  // s2 (Away only) and s5 (Home only) drive the same light at the same
  // hours: no conflict, in either direction.
  await page.evaluate(() => (window as any).__card.selectSchedule("s5", "editor"));
  await expect(page.locator("chronos-editor [data-conflicts]")).toHaveCount(0);
  await page.evaluate(() => (window as any).__card.selectSchedule("s2", "editor"));
  await expect(page.locator("chronos-editor [data-conflicts]")).toHaveCount(0);

  // The check still fires when the modes do overlap: s1 and s4 both run in
  // every mode on the same valve.
  await page.evaluate(() => (window as any).__card.selectSchedule("s1", "editor"));
  await expect(page.locator("chronos-editor [data-conflicts]")).toHaveAttribute("data-conflicts", "1");

  // The setting hides what is left, in the editor and in the overview.
  await page.evaluate(() => (window as any).__mount({ host: "card", settings: { conflict_warnings: false } }));
  await page.evaluate(() => (window as any).__open("overview"));
  await expect(page.locator("chronos-overview .chip--conflict")).toHaveCount(0);
  await page.evaluate(() => (window as any).__card.selectSchedule("s1", "editor"));
  await expect(page.locator("chronos-editor [data-conflicts]")).toHaveCount(0);
});

test("the overlap warnings toggle lives in Settings", async ({ page }) => {
  await mount(page, "settings");
  const row = page.locator('chronos-settings-screen [data-role="conflict-warnings"]');
  await expect(row).toContainText("Avvisi di sovrapposizione");
  await expect(row.locator("input")).toBeChecked();
  await row.locator("label.switch").click();
  const last = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/settings/update").pop());
  expect(last.patch).toEqual({ conflict_warnings: false });
});

test("a schedule holding a device of another type says so, and that device is not a conflict", async ({ page }) => {
  await mount(page, "editor");
  // Reproduce what older wizards produced (issue #29 follow-up): the Smart
  // plug schedule s4 also holds the thermostat d3, which the enabled
  // thermostat schedule s3 drives at overlapping times.
  await page.evaluate(() => {
    const c = (window as any).__card;
    c.updateScheduleLocal("s3", { enabled: true });
    c.updateScheduleLocal("s4", { device_ids: ["d1", "d3"] });
    c.selectSchedule("s4", "editor");
  });
  const foreign = page.locator("chronos-editor [data-foreign]");
  await expect(foreign).toHaveAttribute("data-foreign", "1");
  await expect(foreign).toContainText("Termostato soggiorno");
  // The thermostat is not driven by s4, so the only conflict left is the
  // valve d1 it shares with s1.
  const box = page.locator("chronos-editor [data-conflicts]");
  await expect(box).toHaveAttribute("data-conflicts", "1");
  await expect(box).not.toContainText("Termostato");
});

test("the wizard locks the device type after the first pick", async ({ page }) => {
  await mount(page, "wizard");
  const wizard = page.locator("chronos-wizard");
  // Step 0 is the name / import step: move to the devices step.
  await page.evaluate(() => {
    const w = (window as any).__card.shadowRoot.querySelector("chronos-wizard");
    w._step = 1;
  });
  await expect(wizard.locator('[data-role="type-lock"]')).toHaveCount(0);
  await wizard.locator('.tile-pick[data-device="d1"]').click();
  await expect(wizard.locator('[data-role="type-lock"]')).toContainText("Presa");
  await expect(wizard.locator('.tile-pick[data-device="d3"]')).toBeDisabled();
  await expect(wizard.locator('.tile-pick[data-device="d2"]')).toBeDisabled();
  // Deselecting frees every type again.
  await wizard.locator('.tile-pick[data-device="d1"]').click();
  await expect(wizard.locator('.tile-pick[data-device="d3"]')).toBeEnabled();
});

test("modes are user-defined: rename, add, refuse duplicates, guard modes in use", async ({ page }) => {
  await mount(page, "settings");
  const box = page.locator('chronos-settings-screen [data-role="modes-settings"]');
  await expect(box.locator("[data-mode-row]")).toHaveCount(3);
  // The current mode (home) and a mode in use (away, by s2) cannot go.
  await expect(box.locator('[data-mode-row="home"] [data-action="delete-mode"]')).toBeDisabled();
  await expect(box.locator('[data-mode-row="away"] [data-action="delete-mode"]')).toBeDisabled();
  await expect(box.locator('[data-mode-row="holiday"] [data-action="delete-mode"]')).toBeEnabled();
  const updates = () => page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/settings/update"));

  const home = box.locator('[data-mode-row="home"] input');
  await home.fill("Estate");
  await home.dispatchEvent("change");
  await expect.poll(async () => (await updates()).length).toBe(1);
  expect((await updates())[0].patch.modes).toEqual([
    { id: "home", name: "Estate" }, { id: "away", name: "" }, { id: "holiday", name: "" },
  ]);

  await box.locator('[data-role="new-mode"]').fill("Natale");
  await box.locator('[data-action="add-mode"]').click();
  await expect.poll(async () => (await updates()).length).toBe(2);
  expect((await updates())[1].patch.modes.at(-1)).toEqual({ id: "natale", name: "Natale" });
  await expect(box.locator("[data-mode-row]")).toHaveCount(4);

  // A duplicate name is refused before reaching the backend.
  await box.locator('[data-role="new-mode"]').fill("estate");
  await box.locator('[data-action="add-mode"]').click();
  await expect(box.locator('[data-role="modes-error"]')).toBeVisible();
  expect((await updates()).length).toBe(2);

  // The overview selector and the editor chips follow the list.
  await page.evaluate(() => (window as any).__open("overview"));
  await expect(page.locator('chronos-overview [data-role="mode"] button')).toHaveText(["Estate", "Fuori", "Vacanza", "Natale"]);
  await page.evaluate(() => (window as any).__card.selectSchedule("s1", "editor"));
  await expect(page.locator('chronos-editor [data-role="modes"] button[data-active="true"]')).toHaveCount(4);
});

test.describe("server time zone", () => {
  // The device is in Tokyo, the Home Assistant server in New York.
  test.use({ timezoneId: "Asia/Tokyo" });

  test("the card follows the Home Assistant clock, not the device's (issue #32)", async ({ page }) => {
    // 02:00 UTC on Tuesday 20 October: 22:00 on Monday the 19th in New York,
    // 11:00 on Tuesday the 20th in Tokyo.
    await page.clock.setFixedTime(new Date("2026-10-20T02:00:00Z"));
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto("/");
    await page.waitForFunction(() => typeof (window as any).__mount === "function");
    const m = await page.evaluate(() => (window as any).__mount({ host: "card", timeZone: "America/New_York" }));
    expect(m.error).toBe("");
    await page.evaluate(() => (window as any).__open("overview"));

    const clock = page.locator("chronos-card .topnav__clock");
    await expect(clock).toContainText("22:00");
    await expect(clock).toContainText("New York");
    await expect(clock).toHaveAttribute("title", /America\/New_York/);

    // Today, on the server, is Monday.
    await page.evaluate(() => (window as any).__open("week"));
    await expect(page.locator("chronos-week .weekgrid__day").filter({ hasText: "OGGI" })).toContainText("Lun");

    // Skip today ends at the server's midnight (Tuesday the 20th), not at
    // Tokyo's (Wednesday the 21st).
    await page.evaluate(() => (window as any).__open("overview"));
    await card(page, S1).locator('button[data-action="pause"]').click();
    await page.locator('chronos-pause-modal button[data-preset="skip_today"]').click();
    const last = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/schedules/pause").pop());
    expect(last.until).toBe("2026-10-20T00:00:00");
  });

  test("with the same zone on both sides nothing extra is shown", async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => typeof (window as any).__mount === "function");
    await page.evaluate(() => (window as any).__mount({ host: "card", timeZone: "Asia/Tokyo" }));
    await page.evaluate(() => (window as any).__open("overview"));
    await expect(page.locator("chronos-card .topnav__zone")).toHaveCount(0);
  });
});

test.describe("single-date schedules (issue #33)", () => {
  test.beforeEach(async ({ page }) => {
    // Wednesday 21 October 2026, noon in Rome.
    await page.clock.setFixedTime(new Date("2026-10-21T10:00:00Z"));
  });

  test("the editor sets dates with their year and refuses a past one", async ({ page }) => {
    await mount(page, "editor");
    const once = page.locator('chronos-editor [data-role="once"]');
    await once.locator("label.switch").click();
    expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s1").once))
      .toEqual({ from: "2026-10-21", to: "2026-10-21" });
    await expect(page.locator('chronos-editor [data-role="once-chip"]')).toContainText("Solo 21/10");
    await expect(page.locator('chronos-editor [data-role="weekdays"]')).toHaveCSS("pointer-events", "none");

    // A later end date, then a start after it: the end follows the start.
    const to = once.locator('[data-role="once-to"]');
    await to.fill("2026-10-23");
    await to.dispatchEvent("change");
    await expect(page.locator('chronos-editor [data-role="once-chip"]')).toContainText("21/10 → 23/10");
    const from = once.locator('[data-role="once-from"]');
    await from.fill("2026-10-25");
    await from.dispatchEvent("change");
    expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s1").once))
      .toEqual({ from: "2026-10-25", to: "2026-10-25" });

    // A date already behind us cannot be saved.
    await page.evaluate(() => (window as any).__card.updateScheduleLocal("s1", { once: { from: "2026-10-01", to: "2026-10-02" } }));
    await expect(page.locator('chronos-editor [data-role="once-error"]')).toBeVisible();
    await page.locator('chronos-editor button[data-action="save"]').click();
    const saves = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/schedules/save").length);
    expect(saves).toBe(0);
  });

  test("the week shows it only on its dates, and the backend event switches it off", async ({ page }) => {
    await mount(page, "week");
    // Friday 23 October only: in the week of Wednesday the 21st, day index 4.
    await page.evaluate(async () => {
      const c = (window as any).__card;
      c._schedules = c._schedules.map((s) => (s.id === "s1" ? { ...s, once: { from: "2026-10-23", to: "2026-10-23" } } : s));
      c._savedSchedules = JSON.parse(JSON.stringify(c._schedules));
      await c.updateComplete;
    });
    const rows = page.locator("chronos-week .weekgrid__row");
    const dayWith = async (name: string) => {
      const out: number[] = [];
      const n = await rows.count();
      for (let i = 0; i < n; i++) if ((await rows.nth(i).innerText()).includes(name)) out.push(i);
      return out;
    };
    const hits = await dayWith("Irrigazione mattina zona 1");
    expect(hits.length).toBe(1);
    await expect(rows.nth(hits[0]).locator(".weekgrid__day")).toContainText("Ven");

    // The backend disables it after its last block: the card follows.
    await page.evaluate(() => (window as any).__eventSubs["chronos_schedule_finished"]({ data: { schedule_id: "s1", enabled: false } }));
    expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s1").enabled)).toBe(false);
  });
});

test("a thermostat block can send the HVAC mode with the temperature (issue #34)", async ({ page }) => {
  await mount(page, "editor");
  await page.evaluate(() => {
    const c = (window as any).__card;
    c.selectSchedule("s3", "editor");
  });
  // Select the first block of the thermostat schedule.
  await page.evaluate(() => {
    const ed = (window as any).__card.shadowRoot.querySelector("chronos-editor");
    ed._selectedBlockIdx = 0;
    ed.requestUpdate();
  });
  const sel = page.locator('chronos-editor select[data-extra="hvac_mode"]');
  await expect(sel).toHaveCount(1);
  await sel.selectOption("heat");
  expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s3").blocks[0].action.extras))
    .toEqual({ hvac_mode: "heat" });
  await sel.selectOption("");
  expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s3").blocks[0].action.extras))
    .toBeUndefined();
});

test("a skip rule can resume its block (issue #35)", async ({ page }) => {
  await mount(page, "weatherRule");
  const resume = page.locator('chronos-weather-rule [data-role="resume"]');
  await expect(resume.locator("input")).not.toBeChecked();
  await resume.locator("label.switch").click();
  await page.locator("chronos-weather-rule .builder-actions .btn--primary").click();
  const saved = await page.evaluate(() => (window as any).__wsLog.filter((m) => m.type === "chronos/rules/save").pop());
  expect(saved.rule.effect).toBe("skip");
  expect(saved.rule.resume).toBe(true);
});

test("settings expose the climate fan mode colors, defaulting to the eco and sleep colors", async ({ page }) => {
  await mount(page, "settings");
  const pickers = page.locator("chronos-settings-screen").locator('div:has(> .grid-2 .mono:text-is("auto")) input[type="color"]');
  await expect(pickers).toHaveCount(2);
  await expect(pickers.nth(0)).toHaveValue("#10b981");
  await expect(pickers.nth(1)).toHaveValue("#6366f1");
});

test("a thermostat block offers the fan and swing values of its own entity (issue #40)", async ({ page }) => {
  await mount(page, "editor");
  await page.evaluate(() => (window as any).__card.selectSchedule("s3", "editor"));
  const fan = page.locator('chronos-editor select[data-extra="fan_mode"]');
  await expect(fan.locator("option")).toHaveText(["—", "auto", "low", "middle", "high"]);
  await fan.selectOption("auto");
  await page.locator('chronos-editor select[data-extra="swing_mode"]').selectOption("on");
  expect(await page.evaluate(() => (window as any).__card._schedules.find((s) => s.id === "s3").blocks[0].action.extras))
    .toEqual({ fan_mode: "auto", swing_mode: "on" });
  // The entity has no horizontal swing: no row for it.
  await expect(page.locator('chronos-editor select[data-extra="swing_horizontal_mode"]')).toHaveCount(0);
});

test("switching a schedule on or off keeps the editor's unsaved edits dirty", async ({ page }) => {
  await mount(page, "editor");
  const dirty = await page.evaluate(async () => {
    const c = (window as any).__card;
    const s = c._schedules.find((x) => x.id === "s3");
    c._schedules = c._schedules.map((x) => (x.id === "s3" ? { ...x, blocks: [{ ...x.blocks[0], start: 5 }, ...x.blocks.slice(1)] } : x));
    await c.doToggleSchedule("s1", true);
    const after = c._schedules.find((x) => x.id === "s3");
    return { dirty: c.isDirty, kept: after.blocks[0].start === 5, was: s.blocks[0].start };
  });
  expect(dirty.was).not.toBe(5);
  expect(dirty).toMatchObject({ dirty: true, kept: true });
});

test.describe("history range", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("the default range ends now on the device's clock, not in UTC", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-10-20T02:00:00Z")); // 11:00 in Tokyo
    await mount(page, "history");
    const inputs = page.locator('chronos-history-screen input[type="datetime-local"]');
    await expect(inputs.nth(1)).toHaveValue("2026-10-20T11:00");
    await expect(inputs.nth(0)).toHaveValue("2026-10-13T11:00");
  });
});

test("a rule's threshold loses its unit but keeps its value when edited", async ({ page }) => {
  await mount(page, "weatherRule");
  const parsed = await page.evaluate(() => {
    const el = document.querySelector("chronos-card")!.shadowRoot!.querySelector("chronos-weather-rule") as any;
    return el._parseIfExpression("temperature > 22°C AND wind_speed >= 50km/h AND condition == rainy AND temperature < -3.5°C")
      .map((c) => c.value);
  });
  expect(parsed).toEqual(["22", "50", "rainy", "-3.5"]);
});

test("Live and Week follow the backend's gate: pause, and the yearly range", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-07-15T17:30:00Z")); // Wednesday evening
  await mount(page, "live");
  const s2 = page.locator("chronos-live .card--ghost").filter({ hasText: S2 });
  await expect(s2).toContainText("In pausa fino a");
  await page.evaluate(() => (window as any).__open("week"));
  // The winter heating (15 Oct - 15 Apr) has no row in a July week.
  const grid = page.locator("chronos-week .weekgrid__row .truncate");
  await expect(grid.filter({ hasText: S1 })).toHaveCount(7);
  await expect(grid.filter({ hasText: S3 })).toHaveCount(0);
});

test("an imported schedule keeps its safety off and its group", async ({ page }) => {
  await mount(page, "wizard");
  const sent = await page.evaluate(async () => {
    const wiz = document.querySelector("chronos-card")!.shadowRoot!.querySelector("chronos-wizard") as any;
    wiz._importText = JSON.stringify({
      chronos_export: 1,
      schedule: { name: "Pompa", device_type: "plug", days: [1, 1, 1, 1, 1, 1, 1], group: "Giardino", manual_off_min: 30,
        blocks: [{ start: 6, end: 7, action: { id: "turn_on" } }] },
      devices: [{ entity_id: "switch.valvola_giardino_1" }],
    });
    await wiz._doImport();
    return (window as any).__wsLog.filter((m) => m.type === "chronos/schedules/save").pop().schedule;
  });
  expect(sent).toMatchObject({ name: "Pompa", group: "Giardino", manual_off_min: 30, enabled: false, device_ids: ["d1"] });
});

test("the standalone schedule card picks up a pause made elsewhere", async ({ page }) => {
  await page.clock.install();
  await mount(page, "overview");
  await page.evaluate(async () => {
    const el = document.createElement("chronos-schedule-card") as any;
    el.setConfig({ type: "custom:chronos-schedule-card", schedule: "s1" });
    el.hass = (window as any).__card.hass;
    document.getElementById("view")!.appendChild(el);
  });
  const scard = page.locator("chronos-schedule-card");
  await expect(scard).toContainText("Irrigazione mattina zona 1");
  await expect(scard).not.toContainText("In pausa");
  // Paused from another device: the backend changes, this card is not told.
  await page.evaluate(() => (window as any).__card.hass.callWS({
    type: "chronos/schedules/pause", schedule_id: "s1", until: "2099-01-01T00:00:00",
  }));
  await page.clock.runFor(31_000);
  await expect(scard).toContainText("In pausa");
});

test("an unrelated Home Assistant state change does not re-render the card", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-07-15T10:00:00Z"));
  await mount(page, "overview");
  const renders = await page.evaluate(async () => {
    const c = (window as any).__card;
    let n = 0;
    const orig = c.render.bind(c);
    c.render = () => { n++; return orig(); };
    const bump = async (id: string) => {
      c.hass = { ...c.hass, states: { ...c.hass.states, [id]: { entity_id: id, state: String(Math.random()), attributes: {} } } };
      await c.updateComplete;
    };
    await bump("sensor.somewhere_else");
    const unrelated = n;
    await bump("switch.valvola_giardino_1");
    return { unrelated, device: n };
  });
  expect(renders).toEqual({ unrelated: 0, device: 1 });
});

test("History names a finished single-date schedule in words", async ({ page }) => {
  await mount(page, "history");
  const screen = page.locator("chronos-history-screen");
  await expect(screen).toContainText("Programmazione a data singola conclusa");
  await expect(screen).not.toContainText("history.system.once_finished");
});

test.describe("Live forecast hours", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("the hourly strip reads the server's clock, like the timeline ribbon", async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto("/");
    await page.waitForFunction(() => typeof (window as any).__mount === "function");
    await page.evaluate(() => (window as any).__mount({ host: "card", timeZone: "America/New_York" }));
    await page.evaluate(() => (window as any).__open("live"));
    const expected = await page.evaluate(async () => {
      const f = await (window as any).__card.hass.callWS({ type: "chronos/preview/forecast" });
      const h = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "America/New_York" }).format(new Date(f[0].datetime));
      return h.padStart(2, "0");
    });
    await expect(page.locator("chronos-live .lv-hour .h").first()).toHaveText(expected);
  });
});

test("the weather map keeps its overlay across a view switch", async ({ page }) => {
  await page.route(/openweathermap|rainviewer/, (r) => r.abort());
  await mount(page, "live");
  const hasOverlay = () => page.evaluate(async () => {
    const m = document.querySelector("#wm") as any;
    await m.updateComplete;
    return { layer: m._owmLayer, tile: !!m._owm && m._map?.hasLayer(m._owm) };
  });
  await page.evaluate(async () => {
    const m = document.createElement("chronos-weather-map") as any;
    Object.assign(m, { id: "wm", lat: 45.6, lon: 13.8, owmKey: "test" });
    m.style.cssText = "display:block;width:400px;height:300px";
    document.body.append(m);
    await m.updateComplete;
  });
  await page.locator("#wm .lchip").nth(1).click(); // the first chip is radar
  const before = await hasOverlay();
  expect(before.tile).toBe(true);
  // Detach and reattach, as a tab or view switch does.
  await page.evaluate(() => { const m = document.querySelector("#wm")!; m.remove(); document.body.append(m); });
  expect(await hasOverlay()).toEqual(before);
});

test("on a phone the overview keeps its KPIs on one row, titles itself once, and a tap reads a narrow block", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mount(page, "overview");
  await page.setViewportSize({ width: 400, height: 860 });
  const kpis = page.locator("chronos-overview .kpi");
  await expect(kpis).toHaveCount(3);
  const tops = await kpis.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size, `KPI tops ${tops}`).toBe(1);
  await expect(page.locator("chronos-overview").getByText("Panoramica", { exact: true })).toHaveCount(1);
  // Reduced motion: no entrance, no pulse.
  expect(await kpis.first().evaluate((e) => getComputedStyle(e).animationName)).toBe("none");

  // S1's half-hour block is a sliver at this width: its text drops out, a tap shows it under the bar.
  const block = card(page, S1).locator(".tl-block").first();
  await expect(block.locator(".tl-block__lbl")).toBeHidden();
  await expect(block.locator(".tl-block__time")).toBeHidden();
  await block.click();
  await expect(card(page, S1).locator('[data-role="peek"]')).toContainText("06:00 → 06:30");
  await expect(page.locator("chronos-editor")).toHaveCount(0);
  await block.click();
  await expect(card(page, S1).locator('[data-role="peek"]')).toHaveCount(0);
});

test("cards enter with the staggered rise when motion is allowed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await mount(page, "overview");
  const anim = await page.locator("chronos-overview .sched-card").evaluateAll((els) =>
    els.slice(0, 2).map((e) => [getComputedStyle(e).animationName, getComputedStyle(e).animationDelay]));
  expect(anim).toEqual([["chronos-in", "0.135s"], ["chronos-in", "0.18s"]]);
});

test("an enabled schedule that does not run today reads 'not today', not 'active' (issue #41)", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-05T10:00:00Z")); // a Saturday
  await mount(page, "overview");
  // s1 becomes Sunday-only, like the reporter's "zondag" schedule.
  await page.evaluate(async () => {
    const c = (window as any).__card;
    c._schedules = c._schedules.map((s) => s.id === "s1" ? { ...s, days: [0, 0, 0, 0, 0, 0, 1] } : s);
    c.requestUpdate();
    await c.updateComplete;
    const o = c.shadowRoot.querySelector("chronos-overview");
    o.requestUpdate();
    await o.updateComplete;
  });
  const status = (name: string) => card(page, name).locator('[data-role="status"]');
  await expect(status(S1)).toHaveText("Non oggi");
  await expect(status(S3)).toHaveText("Disattivata");
  await expect(status("Luci sera quando sono in casa")).toHaveText("Attiva");
  // s2 is paused: its pause chip says it all, no second status chip.
  await expect(status(S2)).toHaveCount(0);
  // No "now" line on a schedule that does not run today.
  const now = await card(page, S1).locator("chronos-timeline").evaluate((t: any) => t.now);
  expect(now).toBeNull();
  await expect(card(page, S1).locator("label.switch")).toHaveAttribute("title", "Abilita o disabilita la schedulazione");
});
