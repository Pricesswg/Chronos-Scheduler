# Chronos Scheduler User Guide

Chronos Scheduler lets you create visual schedules for Home Assistant entities without writing YAML.

The workflow is simple:

1. Import the Home Assistant entities you want to control.
2. Create a schedule.
3. Add one or more time blocks.
4. Choose what each block should do.
5. Optionally add rules.
6. Use the Live status and Week view sections to verify what Chronos is doing.

> **Important**  
> The **Linear**, **Radial** and **List** views are only three different ways to display and edit the same schedule. They do not change how the schedule runs.

---

## Core concepts

### Device

A device is a Home Assistant entity imported into Chronos.

Examples:

```text
light.living_room
climate.living_room_thermostat
switch.water_heater
valve.irrigation_zone_1
cover.bedroom_blind
```

Chronos does not replace the original Home Assistant entity. It only uses that entity as a target for scheduled actions.

---

### Schedule

A schedule is a daily plan made of one or more time blocks.

A schedule can control a single device or multiple compatible devices. For example, one heating schedule can control several thermostat valves, while each time block can still target all devices or only selected devices.

---

### Time block

A time block defines what Chronos should do during a specific part of the day.

Example:

```text
00:00 → 05:00    sleep
05:00 → 08:00    21°C
08:00 → 16:00    away
16:00 → 17:00    boost
17:00 → 22:00    21°C
22:00 → 23:55    sleep
```

Each block has:

| Setting | Description |
|---|---|
| Start time | When the block starts |
| End time | When the block ends |
| Action | What Chronos should do |
| Value | The value used by the selected action |
| Target devices | Which devices are controlled by that block |
| Rules | Optional rules that can modify or skip the block |

Available actions depend on the Home Assistant domain of the selected device.

| Device type | Example actions |
|---|---|
| Thermostat | Set temperature, set preset, set fan mode, turn off |
| Water heater | Set temperature, operation mode, turn off |
| Light | Turn on, turn off, brightness, RGB color, color temperature, transition |
| Switch (plug) | Turn on, turn off |
| Cover (blind) | Open, close, set position |
| Irrigation valve | Start with duration, stop. See the Irrigation section. |
| Fan | Turn on with speed, turn off |
| Mower | Start, pause, dock |
| Vacuum | Start, pause, return to base |
| Alarm panel | Arm home/away/night/vacation, disarm, trigger |
| Helper boolean | Turn on, turn off, toggle |
| Helper number | Set value |
| Helper select | Select option |
| Scene | Activate one or more scenes |
| Automation | Turn on, turn off, trigger |
| Service | Call any Home Assistant service with optional JSON data |

Helper entities (`input_boolean`, `input_number`, `input_select`) let Chronos flip flags, thresholds and state machines at the right times, so existing automations that read them do not need rewriting.

---

## Sections

## Overview

![Overview](images/overview.PNG)

The **Overview** section is the main dashboard of Chronos.

Use this section to quickly check the status of your schedules and access the main actions.

You can see:

| Element | Meaning |
|---|---|
| Active schedules | How many schedules are currently enabled |
| Rules | How many rules are configured |
| Current time | The time used by Chronos for live updates |
| Schedule cards | Compact previews of each schedule |
| Status badges | Whether a schedule runs today (Active), is switched on but today is not one of its days (Not today), is paused, is out of the current mode, or is switched off (Disabled) |

On each schedule card the block running right now glows softly, and the red "now" marker pulses. The marker appears only on schedules that run today. The switch on each card enables or disables the schedule: it does not show whether the schedule is running right now, the badge does. A block too narrow for its text (common on a phone) shows only its start time, or nothing; hover it for a tooltip, or tap it to read its action and its start and end times under the bar. Tap it again to close the caption.

From this section you can:

- Create a new schedule.
- Open an existing schedule.
- Enable or disable a schedule.
- Open the Week view.
- Create schedules for scenes.
- Create schedules for automations.
- Create schedules for service calls.
- Duplicate an existing schedule.

---

### Three ways a device is switched off

| Mechanism | Where | When it switches off |
|---|---|---|
| **Act at the end of the block** | block panel, end action | at the block's end time, whatever happened in between |
| **Auto-off after N minutes** | block panel | N minutes after the turn-on **sent by Chronos** at the block start |
| **Switch off after a manual turn-on** | schedule, Devices card | N minutes after someone turned the device on **by hand**, at any time of day, blocks or not |

The first two belong to the block and can be combined: the auto-off counts from the turn-on, the end action fires at the block's end, whichever comes first acts and the other finds the device already off. The editor says so when both are set.

The third one is the safety net for the coffee machine switched on at three in the afternoon and forgotten: it is per schedule, applies to all its devices, and ignores the turn-ons made by Chronos itself (recognised by their context), so a block's own mechanisms stay in charge of what Chronos started. It survives a restart: a device found on at startup is handled from the moment it was switched on, unless a block of the schedule is running, in which case the block owns it. A paused or disabled schedule never fires it.

### HVAC mode, fan and swing in one block

On a thermostat, the **Set temperature** action has advanced parameters that let one block set an air conditioner the way its own app does: **HVAC mode**, **Fan mode**, **Swing** and **Horizontal swing**. All are optional; leave them empty to send the temperature alone, as before.

The HVAC mode goes out first, in its own `climate.set_hvac_mode` call: many integrations ignore a mode sent along with the temperature, and Tado, for one, turns an air conditioner that is off on in cool. It also travels in the `climate.set_temperature` call that follows, so thermostats that keep a separate setpoint per mode store it on the right one. The fan and swing settings come next in their own calls (`set_fan_mode`, `set_swing_mode`, `set_swing_horizontal_mode`). Every call waits for the previous one: integrations that drive the unit through a cloud service or infrared apply them one after the other instead of letting them overwrite each other. History lists each setting sent, and a setting the device refuses shows as an error that names it.

The fan and swing lists show the values your entity reports, since every brand names them differently, and a setting appears only if one of the schedule's devices supports it. Many units, Tado's among them, list vertical, horizontal and both under **Swing**; **Horizontal swing** appears only for those that report it as a separate setting. To have the unit switch off when the block ends, turn on the block's end action, or make it the default for new blocks under `Settings > Time blocks`.

### Single-date schedules

Under Repeat, **Only on specific dates** turns a schedule into a one-off: pick a start and an end date, year included (the same day twice for a single day). The schedule then runs only on those dates; the weekdays and the yearly range are greyed out and do not apply, while the modes still do. The typical use is coming home from a trip: heat the house the day before you are back, and forget about it.

After the last block of the last date has ended, and after that block's end action has gone out, Chronos disables the schedule on its own, writes a line in History and, if block notifications are on, sends a notification. It is disabled, not deleted: to use it again, pick new dates and enable it. If a switch-off is still waiting for a device that went offline, or a timer such as an auto-off is still running, Chronos waits for it before disabling, so nothing is left on. If Home Assistant was down when the last date ended, the schedule is disabled at the next start.

The editor does not save a schedule whose last date is already behind us, since it would switch itself off at once. A block that crosses midnight is still two blocks on two dates: blocks live inside a day.

### Pause and Skip today

Each schedule card has a pause button next to its toggle. **Skip today** pauses the schedule until midnight; the other presets pause it for a few hours or until a date and time you pick. While paused the card shows *Paused until …*, the schedule does nothing, and Chronos resumes on its own when the deadline passes, re-applying the block that should be running at that moment. The button turns into **Resume** to end the pause early.

Pausing is not the same as disabling: the schedule stays enabled and comes back by itself. One safety rule applies: what Chronos had switched on is switched off first. A running block with an end action gets that action at once (a valve on a plug must not stay open because its switch-off was paused away), and presence-simulation lights go off. A device you switched on yourself is left as it is. Switching a schedule off, or deleting it, follows the same rule; switching it back on inside a block re-applies that block at once.

The same pause is available as a `button` entity per schedule (`<name> skip today`) and as the `chronos.pause` and `chronos.resume` services, for dashboards and automations.

### Groups

A schedule can carry a **group**, set in the editor right under the name: free text, with the groups already in use offered as chips so the names stay consistent. There is no list of groups to maintain, a group exists as long as one schedule uses it.

A group can have a **colour**, like a Home Assistant label: once a group is set, a palette appears under the field. The colour belongs to the group name, not to the schedule, so every schedule of the group shows it: as a dot on the group header, as a coloured tag on the schedule card when the overview is not grouped by group, and on the chips of the week view.

The overview lists the schedules under one header per group, sorted by name, with the schedules without a group last. Each header shows how many schedules of the group are active and collapses with a tap; the collapsed state is remembered in the browser. As long as everything is in a single group, or nothing has a group, the overview stays flat, so nothing changes until you decide to use groups.

`Settings > Appearance > Group the overview by` switches between no grouping, your groups, and the device type, which gives a grouped overview (irrigation, thermostats, lights) with no setup at all. The week view offers your groups as filter chips above the schedule ones.

### Modes

Chronos starts with three modes, **Home**, **Away** and **Holiday**, chosen with the selector at the top of the overview. By default a schedule runs in every mode. In the editor, under Repeat, **Runs in modes** lets a schedule declare the modes it belongs to: deselect Home on a presence-simulation schedule and it only plays its evenings when nobody is there; keep the irrigation in every mode and limit the heating to Home and Holiday. Schedules idle in the current mode show *Idle in …* on their card.

Switching the mode is immediate and safe, with the same rule as a pause: what Chronos had switched on in the schedules that step aside is switched off first, and the schedules of the new mode apply their active block at once. The mode is also a `select` entity in Home Assistant and the `chronos.set_mode` service, so a presence sensor, a calendar or a dashboard button can drive it.

**Settings > Modes** lets you rename the modes and add your own, up to eight: a household that thinks in seasons can have Summer, Winter and Christmas instead of Home, Away and Holiday. Renaming never touches the schedules, which refer to a mode by an internal id that does not change. A mode cannot be deleted while it is the current one or while a schedule uses it, since a schedule restricted to that mode alone would otherwise start running in every mode; the delete button stays disabled and says why.

In Home Assistant the select entity lists the modes by name. The three built-in modes keep `home`, `away` and `holiday` as their option until you give them a name of your own, so automations written against those options keep working; `chronos.set_mode` accepts either the id or the name.

## Schedule editor

The **Schedule editor** is where you configure the daily timeline.

Chronos provides three timeline views:

- **Linear**
- **Radial**
- **List**

These are only visual editing sections. They all modify the same schedule.

Changing from Linear to Radial or List does not create a different schedule and does not change the execution logic.

The chosen view is remembered per schedule: pick List for your irrigation schedule and Radial for the thermostat, and each one reopens in its own view. The change is saved immediately (it does not count as an unsaved edit). Schedules where you never picked a view follow the default under **Settings → Default timeline**.

---

### Linear section

![Schedule linear view](images/schedule2.PNG)

The **Linear** section shows the full 24 hour day as a horizontal timeline.

This is usually the best section for creating or editing a schedule visually.

Use it when you want to:

- Drag blocks on the timeline.
- Resize blocks by changing their start or end time.
- See empty spaces between blocks.
- Understand the full day at a glance.

Blocks cannot overlap. Dragging a block (or one of its edges) over a neighbour trims the neighbour to the new limit: a block that ends up fully covered is removed, one covered in the middle is split in two, and leftovers shorter than 15 minutes are dropped. The trimming is only committed when you release: while the pointer is down you can swing back and the neighbour is restored. The same rules apply on the radial view.

A block shows its action and start time while it is wide enough for them; a narrower one drops the action first, then the time. Hover a block for both its times, or select it to see them in the block panel.

The thin strip at the top of the linear timeline is today's hourly weather forecast from your configured weather entity, aligned with the hour axis (past hours are empty). Hover a cell to see the hour and the condition.

For lights, plugs, fans and climate devices, a turn-on block also offers an **auto-off timer**: Chronos switches the block's devices off N minutes after turning them on. The field lives in the block detail panel next to the action. It is restart-safe (same mechanism as irrigation): if Home Assistant restarts while a timer is running, the devices are switched off at the next startup and the event is recorded in History. Leaving the field empty disables it.

The timeline follows the snap value configured in Settings.

Example:

| Snap value | Result |
|---|---|
| 5 minutes | More precise editing |
| 15 minutes | Balanced editing |
| 30 minutes | Cleaner schedules |
| 1 hour | Simple routines |

---

### Radial section

![Schedule radial view](images/schedule3.PNG)

The **Radial** section shows the day as a circular 24 hour timeline.

Use it when you want a more visual representation of the whole daily cycle.

This section is useful for:

- Heating schedules.
- Day and night routines.
- Lighting cycles.
- Schedules that repeat every day.
- Showing the logic of a schedule to another person.

The Radial section is mainly a readability tool. It helps you understand how the day is divided, especially when the schedule has several blocks.

---

### List section

![Schedule list view](images/schedule1.PNG)

The **List** section shows every time block as a separate row.

Use it when you want maximum precision and less visual clutter.

This section is useful for:

- Checking exact start and end times.
- Editing many blocks.
- Reviewing complex schedules.
- Avoiding mistakes when blocks are close together.

Each row shows:

| Field | Description |
|---|---|
| Time range | Start and end time of the block |
| Action | Action executed by Chronos |
| Duration | Total block duration |

---

### Devices shared with other schedules

When another enabled schedule drives one of this schedule's devices during a block that overlaps one of yours, on a shared weekday and inside both date ranges, the editor shows a red box under the timeline naming the device, the other schedule and the two time windows. Chronos does not merge the two: the last command sent wins, and from outside the device looks like it acts on its own. Move the block, narrow the device list of one of the two schedules, or disable one. The overview shows a *Conflicts* badge on the schedules concerned.

### One device type per schedule

A schedule drives devices of a single type, because its actions and the Home Assistant services behind them come from that type: a Smart plug schedule sends `switch.turn_on` and `switch.turn_off`, a Thermostat schedule sends `climate.*`. The wizard locks the type as soon as you pick the first device, and the editor only offers devices of the schedule's type.

Earlier versions of the wizard let a schedule mix types. In such a schedule the devices of the other types receive commands they cannot act on: Home Assistant ignores a `switch.turn_off` aimed at a `climate.*` entity, writing only a warning in its log, so the device silently keeps its state. The editor now lists those devices in a red box; remove them with the bin and add them to a schedule of their own type. They are also left out of the shared-device check above, since the schedule never really drives them.

## Selected block panel

When you select a time block, the right panel shows the details of that block.

From this panel you can configure:

| Setting | Description |
|---|---|
| From | Start of the block |
| To | End of the block |
| Action | Service or behavior to execute |
| Value | Value used by the selected action |
| Devices active for this block | Devices affected by this block |

A block can use a fixed time or, when supported, a sun based time.

Example:

```text
From: sunset minus 30 minutes
To: 23:00
Action: turn on light
```

This allows schedules to automatically follow seasonal changes.

---

## Devices active for this block

A schedule can control more than one device.

Inside each block, you can decide whether the block applies to all linked devices or only to selected devices.

By default, **All** is selected.

Example:

```text
18:00 → 22:00    turn on only living room lights
22:00 → 23:55    turn off all selected lights
```

This avoids creating many separate schedules when several devices mostly follow the same routine.

---

## Repeat section

The **Repeat** section controls when the schedule is allowed to run.

You can select:

- Individual weekdays.
- Every day.
- Weekdays.
- Weekend.

You can also enable a yearly recurring date range.

This is useful for seasonal schedules.

Examples:

```text
Irrigation active only from May to September
Heating active only from October to April
Christmas lights active only in December
```

When the current date is outside the configured range, the schedule is automatically ignored.

---

## Rules section

![Rules](images/weather.PNG)

Rules let Chronos adapt schedules using weather data, forecast data, sun position or Home Assistant sensors.

Each rule follows this logic:

```text
IF condition is true
THEN apply effect
```

Examples:

```text
IF forecast.temp_min_today > 22°C
THEN skip heating

IF condition is rainy
THEN skip irrigation

IF wind_speed > 30 km/h
THEN close blinds

IF temperature > 28 AND humidity > 70
THEN extend the fan block
```

Two schedules restricted to different modes are never flagged: a Home one and an Away one are alternatives, not rivals, so they can never both be live. Rules are deliberately not taken into account, because a skip rule may or may not fire at the time and cannot rule a conflict out. If the overlaps you are left with are intentional, **Settings > Safety > Overlap warnings** switches off both this box and the irrigation overlap warning, in the editor and in the overview.

### Rules are independent and shared (since 1.17)

A rule is its own object, not a property of a single schedule. Each rule has a list of **targets**, where every target is a schedule plus the block it applies to. This means:

- one rule can drive several schedules at once, for example a single "wind > 30 km/h" rule that closes the blinds and skips the irrigation, and
- one schedule can combine any number of rules.

Rules created in older versions are migrated automatically the first time the new version starts. Nothing is lost.

You manage rules in two places:

- The **Rules** screen lists every rule with chips for the schedules it targets. You can filter by schedule and sort the list by linked schedule, alphabetically, or manually. The manual order is set by drag and drop or the per row up and down buttons, and it is saved (manual reordering is available when no schedule filter is active).
- A schedule's editor shows the rules targeting that schedule. A counter chip marks rules shared with other schedules. Removing a rule there only detaches it from that schedule; the rule itself is deleted only when that was its last link.

### Conditions

A condition is one or more comparisons combined with `AND`. Every comparison is `key operator value`, and all of them must be true for the rule to apply.

The key can be:

| Key type | Examples |
|---|---|
| Weather attribute | `temperature`, `humidity`, `wind_speed`, `wind_gust`, `pressure`, `uv_index`, `solar_radiation`, `rain_rate`, `condition` |
| Sun attribute | `sun.elevation`, `sun.minutes_until_sunrise`, `sun.minutes_until_sunset`, `sun.state` |
| Forecast attribute | `forecast.temp_max_today`, `forecast.temp_min_today`, `forecast.rain_6h`, `forecast.condition_6h` |
| Home Assistant entity | `sensor.*`, `binary_sensor.*`, `number.*`, `input_number.*`, read directly from the entity state |

Reading any sensor directly is useful for off grid setups, battery state of charge, photovoltaic forecast aggregators or instantaneous power.

### Effects

| Effect | Description |
|---|---|
| Skip | The block is not executed |
| Shift | The block start and end move earlier or later by a number of minutes |
| Extend / Shrink | The block duration grows or shrinks; you choose whether the start or the end moves |
| Force action | A chosen action runs once when the condition becomes true, gated by the fire mode |
| Replace value | The block action value is replaced |
| Scale duration | The block duration is interpolated from a weather variable over a range |
| Scale value | The action value is interpolated from a weather variable over a range |
| Hold on threshold | Switches on and off by itself following a measured value, both directions. See below |

Continuous effects (shift, extend, shrink, replace value, scale duration, scale value) are recomputed every minute from live weather. The stored schedule is never changed; the effect is applied on the fly.

Effects that use device specific actions (force action, replace value, scale value, hold on threshold) require every linked schedule to share the same device type.

### Hold on threshold (twilight switch)

Force action fires **once**, on the rising edge of its condition: good for "close the awning when the wind picks up", useless for "keep the light on while it is dark", because nothing ever switches it back.

**Hold on threshold** drives both transitions. You pick the value to follow, two thresholds, and the two actions:

```text
Value to follow:      Illuminance (lux)
Engage threshold:     20 lx   → Turn on
Release threshold:    40 lx   → Turn off
Confirmation delay:   2 min
```

That is a twilight switch: the light comes on when it gets dark and goes off when it gets light again, on its own.

- **The order of the thresholds sets the direction.** Engage below release (20 → 40) means "act when the value drops", the lux case. Engage above release (26 → 24) means "act when the value rises": a fan on while it is hot, for example.
- **The gap between the thresholds is a deadband.** Between 20 and 40 lx nothing changes, so a value hovering on the threshold cannot switch the light on and off endlessly.
- **The confirmation delay** is a second guard: the new state must persist that many minutes before Chronos acts, so a passing cloud is ignored. Set it to 0 to act immediately.
- **The block window still decides when the rule may act.** Outside the block Chronos does nothing, so "only in the evening, and only when dark" is the block plus the rule together. Entering a block applies the current state at once, without waiting for the delay.
- A device you switched by hand is left alone until the value crosses a threshold again: Chronos does not re-assert the state on every tick.

Outdoor lux is rarely published by weather integrations, so `Illuminance` normally comes from your own sensor: map it under `Settings → Language and weather source → sensor overrides`, or pick the sensor directly in the rule's value list.

### What a block does when it ends

By default a time block sends its command **when it starts** and nothing when it finishes. That is why a "turn on" block leaves the device on until some other block touches it: it is doing exactly what it was asked to.

In the block panel, **Act at the end of the block too** changes that. When the block finishes, and no other block takes over at that same moment, Chronos sends a second action that you choose right there. It is pre-filled with the device's off, which is what most people want, but any action of that device type works: a thermostat can drop to a night setpoint, a fan can go to minimum, a blind can close.

- Off by default, per block: updating Chronos never changes what your existing blocks do.
- `Settings → Time blocks` sets what **newly created** blocks do, so if you always want both edges you set it once. Existing blocks are never touched by that setting.
- If another block starts exactly when this one ends, the end action is skipped: the next block's own action already defines the state, and sending an off in between would only make the device blink.
- An offline device gets the same treatment as the auto-off timer: the switch-off is retried when it comes back, with the truth recorded in History.

### Skip rules that resume the block

By default a skip rule is checked when the block starts, and a skipped block stays skipped until it ends, even if the condition stops holding halfway through: right for "do not water if it rains at six".

**Run the block if the condition clears while it is active**, in the skip rule's parameters, changes that: Chronos keeps checking the rule while the block is running, and as soon as the condition no longer holds it runs the block, once. The typical case is presence: skip the heating while the presence sensor is off, and heat as soon as someone comes home, without waiting for the next block. History shows a *resume* line when it happens.

If several skip rules are holding the same block, each of them must have the option, and the block starts only when none of them holds any more. A block that has already ended is not run late.

### Workdays, calendars and people

Besides the weather variables, a rule can name any entity directly. Numeric sensors compare as numbers (`sensor.battery_soc < 80`). On/off entities compare as text with `==` or `!=`, and the rule builder offers their states instead of a number field: binary sensors (`binary_sensor.workday_sensor == off`), calendars (`calendar.ferie == on` while an event is running, all-day events included), input booleans, Home Assistant schedule helpers, and people or device trackers (`person.alessandro != home`).

The classic use is public holidays: the Workday integration already knows them, so **Skip when `binary_sensor.workday_sensor == off`** on the morning routine does the job without a second schedule. The Help screen has this as a ready-made recipe, "Morning routine on workdays only". For longer absences use Modes instead, and let a calendar or a presence sensor switch the mode with `chronos.set_mode`.

### Electricity prices

Chronos does not talk to any energy market: it reads the price sensor from an integration you already have (Nordpool, ENTSO-e, Tibber and similar). Pick it under `Settings → Language and weather source → Electricity price entity`.

That adds three variables to the rule builder, chosen because no price integration publishes them:

| Variable | Meaning |
|---|---|
| `price.now` | The current price |
| `price.rank_today` | Where the current price slot (hour or quarter hour, as the sensor publishes) sits among today's slots, 1 being the cheapest |
| `price.vs_average_pct` | The current price as a percentage of today's average, 100 being average |

`price.rank_today` is the useful one: **"run during the four cheapest hours of the day" is simply `price.rank_today <= 4`**, evaluated by the ordinary rule engine. With 15-minute prices (96 a day, the norm on Nord Pool and ENTSO-e since October 2025) the rank counts quarter hours, so the four cheapest hours become `price.rank_today <= 16`. `price.vs_average_pct` exists because rule thresholds are fixed numbers, and on a market whose level moves daily "cheaper than usual" cannot be written as an absolute price.

Everything the integration already provides (average, minimum, maximum, whether the price is low) stays where it is: point a rule at those attributes directly if you need them.

The Help screen has a ready-made recipe, "Water heater in the cheapest hours".

### Random shift

A block with a **random shift** of N minutes moves every day by a random amount up to N, earlier or later, keeping its length. The amount is drawn once per day and then stays fixed, so the block does not wander while it is running.

It is meant for presence simulation: lights that come on at 19:07 one evening and 18:52 the next look lived-in in a way a fixed time does not. On the timeline the block shows a hatched band on each side, the area it can land in; the exact time of the day is decided by the scheduler.

### Presence simulation

A random shift moves a block; **presence simulation** replaces it with a whole evening. Turn it on in the block's panel and the block stops being one long state: inside its window it switches on and off several times, at times that are different every day.

You set three numbers:

| Field | What it does |
|---|---|
| Activations at most | The upper bound on how many times the block turns on. Chronos may use fewer if the window is too short to fit them apart |
| Shortest / Longest | The range each activation lasts, drawn independently every time |

Everything else is decided by the scheduler, because it is the part that has to look unplanned: the exact minutes, and which of the block's devices each activation uses. Select two or three lights in different rooms and the evening moves around the house instead of blinking the same lamp.

The plan is drawn once per day from the schedule, the block and the date, so it is fixed for the whole day but different tomorrow. Nothing is stored: after a restart Chronos rebuilds the same plan and picks the evening back up where it was, re-asserting the activation that should be running. At the end of the window the device is always left off.

The action stays yours, the one configured on the block, so this is not limited to lights: anything with an off action can be driven this way. Blocks in presence mode ignore the end-of-block switch, since ending off is already part of the plan.

The Help screen has a ready-made recipe, "Evening presence simulation".

### Scaling irrigation with the temperature

To water longer when it is hot, use **Scale value** (not Scale duration, which moves the block's time window and leaves the watering minutes alone):

```text
Variable:                    Current temperature
Variable MIN / MAX:          25 °C / 35 °C
Output at variable MIN:      30 min
Output at variable MAX:      120 min
```

At 25 °C or below it waters 30 minutes, at 35 °C or above 120, in between it interpolates. Values past the ends are clamped, so a hotter day never shortens the watering.

On a **sequential program** the output is read as the **total** program length: the per-valve minutes are scaled by a common factor, so a 15 + 5 minute program scaled to 60 becomes 45 + 15 and keeps the proportion between the zones. Each leg keeps at least one minute, and your stored configuration is never modified: the scaling lives only in what runs today.

For an inverse relation (more rain, less water) set the output at MIN higher than the output at MAX. The mapping is linear between the two ends, whichever way round they are.

### Seeing the scaled duration on the bar

When a Scale value rule can stretch an irrigation block, the timeline shows both: the block stays **solid** at the duration you configured, and a **hatched tail** continues to where the watering can reach with the rule at its maximum. So "30 minutes, up to 120 when it is hot" is readable on the bar instead of hiding inside the rule. Blocks with no scaling rule look exactly as before.

### Overlap warning between irrigation programs

Two programs on the same water line should not water at the same time, and a scale rule can create an overlap that is invisible in the configured times: each program still starts when you set it, but one of them now runs much longer.

The editor checks this for you. When two enabled irrigation schedules share days and their worst-case runs (durations pushed to the rule's maximum) overlap, a warning appears above the timeline naming the other schedule and the two time ranges. It is a design-time check: nothing is blocked, it just tells you that on the hottest day the two zones would collide.

### Comparing two schedules

In the editor, the dropdown next to the Linear / Radial / List switch overlays **another schedule** on the timeline: under the bar in the linear view, as an inner ring in the radial one. Blocks of the compared schedule that overlap the one you are editing are outlined in red.

It is meant for exactly the irrigation case: put zone 2 under zone 1 and you can see at a glance whether they would water at the same time. The overlay is a reading aid only, it changes nothing and is not saved.

The same comparison is available on the dashboard card with the `compare_with` option.

### Where rules show on the timeline

A block an active rule points at is marked on the timeline: an amber glow around the block plus a small amber dot in its corner (a cloud icon in the List view). So you can see at a glance which parts of the day the weather can change, without opening the rules.

### Fire modes

For the force action effect, the fire mode limits how often it can fire:

| Fire mode | Meaning |
|---|---|
| Every time | Each time the condition becomes true |
| Once per day | At most once per calendar day |
| Once per daytime | At most once between sunrise and the next sunset |
| Once per nighttime | At most once between sunset and the next sunrise |

---

## Live status section

![Live status](images/livestatus.PNG)

The **Live status** section shows what Chronos is doing right now.

This is the first section to check when something does not behave as expected.

You can see:

| Element | Description |
|---|---|
| Weather hero | Current temperature, feels-like, condition and stat chips (humidity, wind, gust, UV, pressure, rain rate) |
| Source switcher | Only when local sensor overrides are mapped: read the weather entity, your local station, or compare both |
| Sun card | Sunrise-to-sunset arc with the current sun position, daylight duration and a countdown to the next event |
| Next 24 hours | Interactive forecast strip, color coded by severity; tap an hour for its details |
| Active schedules | Schedules currently evaluated by Chronos, each with its running block and a compact timeline |
| Weather map | Interactive map with animated rain radar (optional extra layers, see below) |
| Devices | Real-time state of every imported device |

### Local station compare

If you mapped dedicated sensors in `Settings → Language and weather source → sensor overrides`, the hero shows a three-way switcher:

- **Weather entity** reads the main `weather.*` entity (default).
- **Local station** reads your mapped sensors; attributes without a mapped sensor show a dash.
- **Compare** shows both values side by side. Each attribute gets a delta badge colored by how far apart the two sources are: green for physiological drift, amber for a gap worth watching, red for serious misalignment. Thresholds are tuned per attribute (for example 1 °C on temperature, 5% on humidity, 2 hPa on pressure).

Use Compare to spot a drifting or miscalibrated probe at a glance, or to decide whether your local station is trustworthy enough to drive rules.

### Interactive forecast

Each forecast cell is colored by weather severity: green for fine conditions, yellow for cloud or fog, orange for rain, red for storms, hail or snow. Strong wind raises the severity even when the sky is clear (at least yellow from 30 km/h, orange from 50, red from 70). This makes it easy to decide at a glance whether to let wind sensitive schedules such as awnings or blinds run.

Tapping a cell opens a detail row with the condition, temperature, rain amount and probability, wind and humidity for that hour.

### Weather map

The map is centered on your Home Assistant home zone and shows an animated precipitation radar (RainViewer): past frames plus a short nowcast, with play and scrub controls. The radar and the base map (CARTO, OpenStreetMap data) are free and need no account.

The extra overlays (Temperature, Wind, Clouds, Pressure) use OpenWeatherMap tiles and require a personal API key entered under `Settings → Live screen`; see [Live screen](#live-screen) below for the registration steps. Without a key those chips stay disabled, the radar keeps working.

Map tiles and radar frames are downloaded from the internet when the screen is open. If your installation must stay fully offline, turn the map off in `Settings → Live screen`; the rest of the Live status screen works without any external request.

A schedule is only shown as active when it actually runs today, honoring the weekday mask, the yearly date range and sunrise/sunset anchors. A schedule that does not run today is clearly marked.

Use this section to understand why a schedule is running, waiting, skipped or modified.

---

## Week view section

![Week view](images/week.PNG)

The **Week view** section shows all schedules across the next seven days.

Use this section to verify the complete weekly behavior.

It is useful for:

- Checking schedules that run only on specific days.
- Comparing multiple schedules.
- Finding overlaps.
- Finding unexpected inactive periods.
- Verifying the effect of repeat settings.

You can filter schedules using the chips at the top of the page.

Disabled schedules are shown too, rendered dimmed with the name in italics (hover shows a "Disabled" tooltip), so a paused schedule is still visible in the weekly plan without looking active. Use the filter chips to hide them if you prefer a view of active schedules only. The "now" marker only appears on enabled schedules.

---

## Manage devices section

![Manage devices](images/manage.PNG)

The **Manage devices** section shows the Home Assistant entities imported into Chronos.

Each row shows:

| Field | Description |
|---|---|
| Device name | Nickname used inside Chronos. Click it (or the pencil) to rename; the Home Assistant friendly name is not touched |
| Entity ID | Home Assistant entity ID |
| Area | Room assigned in Home Assistant, resolved automatically from the HA registries (an area set manually in Chronos takes precedence) |
| Device type | Detected domain or category |
| Current state | Current state reported by Home Assistant |
| Remove | Removes the entity from Chronos |

The area is also shown in the wizard's device picker and in the add-device list, so several devices that share the same friendly name (three "Thermostat"s in different rooms) stay distinguishable. Hovering a device tile in the wizard shows its entity ID.

Use this section to:

- Add a Home Assistant entity to Chronos.
- Remove an entity from Chronos.
- Check if a device is on or off.
- Verify how Chronos classified an entity.

Removing a device from Chronos does not delete it from Home Assistant. It only removes it from Chronos scheduling.

---

## Device detail section

![Device detail](images/device.PNG)

The **Device detail** section shows information about a single imported entity.

You can see:

| Element | Description |
|---|---|
| Current state | Current state of the entity |
| Device type | Type detected by Chronos |
| Linked schedules | Schedules that use this device |
| Detected capabilities | Home Assistant services Chronos can call on this entity |

Example for a thermostat:

```text
climate.set_temperature
climate.set_hvac_mode
climate.set_preset_mode
climate.set_fan_mode
```

Use this section when an action is missing or when you want to understand which services are available for a device.

---

## Examples section

![Examples](images/examples.PNG)

The **Examples** section contains ready made schedule templates.

Use this section when you are not sure where to start.

Available examples include:

| Example | Purpose |
|---|---|
| Day/night heating | Alternates lower night and comfortable daytime temperatures |
| Lights at sunset | Turns lights on around sunset |
| Wind safe automatic blinds | Protects blinds using a wind rule |
| Morning irrigation with rain skip | Runs irrigation only when the forecast is dry |
| Night ECO water heater | Reduces energy use at night |
| Daily routine with scenes | Activates scenes during the day |
| Arm alarm at night | Arms night mode overnight, disarms during the day |
| Off grid water heater | Boosts when the battery is full and there is still daylight |
| Heat scaled fan | Fan speed rises with the temperature |
| Summer heat shading blinds | Lowers the blinds when the sun is high and it is hot, summer only |
| Solar surplus load | A midday plug window skipped on overcast days |
| Weekday robot vacuum | Cleaning on weekday mornings |
| Seasonal pool pump | Filtering time grows with the temperature, summer only |

After creating an example schedule, open it and adapt:

- Time blocks.
- Devices.
- Actions.
- Rules.
- Repeat days.

---

## Settings section

The **Settings** section controls the global behavior of Chronos.

These settings apply to all schedules.

---

### Language and weather source

![Settings weather source](images/settings1.PNG)

The language option controls the Chronos interface language.

Available options:

- Auto, follow Home Assistant.
- Italian.
- English.
- French.
- German.
- Spanish.
- Portuguese.
- Dutch.
- Polish.

Spanish, Portuguese, Dutch and Polish fall back to English for any string that has not been translated yet, so new features never show broken labels.

The weather source controls which Home Assistant entity Chronos uses for rules.

You can select a main `weather.*` entity and optionally override specific attributes with dedicated sensors.

This is useful if you have a local weather station.

Example:

```text
Temperature from a local outdoor sensor
Humidity from a local humidity sensor
Wind speed from a local anemometer
Dew point from a local weather station
```

If an override is empty, Chronos uses the main weather entity for that attribute.

---

### Live screen

This card controls the Live status screen extras.

**Map source** picks where the background tiles of the Live map come from. Esri's gray canvas is the default: no API key, a light and a dark variant, and a quiet look that leaves the radar readable. CARTO is still available for whoever prefers it, with the watermark it stamps on keyless tiles since September 2026. OpenTopoMap shows terrain. **Custom XYZ template** accepts any https address with `{z}`, `{x}` and `{y}`: your own tile server, or a provider you have a key for, with the key in the address. Sources without a dark variant are darkened with a filter in dark mode. If a source stops answering, the map falls back to Esri on its own and tells you under the map.

**Animated weather background** animates the weather hero with the current condition: sun glow, drifting clouds, fog, randomized rain, storm with lightning, snow. The effects are lightweight CSS behind the text and are disabled automatically when the operating system asks for reduced motion. Turn this off if you prefer a fully static screen.

**Show weather map** turns the interactive map on or off. The map downloads CARTO basemap tiles and RainViewer radar frames from the internet at view time: turn it off if your installation must stay fully offline. Everything else on the Live status screen keeps working without external requests.

**OpenWeatherMap API key** unlocks the extra map overlays: temperature, wind, clouds and pressure. The rain radar never needs it. To get a key:

1. Create a free account at [home.openweathermap.org/users/sign_up](https://home.openweathermap.org/users/sign_up).
2. Open the **My API keys** page and copy the default key. A freshly generated key can take a few hours to become active on OpenWeatherMap's side.
3. Paste the key into `Settings → Live screen → OpenWeatherMap API key`. The field saves when you leave it.

Once the key is active, the Temperature, Wind, Clouds and Pressure chips on the map toolbar become selectable. While the key is missing (or not active yet) the chips stay disabled, with a tooltip pointing back to this setting.

---

### Execution behavior

![Settings behavior](images/settings2.PNG)

The **Execution behavior** settings control how often Chronos updates and how precise the editor should be.

| Setting | Description |
|---|---|
| Weather polling | How often rules are re evaluated |
| Timeline snap | Editing precision when moving or resizing blocks |

Example:

```text
5 minute snap: precise schedules
30 minute snap: cleaner schedules
1 hour snap: simple routines
```

---

### Notifications

The **Notifications** settings control which Home Assistant notifications Chronos should send.

You can enable notifications for:

| Notification | Meaning |
|---|---|
| Block executed | A time block has been executed |
| Rule triggered | A rule has affected a schedule |
| Schedule skipped | A block or schedule has been skipped |
| Command error | A Home Assistant service call failed |

These notifications are useful for testing and troubleshooting.

---

### Safety

The **Safety** settings guard the actions that switch something off.

**Ask before disabling** (on by default) puts a confirmation dialog in front of every switch-off made from the card: turning a schedule off in the Overview or in the schedule editor header, and turning a rule off in the editor or in the Rules list. The dialog names what you are about to disable and offers Confirm and Cancel; cancelling leaves the switch exactly where it was, and nothing is written.

Turning something back **on** is never confirmed, so the guard never gets in the way of resuming a schedule.

The confirmation is a card-side guard only. Disabling a schedule from its `switch.<schedule>` entity, from the `chronos.schedule_toggle` service or by voice goes through untouched, so unattended automations keep working exactly as before.

Turn the setting off if you find the dialog repetitive; the switches then behave as they did before.

---

### Appearance

The **Appearance** settings control the navigation layout and how dense the Chronos interface is.

**Navigation** picks where the menu lives:

| Option | Description |
|---|---|
| Top bar (default) | Menu, clock and screen title merged into one horizontal row of icons. The active entry expands and shows its label. On narrow screens the row scrolls sideways. Frees the sidebar width for content, especially on phones. |
| Sidebar (classic) | The original left sidebar with the topbar above the content. |

**Density**:

| Option | Description |
|---|---|
| Comfortable | More spacing, easier to read |
| Compact | More information visible on screen |

The default timeline option chooses which editor section opens first:

- Linear.
- Radial.
- List.

---

### Device colors

![Settings colors](images/settings3.PNG)

The **Device colors** settings control how devices are represented in timelines and cards.

For lights, Chronos can use the real RGB color from Home Assistant when available.

For thermostats and water heaters, Chronos can use temperature gradients.

Example:

| Temperature range | Example color meaning |
|---|---|
| Low temperature | Blue |
| Comfort temperature | Green |
| High temperature | Yellow |
| Very high temperature | Red |

Climate presets and fan modes have their own color pickers in **Climate preset modes** and **Climate fan modes**. The `auto` and `quiet` fan modes default to the colors of the `eco` and `sleep` presets; `low`, `medium`, `high` and numeric levels (1-5) use the **Fan** start → end gradient.

You can customize thresholds and colors to match your preferences.

---

### Sidebar entry

Chronos is also listed in the Home Assistant sidebar, at `/chronos`, as a full-screen page: the same application as the card, without a dashboard around it. On a phone this is the comfortable way to edit schedules; the button at the top left opens the Home Assistant menu, since HA draws no toolbar of its own on a custom panel.

The entry does not replace the cards. The full card, the single-screen embeds and the schedule status card keep working on your dashboards, and any change made in the panel shows up there immediately. **Entry in the Home Assistant sidebar**, under `Settings → Appearance`, removes or restores the entry on the spot, for people who prefer the cards alone.

## Scene schedules

Scene schedules are used to activate one or more Home Assistant scenes at specific times.

Scenes are not managed from the normal device list. They have a dedicated schedule type.

Example:

```text
07:00    activate Morning scene
20:30    activate Evening scene
23:30    activate Night scene
```

A single time block can activate multiple scenes.

Use scene schedules when you already have Home Assistant scenes and you want Chronos to decide when they should run.

### Apply on demand

The scene picker lists each scene with the devices it controls underneath its name, so scenes with similar names are easy to tell apart; the search box also matches those device names.

By default a scene block activates the scene when the block starts, which turns on every light the scene controls. If you would rather the scene apply only to lights you actually switch on, enable **Apply on demand**: it is the button next to the "Activate scene" action in the block detail panel (it turns amber when on).

With it on:

- Chronos does not activate the scene at the start of the block, so nothing turns on by itself.
- When one of the scene's member entities is switched on during the block window (by you, or by any other automation), Chronos applies the scene at that moment, so the light you just turned on takes the scene's colour and brightness.
- If a member is already on when the block starts, the scene is applied to it right away.

The watcher lasts only for the block window and re-arms automatically after a Home Assistant restart. Typical use: an "evening ambience" scene that should shape the living-room lights whenever they come on between sunset and midnight, without switching them on at sunset.

---

## Automation schedules

Automation schedules are used to control Home Assistant automations.

Each block can:

- Turn on one or more automations.
- Turn off one or more automations.
- Trigger one or more automations.

Use automation schedules when you want to enable, disable or manually trigger existing automations based on time, sun position or rules.

---

## Service schedules

Service schedules call any Home Assistant service at specific times. Each block holds a service path and an optional JSON payload.

Example:

```text
07:30    mqtt.publish        {"topic": "home/wake", "payload": "on"}
03:00    backup.create       {}
20:00    script.evening_run  {}
```

Use service schedules for actions that are not tied to a single device, such as backups, MQTT messages, scripts or debug style invocations. If the service path is wrong, the error is recorded in the History section.

---

## Irrigation

Irrigation schedules drive valve entities. A start block opens valves; Chronos closes them for you. There are two modes.

**Global timed mode** is the default. Every valve in the block opens at the same time and closes automatically after the block duration in minutes. A block without a valid duration keeps the old behavior of opening the valves and leaving them open.

**Per valve sequential mode** opens the valves one at a time, each for its own number of minutes, then moves to the next. The total program length is the sum of the individual times. This suits multi station controllers where stations must run one after another because of water pressure limits.

Both modes are restart safe. If Home Assistant restarts while watering, any valves left open are closed defensively on the next start and the event is recorded in History. Only one timed program per schedule runs at a time, so a re trigger while watering does not start a second timer on the same valves.

A valve that is offline (unavailable) when its close command is due does not lose the close: Chronos arms an off-recall and closes it as soon as it comes back online, even across a Home Assistant restart. See the off-recall paragraph in the Troubleshooting section.

To skip watering when rain is likely, add a rule such as `forecast.rain_6h > 2` with the skip effect on the watering block.

---

## History section

The **History** section is a log of everything Chronos has dispatched. It is the place to look when a schedule did not behave as expected.

You can filter by date range, by schedule, by kind (block or rule) and by outcome (success or error). A daily bar chart summarizes activity, and a detailed list shows each event with its time, action, target entity and any error message. Integration restarts and defensive valve closures are recorded here too.

---

## Duplicate, export and import

You can reuse schedules without rebuilding them.

- **Duplicate** copies an existing schedule. The copy button in the schedule editor, and the first step of the wizard, open a dialog where you adjust the name, devices, days and whether to copy the rules before the copy is created. Copies start disabled.
- **Export** saves a schedule as a JSON file from the schedule editor. Device links are exported as entity ids, and the rules targeting the schedule travel with it.
- **Import** reads a JSON export in the first step of the wizard, by pasting it or choosing a file. Devices are re matched by entity id; any that do not exist on this instance are reported so you can import and link them. Imported schedules start disabled.

Exports stay compatible across versions, so a schedule exported from one Home Assistant instance can be imported into another.

---

## Controlling Chronos from Home Assistant

Chronos exposes each schedule as Home Assistant entities and also offers services for automations.

### Entities

Every schedule becomes three entities, grouped under a single **Chronos Scheduler** device:

| Entity | Type | What it does |
|---|---|---|
| `switch.<schedule>` | Switch | Enable or disable the schedule, same as the toggle in the card. Not covered by the `Settings → Safety` confirmation, which only guards the card. |
| `binary_sensor.<schedule>_active` | Binary sensor (running) | On while a block is running right now. |
| `sensor.<schedule>_next_change` | Sensor (timestamp) | When the schedule next changes, a block starting or ending. Its attributes carry the current action, the running block window, and the device count. |

Put these on any dashboard with the native tile or entities cards, use them as automation triggers and conditions, or control them by voice, without embedding the whole Chronos card. The entities are keyed on the schedule's internal id, so renaming a schedule updates the name without breaking automations. Creating or deleting a schedule adds or removes its entities immediately, with no restart. For sun-anchored blocks the next-change time on future days is approximate.

### Embedding a single view on a dashboard

Besides the entities, you can place a single Chronos screen on a normal dashboard as a compact card, with no sidebar or top bar. Add a manual card with:

```yaml
type: custom:chronos-card
view: live
```

`view` accepts `live`, `week`, `overview` and `history` (the display-oriented screens; any screen name works). Drop several such cards to build your own layout, for example the Live status next to the Week view. A card without `view` shows the full Chronos app as usual. The "Edit card" dialog exposes this as the **Embed single view** dropdown.

### Schedule status card

For a focused, non-interactive recap of one schedule, add a second card type, `custom:chronos-schedule-card`:

```yaml
type: custom:chronos-schedule-card
schedule: a1b2c3d4
```

Copy the schedule id from the editor's ID chip (or pick the schedule in the card's "Edit card" dialog). The card shows, from top to bottom:

- The schedule name and whether it is active.
- **Now**: the action running right now and until when.
- **Next**: the next change.
- A **timeline bar** in the variant you choose (linear, radial or list).
- A simple **status list**: active, devices, rules, days and period.
- A **last activity** line: last run and last error, as relative time.
- An **activity log**: recent state changes and activations in green, retriggers in amber, errors in red.

An optional **alarm glow** pulses a red ring around the card while the most recent activity is an error, and clears itself as soon as the schedule runs successfully again. The card is display-only, so it is safe on a shared or wall dashboard; every section can be turned off in the card editor, and the colors follow your Home Assistant theme.

A `select` entity holds the current mode. Each schedule also has a `button` entity, `<name> skip today`, which pauses it until midnight, and the status sensor exposes `paused_until` while a pause is active.

### Services

To drive Chronos from automations or scripts:

| Service | What it does |
|---|---|
| `chronos.schedule_toggle` | Enables or disables a schedule, same as the switch entity. Target by `name` (case-insensitive, must be unique among your schedules) or by `schedule_id`. |
| `chronos.pause` | Pauses a schedule until a date and time (`until`), or until midnight when `until` is empty, the same as Skip today. Target by `schedule_id` or by unique `name`. What Chronos switched on is switched off first. |
| `chronos.resume` | Ends a pause now. The active block, if any, is applied at once. |
| `chronos.set_mode` | Switches between `home`, `away` and `holiday`. Schedules restricted to other modes stop and what they switched on is switched off; schedules of the new mode apply at once. |
| `chronos.fire_block` | Fires the currently active block of a schedule immediately, bypassing rules. Useful for testing. It does not bypass the schedule itself: a disabled schedule, or one not scheduled today, answers with the reason instead of firing. |

Example, pausing irrigation while a vacation flag is on:

```yaml
automation:
  - alias: Pause irrigation on vacation
    triggers:
      - trigger: state
        entity_id: input_boolean.vacation
        to: "on"
    actions:
      - action: chronos.schedule_toggle
        data:
          name: Garden irrigation
          enabled: false
```

If two schedules share the same name, the service refuses to guess: it logs a warning listing the matching ids, and you switch to `schedule_id`. To find a schedule's id, open it in the editor and click the monospace ID chip in the header, which copies it to the clipboard.

---

## Troubleshooting

### The card shows a different time than my phone

Schedules run on the Home Assistant server's clock: a block at 09:00 starts at 09:00 in the server's time zone. The card therefore shows every schedule time on that clock, the "now" line, today's day in the week view, sunrise and sunset, and the end of a "Skip today" pause, even when you open it from a phone or a computer set to another zone. When the two clocks differ, the clock at the top of the card adds the server's city (hover it for the full zone name) so it is clear which time you are looking at. A date and time typed in the pause window is read on the server's clock too.

### My schedule does not run

Check the following:

- The schedule is enabled.
- The current day is selected in the Repeat section.
- The current date is inside the yearly date range, if enabled.
- The target device is still available in Home Assistant.
- The active block targets the correct device.
- A rule is not skipping the block.

Then open the **Live status** section to see what Chronos is doing right now.

---

### My block is skipped

Open the schedule and check the **Rules** section.

A rule may be active and may be skipping the block because its condition is true.

Examples:

```text
Heating skipped because forecast.temp_min_today > 22°C
Irrigation skipped because condition is rainy
```

---

### A device was offline when its block fired

Home Assistant accepts service calls for unavailable entities without erroring, so before v1.21 the History screen recorded a false "ok" for devices that were offline at dispatch. Now the entry says the device was offline, and the **offline recall** retries the action automatically when the entity comes back online, as long as the block is still active at that moment (a light never turns on hours late because its bulb reconnected at 3 AM: when the block window has ended, the recall expires with a note in History).

Outcome colors in History: a pending recall is recorded as a yellow **warning** (the activation was missed but a retry is armed), and it only turns into a red **error** in a final entry if the recall expires or gives up. Successful retries append a green ok entry.

The recall only arms for devices that were offline at dispatch. It never re-applies actions to devices that were online and were changed manually. Irrigation valves are excluded by design. Settings → Execution behavior lets you turn the recall off or change the maximum number of attempts (default 3). Auto-off timers are honoured: a lamp recovered late still switches off after its configured minutes.

Missed switch-offs get stronger treatment. When an auto-off timer fires (or an irrigation program closes its valves) and the device is offline at that moment, the command would be silently lost and the device would stay on. Chronos records the failure in History and arms an **off-recall**: the device is switched off as soon as it comes back online, regardless of whether the block has ended in the meantime, because switching off late is the safe direction (a valve left open is running water). The off-recall is always on, is not affected by the recall setting above, survives a Home Assistant restart (the pending switch-off is persisted and picked up at startup), and gives up only after 12 hours offline, with a note in History asking you to check the device.

### The card shows load errors right after Home Assistant restarts

Right after a restart the frontend can reconnect before the Chronos integration has finished loading, so the first requests fail with "Unknown command". The card retries automatically with increasing delays for about half a minute and recovers on its own; there is no need to clear the app cache (that old workaround only worked because it forced a reload). If the errors persist beyond a minute, check Settings → Devices & Services to confirm the integration actually loaded.

### The timeline looks different from the screenshots

Chronos has three schedule editor sections:

- Linear.
- Radial.
- List.

They are only different visual representations of the same schedule.

You can switch between them inside the schedule editor or choose the default one in Settings.

---

### I cannot find scenes or automations in Manage devices

This is expected.

Scenes and automations use dedicated schedule types.

Create them from the Overview section using:

- **Schedule scenes**
- **Schedule automations**

---

### I changed something but nothing happens

Check the following:

- Changes were saved.
- The schedule is enabled.
- The selected block is currently active.
- The target device is available in Home Assistant.
- A rule is not overriding the normal behavior.

If command error notifications are enabled, Chronos can notify you when a Home Assistant service call fails.

---

## Recommended first test

For the first test, start with a simple light schedule.

Example:

```text
18:00 → 23:00    turn on light
23:00 → 23:55    turn off light
```

After this works, try adding:

- A second block.
- A rule.
- Multiple devices.
- The Week view.
- The Live status section.

Once the basic workflow is clear, you can create more advanced schedules for heating, irrigation, blinds, water heaters, scenes and automations.

