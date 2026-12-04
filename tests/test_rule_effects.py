"""Rule effects on blocks: extend / shrink move only what they should."""
from __future__ import annotations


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
