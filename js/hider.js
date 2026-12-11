'use strict';

// ── The hider's page: "Where I am" ────────────────────────────────────────────
// The hider answers the seekers' questions from where they are: is my nearest
// museum the same as theirs, am I closer to the border, am I within three
// miles of them. This page says what the game's map has to say about their
// spot (hiderfacts.js) – the station's hiding zone and whether they are in it,
// the nearest place of every kind, the divisions they stand in, the distances
// to borders and waters, and how far the seekers are.
//
// It belongs to the view without the password (game.js): the hider sees the
// map and what is around them, and nothing of what the seekers asked or
// worked out.
//
// Where the hider is stays on this device. Everything is worked out here, from
// data that is fetched for the whole map and is the same for everybody; the
// position, the station and the seekers' spots that are entered are never
// part of a request.
//
// Facts about one spot, and no more: nothing here says where an answer would
// change, or where to stand.

// The hider's station and the curses they played on its zone:
// { game, st: [lat, lng], zc: ['tiny'] } – kept on this device, and only for
// the game it was chosen in
const HIDER_KEY = 'hs.hider';
const HIDER_STATION_COLOR = '#8250df';
const HIDER_ZONE_FILL = 'rgba(130, 80, 223, 0.14)';
const HIDER_SEEKERS_COLOR = '#bc4c00';
// How many of the nearest places of a kind are listed
const HIDER_LIST = 8;

// Where the seekers are, as the hider entered it: one spot (radar, tentacles)
// or two (thermometer: start, end). Not kept beyond the page.
let hiderSeekers = [];
let hiderPicking = null; // 'set' | 'add' – the next tap on the map is a seekers' spot
let hiderOpen = null; // the kind of place whose nearest ones are listed

// ── The hider's station ───────────────────────────────────────────────────────
function hiderStored() {
    try {
        const stored = JSON.parse(localStorage.getItem(HIDER_KEY));
        return stored && lobbyMap && stored.game === lobbyMap.id ? stored : null;
    } catch (_) {
        return null;
    }
}

// Saved by position, so that it survives when the lines of the map change
function hiderStation() {
    if (!viewingGameMap()) return null;
    const st = qCleanPoint(hiderStored()?.st);
    const hit = st ? stationIndex.nearest(st[0], st[1]) : null;
    return hit && hit.d <= QG_OUT_REACH_M ? hit.point : null;
}

// Another station is another zone: the curses played on the last one go
function hiderSetStation(station) {
    if (!viewingGameMap()) return;
    if (station) {
        const st = [+station.lat.toFixed(5), +station.lng.toFixed(5)];
        localStorage.setItem(HIDER_KEY, JSON.stringify({ game: lobbyMap.id, st }));
    } else {
        localStorage.removeItem(HIDER_KEY);
    }
    hiderZoneChanged();
}

function hiderZoneChanged() {
    topCanvas.redraw();
    stationPopupRefresh();
    hiderRender();
}

// ── The size of the hider's zone ──────────────────────────────────────────────
// The game's radius – unless the hider played a curse that changes their zone
// (questions.js: Q_ZONE_CURSES). Which ones, the hider says here.
const hiderZoneCurses = () => (hiderStation() ? qZoneCurses(hiderStored()?.zc) : []);
const hiderZoneRadius = () => qZoneRadius(gameSize) * qZoneFactor(hiderZoneCurses());

function hiderSetZoneCurse(key, on) {
    const stored = hiderStored();
    if (!stored || !hiderStation() || !Q_ZONE_CURSE_KEYS.includes(key)) return;
    const zc = qZoneCurses([...hiderZoneCurses().filter((k) => k !== key), ...(on ? [key] : [])]);
    localStorage.setItem(HIDER_KEY, JSON.stringify({ ...stored, zc }));
    hiderZoneChanged();
}

// ── The zones the hider stands in ─────────────────────────────────────────────
// While no station is chosen: every station whose hiding zone the hider is in
// → [{ station, d }], nearest first. Asked for with every redraw of the map,
// so the answer is kept while nothing changed.
let _hiderHere = null;
function hiderZonesHere(at) {
    const radius = qZoneRadius(gameSize);
    const key = `${at[0]},${at[1]},${radius}`;
    if (_hiderHere?.key !== key || _hiderHere.stations !== stationList) {
        _hiderHere = { key, stations: stationList, list: hfZonesAt(stationList, at, radius) };
    }
    return _hiderHere.list;
}

// The button in a station's popup (stations.js)
function hiderStationButtonHtml(station) {
    if (!viewingGameMap()) return '';
    const mine = hiderStation() === station;
    return `
        <div class="popup-actions">
            <button type="button" class="ghost" data-act="h-station" data-id="${esc(station.id)}">${esc(
                t(mine ? 'btn_hider_station_off' : 'btn_hider_station'),
            )}</button>
        </div>`;
}

// ── The seekers' spots ────────────────────────────────────────────────────────
function hiderSetSeekers(points) {
    hiderSeekers = points.slice(0, 2);
    hiderPicking = null;
    topCanvas.redraw();
    qRenderAll();
    hiderRender();
}

function hiderPick(mode) {
    hiderPicking = mode;
    qPinPicking = false;
    closeSheetForMap();
    qRenderAll();
}

// What is pasted or typed into the field: the coordinates in it
function hiderPaste(text) {
    const points = hfParsePoints(text);
    const note = document.getElementById('hiderPasteNote');
    if (!points.length) {
        if (note) note.hidden = !String(text).trim();
        return false;
    }
    hiderSetSeekers(points);
    const field = document.getElementById('hiderPaste');
    if (field) field.value = '';
    return true;
}

async function hiderPasteClipboard() {
    let text = '';
    try {
        text = await navigator.clipboard.readText();
    } catch (_) {
        /* not allowed, or nothing to read – said below */
    }
    if (!hiderPaste(text)) setStatus(t('status_hider_no_coords'), 'error');
}

// ── Taps on the map ───────────────────────────────────────────────────────────
// A seekers' spot, before anything else gets the tap (a station, a place)
addMapClickHook(
    (e) => {
        if (!hiderPicking || !viewingGameMap()) return false;
        const point = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)];
        hiderSetSeekers(hiderPicking === 'add' ? [hiderSeekers[0], point] : [point]);
        showTab('hider');
        return true;
    },
    { first: true },
);

// The card on the map while a tap is waited for (qui.js)
function hiderHudHtml() {
    const card = (icon, text, act) => `
        <div class="hud-card slim">
            <span class="grow">${icon} ${esc(text)}</span>
            <button type="button" class="ghost small" data-act="${act}">${esc(t('dlg_cancel'))}</button>
        </div>`;
    if (qPinPicking) return card('📌', t('status_hider_pin_pick'), 'h-cancel');
    if (hiderPicking) return card('🔎', t('status_hider_seekers_pick'), 'h-cancel');
    return '';
}

// The hider's position changed (qui.js)
function hiderPositionChanged() {
    qRenderAll();
    topCanvas.redraw();
    placePopupRefresh();
    hiderRender();
}

// ── On the map ────────────────────────────────────────────────────────────────
// The hiding zone of the hider's station – while none is chosen, every zone
// they stand in –, their pin, the seekers' spots
function hiderPaint(ctx, view) {
    const station = hiderStation();
    const pos = qPosition();
    const zone = ({ lat, lng }, radius) => {
        qpPaintRing(ctx, view, lat, lng, radius, '#ffffff', HIDER_ZONE_FILL);
        qpPaintRing(ctx, view, lat, lng, radius, HIDER_STATION_COLOR);
    };
    if (station) zone(station, hiderZoneRadius());
    else if (pos) {
        for (const here of hiderZonesHere(qPoint(pos))) zone(here.station, qZoneRadius(gameSize));
    }
    if (hiderSeekers.length === 2) {
        qpPaintLink(ctx, view, hiderSeekers[0], hiderSeekers[1], HIDER_SEEKERS_COLOR);
    }
    hiderSeekers.forEach((point, i) => {
        qpPaintBadge(
            ctx,
            qpX(view, worldX(point[1])),
            qpY(view, worldY(point[0])),
            hiderSeekers.length === 2 ? String(i + 1) : 'S',
            HIDER_SEEKERS_COLOR,
        );
    });
    if (pos?.src === 'pin') qpPaintSpot(ctx, view, [pos.lat, pos.lng], QP_PIN_COLOR);
}

// ── The page ──────────────────────────────────────────────────────────────────
// Both units: the questions name their distances in miles
const hiderBoth = (metres) => `${geoFormatDist(metres)} · ${geoFormatDist(metres, true)}`;

function hiderWhereHtml(pos) {
    let text;
    if (!pos) text = `<span class="warn">${esc(t('q_where_none'))}</span>`;
    else if (pos.src === 'pin') {
        text =
            '📌 ' + esc(pos.label ? tf('status_hider_pin_at', pos.label) : t('status_hider_pin'));
    } else if (pos.stale) {
        const minutes = Math.round((Date.now() - geoPosition.at) / 60000);
        text = `<span class="warn">📍 ${esc(tf('status_hider_gps_old', minutes))}</span>`;
    } else text = '📍 ' + esc(tf('status_hider_gps', Math.round(pos.accuracy)));
    const gps =
        pos?.src === 'pin' || geoWatchId === null
            ? `<button type="button" class="ghost small" data-act="h-gps">${esc(t('btn_use_gps'))}</button>`
            : '';
    return `
        <div class="where">
            <span class="grow">${text}</span>
            ${gps}
            <button type="button" class="ghost small" data-act="h-pin">${esc(
                t(pos?.src === 'pin' ? 'btn_move_pin' : 'btn_set_pin'),
            )}</button>
        </div>`;
}

// No station chosen yet. The rules centre the hiding zone on one station, and
// leave it to the hider which: the ones whose zone they stand in are listed
// (and drawn on the map), and one of them is picked.
function hiderChooseHtml(at) {
    const hint = `<p class="hint">${esc(t('status_hider_station_none'))}</p>`;
    if (!at) return hint;
    const reach = fmtDist(qZoneRadius(gameSize));
    const offer = ({ station, d }, text) => `
        <div class="item">
            <span class="place-icon">🚉</span>
            <span class="item-text">
                <span>${esc(stationName(station))}</span>
                <span class="item-sub">${esc(text)}</span>
            </span>
            <button type="button" class="ghost small" data-act="h-station" data-id="${esc(station.id)}">${esc(t('btn_hider_station'))}</button>
        </div>`;

    const here = hiderZonesHere(at);
    if (!here.length) {
        const near = stationNearest(at[0], at[1]);
        return `
            <div class="h-zone out">✗ ${esc(tf('status_hider_zone_none', reach))}</div>
            ${near ? offer(near, tf('status_hider_station_near', fmtDist(near.d))) : ''}
            ${hint}`;
    }
    const verdict =
        here.length === 1
            ? tf('status_hider_zone_one', reach)
            : tf('status_hider_zone_many', here.length, reach);
    return `
        <div class="h-zone in">${esc(verdict)}</div>
        ${here.map((hit) => offer(hit, tf('status_hider_station_away', fmtDist(hit.d)))).join('')}
        <p class="hint">${esc(t('status_hider_station_choose'))}</p>`;
}

// The curses that change the zone, as buttons that are on or off
function hiderCursesHtml() {
    const played = hiderZoneCurses();
    const button = (key, text) => {
        const on = played.includes(key);
        return `<button type="button" class="ghost small${on ? ' active' : ''}" data-act="h-curse" data-kind="${key}" aria-pressed="${on}">${esc(text)}</button>`;
    };
    return `
        <p class="hint">${esc(t('status_hider_curses'))}</p>
        <div class="h-buttons">
            ${button('tiny', t('btn_hider_tiny'))}
            ${button('prosperous', t('btn_hider_prosperous'))}
        </div>`;
}

function hiderZoneHtml(at) {
    const station = hiderStation();
    if (!station) return hiderChooseHtml(at);

    const radius = hiderZoneRadius();
    let verdict = `<div class="h-zone">${esc(tf('status_hider_zone_size', fmtDist(radius)))}</div>`;
    if (at) {
        const zone = hfZone(station, at, radius);
        verdict = zone.inside
            ? `<div class="h-zone in">✓ ${esc(tf('status_hider_zone_in', fmtDist(zone.d), fmtDist(radius)))}</div>`
            : `<div class="h-zone out">✗ ${esc(
                  tf(
                      'status_hider_zone_out',
                      fmtDist(zone.d),
                      fmtDist(radius),
                      fmtDist(zone.d - radius),
                  ),
              )}</div>`;
    }
    const id = esc(station.id);
    return `
        <div class="h-station">
            <span class="place-icon">🚉</span>
            <b class="grow">${esc(stationName(station))}</b>
            <button type="button" class="ghost small" data-act="st-show" data-id="${id}">${esc(t('btn_hider_show'))}</button>
            <button type="button" class="ghost small" data-act="h-station" data-id="${id}">${esc(t('btn_hider_station_off'))}</button>
        </div>
        ${verdict}
        <div class="h-row"><span>${esc(t('qn_line'))}</span><b>${station.lines.map(esc).join(' · ')}</b></div>
        <div class="h-row"><span>${esc(t('qn_namelen'))}</span><b>${esc(
            tf('status_hider_namelen', qeNameLength(stationName(station))),
        )}</b></div>
        ${hiderCursesHtml()}`;
}

function hiderSeekersHtml(at) {
    const dist = (point) =>
        at ? `<b>${esc(hiderBoth(geoDist(at[0], at[1], point[0], point[1])))}</b>` : '<b>…</b>';
    const coords = (point) =>
        `<span class="item-sub">${point[0].toFixed(5)}, ${point[1].toFixed(5)}</span>`;
    let facts = '';
    if (hiderSeekers.length === 1) {
        facts = `
            <div class="h-row"><span>${esc(t('status_hider_seekers_away'))}${coords(hiderSeekers[0])}</span>${dist(hiderSeekers[0])}</div>`;
    } else if (hiderSeekers.length === 2) {
        facts = `
            <div class="h-row"><span>${esc(t('status_hider_seekers_start'))}${coords(hiderSeekers[0])}</span>${dist(hiderSeekers[0])}</div>
            <div class="h-row"><span>${esc(t('status_hider_seekers_end'))}${coords(hiderSeekers[1])}</span>${dist(hiderSeekers[1])}</div>`;
    }
    const button = (act, key) =>
        `<button type="button" class="ghost small" data-act="${act}">${esc(t(key))}</button>`;
    return `
        <p class="hint">${esc(t('status_hider_seekers_hint'))}</p>
        <div class="row">
            <input type="text" id="hiderPaste" class="grow" autocomplete="off" autocapitalize="off"
                spellcheck="false" placeholder="${esc(t('status_hider_paste'))}" />
            ${navigator.clipboard?.readText ? button('h-paste', 'btn_hider_paste') : ''}
        </div>
        <p class="hint warn" id="hiderPasteNote" hidden>${esc(t('status_hider_no_coords'))}</p>
        ${facts}
        <div class="h-buttons">
            ${button('h-seekers', hiderSeekers.length ? 'btn_hider_seekers_move' : 'btn_hider_seekers_tap')}
            ${hiderSeekers.length === 1 ? button('h-seekers-add', 'btn_hider_seekers_add') : ''}
            ${hiderSeekers.length ? button('h-seekers-clear', 'btn_hider_seekers_clear') : ''}
        </div>`;
}

// What stands in a row instead of a fact
// → null (there is one) or { text, act } – act: what a tap on the row does
function hiderRowProblem(def, ref, at) {
    if (ref.ok) return null;
    if (ref.why === 'nothing') {
        // a division the map does not have / a spot that is in none of them
        const here = def.type === 'admin' && qWorld().admin[def.level];
        return here
            ? { text: t('status_hider_no_division') }
            : { text: t('places_none'), none: true };
    }
    if (ref.why === 'nodata') {
        const needs = qNeeds(def);
        const states = needs.map(qDataState);
        if (states.includes('failed')) return { text: t('route_failed'), act: 'h-load' };
        if (!needs.length || states.includes('loading')) return { text: t('route_loading') };
        if (states.includes('none')) return { text: t('status_hider_load'), act: 'h-load' };
        return { text: t('route_loading') };
    }
    return { text: '…' };
}

// A row is a button only when a tap on it does something
function hiderRowTag(act, def, kind = '') {
    const data = `data-key="${esc(def.key)}" data-kind="${kind}"`;
    return act
        ? `<button type="button" class="item" data-act="${act}" ${data}>`
        : `<div class="item" ${data}>`;
}

function hiderPlaceRowHtml({ def, ref }, at) {
    const kind = def.place;
    const problem = hiderRowProblem(def, ref, at);
    const open = hiderOpen === kind && !problem;
    let list = '';
    if (open) {
        list = `
            <div class="place-list">
                ${hfNearest(qDataGet(kind), at, HIDER_LIST)
                    .map(
                        ({ site, d }) => `
                    <button type="button" class="item place-row" data-act="pl-go" data-kind="${kind}" data-id="${esc(site.id)}">
                        <span class="item-text">${esc(site.name)}</span>
                        <span class="h-value">${esc(fmtDist(d))}</span>
                        <span class="chev">›</span>
                    </button>`,
                    )
                    .join('')}
            </div>`;
    }
    const act = problem ? problem.act : 'h-open';
    return `
        <div class="place-kind${open ? ' open' : ''}">
            ${hiderRowTag(act, def, kind)}
                <span class="place-icon">${Q_PLACES[kind].icon}</span>
                <span class="item-text">
                    <span>${esc(placeKindName(kind))}</span>
                    <span class="item-sub">${esc(problem ? problem.text : ref.site.name)}</span>
                </span>
                ${problem ? '' : `<span class="h-value">${esc(fmtDist(ref.d))}</span><span class="chev">${open ? '⌄' : '›'}</span>`}
            ${act ? '</button>' : '</div>'}
            ${list}
        </div>`;
}

function hiderFactRowHtml({ def, ref }, at) {
    const problem = hiderRowProblem(def, ref, at);
    const icon =
        def.type === 'dist' ? Q_PLACES[def.place].icon : def.type === 'admin' ? '🗺️' : '🚧';
    const value = problem
        ? `<span class="h-value muted">${esc(problem.text)}</span>`
        : `<span class="h-value">${esc(def.type === 'admin' ? ref.area.name : fmtDist(ref.d))}</span>`;
    return `
        ${hiderRowTag(problem?.act, def)}
            <span class="place-icon">${icon}</span>
            <span class="item-text">${esc(t('qn_' + def.name))}</span>
            ${value}
        ${problem?.act ? '</button>' : '</div>'}`;
}

function hiderRender() {
    if (sheetTab !== 'hider') return;
    const box = document.getElementById('hiderPage');
    if (!viewingGameMap()) return domPatch(box, '');

    const pos = qPosition();
    const at = pos ? qPoint(pos) : null;
    const facts = hfFacts(qWorld(), gameSize, at);
    // The data of a map that was prepared for its game is with the server
    // already: all of it is loaded. For a bigger one, what is tapped.
    const area = qDataArea();
    if (area && qDataFits(area)) {
        for (const row of [...facts.places, ...facts.lines, ...facts.divisions]) {
            qEnsureData(row.def);
        }
    }

    const card = (title, body) => `<div class="card"><h2>${esc(t(title))}</h2>${body}</div>`;
    // What the map does not have can be asked about all the same: the rules
    // have the hider answer that there is nothing to compare, and draw
    const rows = (list, html) =>
        list.map((row) => html(row, at)).join('') +
        (list.some((row) => hiderRowProblem(row.def, row.ref, at)?.none)
            ? `<p class="hint h-null">${esc(t('status_hider_null'))}</p>`
            : '');
    domPatch(
        box,
        `
        <div class="card">
            <h2>${esc(t('sec_hider'))}</h2>
            ${hiderWhereHtml(pos)}
            <p class="hint">${esc(t('status_hider_private'))}</p>
        </div>
        ${card('sec_hider_zone', hiderZoneHtml(at))}
        ${card('sec_hider_seekers', hiderSeekersHtml(at))}
        ${card('sec_hider_places', rows(facts.places, hiderPlaceRowHtml))}
        ${card('sec_hider_divisions', rows(facts.divisions, hiderFactRowHtml))}
        ${card('sec_hider_lines', rows(facts.lines, hiderFactRowHtml))}`,
    );
}

// ── Taps ──────────────────────────────────────────────────────────────────────
document.addEventListener('click', (e) => {
    const button = e.target.closest?.('[data-act^="h-"]');
    if (!button || button.disabled || !viewingGameMap()) return;
    const { act, id, kind, key } = button.dataset;
    switch (act) {
        case 'h-gps':
            return qUseGps();
        case 'h-pin':
            hiderPicking = null;
            return qPinPick();
        case 'h-cancel':
            qPinPicking = false;
            hiderPicking = null;
            qRenderAll();
            return showTab('hider');
        case 'h-station': {
            const station = stationList.find((s) => s.id === id);
            if (!station) return;
            return hiderSetStation(hiderStation() === station ? null : station);
        }
        case 'h-curse':
            return hiderSetZoneCurse(kind, !hiderZoneCurses().includes(kind));
        case 'h-seekers':
            return hiderPick('set');
        case 'h-seekers-add':
            return hiderPick('add');
        case 'h-seekers-clear':
            return hiderSetSeekers([]);
        case 'h-paste':
            return hiderPasteClipboard();
        case 'h-open':
            hiderOpen = hiderOpen === kind ? null : kind;
            return hiderRender();
        case 'h-load':
            qNeeds(qDef(key)).forEach(qDataLoad);
            return hiderRender();
    }
});

document.getElementById('hiderPage').addEventListener('input', (e) => {
    if (e.target.id === 'hiderPaste') hiderPaste(e.target.value);
});
