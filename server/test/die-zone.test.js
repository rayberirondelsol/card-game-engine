// Dice in zones (branch dice-zone-snap): a standard die, a custom die or a hit die that is
// dropped on a zone which LISTS 'die' in `accepts` snaps into the nearest free slot, keeps its
// value, and counts against the zone's capacity.
//
// Run with: npm test  (node --test, no test framework dependency)
//
// **Compatibility rule that these tests pin down:** `accepts` absent or empty means "takes
// everything" for cards and assets (unchanged), but **not for dice**. A die is only taken by a zone
// that names `die` explicitly. The zones of every existing game (Townsfolk Tussle) list `card` or
// `asset` or nothing, so nothing there snaps a die, and a die resting on such a zone is not counted
// (it would otherwise change `capacity`, `require_zone`, `clear_zone` of a running game).

import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  zoneAccepts, zoneRejects, zoneTakesDice, snapDie, dieDockSize, zoneOccupants, countInZone,
} = await import('../../shared/zoneGeometry.js');
const { executeSequenceWithLog } = await import('../../shared/sequenceExecutor.js');

/** Three dice boxes in a row, 100 wide each: slot centres at x = 50, 150, 250, y = 50. */
const THREE = (over = {}) => ({
  id: 'z', label: 'Würfelfeld', x: 0, y: 0, width: 300, height: 100, accepts: ['die'], layout: 'slots', snap: true,
  slots: [{ n: 1, relX: 1 / 6, relY: 0.5 }, { n: 2, relX: 0.5, relY: 0.5 }, { n: 3, relX: 5 / 6, relY: 0.5 }], ...over,
});
const die = (x, y, extra = {}) => ({ id: `d${x}`, type: 'd6', value: 4, x, y, ...extra });

test('accepts: only an explicit `die` takes a die; empty or absent accepts does not', () => {
  assert.equal(zoneAccepts({ accepts: ['die'] }, 'die'), true);
  assert.equal(zoneAccepts({ accepts: ['card', 'die'] }, 'die'), true);
  assert.equal(zoneAccepts({ accepts: [] }, 'die'), false);
  assert.equal(zoneAccepts({}, 'die'), false);
  assert.equal(zoneAccepts({ accepts: ['card'] }, 'die'), false);
  assert.equal(zoneAccepts({ accepts: ['asset'] }, 'die'), false);
  assert.equal(zoneTakesDice({ accepts: ['die'] }), true);
  assert.equal(zoneTakesDice({ accepts: [] }), false);
  assert.equal(zoneTakesDice(null), false);
});

test('accepts: cards and assets behave exactly as before', () => {
  assert.equal(zoneAccepts({}, 'card'), true);
  assert.equal(zoneAccepts({ accepts: [] }, 'asset'), true);
  assert.equal(zoneAccepts({ accepts: ['die'] }, 'card'), false);   // a dice-only zone refuses cards
  assert.equal(zoneAccepts({ accepts: ['card'] }, 'asset'), false);
  assert.match(zoneRejects({ label: 'Z', accepts: ['card'] }, 'die', 0), /does not accept/);
  assert.equal(zoneRejects(THREE(), 'die', 0), null);
});

test('snapDie: a die dropped between slots snaps to the nearest slot and keeps its value', () => {
  const d = die(140, 80);
  const hit = snapDie([THREE()], d, []);
  assert.equal(hit.snapped, true);
  assert.deepEqual({ x: hit.x, y: hit.y }, { x: 150, y: 50 });
  assert.equal(d.value, 4);   // the function does not touch the die
});

test('snapDie: an occupied slot is skipped, the next nearest free one is taken', () => {
  const other = die(150, 50, { id: 'other' });
  const hit = snapDie([THREE()], die(155, 55), [other]);
  assert.equal(hit.snapped, true);
  assert.ok((hit.x === 50 || hit.x === 250) && hit.y === 50, `took ${hit.x}`);
});

test('snapDie: a token on a slot blocks it for a die (tokens and dice share the places)', () => {
  const token = { id: 't', assetId: 'a', x: 50, y: 50 };
  const hit = snapDie([THREE()], die(60, 60), [token]);
  assert.notEqual(hit.x, 50);
});

test('snapDie: a zone without `die` in accepts does not snap (existing games)', () => {
  for (const accepts of [[], ['card'], ['asset'], undefined]) {
    const z = THREE({ accepts });
    if (accepts === undefined) delete z.accepts;
    const hit = snapDie([z], die(140, 80), []);
    assert.equal(hit.snapped, false, JSON.stringify(accepts));
    assert.deepEqual({ x: hit.x, y: hit.y }, { x: 140, y: 80 });
  }
});

test('snapDie: outside every zone nothing snaps; a zone without snap leaves the drop point', () => {
  assert.equal(snapDie([THREE()], die(900, 900), []).snapped, false);
  const hit = snapDie([THREE({ snap: false })], die(140, 80), []);
  assert.equal(hit.snapped, false);
});

test('occupants: a die counts against a dice zone, not against one that does not take dice', () => {
  const dz = THREE();
  const plain = THREE({ accepts: [] });
  const state = { cards: [], tokens: [], dice: [die(150, 50)], customDice: [die(250, 50, { id: 'c', currentFace: 2 })], hitDice: [] };
  assert.equal(zoneOccupants(dz, state).length, 2);
  assert.equal(countInZone(dz, ...[state.cards, state.tokens, state.dice, state.customDice]), 2);
  assert.equal(zoneOccupants(plain, state).length, 0, 'compatibility: dice are invisible to zones that do not list die');
});

test('capacity: a die fills a slot, so a token is refused by a full dice zone', () => {
  const zone = { id: 'z1', label: 'Sanduhr', x: 0, y: 0, width: 100, height: 100, accepts: ['die', 'asset'], layout: 'slots', snap: true, capacity: 1, slots: [{ n: 1, relX: 0.5, relY: 0.5 }] };
  const assets = [{ id: 'a', name: 'Disc', type: 'token', image_path: '/d.png', width: 40, height: 40 }];
  const state = { dice: [die(50, 50)] };
  const { state: after, log } = executeSequenceWithLog(state, [{ type: 'place_asset', assetName: 'Disc', targetZoneLabel: 'Sanduhr' }], [zone], { assets });
  assert.equal(log[0].status, 'skipped');
  assert.match(log[0].reason, /full/);
  assert.equal((after.tokens || []).length, 0);
  assert.equal(after.dice[0].value, 4, 'the sequence leaves the die untouched');
});

test('capacity compatibility: in a zone that does not list die, a resting die is not counted', () => {
  const zone = { id: 'z1', label: 'Ablage', x: 0, y: 0, width: 100, height: 100, accepts: ['asset'], layout: 'slots', snap: true, slots: [{ n: 1, relX: 0.5, relY: 0.5 }] };
  const assets = [{ id: 'a', name: 'Disc', type: 'token', image_path: '/d.png', width: 40, height: 40 }];
  const { log } = executeSequenceWithLog({ dice: [die(50, 50)] }, [{ type: 'place_asset', assetName: 'Disc', targetZoneLabel: 'Ablage' }], [zone], { assets });
  assert.equal(log[0].status, 'ok', log[0].reason);
});

test('dieDockSize: fits the slot, never larger than the gap between slots, clamped', () => {
  assert.equal(dieDockSize(THREE()), 90);                               // 100 high, slots 100 apart -> 100 - 10
  assert.equal(dieDockSize(THREE({ width: 120, slots: [{ n: 1, relX: 0.25, relY: 0.5 }, { n: 2, relX: 0.75, relY: 0.5 }] })), 50); // gap 60 -> 50
  assert.equal(dieDockSize({ x: 0, y: 0, width: 92, height: 92, accepts: ['die'] }), 82);   // single box: 92 - 10
  assert.equal(dieDockSize({ x: 0, y: 0, width: 400, height: 400, accepts: ['die'] }), 96);  // clamp up
  assert.equal(dieDockSize({ x: 0, y: 0, width: 20, height: 20, accepts: ['die'] }), 24);    // clamp down
});

test('compatibility: no zone of the Townsfolk Tussle setups (production extracts) takes dice, so no die snaps there', async () => {
  const { readFileSync } = await import('node:fs');
  let seen = 0;
  for (const f of ['auslagen-kurzpartie.json', 'doerflerzahl-kurzpartie.json', 'setupwahl-kurzpartie.json']) {
    const fx = JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'));
    const zones = Array.isArray(fx.zones) ? fx.zones : [];
    for (const z of zones) {
      seen++;
      assert.equal(zoneTakesDice(z), false, `${f}: ${z.label}`);
      assert.equal(snapDie([z], die(z.x + 5, z.y + 5), []).snapped, false, `${f}: ${z.label}`);
    }
  }
  assert.ok(seen > 30, `read ${seen} zones`);
});
