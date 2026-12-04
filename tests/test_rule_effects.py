"""Rule effects on blocks: extend / shrink move only what they should."""
from __future__ import annotations

from .conftest import make_device, make_schedule, names, tick_at


def _blocks(*pairs):
    return [{"start": a, "end": b, "action": {"id": "turn_on"}} for a, b in pairs]


def test_shrink_across_a_gap_leaves_the_next_block_alone(scheduler):
    blocks = _blocks((8, 10), (18, 20))
    scheduler._apply_duration_change(blocks, 0, -0.5, "forward")
    assert [(b["start"], b["end"]) for b in blocks] == [(8, 9.5), (18, 20)]


def test_shrink_backward_across_a_gap_leaves_the_previous_block_alone(scheduler):
    blocks = _blocks((8, 10), (18, 20))
    scheduler._apply_duration_change(blocks, 1, -0.5, "backward")
    assert [(b["start"], b["end"]) for b in blocks] == [(8, 10), (18.5, 20)]


def test_touching_blocks_stay_touching(scheduler):
    blocks = _blocks((8, 10), (10, 12))
    scheduler._apply_duration_change(blocks, 0, 0.5, "forward")
    assert [(b["start"], b["end"]) for b in blocks] == [(8, 10.5), (10.5, 12)]
    scheduler._apply_duration_change(blocks, 1, 0.25, "backward")
    assert [(b["start"], b["end"]) for b in blocks] == [(8, 10.25), (10.25, 12)]


def test_extending_into_a_far_block_pushes_it_back(scheduler):
    blocks = _blocks((8, 10), (11, 13))
    scheduler._apply_duration_change(blocks, 0, 1.5, "forward")
    assert [(b["start"], b["end"]) for b in blocks] == [(8, 11.5), (11.5, 13)]


async def test_a_force_rule_on_one_block_fires_again_the_next_day(hass, store, scheduler, calls, clock):
    store.settings["weather_entity"] = "weather.casa"
    hass.states.async_set("weather.casa", "sunny", {"temperature": 31})
    store.devices.append(make_device("d1", "switch.fan"))
    store.schedules.append(make_schedule("s1", ["d1"], [{"start": 14, "end": 18, "action": {"id": "turn_off"}}]))
    store.rules.append({
        "id": "hot", "if": "temperature > 30", "then": "Force action", "effect": "force_action",
        "active": True, "fire_mode": "every", "action_id": "turn_on", "action_value": None,
        "targets": [{"schedule_id": "s1", "block_index": 0}],
    })
    hass.states.async_set("switch.fan", "off")
    await tick_at(scheduler, hass, clock, 14, 0)
    await tick_at(scheduler, hass, clock, 19, 0)
    await tick_at(scheduler, hass, clock, 14, 0, day="2026-09-08")
    assert names(calls).count("switch.turn_on") == 2, names(calls)
