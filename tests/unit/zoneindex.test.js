'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const turf = require('@turf/turf');
const {
    buildZoneIndex,
    zoneAreaKm2,
    zonePieces,
    splitPathByZone,
    splitLineByStops,
    splitPathByStops,
} = require('../../js/zoneindex.js');

// A unit square from (lng 0, lat 0) to (lng 10, lat 10)
const square = turf.polygon([
    [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
    ],
]);

test('no areas: the index is empty and contains nothing', () => {
    const index = buildZoneIndex([]);
    assert.equal(index.empty, true);
    assert.equal(index.contains(5, 5), false);
});

test('a point is tested as (lat, lng) against [lng, lat] rings', () => {
    // 2° of longitude wide, 20° of latitude tall
    const tall = turf.polygon([
        [
            [0, 0],
            [2, 0],
            [2, 20],
            [0, 20],
            [0, 0],
        ],
    ]);
    const index = buildZoneIndex([tall]);
    assert.equal(index.empty, false);
    assert.equal(index.contains(15, 1), true, 'lat 15, lng 1');
    assert.equal(index.contains(1, 15), false, 'lat 1, lng 15');
});

test('agrees with turf for a ragged polygon with thousands of corners', () => {
    // A star-ish ring: the radius wobbles with the angle
    const ring = [];
    const corners = 4000;
    for (let i = 0; i < corners; i++) {
        const angle = (i / corners) * 2 * Math.PI;
        const radius = 1 + 0.4 * Math.sin(angle * 37) + 0.2 * Math.cos(angle * 5);
        ring.push([13.4 + radius * Math.cos(angle), 52.5 + 0.6 * radius * Math.sin(angle)]);
    }
    ring.push(ring[0]);
    const polygon = turf.polygon([ring]);
    const index = buildZoneIndex([polygon]);

    let inside = 0;
    let seed = 12345;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < 5000; i++) {
        const lng = 11.6 + random() * 3.6;
        const lat = 51.4 + random() * 2.2;
        const expected = turf.booleanPointInPolygon([lng, lat], polygon);
        assert.equal(index.contains(lat, lng), expected, `lat ${lat}, lng ${lng}`);
        if (expected) inside++;
    }
    assert.ok(inside > 500 && inside < 4500, 'the sample covers both sides');
});

test('several areas and multipolygons count as one play area', () => {
    const far = turf.multiPolygon([
        [
            [
                [20, 20],
                [21, 20],
                [21, 21],
                [20, 21],
                [20, 20],
            ],
        ],
        [
            [
                [30, 30],
                [31, 30],
                [31, 31],
                [30, 31],
                [30, 30],
            ],
        ],
    ]);
    const index = buildZoneIndex([square, far]);
    assert.equal(index.contains(5, 5), true);
    assert.equal(index.contains(20.5, 20.5), true);
    assert.equal(index.contains(30.5, 30.5), true);
    assert.equal(index.contains(25, 25), false);
    // bare geometries work as well as features
    assert.equal(buildZoneIndex([far.geometry]).contains(30.5, 30.5), true);
});

test('an enclave (hole) inside an allowed area stays allowed', () => {
    const withHole = turf.polygon([
        [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
            [0, 0],
        ],
        [
            [4, 4],
            [6, 4],
            [6, 6],
            [4, 6],
            [4, 4],
        ],
    ]);
    assert.equal(buildZoneIndex([withHole]).contains(5, 5), true);
});

test('degenerate geometry is ignored', () => {
    const index = buildZoneIndex([
        null,
        { type: 'Point', coordinates: [1, 1] },
        { type: 'Polygon', coordinates: [[]] },
    ]);
    assert.equal(index.empty, true);
});

// ── splitPathByZone ───────────────────────────────────────────────────────────
const inSquare = buildZoneIndex([square]).contains;
const near = (a, b) => Math.abs(a - b) < 1e-4;

test('a path completely inside or outside is returned whole', () => {
    const insidePath = [
        [1, 1],
        [5, 5],
        [9, 2],
    ];
    assert.deepEqual(splitPathByZone(insidePath, inSquare), { inside: [insidePath], outside: [] });

    const outsidePath = [
        [20, 20],
        [25, 25],
    ];
    assert.deepEqual(splitPathByZone(outsidePath, inSquare), {
        inside: [],
        outside: [outsidePath],
    });
});

test('a path leaving the area is cut on the border, the pieces share the cut', () => {
    // along lat 5 from lng 2 (inside) to lng 14 (outside): crosses at lng 10
    const { inside, outside } = splitPathByZone(
        [
            [5, 2],
            [5, 6],
            [5, 14],
            [5, 18],
        ],
        inSquare,
    );
    assert.equal(inside.length, 1);
    assert.equal(outside.length, 1);
    assert.deepEqual(inside[0].slice(0, 2), [
        [5, 2],
        [5, 6],
    ]);
    const cut = inside[0].at(-1);
    assert.ok(near(cut[0], 5) && near(cut[1], 10), `cut at ${cut}`);
    assert.deepEqual(outside[0][0], cut);
    assert.deepEqual(outside[0].slice(1), [
        [5, 14],
        [5, 18],
    ]);
});

test('a path passing through the area yields outside – inside – outside', () => {
    const { inside, outside } = splitPathByZone(
        [
            [5, -5],
            [5, 5],
            [5, 15],
        ],
        inSquare,
    );
    assert.equal(inside.length, 1);
    assert.equal(outside.length, 2);
    assert.ok(near(inside[0][0][1], 0) && near(inside[0].at(-1)[1], 10));
    assert.equal(inside[0].length, 3, 'entry cut, the inner vertex, exit cut');
});

test('a long segment that crosses the area between two points outside of it is cut, too', () => {
    // one straight line from west of the square to east of it: no point inside
    const { inside, outside } = splitPathByZone(
        [
            [5, -5],
            [5, 15],
        ],
        inSquare,
    );
    assert.equal(inside.length, 1);
    assert.equal(outside.length, 2);
    assert.equal(inside[0].length, 2, 'entry cut and exit cut');
    assert.ok(near(inside[0][0][0], 5) && near(inside[0][0][1], 0), `in at ${inside[0][0]}`);
    assert.ok(near(inside[0][1][0], 5) && near(inside[0][1][1], 10), `out at ${inside[0][1]}`);
    assert.deepEqual(outside[0], [[5, -5], inside[0][0]]);
    assert.deepEqual(outside[1], [inside[0][1], [5, 15]]);

    // … and one that only clips a corner of it (the square is 0–10 both ways)
    const corner = splitPathByZone(
        [
            [8, -1],
            [11, 2],
        ],
        inSquare,
    );
    assert.equal(corner.inside.length, 1);
    assert.ok(near(corner.inside[0][0][1], 0) && near(corner.inside[0][1][0], 10));

    // a city-sized area on a real map: a border of 40 km that runs through
    // 20 km of it without a single point there
    const city = buildZoneIndex([
        {
            type: 'Polygon',
            coordinates: [
                [
                    [13.09, 52.34],
                    [13.76, 52.34],
                    [13.76, 52.67],
                    [13.09, 52.67],
                    [13.09, 52.34],
                ],
            ],
        },
    ]).contains;
    const border = splitPathByZone(
        [
            [52.33, 13.35],
            [52.68, 13.35],
        ],
        city,
    );
    assert.equal(border.inside.length, 1);
    assert.ok(Math.abs(border.inside[0][0][0] - 52.34) < 1e-5, String(border.inside[0][0]));
    assert.ok(Math.abs(border.inside[0][1][0] - 52.67) < 1e-5, String(border.inside[0][1]));
    // what does not come near stays outside, however long it is
    assert.deepEqual(
        splitPathByZone(
            [
                [52.2, 13.0],
                [52.2, 14.0],
            ],
            city,
        ).inside,
        [],
    );
});

test('every vertex ends up in exactly one piece, in order', () => {
    // zig-zag in and out of the square
    const path = [];
    for (let i = 0; i <= 40; i++) path.push([5 + (i % 2 ? 7 : -1), i * 0.5 - 5]);
    const { inside, outside } = splitPathByZone(path, inSquare);
    const key = (p) => p.join(',');
    const original = new Set(path.map(key));
    const seen = [...inside, ...outside]
        .flat()
        .map(key)
        .filter((k) => original.has(k));
    assert.equal(seen.length, path.length);
    assert.equal(new Set(seen).size, path.length);
    for (const piece of inside) {
        for (const [lat, lng] of piece.slice(1, -1)) assert.ok(inSquare(lat, lng));
    }
});

test('empty and single-point paths produce nothing to draw', () => {
    assert.deepEqual(splitPathByZone([], inSquare), { inside: [], outside: [] });
    assert.deepEqual(splitPathByZone([[5, 5]], inSquare), { inside: [], outside: [] });
});

// ── splitPathByStops ──────────────────────────────────────────────────────────
// A town of about 2 km: lat 52.49 … 52.51, lng 13.39 … 13.41
const town = turf.polygon([
    [
        [13.39, 52.49],
        [13.41, 52.49],
        [13.41, 52.51],
        [13.39, 52.51],
        [13.39, 52.49],
    ],
]);
const inTown = buildZoneIndex([town]).contains;
const close = (a, b) => Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5;
const ends = (path) => [path[0], path[path.length - 1]];
// the paths as [from, to], rounded – the lines of these tests are straight
const spans = (paths) =>
    paths.map((path) => ends(path).map((point) => point.map((v) => +v.toFixed(4))));

test('a line that leaves the area is cut at its last stop, not at the border', () => {
    // west → east along lat 52.5, from far outside to far outside
    const line = [
        [52.5, 13.37],
        [52.5, 13.38],
        [52.5, 13.395],
        [52.5, 13.4],
        [52.5, 13.405],
        [52.5, 13.42],
        [52.5, 13.43],
    ];
    const stops = [
        [52.5, 13.395], // a point of the track
        [52.5002, 13.4035], // beside it, between two of its points
    ];
    const { inside, outside } = splitPathByStops(line, inTown, stops);
    assert.deepEqual(spans(inside), [
        [
            [52.5, 13.395],
            [52.5, 13.4035],
        ],
    ]);
    // … and what is grey runs on to the stops, over the border
    assert.deepEqual(spans(outside), [
        [
            [52.5, 13.37],
            [52.5, 13.395],
        ],
        [
            [52.5, 13.4035],
            [52.5, 13.43],
        ],
    ]);
    // (the border is a point of the grey paths, the line is cut nowhere else)
    assert.ok(outside[0].some((point) => close(point, [52.5, 13.39])));
    assert.ok(outside[1].some((point) => close(point, [52.5, 13.41])));
    assert.deepEqual(inside[0], [
        [52.5, 13.395],
        [52.5, 13.4],
        [52.5, 13.4035],
    ]);

    // By the border alone it would have been
    assert.deepEqual(spans(splitPathByZone(line, inTown).inside), [
        [
            [52.5, 13.39],
            [52.5, 13.41],
        ],
    ]);
});

test('a line that ends inside the area keeps its colour to its end', () => {
    // comes in from the west and ends in town, a little beyond its last stop
    const line = [
        [52.5, 13.37],
        [52.5, 13.395],
        [52.5, 13.405],
    ];
    const stops = [
        [52.5, 13.396],
        [52.5, 13.403],
    ];
    const { inside, outside } = splitPathByStops(line, inTown, stops);
    assert.deepEqual(spans(inside), [
        [
            [52.5, 13.396],
            [52.5, 13.405],
        ],
    ]);
    assert.deepEqual(spans(outside), [
        [
            [52.5, 13.37],
            [52.5, 13.396],
        ],
    ]);
    // … the same line the other way round
    const back = splitPathByStops([...line].reverse(), inTown, stops);
    assert.deepEqual(spans(back.inside), [
        [
            [52.5, 13.405],
            [52.5, 13.396],
        ],
    ]);

    // A line that never leaves is not touched at all
    const local = [
        [52.5, 13.392],
        [52.5, 13.408],
    ];
    assert.deepEqual(splitPathByStops(local, inTown, stops), { inside: [local], outside: [] });
    assert.deepEqual(splitPathByStops(local, inTown, []), { inside: [local], outside: [] });
});

test('a line that crosses the area without a stop is grey all the way', () => {
    const line = [
        [52.5, 13.37],
        [52.5, 13.4],
        [52.5, 13.43],
    ];
    for (const stops of [[], [[52.505, 13.4]]]) {
        // (a stop 550 m from the track is not a stop of this track)
        const { inside, outside } = splitPathByStops(line, inTown, stops);
        assert.deepEqual(inside, []);
        // … in one piece
        assert.equal(outside.length, 1);
        assert.deepEqual(spans(outside), [
            [
                [52.5, 13.37],
                [52.5, 13.43],
            ],
        ]);
    }
    // with a single stop it is grey on both sides of it
    const one = splitPathByStops(line, inTown, [[52.5, 13.402]]);
    assert.deepEqual(one.inside, []);
    assert.deepEqual(spans(one.outside), [
        [
            [52.5, 13.37],
            [52.5, 13.43],
        ],
    ]);
});

test('both tracks of a line are cut at the same stop', () => {
    // out along lat 52.5 and back 40 m further north, as one chain; the stop
    // is the middle of its two platforms
    const there = [
        [52.5, 13.37],
        [52.5, 13.4],
    ];
    const loop = [
        [52.5002, 13.4005],
        [52.50036, 13.4],
    ];
    const back = [[52.50036, 13.37]];
    const chain = [...there, ...loop, ...back];
    const stop = [52.50018, 13.395];
    const { inside, outside } = splitPathByStops(chain, inTown, [stop]);
    assert.equal(inside.length, 1);
    const [from, to] = ends(inside[0]);
    assert.ok(close(from, [52.5, 13.395]), String(from));
    assert.ok(close(to, [52.50036, 13.395]), String(to));
    assert.equal(outside.length, 2);
    // … and a second stop on the way does not shorten anything
    const two = splitPathByStops(chain, inTown, [stop, [52.50018, 13.398]]);
    assert.equal(two.inside.length, 1);
    assert.deepEqual(ends(two.inside[0]), ends(inside[0]));
    assert.deepEqual(spans(two.outside), spans(outside));
});

test('the pieces of a path say on which side they are, and nothing is handed out twice', () => {
    const line = [
        [52.5, 13.37],
        [52.5, 13.4],
        [52.5, 13.43],
    ];
    const pieces = zonePieces(line, inTown);
    assert.deepEqual(
        pieces.map((piece) => piece.inside),
        [false, true, false],
    );
    assert.equal(pieces[0].points.at(-1), pieces[1].points[0]);
    // cutting at the stops leaves the pieces as they were
    const before = JSON.stringify(pieces);
    splitPathByStops(line, inTown, []);
    const { inside, outside } = splitPathByStops(line, inTown, [[52.5, 13.4]]);
    assert.equal(JSON.stringify(zonePieces(line, inTown)), before);
    assert.equal(
        JSON.stringify(line),
        JSON.stringify([
            [52.5, 13.37],
            [52.5, 13.4],
            [52.5, 13.43],
        ]),
    );
    assert.deepEqual(inside, []);
    assert.deepEqual(spans(outside), [
        [
            [52.5, 13.37],
            [52.5, 13.43],
        ],
    ]);
});

// ── splitLineByStops: the tracks of a line hang together ──────────────────────
// The town again; the line comes in from the west along lat 52.5, has its
// stops at 13.395 and 13.4, and what else there is hangs on it.
const WEST_END = [52.5, 13.37];
const STOP_1 = [52.5, 13.395];
const STOP_2 = [52.5, 13.4];
const lengths = (paths) => paths.map((path) => path.length);
const covers = (paths, point) =>
    paths.some((path) =>
        path.some((p, i) => {
            if (close(p, point)) return true;
            const q = path[i + 1];
            if (!q) return false;
            // on the straight stretch p → q (the tracks of these tests run
            // along a parallel or a meridian, or are short)
            const t =
                Math.abs(q[1] - p[1]) > Math.abs(q[0] - p[0])
                    ? (point[1] - p[1]) / (q[1] - p[1])
                    : (point[0] - p[0]) / (q[0] - p[0]);
            if (!(t >= 0 && t <= 1)) return false;
            return close([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], point);
        }),
    );

test('what hangs on the stretch between the last stop and the border is grey with it', () => {
    // A passing loop between the border and the first stop: its own little
    // track, joined to the line at both ends and nowhere near a stop
    const main = [WEST_END, [52.5, 13.391], [52.5, 13.392], [52.5, 13.393], STOP_1, STOP_2];
    const loop = [
        [52.5, 13.392],
        [52.5003, 13.3925],
        [52.5, 13.393],
    ];
    // … and a siding at the far end, beyond the last stop, inside the town
    const siding = [STOP_2, [52.5, 13.402], [52.501, 13.403]];
    const { inside, outside, within } = splitLineByStops(
        [main, loop, siding],
        inTown,
        [STOP_1, STOP_2],
        50,
    );
    assert.ok(covers(outside, [52.5003, 13.3925]), 'the loop is grey');
    assert.ok(!covers(inside, [52.5003, 13.3925]));
    assert.ok(covers(outside, [52.5, 13.3925]), 'and so is the line beside it');
    assert.ok(covers(inside, [52.5, 13.3975]), 'between the stops the line has its colour');
    assert.ok(!covers(outside, [52.5, 13.3975]));
    // what ends inside the town keeps its colour: nothing leaves there
    assert.ok(covers(inside, [52.501, 13.403]));
    assert.ok(!covers(outside, [52.501, 13.403]));
    // By the border alone all of it would be inside
    assert.equal(within.length, 3);
    assert.ok(covers(within, [52.5003, 13.3925]));
    assert.ok(covers(within, [52.5, 13.3905]));

    // Without what is known of the stops' places nothing can be told apart
    // from the line: a loop that is not joined to it stays as it is
    const apart = loop.map(([lat, lng]) => [lat + 0.001, lng]);
    const alone = splitLineByStops([main, apart], inTown, [STOP_1, STOP_2], 50);
    assert.ok(covers(alone.inside, [52.5013, 13.3925]));
});

test('the two tracks of a line and the crossover between them go grey together', () => {
    // one track per direction, 20 m apart, and a crossover west of the stops
    const north = (lng) => [52.5002, lng];
    const south = (lng) => [52.5, lng];
    const out = [13.37, 13.391, 13.393, 13.395, 13.4, 13.405].map(south);
    const back = [13.405, 13.4, 13.395, 13.393, 13.391, 13.37].map(north);
    const crossover = [south(13.391), north(13.393)];
    const stops = [
        [52.5001, 13.395],
        [52.5001, 13.4],
    ];
    const { inside, outside } = splitLineByStops([out, back, crossover], inTown, stops);
    for (const lng of [13.3905, 13.392, 13.394]) {
        assert.ok(covers(outside, south(lng)), `south track at ${lng}`);
        assert.ok(covers(outside, north(lng)), `north track at ${lng}`);
        assert.ok(!covers(inside, south(lng)));
        assert.ok(!covers(inside, north(lng)));
    }
    assert.ok(covers(outside, [52.5001, 13.392]), 'the crossover');
    for (const lng of [13.396, 13.399, 13.403]) {
        assert.ok(covers(inside, south(lng)), `south track at ${lng}`);
        assert.ok(covers(inside, north(lng)), `north track at ${lng}`);
    }
    // each track is one grey path and one in colour
    assert.deepEqual(lengths(inside).length, 2);
});

test('a branch that leaves the area between two stops is grey up to where it branches off', () => {
    const main = [[52.5, 13.392], STOP_1, [52.5, 13.3975], STOP_2, [52.5, 13.405]];
    // … from the point between the stops, north and out of the town
    const branch = [
        [52.5, 13.3975],
        [52.505, 13.3975],
        [52.52, 13.3975],
    ];
    const { inside, outside } = splitLineByStops([main, branch], inTown, [STOP_1, STOP_2], 50);
    assert.ok(covers(outside, [52.503, 13.3975]), 'the branch inside the town');
    assert.ok(covers(outside, [52.515, 13.3975]), 'the branch outside');
    assert.ok(!covers(inside, [52.503, 13.3975]));
    // the line between the stops is as it was, on both sides of the junction
    for (const lng of [13.396, 13.399, 13.393, 13.404]) {
        assert.ok(covers(inside, [52.5, lng]), String(lng));
        assert.ok(!covers(outside, [52.5, lng]), String(lng));
    }

    // With a stop on the branch it is part of the line up to that stop
    const third = [52.505, 13.3975];
    const served = splitLineByStops([main, branch], inTown, [STOP_1, STOP_2, third], 50);
    assert.ok(covers(served.inside, [52.503, 13.3975]));
    assert.ok(covers(served.outside, [52.508, 13.3975]));
    assert.ok(!covers(served.inside, [52.508, 13.3975]));
});

// ── Stations taken off the map ────────────────────────────────────────────────
// A line inside the town from 13.392 to 13.408 with five stops
const ALONG = [13.393, 13.396, 13.4, 13.404, 13.407].map((lng) => [52.5, lng]);
const LOCAL = [
    [52.5, 13.392],
    [52.5, 13.408],
];
const at = (lng) => [52.5, lng];
const without = (list, gone) => list.filter((stop) => !gone.includes(stop));

test('a station taken off the map counts like the border: grey from the last station that is left', () => {
    // Nothing taken off: the line is as it was
    assert.deepEqual(splitLineByStops([LOCAL], inTown, ALONG), {
        inside: [LOCAL],
        outside: [],
        within: [LOCAL],
    });
    assert.deepEqual(splitLineByStops([LOCAL], inTown, ALONG, 50, []).outside, []);

    // The last two taken off: in colour up to the third, grey from there on –
    // also the bit of track beyond the end of the line
    const end = ALONG.slice(3);
    const cut = splitLineByStops([LOCAL], inTown, without(ALONG, end), 50, end);
    for (const lng of [13.3925, 13.394, 13.398]) {
        assert.ok(covers(cut.inside, at(lng)), `in colour at ${lng}`);
        assert.ok(!covers(cut.outside, at(lng)), `in colour at ${lng}`);
    }
    for (const lng of [13.402, 13.405, 13.4075]) {
        assert.ok(covers(cut.outside, at(lng)), `grey at ${lng}`);
        assert.ok(!covers(cut.inside, at(lng)), `grey at ${lng}`);
    }
    assert.deepEqual(spans(cut.outside), [[at(13.4), at(13.408)]]);
    // (for the questions the track is still there: it runs where it runs)
    assert.deepEqual(cut.within, [LOCAL]);

    // One taken off between two others: the trains still run through it
    const middle = [ALONG[2]];
    const through = splitLineByStops([LOCAL], inTown, without(ALONG, middle), 50, middle);
    assert.deepEqual(through.outside, []);
    assert.ok(covers(through.inside, at(13.4)));

    // All of them taken off: grey as a whole
    const none = splitLineByStops([LOCAL], inTown, [], 50, ALONG);
    assert.deepEqual(none.inside, []);
    assert.deepEqual(spans(none.outside), [[at(13.392), at(13.408)]]);
});

test('a route that shares the ref of a line goes grey with its stations, the line keeps its colour', () => {
    // Two routes with the same ref (a cable car and a shuttle bus in one city):
    // two pieces of track that never meet. The shuttle's stops are taken off.
    const line = [at(13.392), at(13.4)];
    const shuttle = [
        [52.506, 13.392],
        [52.506, 13.4],
    ];
    const lineStops = [at(13.393), at(13.399)];
    const shuttleStops = [
        [52.506, 13.393],
        [52.506, 13.396],
        [52.506, 13.399],
    ];
    const { inside, outside } = splitLineByStops(
        [line, shuttle],
        inTown,
        lineStops,
        50,
        shuttleStops,
    );
    assert.ok(covers(inside, at(13.396)));
    assert.ok(!covers(outside, at(13.396)));
    for (const lng of [13.3921, 13.396, 13.3999]) {
        assert.ok(covers(outside, [52.506, lng]), `shuttle at ${lng}`);
        assert.ok(!covers(inside, [52.506, lng]), `shuttle at ${lng}`);
    }
});

test('a branch whose stations were taken off is grey up to where it branches off; a siding is not', () => {
    const main = [[52.5, 13.392], STOP_1, [52.5, 13.3975], STOP_2, [52.5, 13.405]];
    // … from between the stops north, ending inside the town
    const branch = [
        [52.5, 13.3975],
        [52.503, 13.3975],
        [52.505, 13.3975],
    ];
    const onBranch = [52.503, 13.3975];
    const off = splitLineByStops([main, branch], inTown, [STOP_1, STOP_2], 50, [onBranch]);
    for (const lat of [52.501, 52.504, 52.5049]) {
        assert.ok(covers(off.outside, [lat, 13.3975]), `branch at ${lat}`);
        assert.ok(!covers(off.inside, [lat, 13.3975]), `branch at ${lat}`);
    }
    for (const lng of [13.393, 13.396, 13.399, 13.404]) {
        assert.ok(covers(off.inside, [52.5, lng]), `main line at ${lng}`);
        assert.ok(!covers(off.outside, [52.5, lng]), `main line at ${lng}`);
    }
    // With its station still there, and with no station at all (a siding),
    // the branch keeps its colour
    for (const stops of [
        [STOP_1, STOP_2, onBranch],
        [STOP_1, STOP_2],
    ]) {
        const kept = splitLineByStops([main, branch], inTown, stops, 50, []);
        assert.deepEqual(kept.outside, []);
        assert.ok(covers(kept.inside, [52.504, 13.3975]));
    }
    // … also next to a branch that was taken off (the siding leaves the line
    // between the junction and the second stop)
    const joined = [
        [52.5, 13.392],
        STOP_1,
        [52.5, 13.3975],
        [52.5, 13.3985],
        STOP_2,
        [52.5, 13.405],
    ];
    const siding = [
        [52.5, 13.3985],
        [52.4985, 13.3985],
    ];
    const both = splitLineByStops([joined, branch, siding], inTown, [STOP_1, STOP_2], 50, [
        onBranch,
    ]);
    assert.ok(covers(both.outside, [52.504, 13.3975]));
    assert.ok(covers(both.inside, [52.499, 13.3985]));
});

// ── zoneAreaKm2 ───────────────────────────────────────────────────────────────
test('the size of an area: any shape, counted once where areas overlap', () => {
    const km2 = (feature) => turf.area(feature) / 1e6;
    const bounds = (features) => {
        const [west, south, east, north] = turf.bbox(turf.featureCollection(features));
        return [south, west, north, east];
    };
    const size = (features) => zoneAreaKm2(buildZoneIndex(features).contains, bounds(features));
    const within = (got, want, share) =>
        assert.ok(Math.abs(got - want) <= want * share, `${got} instead of ${want}`);

    // (the town of the tests above: about 2.2 km × 1.4 km)
    within(size([town]), km2(town), 0.005);
    const circle = turf.circle([13.4, 52.5], 15, { steps: 64, units: 'kilometers' });
    within(size([circle]), km2(circle), 0.005);
    within(size([circle]), Math.PI * 15 * 15, 0.01);
    // an L: a shape that does not fill its bounds
    const corner = turf.polygon([
        [
            [13.0, 52.0],
            [13.6, 52.0],
            [13.6, 52.1],
            [13.1, 52.1],
            [13.1, 52.6],
            [13.0, 52.6],
            [13.0, 52.0],
        ],
    ]);
    within(size([corner]), km2(corner), 0.01);

    // Two areas: side by side they add up, on top of each other they do not
    const far = turf.circle([14.4, 52.5], 15, { steps: 64, units: 'kilometers' });
    within(size([circle, far]), 2 * km2(circle), 0.02);
    within(size([circle, circle]), km2(circle), 0.005);
    const inner = turf.circle([13.4, 52.5], 5, { steps: 64, units: 'kilometers' });
    within(size([circle, inner]), km2(circle), 0.005);

    // Nothing to measure
    assert.equal(
        zoneAreaKm2(() => true, [52.5, 13.4, 52.5, 13.4]),
        0,
    );
    assert.equal(
        zoneAreaKm2(() => false, [52, 13, 53, 14]),
        0,
    );
});
