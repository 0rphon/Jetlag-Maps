'use strict';

// ── Play area geometry helpers (pure) ─────────────────────────────────────────
// buildZoneIndex() answers "is this point inside the play area?" fast enough
// to be asked for every vertex of every transit line (a city boundary has
// thousands of corners, a network hundreds of thousands of vertices).
// splitPathByZone() cuts a line where it crosses the border; splitLineByStops()
// cuts a transit line at its last stop before the border, so that what runs
// on out of the area can be drawn grey.

// One ring ([[lng, lat], …]) → point test. The ring's edges are sorted into
// horizontal bands; a test only looks at the edges of the point's band.
function zoneRingIndex(ring) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    }

    const n = ring.length;
    const bands = Math.min(512, Math.max(1, Math.ceil(n / 6)));
    const height = (maxY - minY) / bands || 1;
    const bandOf = (y) => Math.max(0, Math.min(bands - 1, Math.floor((y - minY) / height)));
    const buckets = Array.from({ length: bands }, () => []);
    for (let i = 0; i < n; i++) {
        const [x1, y1] = ring[i];
        const [x2, y2] = ring[(i + 1) % n];
        if (y1 === y2) continue; // never crossed by a horizontal ray
        const from = bandOf(Math.min(y1, y2));
        const to = bandOf(Math.max(y1, y2));
        for (let b = from; b <= to; b++) buckets[b].push(x1, y1, x2, y2);
    }

    return (x, y) => {
        if (x < minX || x > maxX || y < minY || y > maxY) return false;
        const edges = buckets[bandOf(y)];
        let inside = false;
        for (let i = 0; i < edges.length; i += 4) {
            const y1 = edges[i + 1];
            const y2 = edges[i + 3];
            if (y1 > y !== y2 > y) {
                const crossX = edges[i] + ((y - y1) / (y2 - y1)) * (edges[i + 2] - edges[i]);
                if (x < crossX) inside = !inside;
            }
        }
        return inside;
    };
}

// features: GeoJSON Polygon / MultiPolygon features (or bare geometries).
// A point is inside when any polygon's outer ring contains it – holes are
// ignored, so an enclave inside an allowed area stays allowed (the dimming
// mask in gamezone.js treats them the same way).
function buildZoneIndex(features) {
    const rings = [];
    for (const feature of features) {
        const geom = feature?.geometry ?? feature;
        const polygons =
            geom?.type === 'Polygon'
                ? [geom.coordinates]
                : geom?.type === 'MultiPolygon'
                  ? geom.coordinates
                  : [];
        for (const polygon of polygons) {
            if (polygon[0]?.length >= 3) rings.push(zoneRingIndex(polygon[0]));
        }
    }
    return {
        empty: rings.length === 0,
        contains: (lat, lng) => rings.some((ringContains) => ringContains(lng, lat)),
    };
}

// ── How big an area is ────────────────────────────────────────────────────────
// contains(lat, lng) → boolean; bounds: [south, west, north, east]
// Counted out on a grid of steps × steps cells – right to well within a
// percent for any shape, areas that overlap and all. Enough to tell a town
// from a region.
function zoneAreaKm2(contains, [south, west, north, east], steps = 256) {
    const dLat = (north - south) / steps;
    const dLng = (east - west) / steps;
    if (!(dLat > 0) || !(dLng > 0)) return 0;
    const kmPerDeg = 111.195;
    let area = 0;
    for (let i = 0; i < steps; i++) {
        const lat = south + (i + 0.5) * dLat;
        let cells = 0;
        for (let j = 0; j < steps; j++) {
            if (contains(lat, west + (j + 0.5) * dLng)) cells++;
        }
        area += cells * Math.cos(lat * (Math.PI / 180));
    }
    return area * dLat * dLng * kmPerDeg * kmPerDeg;
}

// The point where the segment a→b crosses the border (a and b lie on
// different sides), found by halving the segment 18 times: far below a metre.
function zoneCrossing(a, b, aInside, contains) {
    let lo = a;
    let hi = b;
    for (let i = 0; i < 18; i++) {
        const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
        if (contains(mid[0], mid[1]) === aInside) lo = mid;
        else hi = mid;
    }
    return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
}

// A long segment can cross the area – or a corner of it – between two points
// that lie on the same side: a border drawn as one straight line through a
// city, say. So a segment is looked at every ZONE_STEP_M along its way, in at
// most ZONE_MAX_STEPS steps.
const ZONE_STEP_M = 250;
const ZONE_MAX_STEPS = 64;

function zoneSegmentSteps(a, b) {
    const mPerDeg = 111195;
    const dLat = (b[0] - a[0]) * mPerDeg;
    const dLng = (b[1] - a[1]) * mPerDeg * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
    const steps = Math.ceil(Math.hypot(dLat, dLng) / ZONE_STEP_M);
    return Math.max(1, Math.min(ZONE_MAX_STEPS, steps));
}

// The pieces of a path on either side of the border, in the order they come:
// [{ points, inside }]. Neighbouring pieces share the crossing point (the very
// same array), so the line stays connected.
function zonePieces(path, contains) {
    const pieces = [];
    if (!path.length) return pieces;

    let current = [path[0]];
    let currentInside = contains(path[0][0], path[0][1]);
    const close = () => {
        if (current.length > 1) pieces.push({ points: current, inside: currentInside });
    };

    for (let i = 1; i < path.length; i++) {
        const from = path[i - 1];
        const point = path[i];
        const steps = zoneSegmentSteps(from, point);
        let before = from;
        for (let k = 1; k <= steps; k++) {
            const share = k / steps;
            const next =
                k === steps
                    ? point
                    : [
                          from[0] + (point[0] - from[0]) * share,
                          from[1] + (point[1] - from[1]) * share,
                      ];
            const inside = contains(next[0], next[1]);
            if (inside !== currentInside) {
                const cut = zoneCrossing(before, next, currentInside, contains);
                current.push(cut);
                close();
                current = [cut];
                currentInside = inside;
            }
            before = next;
        }
        current.push(point);
    }
    close();
    return pieces;
}

// path: [[lat, lng], …]; contains(lat, lng) → boolean
// Returns { inside: [path, …], outside: [path, …] }. Neighbouring pieces
// share the crossing point, so the line stays visually connected.
function splitPathByZone(path, contains) {
    const result = { inside: [], outside: [] };
    for (const piece of zonePieces(path, contains)) {
        (piece.inside ? result.inside : result.outside).push(piece.points);
    }
    return result;
}

// ── A line that leaves the area ends at its last stop ─────────────────────────
// A stop is rarely a point of the track: it is the middle of its platforms,
// of the stop signs on both sides of a road. It belongs to the track that
// passes within this distance.
const ZONE_STOP_REACH_M = 250;

// Where a path passes a stop: for every stretch of the path that comes within
// reach of the stop, the place where it is nearest – as positions along the
// path (2.25: a quarter of the way from point 2 to point 3). A track that
// comes back the other way passes a stop twice.
function zoneStopPasses(points, stop, reachM) {
    const mPerDeg = 111195;
    const kx = mPerDeg * Math.cos(stop[0] * (Math.PI / 180));
    const passes = [];
    let best = null; // of the stretch within reach that is being followed
    let bestD2 = Infinity;
    let ax = (points[0][1] - stop[1]) * kx;
    let ay = (points[0][0] - stop[0]) * mPerDeg;
    for (let i = 1; i < points.length; i++) {
        const bx = (points[i][1] - stop[1]) * kx;
        const by = (points[i][0] - stop[0]) * mPerDeg;
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        // the point of the segment nearest to the stop (which is at 0, 0)
        const share = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
        const nx = ax + dx * share;
        const ny = ay + dy * share;
        const d2 = nx * nx + ny * ny;
        if (d2 <= reachM * reachM) {
            if (d2 < bestD2) {
                bestD2 = d2;
                best = i - 1 + share;
            }
        } else if (best !== null) {
            passes.push(best);
            best = null;
            bestD2 = Infinity;
        }
        ax = bx;
        ay = by;
    }
    if (best !== null) passes.push(best);
    return passes;
}

// The part of a path between two positions along it (see zoneStopPasses)
function zonePathBetween(points, from, to) {
    const at = (pos) => {
        const i = Math.floor(pos);
        const share = pos - i;
        if (!share) return points[i];
        const a = points[i];
        const b = points[i + 1];
        return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
    };
    const part = [at(from)];
    for (let i = Math.floor(from) + 1; i < to; i++) part.push(points[i]);
    if (to > from) part.push(at(to));
    return part;
}

// Like splitPathByZone(), for drawing a transit line – all its tracks at once.
// A line that runs on out of the area does not end at the border for those
// who play: it ends at its last stop before the border. So what is "inside"
// here is only what lies between the stops of the line in the area; the
// stretch from the last stop to the border goes with what is outside, and so
// does everything that hangs on that stretch – the second track, a passing
// loop, a siding. A line that crosses the area without a stop is outside as
// a whole. Where the line itself ends inside the area nothing is cut off.
//
// A station taken off the map (stations.js) counts like the border: the line
// keeps its colour between the stations that are left, and is grey from the
// last of them on – a stretch with no station left on it is grey as a whole.
// Through a station that was taken off between two others the line goes on
// in its colour.
//
// chains:  the tracks of the line, [[[lat, lng], …], …] – where two of them
//          meet they share a point (mapgeom.js: routeChains)
// stops:   [[lat, lng], …] – the stops of the line inside the area
// removed: [[lat, lng], …] – its stops that were taken off the map
// → { inside, outside, within } – paths; within: the chains cut at the border
//   alone, whatever their colour
function splitLineByStops(chains, contains, stops, reachM = ZONE_STOP_REACH_M, removed = []) {
    const result = { inside: [], outside: [], within: [] };
    const lines = chains.map((chain) => zonePieces(chain, contains));
    const insidePieces = [];
    let leaves = false;
    for (const pieces of lines) {
        pieces.forEach((piece, n) => {
            if (!piece.inside) return;
            piece.fromBorder = n > 0;
            piece.toBorder = n < pieces.length - 1;
            if (piece.fromBorder || piece.toBorder) leaves = true;
            insidePieces.push(piece);
            result.within.push(piece.points);
        });
    }
    if (leaves || removed.length) zoneGreyEdges(insidePieces, stops, reachM, removed);

    // Along each chain, what follows in the same colour is one path
    for (const pieces of lines) {
        let run = null;
        const flush = () => {
            if (run) (run.grey ? result.outside : result.inside).push(run.points);
            run = null;
        };
        const add = (grey, points) => {
            if (points.length < 2) return;
            if (run?.grey === grey) {
                for (let i = 1; i < points.length; i++) run.points.push(points[i]);
            } else {
                flush();
                run = { grey, points: [...points] };
            }
        };
        for (const piece of pieces) {
            if (!piece.inside) add(true, piece.points);
            else if (!piece.edges) add(false, piece.points);
            else {
                for (const edge of piece.edges) {
                    add(edge.grey, zonePathBetween(piece.points, edge.from, edge.to));
                }
            }
        }
        flush();
    }
    return result;
}

// The pieces of a line inside the area as a network: they are cut into edges
// at the stops, at the border, at the stations taken off the map and wherever
// one track meets another, and every edge that only leads out of the area (or
// to stations that were taken off) is marked (piece.edges[…].grey).
function zoneGreyEdges(pieces, stops, reachM, removed = []) {
    const key = (point) => point[0] + ',' + point[1];
    // Where tracks end: there another track may be joined to this one
    const endKeys = new Set();
    const endLats = new Set();
    for (const piece of pieces) {
        const ends = [];
        if (!piece.fromBorder) ends.push(piece.points[0]);
        if (!piece.toBorder) ends.push(piece.points[piece.points.length - 1]);
        for (const point of ends) {
            endKeys.add(key(point));
            endLats.add(point[0]);
        }
    }

    // Nodes: 's3' the stop 3, 'b7' a crossing of the border, 'x2' the removed
    // stop 2, else a point
    const nodes = new Map();
    const nodeOf = (id) => {
        let node = nodes.get(id);
        if (!node) {
            node = { stop: id[0] === 's', border: id[0] === 'b', off: id[0] === 'x', edges: [] };
            nodes.set(id, node);
        }
        return node;
    };
    let borders = 0;
    const edges = [];
    const dLat = reachM / 111195;
    for (const piece of pieces) {
        const { points } = piece;
        const end = points.length - 1;
        // … the points of this piece at which it is cut
        const cuts = [];
        let south = Infinity;
        let north = -Infinity;
        let west = Infinity;
        let east = -Infinity;
        for (let i = 0; i <= end; i++) {
            const [lat, lng] = points[i];
            if (lat < south) south = lat;
            if (lat > north) north = lat;
            if (lng < west) west = lng;
            if (lng > east) east = lng;
            if (i > 0 && i < end && endLats.has(lat) && endKeys.has(key(points[i]))) {
                cuts.push({ pos: i, id: key(points[i]) });
            }
        }
        const dLng = dLat / Math.max(0.05, Math.cos(((south + north) / 2) * (Math.PI / 180)));
        const cutAt = (list, prefix) =>
            list.forEach((stop, k) => {
                if (stop[0] < south - dLat || stop[0] > north + dLat) return;
                if (stop[1] < west - dLng || stop[1] > east + dLng) return;
                for (const pos of zoneStopPasses(points, stop, reachM)) {
                    cuts.push({ pos, id: prefix + k });
                }
            });
        cutAt(stops, 's');
        cutAt(removed, 'x');
        cuts.sort((a, b) => a.pos - b.pos);
        cuts.unshift({ pos: 0, id: piece.fromBorder ? 'b' + borders++ : key(points[0]) });
        cuts.push({ pos: end, id: piece.toBorder ? 'b' + borders++ : key(points[end]) });

        piece.edges = [];
        for (let i = 1; i < cuts.length; i++) {
            const edge = {
                from: cuts[i - 1].pos,
                to: cuts[i].pos,
                a: nodeOf(cuts[i - 1].id),
                b: nodeOf(cuts[i].id),
                grey: false,
                group: null,
            };
            edge.a.edges.push(edge);
            edge.b.edges.push(edge);
            piece.edges.push(edge);
            edges.push(edge);
        }
    }

    // What hangs together without passing a stop is one group (a station that
    // was taken off is no stop: the group goes on through it)
    for (const first of edges) {
        if (first.group) continue;
        const group = { edges: [], stops: new Set(), border: false, off: false };
        const todo = [first];
        first.group = group;
        while (todo.length) {
            const edge = todo.pop();
            group.edges.push(edge);
            for (const node of [edge.a, edge.b]) {
                if (node.stop) {
                    group.stops.add(node);
                    continue;
                }
                if (node.border) group.border = true;
                if (node.off) group.off = true;
                for (const next of node.edges) {
                    if (next.group) continue;
                    next.group = group;
                    todo.push(next);
                }
            }
        }

        // between stops, or ending inside the area
        if (!group.border && !group.off) continue;
        if (group.stops.size < 2) {
            // from the last stop (or from none at all) out of the area, or on
            // to stations that were all taken off
            for (const edge of group.edges) edge.grey = true;
            continue;
        }
        // Between stops, with a branch that leaves the area or leads only to
        // stations that were taken off: the branch goes grey from its end back
        // to where it leaves the rest. (A siding that ends inside the area
        // with nothing taken off on the way keeps its colour.)
        const open = (node) => node.edges.filter((edge) => edge.group === group && !edge.grey);
        const ends = new Set();
        for (const edge of group.edges) {
            for (const node of [edge.a, edge.b]) if (!node.stop) ends.add(node);
        }
        for (const end of ends) {
            if (open(end).length !== 1) continue;
            let leadsOut = end.border || end.off;
            const walked = [];
            let node = end;
            for (;;) {
                const left = open(node);
                if (node.stop || left.length !== 1) break;
                left[0].grey = true;
                walked.push(left[0]);
                node = left[0].a === node ? left[0].b : left[0].a;
                if (node.border || node.off) leadsOut = true;
            }
            if (!leadsOut) for (const edge of walked) edge.grey = false;
        }
    }
}

function splitPathByStops(path, contains, stops, reachM) {
    const { inside, outside } = splitLineByStops([path], contains, stops, reachM);
    return { inside, outside };
}

if (typeof module !== 'undefined') {
    module.exports = {
        buildZoneIndex,
        zoneAreaKm2,
        zonePieces,
        splitPathByZone,
        splitLineByStops,
        splitPathByStops,
    };
}
