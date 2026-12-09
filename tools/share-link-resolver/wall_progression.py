"""Order wall upgrades using the layout's compartments or a seeded shuffle."""

from collections import Counter, defaultdict
from itertools import pairwise, product
from random import Random


CARDINAL = ((1, 0), (0, 1), (-1, 0), (0, -1))
DIAGONAL = ((1, 1), (-1, 1), (-1, -1), (1, -1))
AROUND = CARDINAL + DIAGONAL
CORE_ORDER = "center-out-compartments"
WALL_ORDERS = (CORE_ORDER, "junctions", "perimeter", "random")


def _neighbors(tile, offsets=CARDINAL):
    x, y = tile
    return ((x + dx, y + dy) for dx, dy in offsets)


def _axis(coordinates):
    walls = sorted(set(coordinates))
    # One free cell represents each open gap. Compression keeps imported
    # coordinates with large gaps from expanding the flood-fill grid.
    gaps = [(left + right) // 2 for left, right in pairwise(walls) if right - left > 1]
    return sorted([walls[0] - 1, walls[-1] + 1, *walls, *gaps])


def _compartments(walls, priority):
    xs = _axis(x for x, _ in walls)
    ys = _axis(y for _, y in walls)
    columns = {x: i for i, x in enumerate(xs)}
    rows = {y: i for i, y in enumerate(ys)}
    barriers = {(columns[x], rows[y]): (x, y) for x, y in walls}
    seen = set(barriers)
    rooms = []
    outside_boundary = set()
    for cell in product(range(len(xs)), range(len(ys))):
        if cell in seen:
            continue
        exterior = cell == (0, 0)
        seen.add(cell)
        pending = [cell]
        boundary = set()
        closest = float("inf")
        while pending:
            column, row = pending.pop()
            if not exterior:
                closest = min(closest, priority((xs[column], ys[row]))[0])
            # Include the diagonal tile that joins two sides at a corner.
            for dx, dy in DIAGONAL:
                corner = (column + dx, row + dy)
                if corner in barriers and (column + dx, row) in barriers and (column, row + dy) in barriers:
                    boundary.add(barriers[corner])
            for neighbor in _neighbors((column, row)):
                if neighbor in barriers:
                    boundary.add(barriers[neighbor])
                elif neighbor not in seen and 0 <= neighbor[0] < len(xs) and 0 <= neighbor[1] < len(ys):
                    seen.add(neighbor)
                    pending.append(neighbor)
        if exterior:
            outside_boundary = boundary
        else:
            rooms.append((closest, min(boundary), boundary))
    return [boundary for _, _, boundary in sorted(rooms, key=lambda room: room[:2])], outside_boundary


def wall_upgrade_order(walls, method=CORE_ORDER, seed=None):
    """Return placement indices in the order their wall tiles are upgraded."""
    if method not in WALL_ORDERS:
        raise ValueError(f"unsupported wall upgrade order {method!r}")
    if method == "random":
        if type(seed) is not int:
            raise ValueError("random wall upgrades require an integer seed")
        order = sorted(wall["record_index"] for wall in walls)
        Random(f"{seed}:walls").shuffle(order)
        return order
    by_tile = defaultdict(list)
    for wall in walls:
        by_tile[wall["x"], wall["y"]].append(wall["record_index"])
    if not by_tile:
        return []

    # Integer distances from the wall centroid avoid floating-point tie breaks.
    count = len(by_tile)
    center_x = sum(x for x, _ in by_tile)
    center_y = sum(y for _, y in by_tile)

    def priority(tile):
        x, y = tile
        return ((x * count - center_x) ** 2 + (y * count - center_y) ** 2, x, y)

    rooms, outside_boundary = _compartments(by_tile, priority)
    core_order = _core_order(by_tile, rooms, priority)
    if method == "junctions":
        adjacent_rooms = Counter(tile for boundary in rooms for tile in boundary)
        core_order.sort(key=lambda tile: -adjacent_rooms[tile] if adjacent_rooms[tile] > 1 else 0)
    elif method == "perimeter":
        # Fences outside closed rooms come after the village's actual envelope.
        perimeter = outside_boundary.intersection(set().union(*rooms)) or outside_boundary
        core_order = sorted(reversed(core_order), key=lambda tile: tile not in perimeter)
    return [index for tile in core_order for index in by_tile[tile]]


def _core_order(tiles, rooms, priority):
    room_by_wall = {}
    for boundary in rooms:
        for tile in boundary:
            room_by_wall.setdefault(tile, boundary)

    remaining = set(tiles)
    frontier = set()
    order = []
    while remaining:
        root = min(frontier or remaining, key=priority)
        perimeter = remaining & room_by_wall.get(root, {root})
        connected = {root}
        while perimeter:
            tile = min(connected or perimeter, key=priority)
            perimeter.remove(tile)
            remaining.remove(tile)
            connected.discard(tile)
            frontier.discard(tile)
            order.append(tile)
            connected.update(perimeter.intersection(_neighbors(tile, AROUND)))
            frontier.update(remaining.intersection(_neighbors(tile)))
    return order
