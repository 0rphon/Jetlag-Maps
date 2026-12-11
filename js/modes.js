'use strict';

// ── Where a device is in the app ──────────────────────────────────────────────
// It starts on the start screen, which has two ways on:
//
//   Make – the map maker: build a map (city, game size, play area, transit
//          lines) and save it on the server; saving also fetches everything a
//          game on it may need (prefetch.js)
//   Play – the one game the server holds. Without one, a game is started on a
//          saved map. With one there is a second screen: hider or seeker.
//            Seeker – joins with the game's password; the questions and what
//                     they rule out, synced between the seekers' devices
//            Hider  – the map of the game and what it says about where the
//                     hider is (hider.js). No password, nothing of the seekers.
//
//   start screen ─┬─ Make ──────────────── map maker
//                 └─ Play ─ hider or seeker ─┬─ seeker
//                                            └─ hider
//
// Every one of the three has the same way back: the button in the corner of
// the map (and on the first page of the panel) goes up one step – from the
// map maker to the start screen, from a game to "hider or seeker". Nothing is
// lost by going back: the map being made is kept as a draft, the game goes on.
//
// All of them show the same map; entering one swaps the state on it
// (state.js) and what the panel offers (the body classes below, see
// style.css).

let appMode = 'boot'; // 'boot' (starting up) | 'home' (the start screens) | 'maker' | 'play'
// Which of the start screens: 'start' (make or play) | 'role' (hider or seeker)
let homeScreen = 'start';

// Where this device was: 'maker' | 'play'. Kept per tab (a reload never
// changes it) and per device (where it left off).
const MODE_KEY = 'hs.mode';
// What it chose in a game: { game, role: 'hider' | 'seeker' } – asked once per
// game, and again after going back to "hider or seeker"
const ROLE_KEY = 'hs.role';

// Set on a device that has been through the start screen's way of doing things
const FLOW_KEY = 'hs.flow';

function modeRemember(mode) {
    for (const store of [sessionStorage, localStorage]) {
        if (mode) store.setItem(MODE_KEY, mode);
        else store.removeItem(MODE_KEY);
    }
}

function roleRemember(game, role) {
    for (const store of [sessionStorage, localStorage]) {
        if (role) store.setItem(ROLE_KEY, JSON.stringify({ game, role }));
        else store.removeItem(ROLE_KEY);
    }
}

// The role this device has in the game with this id, or null
function roleIn(gameId) {
    try {
        const raw = sessionStorage.getItem(ROLE_KEY) ?? localStorage.getItem(ROLE_KEY);
        const stored = JSON.parse(raw);
        return stored?.game === gameId && ['hider', 'seeker'].includes(stored.role)
            ? stored.role
            : null;
    } catch (_) {
        return null;
    }
}

// A device that last used the app before it had a start screen is put where
// it was, once: a seeker of the running game stays in it (back then, a device
// had the game's password only while it had joined, and the map maker was a
// switch beside the game). Everything else begins at the start screen.
function modeMigrate() {
    if (localStorage.getItem(FLOW_KEY)) return;
    localStorage.setItem(FLOW_KEY, '2');
    localStorage.removeItem('hs.gateSeen');
    const was = sessionStorage.getItem(MODE_KEY) ?? localStorage.getItem(MODE_KEY);
    modeRemember(null);
    if (was !== 'play' || !serverGame || !apiToken()) return;
    modeRemember('play');
    roleRemember(serverGame.id, 'seeker');
}

// Playing as a seeker = in play mode with a joined game (game.js)
function inGame() {
    return appMode === 'play' && gameInfo !== null;
}

// Playing as a hider = looking at the map of the running game without having
// joined it
function viewingGameMap() {
    return appMode === 'play' && gameInfo === null && lobbyMap !== null;
}

// 'maker' | 'seeker' | 'hider' – or null on the start screens
function modeNow() {
    if (appMode === 'maker') return 'maker';
    if (appMode !== 'play') return null;
    return inGame() ? 'seeker' : 'hider';
}

// Show what belongs to the current mode. Called on every mode or game change.
function applyModeUi() {
    const body = document.body.classList;
    body.remove('mode-boot');
    body.toggle('mode-home', appMode === 'home');
    body.toggle('mode-maker', appMode === 'maker');
    body.toggle('mode-play', appMode === 'play');
    body.toggle('in-game', inGame());
    body.toggle('viewing', viewingGameMap());
    modeBarRender();
    homeRender();

    // The transit lines are the heart of the map maker; in a game they are a
    // folded card on the Game page
    const slot = document.getElementById(appMode === 'maker' ? 'linesSlotMaker' : 'linesSlotGame');
    const card = document.getElementById('linesCard');
    if (card.parentElement !== slot) {
        slot.appendChild(card);
        document.getElementById('linesDetails').open = appMode === 'maker';
    }

    syncTabs();
    qRenderAll();
    stationsRender();
    roundRender();
    divisionsRender();
}

// ── Which mode this is, and the way back ──────────────────────────────────────
// The chip in the corner of the map and the bar on the first page of the panel
function modeBarRender() {
    const now = modeNow();
    const chip = document.getElementById('chipMode');
    chip.hidden = !now;
    if (!now) return;
    const icon = { maker: '🛠️', seeker: '🔎', hider: '📍' }[now];
    const name =
        now === 'maker'
            ? t('mode_now_maker')
            : now === 'seeker'
              ? t('mode_now_seeker')
              : t('mode_now_hider');
    const back = t(now === 'maker' ? 'btn_mode_back_start' : 'btn_mode_back_role');
    // (a seeker's chip shares the top of a phone with the stations and the
    // clock: there it is the sign alone – style.css)
    chip.innerHTML = `<span class="chip-back" aria-hidden="true">‹</span><span class="chip-icon" aria-hidden="true">${icon}</span><span class="chip-label">${esc(name)}</span>`;
    chip.title = back;
    chip.setAttribute('aria-label', `${name} – ${back}`);
    const game = now === 'maker' ? '' : (serverGame?.name ?? '');
    document.querySelectorAll('.mode-bar').forEach((bar) => {
        bar.innerHTML = `
            <span class="mode-now">${icon} <b>${esc(name)}</b>${game ? ` · ${esc(game)}` : ''}</span>
            <button type="button" class="ghost small" onclick="goBack()">‹ ${esc(back)}</button>`;
    });
}

// ── The start screens ─────────────────────────────────────────────────────────
function homeRender() {
    const el = document.getElementById('home');
    el.hidden = appMode !== 'home';
    if (appMode !== 'home') return;
    const choice = (act, icon, title, text) => `
        <button type="button" class="home-choice" data-act="${act}">
            <span class="home-icon" aria-hidden="true">${icon}</span>
            <span class="home-text"><b>${esc(title)}</b><span>${text}</span></span>
        </button>`;

    let html;
    if (homeScreen === 'role' && serverGame) {
        const name = `<b>${esc(serverGame.name)}</b>`;
        html = `
            <button type="button" class="ghost small home-back" data-act="home-back">‹ ${esc(t('btn_home_back'))}</button>
            <h1>${esc(t('home_role_title'))}</h1>
            <p class="home-sub">${tf('home_role_sub', name)}</p>
            ${choice('home-hider', '📍', t('home_hider'), esc(t('home_hider_sub')))}
            ${choice('home-seeker', '🔎', t('home_seeker'), esc(t(apiToken() ? 'home_seeker_sub_joined' : 'home_seeker_sub')))}
            <button type="button" class="ghost game-danger home-end" data-act="home-reset">${esc(t('btn_home_end'))}</button>`;
    } else {
        const play = serverGame
            ? tf('home_play_running', `<b>${esc(serverGame.name)}</b>`)
            : esc(t(mapList.length ? 'home_play_start' : 'home_play_no_maps'));
        html = `
            <h1>${esc(t('home_title'))}</h1>
            <p class="home-sub">${esc(t('home_sub'))}</p>
            ${choice('home-make', '🛠️', t('home_make'), esc(t('home_make_sub')))}
            ${choice('home-play', '🎲', t('home_play'), play)}`;
    }
    domPatch(document.getElementById('homeCard'), html);
}

document.getElementById('home').addEventListener('click', (e) => {
    const button = e.target.closest('[data-act]');
    if (!button || appMode !== 'home') return;
    switch (button.dataset.act) {
        case 'home-make':
            return modeChange(async () => {
                modeRemember('maker');
                await enterMaker();
            });
        case 'home-play':
            return homePlay();
        case 'home-back':
            modeRemember(null);
            homeScreen = 'start';
            return homeRender();
        case 'home-hider':
            return playAsHider();
        case 'home-seeker':
            return playAsSeeker();
        case 'home-reset':
            return gameResetDialog();
    }
});

// "Play": to the game that is running – or to starting one
async function homePlay() {
    if (_modeBusy) return;
    await refreshServerStatus();
    if (appMode !== 'home') return;
    if (serverGame) {
        modeRemember('play');
        homeScreen = 'role';
        return homeRender();
    }
    await mapsRefresh();
    homeRender();
    if (mapList.length) return gameStartDialog();
    // A game is played on a saved map, and there is none
    const make = await showDialog({
        title: t('home_no_maps_title'),
        bodyHtml: `<p>${esc(t('home_no_maps_body'))}</p>`,
        okLabel: t('btn_home_make_map'),
        cancelLabel: t('btn_home_back'),
    });
    if (make !== null && appMode === 'home') {
        await modeChange(async () => {
            modeRemember('maker');
            await enterMaker();
        });
    }
}

// The start screens: nothing of the map maker or of a game is on the map
async function enterHome(screen = 'start') {
    await withStateLock(async () => {
        appMode = 'home';
        homeScreen = screen === 'role' && serverGame ? 'role' : 'start';
        gameInfo = null;
        gameBase = null;
        lobbyMap = null;
        clearScratch();
        renderGamePanel();
        await applyStateLocked(normaliseState({}), { fit: false });
    });
}

// ── Start-up ──────────────────────────────────────────────────────────────────
async function bootApp() {
    applyI18n();
    initColorMode();
    renderChangelog();
    restorePrefs();
    sizeRender();
    gzUpdateDrawButton();
    qpInstall();
    map.on('moveend', saveView);

    const status = await waitForServer();
    serverGame = status.game ?? null;
    await mapsRefresh();
    modeMigrate();

    // Where this tab is (a reload never changes that), else where this device
    // left off. A first visit – and a device that went back there – gets the
    // start screen.
    const mode = sessionStorage.getItem(MODE_KEY) ?? localStorage.getItem(MODE_KEY);
    if (mode === 'maker') await enterMaker();
    else if (mode === 'play' && serverGame) await resumePlay();
    else await enterHome('start');
    _modeBusy = false;
    setInterval(gameWatchStatus, 20000);
}

// Nothing works without the server – keep asking until it answers.
async function waitForServer() {
    for (;;) {
        const status = await apiStatus();
        if (status) return status;
        await showDialog({
            title: t('server_down_title'),
            bodyHtml: `<p>${esc(t('server_down_body'))}</p>`,
            okLabel: t('btn_server_retry'),
            cancelLabel: null,
        });
    }
}

// ── From one mode to another ──────────────────────────────────────────────────
// True while a mode is being entered (also during start-up)
let _modeBusy = true;

async function modeChange(fn) {
    if (_modeBusy) return;
    _modeBusy = true;
    try {
        await fn();
    } finally {
        _modeBusy = false;
    }
}

// The way back: one step up, to the screen this mode was chosen on
function goBack() {
    return modeChange(async () => {
        if (appMode !== 'maker' && appMode !== 'play') return;
        const fromGame = appMode === 'play';
        // Whatever was edited last goes where it belongs first
        await flushState();
        await refreshServerStatus();
        if (fromGame) roleRemember(null);
        else modeRemember(null);
        await enterHome(fromGame ? 'role' : 'start');
        if (appMode === 'home' && homeScreen === 'start') modeRemember(null);
    });
}
