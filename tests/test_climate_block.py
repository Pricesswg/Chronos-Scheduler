"""A thermostat block sets an air conditioner in one go (issue #40): mode and
temperature, then fan and swing, in order, each call waiting for the last."""
from __future__ import annotations

from .conftest import make_device, make_schedule, tick_at


def _ac(store, hass, extras):
    seen: list = []

    async def handler(call):
        seen.append((call.service, dict(call.data)))

    for svc in ("set_temperature", "set_fan_mode", "set_swing_mode", "set_swing_horizontal_mode"):
        hass.services.async_register("climate", svc, handler)
    store.devices = [make_device("d1", "climate.baxi", "thermostat")]
    store.schedules = [make_schedule("s1", ["d1"], [
        {"start": 8.75, "end": 11, "action": {"id": "set_temperature", "value": 28, "extras": extras}},
    ], dtype="thermostat")]
    hass.states.async_set("climate.baxi", "off")
    return seen


async def test_one_block_sets_mode_temperature_fan_and_swing_in_order(hass, store, scheduler, clock):
    seen = _ac(store, hass, {
        "hvac_mode": "heat", "fan_mode": "auto", "swing_mode": "on", "swing_horizontal_mode": "on",
    })
    await tick_at(scheduler, hass, clock, 8, 45)
    assert seen == [
        ("set_temperature", {"entity_id": "climate.baxi", "temperature": 28.0, "hvac_mode": "heat"}),
        ("set_fan_mode", {"entity_id": "climate.baxi", "fan_mode": "auto"}),
        ("set_swing_mode", {"entity_id": "climate.baxi", "swing_mode": "on"}),
        ("set_swing_horizontal_mode", {"entity_id": "climate.baxi", "swing_horizontal_mode": "on"}),
    ]


async def test_without_fan_or_swing_the_call_is_unchanged(hass, store, scheduler, clock):
    seen = _ac(store, hass, {"hvac_mode": "heat"})
    await tick_at(scheduler, hass, clock, 8, 45)
    assert seen == [("set_temperature", {"entity_id": "climate.baxi", "temperature": 28.0, "hvac_mode": "heat"})]


async def test_a_rejected_setting_is_recorded_as_an_error(hass, store, scheduler, clock):
    seen = _ac(store, hass, {"fan_mode": "turbo"})

    async def refuse(call):
        raise ValueError("fan mode turbo not supported")

    hass.services.async_register("climate", "set_fan_mode", refuse)
    await tick_at(scheduler, hass, clock, 8, 45)
    assert seen[0][0] == "set_temperature"
    assert any(e.get("outcome") == "error" for e in store.history), "no longer lost silently"
