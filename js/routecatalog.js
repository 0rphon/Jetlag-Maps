'use strict';

// ── All rail lines of a city ──────────────────────────────────────────────────
// One Overpass query lists every rail route relation inside the city (tags
// only, no geometry); parseRouteCatalog() turns the answer into groups for the
// pick list in the sidebar (routepicker.js). Pure functions, also used by the
// Node tests.

// Route kinds that are listed. Buses are left out on purpose – a city has
// hundreds of them; they stay available through the line number field.
const CATALOG_ROUTE_TYPES = ['subway', 'light_rail', 'tram', 'monorail', 'train'];

// Every route kind a line of the map can be (busroutes.js draws these)
const TRANSIT_ROUTE_TYPES = [...CATALOG_ROUTE_TYPES, 'bus', 'trolleybus', 'ferry'];

// ── A line of the map: its kind and its number ────────────────────────────────
// Stored as '<route type>:<ref>' – 'tram:PH' – because a number alone does not
// tell one line from another: in San Francisco "PH" is both the Powell/Hyde
// cable car (route=tram) and a shuttle bus in the Presidio (route=bus).
// Maps saved before the kind was stored hold the bare number ('PH'); such a
// line is every rail route with that number – the pick list only ever offered
// rail lines – or, if there is none, every route with it (a typed bus number).
const lineKey = (type, ref) => `${type}:${ref}`;

// → { type, ref }; type null for a bare number
function lineKeyParse(key) {
    const at = key.indexOf(':');
    const type = at > 0 ? key.slice(0, at) : '';
    return TRANSIT_ROUTE_TYPES.includes(type)
        ? { type, ref: key.slice(at + 1) }
        : { type: null, ref: key };
}

// Does `wanted` name the line `key`? A bare number (from a map or an answer
// of the time before kinds) names every line with that number.
function lineIs(key, wanted) {
    if (key === wanted) return true;
    const asked = lineKeyParse(wanted);
    return !asked.type && lineKeyParse(key).ref === asked.ref;
}

// The route relations of an Overpass answer that make up the line `key`
function lineRelations(key, relations) {
    const { type } = lineKeyParse(key);
    if (type) return relations.filter((rel) => rel.tags?.route === type);
    const rail = relations.filter((rel) => CATALOG_ROUTE_TYPES.includes(rel.tags?.route));
    return rail.length ? rail : relations;
}

// The kinds of line among some route relations → [{ type, name }], rail first,
// with the name of the first relation of each kind
function lineKinds(relations) {
    const kinds = new Map();
    for (const rel of relations) {
        const type = rel.tags?.route;
        if (!TRANSIT_ROUTE_TYPES.includes(type) || kinds.has(type)) continue;
        kinds.set(type, { type, name: rel.tags?.name ?? '' });
    }
    return TRANSIT_ROUTE_TYPES.filter((type) => kinds.has(type)).map((type) => kinds.get(type));
}

// route=train relations whose service=* is one of these are long-distance
const CATALOG_LONG_DISTANCE = new Set([
    'long_distance',
    'high_speed',
    'international',
    'national',
    'night',
    'car',
    'car_shuttle',
]);

// Groups in display order
const CATALOG_KINDS = ['subway', 'light_rail', 'tram', 'monorail', 'train', 'train_long'];

// city: { osm_type, osm_id, bbox: [south, north, west, east] } (see city.js)
function routeCatalogQuery(city) {
    const filter = `["type"="route"]["route"~"^(${CATALOG_ROUTE_TYPES.join('|')})$"]`;
    const id = Number(city.osm_id);
    if (city.osm_type === 'relation' && Number.isSafeInteger(id) && id > 0) {
        // Exactly the city: Overpass names the area of relation N 3600000000 + N
        return `[out:json][timeout:90];
area(${3600000000 + id})->.city;
rel${filter}(area.city);
out tags;`;
    }
    // A place without a boundary relation: everything in its bounding box
    const [south, north, west, east] = city.bbox;
    return `[out:json][timeout:90];
rel${filter}(${south},${west},${north},${east});
out tags;`;
}

// Overpass answer → [{ kind, lines: [{ key, ref, name, variants }] }]
// One entry per line number and route type (the directions and branches of a
// line are separate relations), sorted naturally: U2 before U10.
function parseRouteCatalog(data) {
    const lines = new Map(); // route type + ref → line
    for (const el of data?.elements ?? []) {
        if (el.type !== 'relation') continue;
        const tags = el.tags ?? {};
        const ref = String(tags.ref ?? '').trim();
        if (!ref || !CATALOG_ROUTE_TYPES.includes(tags.route)) continue;
        if (tags.state === 'proposed') continue;

        const key = `${tags.route}\n${ref}`;
        let line = lines.get(key);
        if (!line) {
            line = { ref, route: tags.route, name: '', variants: 0, longDistance: true };
            lines.set(key, line);
        }
        line.variants++;
        line.name ||= catalogLineName(tags);
        // A line counts as long-distance only if every variant says so
        line.longDistance &&= CATALOG_LONG_DISTANCE.has(tags.service);
    }

    const byKind = new Map(CATALOG_KINDS.map((kind) => [kind, []]));
    for (const line of lines.values()) {
        const kind = line.route === 'train' && line.longDistance ? 'train_long' : line.route;
        byKind.get(kind).push({
            key: lineKey(line.route, line.ref),
            ref: line.ref,
            name: line.name,
            variants: line.variants,
        });
    }

    const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
    return CATALOG_KINDS.filter((kind) => byKind.get(kind).length).map((kind) => ({
        kind,
        lines: byKind.get(kind).sort((a, b) => collator.compare(a.ref, b.ref)),
    }));
}

// Text for the tooltip of a line: its two ends, or the relation's name
function catalogLineName(tags) {
    if (tags.from && tags.to) return `${tags.from} – ${tags.to}`;
    return tags.name ?? '';
}

if (typeof module !== 'undefined') {
    module.exports = {
        CATALOG_ROUTE_TYPES,
        TRANSIT_ROUTE_TYPES,
        routeCatalogQuery,
        parseRouteCatalog,
        lineKey,
        lineKeyParse,
        lineIs,
        lineRelations,
        lineKinds,
    };
}
