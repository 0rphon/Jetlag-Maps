'use strict';

// Browser tests of drawing a play area by hand in the map maker: the bar with
// its buttons on the map, and the corners that can be moved, deleted and
// added in between.

const {
    test,
    expect,
    useStack,
    open,
    tab,
    state,
    status,
    chooseCity,
    expectOutside,
    expectClear,
    clickMap,
    touchDrag,
    screenPoint,
    showOnMap,
} = require('./helpers');

useStack();

const bar = (page) => page.locator('#drawBar');
const button = (page, name) => bar(page).getByRole('button', { name });
const corners = (page) => page.locator('.gz-handle.corner');
const mids = (page) => page.locator('.gz-handle.mid');
// The corners as they are being drawn, rounded to about ten metres
const drawn = (page) =>
    page.evaluate(() => gzDrawPoints.map((point) => point.map((v) => +v.toFixed(4))));
// … and of the areas that are part of the map
const saved = async (page) =>
    (await state(page)).gz.map((spec) =>
        spec
            .slice(2)
            .split(';')
            .map((pair) => pair.split(',').map((v) => +(+v).toFixed(4))),
    );
const tapMap = async (page, place) => {
    const at = await screenPoint(page, place);
    await page.touchscreen.tap(at.x, at.y);
};
// (a tap is right to a pixel, which is 25 m here)
const near = (got, want) =>
    Math.abs(got[0] - want[0]) < 0.0006 && Math.abs(got[1] - want[1]) < 0.0006;
const same = (got, want) => got.length === want.length && got.every((p, i) => near(p, want[i]));
const expectDrawn = async (page, want) => {
    const got = await drawn(page);
    expect(same(got, want), JSON.stringify(got)).toBe(true);
};
const expectSaved = async (page, want) => {
    const got = await saved(page);
    expect(
        got.length === want.length && got.every((area, i) => same(area, want[i])),
        JSON.stringify(got),
    ).toBe(true);
};

const A = [52.52, 13.36];
const B = [52.52, 13.44];
const C = [52.48, 13.44];
const D = [52.48, 13.36];

async function startDrawing(page) {
    await chooseCity(page, 'Berlin');
    await showOnMap(page, [52.5, 13.4], 12);
    await tab(page, 'setup');
    await page.click('#gzDrawBtn');
}

test('on a phone the buttons for drawing an area are on the map; corners are tapped, taken back, and the area is closed with "Done"', async ({
    browser,
}) => {
    const page = await open(browser, { mode: 'maker', phone: true });
    await expect(bar(page)).toBeHidden();
    await startDrawing(page);

    // The panel is out of the way – and what it takes to draw is on the map
    await expect(page.locator('body')).not.toHaveClass(/sheet-open/);
    await expect(bar(page)).toBeVisible();
    await expect(bar(page)).toContainText('New area');
    await expect(bar(page)).toContainText('0 corners');
    await expect(bar(page)).toContainText('Tap the map to set the corners');
    await expect(button(page, 'Cancel')).toBeEnabled();
    for (const name of [/Undo/, 'Delete', /Done/]) await expect(button(page, name)).toBeDisabled();
    // (the bar is above the tabs, inside the window)
    const box = await bar(page).boundingBox();
    const tabs = await page.locator('#tabbar').boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);
    expect(box.x).toBeGreaterThanOrEqual(0);

    // Two corners are not an area yet
    await tapMap(page, A);
    await expect(bar(page)).toContainText('1 corner');
    await expect(bar(page)).not.toContainText('1 corners');
    await tapMap(page, B);
    await expect(corners(page)).toHaveCount(2);
    await expect(mids(page)).toHaveCount(1);
    await expect(button(page, /Done/)).toBeDisabled();
    await expect(button(page, /Undo/)).toBeEnabled();

    // … three are
    await tapMap(page, C);
    await expect(bar(page)).toContainText('3 corners');
    await expect(bar(page)).toContainText('Drag a corner to move it');
    await expect(button(page, /Done/)).toBeEnabled();
    // (a dot on every side, the one that closes the area included)
    await expect(mids(page)).toHaveCount(3);
    await tapMap(page, D);
    await expect(corners(page)).toHaveCount(4);
    await expectDrawn(page, [A, B, C, D]);

    // "Undo" takes back one step after the other
    await button(page, /Undo/).click();
    await button(page, /Undo/).click();
    await expectDrawn(page, [A, B]);
    await expect(button(page, /Done/)).toBeDisabled();
    await tapMap(page, C);
    await tapMap(page, D);
    await expectDrawn(page, [A, B, C, D]);

    // Nothing is part of the map before "Done"
    expect((await state(page)).gz).toEqual([]);
    await button(page, /Done/).click();
    await expect(status(page)).toHaveText('Play area: Custom area 1 added');
    await expect(bar(page)).toBeHidden();
    await expect(corners(page)).toHaveCount(0);
    await expect(mids(page)).toHaveCount(0);
    await expectSaved(page, [[A, B, C, D]]);
    await expectClear(page, [52.5, 13.4]);
    await expectOutside(page, [52.5, 13.47]);
    await tab(page, 'setup');
    await expect(page.locator('#gzList .item')).toHaveCount(1);
    await expect(page.locator('#gzList .item')).toContainText('Custom area 1');
    await expect(page.locator('#gzDrawBtn')).toHaveText('✏️ Draw an area');

    // "Cancel" leaves the map as it is
    await page.click('#gzDrawBtn');
    await tapMap(page, [52.55, 13.4]);
    await tapMap(page, [52.56, 13.4]);
    await tapMap(page, [52.56, 13.42]);
    await button(page, 'Cancel').click();
    await expect(status(page)).toHaveText('Drawing cancelled');
    await expect(bar(page)).toBeHidden();
    await expect(corners(page)).toHaveCount(0);
    await expectSaved(page, [[A, B, C, D]]);
});

test('a corner is dragged to another place, or tapped and deleted; the dots between two corners add one', async ({
    browser,
}) => {
    const page = await open(browser, { mode: 'maker', phone: true });
    await startDrawing(page);
    for (const place of [A, B, C, D]) await tapMap(page, place);
    await expect(corners(page)).toHaveCount(4);

    // A finger drags a corner: the map stays where it is, the corner goes along
    const B2 = [52.535, 13.45];
    const view = () => page.evaluate(() => [map.getCenter().lat, map.getCenter().lng]);
    const before = await view();
    await touchDrag(page, B, B2);
    await expect.poll(async () => near((await drawn(page))[1], B2)).toBe(true);
    expect(await view()).toEqual(before);
    expect((await drawn(page)).length).toBe(4);
    // … with its handle, and the dots on its two sides
    const handle = await corners(page).nth(1).boundingBox();
    const at = await screenPoint(page, B2);
    expect(Math.abs(handle.x + handle.width / 2 - at.x)).toBeLessThan(3);
    expect(Math.abs(handle.y + handle.height / 2 - at.y)).toBeLessThan(3);
    await expect(mids(page)).toHaveCount(4);
    // (dragging is not tapping: nothing is picked, no corner was added)
    await expect(page.locator('.gz-handle.picked')).toHaveCount(0);
    await button(page, /Undo/).click();
    await expectDrawn(page, [A, B, C, D]);
    await touchDrag(page, B, B2);
    await expect.poll(async () => near((await drawn(page))[1], B2)).toBe(true);

    // A tap picks a corner – "Delete" takes it away
    await expect(button(page, 'Delete')).toBeDisabled();
    await tapMap(page, C);
    await expect(page.locator('.gz-handle.picked')).toHaveCount(1);
    await expect(bar(page)).toContainText('Corner 3 of 4 is picked');
    await expect(button(page, 'Delete')).toBeEnabled();
    expect((await drawn(page)).length).toBe(4); // (the tap was not a new corner)
    // … a second tap lets go of it again
    await tapMap(page, C);
    await expect(page.locator('.gz-handle.picked')).toHaveCount(0);
    await expect(button(page, 'Delete')).toBeDisabled();
    await tapMap(page, C);
    await button(page, 'Delete').click();
    await expect(corners(page)).toHaveCount(3);
    await expectDrawn(page, [A, B2, D]);
    await expect(button(page, 'Delete')).toBeDisabled();
    await button(page, /Undo/).click();
    await expect(corners(page)).toHaveCount(4);

    // The dot in the middle of a side: a tap makes it a corner, which is
    // picked – one more tap on "Delete" if it was a slip
    const AD = [(A[0] + D[0]) / 2, A[1]];
    await tapMap(page, AD);
    await expect(corners(page)).toHaveCount(5);
    await expect(bar(page)).toContainText('Corner 5 of 5 is picked');
    expect(near((await drawn(page))[4], AD)).toBe(true);
    await button(page, 'Delete').click();
    await expect(corners(page)).toHaveCount(4);
    // … and dragged, it is a corner where the finger lets go
    const CD = [C[0], (C[1] + D[1]) / 2];
    const DENT = [52.465, 13.4];
    await touchDrag(page, CD, DENT);
    await expect.poll(async () => (await drawn(page)).length).toBe(5);
    expect(near((await drawn(page))[3], DENT)).toBe(true);
    await expect(page.locator('.gz-handle.picked')).toHaveCount(0);
    // (one step for "Undo", like every other change)
    await button(page, /Undo/).click();
    expect((await drawn(page)).length).toBe(4);
    await touchDrag(page, CD, DENT);
    await expect.poll(async () => (await drawn(page)).length).toBe(5);

    // Corners that are close together on the screen have no dot between
    // them – zoomed in, there is room for it
    await tapMap(page, [52.474, 13.36]);
    await expect(corners(page)).toHaveCount(6);
    await expect(mids(page)).toHaveCount(5);
    await page.evaluate(() => void map.setView([52.474, 13.36], 14, { animate: false }));
    await expect(mids(page)).toHaveCount(6);
    await page.evaluate(() => void map.setView([52.5, 13.4], 12, { animate: false }));
    await expect(mids(page)).toHaveCount(5);
    expect((await drawn(page)).length).toBe(6);

    await button(page, /Done/).click();
    await expect(status(page)).toHaveText('Play area: Custom area 1 added');
    const [area] = await saved(page);
    expect(area.length).toBe(6);
    expect(near(area[1], B2)).toBe(true);
    expect(near(area[3], DENT)).toBe(true);
});

test('an area that was drawn can be changed later: its corners come back', async ({ browser }) => {
    const page = await open(browser, { mode: 'maker', phone: true });
    await startDrawing(page);
    for (const place of [A, B, C, D]) await tapMap(page, place);
    await button(page, /Done/).click();
    await expect(status(page)).toHaveText('Play area: Custom area 1 added');

    // The ✏️ of its entry in the list
    await tab(page, 'setup');
    const entry = page.locator('#gzList .item');
    await entry.locator('[data-act="edit"]').click();
    await expect(page.locator('body')).not.toHaveClass(/sheet-open/);
    await expect(bar(page)).toContainText('Custom area 1');
    await expect(bar(page)).toContainText('4 corners');
    await expect(corners(page)).toHaveCount(4);
    await expectDrawn(page, [A, B, C, D]);
    // (all of it is in view)
    for (const place of [A, B, C, D]) {
        const at = await screenPoint(page, place);
        expect(at.x).toBeGreaterThan(0);
        expect(at.x).toBeLessThan(page.viewportSize().width);
        expect(at.y).toBeGreaterThan(0);
    }
    await expect(button(page, /Undo/)).toBeDisabled();
    await expect(button(page, /Done/)).toBeEnabled();

    // "Cancel": it stays as it was
    const C2 = [52.47, 13.45];
    await touchDrag(page, C, C2);
    await expect.poll(async () => near((await drawn(page))[2], C2)).toBe(true);
    await button(page, 'Cancel').click();
    await expectSaved(page, [[A, B, C, D]]);

    // "Done": the same area, with its new corners
    await tab(page, 'setup');
    await entry.locator('[data-act="edit"]').click();
    await touchDrag(page, C, C2);
    await expect.poll(async () => near((await drawn(page))[2], C2)).toBe(true);
    await tapMap(page, A);
    await button(page, 'Delete').click();
    await button(page, /Done/).click();
    await expect(status(page)).toHaveText('Play area: Custom area 1 changed');
    const [area] = await saved(page);
    expect(area.length).toBe(3);
    expect(near(area[0], B)).toBe(true);
    expect(near(area[1], C2)).toBe(true);
    await tab(page, 'setup');
    await expect(entry).toHaveCount(1);
    await expect(entry).toContainText('Custom area 1');
    expect(await page.evaluate(() => gameZoneContains(52.515, 13.365))).toBe(false); // was A's corner
    expect(await page.evaluate(() => gameZoneContains(52.5, 13.43))).toBe(true);

    // An area with fewer than three corners is none: nothing changes
    await entry.locator('[data-act="edit"]').click();
    await tapMap(page, B);
    await button(page, 'Delete').click();
    await expect(button(page, /Done/)).toBeDisabled();
    await tab(page, 'setup');
    await expect(page.locator('#gzDrawBtn')).toHaveText('✓ Done (2 points)');
    await page.click('#gzDrawBtn');
    await expect(status(page)).toHaveText('Drawing cancelled');
    expect((await saved(page))[0].length).toBe(3);

    // Removing the area that is being changed ends the drawing
    await entry.locator('[data-act="edit"]').click();
    await expect(bar(page)).toBeVisible();
    await tab(page, 'setup');
    await entry.locator('[data-act="remove"]').click();
    await expect(entry).toHaveCount(0);
    await expect(corners(page)).toHaveCount(0);
    await tab(page, 'map');
    await expect(bar(page)).toBeHidden();
    expect((await state(page)).gz).toEqual([]);

    // Other kinds of areas have no corners to change
    await tab(page, 'setup');
    await page.fill('#gzInput', 'Berlin');
    await page.press('#gzInput', 'Enter');
    await expect(entry).toHaveCount(1);
    await expect(entry.locator('[data-act="edit"]')).toHaveCount(0);
});

test('on a wide screen the bar is beside the panel; mouse and keyboard do what fingers do', async ({
    browser,
}) => {
    const page = await open(browser, { mode: 'maker' });
    await startDrawing(page);
    await expect(bar(page)).toBeVisible();
    const box = await bar(page).boundingBox();
    const panel = await page.locator('#sheet').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(panel.x + panel.width);

    for (const place of [A, B, C, D]) await clickMap(page, place);
    await expect(corners(page)).toHaveCount(4);
    // the button of the panel counts along, and finishes as well
    await expect(page.locator('#gzDrawBtn')).toHaveText('✓ Done (4 points)');

    // Dragged with the mouse
    const B2 = [52.53, 13.45];
    const from = await screenPoint(page, B);
    const to = await screenPoint(page, B2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => near((await drawn(page))[1], B2)).toBe(true);

    // Picked with a click; Escape lets go, Delete deletes
    await clickMap(page, C);
    await expect(page.locator('.gz-handle.picked')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.gz-handle.picked')).toHaveCount(0);
    await expect(bar(page)).toBeVisible();
    await clickMap(page, C);
    await page.keyboard.press('Delete');
    await expect(corners(page)).toHaveCount(3);

    await page.click('#gzDrawBtn');
    await expect(status(page)).toHaveText('Play area: Custom area 1 added');
    await expect(bar(page)).toBeHidden();
    expect((await saved(page))[0].length).toBe(3);

    // Switching to the game puts away what was being drawn
    await page.click('#gzDrawBtn');
    await clickMap(page, [52.55, 13.4]);
    await expect(corners(page)).toHaveCount(1);
    await page.evaluate(() => setMode('play'));
    await expect(corners(page)).toHaveCount(0);
    await expect(bar(page)).toBeHidden();
});
