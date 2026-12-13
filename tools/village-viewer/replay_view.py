"""Select and validate the observations requested by the workshop replay."""

from dataclasses import dataclass
from math import ceil

from attack_plan import TICK_MS
from local_replay import ReplayUnavailable, checked_score, full_snapshots
from localization import MessageError


LAYERS = frozenset({"health", "destruction", "deployments", "actors", "actor-health", "projectiles", "spells", "defenses"})
ACTOR_INTERVAL_TICKS = 25  # 2.5 Hz at 16 ms per simulation tick.
PROJECTILE_INTERVAL_TICKS = 2
VISUAL_INTERVAL_TICKS = 15
LEGACY_SAMPLES = 512
VISUAL_SAMPLES = 1536


@dataclass(frozen=True)
class ReplayView:
    layers: frozenset
    capture: str
    synchronized: bool = False
    effects: bool = False

    @classmethod
    def parse(cls, document):
        if (not isinstance(document, dict) or not {"layers", "capture"} <= document.keys()
                or document.keys() - {"layers", "capture", "synchronized", "effects"}
                or any(type(document.get(k, False)) is not bool for k in ("synchronized", "effects"))):
            raise MessageError("invalid_replay_visualization")
        names, capture = document["layers"], document["capture"]
        if (capture not in ("timeline", "final") or not isinstance(names, list) or len(names) > len(LAYERS)
                or any(not isinstance(layer, str) or layer not in LAYERS for layer in names)
                or len(set(names)) != len(names)):
            raise MessageError("invalid_replay_visualization")
        return cls(frozenset(names), capture, document.get("synchronized", False), document.get("effects", False))

    @property
    def actor_health(self):
        return "actor-health" in self.layers or (self.capture == "timeline" and self.effects and "actors" in self.layers)

    @property
    def fields(self):
        return (1 if "health" in self.layers else 0) | (2 if "destruction" in self.layers else 0)

    def ticks(self, timeline, end_tick, capacity=LEGACY_SAMPLES):
        if not self.fields:
            return []
        if self.capture == "final":
            return [end_tick]
        return self.visual_ticks(end_tick, capacity) if self.synchronized else timeline

    def visual_ticks(self, end_tick, capacity=LEGACY_SAMPLES):
        # Always include tick zero and the exact end, even on a legacy worker.
        if capacity >= VISUAL_SAMPLES:
            interval = 8
        else:
            limit = LEGACY_SAMPLES - 1
            interval = max(VISUAL_INTERVAL_TICKS, (end_tick + limit - 1) // limit)
        return [*range(0, end_tick, interval), end_tick]

    def actor_ticks(self, end_tick, capacity=LEGACY_SAMPLES):
        if self.layers.isdisjoint({"actors", "actor-health"}):
            return []
        if self.capture == "final":
            return [end_tick]
        if self.synchronized:
            return self.visual_ticks(end_tick, capacity)
        return [*range(0, end_tick, ACTOR_INTERVAL_TICKS), end_tick]

    @property
    def projectiles(self):
        return self.capture == "timeline" and "projectiles" in self.layers

    @property
    def spells(self):
        return self.capture == "timeline" and "spells" in self.layers

    @property
    def defenses(self):
        return self.capture == "timeline" and "defenses" in self.layers

    def result(self, native, orders, ticks, placed, end_tick, actor_ticks=()):
        score = checked_score(native, len(orders), end_tick)
        if "samples" in native:
            frames = list(compact_samples(native, ticks, placed, self.fields))
        elif ticks:
            frames = list(snapshot_changes(native, ticks, placed, self.fields))
        else:
            if native.get("frames"):
                raise ReplayUnavailable("result_frames_missing")
            frames = []
        markers = []
        if self.capture == "timeline" and "deployments" in self.layers:
            markers = [{**order, "ordinal": index} for index, order in enumerate(orders, 1)]
        response = {"result": score, "tickMs": TICK_MS, "orderCount": len(orders), "frames": frames,
                    "deployments": markers,
                    "visualization": {"layers": sorted(self.layers), "capture": self.capture, "sampleCount": len(ticks)}}
        if self.capture == "timeline" and self.fields:
            response["scoreFrames"] = score_frames(placed, frames)
        if actor_ticks:
            response["actorFrames"] = checked_actors(native.get("actorFrames"), actor_ticks, self.actor_health)
            if "actorVisualFrames" in native:
                response["actorVisualFrames"] = checked_actor_visuals(native["actorVisualFrames"], response["actorFrames"])
                if "actorExits" in native:
                    response["actorExits"] = checked_exits(native["actorExits"], end_tick)
            response["visualization"]["actorSampleCount"] = len(actor_ticks)
        if self.projectiles:
            ticks = range(0, end_tick + 1, PROJECTILE_INTERVAL_TICKS)
            frames = checked_actors(native.get("projectileFrames"), list(ticks), False)
            response["projectileFrames"] = frames
            if "beamFrames" in native:
                response["beamFrames"] = checked_beams(native["beamFrames"], ticks)
            response["visualization"]["projectilesOmitted"] = native["projectilesOmitted"]
        if self.spells:
            response["spellFrames"] = checked_spell_frames(native.get("spellFrames"), end_tick)
        if self.defenses:
            response["defenseFrames"] = checked_defense_frames(native.get("defenseFrames"), end_tick)
        return response


def checked_exits(rows, end_tick):
    if not isinstance(rows, list) or len(rows) > 4096:
        raise ReplayUnavailable("result_actors_invalid")
    for row in rows:
        if (not isinstance(row, list) or len(row) != 3 or not all(type(v) is int for v in row)
                or not 0 <= row[0] <= end_tick or row[1] < 0 or row[2] not in (1, 2)):
            raise ReplayUnavailable("result_actors_invalid")
    return rows


def checked_actors(frames, ticks, with_health):
    if frames is None or [tick for tick, _ in frames] != ticks:
        raise ReplayUnavailable("result_frames_missing")
    width = 6 if with_health else 4
    for _, rows in frames:
        seen = set()
        for row in rows:
            if len(row) != width or any(type(value) is not int for value in row):
                raise ReplayUnavailable("result_actors_invalid")
            identity, data_id = row[:2]
            if identity <= 0 or data_id <= 0 or identity in seen:
                raise ReplayUnavailable("result_actors_invalid")
            seen.add(identity)
    return frames


def checked_actor_visuals(frames, actors):
    """Reject observations that cannot be joined to the current native frame."""
    if not isinstance(frames, list) or len(frames) != len(actors):
        raise ReplayUnavailable("result_frames_missing")
    for frame, (tick, actor_rows) in zip(frames, actors):
        if (not isinstance(frame, list) or len(frame) != 2 or frame[0] != tick
                or not isinstance(frame[1], list) or len(frame[1]) != len(actor_rows)):
            raise ReplayUnavailable("result_frames_missing")
        for row, actor in zip(frame[1], actor_rows):
            if (not isinstance(row, list) or len(row) != 7 or any(type(v) is not int for v in row)
                    or row[0] != actor[0] or row[1] not in (-1, 0, 1)
                    or row[2] == 0 or row[2] < -1 or not -1 <= row[4] < 360):
                raise ReplayUnavailable("result_actors_invalid")
    return frames


def checked_beams(frames, ticks):
    previous = -1
    for tick, rows in frames:
        if type(tick) is not int or tick <= previous or tick not in ticks:
            raise ReplayUnavailable("result_frames_missing")
        previous = tick
        for row in rows:
            if len(row) != 7 or any(type(value) is not int for value in row) or min(row[:2]) <= 0:
                raise ReplayUnavailable("result_actors_invalid")
    return frames


def checked_spell_frames(frames, end_tick):
    if frames is None:
        raise ReplayUnavailable("result_frames_missing")
    previous = -1
    for tick, rows in frames:
        if type(tick) is not int or not previous < tick <= end_tick:
            raise ReplayUnavailable("result_frames_missing")
        previous = tick
        for row in rows:
            if (len(row) != 6 or any(type(value) is not int for value in row) or row[0] <= 0
                    or not 26_000_000 <= row[1] < 27_000_000 or row[4] <= 0 or row[5] not in (0, 1)):
                raise ReplayUnavailable("result_spell_frames_invalid")
    return frames


def checked_defense_frames(frames, end_tick):
    if frames is None:
        raise ReplayUnavailable("result_frames_missing")
    previous = -1
    for tick, rows in frames:
        if type(tick) is not int or not previous < tick <= end_tick:
            raise ReplayUnavailable("result_frames_missing")
        previous = tick
        for row in rows:
            if (len(row) != 5 or any(type(value) is not int for value in row) or row[0] <= 0
                    or row[1] not in (0, 1) or row[2] not in (0, 1) or not -1 <= row[3] < 360 or not 0 <= row[4] <= 4):
                raise ReplayUnavailable("result_defense_frames_invalid")
    return frames

def score_frames(placed, frames):
    """Build intermediate Home scores from the sampled building changes.

    The worker supplies the authoritative final score. Placements already
    exclude traps, flags and retired altars. Walls do not count for damage.
    """
    buildings = {index: data for index, data, _ in placed.values() if data != 1_000_010}
    if not buildings:
        return []
    halls = {index for index, data in buildings.items() if data == 1_000_001}
    down = set()
    timeline = [[0, 0, 0]]
    for frame in frames:
        changes = {i: hp == 0 and maximum > 0 for i, hp, maximum in frame.get("health", ()) if hp is not None}
        changes.update(frame.get("destroyed", ()))
        for i, destroyed in changes.items():
            if i in buildings:
                (down.add if destroyed else down.discard)(i)
        # 19.32.4 rounds positive fractions up. Only a full clear earns 100%.
        percent = 100 if len(down) == len(buildings) else min(99, ceil(100 * len(down) / len(buildings)))
        stars = int(bool(halls & down)) + int(percent >= 50) + int(percent == 100)
        if timeline[-1][1:] != [percent, stars]:
            timeline.append([frame["tick"], percent, stars])
    return timeline


def compact_samples(native, ticks, placed, fields):
    catalog = native["placements"]
    samples = native["samples"]
    if [frame["tick"] for frame in samples] != ticks:
        raise ReplayUnavailable("result_frames_missing")
    if len(catalog) != len(placed) or {identity for identity, *_ in catalog} != placed.keys():
        raise ReplayUnavailable("result_buildings_mismatch")
    indices = []
    for identity, data_id, level in catalog:
        placement, expected_data, expected_level = placed[identity]
        if (data_id, level) != (expected_data, expected_level):
            raise ReplayUnavailable("result_levels_mismatch")
        indices.append(placement)
    requested = [name for flag, name in ((1, "health"), (2, "destroyed")) if fields & flag]
    for sample in samples:
        changes = {"tick": sample["tick"]}
        for field in requested:
            if field not in sample:
                raise ReplayUnavailable("result_frames_missing")
            if not sample[field]:
                continue
            if any(type(index) is not int or not 0 <= index < len(indices) for index, *_ in sample[field]):
                raise ReplayUnavailable("result_buildings_mismatch")
            changes[field] = [[indices[index], *values] for index, *values in sample[field]]
        if len(changes) > 1:
            yield changes


def snapshot_changes(native, ticks, placed, fields):
    """Use the same visual format with an older native worker or adapter."""
    previous_health = {}
    previous_destroyed = set()
    for tick, health in full_snapshots(native, ticks, placed):
        frame = {"tick": tick}
        if fields & 1:
            current_health = {identity: (hp, maximum) for identity, hp, maximum in health}
            changes = [[identity, hp, maximum] for identity, (hp, maximum) in current_health.items()
                       if previous_health.get(identity) != (hp, maximum)]
            changes.extend([identity, None, None] for identity in previous_health.keys() - current_health.keys())
            previous_health = current_health
            if changes:
                frame["health"] = changes
        if fields & 2:
            current_destroyed = {identity for identity, hp, maximum in health if hp == 0 and maximum > 0}
            changed = previous_destroyed ^ current_destroyed
            if changed:
                frame["destroyed"] = [[identity, identity in current_destroyed] for identity in sorted(changed)]
            previous_destroyed = current_destroyed
        if len(frame) > 1:
            yield frame
