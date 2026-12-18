"""A thermostat block sets an air conditioner in one go (issue #40): mode,
temperature, fan and swing, in order, each call waiting for the last."""
from __future__ import annotations

from .conftest import make_device, make_schedule, tick_at


def _ac(store, hass, extras):
    seen: list = []

    async def handler(call):
        seen.append((call.service, dict(call.data)))

    for svc in ("set_hvac_mode", "set_temperature", "set_fan_mode", "set_swing_mode", "set_swing_horizontal_mode"):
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
        ("set_hvac_mode", {"entity_id": "climate.baxi", "hvac_mode": "heat"}),
        ("set_temperature", {"entity_id": "climate.baxi", "temperature": 28.0, "hvac_mode": "heat"}),
        ("set_fan_mode", {"entity_id": "climate.baxi", "fan_mode": "auto"}),
        ("set_swing_mode", {"entity_id": "climate.baxi", "swing_mode": "on"}),
        ("set_swing_horizontal_mode", {"entity_id": "climate.baxi", "swing_horizontal_mode": "on"}),
    ]
    logged = {(e["action_id"], e["value"]) for e in store.history if e.get("outcome") == "ok"}
    assert logged == {
        ("set_hvac_mode", "heat"), ("set_temperature", 28), ("set_fan_mode", "auto"),
        ("set_swing_mode", "on"), ("set_swing_horizontal_mode", "on"),
    }, "History shows every setting the block sent"


async def test_the_mode_is_set_even_when_set_temperature_ignores_it(hass, store, scheduler, clock):
    # Tado's set_temperature drops hvac_mode and turns an air conditioner that
    # is off on in cool: the mode has to reach the device in its own call.
    seen = _ac(store, hass, {"hvac_mode": "heat"})
    await tick_at(scheduler, hass, clock, 8, 45)
    assert [c[0] for c in seen] == ["set_hvac_mode", "set_temperature"]
    assert seen[0][1] == {"entity_id": "climate.baxi", "hvac_mode": "heat"}


async def test_without_extras_the_call_is_unchanged(hass, store, scheduler, clock):
    seen = _ac(store, hass, {})
    await tick_at(scheduler, hass, clock, 8, 45)
    await hass.async_block_till_done()
    assert seen == [("set_temperature", {"entity_id": "climate.baxi", "temperature": 28.0})]


async def test_a_rejected_setting_is_recorded_as_an_error(hass, store, scheduler, clock):
    seen = _ac(store, hass, {"fan_mode": "turbo"})

    async def refuse(call):
        raise ValueError("fan mode turbo not supported")

    hass.services.async_register("climate", "set_fan_mode", refuse)
    await tick_at(scheduler, hass, clock, 8, 45)
    assert seen[0][0] == "set_temperature"
    errors = [e for e in store.history if e.get("outcome") == "error"]
    assert errors and "climate.set_fan_mode" in errors[0]["error"], "names the refused setting"
