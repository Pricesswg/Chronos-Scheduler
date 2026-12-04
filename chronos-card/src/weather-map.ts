import { LitElement, html, css, unsafeCSS, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import * as L from "leaflet";
import { LEAFLET_CSS } from "./leaflet-css";
import { icon } from "./icons";
import { t } from "./i18n";

/** Radar frame: RainViewer timestamp (unix seconds) + its preloaded tile
 * layer. All frames stay on the map at opacity 0 so scrubbing/playing is
 * instant instead of re-fetching tiles per step. */
interface RadarFrame {
  time: number;
  layer: L.TileLayer;
}

const OWM_LAYERS = [
  { id: "temp_new", key: "temp" },
  { id: "wind_new", key: "wind" },
  { id: "clouds_new", key: "clouds" },
  { id: "pressure_new", key: "pressure" },
] as const;

/** Base map sources. None needs an API key.
 *
 * Esri's gray canvases are the default: a quiet background made for data
 * overlays, in a light and a dark variant, on legacy tile endpoints Esri
 * keeps serving without a key. CARTO stays selectable for whoever prefers
 * its look, but since September 2026 CARTO stamps "API KEY REQUIRED" across
 * every keyless tile, so it is no longer the default. OpenTopoMap is the
 * community terrain map. "custom" takes any https XYZ template, for a
 * self-hosted tile server or a provider the user holds a key for.
 *
 * Never point a distributed app at tile.openstreetmap.org: the OSM tile
 * policy forbids it and their server answers offending clients with
 * "Access blocked" text tiles. Sources without a dark variant get a CSS
 * filter stack in dark mode instead. */
interface BaseSource {
  light: string;
  dark?: string;
  subdomains?: string;
  maxZoom: number;
  attribution: string;
}
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const BASE_SOURCES: Record<string, BaseSource> = {
  esri: {
    light: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    dark: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    maxZoom: 16,
    attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
  },
  carto: {
    light: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    dark: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    subdomains: "abcd",
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  },
  topo: {
    light: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    subdomains: "abc",
    maxZoom: 15,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM &middot; &copy; <a href="https://opentopomap.org/">OpenTopoMap</a> (CC-BY-SA)',
  },
};
const DEFAULT_SOURCE = "esri";
const RADAR_ATTRIBUTION = ' &middot; <a href="https://www.rainviewer.com/">RainViewer</a>';

/** A custom XYZ template is accepted only when it is https, carries the
 * {z}/{x}/{y} placeholders and has no characters that could break out of
 * the URL, the same guard GCI Scope applies to shared session links. */
export function customTileTemplate(url: string): string | null {
  const src = (url || "").trim();
  if (!src || src.length > 512 || !src.startsWith("https://")) return null;
  if (!src.includes("{z}") || !src.includes("{x}") || !src.includes("{y}")) return null;
  if (/[\s<>"'`]/.test(src)) return null;
  try {
    new URL(src.replace(/\{[sxyzr]\}/g, "0"));
  } catch {
    return null;
  }
  return src;
}

/** Interactive weather map for the Live screen: OpenStreetMap base tiles
 * (dark-filtered when the card theme is dark), RainViewer precipitation
 * radar with past + nowcast frames (free, no API key), and optional
 * OpenWeatherMap overlays (temperature / wind / clouds / pressure) that
 * unlock when the user configures an OWM API key in Settings.
 *
 * Everything here talks to the network at view time (OSM, RainViewer,
 * OWM); installations that must stay offline can hide the whole map via
 * Settings → Live screen. */
@customElement("chronos-weather-map")
export class ChronosWeatherMap extends LitElement {
  @property({ type: Number }) lat = 0;
  @property({ type: Number }) lon = 0;
  @property() owmKey = "";
  @property({ type: Boolean }) dark = false;
  @property() source = DEFAULT_SOURCE;
  @property() customUrl = "";

  @state() private _frames: RadarFrame[] = [];
  @state() private _frameIdx = 0;
  @state() private _playing = false;
  @state() private _radarOn = true;
  @state() private _owmLayer = "";
  @state() private _radarError = false;
  @state() private _owmError = false;
  /** Source the base layer fell back to after its own tiles failed. */
  @state() private _baseFallback = "";

  private _map?: L.Map;
  private _base?: L.TileLayer;
  private _owm?: L.TileLayer;
  private _ro?: ResizeObserver;
  private _timer?: number;
  private _refreshTimer?: number;
  /** Frames below this index are observed radar, from it onwards nowcast. */
  private _pastCount = 0;

  static styles = [
    unsafeCSS(LEAFLET_CSS),
    css`
      :host { display: block; }
      #map {
        height: 380px;
        border-radius: var(--r-md, 10px);
        border: 1px solid var(--border);
        overflow: hidden;
        background: var(--bg-sunken);
      }
      .toolbar { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
      .lchip {
        padding: 4px 11px; border-radius: 999px; font-size: 11.5px; cursor: pointer;
        background: var(--bg-sunken); border: 1px solid var(--border);
        color: var(--text-soft); font-family: inherit;
      }
      .lchip[data-on="1"] { background: var(--accent-soft); border-color: var(--accent); color: var(--text); }
      .lchip[disabled] { opacity: 0.45; cursor: not-allowed; }
      .timebox {
        margin-left: auto; display: flex; align-items: center; gap: 8px;
        font-size: 11.5px; color: var(--text-soft);
      }
      .nowcast {
        padding: 1px 7px; border-radius: 999px; font-size: 10px;
        background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent);
      }
      .play {
        width: 26px; height: 26px; border-radius: 50%; border: 1px solid var(--border);
        background: var(--bg-sunken); color: var(--text); cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
      }
      .play[disabled] { opacity: 0.45; cursor: not-allowed; }
      input[type="range"] { accent-color: var(--accent); width: 130px; }
      .radar-note { font-size: 11px; color: var(--text-muted); }
      .keynote {
        display: flex; align-items: center; gap: 6px;
        font-size: 11px; color: var(--text-soft);
        margin: -2px 0 8px;
      }
      .keynote svg { flex: 0 0 auto; opacity: 0.7; }
      .keynote--warn { color: var(--warn); }
      /* OWM overlays are translucent washes designed for light basemaps;
       * on the dark CARTO base they need a visibility boost. */
      .owm-boost { filter: saturate(1.5) brightness(1.35) contrast(1.08); }
      .home-dot {
        border-radius: 50%;
        background: var(--accent);
        border: 3px solid color-mix(in srgb, var(--accent) 35%, transparent);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent),
          0 0 14px color-mix(in srgb, var(--accent) 80%, transparent);
      }
      /* Leaflet chrome, restyled onto the card's design tokens */
      .leaflet-container { background: var(--bg-sunken); font: inherit; }
      .leaflet-bar a {
        background: var(--surface); color: var(--text);
        border-bottom: 1px solid var(--border);
      }
      .leaflet-bar a:hover { background: var(--bg-sunken); color: var(--text); }
      .leaflet-control-attribution {
        background: color-mix(in srgb, var(--surface) 85%, transparent);
        color: var(--text-muted); font-size: 9.5px;
      }
      .leaflet-control-attribution a { color: var(--text-soft); }
      /* Sources with no dark variant (OpenTopoMap, custom) in dark mode:
       * the same kind of filter stack GCI Scope applies to its chart. */
      .base-tiles--darkened { filter: invert(1) hue-rotate(180deg) brightness(0.82) contrast(0.92) saturate(0.7); }
    `,
  ];

  render() {
    const noKey = !this.owmKey;
    const frame = this._frames[this._frameIdx];
    return html`
      <div class="toolbar">
        <button class="lchip" data-on=${this._radarOn ? "1" : "0"} @click=${this._toggleRadar}>
          ${t("live.map.layer.radar")}
        </button>
        ${OWM_LAYERS.map((l) => html`
          <button class="lchip" data-on=${this._owmLayer === l.id ? "1" : "0"}
            ?disabled=${noKey}
            title=${noKey ? t("live.map.needs_key") : ""}
            @click=${() => this._setOwm(l.id)}>
            ${t("live.map.layer." + l.key)}
          </button>
        `)}
        <span class="timebox">
          ${this._radarError
            ? html`<span class="radar-note">${t("live.map.radar_error")}</span>`
            : frame
              ? html`
                  ${this._frameIdx >= this._pastCount
                    ? html`<span class="nowcast">${t("live.map.nowcast")}</span>`
                    : nothing}
                  <span>${new Date(frame.time * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                `
              : nothing}
          <button class="play" ?disabled=${!this._frames.length}
            title=${this._playing ? t("live.map.pause") : t("live.map.play")}
            @click=${this._togglePlay}>
            ${icon(this._playing ? "pause" : "play", 11)}
          </button>
          <input type="range" min="0" max=${Math.max(0, this._frames.length - 1)}
            .value=${String(this._frameIdx)} ?disabled=${!this._frames.length}
            @input=${this._onScrub} />
        </span>
      </div>
      ${noKey ? html`<div class="keynote">${icon("info", 12)} ${t("live.map.unlock_hint")}</div>` : nothing}
      ${this._owmError ? html`<div class="keynote keynote--warn">${icon("info", 12)} ${t("live.map.owm_error")}</div>` : nothing}
        ${this._baseFallback ? html`<div class="wm-note" data-role="base-fallback">${icon("info", 11)} ${t("live.map.base_fallback", { source: this._baseFallback })}</div>` : nothing}
      <div id="map"></div>
    `;
  }

  firstUpdated() {
    this._initMap();
  }

  connectedCallback() {
    super.connectedCallback();
    // Re-init after a detach/re-attach cycle (tab navigation can move the
    // element without destroying it; disconnectedCallback tore the map down).
    if (this.hasUpdated && !this._map) queueMicrotask(() => this._initMap());
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._pause();
    if (this._refreshTimer !== undefined) {
      clearInterval(this._refreshTimer);
      this._refreshTimer = undefined;
    }
    this._ro?.disconnect();
    this._ro = undefined;
    this._map?.remove();
    this._map = undefined;
    this._base = undefined;
    this._owm = undefined;
    this._frames = [];
    this._radarError = false;
  }

  updated(changed: Map<string, unknown>) {
    if ((changed.has("dark") || changed.has("source") || changed.has("customUrl")) && this._map) {
      this._baseFallback = "";
      this._buildBase();
    }
    if ((changed.has("owmKey") || changed.has("dark")) && this._owmLayer) {
      // Key added/removed or theme flipped while an overlay is selected:
      // rebuild it (opacity and the boost filter are theme-dependent).
      const cur = this._owmLayer;
      this._owmLayer = "";
      this._setOwm(cur);
    }
  }

  /** Resolve the configured source to a tile spec, in the right theme. */
  private _baseSpec(sourceId: string): { url: string; opts: L.TileLayerOptions; filtered: boolean } {
    if (sourceId === "custom") {
      const url = customTileTemplate(this.customUrl);
      if (url) {
        return {
          url,
          opts: { maxZoom: 18, attribution: "" },
          filtered: this.dark,
        };
      }
      sourceId = DEFAULT_SOURCE;
    }
    const src = BASE_SOURCES[sourceId] || BASE_SOURCES[DEFAULT_SOURCE];
    const url = this.dark && src.dark ? src.dark : src.light;
    return {
      url,
      opts: { maxZoom: src.maxZoom, subdomains: src.subdomains || "abc", attribution: src.attribution + RADAR_ATTRIBUTION },
      filtered: this.dark && !src.dark,
    };
  }

  /** (Re)create the base layer for the current source and theme. The first
   * tile error of a non-default source swaps in the default one, so a dead
   * custom server or a provider that changed its terms never leaves the
   * radar floating on a blank map. */
  private _buildBase(sourceId?: string) {
    if (!this._map) return;
    const id = sourceId || this.source || DEFAULT_SOURCE;
    if (this._base) {
      this._map.removeLayer(this._base);
      this._base = undefined;
    }
    const spec = this._baseSpec(id);
    const layer = L.tileLayer(spec.url, {
      ...spec.opts,
      className: spec.filtered ? "base-tiles base-tiles--darkened" : "base-tiles",
    });
    let failed = false;
    layer.on("tileerror", () => {
      if (failed || id === DEFAULT_SOURCE) return;
      failed = true;
      this._baseFallback = id;
      this._buildBase(DEFAULT_SOURCE);
    });
    layer.addTo(this._map);
    layer.bringToBack();
    this._base = layer;
  }

  private _initMap() {
    const el = this.renderRoot.querySelector("#map") as HTMLElement | null;
    if (!el || this._map || !isFinite(this.lat) || !isFinite(this.lon)) return;
    this._map = L.map(el, {
      center: [this.lat, this.lon],
      zoom: 9,
      zoomControl: true,
    });
    this._map.attributionControl.setPrefix(false);
    this._buildBase();
    L.marker([this.lat, this.lon], {
      icon: L.divIcon({ className: "home-dot", iconSize: [14, 14] }),
      interactive: false,
    }).addTo(this._map);
    // A view switch tears the map down but keeps the chosen overlay; put it
    // back (reset first, since _setOwm toggles off a layer already selected).
    if (this._owmLayer) {
      const cur = this._owmLayer;
      this._owmLayer = "";
      this._setOwm(cur);
    }
    // Leaflet measures its container once; the card lays out asynchronously
    // (tab switch, sidebar collapse), so keep the size in sync.
    this._ro = new ResizeObserver(() => this._map?.invalidateSize());
    this._ro.observe(el);
    this._loadRadar();
    // RainViewer frame hashes rotate every ~10 minutes and expired hashes
    // serve a light placeholder tile that wrecks the map. Keep the frame
    // list fresh so a wall-mounted dashboard never degrades.
    this._refreshTimer = window.setInterval(() => this._loadRadar(), 10 * 60 * 1000);
  }

  private async _loadRadar() {
    try {
      const res = await fetch("https://api.rainviewer.com/public/weather-maps.json");
      const data = await res.json();
      const past = (data?.radar?.past || []).slice(-7);
      const nowcast = data?.radar?.nowcast || [];
      const raw = [...past, ...nowcast];
      if (!raw.length || !this._map) {
        // Keep whatever we already show: an empty frame list from a hiccup
        // is worse than slightly old frames.
        this._radarError = !this._frames.length;
        return;
      }
      const wasPlaying = this._playing;
      this._pause();
      this._frames.forEach((f) => f.layer.remove());
      this._pastCount = past.length;
      this._frames = raw.map((f: any) => ({
        time: f.time,
        layer: L.tileLayer(`${data.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`, {
          opacity: 0,
          zIndex: 5,
          maxZoom: 18,
          // RainViewer's free tile API stops at zoom 7 and answers deeper
          // requests with a "Zoom Level Not Supported" placeholder image.
          // Cap the native zoom and let Leaflet upscale: radar data is
          // km-scale anyway, the upscale is how their own widget works.
          maxNativeZoom: 7,
        }).addTo(this._map!),
      }));
      this._radarError = false;
      // Land on the latest observed frame; the user presses play for the loop.
      this._showFrame(Math.max(0, this._pastCount - 1));
      if (wasPlaying) this._togglePlay();
    } catch {
      this._radarError = !this._frames.length;
    }
  }

  private _showFrame(i: number) {
    this._frameIdx = i;
    this._frames.forEach((f, j) => f.layer.setOpacity(this._radarOn && j === i ? 0.7 : 0));
  }

  private _toggleRadar = () => {
    this._radarOn = !this._radarOn;
    if (!this._radarOn) this._pause();
    this._showFrame(this._frameIdx);
  };

  private _togglePlay = () => {
    if (this._playing) {
      this._pause();
      return;
    }
    if (!this._frames.length) return;
    if (!this._radarOn) {
      this._radarOn = true;
      this._showFrame(this._frameIdx);
    }
    this._playing = true;
    this._timer = window.setInterval(() => {
      this._showFrame((this._frameIdx + 1) % this._frames.length);
    }, 700);
  };

  private _pause() {
    this._playing = false;
    if (this._timer !== undefined) {
      clearInterval(this._timer);
      this._timer = undefined;
    }
  }

  private _onScrub = (e: Event) => {
    this._pause();
    const v = parseInt((e.target as HTMLInputElement).value, 10);
    if (!isNaN(v)) this._showFrame(v);
  };

  private _setOwm(layerId: string) {
    if (this._owm) {
      this._owm.remove();
      this._owm = undefined;
    }
    this._owmError = false;
    if (this._owmLayer === layerId) {
      this._owmLayer = "";
      return;
    }
    this._owmLayer = layerId;
    if (!this.owmKey || !this._map) return;
    this._owm = L.tileLayer(
      `https://tile.openweathermap.org/map/${layerId}/{z}/{x}/{y}.png?appid=${encodeURIComponent(this.owmKey)}`,
      {
        opacity: this.dark ? 0.85 : 0.7,
        zIndex: 4,
        maxZoom: 18,
        className: this.dark ? "owm-boost" : "",
        attribution: '&copy; <a href="https://openweathermap.org/">OpenWeatherMap</a>',
      },
    ).addTo(this._map);
    // A key that is invalid (or created hours ago and not active yet) makes
    // OWM answer 401 on every tile: without feedback that looks identical
    // to "the layer shows nothing". Two failures = show the warning; any
    // successful tile clears it.
    let errors = 0;
    this._owm.on("tileerror", () => {
      errors++;
      if (errors >= 2) this._owmError = true;
    });
    this._owm.on("tileload", () => {
      errors = 0;
      this._owmError = false;
    });
  }
}
