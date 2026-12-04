"""Only admins may change Chronos' configuration over the WebSocket API.
A schedule of type "service" calls any HA service without a user attached,
so a non-admin able to save one could reach admin-only services."""
from __future__ import annotations

from custom_components.chronos import _register_websocket_commands
from custom_components.chronos.const import DOMAIN

from .conftest import make_device, make_schedule


async def test_non_admin_cannot_save_but_can_pause(
    hass, hass_ws_client, hass_read_only_access_token, store, scheduler
):
    hass.data[DOMAIN] = {"store": store, "scheduler": scheduler}
    _register_websocket_commands(hass)
    store.devices = [make_device("d1", "switch.plug", "switch")]
    store.schedules = [make_schedule("s1", ["d1"], [
        {"start": 8, "end": 9, "action": {"id": "on"}},
    ], dtype="switch")]

    user = await hass_ws_client(hass, hass_read_only_access_token)
    await user.send_json({"id": 1, "type": "chronos/schedules/save",
                          "schedule": {**store.schedules[0], "name": "hijacked"}})
    denied = await user.receive_json()
    assert not denied["success"]
    assert denied["error"]["code"] == "unauthorized"
    assert store.get_schedule("s1")["name"] != "hijacked"

    # Operating an existing schedule stays open to the household.
    await user.send_json({"id": 2, "type": "chronos/schedules/pause", "schedule_id": "s1",
                          "until": "2099-01-01T00:00:00"})
    assert (await user.receive_json())["success"]

    admin = await hass_ws_client(hass)
    await admin.send_json({"id": 1, "type": "chronos/schedules/save",
                           "schedule": {**store.schedules[0], "name": "renamed"}})
    assert (await admin.receive_json())["success"]


async def test_save_refuses_a_schedule_the_scheduler_cannot_read(hass, hass_ws_client, store, scheduler):
    hass.data[DOMAIN] = {"store": store, "scheduler": scheduler}
    _register_websocket_commands(hass)
    store.devices = [make_device("d1", "switch.plug", "switch")]
    good = make_schedule("s1", ["d1"], [{"start": 8, "end": 9, "action": {"id": "on"}}], dtype="switch")
    ws = await hass_ws_client(hass)
    await ws.send_json({"id": 1, "type": "chronos/schedules/save", "schedule": {**good, "days": None}})
    assert not (await ws.receive_json())["success"]
    await ws.send_json({"id": 2, "type": "chronos/schedules/save", "schedule": good})
    assert (await ws.receive_json())["success"]
