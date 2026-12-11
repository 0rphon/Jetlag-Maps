'use strict';

// ── Play: the one game on the server ──────────────────────────────────────────
// The server holds at most ONE game. Whoever starts it picks a saved map
// (maker.js), a name and a password; everyone who enters the password works
// on the same map, which is stored on the server and synced live between
// their devices. Anyone can end the game without the password by typing its
// name into a confirmation dialog (like deleting a repository on GitHub).
//
// A device plays as one of two (chosen on the start screen, modes.js):
//   seeker – has entered the password and is in the game
//   hider  – needs none: it gets the map the game is played on – play area,
//            lines, stations, the size of the game, the places the players
//            corrected, but none of the questions and answers – to check
//            that a station lies inside the play area, see how big its
//            hiding zone is, and look up what the answers need (hider.js)

let gameInfo = null; // { id, name } of the game this device has joined as a seeker
let serverGame = null; // the game running on the server, joined or not
let gameBase = null; // the server state this device last saw …
let gameBaseVersion = 0; // … and its version number
let gameSync = 'ok'; // 'ok' | 'saving' | 'offline'
// The game map on a hider's screen: { id, version }, null without one
let lobbyMap = null;

const LAST_MAP_KEY = 'hs.lastMap';

// ── Back in the game this device was in (start-up) ────────────────────────────
// As what it was there; a game it has no role in yet asks "hider or seeker".
async function resumePlay() {
    const role = serverGame ? roleIn(serverGame.id) : null;
    if (role === 'seeker' && apiToken() && (await gameEnter())) return;
    if (role === 'hider') return enterHider();
    await enterHome('role');
}

// ── "Hider" on the start screen ───────────────────────────────────────────────
function playAsHider() {
    return modeChange(async () => {
        if (!serverGame) return;
        modeRemember('play');
        roleRemember(serverGame.id, 'hider');
        await enterHider();
    });
}

// ── "Seeker" on the start screen ──────────────────────────────────────────────
// A device that has the password already is let in; the others are asked.
async function playAsSeeker() {
    if (_modeBusy || !serverGame || appMode !== 'home') return;
    let joined = false;
    if (apiToken()) {
        await modeChange(async () => {
            joined = await gameEnter();
        });
        if (!joined) homeRender(); // (what it had is no longer good)
    }
    if (!joined) joined = (await seekerPasswordDialog()) === 'joined';
    if (joined && inGame()) {
        modeRemember('play');
        roleRemember(gameInfo.id, 'seeker');
    }
}

// ── The hider's view: the map of the running game, without the game ───────────
// Needs no password (GET /api/game/map holds no questions and no answers).
async function enterHider() {
    const entering = appMode !== 'play' || inGame();
    if (entering) {
        await withStateLock(async () => {
            appMode = 'play';
            gameInfo = null;
            gameBase = null;
            lobbyMap = null;
            clearScratch();
            renderGamePanel();
        });
    }
    let shown = null;
    let target = normaliseState({});
    if (serverGame) {
        try {
            const r = await apiFetch('game/map', { timeoutMs: 20000 });
            if (r.status === 200) {
                shown = { id: r.data.id, version: r.data.mapVersion };
                target = publicOnly(r.data.map);
            }
        } catch (_) {
            /* unreachable – gameWatchStatus() tries again */
        }
    }

    await withStateLock(async () => {
        if (appMode !== 'play' || inGame()) return; // joined meanwhile
        // another game than the one that was shown: nothing of the old one stays
        if (lobbyMap?.id !== shown?.id) clearScratch();
        const found = lobbyMap === null && shown !== null;
        lobbyMap = shown;
        renderGamePanel();
        if (entering || found) showLanding();
        const hasView = restoreView();
        await applyStateLocked(target, { fit: !hasView });
        if (shown && !hasView && gameZoneActive()) gzFitZone();
    });
}

// ── Join the server's game with the stored token ──────────────────────────────
// Resolves false when there is no game or the token is not (or no longer) valid.
async function gameEnter() {
    let r;
    try {
        r = await apiFetch('game/state', { timeoutMs: 20000 });
    } catch (_) {
        return false;
    }
    if (r.status !== 200) {
        if (r.status === 401) apiSetToken(null);
        return false;
    }
    if (appMode === 'maker') return false; // (went elsewhere meanwhile)

    await withStateLock(async () => {
        // (what this device had on the map as a hider is not the seekers')
        clearScratch();
        appMode = 'play';
        gameInfo = { id: r.data.id, name: r.data.name };
        lobbyMap = null;
        serverGame = { ...(serverGame ?? {}), id: r.data.id, name: r.data.name };
        gameBase = normaliseState(r.data.state);
        gameBaseVersion = r.data.version;
        gameSync = 'ok';
        renderGamePanel();
        showLanding();

        const hasView = restoreView();
        await applyStateLocked(gameBase, { fit: !hasView });
        if (!hasView && gameZoneActive()) gzFitZone();
    });
    gamePollLoop(gameInfo.id);
    return true;
}

// ── Save local changes to the server ──────────────────────────────────────────
// Runs inside the state lock (see flushState).
async function gamePushLocked() {
    for (let attempt = 0; attempt < 5 && inGame(); attempt++) {
        const local = serialiseState();
        if (statesEqual(local, gameBase)) {
            setGameSync('ok');
            return;
        }
        setGameSync('saving');

        let r;
        try {
            r = await apiFetch('game/state', {
                method: 'PUT',
                body: { baseVersion: gameBaseVersion, state: local },
                timeoutMs: 20000,
                // finish the save even if the page is being closed right now
                keepalive: true,
            });
        } catch (_) {
            r = null;
        }

        if (r?.status === 200) {
            gameBase = local;
            gameBaseVersion = r.data.version;
            setGameSync('ok');
            return;
        }
        if (r?.status === 409 && r.data?.state) {
            // Somebody else saved in the meantime: merge, then save the merge
            await gameReceiveLocked(r.data.state, r.data.version);
            continue;
        }
        if (r?.status === 401 || r?.status === 404) {
            gameLost(r.status === 404 ? 'reset' : 'unauthorized');
            return;
        }
        // Offline or server trouble – the edit stays on the map; try again later
        setGameSync('offline');
        setTimeout(scheduleStateFlush, 5000);
        return;
    }
}

// ── Take over a newer server state ────────────────────────────────────────────
// Runs inside the state lock. Unsaved local edits are merged in, not lost.
async function gameReceiveLocked(remoteRaw, version) {
    if (!inGame() || version <= gameBaseVersion) return;
    const remote = normaliseState(remoteRaw);
    const target = mergeStates(gameBase, serialiseState(), remote);
    gameBase = remote;
    gameBaseVersion = version;
    await applyStateLocked(target);
}

// ── Wait for changes made on other devices (long poll) ────────────────────────
async function gamePollLoop(gameId) {
    const active = () => inGame() && gameInfo.id === gameId;
    while (active()) {
        try {
            const r = await apiFetch(`game/state?since=${gameBaseVersion}&wait=25`, {
                timeoutMs: 40000,
            });
            if (!active()) return;

            if (r.status === 200) {
                if (r.data.id !== gameId) return gameLost('unauthorized');
                await withStateLock(() => gameReceiveLocked(r.data.state, r.data.version));
                if (gameSync === 'offline') setGameSync('ok');
            } else if (r.status === 204) {
                if (gameSync === 'offline') setGameSync('ok');
            } else if (r.status === 404) {
                return gameLost('reset');
            } else if (r.status === 401) {
                return gameLost('unauthorized');
            } else {
                await sleep(5000);
            }
        } catch (_) {
            if (!active()) return;
            setGameSync('offline');
            await sleep(5000);
        }
    }
}

// ── The joined game is gone (ended) or the token no longer fits ───────────────
// Back to the start: to "hider or seeker" if a game is running, else to the
// start screen.
async function gameLost(kind, { silent = false } = {}) {
    if (!inGame()) return;
    gameInfo = null;
    gameBase = null;
    apiSetToken(null);
    roleRemember(null);
    await refreshServerStatus();
    await enterHome(serverGame ? 'role' : 'start');
    if (appMode === 'home' && homeScreen === 'start') modeRemember(null);

    if (!silent) {
        await infoDialog(
            t('game_ended_title'),
            esc(t(kind === 'reset' ? 'game_was_reset' : 'game_token_invalid')),
        );
    }
}

// ── Keep up with what happens to the game elsewhere ───────────────────────────
async function refreshServerStatus() {
    const status = await apiStatus();
    // unreachable – keep the last known status
    if (status) serverGame = status.game ?? null;
}

// Every 20 seconds, for the devices that are not in the game (those hear of
// everything through the game itself)
async function gameWatchStatus() {
    const watching = () => !_modeBusy && !inGame() && (appMode === 'home' || appMode === 'play');
    if (!watching()) return;
    await refreshServerStatus();
    if (!serverGame || appMode === 'home') await mapsRefresh();
    if (!watching()) return;

    // The start screens say what there is to play
    if (appMode === 'home') {
        if (homeScreen === 'role' && !serverGame && !dialogOpen()) {
            homeScreen = 'start';
            modeRemember(null);
        }
        return homeRender();
    }

    // A hider: the game was ended, or another one started in its place
    const mine = roleIn(serverGame?.id) === 'hider';
    if (!mine) {
        return modeChange(async () => {
            roleRemember(null);
            await enterHome(serverGame ? 'role' : 'start');
            if (homeScreen === 'start') modeRemember(null);
            setStatus(t('status_game_over'), 'ok');
        });
    }
    // … or put on another map (or its map could not be loaded before)
    const shown = lobbyMap ? `${lobbyMap.id}/${lobbyMap.version}` : null;
    if (shown !== `${serverGame.id}/${serverGame.mapVersion}`) await enterHider();
}

// ── The game panel ────────────────────────────────────────────────────────────
function renderGamePanel() {
    applyModeUi();
    const el = document.getElementById('gamePanel');
    const status = (dot, html) => `
        <div class="game-status">
            <span class="game-dot ${dot}"${dot === '' ? ' id="gameDot"' : ''}></span>
            <span>${html}</span>
        </div>`;

    if (inGame()) {
        el.innerHTML = `
            ${status('', `<b>${esc(gameInfo.name)}</b> · <span id="gameSyncText"></span>`)}
            <button class="ghost wide" onclick="gameChangeMapDialog()">${t('btn_game_change_map')}</button>
            <button class="ghost game-danger wide" onclick="gameResetDialog()">${t('btn_game_end')}</button>`;
        setGameSync(gameSync);
    } else if (appMode === 'play' && serverGame) {
        el.innerHTML = `
            ${status('locked', tf('game_running', `<b>${esc(serverGame.name)}</b>`))}
            <div class="game-hint">${t(lobbyMap ? 'game_running_hint' : 'game_map_unavailable')}</div>`;
    } else {
        el.innerHTML = '';
    }
}

function setGameSync(state) {
    gameSync = state;
    const dot = document.getElementById('gameDot');
    const text = document.getElementById('gameSyncText');
    if (dot) dot.className = 'game-dot ' + state;
    if (text) text.textContent = t('game_sync_' + state);
}

function apiErrorText(r) {
    return r?.data?.message ?? tf('err_generic', r?.status ?? '?');
}

// Options for a "which map?" field, the one used last on this device first
function mapChoice() {
    const last = localStorage.getItem(LAST_MAP_KEY);
    return {
        options: mapList.map((m) => ({ value: m.id, label: m.name })),
        value: (mapList.find((m) => m.id === last) ?? mapList[0]).id,
    };
}

// The saved map with this id → { name, state }, or { error } for a dialog
async function mapFetch(id) {
    const r = await apiFetch(`presets/${id}`, { timeoutMs: 20000 });
    if (r.ok) return { name: r.data.name, state: setupOnly(r.data.state) };
    await mapsRefresh();
    return { error: r.status === 404 ? t('err_map_gone') : apiErrorText(r) };
}

// ── Dialog: start a game on a saved map ───────────────────────────────────────
// (from the start screen, when no game is running – modes.js)
async function gameStartDialog() {
    if (appMode !== 'home') return;
    if (!mapList.length) return;
    const today = new Date().toISOString().slice(0, 10);
    const choice = mapChoice();
    const suggest = (mapId) => `${mapList.find((m) => m.id === mapId)?.name ?? ''} ${today}`.trim();
    let suggested = suggest(choice.value);

    await showDialog({
        title: t('start_title'),
        bodyHtml: `<p>${t('start_body')}</p>`,
        fields: [
            {
                id: 'map',
                type: 'select',
                label: t('start_map'),
                ...choice,
                // The suggested name follows the map, unless it was edited
                onChange: (inputs) => {
                    if (inputs.name.value !== suggested) return;
                    suggested = suggest(inputs.map.value);
                    inputs.name.value = suggested;
                },
            },
            { id: 'name', label: t('start_name'), value: suggested },
            {
                id: 'password',
                label: t('start_password'),
                hint: t('start_password_hint'),
            },
        ],
        okLabel: t('btn_start_confirm'),
        cancelLabel: t('btn_home_back'),
        onOk: async ({ map: mapId, name, password }) => {
            name = name.trim();
            if (!name) return { error: t('err_name_required') };
            if (!password) return { error: t('err_password_required') };

            const chosen = await mapFetch(mapId);
            if (chosen.error) return chosen;
            const r = await apiFetch('game', {
                method: 'POST',
                body: { name, password, state: chosen.state },
                timeoutMs: 20000,
            });
            if (r.status === 409) {
                // started on another device in the meantime: that one is played
                await refreshServerStatus();
                if (serverGame && appMode === 'home') {
                    modeRemember('play');
                    homeScreen = 'role';
                    homeRender();
                    setStatus(t('err_game_exists'), 'error');
                    return true;
                }
                return { error: t('err_game_exists') };
            }
            if (r.status !== 201) return { error: apiErrorText(r) };

            // The game is there: on to "hider or seeker". Whoever started it
            // has its password on this device already.
            apiSetToken(r.data.token);
            localStorage.setItem(LAST_MAP_KEY, mapId);
            await refreshServerStatus();
            serverGame ??= { id: r.data.id, name: r.data.name };
            if (appMode === 'home') {
                modeRemember('play');
                homeScreen = 'role';
                homeRender();
            }
            setStatus(tf('status_game_started', name), 'ok');
            return true;
        },
    });
}

// ── Dialog: put the running game on another (or a corrected) map ──────────────
// Everything asked and answered so far stays.
async function gameChangeMapDialog() {
    if (!inGame()) return;
    await mapsRefresh();
    if (!mapList.length) {
        setStatus(t('err_no_maps'), 'error');
        return;
    }

    await showDialog({
        title: t('change_map_title'),
        bodyHtml: `<p>${t('change_map_body')}</p>`,
        fields: [{ id: 'map', type: 'select', label: t('start_map'), ...mapChoice() }],
        okLabel: t('btn_change_map_confirm'),
        onOk: async ({ map: mapId }) => {
            const chosen = await mapFetch(mapId);
            if (chosen.error) return chosen;
            if (!inGame()) return true;

            localStorage.setItem(LAST_MAP_KEY, mapId);
            setStatus(tf('status_loading', chosen.name), 'loading');
            // Saved to the server – and so to everybody else – like any edit
            await applyState(withSetupOf(serialiseState(), chosen.state));
            if (gameZoneActive()) gzFitZone();
            setStatus(tf('status_map_changed', chosen.name), 'ok');
            return true;
        },
    });
}

// ── Dialog: the password of the game, for a seeker ────────────────────────────
// Resolves 'joined' when the game was joined.
function seekerPasswordDialog() {
    if (!serverGame || appMode !== 'home') return null;
    const game = serverGame;
    return showDialog({
        title: t('gate_title'),
        bodyHtml: `<p>${tf('gate_body', `<b>${esc(game.name)}</b>`)}</p>`,
        fields: [
            {
                id: 'password',
                type: 'password',
                label: t('gate_password'),
                autocomplete: 'current-password',
            },
        ],
        okLabel: t('btn_gate_join'),
        cancelLabel: t('btn_home_back'),
        onOk: async ({ password }) => {
            if (!password) return { error: t('err_password_required') };
            const r = await apiFetch('game/login', {
                method: 'POST',
                body: { password },
                timeoutMs: 20000,
            });
            if (r.status === 401) return { error: t('err_bad_password') };
            if (r.status === 404) {
                // ended in the meantime
                await refreshServerStatus();
                if (appMode === 'home' && !serverGame) {
                    homeScreen = 'start';
                    modeRemember(null);
                    homeRender();
                }
                return 'gone';
            }
            if (r.status !== 200) return { error: apiErrorText(r) };

            apiSetToken(r.data.token);
            return (await gameEnter()) ? 'joined' : { error: tf('err_generic', 'join') };
        },
    });
}

// ── Dialog: reset / end the game (no password needed, by design) ──────────────
// Resolves true when the game was reset.
async function gameResetDialog() {
    await refreshServerStatus();
    if (!serverGame) {
        if (appMode === 'home') homeScreen = 'start';
        renderGamePanel();
        return false;
    }
    const name = serverGame.name;

    const result = await showDialog({
        title: t('reset_title'),
        bodyHtml: `
            <div class="dlg-warning">${t('reset_warning')}</div>
            <p>${tf('reset_body', `<b>${esc(name)}</b>`)}</p>`,
        fields: [
            {
                id: 'confirm',
                label: tf('reset_confirm_label', `<b class="dlg-code">${esc(name)}</b>`),
            },
        ],
        requireText: name,
        okLabel: t('btn_reset_confirm'),
        danger: true,
        onOk: async ({ confirm }) => {
            const r = await apiFetch('game/reset', {
                method: 'POST',
                body: { confirm },
                timeoutMs: 20000,
            });
            if (r.data?.error === 'confirm_mismatch') return { error: t('err_confirm_mismatch') };
            if (r.status !== 200 && r.status !== 404) return { error: apiErrorText(r) };
            return true;
        },
    });
    if (result !== true) return false;

    if (inGame()) {
        await gameLost('reset', { silent: true });
    } else {
        // (from "hider or seeker": back to the start screen, where a new one
        // can be started)
        roleRemember(null);
        await refreshServerStatus();
        await mapsRefresh();
        if (appMode === 'home' && !serverGame) {
            homeScreen = 'start';
            modeRemember(null);
        }
        renderGamePanel();
    }
    setStatus(t('status_game_reset'), 'ok');
    return true;
}
