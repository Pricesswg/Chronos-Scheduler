"""A running block stays the same block while rules move its times or
rescale its irrigation run: its action is sent once, not on every change."""
from __future__ import annotations

from .conftest import make_device, make_schedule, names, tick_at


async def test_an_extend_rule_flipping_mid_block_does_not_resend_the_action(hass, store, scheduler, calls, clock):
    # Issue #42: lights on 06:00-23:00, extended by an hour while someone is
    # home. Each flip of the condition moved the block's end, which used to
    # count as a new block and turned the light back on.
    store.settings["weather_entity"] = "weather.casa"
    hass.states.async_set("weather.casa", "sunny", {"temperature": 10})
    store.devices.append(make_device("d1", "light.sala", "light"))
    hass.states.async_set("light.sala", "off")
    store.schedules.append(make_schedule("s1", ["d1"], [
        {"start": 0, "end": 6, "action": {"id": "turn_off"}},
        {"start": 6, "end": 23, "action": {"id": "turn_on"}},
        {"start": 23, "end": 24, "action": {"id": "turn_off"}},
    ], dtype="light"))
    store.rules.append({
        "id": "home", "if": "temperature > 20", "then": "Extend", "effect": "extend",
        "active": True, "delta_minutes": 60, "direction": "forward",
        "targets": [{"schedule_id": "s1", "block_index": 1}],
    })
    await tick_at(scheduler, hass, clock, 6, 0)
    assert names(calls) == ["light.turn_on"]
    for h, temp in ((12, 25), (13, 10), (14, 25)):
        hass.states.async_set("weather.casa", "sunny", {"temperature": temp})
        await tick_at(scheduler, hass, clock, h, 0)
    assert names(calls) == ["light.turn_on"], "the extension only moves the end"
    # Extended: still on at 23:30, off when the extension ends.
    await tick_at(scheduler, hass, clock, 23, 30)
    assert names(calls) == ["light.turn_on"]
    hass.states.async_set("weather.casa", "sunny", {"temperature": 10})
    await tick_at(scheduler, hass, clock, 23, 31)
    assert names(calls) == ["light.turn_on", "light.turn_off"]


async def test_a_rescaled_irrigation_program_does_not_water_twice(hass, store, scheduler, calls, clock, fast_sleep):
    # Review of the HACS submission: 30 minutes at 25 degrees in a 06:00-07:00
    # block. Once the run is over, a new temperature must not start another.
    store.settings["weather_entity"] = "weather.casa"
    hass.states.async_set("weather.casa", "sunny", {"temperature": 25})
    store.devices = [make_device("v1", "valve.a", "irrigation")]
    hass.states.async_set("valve.a", "closed")
    store.schedules = [make_schedule("s1", ["v1"], [
        {"start": 6, "end": 7, "action": {"id": "turn_on", "value": 15}},
    ], dtype="irrigation")]
    store.rules.append({
        "id": "heat", "then": "Scale value", "effect": "scale_value", "active": True,
        "scale_var": "temperature", "scale_var_min": 15, "scale_var_max": 35,
        "scale_out_min": 10, "scale_out_max": 50,
        "targets": [{"schedule_id": "s1", "block_index": 0}],
    })
    await tick_at(scheduler, hass, clock, 6, 0)
    assert names(calls) == ["valve.open_valve", "valve.close_valve"]
    assert fast_sleep() == [30 * 60]
    hass.states.async_set("weather.casa", "sunny", {"temperature": 27})
    await tick_at(scheduler, hass, clock, 6, 31)
    assert names(calls) == ["valve.open_valve", "valve.close_valve"], "one run per block"
