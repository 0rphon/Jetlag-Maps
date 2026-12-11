'use strict';

// ── Drawing a play area by hand (map maker) ───────────────────────────────────
// Tap the corners on the map; "Done" closes the area. While that goes on, a
// bar on the map (#drawBar) has the buttons – on a phone the panel is out of
// the way then – and every corner has a handle:
//   a tap on the map          the next corner
//   dragging a corner         moves it
//   a tap on a corner         picks it; "Delete" takes it away
//   the small dot between two corners: tapped or dragged, it is a new corner
//                             in between
// "Undo" takes back the last of these, one after the other. An area that was
// drawn before is changed the same way (the ✏️ of its entry in the list).

let gzDrawing = false;
let gzDrawPoints = []; // the corners so far: [[lat, lng], …]
let gzDrawEdit = null; // the area that is being changed (of gzItems) – null: a new one
let gzDrawSelected = -1; // the corner that is picked
let gzDrawHistory = []; // the corners before each change, for "Undo"
let gzDrawShape = null; // the area as it would be
let gzDrawHandles = []; // the markers of the corners and of the dots between them
let gzDrawDragged = false; // a handle is being dragged

const GZ_DRAW_STYLE = {
    color: '#3fb950',
    weight: 2.5,
    dashArray: '6 5',
    fillColor: '#3fb950',
    fillOpacity: 0.12,
    interactive: false,
};
// Two corners nearer than this on the screen have no dot between them
const GZ_DRAW_MID_MIN_PX = 56;

// ── Start, finish, give up ────────────────────────────────────────────────────
// item: an area drawn before, to change its corners
function gzDrawStart(item = null) {
    gzCancelDraw();
    gzDrawing = true;
    gzDrawEdit = item;
    gzDrawPoints = item ? gzDrawnPoints(item.spec) : [];
    // Two corners tapped quickly one after the other are two corners, not a
    // double tap that zooms the map away under the third
    map.doubleClickZoom.disable();
    closeSheetForMap();
    if (item) map.fitBounds(L.latLngBounds(gzDrawPoints).pad(0.25), { animate: false });
    gzDrawRender();
}

function gzDrawStop() {
    gzDrawing = false;
    map.doubleClickZoom.enable();
    gzDrawEdit = null;
    gzDrawPoints = [];
    gzDrawSelected = -1;
    gzDrawHistory = [];
    gzDrawDragged = false;
    gzDrawRender();
}

// Abandon what is being drawn – an area that was being changed stays as it was
function gzCancelDraw() {
    if (gzDrawing) gzDrawStop();
}

function gzDrawFinish() {
    const points = gzDrawPoints;
    const item = gzDrawEdit;
    gzDrawStop();
    if (points.length < 3) {
        setStatus(t('status_gz_draw_cancelled'), '');
        return;
    }
    if (item) {
        gzChangeDrawn(item, points);
        setStatus(tf('status_gz_changed', item.name), 'ok');
    } else {
        setStatus(tf('status_gz_added', gzAddDrawn(points).name), 'ok');
    }
    updatePermalink();
}

// The button of the panel: starts a new area, and finishes the one in work
function toggleGzDraw() {
    if (gzDrawing) gzDrawFinish();
    else gzDrawStart();
}

// ── Changes, each of which can be taken back ──────────────────────────────────
function gzDrawRemember() {
    gzDrawHistory.push(gzDrawPoints.map((point) => [...point]));
}

function gzDrawUndo() {
    const before = gzDrawHistory.pop();
    if (!before) return;
    gzDrawPoints = before;
    gzDrawSelected = -1;
    gzDrawRender();
}

function gzDrawDelete() {
    if (gzDrawSelected < 0) return;
    gzDrawRemember();
    gzDrawPoints.splice(gzDrawSelected, 1);
    gzDrawSelected = -1;
    gzDrawRender();
}

// A tap on the map (or on a station: exactly there) is the next corner
function gzHandleClick(e) {
    if (!gzDrawing) return false;
    gzDrawRemember();
    gzDrawPoints.push([e.latlng.lat, e.latlng.lng]);
    gzDrawSelected = -1;
    gzDrawRender();
    return true;
}
addMapClickHook(gzHandleClick);

// ── The handles ───────────────────────────────────────────────────────────────
// A dot with room for a finger around it (style.css: .gz-handle)
function gzDrawIcon(kind, size) {
    return L.divIcon({
        className: `gz-handle ${kind}`,
        html: '<i></i>',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
    });
}

function gzDrawHandle(at, kind, size, zIndexOffset) {
    return L.marker(at, {
        icon: gzDrawIcon(kind, size),
        draggable: true,
        keyboard: false,
        zIndexOffset,
    }).addTo(map);
}

// Dragging a handle moves the corner `index()` with it. Only the outline
// follows on the way: the other handles are put in place again at the end.
function gzDrawFollow(marker, index, begin) {
    marker.on('dragstart', () => {
        gzDrawDragged = true;
        begin();
        // the dots between the corners would be left behind
        for (const other of gzDrawHandles) {
            if (other !== marker && other._gzMid) map.removeLayer(other);
        }
        gzDrawBarRender();
    });
    marker.on('drag', () => {
        const at = marker.getLatLng();
        gzDrawPoints[index()] = [at.lat, at.lng];
        gzDrawShapeRender();
    });
    marker.on('dragend', () => {
        gzDrawDragged = false;
        gzDrawRender();
    });
}

function gzDrawCorner(i) {
    const picked = i === gzDrawSelected;
    const marker = gzDrawHandle(gzDrawPoints[i], picked ? 'corner picked' : 'corner', 36, 1000);
    marker._gzCorner = i;
    marker.on('click', () => {
        gzDrawSelected = picked ? -1 : i;
        gzDrawRender();
    });
    gzDrawFollow(
        marker,
        () => i,
        () => {
            gzDrawRemember();
            gzDrawSelected = -1;
            for (const other of gzDrawHandles) other.getElement()?.classList.remove('picked');
        },
    );
    return marker;
}

// The dot between corner i and the next: a corner as soon as it is touched
function gzDrawMid(i, at) {
    const marker = gzDrawHandle(at, 'mid', 28, 0);
    marker._gzMid = true;
    const insert = () => {
        const spot = marker.getLatLng();
        gzDrawRemember();
        gzDrawPoints.splice(i + 1, 0, [spot.lat, spot.lng]);
    };
    marker.on('click', () => {
        insert();
        gzDrawSelected = i + 1;
        gzDrawRender();
    });
    gzDrawFollow(
        marker,
        () => i + 1,
        () => {
            insert();
            gzDrawSelected = -1;
            marker._gzMid = false;
            marker.getElement()?.classList.replace('mid', 'corner');
        },
    );
    return marker;
}

function gzDrawShapeRender() {
    if (gzDrawing && gzDrawPoints.length > 1) {
        if (gzDrawShape) gzDrawShape.setLatLngs(gzDrawPoints);
        else gzDrawShape = L.polygon(gzDrawPoints, GZ_DRAW_STYLE).addTo(map);
    } else if (gzDrawShape) {
        map.removeLayer(gzDrawShape);
        gzDrawShape = null;
    }
}

function gzDrawRender() {
    gzDrawHandles.forEach((handle) => map.removeLayer(handle));
    gzDrawHandles = [];
    gzDrawShapeRender();
    gzDrawBarRender();
    gzUpdateDrawButton();
    if (!gzDrawing) return;

    const points = gzDrawPoints;
    // The dots between the corners – also on the side that closes the area
    const sides = points.length >= 3 ? points.length : points.length - 1;
    for (let i = 0; i < sides; i++) {
        // (the middle of the side as it is drawn, not of its coordinates)
        const a = map.project(points[i]);
        const b = map.project(points[(i + 1) % points.length]);
        if (a.distanceTo(b) < GZ_DRAW_MID_MIN_PX) continue;
        gzDrawHandles.push(gzDrawMid(i, map.unproject(a.add(b).divideBy(2))));
    }
    points.forEach((_, i) => gzDrawHandles.push(gzDrawCorner(i)));
}

// Zoomed in, there is room for the dots between corners that were too close
map.on('zoomend', () => {
    if (gzDrawing && !gzDrawDragged) gzDrawRender();
});

// ── The bar on the map, and the button of the panel ───────────────────────────
function gzDrawBarRender() {
    const bar = document.getElementById('drawBar');
    document.body.classList.toggle('drawing', gzDrawing);
    bar.hidden = !gzDrawing;
    if (!gzDrawing) {
        domPatch(bar, '');
        return;
    }
    const count = gzDrawPoints.length;
    const picked = gzDrawSelected >= 0;
    let hint = t('gz_draw_hint');
    if (picked) hint = tf('gz_draw_hint_picked', gzDrawSelected + 1, count);
    else if (count < 3) hint = t('gz_draw_hint_start');
    const off = (yes) => (yes ? ' disabled' : '');
    domPatch(
        bar,
        `<div class="hud-card draw-card">
            <div class="draw-title">
                <b>✏️ ${esc(gzDrawEdit ? gzDrawEdit.name : t('gz_draw_new'))}</b>
                <span class="muted">${esc(tf(count === 1 ? 'gz_draw_corner' : 'gz_draw_corners', count))}</span>
            </div>
            <div class="hint">${esc(hint)}</div>
            <div class="draw-buttons">
                <button class="ghost" data-act="cancel">${esc(t('btn_gz_cancel'))}</button>
                <button class="ghost" data-act="undo"${off(!gzDrawHistory.length)}>↶ ${esc(t('btn_gz_undo'))}</button>
                <button class="ghost danger" data-act="delete"${off(!picked)}>${esc(t('btn_gz_delete'))}</button>
                <button class="primary" data-act="done"${off(count < 3)}>✓ ${esc(t('btn_gz_done'))}</button>
            </div>
        </div>`,
    );
}

document.getElementById('drawBar').addEventListener('click', (e) => {
    const act = e.target.closest('button[data-act]')?.dataset.act;
    if (act === 'done') gzDrawFinish();
    else if (act === 'undo') gzDrawUndo();
    else if (act === 'delete') gzDrawDelete();
    else if (act === 'cancel') {
        gzCancelDraw();
        setStatus(t('status_gz_draw_cancelled'), '');
    }
});

function gzUpdateDrawButton() {
    const btn = document.getElementById('gzDrawBtn');
    btn.textContent = gzDrawing ? tf('btn_gz_finish', gzDrawPoints.length) : t('btn_gz_draw');
    btn.classList.toggle('active', gzDrawing);
}

// With a keyboard: Delete takes the picked corner away, Escape lets go of it
document.addEventListener('keydown', (e) => {
    if (!gzDrawing || gzDrawSelected < 0 || e.target.closest?.('input, textarea, select')) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        gzDrawDelete();
    } else if (e.key === 'Escape') {
        gzDrawSelected = -1;
        gzDrawRender();
    }
});
