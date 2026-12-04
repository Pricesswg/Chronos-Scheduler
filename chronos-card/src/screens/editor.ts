import { LitElement, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { chronosStyles } from "../styles";
import { icon, deviceIcon } from "../icons";
import { getActionsForType, getActionDef, actionLabel, actionColor, KIND_COLORS, defaultAction } from "../actions";
import { fmtHour, getDays, DEVICE_TYPES, computeRepeat, resolveBlockTime, onceWindow, fmtOnce, serverTodayIso } from "../utils";
import { GROUP_PALETTE, groupColor, groupInk, knownGroups } from "../grouping";
import { exportSchedule } from "../transfer";
import { CARD_VERSION } from "../version";
import { t, actionDefLabel, actionValueLabel, actionExtraLabel, deviceTypeLabel } from "../i18n";
import type { ChronosCard } from "../chronos-card";
import type { Block, Schedule } from "../types";
import "../timeline";

/** Device types whose turn_on block offers the auto-off timer. Kept in sync
 * with AUTO_OFF_SERVICE in the backend's const.py. */
const AUTO_OFF_TYPES = ["light", "plug", "fan", "thermostat"];

@customElement("chronos-editor")
export class ChronosEditor extends LitElement {
  static styles = chronosStyles;

  @property({ attribute: false, hasChanged: () => true }) card!: ChronosCard;
  @property({ type: Number }) nowHour = 0;

  @state() private _selectedBlockIdx = 0;
  @state() private _selectedRuleIdx: number = -1;
  /** Id of a second schedule drawn on the timeline for comparison, "" =
   * none. View-only and not persisted: it is a reading aid, not config. */
  @state() private _compareId = "";

  /** Presence simulation: the block stops being "one state for the whole
   * window" and becomes several activations at times drawn for the day. The
   * user caps how many and how long; the minutes and the device are ours. */
  /** The overview group (issue #24): free text, with the groups already in
   * use offered as chips so names stay consistent without a group list. */
  private _renderGroupField(schedule: any) {
    const current = (schedule.group || "").trim();
    const others = knownGroups(this.card._schedules).filter((g) => g !== current);
    return html`
      <div class="row" style="gap:6px;margin-top:4px;flex-wrap:wrap;align-items:center" data-role="group">
        <span class="text-xs text-mute" style="display:inline-flex;align-items:center;gap:4px">${icon("hash", 11)} ${t("editor.group.label")}</span>
        <input class="input" style="max-width:200px;padding:4px 8px;font-size:12.5px" .value=${schedule.group || ""}
          placeholder="${t("editor.group.placeholder")}" title="${t("editor.group.hint")}"
          @input=${(e: InputEvent) => this.card.updateScheduleLocal(schedule.id, { group: (e.target as HTMLInputElement).value })}/>
        ${others.map((g) => {
          const hex = groupColor(this.card._settings, g);
          return html`
          <button class="chip" data-group="${g}" style="cursor:pointer;${hex ? `background:${hex};color:${groupInk(hex)};border-color:transparent` : ""}" title="${t("editor.group.use", { name: g })}"
            @click=${() => this.card.updateScheduleLocal(schedule.id, { group: g })}>${g}</button>`;
        })}
      </div>
      ${current ? this._renderGroupPalette(current) : nothing}
    `;
  }

  /** Colour of the current group's tag: a fixed palette plus "none". The
   * choice is saved at once in the settings, not with the schedule, because
   * the colour belongs to the group name. */
  private _renderGroupPalette(group: string) {
    const active = groupColor(this.card._settings, group);
    return html`
      <div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap;align-items:center" data-role="group-color">
        <span class="text-xs text-mute">${t("editor.group.color")}</span>
        <button class="group-swatch" data-color="" data-active="${!active}" title="${t("editor.group.color.none")}"
          style="background:var(--bg-sunken);border-style:dashed" @click=${() => this.card.setGroupColor(group, null)}>${active ? "" : icon("check", 10)}</button>
        ${GROUP_PALETTE.map((hex) => html`
          <button class="group-swatch" data-color="${hex}" data-active="${active === hex}" title="${hex}"
            style="background:${hex};color:${groupInk(hex)}" @click=${() => this.card.setGroupColor(group, hex)}>${active === hex ? icon("check", 10) : ""}</button>`)}
      </div>
    `;
  }

  /** Why the schedule cannot be saved with its dates, or "". A last date
   * already behind us would disable the schedule as soon as it is saved. */
  private _onceError(schedule: any): string {
    const w = onceWindow(schedule);
    return w && w.to < serverTodayIso() ? t("editor.once.past") : "";
  }

  /** Single-date schedule (issue #33): dates with their year instead of the
   * weekly repeat; the backend disables it after the last block. */
  private _renderOnce(schedule: any) {
    const w = onceWindow(schedule);
    const today = serverTodayIso();
    const set = (from: string, to: string) =>
      this.card.updateScheduleLocal(schedule.id, { once: { from, to: to < from ? from : to } });
    const err = this._onceError(schedule);
    return html`
      <div class="field" style="margin-bottom:12px" data-role="once">
        <div class="row" style="gap:10px;align-items:center">
          <label class="switch">
            <input type="checkbox" .checked=${!!w}
              @change=${(e: Event) => this.card.updateScheduleLocal(schedule.id, {
                once: (e.target as HTMLInputElement).checked ? { from: today, to: today } : null,
              })}/>
            <span class="switch__track"></span>
            <span class="switch__thumb"></span>
          </label>
          <span class="text-sm fw-600">${t("editor.once.label")}</span>
        </div>
        ${w ? html`
          <div class="row" style="gap:10px;margin-top:10px;flex-wrap:wrap;align-items:flex-end">
            <div class="field" style="margin:0">
              <label class="field__label">${t("editor.once.from")}</label>
              <input class="input mono" type="date" data-role="once-from" min="${today}" .value=${w.from}
                @change=${(e: Event) => { const v = (e.target as HTMLInputElement).value; if (v) set(v, w.to); }}/>
            </div>
            <div class="field" style="margin:0">
              <label class="field__label">${t("editor.once.to")}</label>
              <input class="input mono" type="date" data-role="once-to" min="${w.from}" .value=${w.to}
                @change=${(e: Event) => { const v = (e.target as HTMLInputElement).value; if (v) set(w.from, v); }}/>
            </div>
          </div>
          <span class="field__hint" style="display:block;margin-top:6px">${t("editor.once.hint")}</span>
          ${err ? html`<span class="field__hint" data-role="once-error" style="display:block;color:var(--danger)">${err}</span>` : nothing}
        ` : nothing}
      </div>
    `;
  }

  /** Modes the schedule runs in. All three selected means no restriction
   * and is stored as an empty list; the last one cannot be switched off. */
  private _renderModes(schedule: any) {
    const all = this.card.modes().map((m) => m.id);
    const active: string[] = schedule.modes?.length ? schedule.modes : all;
    const toggle = (m: string) => {
      const next = active.includes(m) ? active.filter((x) => x !== m) : [...active, m];
      if (!next.length) return;
      this.card.updateScheduleLocal(schedule.id, { modes: next.length === all.length ? [] : all.filter((x) => next.includes(x)) });
    };
    return html`
      <div class="field" style="margin-top:14px" data-role="modes">
        <label class="field__label">${t("editor.modes.label")}</label>
        <div class="row" style="gap:6px">
          ${all.map((m) => html`
            <button class="chip" data-mode="${m}" data-active="${active.includes(m)}"
              style="cursor:pointer;${active.includes(m) ? "background:var(--accent);color:var(--on-accent);border-color:transparent" : ""}"
              @click=${() => toggle(m)}>${this.card.modeName(m)}</button>
          `)}
        </div>
        <span class="field__hint">${t("editor.modes.hint")}</span>
      </div>
    `;
  }

  private _renderBlockPresence(schedule: any, block: Block, typeActions: any[]) {
    // Needs something to switch off again, so only device types with an off.
    if (!typeActions.some((a) => a.kind === "off")) return nothing;
    const on = block.action?.mode === "presence";
    const num = (v: any, d: number) => (v === undefined || v === null || v === "" ? d : v);
    return html`
      <div class="field">
        <div class="row" style="gap:10px;align-items:center">
          <label class="switch">
            <input type="checkbox" .checked=${on}
              @change=${(e: Event) => this._setBlockPresence(schedule.id, (e.target as HTMLInputElement).checked)}/>
            <span class="switch__track"></span>
            <span class="switch__thumb"></span>
          </label>
          <span class="text-sm fw-600">${t("editor.presence.label")}</span>
        </div>
        <span class="field__hint" style="display:block;margin-top:4px">${t("editor.presence.hint")}</span>
        ${on && this.card.modes().some((m) => m.id === "away") && !(schedule.modes?.length === 1 && schedule.modes[0] === "away") ? html`
          <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center">
            <span class="text-xs text-mute">${t("editor.presence.away_hint")}</span>
            <button class="btn btn--sm" data-action="only-away" @click=${() => this.card.updateScheduleLocal(schedule.id, { modes: ["away"] })}>
              ${icon("moon", 12)} ${t("editor.presence.away_button", { mode: this.card.modeName("away") })}
            </button>
          </div>` : nothing}
        ${on ? html`
          <div class="row" style="gap:10px;margin-top:10px;flex-wrap:wrap;align-items:flex-end">
            <div class="field" style="margin:0">
              <label class="field__label">${t("editor.presence.cycles")}</label>
              <input class="input mono" type="number" min="1" max="12" step="1" style="width:90px"
                .value=${String(num(block.action?.presence_cycles, 3))}
                @change=${(e: Event) => this._setPresenceField(schedule.id, "presence_cycles", parseInt((e.target as HTMLInputElement).value, 10), 1, 12)}/>
            </div>
            <div class="field" style="margin:0">
              <label class="field__label">${t("editor.presence.min")} <span class="text-mute">(min)</span></label>
              <input class="input mono" type="number" min="1" max="600" step="5" style="width:100px"
                .value=${String(num(block.action?.presence_min_min, 20))}
                @change=${(e: Event) => this._setPresenceField(schedule.id, "presence_min_min", parseFloat((e.target as HTMLInputElement).value), 1, 600)}/>
            </div>
            <div class="field" style="margin:0">
              <label class="field__label">${t("editor.presence.max")} <span class="text-mute">(min)</span></label>
              <input class="input mono" type="number" min="1" max="600" step="5" style="width:100px"
                .value=${String(num(block.action?.presence_max_min, 90))}
                @change=${(e: Event) => this._setPresenceField(schedule.id, "presence_max_min", parseFloat((e.target as HTMLInputElement).value), 1, 600)}/>
            </div>
          </div>
          <span class="field__hint" style="display:block;margin-top:6px">${t("editor.presence.devices_hint")}</span>
        ` : nothing}
      </div>
    `;
  }

  private _setBlockPresence(schedId: string, on: boolean) {
    this._patchBlock(schedId, (b) => {
      if (on) {
        b.action.mode = "presence";
        if (b.action.presence_cycles === undefined) b.action.presence_cycles = 3;
        if (b.action.presence_min_min === undefined) b.action.presence_min_min = 20;
        if (b.action.presence_max_min === undefined) b.action.presence_max_min = 90;
        // Presence drives both edges itself, so the end-edge flag would only
        // fight it.
        delete b.action.trigger;
        delete b.action.end_action;
      } else {
        delete b.action.mode;
        delete b.action.presence_cycles;
        delete b.action.presence_min_min;
        delete b.action.presence_max_min;
      }
    });
  }

  private _setPresenceField(schedId: string, key: string, value: number, lo: number, hi: number) {
    if (isNaN(value)) return;
    this._patchBlock(schedId, (b) => { b.action[key] = Math.max(lo, Math.min(hi, value)); });
  }

  /** Does the block act only when it starts, or on both edges? Off by
   * default, so nothing changes for existing blocks; the end action is a
   * free choice (pre-filled with the device's off, which is what most
   * people want) because the sensible end state depends on the device. */
  private _renderBlockTrigger(schedule: any, block: Block, typeActions: any[]) {
    const offAction = typeActions.find((a) => a.kind === "off");
    // No meaningful "end" for scenes, helpers or service calls.
    if (!offAction) return nothing;
    const dt = schedule.device_type;
    const both = block.action?.trigger === "both";
    const endId = block.action?.end_action?.id || "";
    const endDef = typeActions.find((a) => a.id === endId);
    return html`
      <div class="field">
        <div class="row" style="gap:10px;align-items:center">
          <label class="switch">
            <input type="checkbox" .checked=${both}
              @change=${(e: Event) => this._setBlockTrigger(
                schedule.id,
                (e.target as HTMLInputElement).checked ? "both" : "start",
                offAction.id,
              )}/>
            <span class="switch__track"></span>
            <span class="switch__thumb"></span>
          </label>
          <span class="text-sm fw-600">${t("editor.trigger.label")}</span>
        </div>
        <span class="field__hint" style="display:block;margin-top:4px">${t("editor.trigger.hint")}</span>
        ${both ? html`
          <div class="row" style="gap:10px;align-items:flex-start;margin-top:10px;flex-wrap:wrap">
            <select class="select" style="max-width:220px"
              @change=${(e: Event) => this._setBlockEndAction(schedule.id, (e.target as HTMLSelectElement).value, typeActions)}>
              ${typeActions.map((a) => html`
                <option value="${a.id}" ?selected=${endId === a.id}>${actionDefLabel(dt, a.id, a.label)}</option>
              `)}
            </select>
            ${endDef?.value?.type === "number" ? html`
              <input class="input mono" type="number" style="width:120px"
                min="${endDef.value.min ?? 0}" max="${endDef.value.max ?? 100}" step="${endDef.value.step ?? 1}"
                .value=${String(block.action?.end_action?.value ?? endDef.value.default ?? "")}
                @change=${(e: Event) => this._setBlockEndValue(schedule.id, parseFloat((e.target as HTMLInputElement).value))}/>
            ` : endDef?.value?.type === "enum" ? html`
              <select class="select" style="max-width:180px"
                @change=${(e: Event) => this._setBlockEndValue(schedule.id, (e.target as HTMLSelectElement).value)}>
                ${(endDef.value.options || []).map((o: string) => html`
                  <option value="${o}" ?selected=${String(block.action?.end_action?.value ?? "") === o}>${o}</option>
                `)}
              </select>
            ` : nothing}
          </div>
        ` : nothing}
      </div>
    `;
  }

  /** Random shift: the block moves by up to N minutes, by an amount that is
   * drawn once per day and then stays put. For presence simulation. */
  private _renderBlockJitter(schedule: any, block: Block) {
    return html`
      <div class="field">
        <label class="field__label">${t("editor.jitter.label")} <span class="text-mute">(min)</span></label>
        <div class="row" style="gap:10px;align-items:center">
          <input class="input" type="number" min="0" max="120" step="5" style="width:110px"
            .value=${String(block.jitter_min ?? "")} placeholder="—"
            @change=${(e: Event) => {
              const v = parseFloat((e.target as HTMLInputElement).value);
              this._setBlockJitter(schedule.id, !isNaN(v) && v > 0 ? Math.min(v, 120) : null);
            }}/>
          <span class="field__hint" style="margin:0">${t("editor.jitter.hint")}</span>
        </div>
      </div>
    `;
  }

  private _patchBlock(schedId: string, patch: (b: any) => void) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const blocks = sched.blocks.map((b, i) => {
      if (i !== this._selectedBlockIdx) return b;
      const nb = { ...b, action: { ...(b.action || {}) } };
      patch(nb);
      return nb;
    });
    this.card.updateBlocksLocal(schedId, blocks);
  }

  private _setBlockTrigger(schedId: string, trigger: "start" | "both", defaultEndId: string) {
    this._patchBlock(schedId, (b) => {
      if (trigger === "both") {
        b.action.trigger = "both";
        if (!b.action.end_action?.id) b.action.end_action = { id: defaultEndId };
      } else {
        delete b.action.trigger;
        delete b.action.end_action;
      }
    });
  }

  private _setBlockEndAction(schedId: string, actionId: string, typeActions: any[]) {
    const def = typeActions.find((a) => a.id === actionId);
    this._patchBlock(schedId, (b) => {
      b.action.end_action = { id: actionId };
      if (def?.value?.default !== undefined) b.action.end_action.value = def.value.default;
    });
  }

  private _setBlockEndValue(schedId: string, value: number | string) {
    if (typeof value === "number" && isNaN(value)) return;
    this._patchBlock(schedId, (b) => {
      b.action.end_action = { ...(b.action.end_action || { id: "" }), value };
    });
  }

  private _setBlockJitter(schedId: string, minutes: number | null) {
    this._patchBlock(schedId, (b) => {
      if (minutes) b.jitter_min = minutes;
      else delete b.jitter_min;
    });
  }

  /** Two irrigation programs that can end up watering together once their
   * scale rules max out: same water line, so it is worth flagging at design
   * time rather than discovering it on the first hot day. */
  /** Devices whose type is not the schedule's. Older versions of the wizard
   * let a schedule mix types; Chronos sends the schedule type's commands
   * (e.g. switch.turn_off) to every device, and Home Assistant ignores them on
   * an entity of another domain, silently. Said here so the user can move
   * them to a schedule of their own type. */
  private _renderForeignDevices(devices: any[], deviceType: string) {
    const foreign = devices.filter((d) => d.type !== deviceType);
    if (!foreign.length) return nothing;
    const typeName = deviceTypeLabel(deviceType, DEVICE_TYPES[deviceType]?.label || deviceType);
    return html`
      <div class="text-xs" data-foreign="${foreign.length}" style="display:flex;gap:8px;align-items:flex-start;margin-top:10px;padding:8px 10px;border-radius:var(--r-md);background:color-mix(in srgb, var(--danger) 10%, transparent);color:var(--danger)">
        ${icon("info", 12)}
        <div>
          <div class="fw-600">${t("editor.foreign.title", { type: typeName })}</div>
          ${foreign.map((d) => html`<div style="margin-top:2px">${t("editor.foreign.item", {
            device: d.alias, type: deviceTypeLabel(d.type, DEVICE_TYPES[d.type]?.label || d.type),
          })}</div>`)}
          <div style="margin-top:4px">${t("editor.foreign.fix")}</div>
        </div>
      </div>
    `;
  }

  /** Devices this schedule shares with other enabled schedules during one
   * of its blocks (see ChronosCard.deviceConflictWarnings). */
  private _renderConflictWarning(schedule: any) {
    const warnings = this.card.deviceConflictWarnings(schedule);
    if (!warnings.length) return nothing;
    return html`
      <div class="text-xs" data-conflicts="${warnings.length}" style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;padding:8px 10px;border-radius:var(--r-md);background:color-mix(in srgb, var(--danger) 10%, transparent);color:var(--danger)">
        ${icon("info", 12)}
        <div>
          <div class="fw-600">${t("editor.conflict.title")}</div>
          ${warnings.map((w) => html`<div style="margin-top:2px">${w}</div>`)}
        </div>
      </div>
    `;
  }

  private _renderOverlapWarning(schedule: any) {
    const warnings = this.card.irrigationOverlapWarnings(schedule);
    if (!warnings.length) return nothing;
    return html`
      <div class="text-xs" style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;padding:8px 10px;border-radius:var(--r-md);background:color-mix(in srgb, var(--warn) 12%, transparent);color:var(--warn)">
        ${icon("info", 12)}
        <div>
          <div class="fw-600">${t("editor.irrigation.overlap.title")}</div>
          ${warnings.map((w) => html`<div style="margin-top:2px">${w}</div>`)}
        </div>
      </div>
    `;
  }

  /** The schedule currently overlaid for comparison, if it still exists. */
  private _compareSchedule() {
    if (!this._compareId) return null;
    return this.card._schedules.find((s) => s.id === this._compareId) || null;
  }

  /** Picker for the comparison overlay: every other schedule, so two
   * irrigation zones (or heating vs ventilation) can be read against each
   * other without leaving the editor. */
  private _renderComparePicker(schedule: any) {
    const others = this.card._schedules.filter((s) => s.id !== schedule.id);
    if (!others.length) return nothing;
    return html`
      <select class="select" style="max-width:200px" title="${t("editor.compare.hint")}"
        @change=${(e: Event) => { this._compareId = (e.target as HTMLSelectElement).value; }}>
        <option value="" ?selected=${!this._compareId}>${t("editor.compare.none")}</option>
        ${others.map((s) => html`
          <option value="${s.id}" ?selected=${this._compareId === s.id}>${t("editor.compare.with", { name: s.name })}</option>
        `)}
      </select>
    `;
  }
  @state() private _confirmDelete = false;
  /** Transient check-mark feedback after copying the schedule id chip. */
  @state() private _idCopied = false;
  /** Free-text filter applied to the entity multi-select chip grid. Kept on
   * the editor instance so the search box doesn't lose focus across re-renders. */
  @state() private _entitySearch = "";

  render() {
    const schedule = this.card._schedules.find((s) => s.id === this.card._selectedId) || this.card._schedules[0];
    if (!schedule) return html`<div class="text-mute" style="padding:40px;text-align:center">${t("overview.no_schedules")}</div>`;

    const block = schedule.blocks[this._selectedBlockIdx];
    const devices = (schedule.device_ids || []).map((id) => this.card._devices.find((d) => d.id === id)).filter(Boolean);
    const deviceType = schedule.device_type;
    const typeDef = DEVICE_TYPES[deviceType] || { label: deviceType };
    const availableActions = getActionsForType(deviceType);
    const currentActionDef = block?.action ? getActionDef(deviceType, block.action.id) : null;
    const isDirty = this.card.isDirty;
    const onceErr = this._onceError(schedule);
    // Global rules projected onto this schedule (target block_index inlined).
    const schedRules = this.card.rulesForSchedule(schedule.id);
    // Per-schedule view preference; schedules without one follow the global
    // default from Settings.
    const timelineVariant =
      schedule.timeline_variant ?? this.card._settings?.default_timeline_variant ?? "linear";

    return html`
      <div class="col" style="gap:18px">
        <div class="sp-between" style="align-items:flex-start;flex-wrap:wrap;row-gap:10px">
          <div style="min-width:0;flex:1 1 280px">
            <button class="btn btn--ghost btn--sm" @click=${() => this.card.navigate("overview")} style="margin-bottom:6px">
              ${icon("chevron-left", 14)} ${t("nav.overview")}
            </button>
            <input class="input" .value=${schedule.name}
              @input=${(e: InputEvent) => this.card.updateScheduleLocal(schedule.id, { name: (e.target as HTMLInputElement).value })}
              style="font-size:22px;font-weight:700;letter-spacing:-0.02em;border:1px solid transparent;background:transparent;padding:4px 8px;margin-left:-8px;width:100%;max-width:460px"/>
            ${this._renderGroupField(schedule)}
            <div class="row" style="margin-top:6px;gap:10px;flex-wrap:wrap">
              <span class="chip ${schedule.enabled ? "chip--on" : ""}"><span class="chip__dot"></span>${schedule.enabled ? t("schedule.active") : t("schedule.disabled")}</span>
              ${schedule.enabled && this.card.isPaused(schedule) ? html`<span class="chip chip--paused">${icon("pause", 11)} ${t("pause.badge", { when: this.card.pausedLabel(schedule) })}</span>` : nothing}
              ${onceWindow(schedule)
                ? html`<span class="chip chip--once" data-role="once-chip">${icon("calendar", 11)} ${t("schedule.once.chip", { when: fmtOnce(schedule) })}</span>`
                : html`<span class="chip">${icon("repeat", 11)} ${computeRepeat(schedule.days)}</span>`}
              <span class="chip chip--accent">${deviceIcon(deviceType, 11)} ${deviceTypeLabel(deviceType, typeDef.label)}</span>
              ${!["scene", "automation", "service"].includes(deviceType)
                ? (devices.length === 0
                    ? html`<span class="chip" style="background:color-mix(in srgb, var(--danger) 15%, transparent);color:var(--danger);border-color:color-mix(in srgb, var(--danger) 35%, transparent)" title="${t("editor.no_devices.tooltip")}">
                        ${icon("info", 11)} ${t("editor.no_devices")}
                      </span>`
                    : html`<span class="chip">${icon("device", 11)} ${devices.length}</span>`)
                : nothing}
              ${schedRules.filter((r) => r.active).length > 0
                ? html`<span class="chip chip--weather">${icon("cloud", 11)} ${t("overview.rules_count", { n: schedRules.filter((r) => r.active).length })}</span>`
                : nothing}
              <span class="chip mono" style="cursor:pointer" title="${t("editor.id_chip.title")}"
                @click=${() => this._copyScheduleId(schedule.id)}>
                ${icon(this._idCopied ? "check" : "copy", 11)} ${schedule.id}
              </span>
            </div>
          </div>
          <div class="row" style="gap:10px;min-width:0;flex-wrap:wrap">
            <label class="switch">
              <input type="checkbox" .checked=${schedule.enabled} @change=${(e: Event) => {
                const el = e.target as HTMLInputElement;
                this.card.doToggleSchedule(schedule.id, el.checked, el);
              }}/>
              <span class="switch__track"></span>
              <span class="switch__thumb"></span>
            </label>
            <button class="btn" data-action="pause" title="${this.card.isPaused(schedule) ? t("pause.resume") : t("pause.button")}"
              @click=${() => this.card.isPaused(schedule) ? this.card.doPauseSchedule(schedule.id, null) : this.card.openPauseModal(schedule.id)}>
              ${icon(this.card.isPaused(schedule) ? "play" : "pause", 14)} ${this.card.isPaused(schedule) ? t("pause.resume") : t("pause.button")}
            </button>
            <button class="btn" @click=${() => this.card.openDuplicateModal(schedule.id)} title="${t("dup.title")}">${icon("copy", 14)}</button>
            <button class="btn" @click=${() => this._exportSchedule(schedule)} title="${t("editor.export")}">${icon("download", 14)}</button>
            <button class="btn" style="color:var(--danger)" @click=${() => { this._confirmDelete = true; }} title="${t("common.delete")}">${icon("trash", 14)}</button>
            <button class="btn"
              style="background:${isDirty ? "var(--warn)" : "var(--ok)"};color:white;border-color:transparent;cursor:${isDirty ? "pointer" : "default"};font-weight:600;white-space:nowrap"
              title="${onceErr || ""}" data-action="save"
              @click=${() => { if (isDirty && !onceErr) this.card.saveCurrentSchedule(); }}>
              ${icon("check", 14)} ${isDirty ? t("editor.dirty.unsaved") : t("editor.dirty.saved")}
            </button>
          </div>
        </div>

        <div class="editor-cols">
          <div class="col" style="gap:16px">
            <!-- Timeline card -->
            <div class="card">
              <div class="card__header">
                <div style="flex:1;min-width:0">
                  <h3 class="card__title">${t("wizard.step.time")}</h3>
                  <p class="card__sub">${t("editor.add_block_hint")}</p>
                  ${this._renderOverlapWarning(schedule)}
                  ${this._renderConflictWarning(schedule)}
                </div>
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  ${this._renderComparePicker(schedule)}
                  <div class="segmented">
                    ${(["linear", "radial", "list"] as const).map((v) => html`
                      <button data-active="${timelineVariant === v}" @click=${() => this.card.setTimelineVariant(schedule.id, v)}>
                        ${t("timeline." + v)}
                      </button>
                    `)}
                  </div>
                </div>
              </div>
              <chronos-timeline
                .variant=${timelineVariant}
                .deviceType=${deviceType}
                .blocks=${schedule.blocks}
                .selectedIdx=${this._selectedBlockIdx}
                .now=${schedule.enabled ? this.nowHour : null}
                .interactive=${true}
                .forecast=${this.card._forecast}
                .previewRule=${this._selectedRuleIdx >= 0 ? schedRules[this._selectedRuleIdx] || null : null}
                .ruleBlocks=${this.card.ruledBlockIndices(schedule.id, schedule.blocks.length)}
                .referenceBlocks=${this._compareSchedule()?.blocks || []}
                .referenceDeviceType=${this._compareSchedule()?.device_type || "thermostat"}
                .referenceLabel=${this._compareSchedule()?.name || ""}
                .runSpans=${this.card.runSpansForSchedule(schedule)}
                .defaultTrigger=${this.card._settings?.default_block_trigger ?? "start"}
                @block-select=${(e: CustomEvent) => { this._selectedBlockIdx = e.detail.index; }}
                @blocks-changed=${(e: CustomEvent) => { this.card.updateBlocksLocal(schedule.id, e.detail.blocks); }}
              ></chronos-timeline>
              <div class="row" style="margin-top:14px;justify-content:space-between;flex-wrap:wrap;gap:10px">
                <div class="row" style="gap:14px;flex-wrap:wrap">
                  ${availableActions.map((a) => html`
                    <div class="row" style="gap:6px">
                      <span style="width:10px;height:10px;border-radius:3px;background:${KIND_COLORS[a.kind]};display:inline-block"></span>
                      <span class="text-xs">${actionDefLabel(deviceType, a.id, a.label)}</span>
                    </div>
                  `)}
                </div>
                <button class="btn btn--sm" @click=${() => {
                  const newBlocks = [...schedule.blocks, { start: 12, end: 13, action: defaultAction(deviceType) }];
                  this.card.updateBlocksLocal(schedule.id, newBlocks);
                }}>
                  ${icon("plus", 12)} ${t("common.add")}
                </button>
              </div>
            </div>

            <!-- Days -->
            <div class="card">
              <div class="card__header">
                <div style="flex:1"><h3 class="card__title">${t("editor.days.repeat")}</h3><p class="card__sub">${onceWindow(schedule) ? t("schedule.once.chip", { when: fmtOnce(schedule) }) : t("wizard.days.hint")}</p></div>
              </div>
              ${this._renderOnce(schedule)}
              <div class="row" style="gap:16px;flex-wrap:wrap;${onceWindow(schedule) ? "opacity:0.4;pointer-events:none" : ""}" data-role="weekdays">
                <div class="row" style="gap:4px">
                  ${getDays().map((d: string, i: number) => {
                    const on = schedule.days[i];
                    return html`
                      <button class="mono" @click=${() => {
                        const newDays = [...schedule.days];
                        newDays[i] = newDays[i] ? 0 : 1;
                        this.card.updateScheduleLocal(schedule.id, { days: newDays });
                      }} style="width:34px;height:30px;border-radius:8px;font-size:11px;font-weight:600;letter-spacing:0.02em;background:${on ? "var(--accent)" : "var(--bg-sunken)"};color:${on ? "white" : "var(--text-muted)"};border:1px solid ${on ? "transparent" : "var(--border-soft)"};cursor:pointer">
                        ${d}
                      </button>
                    `;
                  })}
                </div>
                <div class="row" style="gap:6px">
                  <button class="btn btn--sm btn--ghost" @click=${() => this.card.updateScheduleLocal(schedule.id, { days: [1,1,1,1,1,1,1] })}>${t("editor.days.all")}</button>
                  <button class="btn btn--sm btn--ghost" @click=${() => this.card.updateScheduleLocal(schedule.id, { days: [1,1,1,1,1,0,0] })}>${t("editor.days.weekdays")}</button>
                  <button class="btn btn--sm btn--ghost" @click=${() => this.card.updateScheduleLocal(schedule.id, { days: [0,0,0,0,0,1,1] })}>${t("editor.days.weekend")}</button>
                </div>
              </div>
              ${this._renderModes(schedule)}
              <div style="${onceWindow(schedule) ? "opacity:0.4;pointer-events:none" : ""}">${this._renderDateRange(schedule)}</div>
            </div>

            <!-- Weather rules -->
            <div class="card">
              <div class="card__header">
                <div style="flex:1"><h3 class="card__title">${t("editor.weather_rules.title")}</h3><p class="card__sub">${t("nav.weather_rules")}</p></div>
                <button class="btn btn--sm" @click=${() => this.card.navigate("weatherRule")}>${icon("plus", 12)} ${t("editor.weather_rules.add")}</button>
              </div>
              ${!schedRules.length
                ? html`<div style="text-align:center;padding:40px 20px;color:var(--text-muted)">
                    <div style="width:52px;height:52px;margin:0 auto 12px;border-radius:14px;background:var(--bg-sunken);display:grid;place-items:center;color:var(--text-soft)">${icon("cloud", 22)}</div>
                    <div style="font-weight:600;color:var(--text);font-size:14px">${t("editor.weather_rules.empty")}</div>
                  </div>`
                : html`<div class="col" style="gap:8px">
                    ${schedRules.map((r, i) => {
                      const targetLabel = (r.block_index === null || r.block_index === undefined)
                        ? t("wr.target.all_blocks")
                        : (() => {
                            const b = schedule.blocks[r.block_index!];
                            if (!b) return `#${r.block_index! + 1}`;
                            return `#${r.block_index! + 1} ${fmtHour(resolveBlockTime(b, "start"))}-${fmtHour(resolveBlockTime(b, "end"))}`;
                          })();
                      const isSelected = this._selectedRuleIdx === i;
                      const targetCount = r.targets?.length || 1;
                      const otherNames = (r.targets || [])
                        .filter((tg) => tg.schedule_id !== schedule.id)
                        .map((tg) => this.card._schedules.find((s) => s.id === tg.schedule_id)?.name || tg.schedule_id);
                      return html`
                      <div class="rule-block" data-selected="${isSelected}"
                        style="cursor:pointer;${isSelected ? "border:2px solid var(--accent);background:var(--accent-soft)" : ""}"
                        @click=${() => { this._selectedRuleIdx = isSelected ? -1 : i; }}>
                        <span class="chip chip--accent" style="flex:0 0 auto" title="${t("wr.target.label")}">
                          ${icon("clock", 11)} ${targetLabel}
                        </span>
                        ${targetCount > 1 ? html`
                          <span class="chip" style="flex:0 0 auto" title="${t("rule.shared.tooltip", { list: otherNames.join(", ") })}">
                            ${icon("repeat", 10)} ${targetCount}
                          </span>
                        ` : nothing}
                        ${r.if ? html`
                          <span class="rule-block__label rule-block__label--if">IF</span>
                          <span class="rule-token rule-token--weather">${r.if}</span>
                        ` : nothing}
                        <span class="rule-block__label rule-block__label--then">${t("wr.effect." + (r.effect || "skip"))}</span>
                        <span class="rule-token rule-token--accent">${r.then}</span>
                        <div style="flex:1"></div>
                        <label class="switch" @click=${(e: Event) => e.stopPropagation()}>
                          <input type="checkbox" .checked=${r.active} @change=${(e: Event) => {
                            const el = e.target as HTMLInputElement;
                            this.card.toggleRuleActive(r.id!, el.checked, el);
                          }}/>
                          <span class="switch__track"></span>
                          <span class="switch__thumb"></span>
                        </label>
                        <button class="btn btn--icon btn--ghost btn--sm"
                          @click=${(e: Event) => { e.stopPropagation(); this.card.editWeatherRule(r.id!, schedule.id); }}
                          title="${t("common.edit")}">
                          ${icon("edit", 12)}
                        </button>
                        <button class="btn btn--icon btn--ghost btn--sm" style="color:var(--danger)"
                          @click=${(e: Event) => {
                            e.stopPropagation();
                            const msg = targetCount > 1
                              ? t("rule.unlink.shared", { n: targetCount, name: schedule.name })
                              : `${t("common.remove")}: ${r.if || ""} → ${r.then}?`;
                            if (!confirm(msg)) return;
                            this.card.unlinkRuleFromSchedule(r.id!, schedule.id);
                            if (this._selectedRuleIdx === i) this._selectedRuleIdx = -1;
                          }}
                          title="${t("common.remove")}">
                          ${icon("trash", 12)}
                        </button>
                      </div>
                      `;
                    })}
                  </div>`}
            </div>
          </div>

          <!-- Right column -->
          <div class="col" style="gap:16px">
            <div class="card">
              <div class="card__header">
                <div style="flex:1"><h3 class="card__title">${t("wizard.time.selected")}</h3><p class="card__sub">${block ? `${fmtHour(block.start)} → ${fmtHour(block.end)}` : ""}</p></div>
              </div>
              ${block ? html`
                <div class="col" style="gap:12px">
                  ${this._renderTimeEdge(schedule.id, block, "start")}
                  ${this._renderTimeEdge(schedule.id, block, "end")}
                  ${this._renderWrapWarning(block)}
                  <div class="field">
                    <label class="field__label">${t("editor.block.action")}</label>
                    <div class="row" style="gap:6px;flex-wrap:wrap">
                      ${availableActions.map((a) => {
                        const active = block.action?.id === a.id;
                        return html`<button class="btn btn--sm" @click=${() => this._setBlockAction(schedule.id, a.id, a.value?.default)}
                          style="background:${active ? KIND_COLORS[a.kind] : "var(--surface)"};color:${active ? "white" : "var(--text)"};border-color:${active ? "transparent" : "var(--border)"}">
                          ${actionDefLabel(deviceType, a.id, a.label)}</button>`;
                      })}
                      ${deviceType === "scene" && block.action?.id === "activate" ? html`
                        <button class="btn btn--sm" title="${t("editor.scene.on_demand.hint")}"
                          @click=${() => this._setSceneOnDemand(schedule.id, block.action?.mode !== "on_demand")}
                          style="background:${block.action?.mode === "on_demand" ? "var(--warn)" : "var(--surface)"};color:${block.action?.mode === "on_demand" ? "white" : "var(--text-soft)"};border-color:${block.action?.mode === "on_demand" ? "transparent" : "var(--border)"}">
                          ${icon(block.action?.mode === "on_demand" ? "check" : "power", 11)} ${t("editor.scene.on_demand.label")}
                        </button>
                      ` : nothing}
                    </div>
                    <span class="field__hint mono" style="margin-top:4px">${currentActionDef?.service || ""}</span>
                    ${deviceType === "scene" && block.action?.id === "activate" && block.action?.mode === "on_demand"
                      ? html`<span class="field__hint" style="margin-top:4px;color:var(--warn)">${t("editor.scene.on_demand.hint")}</span>`
                      : nothing}
                  </div>
                  ${deviceType === "irrigation" && block.action?.id === "turn_on"
                    ? this._renderIrrigationMode(schedule, block)
                    : nothing}
                  ${currentActionDef?.value && !(deviceType === "irrigation" && block.action?.mode === "sequential") ? html`
                    <div class="field">
                      <label class="field__label">${actionValueLabel(deviceType, block.action.id, currentActionDef.value.label) || t("common.value")} ${currentActionDef.value.unit ? html`<span class="text-mute">(${currentActionDef.value.unit})</span>` : nothing}</label>
                      ${currentActionDef.value.type === "number" ? html`
                        <div class="row" style="gap:10px;align-items:center">
                          <input type="range" min="${currentActionDef.value.min}" max="${currentActionDef.value.max}" step="${currentActionDef.value.step}"
                            .value=${String(block.action?.value ?? currentActionDef.value.default)}
                            @input=${(e: InputEvent) => this._setBlockValue(schedule.id, parseFloat((e.target as HTMLInputElement).value))}
                            style="flex:1"/>
                          <input type="number" class="input mono"
                            min="${currentActionDef.value.min}" max="${currentActionDef.value.max}" step="${currentActionDef.value.step}"
                            .value=${String(block.action?.value ?? currentActionDef.value.default)}
                            @input=${(e: InputEvent) => {
                              const v = parseFloat((e.target as HTMLInputElement).value);
                              if (!isNaN(v)) this._setBlockValue(schedule.id, v);
                            }}
                            style="width:90px;text-align:right;font-weight:600"/>
                          <span class="mono text-mute" style="min-width:30px">${currentActionDef.value.unit || ""}</span>
                        </div>
                      ` : currentActionDef.value.type === "enum" ? html`
                        <select class="input"
                          @change=${(e: Event) => this._setBlockValue(schedule.id, (e.target as HTMLSelectElement).value)}>
                          ${(currentActionDef.value.options || []).map((o) => {
                            const cur = String(block.action?.value ?? currentActionDef.value!.default);
                            return html`<option value="${o}" ?selected=${cur === o}>${o}</option>`;
                          })}
                        </select>
                      ` : currentActionDef.value.type === "entity" ? this._renderEntityPicker(schedule.id, block, currentActionDef.value) :
                         currentActionDef.value.type === "string" ? html`
                        <input class="input mono" type="text"
                          .value=${String(block.action?.value ?? "")}
                          placeholder="${currentActionDef.value.placeholder || ""}"
                          @input=${(e: InputEvent) => this._setBlockValue(schedule.id, (e.target as HTMLInputElement).value)}
                          style="width:100%;font-weight:500"/>
                      ` : nothing}
                    </div>
                  ` : nothing}
                  ${AUTO_OFF_TYPES.includes(deviceType) && block.action?.id === "turn_on" ? html`
                    <div class="field">
                      <label class="field__label">${t("editor.auto_off.label")} <span class="text-mute">(min)</span></label>
                      <div class="row" style="gap:10px;align-items:center">
                        <input class="input" type="number" min="0" max="1440" step="1" style="width:110px"
                          .value=${String(block.action?.auto_off_min ?? "")}
                          placeholder="—"
                          @change=${(e: Event) => {
                            const v = parseFloat((e.target as HTMLInputElement).value);
                            this._setBlockAutoOff(schedule.id, !isNaN(v) && v > 0 ? Math.min(v, 1440) : null);
                          }}/>
                        <span class="field__hint" style="margin:0">${t("editor.auto_off.hint")}</span>
                      </div>
                      ${block.action?.trigger === "both" && block.action?.auto_off_min ? html`
                        <span class="field__hint" data-role="off-both-hint" style="display:block;margin-top:6px">${t("editor.auto_off.both_hint")}</span>` : nothing}
                    </div>
                  ` : nothing}
                  ${this._renderBlockPresence(schedule, block, availableActions)}
                  ${block.action?.mode === "presence" ? nothing : this._renderBlockTrigger(schedule, block, availableActions)}
                  ${this._renderBlockJitter(schedule, block)}
                  ${currentActionDef?.extras?.length ? this._renderExtras(schedule.id, block, currentActionDef) : nothing}
                  ${this._renderBlockDeviceSubset(schedule, block)}
                  <button class="btn btn--ghost" style="color:var(--danger)" @click=${() => this._removeBlock(schedule.id)}>
                    ${icon("trash", 14)} ${t("editor.block.delete")}
                  </button>
                </div>
              ` : nothing}
            </div>

            ${deviceType === "scene" || deviceType === "automation" ? html`
              <div class="card">
                <div class="card__header">
                  <div style="flex:1">
                    <h3 class="card__title">${deviceType === "automation" ? t("editor.automation.section") : t("editor.scene.section")}</h3>
                    <p class="card__sub">${deviceType === "automation" ? t("editor.automation.section.hint") : t("editor.scene.section.hint")}</p>
                  </div>
                </div>
                <p class="text-xs text-mute" style="margin:0">${deviceType === "automation" ? t("editor.automation.no_devices") : t("editor.scene.no_devices")}</p>
              </div>
            ` : html`
              <div class="card">
                <div class="card__header">
                  <div style="flex:1"><h3 class="card__title">${t("editor.devices_section")}</h3><p class="card__sub">${t("editor.devices_count", { n: devices.length })}</p></div>
                </div>
                ${this._renderDevicePicker(schedule, deviceType)}
                ${this._renderForeignDevices(devices, deviceType)}
                <div class="col" style="gap:2px;margin-top:10px">
                  ${devices.map((d: any) => html`
                    <div class="device-row">
                      <div class="device-row__icon">${deviceIcon(d.type, 17)}</div>
                      <div class="device-row__main">
                        <div class="device-row__name">${d.alias}</div>
                        <div class="device-row__meta">${d.area} · ${d.entity_id}</div>
                      </div>
                      <button class="btn btn--icon btn--ghost btn--sm" style="color:var(--danger)"
                        @click=${() => this._removeDeviceFromSchedule(schedule.id, d.id)}
                        title="${t("common.remove")}">
                        ${icon("trash", 12)}
                      </button>
                    </div>
                  `)}
                  ${!devices.length ? html`
                    <p class="text-xs text-mute" style="text-align:center;padding:14px 0;font-style:italic">${t("editor.devices_empty")}</p>
                  ` : nothing}
                </div>
                ${AUTO_OFF_TYPES.includes(deviceType) ? html`
                  <div class="field" style="margin-top:14px" data-role="manual-off">
                    <label class="field__label">${t("editor.manual_off.label")} <span class="text-mute">(min)</span></label>
                    <div class="row" style="gap:10px;align-items:center">
                      <input class="input" type="number" min="0" max="1440" step="1" style="width:110px"
                        .value=${String(schedule.manual_off_min ?? "")} placeholder="—"
                        @change=${(e: Event) => {
                          const v = parseFloat((e.target as HTMLInputElement).value);
                          this.card.updateScheduleLocal(schedule.id, { manual_off_min: !isNaN(v) && v > 0 ? Math.min(v, 1440) : null });
                        }}/>
                      <span class="field__hint" style="margin:0">${t("editor.manual_off.hint")}</span>
                    </div>
                  </div>
                ` : nothing}
              </div>
            `}
          </div>
        </div>
        ${this._confirmDelete ? this._renderDeleteModal(schedule) : nothing}
      </div>
    `;
  }

  private _renderTimeEdge(schedId: string, block: Block, edge: "start" | "end") {
    const anchor = (block as any)[`${edge}_anchor`] as "sunrise" | "sunset" | undefined;
    const offset = ((block as any)[`${edge}_offset`] as number | undefined) ?? 0;
    const mode: "fixed" | "sunrise" | "sunset" = anchor ?? "fixed";
    const resolved = resolveBlockTime(block, edge);
    const label = edge === "start" ? t("editor.block.from") : t("editor.block.to");
    return html`
      <div class="field">
        <label class="field__label">${label}</label>
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <select class="select mono" style="width:130px"
            @change=${(e: Event) => this._setEdgeMode(schedId, edge, (e.target as HTMLSelectElement).value as any)}>
            <option value="fixed" ?selected=${mode === "fixed"}>${t("editor.block.fixed")}</option>
            <option value="sunrise" ?selected=${mode === "sunrise"}>${t("editor.block.sunrise")}</option>
            <option value="sunset" ?selected=${mode === "sunset"}>${t("editor.block.sunset")}</option>
          </select>
          ${mode === "fixed" ? html`
            <input type="time" class="input mono" style="width:120px"
              .value=${this._toHHMM(resolved)}
              @change=${(e: Event) => this._setEdgeFixed(schedId, edge, (e.target as HTMLInputElement).value)}/>
          ` : html`
            <input type="number" class="input mono" style="width:90px" step="5" min="-180" max="180"
              .value=${String(offset)}
              @change=${(e: Event) => this._setEdgeOffset(schedId, edge, parseInt((e.target as HTMLInputElement).value, 10))}/>
            <span class="text-xs text-mute">min</span>
            <span class="text-xs text-mute" style="font-style:italic">→ ${t("editor.block.today")} ${fmtHour(resolved)}</span>
          `}
        </div>
      </div>
    `;
  }

  private _toHHMM(hour: number): string {
    if (!Number.isFinite(hour)) return "00:00";
    // Clamp at 23:59 because <input type="time"> rejects 24:00. Any
    // value at or above 23.99 round-trips to 23:59 so the picker and
    // our fmtHour-based labels stay consistent (issue #7: an end=24
    // block previously showed 24:00 in the chip but 23:00 in the
    // picker because the picker can't represent 24).
    const safe = Math.max(0, Math.min(23 + 59 / 60, hour));
    const hh = Math.floor(safe);
    let mm = Math.round((safe - hh) * 60);
    if (mm >= 60) mm = 59;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }

  /** After mutating the selected block and pushing through updateBlocksLocal,
   * the schedule's blocks array is sorted by `start`, which can move the
   * selected block to a different index. We track its identity by reference
   * (the spread copy `b` is the same object inserted into newBlocks) and
   * realign `_selectedBlockIdx` to where it landed. Without this realignment,
   * the next interaction targets the wrong block, which on time-edits causes
   * cascading edits across blocks and Lit re-render storms. */
  private _commitBlocks(schedId: string, newBlocks: any[], editedRef: any) {
    this.card.updateBlocksLocal(schedId, newBlocks);
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const idx = sched.blocks.indexOf(editedRef);
    if (idx >= 0) this._selectedBlockIdx = idx;
  }

  /** Block crosses midnight when its resolved end is at or before its resolved
   * start, or when the user combined sunset-start with sunrise-end (which on
   * average always wraps). The backend matches blocks with `start <= h < end`,
   * so a wrapped block never fires. */
  private _blockWrapsMidnight(block: Block): boolean {
    const sa = (block as any).start_anchor;
    const ea = (block as any).end_anchor;
    if (sa === "sunset" && ea === "sunrise") return true;
    const rs = resolveBlockTime(block, "start");
    const re = resolveBlockTime(block, "end");
    return re <= rs;
  }

  private _renderWrapWarning(block: Block) {
    if (!this._blockWrapsMidnight(block)) return nothing;
    return html`
      <div style="border:1px solid var(--warn);background:var(--warn-soft,#fff7ed);color:#92400e;padding:10px 12px;border-radius:8px;font-size:12.5px;line-height:1.4">
        <strong>${t("editor.block.wrap_warn.title")}</strong>
        <div style="margin-top:4px">${t("editor.block.wrap_warn.body")}</div>
      </div>
    `;
  }

  private _setEdgeMode(schedId: string, edge: "start" | "end", mode: "fixed" | "sunrise" | "sunset") {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const newBlocks = [...sched.blocks];
    const b: any = { ...newBlocks[this._selectedBlockIdx] };
    if (mode === "fixed") {
      const resolved = resolveBlockTime(b, edge);
      b[edge] = resolved;
      delete b[`${edge}_anchor`];
      delete b[`${edge}_offset`];
    } else {
      b[`${edge}_anchor`] = mode;
      if (b[`${edge}_offset`] === undefined) b[`${edge}_offset`] = 0;
    }
    newBlocks[this._selectedBlockIdx] = b;
    this._commitBlocks(schedId, newBlocks, b);
  }

  private _setEdgeFixed(schedId: string, edge: "start" | "end", hhmm: string) {
    if (!hhmm) return;
    const [h, m] = hhmm.split(":").map((x) => parseInt(x, 10));
    if (isNaN(h) || isNaN(m)) return;
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const newBlocks = [...sched.blocks];
    const b: any = { ...newBlocks[this._selectedBlockIdx] };
    b[edge] = h + m / 60;
    delete b[`${edge}_anchor`];
    delete b[`${edge}_offset`];
    newBlocks[this._selectedBlockIdx] = b;
    this._commitBlocks(schedId, newBlocks, b);
  }

  private _setEdgeOffset(schedId: string, edge: "start" | "end", offset: number) {
    if (isNaN(offset)) return;
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const newBlocks = [...sched.blocks];
    const b: any = { ...newBlocks[this._selectedBlockIdx] };
    b[`${edge}_offset`] = offset;
    newBlocks[this._selectedBlockIdx] = b;
    this._commitBlocks(schedId, newBlocks, b);
  }

  /** Per-block device subset: lets the user restrict THIS block to a subset
   * of the schedule's devices (the rest are not touched at this block's
   * transition). Only shown for schedules with at least 2 devices. When all
   * devices are selected, we store an empty array (semantic = "all"). */
  private _renderBlockDeviceSubset(schedule: any, block: Block) {
    if (schedule.device_type === "scene" || schedule.device_type === "automation") return nothing;
    const allIds: string[] = schedule.device_ids || [];
    if (allIds.length < 2) return nothing;
    const stored: string[] = (block as any).device_ids || [];
    const allSelected = stored.length === 0 || stored.length === allIds.length;
    const selected = new Set<string>(allSelected ? allIds : stored);
    const devs = allIds
      .map((id: string) => this.card._devices.find((d) => d.id === id))
      .filter(Boolean) as any[];
    return html`
      <div class="field" style="border-top:1px dashed var(--border-soft);padding-top:10px;margin-top:6px">
        <label class="field__label">${t("editor.block.targets")}</label>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="btn btn--sm" @click=${() => this._setBlockDeviceSubset(schedule.id, [])}
            style="background:${allSelected ? "var(--accent)" : "var(--bg-sunken)"};color:${allSelected ? "white" : "var(--text)"};border-color:${allSelected ? "transparent" : "var(--border-soft)"}">
            ${allSelected ? icon("check", 11) : nothing} ${t("editor.block.targets.all")}
          </button>
          ${devs.map((d) => {
            const on = !allSelected && selected.has(d.id);
            return html`
              <button class="btn btn--sm" @click=${() => this._toggleBlockDeviceTarget(schedule.id, d.id)}
                style="background:${on ? "var(--accent)" : "var(--bg-sunken)"};color:${on ? "white" : "var(--text)"};border-color:${on ? "transparent" : "var(--border-soft)"}">
                ${on ? icon("check", 11) : nothing} ${deviceIcon(d.type, 11)} ${d.alias}
              </button>
            `;
          })}
        </div>
        <span class="field__hint" style="margin-top:4px">${t("editor.block.targets.hint")}</span>
      </div>
    `;
  }

  private _setBlockDeviceSubset(schedId: string, ids: string[]) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const newBlocks = [...sched.blocks];
    const block: any = { ...newBlocks[this._selectedBlockIdx] };
    if (!ids.length) delete block.device_ids;
    else block.device_ids = ids;
    newBlocks[this._selectedBlockIdx] = block;
    this._commitBlocks(schedId, newBlocks, block);
  }

  private _toggleBlockDeviceTarget(schedId: string, deviceId: string) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const block: any = sched.blocks[this._selectedBlockIdx];
    if (!block) return;
    const allIds: string[] = sched.device_ids || [];
    const stored: string[] = block.device_ids || [];
    // First click on a chip while in "all" mode initializes the subset to
    // everything except the clicked one (matches the user's mental model).
    let next: string[];
    if (!stored.length) {
      next = allIds.filter((x) => x !== deviceId);
    } else if (stored.includes(deviceId)) {
      next = stored.filter((x) => x !== deviceId);
    } else {
      next = [...stored, deviceId];
    }
    // Storing all of them = same as empty. Normalise.
    if (next.length === allIds.length) next = [];
    this._setBlockDeviceSubset(schedId, next);
  }

  /** Picker for actions whose value is one or more HA entity_ids (scenes,
   * automations). When `spec.multi` is true the picker becomes a chip-toggle
   * grid; otherwise it falls back to a single-select dropdown. The stored
   * value is `string` (single mode), `string[]` (multi mode), or `undefined`. */
  /** Irrigation: global vs sequential mode toggle, and when sequential the
   * ordered per-valve duration list built from the schedule's valves. */
  private _renderIrrigationMode(schedule: Schedule, block: Block) {
    const mode = block.action?.mode === "sequential" ? "sequential" : "global";
    const valves = (schedule.device_ids || [])
      .map((id) => this.card._devices.find((d) => d.id === id))
      .filter((d): d is NonNullable<typeof d> => !!d && d.type === "irrigation");
    const seq = block.action?.sequence || [];
    const seqByEntity = new Map(seq.map((s) => [s.entity_id, s.minutes]));
    const total = valves.reduce((acc, v) => acc + (seqByEntity.get(v.entity_id) ?? 0), 0);
    return html`
      <div class="field" style="border-top:1px dashed var(--border-soft);padding-top:10px;margin-top:6px">
        <label class="field__label">${t("editor.irrigation.mode")}</label>
        <div class="segmented" style="margin-bottom:8px">
          <button data-active="${mode === "global"}" @click=${() => this._setIrrigationMode(schedule.id, "global")}>
            ${t("editor.irrigation.mode.global")}
          </button>
          <button data-active="${mode === "sequential"}" @click=${() => this._setIrrigationMode(schedule.id, "sequential")}>
            ${t("editor.irrigation.mode.sequential")}
          </button>
        </div>
        ${mode === "sequential" ? html`
          <span class="field__hint" style="display:block;margin-bottom:8px">${t("editor.irrigation.seq.hint")}</span>
          ${!valves.length
            ? html`<span class="text-xs" style="color:var(--warn)">${t("editor.irrigation.seq.no_valves")}</span>`
            : html`<div class="col" style="gap:6px">
                ${valves.map((v, i) => html`
                  <div class="row" style="gap:8px;align-items:center;padding:8px 10px;background:var(--bg-sunken);border-radius:var(--r-md)">
                    <span class="mono text-xs text-mute" style="width:18px;text-align:right">${i + 1}</span>
                    <div style="flex:1;min-width:0">
                      <div class="text-sm fw-600 truncate">${v.alias}</div>
                      <div class="text-xs text-mute mono truncate">${v.entity_id}</div>
                    </div>
                    <input type="number" class="input mono" min="1" max="240" step="1"
                      .value=${String(seqByEntity.get(v.entity_id) ?? "")}
                      placeholder="min"
                      @input=${(e: InputEvent) => {
                        const n = parseInt((e.target as HTMLInputElement).value, 10);
                        this._setSeqMinutes(schedule.id, v.entity_id, isNaN(n) ? 0 : n);
                      }}
                      style="width:80px;text-align:right;font-weight:600"/>
                    <span class="mono text-mute text-xs" style="width:24px">min</span>
                  </div>
                `)}
                <div class="row" style="justify-content:flex-end;gap:6px;margin-top:4px">
                  <span class="text-xs text-mute">${t("editor.irrigation.seq.total")}</span>
                  <span class="mono fw-600">${total} min</span>
                </div>
              </div>`}
        ` : nothing}
      </div>
    `;
  }

  private _setIrrigationMode(schedId: string, mode: "global" | "sequential") {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const blocks = [...sched.blocks];
    const b = { ...blocks[this._selectedBlockIdx] };
    const action: any = { ...(b.action || { id: "turn_on" }) };
    if (mode === "global") {
      action.mode = "global";
      delete action.sequence;
    } else {
      action.mode = "sequential";
      // Seed the sequence from the schedule's valves so the user sees a
      // row per station immediately, defaulting each to the current
      // global value (or 10 min).
      const seeded = (sched.device_ids || [])
        .map((id) => this.card._devices.find((d) => d.id === id))
        .filter((d): d is NonNullable<typeof d> => !!d && d.type === "irrigation")
        .map((d) => ({
          entity_id: d.entity_id,
          minutes:
            (action.sequence || []).find((s: any) => s.entity_id === d.entity_id)?.minutes
            ?? (typeof action.value === "number" ? action.value : 10),
        }));
      action.sequence = seeded;
    }
    b.action = action;
    blocks[this._selectedBlockIdx] = b;
    this._commitBlocks(schedId, blocks, b);
  }

  private _setSceneOnDemand(schedId: string, on: boolean) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const blocks = [...sched.blocks];
    const b = { ...blocks[this._selectedBlockIdx] };
    const action: any = { ...(b.action || { id: "activate" }) };
    if (on) action.mode = "on_demand";
    else delete action.mode;
    b.action = action;
    blocks[this._selectedBlockIdx] = b;
    this._commitBlocks(schedId, blocks, b);
  }

  private _setSeqMinutes(schedId: string, entityId: string, minutes: number) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const blocks = [...sched.blocks];
    const b = { ...blocks[this._selectedBlockIdx] };
    const action: any = { ...(b.action || { id: "turn_on" }) };
    const seq = [...(action.sequence || [])];
    const idx = seq.findIndex((s: any) => s.entity_id === entityId);
    if (idx >= 0) seq[idx] = { ...seq[idx], minutes };
    else seq.push({ entity_id: entityId, minutes });
    action.sequence = seq;
    action.mode = "sequential";
    b.action = action;
    blocks[this._selectedBlockIdx] = b;
    this._commitBlocks(schedId, blocks, b);
  }

  private _renderEntityPicker(schedId: string, block: Block, spec: any) {
    const pool: any[] = spec.domain === "automation"
      ? this.card._automationEntities
      : this.card._sceneEntities;
    const cur = block.action?.value;
    const selected: string[] = Array.isArray(cur)
      ? cur
      : (typeof cur === "string" && cur ? [cur] : []);
    const placeholder = spec.domain === "automation"
      ? t("editor.automation.pick_placeholder")
      : t("editor.scene.pick_placeholder");
    const warnText = spec.domain === "automation"
      ? t("editor.automation.pick_warn")
      : t("editor.scene.pick_warn");

    if (!spec.multi) {
      return html`
        <select class="input"
          @change=${(e: Event) => this._setBlockValue(schedId, (e.target as HTMLSelectElement).value)}>
          <option value="" ?selected=${!cur}>${placeholder}</option>
          ${pool.map((s: any) => html`
            <option value="${s.entity_id}" ?selected=${cur === s.entity_id}>
              ${s.friendly_name || s.entity_id}
            </option>
          `)}
        </select>
        ${!cur ? html`<span class="field__hint" style="color:var(--warn);margin-top:4px">${warnText}</span>` : nothing}
      `;
    }

    // Filter the pool by the search query (matches friendly_name or entity_id).
    // Already-selected entities are kept visible regardless of the query so the
    // user can always deselect them without resetting the search.
    const q = this._entitySearch.trim().toLowerCase();
    const visible = q
      ? pool.filter((s: any) => {
          if (selected.includes(s.entity_id)) return true;
          const members = Array.isArray(s.members) ? s.members.join(" ") : "";
          const haystack = `${s.friendly_name || ""} ${s.entity_id || ""} ${members}`.toLowerCase();
          return haystack.includes(q);
        })
      : pool;

    return html`
      <div class="col" style="gap:8px">
        ${pool.length > 6 ? html`
          <input class="input" type="search" .value=${this._entitySearch}
            placeholder="${t("editor.entity.search")}"
            @input=${(e: InputEvent) => { this._entitySearch = (e.target as HTMLInputElement).value; }}/>
        ` : nothing}
        ${spec.domain === "scene"
          ? html`<div class="col" style="gap:6px">
              ${visible.length ? visible.map((s: any) => {
                const id = s.entity_id;
                const on = selected.includes(id);
                const members: string[] = Array.isArray(s.members) ? s.members : [];
                const shown = members.slice(0, 4).join(", ");
                const more = members.length > 4 ? ` +${members.length - 4}` : "";
                return html`
                  <button class="device-row" @click=${() => this._toggleEntitySelection(schedId, id)}
                    style="width:100%;text-align:left;padding:8px 10px;border:1px solid ${on ? "var(--accent)" : "var(--border-soft)"};border-radius:var(--r-md);background:${on ? "var(--accent-soft)" : "var(--bg-sunken)"}">
                    <span style="flex-shrink:0;color:${on ? "var(--accent-ink)" : "var(--text-muted)"}">${icon(on ? "check" : "plus", 13)}</span>
                    <div class="device-row__main" style="min-width:0">
                      <div class="device-row__name" style="color:${on ? "var(--accent-ink)" : "var(--text)"}">${s.friendly_name || id}</div>
                      <div class="device-row__meta" style="white-space:normal">
                        ${members.length
                          ? html`${icon("device", 10)} ${shown}${more}`
                          : html`<span class="mono">${id}</span>`}
                      </div>
                    </div>
                  </button>
                `;
              }) : html`<span class="text-xs text-mute">${pool.length ? t("editor.entity.no_match") : t("editor.entity.empty")}</span>`}
            </div>`
          : html`<div class="row" style="gap:6px;flex-wrap:wrap">
              ${visible.length ? visible.map((s: any) => {
                const id = s.entity_id;
                const on = selected.includes(id);
                return html`
                  <button class="btn btn--sm"
                    @click=${() => this._toggleEntitySelection(schedId, id)}
                    style="background:${on ? "var(--accent)" : "var(--bg-sunken)"};color:${on ? "white" : "var(--text)"};border-color:${on ? "transparent" : "var(--border-soft)"}">
                    ${on ? icon("check", 11) : nothing} ${s.friendly_name || id}
                  </button>
                `;
              }) : html`<span class="text-xs text-mute">${pool.length ? t("editor.entity.no_match") : t("editor.entity.empty")}</span>`}
            </div>`}
        ${selected.length === 0 ? html`<span class="field__hint" style="color:var(--warn)">${warnText}</span>` : html`<span class="field__hint">${t("editor.entity.count", { n: selected.length })}</span>`}
      </div>
    `;
  }

  private _toggleEntitySelection(schedId: string, entityId: string) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const block = sched.blocks[this._selectedBlockIdx];
    if (!block) return;
    const cur = block.action?.value;
    const list: string[] = Array.isArray(cur)
      ? [...cur]
      : (typeof cur === "string" && cur ? [cur] : []);
    const idx = list.indexOf(entityId);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(entityId);
    this._setBlockValue(schedId, list);
  }

  private _renderExtras(schedId: string, block: Block, def: any) {
    const extras = block.action?.extras || {};
    return html`
      <div class="field" style="border-top:1px dashed var(--border-soft);padding-top:10px;margin-top:6px">
        <label class="field__label">${t("editor.block.extras")}</label>
        <div class="col" style="gap:8px">
          ${(def.extras || []).map((spec: any) => {
            const cur = extras[spec.key];
            if (spec.options_attr) {
              // The entity's own values: brands name fan speeds and swing
              // positions differently. No device offering any: no row.
              const sched = this.card._schedules.find((x) => x.id === schedId);
              const opts = new Set<string>();
              for (const id of sched?.device_ids || []) {
                const ent = this.card._devices.find((d) => d.id === id)?.entity_id;
                const list = ent ? this.card.hass?.states?.[ent]?.attributes?.[spec.options_attr] : null;
                if (Array.isArray(list)) list.forEach((o: any) => opts.add(String(o)));
              }
              if (!opts.size && (cur === undefined || cur === null || cur === "")) return nothing;
              if (cur) opts.add(String(cur));
              spec = { ...spec, options: [...opts] };
            }
            // JSON extras render as a full-width textarea below the label,
            // not in a single row, since their content spans multiple lines.
            if (spec.type === "json") {
              const raw = typeof cur === "string" ? cur : (cur ? JSON.stringify(cur, null, 2) : "");
              return html`
                <div class="col" style="gap:4px">
                  <span class="text-xs text-mute">${actionExtraLabel(spec.key, spec.label)}</span>
                  <textarea class="input mono"
                    .value=${raw}
                    placeholder="${spec.placeholder || '{"key": "value"}'}"
                    @input=${(e: InputEvent) => this._setBlockExtra(schedId, spec.key, (e.target as HTMLTextAreaElement).value)}
                    style="width:100%;min-height:90px;font-size:12px;font-family:var(--font-mono);resize:vertical"></textarea>
                  <span class="text-xs text-mute">${t("editor.block.extras.json.hint")}</span>
                </div>
              `;
            }
            return html`
              <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
                <span class="text-xs text-mute" style="min-width:130px">${actionExtraLabel(spec.key, spec.label)}${spec.unit ? ` (${spec.unit})` : ""}</span>
                ${spec.type === "color" ? html`
                  <input type="color"
                    .value=${this._rgbToHex(cur)}
                    @input=${(e: InputEvent) => this._setBlockExtra(schedId, spec.key, this._hexToRgb((e.target as HTMLInputElement).value))}
                    style="width:48px;height:32px;padding:0;border:1px solid var(--border-soft);border-radius:6px;cursor:pointer"/>
                ` : spec.type === "number" ? html`
                  <input type="number" class="input mono"
                    min="${spec.min}" max="${spec.max}" step="${spec.step}"
                    .value=${cur !== undefined && cur !== null ? String(cur) : ""}
                    @input=${(e: InputEvent) => {
                      const v = (e.target as HTMLInputElement).value;
                      const x = v === "" ? undefined : parseFloat(v);
                      this._setBlockExtra(schedId, spec.key, isNaN(x as number) ? undefined : x);
                    }}
                    placeholder="—"
                    style="flex:1;min-width:100px"/>
                ` : spec.type === "enum" ? html`
                  <select class="select mono" data-extra="${spec.key}" style="flex:1;min-width:100px"
                    @change=${(e: Event) => {
                      const v = (e.target as HTMLSelectElement).value;
                      this._setBlockExtra(schedId, spec.key, v === "" ? undefined : v);
                    }}>
                    <option value="" ?selected=${cur === undefined || cur === null || cur === ""}>—</option>
                    ${(spec.options || []).map((o: string) => html`<option value="${o}" ?selected=${cur === o}>${o}</option>`)}
                  </select>
` : spec.type === "string" ? html`
                  <input type="${spec.secret ? "password" : "text"}" class="input mono"
                    autocomplete="off"
                    .value=${cur !== undefined && cur !== null ? String(cur) : ""}
                    placeholder="${spec.placeholder || ""}"
                    @input=${(e: InputEvent) => this._setBlockExtra(schedId, spec.key, (e.target as HTMLInputElement).value)}
                    style="flex:1;min-width:100px"/>
                ` : nothing}
                ${cur !== undefined && cur !== null && cur !== "" ? html`
                  <button class="btn btn--icon btn--ghost btn--sm" title="${t("common.remove")}"
                    @click=${() => this._setBlockExtra(schedId, spec.key, undefined)}>
                    ${icon("close", 12)}
                  </button>
                ` : nothing}
              </div>
            `;
          })}
        </div>
        <span class="field__hint">${t("editor.block.extras.hint")}</span>
      </div>
    `;
  }

  private _setBlockExtra(schedId: string, key: string, value: any) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const newBlocks = [...sched.blocks];
    const block = newBlocks[this._selectedBlockIdx];
    if (!block) return;
    const action = { ...(block.action || { id: "" }) };
    const extras = { ...(action.extras || {}) };
    if (value === undefined) delete extras[key];
    else extras[key] = value;
    action.extras = Object.keys(extras).length ? extras : undefined;
    newBlocks[this._selectedBlockIdx] = { ...block, action };
    this.card.updateBlocksLocal(schedId, newBlocks);
  }

  private _rgbToHex(rgb: any): string {
    if (!Array.isArray(rgb) || rgb.length < 3) return "#ffffff";
    const [r, g, b] = rgb;
    return "#" + [r, g, b].map((x) => Math.max(0, Math.min(255, x | 0)).toString(16).padStart(2, "0")).join("");
  }

  private _hexToRgb(hex: string): [number, number, number] {
    const h = hex.replace("#", "");
    const r = parseInt(h.length === 3 ? h[0] + h[0] : h.slice(0, 2), 16);
    const g = parseInt(h.length === 3 ? h[1] + h[1] : h.slice(2, 4), 16);
    const b = parseInt(h.length === 3 ? h[2] + h[2] : h.slice(4, 6), 16);
    return [r, g, b];
  }

  private _renderDateRange(schedule: any) {
    const dr = schedule.date_range;
    const enabled = !!dr;
    const months = Array.from({ length: 12 }, (_, i) => i + 1);
    const days = Array.from({ length: 31 }, (_, i) => i + 1);
    return html`
      <div style="margin-top:14px;border-top:1px dashed var(--border-soft);padding-top:14px">
        <div class="row" style="gap:12px;align-items:center">
          <label class="switch">
            <input type="checkbox" .checked=${enabled}
              @change=${(e: Event) => {
                const on = (e.target as HTMLInputElement).checked;
                const next = on
                  ? { start_month: 1, start_day: 1, end_month: 12, end_day: 31 }
                  : null;
                this.card.updateScheduleLocal(schedule.id, { date_range: next });
              }}/>
            <span class="switch__track"></span>
            <span class="switch__thumb"></span>
          </label>
          <span class="text-sm fw-600">${t("editor.date_range.toggle")}</span>
        </div>
        <span class="field__hint" style="display:block;margin-top:4px">${t("editor.date_range.hint")}</span>
        ${enabled ? html`
          <div class="row" style="gap:10px;flex-wrap:wrap;margin-top:10px;align-items:center">
            <span class="text-xs text-mute" style="min-width:30px">${t("editor.date_range.from")}</span>
            <select class="select mono" style="width:140px"
              @change=${(e: Event) => this._updateDateRange(schedule.id, "start_month", parseInt((e.target as HTMLSelectElement).value, 10))}>
              ${months.map((m) => html`<option value="${m}" ?selected=${dr.start_month === m}>${this._monthLabel(m)}</option>`)}
            </select>
            <select class="select mono" style="width:80px"
              @change=${(e: Event) => this._updateDateRange(schedule.id, "start_day", parseInt((e.target as HTMLSelectElement).value, 10))}>
              ${days.map((d) => html`<option value="${d}" ?selected=${dr.start_day === d}>${d}</option>`)}
            </select>
            <span class="text-xs text-mute" style="min-width:30px">${t("editor.date_range.to")}</span>
            <select class="select mono" style="width:140px"
              @change=${(e: Event) => this._updateDateRange(schedule.id, "end_month", parseInt((e.target as HTMLSelectElement).value, 10))}>
              ${months.map((m) => html`<option value="${m}" ?selected=${dr.end_month === m}>${this._monthLabel(m)}</option>`)}
            </select>
            <select class="select mono" style="width:80px"
              @change=${(e: Event) => this._updateDateRange(schedule.id, "end_day", parseInt((e.target as HTMLSelectElement).value, 10))}>
              ${days.map((d) => html`<option value="${d}" ?selected=${dr.end_day === d}>${d}</option>`)}
            </select>
          </div>
          ${dr.start_month * 100 + dr.start_day > dr.end_month * 100 + dr.end_day ? html`
            <span class="field__hint" style="display:block;margin-top:6px;color:var(--warn)">${t("editor.date_range.wraps")}</span>
          ` : nothing}
        ` : nothing}
      </div>
    `;
  }

  private _updateDateRange(schedId: string, key: string, value: number) {
    if (isNaN(value)) return;
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const cur = sched.date_range || { start_month: 1, start_day: 1, end_month: 12, end_day: 31 };
    this.card.updateScheduleLocal(schedId, { date_range: { ...cur, [key]: value } });
  }

  private _monthLabel(m: number): string {
    const k = `month.${m}`;
    const v = t(k);
    return v === k ? String(m) : v;
  }

  /** Picker that lists devices of the same type not yet on this schedule.
   * Empty when no eligible candidates exist. */
  private _renderDevicePicker(schedule: any, deviceType: string) {
    const inSched = new Set(schedule.device_ids || []);
    const candidates = this.card._devices.filter(
      (d) => d.type === deviceType && !inSched.has(d.id)
    );
    if (!candidates.length) {
      return html`<p class="text-xs text-mute" style="margin:0">${t("editor.devices_no_more", { type: deviceType })}</p>`;
    }
    return html`
      <div class="row" style="gap:8px;align-items:center">
        <select class="select mono" style="flex:1" id="add-device-${schedule.id}">
          ${candidates.map((d) => html`<option value="${d.id}">${d.alias} · ${d.entity_id}</option>`)}
        </select>
        <button class="btn btn--sm btn--primary"
          @click=${(e: Event) => {
            const sel = (e.target as HTMLElement).closest(".row")?.querySelector("select") as HTMLSelectElement | null;
            if (sel?.value) this._addDeviceToSchedule(schedule.id, sel.value);
          }}>
          ${icon("plus", 12)} ${t("common.add")}
        </button>
      </div>
    `;
  }

  private _addDeviceToSchedule(schedId: string, deviceId: string) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const ids = sched.device_ids || [];
    if (ids.includes(deviceId)) return;
    this.card.updateScheduleLocal(schedId, { device_ids: [...ids, deviceId] });
  }

  private _removeDeviceFromSchedule(schedId: string, deviceId: string) {
    const sched = this.card._schedules.find((s) => s.id === schedId);
    if (!sched) return;
    const ids = (sched.device_ids || []).filter((id) => id !== deviceId);
    this.card.updateScheduleLocal(schedId, { device_ids: ids });
  }

  private _setBlockAction(schedId: string, actionId: string, defaultValue?: any) {
    const schedule = this.card._schedules.find((s) => s.id === schedId);
    if (!schedule) return;
    const newBlocks = [...schedule.blocks];
    newBlocks[this._selectedBlockIdx] = {
      ...newBlocks[this._selectedBlockIdx],
      action: { id: actionId, value: defaultValue },
    };
    this.card.updateBlocksLocal(schedId, newBlocks);
  }

  private _setBlockValue(schedId: string, value: any) {
    const schedule = this.card._schedules.find((s) => s.id === schedId);
    if (!schedule) return;
    const newBlocks = [...schedule.blocks];
    const block = newBlocks[this._selectedBlockIdx];
    newBlocks[this._selectedBlockIdx] = {
      ...block,
      action: { ...block.action, value },
    };
    this.card.updateBlocksLocal(schedId, newBlocks);
  }

  private _setBlockAutoOff(schedId: string, minutes: number | null) {
    const schedule = this.card._schedules.find((s) => s.id === schedId);
    if (!schedule) return;
    const newBlocks = [...schedule.blocks];
    const block = newBlocks[this._selectedBlockIdx];
    const action: any = { ...block.action };
    if (minutes && minutes > 0) action.auto_off_min = minutes;
    else delete action.auto_off_min;
    newBlocks[this._selectedBlockIdx] = { ...block, action };
    this.card.updateBlocksLocal(schedId, newBlocks);
  }

  private _renderDeleteModal(schedule: Schedule) {
    return html`
      <div class="modal-overlay" @click=${() => { this._confirmDelete = false; }}>
        <div class="card" style="width:min(440px,100%);padding:22px" @click=${(e: Event) => e.stopPropagation()}>
          <h3 style="margin:0 0 8px">${t("common.delete")}?</h3>
          <p class="text-sm" style="margin:0 0 16px;color:var(--text-soft)">
            <strong>${schedule.name}</strong>
            <span class="text-xs text-mute" style="display:block;margin-top:4px">
              ${t("editor.delete.summary", {
                blocks: schedule.blocks.length,
                devices: (schedule.device_ids || []).length,
                rules: this.card.rulesForSchedule(schedule.id).length,
              })}
            </span>
          </p>
          <p class="text-xs text-mute" style="margin:0 0 16px">
            ${t("editor.delete.warn")}
          </p>
          <div class="row" style="justify-content:flex-end;gap:8px">
            <button class="btn" @click=${() => { this._confirmDelete = false; }}>${t("common.cancel")}</button>
            <button class="btn btn--primary" style="background:#ef4444"
              @click=${async () => {
                this._confirmDelete = false;
                await this.card.doRemoveSchedule(schedule.id);
              }}>
              ${icon("trash", 12)} ${t("common.confirm")}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private _removeBlock(schedId: string) {
    const schedule = this.card._schedules.find((s) => s.id === schedId);
    if (!schedule || schedule.blocks.length <= 1) return;
    const newBlocks = schedule.blocks.filter((_, i) => i !== this._selectedBlockIdx);
    this._selectedBlockIdx = Math.max(0, this._selectedBlockIdx - 1);
    this.card.updateBlocksLocal(schedId, newBlocks);
  }

  /** Download the schedule as a portable JSON file (device references are
   * exported as entity_ids so another instance can re-link them; global
   * rules targeting this schedule are embedded in legacy shape). */
  private _copyScheduleId(id: string) {
    // The chip stays readable even without the clipboard API (insecure
    // contexts): no feedback in that case, the user copies by hand.
    navigator.clipboard?.writeText(id).then(() => {
      this._idCopied = true;
      setTimeout(() => { this._idCopied = false; }, 1200);
    }).catch(() => {});
  }

  private _exportSchedule(schedule: Schedule) {
    const json = exportSchedule(
      schedule, this.card._devices, CARD_VERSION,
      this.card.rulesForSchedule(schedule.id),
    );
    const slug = (schedule.name || "schedule")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "schedule";
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chronos-${slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
