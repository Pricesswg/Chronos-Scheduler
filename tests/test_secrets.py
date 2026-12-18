"""Alarm PINs, service data and the OpenWeatherMap key stay out of the log
and out of what a non-admin user can read."""
from __future__ import annotations

import logging

from custom_components.chronos import _register_websocket_commands
from custom_components.chronos.const import DOMAIN

from .conftest import make_device, make_schedule, tick_at

PIN = "4321"
TOKEN = "s3cret-token"


def _setup(hass, store, scheduler):
    hass.data[DOMAIN] = {"store": store, "scheduler": scheduler}
    store.settings["owm_api_key"] = "owm-key"
    store.devices = [make_device("a1", "alarm_control_panel.casa", "alarm")]
    hass.states.async_set("alarm_control_panel.casa", "disarmed")
    store.schedules = [
        make_schedule("s1", ["a1"], [{"start": 8, "end": 9, "action": {
            "id": "arm_away", "extras": {"code": PIN},
            "end_action": {"id": "disarm", "extras": {"code": PIN}},
        }}], dtype="alarm"),
        make_schedule("s2", [], [{"start": 8, "end": 9, "action": {
            "id": "call_service", "value": "notify.notify", "extras": {"service_data": f'{{"token": "{TOKEN}"}}'},
        }}], dtype="service"),
    ]


async def test_a_non_admin_reads_schedules_and_settings_without_secrets(
    hass, hass_ws_client, hass_read_only_access_token, store, scheduler
):
    _setup(hass, store, scheduler)
    _register_websocket_commands(hass)
    user = await hass_ws_client(hass, hass_read_only_access_token)
    admin = await hass_ws_client(hass)

    async def ask(ws, n, payload):
        await ws.send_json({"id": n, **payload})
        reply = await ws.receive_json()
        assert reply["success"], reply
        return reply["result"]

    seen = str(await ask(user, 1, {"type": "chronos/schedules/list"}))
    assert PIN not in seen and TOKEN not in seen and "arm_away" in seen
    paused = str(await ask(user, 2, {"type": "chronos/schedules/pause", "schedule_id": "s1",
                                     "until": "2099-01-01T00:00:00"}))
    assert PIN not in paused
    assert "owm_api_key" not in await ask(user, 3, {"type": "chronos/settings/get"})

    # Admins edit the schedules, so they get them whole.
    full = str(await ask(admin, 1, {"type": "chronos/schedules/list"}))
    assert PIN in full and TOKEN in full
    assert (await ask(admin, 2, {"type": "chronos/settings/get"}))["owm_api_key"] == "owm-key"
    assert store.get_schedule("s1")["blocks"][0]["action"]["extras"]["code"] == PIN, "the stored copy is untouched"


async def test_the_log_never_carries_the_pin_or_the_service_data(hass, store, scheduler, calls, clock, caplog):
    _setup(hass, store, scheduler)
    async def record(call):
        calls.append(call)

    hass.services.async_register("notify", "notify", record)
    for svc in ("alarm_arm_away", "alarm_disarm"):
        hass.services.async_register("alarm_control_panel", svc, record)
    caplog.set_level(logging.DEBUG, logger="custom_components.chronos")
    await tick_at(scheduler, hass, clock, 8, 0)
    await scheduler.fire_now("s1")
    await tick_at(scheduler, hass, clock, 9, 0)
    assert any(c.data.get("code") == PIN for c in calls), "the PIN still reaches the alarm"
    assert "arm_away" in caplog.text and "notify.notify" in caplog.text
    assert PIN not in caplog.text
    assert TOKEN not in caplog.text
