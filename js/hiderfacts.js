'use strict';

// ── What the map says about where a hider stands ──────────────────────────────
// Pure logic (no DOM, no network) – also loaded by the Node unit tests.
//
// The hider answers every question from where they are. What they need to
// know for that is what the seekers' side of a question is for the seekers
// (qeSeekerRef in qengine.js) – the nearest museum, the division they are in,
// the distance to a border – only for the hider's own spot. So that is what is
// asked here: the hider's facts and the seekers' side of a question come from
// the same code and the same map data, and agree.
//
// Facts about one spot, nothing else: none of this says where an answer would
// be another one.

/* global geoDist, qAvailable, qeSeekerRef, Q_PLACES */
if (typeof module !== 'undefined') {
    Object.assign(
        globalThis,
        require('./geo.js'),
        require('./questions.js'),
        require('./qengine.js'),
    );
}

// Everything the questions of a game of this size compare, for one spot.
// at: [lat, lng], or null while the hider's position is not known.
// → { places, lines, divisions } – lists of { def, ref }
//     def  the question the row belongs to (questions.js)
//     ref  what qeSeekerRef says for the spot:
//          places     ref.site (the nearest one), ref.d
//          lines      ref.d – borders, coast, waters, high-speed lines
//          divisions  ref.area
//          or { ok: false, why } – 'input': no position, 'nodata': the map
//          data is not loaded, 'nothing': there is none on this map
function hfFacts(world, size, at) {
    const facts = { places: [], lines: [], divisions: [] };
    for (const def of qAvailable(size)) {
        let group = null;
        if (def.type === 'admin') group = 'divisions';
        else if (def.type === 'border') group = 'lines';
        // (every kind of place has its "closer or further" question)
        else if (def.type === 'dist') group = Q_PLACES[def.place].lines ? 'lines' : 'places';
        if (!group) continue;
        const record = at ? { k: def.key, at } : { k: def.key };
        facts[group].push({ def, ref: qeSeekerRef(record, world) });
    }
    return facts;
}

// The places of a kind around a spot, nearest first → [{ site, d }]
// set: a data set of points (qdata.js)
function hfNearest(set, at, count) {
    if (!set?.sites) return [];
    return set.sites
        .map((site) => ({ site, d: geoDist(at[0], at[1], site.lat, site.lng) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, count);
}

// The hider and the hiding zone of their station → { d, radius, inside }
// By the letter of the rules: the plain radius around the station's place on
// the map. (The seekers' side takes a zone a little bigger, so that it never
// rules a station out by a hair – qeZoneRadius.)
// radius: how far the zone reaches – the game's, or what a curse made of it
function hfZone(station, at, radius) {
    const d = geoDist(at[0], at[1], station.lat, station.lng);
    return { d, radius, inside: d <= radius };
}

// The stations whose hiding zone a spot is in, nearest first → [{ station, d }]
// Zones overlap where stations are close: a hider can stand in several, and
// only one of them is theirs – which one, the rules leave to the hider.
function hfZonesAt(stations, at, radius) {
    return stations
        .map((station) => ({ station, d: geoDist(at[0], at[1], station.lat, station.lng) }))
        .filter(({ d }) => d <= radius)
        .sort((a, b) => a.d - b.d);
}

// The coordinates in a text – the question the seekers sent, a position
// shared from a maps app – in the order they appear → [[lat, lng], …]
//   "52.51000, 13.42000"   "52.5100° N, 13.4200° E"   "…/@52.51,13.42,15z"
// Only numbers with decimals count: "within 3 mi (4.83 km)" is not a place.
const HF_POINT_RE =
    /(-?\d{1,3}\.\d{2,})\s*°?\s*([NS])?\s*[,;\s]\s*(-?\d{1,3}\.\d{2,})\s*°?\s*([EW])?(?![\d.])/gi;

function hfParsePoints(text) {
    const points = [];
    for (const m of String(text ?? '').matchAll(HF_POINT_RE)) {
        let lat = Number(m[1]);
        let lng = Number(m[3]);
        if (m[2]?.toUpperCase() === 'S') lat = -Math.abs(lat);
        if (m[4]?.toUpperCase() === 'W') lng = -Math.abs(lng);
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
        points.push([+lat.toFixed(6), +lng.toFixed(6)]);
    }
    return points;
}

if (typeof module !== 'undefined') {
    module.exports = { hfFacts, hfNearest, hfZone, hfZonesAt, hfParsePoints };
}
