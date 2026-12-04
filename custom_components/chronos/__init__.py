from __future__ import annotations

import logging
import shutil
from datetime import datetime
from pathlib import Path

import voluptuous as vol
from homeassistant.components import panel_custom, websocket_api
from homeassistant.components.frontend import add_extra_js_url, async_remove_panel
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util
from homeassistant.helpers import (
    area_registry as ar,
    config_validation as cv,
    device_registry as dr,
    entity_registry as er,
)
from homeassistant.helpers.dispatcher import async_dispatcher_send

from .const import (
    ACTIONS_BY_TYPE,
    DOMAIN,
    DOMAIN_TO_TYPE,
    SIGNAL_SCHEDULES_CHANGED,
    SIGNAL_STATE,
    SUPPORTED_DOMAINS,
    VERSION,
    WEATHER_ATTRIBUTES,
)
from .gate import skip_today_deadline
from .modes import validate_modes
from .scheduler import ChronosScheduler
from .store import ChronosStore

_LOGGER = logging.getLogger(__name__)

CARD_URL = f"/{DOMAIN}_static/chronos-card.js"
_CARD_REGISTERED_FLAG = f"{DOMAIN}_card_registered"
# Sidebar entry: a custom panel at /chronos hosting the same bundle, so the
# card and the panel are one build. Additive: the dashboard cards stay.
PANEL_URL_PATH = "chronos"
_PANEL_REGISTERED_FLAG = f"{DOMAIN}_panel_registered"

# Entity platforms: each schedule is exposed as a switch (enable/disable),
# a binary_sensor (a block is running now) and a sensor (next change +
# status attributes). Additive: the card keeps using the WebSocket API.
PLATFORMS = [Platform.SWITCH, Platform.BINARY_SENSOR, Platform.SENSOR, Platform.BUTTON, Platform.SELECT]


def notify_entities(hass: HomeAssistant, *, structural: bool) -> None:
    """Refresh the entity platforms after a schedule mutation. `structural`
    means the set of schedules changed (create/save/remove) and the
    platforms must reconcile their entities; otherwise only existing
    entities re-read their state (e.g. a toggle)."""
    async_dispatcher_send(hass, SIGNAL_STATE)
    if structural:
        async_dispatcher_send(hass, SIGNAL_SCHEDULES_CHANGED)


# The shape the scheduler relies on. Extra keys pass through: the card adds
# fields release after release and the store keeps them as they come.
_NUMBER = vol.Any(int, float)
SCHEDULE_SAVE_SCHEMA = vol.Schema({
    vol.Optional("days"): vol.All(list, vol.Length(min=7, max=7)),
    vol.Optional("device_ids", default=list): [str],
    vol.Optional("blocks", default=list): [vol.Schema({
        vol.Required("start"): _NUMBER,
        vol.Required("end"): _NUMBER,
        vol.Optional("action"): dict,
    }, extra=vol.ALLOW_EXTRA)],
}, extra=vol.ALLOW_EXTRA)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    store = ChronosStore(hass)
    await store.async_load()

    if entry.data.get("weather_entity") and not store.settings.get("weather_entity"):
        store.settings["weather_entity"] = entry.data["weather_entity"]
        await store.async_update_settings(store.settings)

    scheduler = ChronosScheduler(hass, store)
    await scheduler.start()

    hass.data.setdefault(DOMAIN, {})
    hass.data[DOMAIN] = {"store": store, "scheduler": scheduler}

    _register_websocket_commands(hass)
    _register_services(hass)
    await _register_frontend_card(hass)
    await async_sync_sidebar_panel(hass)

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    entry.async_on_unload(scheduler.stop)

    return True


async def async_sync_sidebar_panel(hass: HomeAssistant) -> None:
    """Make the sidebar entry match the `sidebar_panel` setting.

    Idempotent, so it can run at setup and after every settings update:
    registers the panel when the setting is on and no entry exists, removes
    it when the setting is off. The panel is the plain bundle served for
    the card; <chronos-panel> inside it hosts the card full-bleed.
    """
    data = hass.data.get(DOMAIN) or {}
    store = data.get("store")
    wanted = bool(store is not None and store.settings.get("sidebar_panel", True))
    have = bool(hass.data.get(_PANEL_REGISTERED_FLAG))
    if wanted and not have:
        try:
            await panel_custom.async_register_panel(
                hass,
                frontend_url_path=PANEL_URL_PATH,
                webcomponent_name="chronos-panel",
                sidebar_title="Chronos",
                sidebar_icon="mdi:clock-time-eight-outline",
                module_url=f"{CARD_URL}?v={VERSION}",
                require_admin=False,
                config={"version": VERSION},
            )
        except ValueError:
            # Already there from an earlier load of this HA run: keep it.
            _LOGGER.debug("Chronos: sidebar panel already registered")
        hass.data[_PANEL_REGISTERED_FLAG] = True
        _LOGGER.info("Chronos: sidebar panel registered at /%s", PANEL_URL_PATH)
    elif have and not wanted:
        async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
        hass.data[_PANEL_REGISTERED_FLAG] = False
        _LOGGER.info("Chronos: sidebar panel removed")


async def _register_frontend_card(hass: HomeAssistant) -> None:
    """Sync the bundle to /config/www/ and register the custom card.

    Two reliability layers:
      1. Copy the bundle to /config/www/chronos-card.js (served by HA as
         /local/...). When HACS updates the bundle in custom_components/,
         it is realigned automatically at the next restart.
      2. add_extra_js_url + static path at /chronos_static/chronos-card.js.
         Loads the card at the frontend level, enough to register the
         <chronos-card> custom element and make it usable in storage or
         YAML dashboards.

    The Lovelace resource auto-registration (present until v1.10.3) was
    removed in v1.10.4: HACS already registers the resource for HACS
    installs, and Chronos's auto-register sometimes conflicted with it,
    leaving the lovelace_resources collection inconsistent after a reboot
    (issue #2). Manual installs still get the card via mechanism 2; anyone
    who also wants a visible Lovelace resource can add it by hand (see
    README).
    """
    src = Path(__file__).parent / "www" / "chronos-card.js"
    if not src.exists():
        _LOGGER.error(
            "Chronos card bundle NOT FOUND at %s. "
            "Likely an incomplete HACS sync. "
            "Download it manually: https://raw.githubusercontent.com/Pricesswg/Chronos-Scheduler/v%s/custom_components/chronos/www/chronos-card.js",
            src, VERSION,
        )
        return

    # --- 1. Copy to /config/www/ ---
    local_url = f"/local/chronos-card.js?v={VERSION}"
    dst_dir = Path(hass.config.path("www"))
    dst = dst_dir / "chronos-card.js"
    # Icon: copied to /config/www/ too, so the card can point at it
    icon_src = Path(__file__).parent / "brand" / "icon.png"
    icon_dst = dst_dir / "chronos-icon.png"

    def _sync_files() -> dict:
        dst_dir.mkdir(parents=True, exist_ok=True)
        out = {"bundle": False, "icon": False}
        # Bundle JS
        if not (dst.exists() and dst.stat().st_size == src.stat().st_size and dst.read_bytes() == src.read_bytes()):
            shutil.copy2(src, dst)
            out["bundle"] = True
        # Icon
        if icon_src.exists():
            if not (icon_dst.exists() and icon_dst.stat().st_size == icon_src.stat().st_size and icon_dst.read_bytes() == icon_src.read_bytes()):
                shutil.copy2(icon_src, icon_dst)
                out["icon"] = True
        return out

    try:
        result = await hass.async_add_executor_job(_sync_files)
        if result.get("bundle"):
            _LOGGER.info("Chronos: bundle synced to %s", dst)
        if result.get("icon"):
            _LOGGER.info("Chronos: icon synced to %s", icon_dst)
    except Exception:
        _LOGGER.exception("Chronos: failed to copy files to /config/www/")
        # Keep going anyway, the static-path fallback may still work

    # NOTE: the Lovelace resource auto-registration was removed in v1.10.4
    # to avoid conflicts with HACS (see docstring above and issue #2).
    # `local_url` is still computed because some logs and the README point
    # at it, but it is no longer written to the lovelace_resources
    # collection.
    _ = local_url  # noqa: F841

    # --- 2. Fallback: static path /chronos_static/ + add_extra_js_url ---
    if not hass.data.get(_CARD_REGISTERED_FLAG):
        try:
            await hass.http.async_register_static_paths([
                StaticPathConfig(CARD_URL, str(src), False)
            ])
            add_extra_js_url(hass, f"{CARD_URL}?v={VERSION}")
            _LOGGER.info("Chronos: fallback static path active at %s?v=%s", CARD_URL, VERSION)
        except Exception:
            _LOGGER.warning("Chronos: fallback static path not available", exc_info=True)
        hass.data[_CARD_REGISTERED_FLAG] = True


async def _upsert_lovelace_resource(hass: HomeAssistant, url: str) -> None:
    """DEPRECATED, no longer called by the setup as of v1.10.4.

    It conflicted with the registration performed by HACS when the bundle
    was installed via HACS: two back-to-back writes on the same
    `lovelace_resources` collection left HA's in-memory state inconsistent,
    with resources disappearing from the UI after a reboot while staying
    intact on disk (issue #2).

    Kept in the module as a reference and for potential manual use; the
    setup today relies only on (1) copying the bundle to /config/www and
    (2) add_extra_js_url on /chronos_static/, which are enough to load the
    card without touching lovelace_resources. For manual installs outside
    HACS, the procedure to add the resource by hand is described in the
    README."""
    lovelace = hass.data.get("lovelace")
    if lovelace is None:
        _LOGGER.debug("Chronos: lovelace data not available")
        return

    # Compatibility: recent HA versions expose hass.data["lovelace"] as an
    # object with a .resources attribute; older ones as a dict.
    resources = getattr(lovelace, "resources", None)
    if resources is None and isinstance(lovelace, dict):
        resources = lovelace.get("resources")

    if resources is None:
        _LOGGER.debug("Chronos: Lovelace resources collection not found")
        return

    # Load if not loaded yet
    loaded = getattr(resources, "loaded", None)
    if loaded is False:
        await resources.async_load()
        try:
            resources.loaded = True
        except Exception:
            pass

    items = list(resources.async_items())
    matching = [
        r for r in items
        if "chronos-card.js" in str(r.get("url") or "")
    ]

    if matching:
        first = matching[0]
        if str(first.get("url")) != url:
            await resources.async_update_item(
                first["id"], {"res_type": "module", "url": url}
            )
            _LOGGER.info("Chronos: updated Lovelace resource → %s", url)
        for dup in matching[1:]:
            await resources.async_delete_item(dup["id"])
            _LOGGER.info("Chronos: removed duplicate Lovelace resource id=%s", dup.get("id"))
    else:
        await resources.async_create_item({"res_type": "module", "url": url})
        _LOGGER.info("Chronos: created Lovelace resource → %s", url)


def _resolve_area_name(hass: HomeAssistant, entity_id: str) -> str:
    """Room name from the HA registries: the area assigned directly to
    the entity wins, otherwise it inherits the physical device's one.
    Empty string when the entity is not in the registries (e.g. template
    entities). Resolved on every read instead of stored: when the user
    moves the device to another room in HA, Chronos follows on its own."""
    entry = er.async_get(hass).async_get(entity_id)
    if entry is None:
        return ""
    area_id = entry.area_id
    if not area_id and entry.device_id:
        device = dr.async_get(hass).async_get(entry.device_id)
        area_id = device.area_id if device else None
    if not area_id:
        return ""
    area = ar.async_get(hass).async_get_area(area_id)
    return area.name if area else ""


def _parse_until(raw) -> datetime | None:
    """ISO text → aware local datetime; None for empty, unparsable or past
    values (a deadline already behind us is a resume)."""
    if not raw:
        return None
    until = dt_util.parse_datetime(str(raw))
    if until is None:
        return None
    if until.tzinfo is None:
        until = until.replace(tzinfo=dt_util.DEFAULT_TIME_ZONE)
    return until if until > dt_util.now() else None


def _schedule_from_call(store: ChronosStore, call, service: str) -> dict | None:
    """Resolve the schedule a service call targets, by id or by unique name.
    Logs and returns None instead of acting on the wrong schedule."""
    sched_id = str(call.data.get("schedule_id") or "").strip()
    name = str(call.data.get("name") or "").strip()
    if sched_id:
        sched = store.get_schedule(sched_id)
        if sched is None:
            _LOGGER.warning("Chronos %s: no schedule with id %r", service, sched_id)
        return sched
    matches = [
        s for s in store.schedules
        if s.get("name", "").strip().casefold() == name.casefold()
    ]
    if not matches:
        _LOGGER.warning("Chronos %s: no schedule named %r", service, name)
        return None
    if len(matches) > 1:
        _LOGGER.warning(
            "Chronos %s: name %r matches %d schedules, use schedule_id instead (%s)",
            service, name, len(matches), ", ".join(s["id"] for s in matches),
        )
        return None
    return matches[0]


def _register_services(hass: HomeAssistant) -> None:
    """Register the HA services exposed by the integration."""
    if hass.services.has_service(DOMAIN, "fire_block"):
        return  # already registered (config entry reload)

    async def _svc_fire_block(call) -> None:
        scheduler: ChronosScheduler = hass.data[DOMAIN]["scheduler"]
        result = await scheduler.fire_now(str(call.data["schedule_id"]))
        if not result.get("ok"):
            _LOGGER.warning("Chronos fire_block: %s", result.get("error"))

    hass.services.async_register(
        DOMAIN,
        "fire_block",
        _svc_fire_block,
        schema=vol.Schema({vol.Required("schedule_id"): str}),
    )

    async def _svc_schedule_toggle(call) -> None:
        # Enable/disable a schedule from HA automations without exposing
        # entities (deliberate choice: no switches, keep HA lean). Target
        # by id or by name; the name is friendlier in automations but must
        # be unique, on a tie the service refuses instead of toggling the
        # wrong schedule.
        store: ChronosStore = hass.data[DOMAIN]["store"]
        enabled = bool(call.data["enabled"])
        sched_id = str(call.data.get("schedule_id") or "").strip()
        name = str(call.data.get("name") or "").strip()
        if sched_id:
            sched = store.get_schedule(sched_id)
            if sched is None:
                _LOGGER.warning(
                    "Chronos schedule_toggle: no schedule with id %r", sched_id
                )
                return
        else:
            matches = [
                s for s in store.schedules
                if s.get("name", "").strip().casefold() == name.casefold()
            ]
            if not matches:
                _LOGGER.warning(
                    "Chronos schedule_toggle: no schedule named %r", name
                )
                return
            if len(matches) > 1:
                _LOGGER.warning(
                    "Chronos schedule_toggle: name %r matches %d schedules, "
                    "use schedule_id instead (%s)",
                    name, len(matches), ", ".join(s["id"] for s in matches),
                )
                return
            sched = matches[0]
        await hass.data[DOMAIN]["scheduler"].set_enabled(sched["id"], enabled)
        notify_entities(hass, structural=False)
        _LOGGER.info(
            "Chronos schedule_toggle: %s (%s) -> enabled=%s",
            sched.get("name"), sched["id"], enabled,
        )

    hass.services.async_register(
        DOMAIN,
        "schedule_toggle",
        _svc_schedule_toggle,
        schema=vol.All(
            vol.Schema({
                vol.Optional("schedule_id"): str,
                vol.Optional("name"): str,
                vol.Required("enabled"): bool,
            }),
            cv.has_at_least_one_key("schedule_id", "name"),
        ),
    )
    _target_schema = vol.Schema({
        vol.Optional("schedule_id"): str,
        vol.Optional("name"): str,
    }, extra=vol.ALLOW_EXTRA)

    async def _svc_pause(call) -> None:
        # No `until` = skip today (pause until midnight).
        store: ChronosStore = hass.data[DOMAIN]["store"]
        scheduler: ChronosScheduler = hass.data[DOMAIN]["scheduler"]
        sched = _schedule_from_call(store, call, "pause")
        if sched is None:
            return
        until = _parse_until(call.data.get("until")) or skip_today_deadline(dt_util.now())
        await scheduler.pause_schedule(sched["id"], until)
        notify_entities(hass, structural=False)

    async def _svc_resume(call) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        scheduler: ChronosScheduler = hass.data[DOMAIN]["scheduler"]
        sched = _schedule_from_call(store, call, "resume")
        if sched is None:
            return
        await scheduler.pause_schedule(sched["id"], None)
        notify_entities(hass, structural=False)

    hass.services.async_register(
        DOMAIN, "pause", _svc_pause,
        schema=vol.All(
            _target_schema.extend({vol.Optional("until"): str}),
            cv.has_at_least_one_key("schedule_id", "name"),
        ),
    )
    async def _svc_set_mode(call) -> None:
        scheduler: ChronosScheduler = hass.data[DOMAIN]["scheduler"]
        result = await scheduler.set_mode(str(call.data["mode"]))
        if not result.get("ok"):
            _LOGGER.warning("Chronos set_mode: %s", result.get("error"))
            return
        notify_entities(hass, structural=False)

    hass.services.async_register(
        DOMAIN, "set_mode", _svc_set_mode,
        # Id or name of a configured mode, validated by set_mode: the list is
        # user-defined, so it cannot be a static schema.
        schema=vol.Schema({vol.Required("mode"): cv.string}),
    )
    hass.services.async_register(
        DOMAIN, "resume", _svc_resume,
        schema=vol.All(_target_schema, cv.has_at_least_one_key("schedule_id", "name")),
    )
    _LOGGER.debug(
        "Chronos: services %s.fire_block, %s.schedule_toggle, %s.pause, %s.resume registered",
        DOMAIN, DOMAIN, DOMAIN, DOMAIN,
    )


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    # Drop the sidebar entry first, so a reload registers it again cleanly
    # instead of hitting "overwriting panel" in the frontend.
    if hass.data.get(_PANEL_REGISTERED_FLAG):
        async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
        hass.data[_PANEL_REGISTERED_FLAG] = False
    data = hass.data.pop(DOMAIN, {})
    scheduler = data.get("scheduler")
    if scheduler:
        await scheduler.stop()
    return unload_ok


def _register_websocket_commands(hass: HomeAssistant) -> None:

    # --- Devices ---

    @websocket_api.websocket_command({vol.Required("type"): "chronos/devices/list"})
    @websocket_api.async_response
    async def ws_devices_list(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        # Area resolved live from the registries when the device has no
        # stored one. Response-only, never persisted: an area set manually
        # by the user wins, and for the other devices a room change in HA
        # is reflected here without migrations.
        out = [
            d if d.get("area")
            else {**d, "area": _resolve_area_name(hass, d["entity_id"])}
            for d in store.devices
        ]
        connection.send_result(msg["id"], out)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/devices/add",
        vol.Required("entity_id"): str,
        vol.Optional("alias"): str,
        vol.Optional("area"): str,
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_devices_add(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        try:
            device = await store.async_add_device(
                msg["entity_id"],
                alias=msg.get("alias"),
                area=msg.get("area"),
            )
            connection.send_result(msg["id"], device)
        except ValueError as err:
            connection.send_error(msg["id"], "invalid_entity", str(err))

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/devices/update",
        vol.Required("device_id"): vol.Coerce(str),
        vol.Required("patch"): dict,
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_devices_update(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        try:
            device = await store.async_update_device(msg["device_id"], msg["patch"])
            connection.send_result(msg["id"], device)
        except ValueError as err:
            connection.send_error(msg["id"], "not_found", str(err))

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/devices/remove",
        vol.Required("device_id"): vol.Coerce(str),
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_devices_remove(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        _LOGGER.info("Chronos: removing device device_id=%r", msg.get("device_id"))
        await store.async_remove_device(msg["device_id"])
        connection.send_result(msg["id"], {"success": True})

    # --- Schedules ---

    @websocket_api.websocket_command({vol.Required("type"): "chronos/schedules/list"})
    @websocket_api.async_response
    async def ws_schedules_list(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        connection.send_result(msg["id"], store.schedules)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/schedules/save",
        vol.Required("schedule"): SCHEDULE_SAVE_SCHEMA,
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_schedules_save(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        sched = await store.async_save_schedule(msg["schedule"])
        notify_entities(hass, structural=True)
        connection.send_result(msg["id"], sched)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/schedules/remove",
        vol.Required("schedule_id"): vol.Coerce(str),
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_schedules_remove(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        await hass.data[DOMAIN]["scheduler"].remove_schedule(msg["schedule_id"])
        notify_entities(hass, structural=True)
        connection.send_result(msg["id"], {"success": True})

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/schedules/toggle",
        vol.Required("schedule_id"): vol.Coerce(str),
        vol.Required("enabled"): bool,
    })
    @websocket_api.async_response
    async def ws_schedules_toggle(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        try:
            await hass.data[DOMAIN]["scheduler"].set_enabled(msg["schedule_id"], msg["enabled"])
            notify_entities(hass, structural=False)
            connection.send_result(msg["id"], {"success": True})
        except ValueError as err:
            connection.send_error(msg["id"], "not_found", str(err))

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/schedules/pause",
        vol.Required("schedule_id"): vol.Coerce(str),
        # ISO date-time, or null to resume. A naive value is local time.
        vol.Required("until"): vol.Any(None, str),
    })
    @websocket_api.async_response
    async def ws_schedules_pause(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        scheduler: ChronosScheduler = hass.data[DOMAIN]["scheduler"]
        until = _parse_until(msg["until"])
        if msg["until"] and until is None:
            connection.send_error(msg["id"], "invalid_format", f"cannot parse until={msg['until']!r}")
            return
        result = await scheduler.pause_schedule(msg["schedule_id"], until)
        if not result.get("ok"):
            connection.send_error(msg["id"], "not_found", str(result.get("error")))
            return
        notify_entities(hass, structural=False)
        store: ChronosStore = hass.data[DOMAIN]["store"]
        connection.send_result(msg["id"], store.get_schedule(msg["schedule_id"]))

    # --- Weather rules (v2, global store) ---

    @websocket_api.websocket_command({vol.Required("type"): "chronos/rules/list"})
    @websocket_api.async_response
    async def ws_rules_list(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        connection.send_result(msg["id"], store.rules)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/rules/save",
        vol.Required("rule"): dict,
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_rules_save(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        rule = await store.async_save_rule(msg["rule"])
        connection.send_result(msg["id"], rule)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/rules/remove",
        vol.Required("rule_id"): vol.Coerce(str),
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_rules_remove(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        await store.async_remove_rule(msg["rule_id"])
        connection.send_result(msg["id"], {"success": True})

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/rules/reorder",
        vol.Required("order"): [vol.Coerce(str)],
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_rules_reorder(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        await store.async_reorder_rules(msg["order"])
        connection.send_result(msg["id"], store.rules)

    # --- Settings ---

    @websocket_api.websocket_command({vol.Required("type"): "chronos/settings/get"})
    @websocket_api.async_response
    async def ws_settings_get(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        connection.send_result(msg["id"], store.settings)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/settings/update",
        vol.Required("patch"): dict,
    })
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_settings_update(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        patch = dict(msg["patch"])
        # The mode is not a plain setting: switching it closes and applies
        # schedules, so it goes through the scheduler.
        mode = patch.pop("mode", None)
        if "modes" in patch:
            error = validate_modes(
                patch["modes"], store.schedules, str(store.settings.get("mode") or "home"),
            )
            if error:
                connection.send_error(msg["id"], "invalid_format", error)
                return
            patch["modes"] = [
                {"id": str(m["id"]), "name": str(m.get("name") or "").strip()}
                for m in patch["modes"]
            ]
        settings = await store.async_update_settings(patch)
        if "modes" in patch:
            # The select entity's options follow the list.
            notify_entities(hass, structural=False)
        if mode is not None:
            scheduler: ChronosScheduler = hass.data[DOMAIN]["scheduler"]
            await scheduler.set_mode(str(mode))
            notify_entities(hass, structural=False)
            settings = store.settings
        await async_sync_sidebar_panel(hass)
        connection.send_result(msg["id"], settings)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/mode/set",
        vol.Required("mode"): str,
    })
    @websocket_api.async_response
    async def ws_mode_set(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        scheduler: ChronosScheduler = hass.data[DOMAIN]["scheduler"]
        result = await scheduler.set_mode(msg["mode"])
        if not result.get("ok"):
            connection.send_error(msg["id"], "invalid_format", str(result.get("error")))
            return
        notify_entities(hass, structural=False)
        store: ChronosStore = hass.data[DOMAIN]["store"]
        connection.send_result(msg["id"], store.settings)

    # --- Preview / discovery ---

    @websocket_api.websocket_command({vol.Required("type"): "chronos/preview/forecast"})
    @websocket_api.async_response
    async def ws_preview_forecast(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        weather_entity = store.settings.get("weather_entity", "")
        if not weather_entity:
            connection.send_result(msg["id"], [])
            return

        try:
            result = await hass.services.async_call(
                "weather",
                "get_forecasts",
                {"entity_id": weather_entity, "type": "hourly"},
                blocking=True,
                return_response=True,
            )
            forecasts = []
            if isinstance(result, dict):
                for entity_data in result.values():
                    if isinstance(entity_data, dict):
                        forecasts = entity_data.get("forecast", [])
                        break
            connection.send_result(msg["id"], forecasts[:24])
        except Exception:
            connection.send_result(msg["id"], [])

    @websocket_api.websocket_command({vol.Required("type"): "chronos/entities/available"})
    @websocket_api.async_response
    async def ws_entities_available(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        imported_ids = {d["entity_id"] for d in store.devices}
        entities = []
        for state in hass.states.async_all():
            domain = state.domain
            if domain not in SUPPORTED_DOMAINS:
                continue
            if state.entity_id in imported_ids:
                continue
            entities.append({
                "entity_id": state.entity_id,
                "friendly_name": state.attributes.get("friendly_name", state.entity_id),
                "area": _resolve_area_name(hass, state.entity_id),
                "type": DOMAIN_TO_TYPE[domain],
            })
        connection.send_result(msg["id"], entities)

    @websocket_api.websocket_command({vol.Required("type"): "chronos/weather/entities"})
    @websocket_api.async_response
    async def ws_weather_entities(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        entities = []
        for state in hass.states.async_all("weather"):
            entities.append({
                "entity_id": state.entity_id,
                "friendly_name": state.attributes.get("friendly_name", state.entity_id),
            })
        connection.send_result(msg["id"], entities)

    @websocket_api.websocket_command({vol.Required("type"): "chronos/scene/entities"})
    @websocket_api.async_response
    async def ws_scene_entities(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        entities = []
        for state in hass.states.async_all("scene"):
            # A scene's `entity_id` attribute lists the entities it controls.
            # Surface their friendly names so the card can show which devices
            # each scene touches (users often can't tell scenes apart by name
            # alone). Capped at a handful for the UI; the count is exact.
            members_raw = state.attributes.get("entity_id") or []
            if isinstance(members_raw, str):
                members_raw = [members_raw]
            member_names = []
            for ent in members_raw:
                mstate = hass.states.get(ent)
                member_names.append(
                    mstate.attributes.get("friendly_name", ent) if mstate else ent
                )
            entities.append({
                "entity_id": state.entity_id,
                "friendly_name": state.attributes.get("friendly_name", state.entity_id),
                "members": member_names,
                "member_count": len(member_names),
            })
        connection.send_result(msg["id"], entities)

    @websocket_api.websocket_command({vol.Required("type"): "chronos/automation/entities"})
    @websocket_api.async_response
    async def ws_automation_entities(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        entities = []
        for state in hass.states.async_all("automation"):
            entities.append({
                "entity_id": state.entity_id,
                "friendly_name": state.attributes.get("friendly_name", state.entity_id),
                "state": state.state,
            })
        connection.send_result(msg["id"], entities)

    @websocket_api.websocket_command({vol.Required("type"): "chronos/sensor/entities"})
    @websocket_api.async_response
    async def ws_sensor_entities(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        entities = []
        # Same domains the rule engine reads directly (WeatherMixin._DIRECT_DOMAINS).
        for state in hass.states.async_all([
            "sensor", "binary_sensor", "number", "input_number",
            "calendar", "input_boolean", "schedule", "person", "device_tracker",
        ]):
            attrs = state.attributes
            entities.append({
                "entity_id": state.entity_id,
                "friendly_name": attrs.get("friendly_name", state.entity_id),
                "unit_of_measurement": attrs.get("unit_of_measurement", ""),
                "device_class": attrs.get("device_class", ""),
                "state": state.state,
            })
        connection.send_result(msg["id"], entities)

    @websocket_api.websocket_command({vol.Required("type"): "chronos/actions"})
    @websocket_api.async_response
    async def ws_actions(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        connection.send_result(msg["id"], ACTIONS_BY_TYPE)

    @websocket_api.websocket_command({vol.Required("type"): "chronos/weather/attributes"})
    @websocket_api.async_response
    async def ws_weather_attributes(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        connection.send_result(msg["id"], WEATHER_ATTRIBUTES)

    @websocket_api.websocket_command({
        vol.Required("type"): "chronos/history/list",
        vol.Optional("from_ts"): str,
        vol.Optional("to_ts"): str,
        vol.Optional("schedule_id"): str,
        vol.Optional("outcome"): vol.In(["ok", "error", "warning"]),
        vol.Optional("kind"): vol.In(["block", "rule"]),
        vol.Optional("limit"): vol.All(int, vol.Range(min=1, max=5000)),
    })
    @websocket_api.async_response
    async def ws_history_list(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        items = list(store.history)
        # Filter chain. Each filter is independent and skipped when its
        # parameter is absent in the message.
        from_ts = msg.get("from_ts")
        to_ts = msg.get("to_ts")
        schedule_id = msg.get("schedule_id")
        outcome = msg.get("outcome")
        kind = msg.get("kind")
        if from_ts:
            items = [it for it in items if it.get("ts", "") >= from_ts]
        if to_ts:
            items = [it for it in items if it.get("ts", "") <= to_ts]
        if schedule_id:
            items = [it for it in items if it.get("schedule_id") == schedule_id]
        if outcome:
            items = [it for it in items if it.get("outcome") == outcome]
        if kind:
            items = [it for it in items if it.get("kind") == kind]
        # Most recent first.
        items.sort(key=lambda x: x.get("ts", ""), reverse=True)
        limit = msg.get("limit") or 1000
        connection.send_result(msg["id"], items[:limit])

    @websocket_api.websocket_command({vol.Required("type"): "chronos/history/clear"})
    @websocket_api.require_admin
    @websocket_api.async_response
    async def ws_history_clear(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
    ) -> None:
        store: ChronosStore = hass.data[DOMAIN]["store"]
        await store.clear_history()
        connection.send_result(msg["id"], {"cleared": True})

    # Register all
    websocket_api.async_register_command(hass, ws_devices_list)
    websocket_api.async_register_command(hass, ws_devices_add)
    websocket_api.async_register_command(hass, ws_devices_update)
    websocket_api.async_register_command(hass, ws_devices_remove)
    websocket_api.async_register_command(hass, ws_schedules_list)
    websocket_api.async_register_command(hass, ws_schedules_save)
    websocket_api.async_register_command(hass, ws_schedules_remove)
    websocket_api.async_register_command(hass, ws_schedules_toggle)
    websocket_api.async_register_command(hass, ws_schedules_pause)
    websocket_api.async_register_command(hass, ws_rules_list)
    websocket_api.async_register_command(hass, ws_rules_save)
    websocket_api.async_register_command(hass, ws_rules_remove)
    websocket_api.async_register_command(hass, ws_rules_reorder)
    websocket_api.async_register_command(hass, ws_settings_get)
    websocket_api.async_register_command(hass, ws_settings_update)
    websocket_api.async_register_command(hass, ws_mode_set)
    websocket_api.async_register_command(hass, ws_preview_forecast)
    websocket_api.async_register_command(hass, ws_entities_available)
    websocket_api.async_register_command(hass, ws_weather_entities)
    websocket_api.async_register_command(hass, ws_scene_entities)
    websocket_api.async_register_command(hass, ws_automation_entities)
    websocket_api.async_register_command(hass, ws_sensor_entities)
    websocket_api.async_register_command(hass, ws_actions)
    websocket_api.async_register_command(hass, ws_weather_attributes)
    websocket_api.async_register_command(hass, ws_history_list)
    websocket_api.async_register_command(hass, ws_history_clear)
