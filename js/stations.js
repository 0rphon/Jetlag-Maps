'use strict';

// ── The stations of the map ───────────────────────────────────────────────────
// Every hiding zone is centred on a station. The stations of the game are the
// stations of the lines on the map that lie inside the play area – one entry
// where several lines meet (routestops.js) – less those the map maker took
// off the map. During a game each of them is either still possible or ruled
// out, by a question (qgame.js) or by hand.

// [{ id, name, lat, lng, x, y, lines, spread, stops, out, by }]
//   out: ruled out;  by: id of the question that did it, or 'manual'
let stationList = [];
let stationIndex = geoPointIndex([]);
// The station that is being looked at – its hiding zone is drawn (qpaint.js).
// A tap on a station picks it and opens its popup. The popup covers a good
// part of the zone on a phone, so putting the popup away leaves the zone on
// the map; the next tap beside it puts that away as well.
let stationSelected = null;

// Stations taken off the map in the map maker, saved with the map: a stop
// that is no real station, or the stops of a route that only shares the ref
// of a line. 'lat,lng' of each, matched to the nearest station the way the
// stations ruled out by hand are (qgame.js), so that it survives when lines
// are added to the map.
let stationsOff = new Set();
const STATION_OFF_REACH_M = 150;
// The stations that are taken off – no stations of the game; their stops
// (stop.removed) are drawn grey, like those outside the play area
let stationsRemoved = [];
// All stations of the lines, those taken off included
let _stationsAll = geoPointIndex([]);

// The lines or the play area changed. Several changes usually arrive in one
// go (a saved map with forty lines), hence the timer.
let _stationsTimer = null;
function stationsChanged() {
    clearTimeout(_stationsTimer);
    _stationsTimer = setTimeout(stationsRebuild, 30);
}

function stationsRebuild() {
    const drawn = busRoutesDrawn();
    for (const item of drawn) {
        for (const stop of item.stops) {
            stop.station = null;
            stop.removed = null;
        }
    }
    const all = mergeLineStations(
        drawn.map((item) => ({ ref: item.key, stops: item.stopsInside })),
    );
    _stationsAll = geoPointIndex(all);
    const off = new Set([...stationsOff].map(stationOffHit).filter(Boolean));
    stationList = [];
    stationsRemoved = [];
    for (const station of all) {
        station.x = worldX(station.lng);
        station.y = worldY(station.lat);
        station.out = false;
        station.by = null;
        const removed = off.has(station);
        (removed ? stationsRemoved : stationList).push(station);
        for (const stop of station.stops) {
            if (removed) stop.removed = station;
            else stop.station = station;
        }
    }
    stationIndex = geoPointIndex(stationList);
    // A line that lost a station or got one back is cut again (busroutes.js)
    let recut = false;
    for (const item of drawn) {
        if (busRouteRemovedKey(item) === item.cutRemoved) continue;
        busRouteBuildGeom(item);
        recut = true;
    }
    if (recut) busRoutesRedraw();
    if (stationSelected && !stationList.includes(stationSelected)) stationSelect(null);
    qLinesChanged();
}

// ── Stations taken off the map (map maker) ────────────────────────────────────
const stationSpec = (station) => `${station.lat.toFixed(5)},${station.lng.toFixed(5)}`;

// The station an entry of stationsOff stands for, or null
function stationOffHit(spec) {
    const [lat, lng] = spec.split(',').map(Number);
    const hit = _stationsAll.nearest(lat, lng);
    return hit && hit.d <= STATION_OFF_REACH_M ? hit.point : null;
}

function stationSetOff(station, off) {
    if (appMode !== 'maker') return;
    for (const spec of [...stationsOff]) {
        if (stationOffHit(spec) === station) stationsOff.delete(spec);
    }
    if (off) stationsOff.add(stationSpec(station));
    stationsRebuild(); // at once: the popup shows what became of it
    updatePermalink();
}

// From a saved map or a game (state.js)
function stationsApplyOff(list = []) {
    const next = new Set(list);
    if (next.size === stationsOff.size && [...next].every((spec) => stationsOff.has(spec))) return;
    stationsOff = next;
    stationsChanged();
}

const stationName = (station) => station.name || t('route_stop_unnamed');

// The station nearest to a point → { station, d } or null
function stationNearest(lat, lng) {
    const hit = stationIndex.nearest(lat, lng);
    return hit ? { station: hit.point, d: hit.d } : null;
}

// ── A station's popup ─────────────────────────────────────────────────────────
function stationSelect(station) {
    if (stationSelected === station) return;
    stationSelected = station;
    topCanvas.redraw();
}

// The lines of a station, as the players call them (HTML)
const stationLinesText = (station) =>
    station.lines.map((key) => esc(busRouteLabel(key))).join(' · ');

function stationLineChips(station) {
    return busRoutesDrawn()
        .filter((item) => station.lines.includes(item.key))
        .map(
            (line) =>
                `<span class="popup-line"><i style="background:${line.color}"></i>${esc(busRouteLabel(line.key))}</span>`,
        )
        .join('');
}

// Why a station is out, in a few words
function stationVerdictText(station) {
    if (!station.out) return t('st_possible');
    if (station.by === 'manual') return t('st_out_manual');
    const record = qRecord(station.by);
    return record ? tf('st_out_by', qNumber(record), qTitle(record)) : t('st_out');
}

function stationPopupHtml(stop, item) {
    const station = stop.station;
    const name = esc(stop.name || t('route_stop_unnamed'));
    if (stop.removed) return stationRemovedPopupHtml(stop.removed, item);
    if (!station) {
        // a stop outside the play area: not a station of the game
        return `
            <div class="popup-name">${item.icon} ${name}</div>
            <div class="popup-lines">${busRouteLinesAt(stop)
                .map(
                    (line) =>
                        `<span class="popup-line"><i style="background:${line.color}"></i>${esc(busRouteLabel(line.key))}</span>`,
                )
                .join('')}</div>
            ${gameZoneActive() ? `<div class="popup-zone out">${esc(t('popup_out_zone'))}</div>` : ''}
            ${coordsHtml(stop.lat, stop.lng)}`;
    }

    const zone = gameZoneActive()
        ? `<div class="popup-zone in">${esc(t('popup_in_zone'))}</div>`
        : '';
    let game = '';
    if (inGame()) {
        const byHand = station.by === 'manual';
        game = `
            <div class="popup-verdict ${station.out ? 'out' : 'in'}">${esc(stationVerdictText(station))}</div>
            <div class="popup-actions">
                ${
                    !station.out || byHand
                        ? `<button type="button" class="ghost" data-act="st-out" data-id="${esc(station.id)}">${esc(
                              t(byHand ? 'btn_st_back' : 'btn_st_out'),
                          )}</button>`
                        : ''
                }
                <button type="button" class="ghost" data-act="st-here" data-id="${esc(station.id)}">${esc(t('btn_st_here'))}</button>
            </div>`;
    }
    // In the map maker: a stop that is no station of the game goes
    const maker =
        appMode === 'maker'
            ? `<div class="popup-actions">
                <button type="button" class="ghost" data-act="st-remove" data-id="${esc(station.id)}">${esc(t('btn_st_remove'))}</button>
            </div>`
            : '';
    return `
        <div class="popup-name">${item.icon} ${esc(stationName(station))}</div>
        <div class="popup-lines">${stationLineChips(station)}</div>
        ${zone}
        ${game}
        ${maker}
        ${hiderStationButtonHtml(station)}
        <div class="popup-note">${esc(tf('popup_hiding_zone', fmtDist(qZoneRadius(gameSize))))}</div>
        ${coordsHtml(station.lat, station.lng)}`;
}

// A station that was taken off the map: grey, no hiding zone, no game
function stationRemovedPopupHtml(station, item) {
    const back =
        appMode === 'maker'
            ? `<div class="popup-actions">
                <button type="button" class="ghost" data-act="st-restore" data-id="${esc(station.id)}">${esc(t('btn_st_restore'))}</button>
            </div>`
            : '';
    return `
        <div class="popup-name">${item.icon} ${esc(stationName(station))}</div>
        <div class="popup-lines">${stationLineChips(station)}</div>
        <div class="popup-zone out">${esc(t('st_removed'))}</div>
        <div class="popup-note">${esc(t(appMode === 'maker' ? 'st_removed_maker' : 'st_removed_game'))}</div>
        ${back}
        ${coordsHtml(station.lat, station.lng)}`;
}

// Opened by a click on a station dot (busroutes.js) or from the list
function stationOpenPopup(stop, item) {
    const station = stop.station;
    const at = station ? [station.lat, station.lng] : [stop.lat, stop.lng];
    stationSelect(station);
    routePopup.setLatLng(at).setContent(stationPopupHtml(stop, item)).openOn(map);
    routePopup._hsStop = { stop, item };
}

// The open popup shows something that has just changed
function stationPopupRefresh() {
    if (!map.hasLayer(routePopup) || !routePopup._hsStop) return;
    const { stop, item } = routePopup._hsStop;
    if (busRouteItems[item.id] !== item) return map.closePopup(routePopup);
    routePopup.setContent(stationPopupHtml(stop, item));
}

map.on('popupclose', (e) => {
    if (e.popup === routePopup) routePopup._hsStop = null; // the zone stays
});

// A tap on the map. With the station's popup open it only closes the popup
// (Leaflet does that, after this); without, the station is let go of.
map.on('preclick', () => {
    if (!routePopup._hsStop || !map.hasLayer(routePopup)) stationSelect(null);
});

// (also one that was taken off the map – the map maker's list has them)
function stationShow(station) {
    const stop = station.stops[0];
    const item = busRoutesDrawn().find((line) => line.stops.includes(stop));
    if (!item) return;
    closeSheetForMap();
    map.setView([station.lat, station.lng], Math.max(map.getZoom(), 15), { animate: false });
    stationOpenPopup(stop, item);
}

// Buttons in the popup
document.addEventListener('click', (e) => {
    const button = e.target.closest?.('[data-act^="st-"]');
    if (!button) return;
    const station = [...stationList, ...stationsRemoved].find((s) => s.id === button.dataset.id);
    if (!station) return;
    if (button.dataset.act === 'st-remove' || button.dataset.act === 'st-restore') {
        stationSetOff(station, button.dataset.act === 'st-remove');
    } else if (button.dataset.act === 'st-out') {
        if (!stationList.includes(station)) return;
        qSetOut(station, station.by !== 'manual');
    } else if (button.dataset.act === 'st-here') {
        if (!stationList.includes(station)) return;
        map.closePopup();
        stationSelect(null);
        qSetPin(station.lat, station.lng, stationName(station));
    } else if (button.dataset.act === 'st-show') {
        stationShow(station);
    }
});

// ── The "Stations" page ───────────────────────────────────────────────────────
let stationFilter = 'in'; // 'in' | 'out' | 'all' – only during a game
// More rows than this are not listed at once (a bus network has thousands)
const STATIONS_LIST_MAX = 300;

function stationsRender() {
    // On the map itself: how many are left
    const chip = document.getElementById('chipStations');
    chip.textContent = `🚉 ${qVerdict.count} / ${stationList.length}`;
    chip.title = tf('st_summary_game', qVerdict.count, stationList.length);
    // Nothing fits all the answers: one of them is wrong
    const noneLeft = inGame() && stationList.length > 0 && qVerdict.count === 0;
    chip.classList.toggle('alarm', noneLeft);
    stationPopupRefresh();
    if (sheetTab !== 'stations') return;

    const game = inGame();
    const summary = document.getElementById('stSummary');
    if (!stationList.length) {
        summary.innerHTML = `<p class="hint">${esc(t('st_none'))}</p>`;
    } else if (game) {
        summary.innerHTML = `<div class="big-number"><b>${qVerdict.count}</b> ${esc(
            tf('st_summary_of', stationList.length),
        )}</div>${noneLeft ? `<p class="hud-note failed">${esc(t('st_none_left'))} ${esc(t('st_none_left_hint'))}</p>` : ''}`;
    } else {
        summary.innerHTML = `<div class="big-number"><b>${stationList.length}</b> ${esc(t('st_summary_map'))}</div>${
            appMode === 'maker' ? `<p class="hint">${esc(t('st_remove_hint'))}</p>` : ''
        }`;
    }

    document.querySelectorAll('#stFilter button').forEach((b) => {
        b.classList.toggle('active', b.dataset.filter === stationFilter);
    });
    const needle = document.getElementById('stSearch').value.trim().toLowerCase();
    const filter = game ? stationFilter : 'all';
    const found = (s) =>
        !needle ||
        stationName(s).toLowerCase().includes(needle) ||
        s.lines.some((key) => lineKeyParse(key).ref.toLowerCase() === needle);
    const rows = stationList.filter(
        (s) => (filter === 'all' || (filter === 'out') === s.out) && found(s),
    );
    // In the map maker the stations taken off the map follow, to be put back
    const removed = appMode === 'maker' ? stationsRemoved.filter(found) : [];
    const shown = rows.slice(0, STATIONS_LIST_MAX);
    const list = document.getElementById('stList');
    list.innerHTML =
        shown
            .map(
                (s) => `
            <button type="button" class="item st-row${game && s.out ? ' out' : ''}" data-act="st-show" data-id="${esc(s.id)}">
                <div class="item-text">
                    <div>${esc(stationName(s))}</div>
                    <div class="item-sub">${
                        game && s.out ? esc(stationVerdictText(s)) : stationLinesText(s)
                    }</div>
                </div>
                <span class="chev">›</span>
            </button>`,
            )
            .join('') +
        (rows.length > shown.length
            ? `<p class="hint">${esc(tf('st_more', rows.length - shown.length))}</p>`
            : '') +
        (stationList.length &&
        !rows.length &&
        !removed.length &&
        !(noneLeft && filter === 'in' && !needle)
            ? `<p class="hint">${esc(t('st_no_match'))}</p>`
            : '') +
        stationsRemovedHtml(removed);
}

function stationsRemovedHtml(removed) {
    if (!removed.length) return '';
    return `
        <h3 class="st-removed-title">${esc(tf('st_removed_list', removed.length))}</h3>
        ${removed
            .map(
                (s) => `
            <div class="item st-row out">
                <button type="button" class="item-main" data-act="st-show" data-id="${esc(s.id)}">
                    <span class="item-text">
                        <span>${esc(stationName(s))}</span>
                        <span class="item-sub">${stationLinesText(s)}</span>
                    </span>
                </button>
                <button type="button" class="ghost small" data-act="st-restore" data-id="${esc(s.id)}">${esc(t('btn_st_restore'))}</button>
            </div>`,
            )
            .join('')}`;
}

document.getElementById('stSearch').addEventListener('input', stationsRender);
document.getElementById('stFilter').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    stationFilter = button.dataset.filter;
    stationsRender();
});
