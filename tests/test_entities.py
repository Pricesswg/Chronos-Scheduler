"""Schedule entities follow the schedules: a deleted schedule leaves no
ghost entry in the entity registry."""
from __future__ import annotations

from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_send
from pytest_homeassistant_custom_component.common import MockConfigEntry, MockEntityPlatform

from custom_components.chronos.const import DOMAIN, SIGNAL_SCHEDULES_CHANGED
from custom_components.chronos.entity import async_setup_schedule_platform
from custom_components.chronos.switch import ChronosScheduleSwitch

from .conftest import make_device, make_schedule


async def test_deleting_a_schedule_removes_its_entity_from_the_registry(hass, store, scheduler):
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    hass.data[DOMAIN] = {"store": store, "scheduler": scheduler}
    store.devices = [make_device("d1", "switch.lamp")]
    store.schedules = [make_schedule("s1", ["d1"], [{"start": 8, "end": 9, "action": {"id": "turn_on"}}])]

    platform = MockEntityPlatform(hass, domain="switch", platform_name=DOMAIN)
    platform.config_entry = entry
    await async_setup_schedule_platform(hass, entry, platform._async_schedule_add_entities_for_entry, ChronosScheduleSwitch)
    await hass.async_block_till_done()
    registry = er.async_get(hass)
    entity_id = registry.async_get_entity_id("switch", DOMAIN, f"{DOMAIN}_s1_enabled")
    assert entity_id and hass.states.get(entity_id)

    store.schedules = []
    async_dispatcher_send(hass, SIGNAL_SCHEDULES_CHANGED)
    await hass.async_block_till_done()
    assert registry.async_get(entity_id) is None
    assert hass.states.get(entity_id) is None
