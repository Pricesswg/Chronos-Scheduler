import { css } from "lit";

// Token vars + host-level layout. Applied ONLY to the chronos-card root.
// Custom properties cascade through shadow DOM, so children
// inherit them without having to redefine :host in their own styles.
// Theme chain, first match wins: a public --chronos-* property (set by the
// user's theme or card_mod, documented in the README), then the matching
// Home Assistant theme token, then our oklch value. The card follows any
// installed theme by default and can be restyled without forking the bundle.
export const chronosTokens = css`
  :host {
    display: block;
    height: 100%;
    box-sizing: border-box;
  }
  /* Lovelace "panel" view: HA gives us the full viewport height and overlays
   * its app bar on top of the card instead of pushing it below. Without
   * compensating padding our sidebar and topbar sit at y=0 of the viewport,
   * directly under (and visually overlapping) the HA app bar. The host
   * element exposes a panel-mode attribute set by chronos-card.ts when
   * runtime detection identifies this layout; the padding then offsets the
   * card content by the app bar height. */
  :host([panel-mode]) {
    padding-top: var(--chronos-panel-offset, var(--header-height, 56px));
  }
  :host {
    --font-sans: "Inter", -apple-system, BlinkMacSystemFont, sans-serif;
    --font-mono: "JetBrains Mono", ui-monospace, Menlo, monospace;

    /* Chrome. --ha-card-background → --card-background-color →
     * --primary-background-color, so themes that only define one of those
     * still work. --bg is the app shell, --surface the cards inside it: a
     * glass theme sets the first transparent and the second translucent. */
    --bg: var(--chronos-background, var(--ha-card-background, var(--card-background-color, var(--primary-background-color, oklch(0.985 0.004 85)))));
    --bg-soft: var(--chronos-surface-soft, var(--secondary-background-color, var(--primary-background-color, oklch(0.965 0.005 85))));
    --bg-sunken: var(--chronos-surface-sunken, var(--primary-background-color, var(--secondary-background-color, oklch(0.945 0.006 85))));
    --surface: var(--chronos-surface, var(--ha-card-background, var(--card-background-color, #ffffff)));
    --border: var(--chronos-divider, var(--divider-color, oklch(0.90 0.006 85)));
    --border-soft: var(--chronos-divider, var(--divider-color, oklch(0.93 0.005 85)));
    --text: var(--chronos-text, var(--primary-text-color, oklch(0.22 0.012 85)));
    --text-soft: var(--chronos-text-secondary, var(--secondary-text-color, oklch(0.42 0.012 85)));
    --text-muted: var(--chronos-text-muted, var(--disabled-text-color, var(--secondary-text-color, oklch(0.60 0.010 85))));

    /* Card chrome, mirroring ha-card's own tokens so a theme that styles
     * Lovelace cards styles ours the same way. */
    --card-border: var(--chronos-card-border, var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--border)));
    --card-shadow: var(--chronos-card-shadow, var(--ha-card-box-shadow, 0 1px 2px rgba(0, 0, 0, 0.06)));

    /* Accent: the theme's primary color. Soft and ink are mixed from it
     * instead of fixed tints, so they read on light, dark and glass
     * surfaces alike (ink leans toward the text color of the theme). */
    --accent: var(--chronos-accent, var(--primary-color, oklch(0.55 0.15 265)));
    --on-accent: var(--chronos-on-accent, var(--text-primary-color, #ffffff));
    --accent-soft: color-mix(in srgb, var(--accent) 16%, var(--surface));
    --accent-ink: color-mix(in srgb, var(--accent) 60%, var(--text));
    --weather: oklch(0.72 0.15 65);
    --weather-soft: color-mix(in srgb, var(--weather) 18%, var(--surface));
    --weather-ink: color-mix(in srgb, var(--weather) 55%, var(--text));

    /* Semantic. --ok doubles as the "running now" color (live dot, the
     * glow on the block in progress), hence its public name. */
    --ok: var(--chronos-active, var(--success-color, oklch(0.65 0.14 155)));
    --warn: var(--chronos-warning, var(--warning-color, oklch(0.72 0.15 65)));
    --danger: var(--chronos-danger, var(--error-color, oklch(0.60 0.18 25)));
    --info: var(--chronos-info, var(--info-color, oklch(0.60 0.13 230)));

    /* Block kind colors — Chronos identity, never change */
    --mode-eco: oklch(0.70 0.12 155);
    --mode-comfort: oklch(0.55 0.15 265);
    --mode-boost: oklch(0.62 0.20 30);
    --mode-night: oklch(0.45 0.10 280);
    --mode-off: oklch(0.70 0.01 85);

    --r-sm: 6px;
    --r-md: 10px;
    --r-lg: var(--chronos-card-radius, var(--ha-card-border-radius, 16px));
    --r-xl: 22px;
    --r-pill: 999px;

    --shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.06);
    --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04);
    --shadow-md: 0 4px 14px rgba(0, 0, 0, 0.10), 0 2px 4px rgba(0, 0, 0, 0.06);
    --shadow-lg: 0 16px 40px rgba(0, 0, 0, 0.16), 0 4px 12px rgba(0, 0, 0, 0.08);

    --block-edge: var(--text);
    --ease-out: cubic-bezier(.2, .8, .2, 1);

    --density-pad: 16px;
    --density-gap: 16px;
    --row-h: 56px;

    font-family: var(--font-sans);
    font-size: 14px;
    line-height: 1.45;
    color: var(--text);
    -webkit-font-smoothing: antialiased;
  }

  :host([density="compact"]) {
    --density-pad: 10px;
    --density-gap: 10px;
    --row-h: 44px;
  }
`;

// Shared component styles. Applied to every component.
// Does not redefine the tokens: inherits them from the chronos-card root.
export const chronosStyles = css`
  :host { display: block; }

  * { box-sizing: border-box; }
  button, input, select, textarea { font: inherit; color: inherit; }
  button { cursor: pointer; background: none; border: none; padding: 0; }
  input, textarea, select { outline: none; }

  .mono { font-family: var(--font-mono); font-feature-settings: "tnum" 1; }

  /* App shell */
  .app {
    display: grid;
    grid-template-columns: auto 1fr;
    min-height: 600px;
    height: 100%;
    background: var(--bg);
    border-radius: var(--r-lg);
    overflow: hidden;
    border: var(--card-border);
    position: relative;
    /* Establish a fresh stacking context so position:sticky / absolute /
     * z-index children (sidebar, topbar, drawers) can't escape the card
     * boundary in browsers where border-radius + overflow:hidden alone
     * fails to clip composited layers (Safari / iOS WebKit notably). */
    isolation: isolate;
    /* Belt-and-braces clipping: inset rounds defeat Safari's known
     * issue where overflow:hidden doesn't clip transform-promoted or
     * sticky descendants against the rounded corners. */
    clip-path: inset(0 round var(--r-lg));
  }

  .sidebar {
    width: 244px;
    background: var(--bg-soft);
    border-right: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    /* Extra top padding so the brand icon sits below the visual line of
     * the topbar / HA app header on tablet and mobile. Reported overlap on
     * narrow devices when the card edge-to-edge against the HA app bar. */
    padding: 24px 14px 18px;
    gap: 4px;
    min-height: 0;
    overflow-y: auto;
    position: relative;
    z-index: 30;
    transition: width 180ms ease;
  }
  .sidebar[data-mode="mini"] {
    width: 64px;
    padding: 18px 8px 14px;
    align-items: center;
  }
  .sidebar[data-mode="drawer"] {
    position: absolute;
    top: 0; left: 0; bottom: 0;
    width: 244px;
    box-shadow: 0 0 30px rgba(0,0,0,0.18);
  }
  .sidebar-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(0,0,0,0.32);
    z-index: 25;
    backdrop-filter: blur(2px);
  }
  .sidebar__hamburger {
    display: flex; align-items: center; justify-content: center;
    width: 40px; height: 40px; margin-bottom: 6px;
    border-radius: var(--r-md);
    color: var(--text-soft);
    transition: background 120ms, color 120ms;
  }
  .sidebar__hamburger:hover { background: var(--bg-sunken); color: var(--text); }
  .sidebar[data-mode="mini"] .sidebar__hamburger { align-self: center; }

  .sidebar__brand {
    display: flex; align-items: center; gap: 10px;
    padding: 6px 8px 18px;
    border-bottom: 1px solid var(--border-soft);
    margin-bottom: 10px;
  }
  .sidebar[data-mode="mini"] .sidebar__brand {
    padding: 6px 0 14px;
    border-bottom: 1px solid var(--border-soft);
    margin-bottom: 8px;
    width: 100%; justify-content: center;
  }
  .sidebar[data-mode="mini"] .nav-item {
    width: 40px; height: 40px;
    padding: 0;
    justify-content: center;
    gap: 0;
  }
  .sidebar[data-mode="mini"] .sidebar__footer {
    padding-top: 10px; align-items: center;
  }
  .sidebar__brand-mark {
    width: 30px; height: 30px; border-radius: 9px;
    background: linear-gradient(135deg, var(--accent), var(--weather));
    display: grid; place-items: center; color: white;
    font-weight: 700; font-size: 13px; letter-spacing: -0.02em;
    box-shadow: var(--shadow-sm);
  }
  .sidebar__brand-name { font-weight: 600; letter-spacing: -0.01em; font-size: 15px; }
  .sidebar__brand-sub { color: var(--text-muted); font-size: 11px; font-family: var(--font-mono); margin-top: 2px; }

  .nav-section { padding: 14px 8px 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); font-weight: 600; }

  .nav-item {
    display: flex; align-items: center; gap: 10px;
    width: 100%; padding: 9px 10px;
    border-radius: var(--r-md);
    color: var(--text-soft); font-size: 13.5px; font-weight: 500;
    text-align: left;
    transition: background 120ms, color 120ms;
  }
  .nav-item:hover { background: var(--bg-sunken); color: var(--text); }
  .nav-item[data-active="true"] {
    background: var(--accent-soft); color: var(--accent-ink); font-weight: 600;
  }
  .nav-item svg { width: 16px; height: 16px; flex: none; }

  .sidebar__footer { margin-top: auto; display: flex; flex-direction: column; gap: 6px; padding-top: 12px; border-top: 1px solid var(--border-soft); }

  /* Content area */
  .content { overflow: auto; min-height: 0; position: relative; }
  .content__inner { padding: 28px 36px 60px; max-width: 1400px; margin: 0 auto; }

  .topbar {
    position: sticky; top: 0; z-index: 20;
    display: flex; align-items: center; gap: 14px;
    padding: 14px 36px;
    background: color-mix(in srgb, var(--bg) 86%, transparent);
    backdrop-filter: saturate(1.2) blur(10px);
    border-bottom: 1px solid var(--border-soft);
  }
  .topbar__title { font-size: 18px; font-weight: 600; letter-spacing: -0.015em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .topbar__crumbs { color: var(--text-muted); font-size: 12.5px; font-family: var(--font-mono); }
  .topbar__spacer { flex: 1; }
  .topbar__time {
    font-family: var(--font-mono); font-size: 13px; color: var(--text-soft);
    background: var(--bg-sunken); padding: 6px 10px; border-radius: var(--r-md);
    border: 1px solid var(--border-soft);
    display: flex; align-items: center; gap: 8px;
  }
  .time-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 4px color-mix(in srgb, var(--ok) 25%, transparent); }

  /* Top navigation (nav_style "top", the default): ONE bar replaces the
   * sidebar and the old topbar. Entries are icon-only chips; the active
   * one expands into a pill with its label, which also takes over the
   * screen-title role of the old topbar. On narrow screens the row
   * scrolls horizontally: hidden scrollbar, faded edges as affordance. */
  .app--topnav { grid-template-columns: 1fr; }
  /* Embed mode: a single screen, no chrome. Let the content set the height
   * instead of the app's 600px minimum, and trim the generous screen
   * padding so the card sits compactly on a normal dashboard. */
  .app--embed { grid-template-columns: 1fr; min-height: 0; }
  .content__inner--embed { padding: 16px 18px 20px; }
  .topnav {
    position: sticky; top: 0; z-index: 20;
    display: flex; align-items: center; gap: 10px;
    padding: 8px 14px;
    background: color-mix(in srgb, var(--bg) 86%, transparent);
    backdrop-filter: saturate(1.2) blur(10px);
    border-bottom: 1px solid var(--border-soft);
  }
  .topnav__brand {
    display: flex; align-items: center; gap: 8px; flex: 0 0 auto;
    font-weight: 700; font-size: 13.5px; letter-spacing: -0.01em;
  }
  .topnav__logo {
    width: 26px; height: 26px; border-radius: 8px; overflow: hidden;
    display: grid; place-items: center;
    /* No plate behind the mark: the brand icon is a self-contained round
     * medallion, an accent square behind it would fight its shape. The
     * background only shows for the "C" text fallback. */
    background: transparent; color: var(--accent);
    font-weight: 700; font-size: 12px;
  }
  .topnav__clock {
    font-family: var(--font-mono); font-size: 12px; color: var(--text-soft);
    display: flex; align-items: center; gap: 6px; font-weight: 500;
  }
  .nav-scroll {
    display: flex; align-items: center; gap: 4px;
    overflow-x: auto; flex: 1 1 auto; min-width: 0;
    scrollbar-width: none; -webkit-overflow-scrolling: touch;
    padding: 4px 2px;
    mask-image: linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent);
    -webkit-mask-image: linear-gradient(to right, transparent, black 14px, black calc(100% - 14px), transparent);
  }
  .nav-scroll::-webkit-scrollbar { display: none; }
  .nav-sep { flex: 0 0 1px; height: 22px; background: var(--border); margin: 0 5px; }
  .nav-ic {
    flex: 0 0 auto;
    display: inline-flex; align-items: center; gap: 7px;
    height: 34px; padding: 0 9px;
    border-radius: var(--r-pill); border: 1px solid transparent;
    background: transparent; color: var(--text-soft);
    font-family: inherit; font-size: 12.5px; font-weight: 600;
    cursor: pointer; white-space: nowrap;
    transition: background 160ms, color 160ms, border-color 160ms, transform 160ms var(--ease-out);
  }
  .nav-ic:hover { background: var(--bg-sunken); color: var(--text); }
  .nav-ic svg { width: 17px; height: 17px; flex: none; }
  .nav-ic__lbl { display: none; }
  .nav-ic[data-active="true"] {
    background: var(--accent-soft); border-color: var(--accent); color: var(--accent-ink);
  }
  .nav-ic[data-active="true"] .nav-ic__lbl { display: inline; animation: chronos-fade .25s ease-out; }
  .nav-ic--accent { color: var(--accent); }
  @media (max-width: 560px) {
    .topnav__name { display: none; }
  }

  .page-title { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; margin: 0 0 4px; }
  .page-sub { color: var(--text-muted); font-size: 14px; margin: 0 0 22px; }

  /* Card */
  .card {
    background: var(--surface); border: var(--card-border);
    border-radius: var(--r-lg); padding: var(--density-pad);
    box-shadow: var(--card-shadow);
    /* Same reason as the forecast row: as a flex item inside .col, the
     * default min-width auto equals min-content and can blow the card out
     * of the parent width when its inner content (a long horizontal strip,
     * a wide table, etc.) doesn't shrink. Setting min-width:0 lets the
     * card honour its parent's bounds. */
    min-width: 0;
  }
  .card--pad-lg { padding: 22px; }
  .card--ghost { background: var(--bg-soft); }
  .card__header { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; row-gap: 8px; }
  .card__title { font-weight: 600; font-size: 15px; letter-spacing: -0.01em; margin: 0; }
  .card__sub { color: var(--text-muted); font-size: 12.5px; margin: 2px 0 0; }

  /* Button */
  .btn {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 8px 14px; border-radius: var(--r-md);
    border: 1px solid var(--border); background: var(--surface);
    font-size: 13px; font-weight: 500; color: var(--text);
    transition: background 120ms, border-color 120ms, transform 160ms var(--ease-out);
  }
  .btn:hover { background: var(--bg-soft); }
  .btn--primary { background: var(--accent); color: var(--on-accent); border-color: transparent; box-shadow: var(--shadow-sm); }
  .btn--primary:hover { background: color-mix(in srgb, var(--accent) 90%, black); }
  .btn--ghost { border-color: transparent; background: transparent; color: var(--text-soft); }
  .btn--ghost:hover { background: var(--bg-sunken); color: var(--text); }
  /* Disabled buttons must read as disabled: a delete that is refused (a mode
   * in use, the current mode) looked exactly like one that works. */
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .btn:disabled:hover { background: transparent; color: inherit; }
  .btn--primary:disabled:hover { background: var(--accent); color: var(--on-accent); }
  .btn--sm { padding: 5px 10px; font-size: 12px; }
  .btn--icon { padding: 8px; }
  .btn svg { width: 16px; height: 16px; }

  /* Chip */
  .chip {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 3px 9px; border-radius: var(--r-pill);
    background: var(--bg-sunken); border: 1px solid var(--border-soft);
    color: var(--text-soft); font-size: 11.5px; font-weight: 500;
  }
  .chip--accent { background: var(--accent-soft); color: var(--accent-ink); border-color: transparent; }
  .chip--weather { background: var(--weather-soft); color: var(--weather-ink); border-color: transparent; }
  .chip--on { background: color-mix(in srgb, var(--ok) 15%, transparent); color: var(--ok); border-color: transparent; }
  .chip svg { width: 11px; height: 11px; }
  .chip__dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }

  .tag {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 11px; font-family: var(--font-mono); color: var(--text-muted);
    padding: 2px 6px; border-radius: 5px; background: var(--bg-sunken);
  }

  /* Switch */
  .switch { position: relative; display: inline-block; width: 36px; height: 20px; cursor: pointer; }
  .switch input { display: none; }
  .switch__track {
    position: absolute; inset: 0; background: var(--border); border-radius: 999px;
    transition: background 220ms ease, box-shadow 220ms ease;
  }
  .switch__thumb {
    position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;
    background: white; border-radius: 50%;
    transition: transform 260ms var(--ease-out);
    box-shadow: 0 1px 3px rgba(0,0,0,0.2);
  }
  .switch input:checked ~ .switch__track {
    background: var(--accent);
    box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 45%, transparent);
  }
  .switch input:checked ~ .switch__thumb { transform: translateX(16px); }

  /* Input */
  .input, .select, .textarea {
    width: 100%; padding: 9px 12px; border-radius: var(--r-md);
    border: 1px solid var(--border); background: var(--surface);
    color: var(--text); font-size: 13px;
    transition: border-color 120ms, box-shadow 120ms;
  }
  .input:focus, .select:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
  /* Inline-editable text that must LOOK editable on hover: transparent at
   * rest, border + soft background under the pointer. Pair with an .edit-hint
   * icon in the same .row to make the affordance visible without hovering. */
  .input--ghost { border-color: transparent; background: transparent; }
  .input--ghost:hover { border-color: var(--border); background: var(--bg-soft); }
  .row:hover > .edit-hint, .input--ghost:hover ~ .edit-hint { color: var(--text-soft); }
  .edit-hint { color: var(--text-muted); opacity: 0.7; flex: 0 0 auto; display: inline-flex; cursor: pointer; }
  .field { display: flex; flex-direction: column; gap: 6px; }
  .field__label { font-size: 12px; font-weight: 500; color: var(--text-soft); }
  .field__hint { font-size: 11.5px; color: var(--text-muted); }

  /* Segmented */
  .segmented {
    display: inline-flex; padding: 3px;
    background: var(--bg-sunken); border: 1px solid var(--border-soft);
    border-radius: var(--r-md); gap: 2px;
  }
  .segmented button {
    padding: 6px 12px; border-radius: 7px; color: var(--text-soft);
    font-size: 12.5px; font-weight: 500;
    transition: background 200ms ease, color 200ms ease, box-shadow 200ms ease, transform 160ms var(--ease-out);
  }
  .segmented button[data-active="true"] {
    background: var(--surface); color: var(--text); box-shadow: var(--shadow-xs);
  }

  .divider { height: 1px; background: var(--border-soft); margin: 16px 0; border: 0; }

  /* Timeline */
  .timeline {
    position: relative; width: 100%; height: 88px;
    background: var(--bg-sunken); border: 1px solid var(--border-soft);
    border-radius: var(--r-md); overflow: hidden; user-select: none;
  }
  .timeline--compact { height: 36px; }
  .timeline--mini { height: 14px; border-radius: 7px; }

  .timeline__hours {
    position: absolute; inset: 0;
    display: grid; grid-template-columns: repeat(24, 1fr);
    pointer-events: none;
  }
  .timeline__hours > div { border-right: 1px solid color-mix(in srgb, var(--border) 50%, transparent); }
  .timeline__hours > div:nth-child(6n+1) { border-right-color: var(--border); }
  .timeline__hours > div:last-child { border-right: 0; }

  .timeline__labels {
    position: absolute; inset: 0; pointer-events: none;
    font-family: var(--font-mono); font-size: 10px; color: var(--text-muted);
  }
  .timeline__labels span { position: absolute; bottom: 3px; transform: translateX(-50%); }

  .tl-block {
    position: absolute; top: 6px; bottom: 22px; border-radius: 6px;
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 8px; font-size: 11.5px; font-weight: 600; color: white;
    overflow: hidden; cursor: grab;
    transition: filter 120ms, box-shadow 120ms;
    border: 1.5px solid var(--block-edge);
    box-shadow: 0 1px 2px rgba(0,0,0,0.08);
    /* On touch devices the browser by default tries to scroll the page when
     * the finger drags on a non-scrollable element. touch-action: none stops
     * that, so our pointermove drag handlers can actually receive the events
     * and the user can move blocks on phones / tablets. */
    touch-action: none;
    /* The block is its own size container so its text can drop out by its
     * real width: on a phone a two-hour block is ~30px and a clipped "s…08:0"
     * is worse than nothing. The full text is in the tooltip and, on the
     * read-only bars, in the caption a tap opens (.tl-peek). */
    container-type: inline-size;
  }
  @container (max-width: 8.5em) { .tl-block__lbl { display: none; } }
  @container (max-width: 4.8em) { .tl-block__time { display: none; } }
  .tl-block:hover { filter: brightness(1.05); box-shadow: 0 2px 8px rgba(0,0,0,0.18); }
  /* The block running right now breathes in the "active" color. A filter,
   * not box-shadow: the weather-rule glow owns box-shadow, and an animated
   * box-shadow would replace it. */
  .tl-block[data-current="1"] { animation: chronos-glow 2.4s ease-in-out infinite; }
  @keyframes chronos-glow {
    0%, 100% { filter: drop-shadow(0 0 1px color-mix(in srgb, var(--ok) 40%, transparent)); }
    50% { filter: drop-shadow(0 0 6px color-mix(in srgb, var(--ok) 90%, transparent)); }
  }
  .tl-peek {
    display: flex; align-items: center; gap: 6px; margin-top: 6px;
    font-size: 11.5px; color: var(--text-soft); animation: chronos-fade .2s ease-out;
  }
  .tl-peek__dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
  .tl-block[data-selected="true"] { outline: 2px solid var(--accent); outline-offset: 2px; z-index: 2; }
  /* A block an active weather rule points at: amber glow AND a dot in the
   * corner. Both on purpose: the glow reads at a glance on a wide block,
   * the dot is what survives when the block is only a few pixels wide.
   * Selection already uses outline, so the glow can own box-shadow. */
  .tl-block[data-ruled="1"] {
    box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--weather) 70%, transparent),
                0 0 10px 1px color-mix(in srgb, var(--weather) 55%, transparent);
  }
  .tl-block[data-ruled="1"]::after {
    content: ""; position: absolute; top: 3px; right: 4px;
    width: 6px; height: 6px; border-radius: 50%;
    background: var(--weather); box-shadow: 0 0 0 1.5px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
  /* Mini keeps only the glow: a dot on a 12px-tall bar is just noise. */
  .timeline--mini .tl-block[data-ruled="1"]::after { display: none; }

  /* Worst-case run tail: the stretch a block's action can reach when a
   * scale rule maxes out (irrigation watering longer on a hot day). Hatched
   * and semi-transparent so the solid part stays "what you configured" and
   * this reads as "and up to here". */
  .tl-run {
    position: absolute; top: 6px; bottom: 22px;
    border-radius: 0 6px 6px 0; pointer-events: none;
    border: 1.5px dashed color-mix(in srgb, var(--text) 45%, transparent);
    border-left: none;
    background: repeating-linear-gradient(
      45deg,
      color-mix(in srgb, var(--text) 16%, transparent) 0 4px,
      transparent 4px 9px
    );
  }
  .timeline--compact .tl-run { top: 3px; bottom: 3px; }
  .timeline--mini .tl-run { top: 0; bottom: 0; border-radius: 0; }

  /* Where a block with a random shift can land. Fainter than the run tail:
   * this is "it could start anywhere in here", not "it will run this long". */
  .tl-jit {
    position: absolute; top: 6px; bottom: 22px; border-radius: 4px;
    pointer-events: none; opacity: 0.75;
    border: 1px dashed color-mix(in srgb, var(--text) 28%, transparent);
    background: repeating-linear-gradient(
      -45deg,
      color-mix(in srgb, var(--text) 10%, transparent) 0 3px,
      transparent 3px 8px
    );
  }
  .timeline--compact .tl-jit { top: 3px; bottom: 3px; }
  .timeline--mini .tl-jit { display: none; }

  /* Reference overlay: a second schedule shown under the linear bar for
   * comparison. Muted and never interactive; stretches that overlap the
   * schedule being shown get a red outline, which is what you look for
   * when two irrigation zones must not run together. */
  .tl-ref { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
  .tl-ref__label {
    flex: 0 0 auto; max-width: 120px; font-size: 10.5px; color: var(--text-muted);
    font-weight: 600; letter-spacing: 0.02em;
  }
  .tl-ref__track {
    position: relative; flex: 1; height: 14px; min-width: 0;
    background: var(--bg-sunken); border-radius: 4px;
    border: 1px solid var(--border-soft); overflow: hidden;
  }
  .tl-ref__block { position: absolute; top: 0; bottom: 0; border-radius: 3px; opacity: 0.85; }
  .tl-ref__block[data-clash="1"] { outline: 1.5px solid var(--danger); outline-offset: -1.5px; }
  .timeline--compact .tl-block { top: 3px; bottom: 3px; font-size: 10.5px; padding: 0 6px; }
  .timeline--mini .tl-block { top: 0; bottom: 0; border-radius: 0; font-size: 0; border-width: 1px; }

  .tl-block__handle {
    position: absolute; top: 0; bottom: 0; width: 6px;
    cursor: ew-resize; background: rgba(255,255,255,0.0);
    transition: background 120ms;
  }
  .tl-block__handle:hover { background: rgba(255,255,255,0.25); }
  .tl-block__handle--l { left: 0; border-radius: 6px 0 0 6px; }
  .tl-block__handle--r { right: 0; border-radius: 0 6px 6px 0; }

  .tl-now {
    position: absolute; top: 0; bottom: 0; width: 2px;
    background: var(--danger); pointer-events: none;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 20%, transparent);
  }
  .tl-now::before {
    content: ""; position: absolute; top: -4px; left: -4px;
    width: 10px; height: 10px; background: var(--danger); border-radius: 50%;
    border: 2px solid var(--bg);
    animation: chronos-pulse 2.4s ease-out infinite;
  }
  @keyframes chronos-pulse {
    0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--danger) 55%, transparent); }
    70%, 100% { box-shadow: 0 0 0 10px color-mix(in srgb, var(--danger) 0%, transparent); }
  }

  .tl-weather { position: absolute; top: 0; left: 0; right: 0; height: 6px; }
  .tl-weather__cell { position: absolute; top: 0; bottom: 0; }
  .tl-weather__cell[data-state="rain"] { background: color-mix(in srgb, var(--info) 50%, transparent); }
  .tl-weather__cell[data-state="sun"] { background: color-mix(in srgb, var(--weather) 60%, transparent); }
  .tl-weather__cell[data-state="cloud"] { background: color-mix(in srgb, var(--text-muted) 30%, transparent); }
  .tl-weather__cell[data-state="snow"] { background: color-mix(in srgb, var(--info) 25%, transparent); }

  /* Radial */
  .radial { width: 100%; aspect-ratio: 1; max-width: 520px; margin: 0 auto; display: block; }
  .radial text { font-family: var(--font-mono); fill: var(--text-soft); }
  .radial .radial__label { font-family: var(--font-sans); fill: var(--text); font-weight: 700; }

  /* List timeline */
  .tl-list { display: flex; flex-direction: column; gap: 6px; }
  .tl-list__row {
    display: grid; grid-template-columns: 110px 1fr auto;
    align-items: center; gap: 14px; padding: 10px 12px;
    background: var(--bg-sunken); border: 1px solid var(--border-soft);
    border-radius: var(--r-md); cursor: pointer;
  }
  /* Selection: accent mixed over the theme background, NOT the fixed
   * light --accent-soft. --accent-soft without its --accent-ink pairing is
   * unreadable in dark mode (light background + the HA theme's light
   * text). */
  .tl-list__row[data-selected="true"] {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--bg-sunken));
  }
  .tl-list__time { font-family: var(--font-mono); font-size: 13px; color: var(--text); font-weight: 500; }
  .tl-list__mode-dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; margin-right: 8px; vertical-align: middle; }
  .tl-list__mode { font-size: 13px; font-weight: 500; }

  /* Week grid */
  .weekgrid { display: grid; gap: 6px; }
  .weekgrid__row { display: grid; grid-template-columns: 50px 1fr; gap: 8px; align-items: center; }
  .weekgrid__day { font-size: 12px; font-weight: 600; color: var(--text-soft); font-family: var(--font-mono); text-transform: uppercase; }

  /* Schedule card */
  .sched-card {
    background: var(--surface); border: var(--card-border);
    border-radius: var(--r-lg); padding: 18px;
    box-shadow: var(--card-shadow);
    display: flex; flex-direction: column; gap: 14px;
    transition: border-color 160ms, transform 160ms var(--ease-out), box-shadow 160ms;
    cursor: pointer;
  }
  .sched-card:hover { border-color: color-mix(in srgb, var(--accent) 40%, var(--border)); }
  .sched-card[data-selected="true"] { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }
  .sched-card__header { display: flex; align-items: center; gap: 12px; }
  .sched-card__title { font-size: 15.5px; font-weight: 600; letter-spacing: -0.01em; margin: 0; flex: 1; }
  .sched-card__sub { color: var(--text-muted); font-size: 12.5px; margin: 2px 0 0; font-family: var(--font-mono); }
  .sched-card__footer { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .sched-card__devices { display: flex; gap: 4px; }
  .device-icon-pill {
    width: 26px; height: 26px; border-radius: 7px;
    background: var(--bg-sunken); display: grid; place-items: center;
    color: var(--text-soft); border: 1px solid var(--border-soft);
  }
  .device-icon-pill svg { width: 14px; height: 14px; }

  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: var(--density-gap); }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--density-gap); }
  .grid-auto { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: var(--density-gap); }

  /* Device row */
  .device-row {
    display: flex; align-items: center; gap: 12px;
    padding: 10px 12px; border-radius: var(--r-md);
    transition: background 120ms;
  }
  .device-row:hover { background: var(--bg-sunken); }
  .device-row__icon {
    width: 36px; height: 36px; border-radius: 10px;
    background: var(--bg-sunken); display: grid; place-items: center;
    color: var(--text-soft); border: 1px solid var(--border-soft);
    flex-shrink: 0;
  }
  .device-row__icon svg { width: 17px; height: 17px; }
  .device-row__main { flex: 1; min-width: 0; }
  .device-row__name { font-weight: 500; font-size: 13.5px; }
  .device-row__meta { font-size: 11.5px; color: var(--text-muted); font-family: var(--font-mono); }

  /* Rule builder */
  .rule-block {
    background: var(--bg-sunken); border: 1px solid var(--border-soft);
    border-radius: var(--r-md); padding: 14px;
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .rule-block__label {
    font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em;
    padding: 3px 8px; border-radius: 5px;
  }
  .rule-block__label--if { background: var(--weather-soft); color: var(--weather-ink); }
  .rule-block__label--then { background: var(--accent-soft); color: var(--accent-ink); }
  .rule-token {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 7px; padding: 5px 10px; font-size: 12.5px;
  }
  .rule-token--accent { background: var(--accent-soft); border-color: transparent; color: var(--accent-ink); font-weight: 500; }
  .rule-token--weather { background: var(--weather-soft); border-color: transparent; color: var(--weather-ink); font-weight: 500; }
  /* Drop indicator while reordering rules manually. */
  .rule-block--dragover { box-shadow: inset 0 2px 0 0 var(--accent); }

  /* Sticky action bar for long builder forms: keeps Save/Cancel reachable
   * without scrolling to the very bottom of the page. Sits inside the
   * scrolling .content area, pinned to its bottom edge. */
  .builder-actions {
    position: sticky; bottom: 0; z-index: 5;
    display: flex; justify-content: flex-end; gap: 8px; align-items: center;
    padding: 12px 4px; margin-top: 4px;
    background: color-mix(in srgb, var(--bg) 90%, transparent);
    backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
    border-top: 1px solid var(--border-soft);
  }

  /* Live screen: weather hero with source switcher */
  .lv-hero {
    position: relative; overflow: hidden; padding: 18px;
    border-radius: var(--r-lg); border: var(--card-border); box-shadow: var(--card-shadow);
    background:
      radial-gradient(120% 140% at 85% -20%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 55%),
      radial-gradient(90% 120% at 10% 120%, color-mix(in srgb, var(--info) 15%, transparent), transparent 60%),
      var(--surface);
  }
  .lv-hero__icon {
    width: 56px; height: 56px; border-radius: 16px; flex: 0 0 auto;
    background: color-mix(in srgb, var(--weather) 22%, var(--surface));
    display: grid; place-items: center; color: var(--weather-ink);
  }
  .lv-temp {
    font-size: 48px; font-weight: 700; letter-spacing: -0.04em; line-height: 1;
    font-family: var(--font-mono);
  }
  .lv-temp__alt { font-size: 22px; color: var(--text-soft); margin-left: 4px; }
  .lv-cond { color: var(--text-soft); font-size: 14px; margin-top: 5px; }
  .lv-stats { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 16px; }
  .lv-stat {
    background: color-mix(in srgb, var(--text) 4%, transparent);
    border: 1px solid var(--border-soft);
    border-radius: var(--r-md); padding: 8px 12px; min-width: 88px;
  }
  .lv-stat b { display: block; font-size: 15px; font-weight: 650; font-family: var(--font-mono); }
  .lv-stat .lbl { font-size: 10px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
  .lv-stat .cmp { display: block; font-size: 11px; color: var(--text-soft); font-family: var(--font-mono); margin-top: 2px; }
  .lv-delta {
    display: inline-block; margin-left: 5px; padding: 0 5px; border-radius: 6px;
    font-size: 9.5px; font-family: var(--font-mono); vertical-align: middle;
  }
  .lv-delta[data-lvl="ok"] { background: color-mix(in srgb, var(--ok) 15%, transparent); color: var(--ok); }
  .lv-delta[data-lvl="warn"] { background: color-mix(in srgb, var(--warn) 15%, transparent); color: var(--warn); }
  .lv-delta[data-lvl="bad"] { background: color-mix(in srgb, var(--danger) 15%, transparent); color: var(--danger); }
  .lv-src {
    padding: 3px 10px; border-radius: var(--r-pill); font-size: 11px; cursor: pointer;
    background: var(--bg-sunken); border: 1px solid var(--border-soft);
    color: var(--text-soft); font-family: inherit;
  }
  .lv-src[data-on="1"] { background: var(--accent-soft); border-color: var(--accent); color: var(--text); }

  /* Live hero: animated weather backdrop. Everything is transform /
   * opacity / background-position CSS loops behind the hero content,
   * capped at low opacity so the numbers stay readable. Rain drops are
   * individual elements with randomized inline styles (see live.ts);
   * the rest is static markup per condition. */
  .lv-hero > :not(.lv-fx) { position: relative; z-index: 1; }
  .lv-fx {
    position: absolute; inset: 0; z-index: 0;
    overflow: hidden; border-radius: inherit; pointer-events: none;
  }
  .lv-fx__glow {
    position: absolute; width: 440px; height: 440px; right: -130px; top: -170px; border-radius: 50%;
    background: radial-gradient(circle,
      color-mix(in srgb, var(--weather) 30%, transparent),
      color-mix(in srgb, var(--weather) 10%, transparent) 45%, transparent 70%);
    animation: lvfx-breathe 7s ease-in-out infinite;
  }
  .lv-fx__glow--night {
    background: radial-gradient(circle,
      color-mix(in srgb, var(--info) 20%, transparent),
      color-mix(in srgb, var(--info) 7%, transparent) 45%, transparent 70%);
  }
  @keyframes lvfx-breathe { 0%, 100% { transform: scale(1); opacity: .75; } 50% { transform: scale(1.14); opacity: 1; } }
  .lv-fx__cloud {
    position: absolute; height: 90px; border-radius: 999px;
    background: color-mix(in srgb, var(--text) 6%, transparent); filter: blur(17px);
    animation: lvfx-drift linear infinite;
  }
  @keyframes lvfx-drift { from { transform: translateX(-420px); } to { transform: translateX(1400px); } }
  .lv-fx__fog {
    position: absolute; left: -30%; width: 160%; height: 74px; border-radius: 999px;
    background: color-mix(in srgb, var(--text) 5%, transparent); filter: blur(22px);
    animation: lvfx-fogdrift 26s ease-in-out infinite alternate;
  }
  @keyframes lvfx-fogdrift { from { transform: translateX(-5%); } to { transform: translateX(5%); } }
  .lv-fx__drops { position: absolute; inset: -20%; transform: rotate(12deg); }
  .lv-fx__drops--storm { transform: rotate(18deg); }
  .lv-fx__drops i {
    position: absolute; top: -46px; display: block; border-radius: 1px;
    background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--info) 75%, transparent));
    animation: lvfx-drop linear infinite;
  }
  @keyframes lvfx-drop { to { transform: translateY(840px); } }
  .lv-fx__dim { position: absolute; inset: 0; background: rgba(8, 10, 16, 0.32); }
  .lv-fx__flash {
    position: absolute; inset: 0; opacity: 0;
    background: radial-gradient(80% 60% at 62% 0%,
      rgba(214, 226, 255, 0.85), rgba(160, 190, 255, 0.22) 55%, transparent 78%);
    animation: lvfx-lightning 7s infinite;
  }
  .lv-fx__flash--b { animation-delay: 3.4s; animation-duration: 9.5s; }
  @keyframes lvfx-lightning {
    0%, 96.4%, 100% { opacity: 0; }
    97% { opacity: .55; }
    97.5% { opacity: .06; }
    98.1% { opacity: .8; }
    99% { opacity: 0; }
  }
  .lv-fx__snow {
    position: absolute; inset: 0; opacity: .8;
    background-image:
      radial-gradient(2.1px 2.1px at 22% 24%, color-mix(in srgb, var(--text) 55%, transparent), transparent 60%),
      radial-gradient(1.7px 1.7px at 64% 58%, color-mix(in srgb, var(--text) 42%, transparent), transparent 60%),
      radial-gradient(1.4px 1.4px at 86% 12%, color-mix(in srgb, var(--text) 34%, transparent), transparent 60%),
      radial-gradient(1.9px 1.9px at 40% 80%, color-mix(in srgb, var(--text) 48%, transparent), transparent 60%);
    background-size: 150px 150px;
    animation: lvfx-snowfall 11s linear infinite;
  }
  .lv-fx__snow--far { background-size: 220px 220px; opacity: .5; animation: lvfx-snowfall-far 17s linear infinite; }
  @keyframes lvfx-snowfall { from { background-position: 0 0; } to { background-position: 150px 300px; } }
  @keyframes lvfx-snowfall-far { from { background-position: 0 0; } to { background-position: -220px 440px; } }
  @media (prefers-reduced-motion: reduce) {
    .lv-fx, .lv-fx * { animation: none !important; }
    .lv-fx__drops, .lv-fx__flash { display: none; }
  }

  /* Live screen: interactive hourly strip */
  .lv-hours { display: flex; gap: 4px; overflow-x: auto; padding-bottom: 6px; }
  .lv-hour {
    flex: 1 0 44px; border: 1px solid transparent; border-radius: var(--r-md);
    padding: 8px 3px 6px; text-align: center; cursor: pointer;
    background: transparent; color: var(--text); font-family: inherit;
  }
  .lv-hour:hover { background: var(--bg-sunken); }
  .lv-hour[data-sel="1"] { background: var(--accent-soft); border-color: var(--accent); }
  .lv-hour .h { font-size: 10px; color: var(--text-muted); }
  .lv-hour .ic { margin-top: 4px; }
  .lv-hour .ic svg { width: 16px; height: 16px; }
  .lv-hour .tp { font-size: 12.5px; font-weight: 650; margin-top: 2px; }
  .lv-hour .bar { width: 6px; margin: 5px auto 0; border-radius: 3px; opacity: 0.85; }
  .lv-hour .rn { font-size: 9px; color: var(--info); margin-top: 2px; min-height: 11px; }
  .lv-detail {
    display: flex; gap: 20px; flex-wrap: wrap; padding: 10px 4px 0;
    color: var(--text-soft); font-size: 12.5px;
    border-top: 1px solid var(--border-soft); margin-top: 6px;
  }
  .lv-detail b { color: var(--text); font-weight: 650; }
  .lv-detail span { display: inline-flex; align-items: center; gap: 5px; }

  /* KPI */
  .kpi {
    padding: 16px; border-radius: var(--r-lg); background: var(--surface);
    border: var(--card-border); box-shadow: var(--card-shadow);
    /* A label wider than a phone-width third (a long word at a large font)
     * breaks instead of pushing the row out of the card. */
    min-width: 0; overflow-wrap: anywhere;
  }
  /* Three KPIs stay on one row at every width: stacked full-width on a
   * phone they filled half the screen with three numbers. */
  .kpi-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--density-gap); }
  .kpi__label { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); font-weight: 600; }
  .kpi__value { font-size: 28px; font-weight: 700; letter-spacing: -0.03em; font-family: var(--font-mono); margin-top: 6px; }
  .kpi__delta { font-size: 12px; color: var(--text-muted); margin-top: 4px; }

  .live-device {
    display: grid; grid-template-columns: 40px 1fr auto auto;
    gap: 12px; align-items: center; padding: 10px 12px;
    border-radius: var(--r-md); border: 1px solid var(--border-soft);
  }
  .live-device + .live-device { margin-top: 6px; }
  .live-device__bar { width: 80px; height: 6px; border-radius: 3px; background: var(--bg-sunken); overflow: hidden; }
  .live-device__bar > div { height: 100%; background: var(--accent); border-radius: 3px; transition: width 300ms; }

  /* Wizard */
  .wizard-stepper { display: flex; gap: 6px; margin-bottom: 24px; flex-wrap: wrap; }
  .wizard-step {
    flex: 1 1 0; min-width: 0;
    display: flex; align-items: center; gap: 10px;
    padding: 12px 14px; border-radius: var(--r-md);
    background: var(--bg-sunken); border: 1px solid var(--border-soft);
    font-size: 12.5px; color: var(--text-muted); font-weight: 500;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .wizard-step[data-state="active"] { background: var(--accent-soft); color: var(--accent-ink); border-color: transparent; }
  .wizard-step[data-state="done"] { background: color-mix(in srgb, var(--ok) 12%, transparent); color: var(--ok); border-color: transparent; }
  .wizard-step__num {
    width: 22px; height: 22px; border-radius: 50%;
    background: var(--surface); border: 1px solid var(--border);
    display: grid; place-items: center; font-size: 11px; font-weight: 600;
    font-family: var(--font-mono);
    flex-shrink: 0;
  }
  .wizard-step[data-state="done"] .wizard-step__num { background: var(--ok); color: white; border-color: transparent; }
  .wizard-step[data-state="active"] .wizard-step__num { background: var(--accent); color: var(--on-accent); border-color: transparent; }
  /* Narrow viewports: collapse the step labels except for the active one
   * so all six step indicators stay visible without overflowing. */
  @media (max-width: 700px) {
    .wizard-stepper { gap: 4px; }
    .wizard-step { padding: 8px 10px; gap: 6px; }
    .wizard-step > span:not(.wizard-step__num) { display: none; }
    .wizard-step[data-state="active"] > span:not(.wizard-step__num) { display: inline; }
  }

  .tile-pick {
    padding: 14px; border-radius: var(--r-lg); border: 1px solid var(--border);
    background: var(--surface); cursor: pointer;
    display: flex; flex-direction: column; gap: 8px;
    transition: border-color 120ms, background 120ms, transform 160ms var(--ease-out); text-align: left; width: 100%;
  }
  .tile-pick:hover { border-color: color-mix(in srgb, var(--accent) 30%, var(--border)); }
  .tile-pick:disabled { opacity: 0.4; cursor: not-allowed; }
  .tile-pick:disabled:hover { border-color: var(--border); }
  .tile-pick[data-selected="true"] { border-color: var(--accent); background: color-mix(in srgb, var(--accent-soft) 60%, var(--surface)); }
  .tile-pick__icon {
    width: 34px; height: 34px; border-radius: 9px;
    background: var(--accent-soft); color: var(--accent-ink);
    display: grid; place-items: center;
  }
  .tile-pick__name { font-weight: 600; font-size: 13.5px; }
  .tile-pick__desc { color: var(--text-muted); font-size: 12px; }

  /* Modal overlay */
  .modal-overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 300;
    display: grid; place-items: center; padding: 20px;
    /* A translucent (glass) --chronos-surface must stay readable here. */
    backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  }

  /* Motion. Entrance: cards and KPIs rise in, staggered by an inline --i
   * (the index in their list); a screen fades in when its tab is opened.
   * Fill "backwards" only: once done no transform is left behind, which
   * would otherwise turn every card into the containing block of the
   * position:fixed modals some screens render inside them. */
  @keyframes chronos-in { from { opacity: 0; transform: translateY(10px) scale(.98); } }
  @keyframes chronos-fade { from { opacity: 0; } }
  .card, .kpi, .sched-card {
    animation: chronos-in .45s var(--ease-out) backwards;
    animation-delay: calc(var(--i, 0) * 45ms);
  }
  .content__inner > * { animation: chronos-fade .3s ease-out backwards; }
  /* Press feedback. */
  .btn:active, .nav-ic:active, .nav-item:active, .segmented button:active,
  .tile-pick:active, .lv-src:active, .lv-hour:active { transform: scale(.965); }
  .btn:disabled:active { transform: none; }
  /* The schedule card only when the press is not on one of its controls or
   * its timeline. A rule of its own: a browser without :has() drops the
   * whole selector list, and would lose the buttons' feedback with it. */
  .sched-card:active:not(:has(.btn:active, .switch:active, chronos-timeline:active)) { transform: scale(.965); }
  /* Everything above, and every other transition of the card, is off for
   * viewers who asked the system for less motion. */
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
    .btn:active, .nav-ic:active, .nav-item:active, .segmented button:active,
    .tile-pick:active, .lv-src:active, .lv-hour:active, .sched-card:active { transform: none !important; }
  }

  /* Utility */
  /* Rows wrap. Below the width where their content fits, the alternative is
   * the content escaping the card, which .app clips: the layout probe found
   * this in the editor header, the compare picker and the settings headers
   * at phone widths with a large font. Inert while everything fits. */
  .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .col { display: flex; flex-direction: column; gap: 10px; }
  /* Page headers put the title on the left and the action buttons on the right.
   * They must be allowed to wrap: on a phone the two sides cannot share a line,
   * and a non-wrapping row is pushed past .app's clip-path, which silently eats
   * the buttons instead of scrolling to them (issue #22, "Add" gone on mobile).
   * Wrapping is inert while everything fits, so it needs no breakpoint. */
  .sp-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; row-gap: 10px; }
  .sp-between > .row { flex-wrap: wrap; }
  .text-mute { color: var(--text-muted); }
  .text-soft { color: var(--text-soft); }
  .text-sm { font-size: 12.5px; }
  .text-xs { font-size: 11.5px; }
  .fw-600 { font-weight: 600; }
  .fw-500 { font-weight: 500; }
  .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  /* Editor 2-column layout (timeline + block detail). Stacks on tablet. */
  .editor-cols {
    display: grid;
    grid-template-columns: 1fr 340px;
    gap: 18px;
  }

  /* Rule builder weather variables picker grid */
  .wr-vars { max-height: 380px; overflow-y: auto; padding-right: 4px; }

  @media (max-width: 1000px) {
    .editor-cols { grid-template-columns: 1fr; }
  }

  @media (max-width: 900px) {
    .grid-2, .grid-3 { grid-template-columns: 1fr; }
    .content__inner { padding: 18px 16px 40px; }
    .topbar { padding: 12px 16px; }
    .topbar__crumbs { display: none; }
    .topbar__title { font-size: 16px; }
  }

  @media (max-width: 600px) {
    .content__inner { padding: 14px 10px 30px; }
    .topbar { padding: 10px 12px; gap: 8px; }
    .topbar__title { font-size: 14px; }
    .page-title { font-size: 22px !important; }
    .page-sub { font-size: 12px !important; }
    .card { padding: 12px !important; }
    .card--pad-lg { padding: 16px !important; }
    .device-row { flex-wrap: wrap; gap: 8px; padding: 10px 8px !important; }
    .device-row__main { flex: 1 1 100%; min-width: 0; }
    .rule-block { flex-wrap: wrap; padding: 10px 8px !important; gap: 6px; }
    .timeline { height: 76px; }
    .radial { max-width: 360px; }
    .weekgrid__row { grid-template-columns: 38px 1fr; gap: 6px; }
    .kpi { padding: 12px; }
    .kpi__value { font-size: 22px; }
    .kpi-row { gap: 8px; }
    .kpi-row .kpi { padding: 10px; }
    .kpi-row .kpi__label { font-size: 10px; letter-spacing: 0.06em; }
    .kpi-row .kpi__value { font-size: 20px; margin-top: 4px; }
    .kpi-row .kpi__delta { display: none; }
    .sched-card { padding: 12px; gap: 10px; }
    .grid-auto { grid-template-columns: 1fr !important; }
    /* Hourly strip on phone: keep the horizontal scroll but make the
     * tap targets a touch wider so fingers land on the right hour. */
    .lv-hour { flex-basis: 48px; }
    .lv-temp { font-size: 40px; }
    .wr-vars { max-height: 260px; }
    .segmented button { padding: 5px 8px; font-size: 11.5px; }
    .btn { padding: 7px 10px; font-size: 12.5px; }
  }

  /* Form controls and their .field wrappers must be allowed to shrink: a
   * datetime-local input has a wide intrinsic size and, with min-width:auto,
   * a grid column cannot go below it, so a phone with a large font overflowed
   * by a few pixels (caught by the layout probe on the History filters). */
  .field { min-width: 0; }
  .input, .select { min-width: 0; max-width: 100%; }

  /* Sidebar panel host (<chronos-panel>): the content area is ours, so the
   * card fills it edge to edge with no card chrome; .content scrolls. */
  :host([sidebar]) { height: 100%; }
  :host([sidebar]) .app { border-radius: 0; border: 0; clip-path: none; min-height: 0; height: 100%; }
  .nav-ic--menu { flex: 0 0 auto; margin-right: 2px; }

  .chip--paused { background: color-mix(in srgb, var(--warn) 14%, transparent); color: var(--warn); border-color: color-mix(in srgb, var(--warn) 35%, transparent); }
  .chip--conflict { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); border-color: color-mix(in srgb, var(--danger) 35%, transparent); }
  .chip--idle { background: var(--bg-sunken); color: var(--text-muted); border-style: dashed; }

  /* Overview group headers (issue #24): a full-width button so the whole
   * line toggles, styled as a section title rather than a control. */
  .group-head {
    display: flex; align-items: center; gap: 8px; width: 100%;
    padding: 6px 2px; background: none; border: 0; border-bottom: 1px solid var(--border-soft);
    color: var(--text); font: inherit; font-weight: 600; font-size: 13.5px;
    cursor: pointer; text-align: left; border-radius: 0;
  }
  .group-head:hover { color: var(--accent); }
  .group-head[data-collapsed="true"] { color: var(--text-muted); }
  .group-head__name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .group-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; display: inline-block; }
  .chip--group { gap: 4px; }
  .group-swatch {
    width: 22px; height: 22px; border-radius: 50%; border: 2px solid transparent; padding: 0;
    display: inline-grid; place-items: center; cursor: pointer;
  }
  .group-swatch[data-active="true"] { border-color: var(--text); box-shadow: 0 0 0 2px var(--surface) inset; }
  .topnav__zone { margin-left: 5px; font-size: 10px; font-weight: 500; color: var(--text-muted); }
  .chip--once { background: var(--accent-soft); color: var(--accent-ink); border-color: transparent; }
`;
