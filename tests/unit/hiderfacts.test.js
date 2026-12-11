'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const geo = require('../../js/geo.js');
const Q = require('../../js/questions.js');
const E = require('../../js/qengine.js');
const H = require('../../js/hiderfacts.js');

const { geoDist, geoDest, geoPointIndex, geoLineIndex, geoAreaIndex } = geo;

// ── A small town: two boroughs, a river, a few places ─────────────────────────
const SPLIT_LNG = 13.4;
function makeWorld() {
    const pointSet = (sites) => ({ sites, index: geoPointIndex(sites) });
    const site = (id, name, lat, lng) => ({ id, name, lat, lng });
    const river = [
        [52.5, 13.3],
        [52.5, 13.5],
    ];
    const box = (west, east) => [
        [52.4, west],
        [52.4, east],
        [52.6, east],
        [52.6, west],
    ];
    const division = (id, name, ring) => ({
        id,
        name,
        rings: [ring],
        index: geoAreaIndex([[ring]]),
        border: geoLineIndex([[...ring, ring[0]]]),
    });
    const border = [
        [52.4, SPLIT_LNG],
        [52.6, SPLIT_LNG],
    ];
    return {
        zoneRadius: Q.qZoneRadius('M'),
        stations: [{ id: 's1', name: 'Mitte', lat: 52.5, lng: 13.4, lines: ['U1'], spread: 0 }],
        places: {
            museum: pointSet([
                site('m1', 'Museum West', 52.5, 13.35),
                site('m2', 'Museum Ost', 52.5, 13.45),
                site('m3', 'Museum Nord', 52.55, 13.4),
            ]),
            zoo: pointSet([site('z1', 'Zoo', 52.45, 13.38)]),
            airport: pointSet([]),
            water: { lines: [river], index: geoLineIndex([river]), areas: null },
        },
        admin: {
            2: {
                divisions: [
                    division('r1', 'Westend', box(13.3, SPLIT_LNG)),
                    division('r2', 'Ostend', box(SPLIT_LNG, 13.5)),
                ],
                lines: [border],
                index: geoLineIndex([border]),
            },
        },
        adminLevels: { 0: 2, 1: null, 2: 9, 3: undefined, 4: null },
        transit: null,
    };
}

const row = (rows, key) => rows.find((r) => r.def.key === key);

test('the facts of a spot: nearest places, distances to lines and borders, divisions', () => {
    const world = makeWorld();
    const at = [52.51, 13.44];
    const facts = H.hfFacts(world, 'M', at);

    // one row for every kind of place the questions know, in their order
    assert.deepEqual(
        facts.places.map((r) => r.def.place),
        Q.Q_PLACE_KEYS.filter((kind) => !Q.Q_PLACES[kind].lines).sort(
            (a, b) =>
                Q.Q_LIST.findIndex((d) => d.key === 'measuring:' + a) -
                Q.Q_LIST.findIndex((d) => d.key === 'measuring:' + b),
        ),
    );
    assert.deepEqual(
        facts.lines.map((r) => r.def.name),
        ['hsr', 'border0', 'border1', 'border2', 'water', 'coast'],
    );
    assert.deepEqual(
        facts.divisions.map((r) => r.def.level),
        [1, 2, 3, 4],
    );

    const museum = row(facts.places, 'measuring:museum').ref;
    assert.equal(museum.ok, true);
    assert.equal(museum.site.name, 'Museum Ost');
    assert.ok(Math.abs(museum.d - geoDist(...at, 52.5, 13.45)) < 0.001);
    assert.equal(row(facts.places, 'measuring:zoo').ref.site.name, 'Zoo');
    // nothing of the kind on the map / the data is not there
    assert.deepEqual(row(facts.places, 'measuring:airport').ref, { ok: false, why: 'nothing' });
    assert.deepEqual(row(facts.places, 'measuring:park').ref, { ok: false, why: 'nodata' });

    const water = row(facts.lines, 'measuring:water').ref;
    assert.ok(Math.abs(water.d - geoDist(...at, 52.5, 13.44)) < 2, String(water.d));
    const border = row(facts.lines, 'measuring:border2').ref;
    assert.ok(Math.abs(border.d - geoDist(...at, 52.51, SPLIT_LNG)) < 2, String(border.d));
    // a division the map does not have, one that is not known yet
    assert.deepEqual(row(facts.lines, 'measuring:border1').ref, { ok: false, why: 'nothing' });
    assert.deepEqual(row(facts.lines, 'measuring:coast').ref, { ok: false, why: 'nodata' });

    assert.equal(row(facts.divisions, 'matching:adm2').ref.area.name, 'Ostend');
    assert.deepEqual(row(facts.divisions, 'matching:adm1').ref, { ok: false, why: 'nothing' });
    assert.deepEqual(row(facts.divisions, 'matching:adm3').ref, { ok: false, why: 'nodata' });
    assert.equal(H.hfFacts(world, 'M', [52.51, 13.36]).divisions[1].ref.area.name, 'Westend');
});

test('without a position there are rows, and nothing in them', () => {
    const facts = H.hfFacts(makeWorld(), 'S', null);
    assert.equal(facts.places.length, 13);
    assert.deepEqual(row(facts.places, 'measuring:museum').ref, { ok: false, why: 'input' });
    assert.deepEqual(row(facts.lines, 'measuring:water').ref, { ok: false, why: 'input' });
    assert.deepEqual(row(facts.divisions, 'matching:adm2').ref, { ok: false, why: 'input' });
    // (what the map does not have is said even then)
    assert.deepEqual(row(facts.places, 'measuring:airport').ref, { ok: false, why: 'nothing' });
});

test('a hider who answers by their facts gives the answer the seekers expect', () => {
    const world = makeWorld();
    let state = 7;
    const rand = () => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return state / 2147483648;
    };
    const point = () => [52.42 + rand() * 0.16, 13.31 + rand() * 0.18];
    let checked = 0;
    for (let i = 0; i < 200; i++) {
        const seekers = point();
        const hider = point();
        const facts = H.hfFacts(world, 'M', hider);
        const mine = (key) =>
            [...facts.places, ...facts.lines, ...facts.divisions].find((r) => r.def.key === key)
                .ref;
        const truth = (key) => E.qeAnswerAt({ k: key, at: seekers }, world, hider[0], hider[1]);
        const theirs = (key) => E.qeSeekerRef({ k: key, at: seekers }, world);

        // "Is your nearest museum the same as mine?" – by name
        assert.equal(
            mine('measuring:museum').site === theirs('matching:museum').site ? 'yes' : 'no',
            truth('matching:museum'),
        );
        // "Are you closer to or further from …?" – by the two distances
        for (const key of ['measuring:museum', 'measuring:water', 'measuring:border2']) {
            assert.equal(mine(key).d < theirs(key).d ? 'closer' : 'further', truth(key), key);
        }
        // "Are we in the same division?" – by name
        assert.equal(
            mine('matching:adm2').area === theirs('matching:adm2').area ? 'yes' : 'no',
            truth('matching:adm2'),
        );
        checked++;
    }
    assert.equal(checked, 200);
});

test('the nearest places of a kind, nearest first', () => {
    const world = makeWorld();
    const list = H.hfNearest(world.places.museum, [52.51, 13.44], 2);
    assert.deepEqual(
        list.map((entry) => entry.site.name),
        ['Museum Ost', 'Museum Nord'],
    );
    assert.ok(list[0].d < list[1].d);
    assert.equal(H.hfNearest(world.places.museum, [52.51, 13.44], 10).length, 3);
    // the tentacle question: the nearest of those the seekers listed is the
    // first of them in this list
    const listed = ['Museum West', 'Museum Nord'];
    const all = H.hfNearest(world.places.museum, [52.51, 13.44], 10);
    assert.equal(all.find((entry) => listed.includes(entry.site.name)).site.name, 'Museum Nord');
    // lines have no list, and neither has what is not loaded
    assert.deepEqual(H.hfNearest(world.places.water, [52.51, 13.44], 5), []);
    assert.deepEqual(H.hfNearest(undefined, [52.51, 13.44], 5), []);
});

test('the hiding zone is the plain radius of the rules around the station', () => {
    const world = makeWorld();
    const station = world.stations[0];
    const radius = 0.25 * Q.Q_MILE;
    const at = (metres) => geoDest(station.lat, station.lng, 70, metres);

    const centre = H.hfZone(station, [station.lat, station.lng], radius);
    assert.deepEqual(centre, { d: 0, radius, inside: true });
    assert.equal(H.hfZone(station, at(radius - 1), radius).inside, true);
    const outside = H.hfZone(station, at(radius + 1), radius);
    assert.equal(outside.inside, false);
    assert.ok(Math.abs(outside.d - radius - 1) < 0.01);
    // … not the bigger one the seekers' side allows for
    assert.ok(E.qeZoneRadius(world, station) > radius + 20);
    assert.equal(H.hfZone(station, at(radius + 20), radius).inside, false);

    // a large game has half a mile
    const large = Q.qZoneRadius('L');
    assert.equal(H.hfZone(station, at(radius + 20), large).inside, true);
    assert.equal(H.hfZone(station, at(805), large).inside, false);
});

test('a curse makes the zone of the hider another size', () => {
    const station = makeWorld().stations[0];
    const radius = Q.qZoneRadius('M');
    const at = (metres) => geoDest(station.lat, station.lng, 200, metres);
    const zone = (curses, metres) =>
        H.hfZone(station, at(metres), radius * Q.qZoneFactor(curses)).inside;

    assert.equal(Q.qZoneFactor([]), 1);
    assert.equal(Q.qZoneFactor(undefined), 1);
    assert.equal(Q.qZoneFactor(['tiny']), 0.5);
    assert.equal(Q.qZoneFactor(['prosperous']), 1.5);
    assert.equal(Q.qZoneFactor(['prosperous', 'tiny']), 0.75);
    // (what is not a curse of the zone changes nothing; none counts twice)
    assert.equal(Q.qZoneFactor(['radar:3', 'tiny', 'tiny']), 0.5);
    assert.deepEqual(Q.qZoneCurses(['prosperous', 'x', 'tiny']), ['tiny', 'prosperous']);

    // Tiny Home: half as far – 201 m of the 402
    assert.equal(zone([], 300), true);
    assert.equal(zone(['tiny'], 300), false);
    assert.equal(zone(['tiny'], 200), true);
    // Prosperous Home: half as far again – 603 m
    assert.equal(zone([], 500), false);
    assert.equal(zone(['prosperous'], 500), true);
    assert.equal(zone(['prosperous'], 610), false);

    // For the seekers a station stays possible by the biggest zone there was:
    // a smaller one was the full one before
    assert.equal(Q.qZoneReachFactor([]), 1);
    assert.equal(Q.qZoneReachFactor(['tiny']), 1);
    assert.equal(Q.qZoneReachFactor(['prosperous']), 1.5);
    assert.equal(Q.qZoneReachFactor(['tiny', 'prosperous']), 1.5);
});

test('the stations whose hiding zone a spot is in, nearest first', () => {
    const radius = Q.qZoneRadius('M');
    const origin = [52.5, 13.4];
    const station = (id, bearing, metres) => {
        const [lat, lng] = geoDest(origin[0], origin[1], bearing, metres);
        return { id, name: id, lat, lng };
    };
    const stations = [
        station('far', 0, 2000),
        station('second', 90, 300),
        station('edge', 180, radius - 1),
        station('first', 270, 50),
        station('out', 45, radius + 1),
    ];
    const here = H.hfZonesAt(stations, origin, radius);
    assert.deepEqual(
        here.map((hit) => hit.station.id),
        ['first', 'second', 'edge'],
    );
    assert.ok(Math.abs(here[0].d - 50) < 0.5);
    // every one of them is a zone the spot is in, by the rule for one station
    for (const { station: s, d } of here) {
        assert.deepEqual(H.hfZone(s, origin, radius), { d, radius, inside: true });
    }
    // half a mile in a large game: the ones further out as well
    assert.deepEqual(
        H.hfZonesAt(stations, origin, Q.qZoneRadius('L')).map((hit) => hit.station.id),
        ['first', 'second', 'edge', 'out'],
    );
    assert.deepEqual(H.hfZonesAt(stations, [52.6, 13.6], radius), []);
    assert.deepEqual(H.hfZonesAt([], origin, radius), []);
});

test('coordinates are read out of whatever is pasted', () => {
    const parse = H.hfParsePoints;
    assert.deepEqual(parse('52.51000, 13.42000'), [[52.51, 13.42]]);
    // the question as the seekers' phone copies it
    assert.deepEqual(parse('Are you within 3 mi (4.83 km) of me?\n52.51000, 13.42000'), [
        [52.51, 13.42],
    ]);
    assert.deepEqual(
        parse(
            "I've just travelled at least ½ mi (805 m). Am I hotter or colder?\n52.50000, 13.40000 → 52.50000, 13.42000",
        ),
        [
            [52.5, 13.4],
            [52.5, 13.42],
        ],
    );
    // what maps apps hand out
    assert.deepEqual(parse('52.520008,13.404954'), [[52.520008, 13.404954]]);
    assert.deepEqual(parse('https://maps.example/@52.520008,13.404954,17z'), [
        [52.520008, 13.404954],
    ]);
    assert.deepEqual(parse('52.5200° N, 13.4050° E'), [[52.52, 13.405]]);
    assert.deepEqual(parse('33.8688° S 151.2093° E'), [[-33.8688, 151.2093]]);
    assert.deepEqual(parse('40.7128 n; 74.0060 w'), [[40.7128, -74.006]]);
    assert.deepEqual(parse('-33.86880, 151.20930'), [[-33.8688, 151.2093]]);
    assert.deepEqual(parse('52.5213891234, 13.4132671234'), [[52.521389, 13.413267]]);

    // not places
    for (const text of [
        '',
        null,
        'Are you within 3 mi (4.83 km) of me?',
        'I am 1.25 km from the nearest one (Museum Ost).',
        'Of all the museums within 1 mi (1.61 km) of me, which are you closest to?',
        '52, 13',
        '52.5, 13.4', // one decimal: a distance, a version number
        '91.00, 13.40',
        '52.50, 181.00',
        '1.2.3.4',
    ]) {
        assert.deepEqual(parse(text), [], String(text));
    }
});
