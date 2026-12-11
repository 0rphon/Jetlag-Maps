'use strict';

// ── Game zone ─────────────────────────────────────────────────────────────────
// Defines which places are allowed hiding areas at all (e.g. Oldenburg,
// Wahnbek and Metjendorf – everything else is off-limits by the house rules).
//
// Each entry is geocoded via Nominatim with polygon_geojson=1:
//   – if OSM has a boundary polygon for the place, that polygon is used
//   – small villages often have no boundary in OSM; they get a circle with
//     the radius from the sidebar input instead
// Everything outside the union of all areas is dimmed with a mask polygon.
// gameZoneContains() lets the checkers ignore POIs outside the zone.

// id → { id, spec, feature, shape, name, fullName, kind, radiusKm, osmKey,
//        failed, loading }
// shape is the feature prepared for painting (gzShape), null without one.
// spec is the compact string the saved map state stores for the area:
//   o:R62422                 OSM boundary (type letter + id), polygon re-fetched
//   c:lat,lng,km,name        circle around a place without a boundary
//   d:lat,lng;lat,lng;…      hand-drawn polygon
// A boundary whose lookup failed stays in the list as `failed` (no feature) so
// it is not lost from the saved state; it can be retried with ↻.
let gzItems = {};
let gzCounter = 0;
let gzDrawCounter = 0; // numbers the areas drawn by hand (gzdraw.js)
let gzOsmKeys = new Set();
// Fast point test over all allowed areas (zoneindex.js), rebuilt on every change
let gzIndex = buildZoneIndex([]);

function gzReadyItems() {
    return Object.values(gzItems).filter((i) => i.feature);
}

function gameZoneActive() {
    return !gzIndex.empty;
}

// True when the point is inside any allowed area – or when no zone is set,
// so tools behave as before until the player defines one.
function gameZoneContains(lat, lng) {
    return gzIndex.empty || gzIndex.contains(lat, lng);
}

// ── The set of allowed areas changed ──────────────────────────────────────────
// Every path that adds, fills in or removes an area ends here.
function gzRedrawMask() {
    const features = gzReadyItems().map((i) => i.feature);
    gzIndex = buildZoneIndex(features);
    _gzAreaKm2 = null;
    baseCanvas.redraw();
    // Transit lines are grey outside the play area (busroutes.js)
    busRoutesZoneChanged();
    // … and places outside it do not exist for the questions (qdata.js)
    qDataAreaChanged();
}

// ── Painting: everything outside the play area is shaded, every area outlined ─
// On a canvas (mapcanvas.js) – a city boundary has thousands of corners. The
// shading itself is done together with that of the questions (qpaint.js).
const GZ_OUTLINE = { color: '#3fb950', weight: 3, opacity: 0.9 };

// The rings of an area's feature as world paths: { outer, all, bounds }.
// outer: the outer ring of each polygon, all running the same way round –
//        enclaves inside an allowed area stay allowed, and overlapping areas
//        add up instead of cancelling each other out
// all:   every ring, for the outline
function gzShape(feature) {
    const geom = feature.geometry;
    const polygons = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    const toLatLng = (ring) => ring.map(([lng, lat]) => [lat, lng]);
    const rings = polygons.flatMap((polygon) => polygon.map(toLatLng));
    return {
        outer: polygons.map((polygon) => worldRing(toLatLng(polygon[0]))),
        all: rings.map(worldPath),
        bounds: pathsBounds(rings),
    };
}

// Onto `ctx` (a mask, see qpaint.js): everything that is NOT play area, solid
function gzMaskOutside(ctx, view) {
    const items = gzReadyItems();
    if (!items.length) return;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillRect(0, 0, view.width, view.height); // in the caller's colour
    // … and the allowed areas wiped clear again, all in one go
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    for (const item of items) canvasTraceRings(ctx, view, item.shape.outer);
    ctx.fill('nonzero');
    ctx.globalCompositeOperation = 'source-over';
}

function gzPaintOutline(ctx, view) {
    for (const item of gzReadyItems()) {
        canvasPaintPaths(ctx, view, item.shape.all, {
            ...GZ_OUTLINE,
            dash: item.kind === 'circle' ? [6, 5] : null,
        });
    }
}

// The box around the whole play area: [south, west, north, east], or null
function gzBounds() {
    const bounds = L.latLngBounds([]);
    for (const item of gzReadyItems()) bounds.extend(item.shape.bounds);
    if (!bounds.isValid()) return null;
    return [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()];
}

// How big the play area is, in km² – 0 without one. Worked out when it is
// asked for, and kept until the areas change.
let _gzAreaKm2 = null;
function gzAreaKm2() {
    if (_gzAreaKm2 === null) {
        const bounds = gzIndex.empty ? null : gzBounds();
        _gzAreaKm2 = bounds ? zoneAreaKm2(gzIndex.contains, bounds) : 0;
    }
    return _gzAreaKm2;
}

function gzFitZone() {
    const bounds = L.latLngBounds([]);
    for (const item of gzReadyItems()) bounds.extend(item.shape.bounds);
    if (bounds.isValid()) map.fitBounds(bounds.pad(0.05), { animate: false });
}

const GZ_OSM_LETTER = { relation: 'R', way: 'W', node: 'N' };

// ── Create an area entry + its outline on the map ─────────────────────────────
// def: { spec, name, fullName, kind, radiusKm?, osmKey, feature }
// With feature = null the entry starts as a placeholder (see gzLoadBoundary).
function gzCreateItem(def) {
    const id = ++gzCounter;
    const item = { id, shape: null, failed: false, loading: false, ...def };
    gzItems[id] = item;
    gzOsmKeys.add(item.osmKey);
    gzDrawItem(item);
    return item;
}

function gzDrawItem(item) {
    item.shape = item.feature ? gzShape(item.feature) : null;
    gzRenderEntry(item);
    gzRedrawMask();
}

// ── Add an allowed area ───────────────────────────────────────────────────────
async function addGameZoneArea() {
    const input = document.getElementById('gzInput');
    const query = input.value.trim();
    if (!query) return;

    setStatus(t('status_searching'), 'loading');

    try {
        const params = {
            q: query,
            format: 'json',
            limit: 5,
            polygon_geojson: 1,
        };
        // Bias (not restrict) the search towards the current city, so
        // "Wahnbek" finds the village next to Oldenburg, not one elsewhere.
        if (currentCity) {
            const bb = currentCity.bbox;
            params.viewbox = `${bb[2]},${bb[1]},${bb[3]},${bb[0]}`;
        }
        const data = await nominatimFetch('search', params);

        if (!Array.isArray(data) || data.length === 0) {
            setStatus(t('gz_not_found'), 'error');
            return;
        }

        const isPoly = (r) => ['Polygon', 'MultiPolygon'].includes(r.geojson?.type);
        const best = data.find(isPoly) ?? data[0];

        const osmKey = `${best.osm_type}/${best.osm_id}`;
        if (gzOsmKeys.has(osmKey)) {
            setStatus(t('gz_duplicate'), 'error');
            return;
        }

        const name = best.display_name.split(',')[0].trim();
        let item;
        if (isPoly(best) && GZ_OSM_LETTER[best.osm_type]) {
            item = gzCreateItem({
                spec: `o:${GZ_OSM_LETTER[best.osm_type]}${best.osm_id}`,
                name,
                fullName: best.display_name,
                kind: 'boundary',
                osmKey,
                feature: turf.feature(best.geojson),
            });
        } else {
            let radiusKm = parseFloat(document.getElementById('gzRadius').value);
            if (!(radiusKm > 0)) radiusKm = 2;
            item = gzAddCircle(parseFloat(best.lat), parseFloat(best.lon), radiusKm, name, osmKey);
        }

        gzFitZone();
        input.value = '';
        setStatus(tf('status_gz_added', item.name), 'ok');
        updatePermalink();
    } catch (e) {
        setStatus(tf('status_err', e.message), 'error');
    }
}

function gzAddCircle(lat, lng, radiusKm, name, osmKey) {
    const spec = `c:${lat.toFixed(5)},${lng.toFixed(5)},${radiusKm},${name}`;
    return gzCreateItem({
        spec,
        name,
        fullName: name,
        kind: 'circle',
        radiusKm,
        osmKey: osmKey ?? spec,
        feature: turf.circle([lng, lat], radiusKm, { steps: 64, units: 'kilometers' }),
    });
}

// A hand-drawn area. points: its corners, [[lat, lng], …] (at least three)
function gzDrawnDef(points) {
    const ring = points.map(([lat, lng]) => [lng, lat]);
    ring.push(ring[0]);
    const spec = 'd:' + points.map(([lat, lng]) => `${lat.toFixed(5)},${lng.toFixed(5)}`).join(';');
    return { spec, osmKey: spec, feature: turf.polygon([ring]) };
}

// The corners of a hand-drawn area, from its spec
function gzDrawnPoints(spec) {
    return spec
        .slice(2)
        .split(';')
        .map((pair) => pair.split(',').map(parseFloat))
        .filter(([lat, lng]) => !isNaN(lat) && !isNaN(lng));
}

function gzAddDrawn(points) {
    const name = tf('gz_drawn_name', ++gzDrawCounter);
    return gzCreateItem({ name, fullName: name, kind: 'drawn', ...gzDrawnDef(points) });
}

// Other corners for an area that is there already (gzdraw.js)
function gzChangeDrawn(item, points) {
    gzOsmKeys.delete(item.osmKey);
    Object.assign(item, gzDrawnDef(points));
    gzOsmKeys.add(item.osmKey);
    gzDrawItem(item);
}

// ── OSM boundary by id (restoring a saved map) ────────────────────────────────
// The entry already exists as a placeholder and is filled in when Nominatim
// answers, so the saved state is complete even while (or if) the lookup fails.
// The lookup behind an 'o:R62422' spec – also what prefetch.js asks for
function gzLookupParams(spec) {
    return { osm_ids: spec.slice(2), format: 'json', polygon_geojson: 1 };
}

async function gzLoadBoundary(item) {
    item.failed = false;
    item.loading = true;
    gzRenderEntry(item);
    try {
        const data = await nominatimFetch('lookup', gzLookupParams(item.spec));
        if (gzItems[item.id] !== item) return; // removed while loading
        const hit = Array.isArray(data) ? data[0] : null;
        if (!hit || !['Polygon', 'MultiPolygon'].includes(hit.geojson?.type)) {
            throw new Error(t('err_no_geojson'));
        }
        item.feature = turf.feature(hit.geojson);
        item.name = hit.display_name.split(',')[0].trim();
        item.fullName = hit.display_name;
    } catch (e) {
        if (gzItems[item.id] !== item) return;
        item.failed = true;
        item.fullName = e.message;
        revealSection(document.getElementById('gz-' + item.id));
        setStatus(t('status_gz_failed'), 'error');
    }
    item.loading = false;
    gzDrawItem(item);
}

// ── Sidebar list entry (created once, re-rendered when the item changes) ──────
function gzRenderEntry(item) {
    const list = document.getElementById('gzList');
    let el = document.getElementById('gz-' + item.id);
    if (!el) {
        el = document.createElement('div');
        el.className = 'item';
        el.id = 'gz-' + item.id;
        list.appendChild(el);
    }

    let kindLabel;
    if (item.loading) kindLabel = t('route_loading');
    else if (item.failed) kindLabel = t('route_failed');
    else if (item.kind === 'boundary') kindLabel = t('gz_boundary');
    else if (item.kind === 'drawn') kindLabel = t('gz_drawn');
    else kindLabel = tf('gz_circle', item.radiusKm);

    el.classList.toggle('route-failed', item.failed);
    el.innerHTML = `
        <div class="dot" style="background:#3fb950;flex-shrink:0"></div>
        <div class="item-text">
            <div>${esc(item.name)}</div>
            <div class="item-sub" title="${esc(item.fullName)}">${kindLabel}</div>
        </div>
        ${
            item.failed
                ? `<button class="ghost" data-act="retry" title="${esc(t('route_retry'))}">↻</button>`
                : ''
        }
        ${
            item.kind === 'drawn'
                ? `<button class="ghost" data-act="edit" title="${esc(t('btn_gz_edit'))}">✏️</button>`
                : ''
        }
        <button class="danger" data-act="remove" title="✕">✕</button>
    `;
    el.querySelector('[data-act="remove"]').addEventListener('click', () =>
        removeGameZoneArea(item.id),
    );
    el.querySelector('[data-act="edit"]')?.addEventListener('click', () => gzDrawStart(item));
    el.querySelector('[data-act="retry"]')?.addEventListener('click', () => gzLoadBoundary(item));
}

// ── Remove ────────────────────────────────────────────────────────────────────
function removeGameZoneArea(id) {
    if (!gzItems[id]) return;
    if (gzDrawEdit === gzItems[id]) gzCancelDraw();
    gzOsmKeys.delete(gzItems[id].osmKey);
    delete gzItems[id];
    document.getElementById('gz-' + id)?.remove();
    gzRedrawMask();
    updatePermalink();
}

function clearGameZone() {
    gzCancelDraw();
    Object.keys(gzItems).forEach((id) => removeGameZoneArea(Number(id)));
}

// ── Saved-state interface (see state.js) ──────────────────────────────────────
function gzSerialise() {
    return Object.values(gzItems)
        .sort((a, b) => a.id - b.id)
        .map((item) => item.spec);
}

function gzRemoveBySpec(spec) {
    const item = Object.values(gzItems).find((i) => i.spec === spec);
    if (item) removeGameZoneArea(item.id);
}

async function gzAddFromSpec(spec) {
    if (Object.values(gzItems).some((i) => i.spec === spec)) return;
    const body = spec.slice(2);

    if (spec.startsWith('o:') && /^[RWN]\d+$/.test(body)) {
        const type = Object.keys(GZ_OSM_LETTER).find((k) => GZ_OSM_LETTER[k] === body[0]);
        const item = gzCreateItem({
            spec,
            name: body,
            fullName: body,
            kind: 'boundary',
            osmKey: `${type}/${body.slice(1)}`,
            feature: null,
        });
        await gzLoadBoundary(item);
    } else if (spec.startsWith('c:')) {
        const [latStr, lngStr, kmStr, ...nameParts] = body.split(',');
        const lat = parseFloat(latStr);
        const lng = parseFloat(lngStr);
        const km = parseFloat(kmStr);
        if (isNaN(lat) || isNaN(lng) || !(km > 0)) return;
        gzAddCircle(lat, lng, km, nameParts.join(','));
    } else if (spec.startsWith('d:')) {
        const points = gzDrawnPoints(spec);
        if (points.length >= 3) gzAddDrawn(points);
    }
}

// Trigger add on Enter in the place field
document.getElementById('gzInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addGameZoneArea();
});
