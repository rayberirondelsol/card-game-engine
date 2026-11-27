/**
 * Zone geometry – shape, accepts, capacity, layout and snap (spec section 4).
 *
 * Pure functions, no React, no DOM: the setup sequence and the drag-and-drop
 * handler must agree on "is this object in that zone" down to the pixel, so
 * both ask the same function instead of each carrying its own rectangle test.
 *
 * A zone keeps its old geometry fields – `x`, `y`, `width`, `height` are the
 * bounding box, top-left anchored – for every shape. A circle is the inscribed
 * ellipse, a hexagon the inscribed hexagon. That way a zone drawn before M2
 * needs no migration and the editor keeps drawing one rectangle.
 *
 * Every new field is optional and every default reproduces the old behaviour:
 *   shape    absent → rect
 *   accepts  absent or empty → takes everything
 *   capacity absent → unlimited
 *   layout   absent → no fixed slots, spread along the longer axis (as before)
 *   snap     absent → a dropped object keeps its drop point
 */

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Bounding box of a zone, with the defaults the executor has always used. */
function box(zone) {
  const w = num(zone?.width, 100);
  const h = num(zone?.height, 140);
  return { x: num(zone?.x, 0), y: num(zone?.y, 0), w, h, cx: num(zone?.x, 0) + w / 2, cy: num(zone?.y, 0) + h / 2 };
}

/**
 * Die Maße, mit denen die Form einer Zone gezeichnet wird — oder `null`, wenn
 * es keine gibt (M31 EU/EO, der NaN-Befund).
 *
 * Eine verankerte Zone trägt kein gespeichertes `width`/`height`; ihre Maße
 * entstehen in `resolveZones` aus dem Ankerkasten. Beim **ersten** Rendern
 * liegt noch nichts auf dem Tisch, es gibt also keinen Anker, und die Zone
 * kommt ohne Geometrie zurück — gewollt, denn eine Zone zu verwerfen würde ein
 * fehlendes Asset verstecken. `ZoneShape` rechnete daraus `Math.max(1,
 * undefined)` = NaN und schrieb das in ein SVG-Attribut: gut 500
 * Konsolenfehler je Seitenaufruf, eine Runde lang, danach richtig.
 *
 * **`null` heißt „nicht zeichnen", nicht „mit Vorgabemaßen zeichnen".** `box()`
 * darüber setzt 0/0/100×140, weil das Treffen und Legen eine Antwort braucht;
 * als Rahmen wäre dieselbe Zahl eine Behauptung über einen Ort, an dem keine
 * Zone liegt — der Geisterrahmen aus EO. Sobald die Maße da sind, zeichnet die
 * nächste Runde sie, ohne dass hier etwas nachhilft.
 *
 * Eine Zone ohne Fläche ist ohnehin nicht da: `zoneContains` weist `w <= 0`
 * schon ab, sie nimmt nichts und fängt keinen Ablegevorgang. Das Aufrunden auf
 * 1 bleibt für die Zonen **mit** Fläche, damit eine 0,4 Punkte breite
 * Markerspur ihren Strich behält.
 */
export function drawableSize(width, height) {
  const w = num(width, 0);
  const h = num(height, 0);
  if (w <= 0 || h <= 0) return null;
  return { w: Math.max(1, w), h: Math.max(1, h) };
}

/** Centre of a zone – where objects go when nothing finer is configured. */
export function zoneCenter(zone) {
  const b = box(zone);
  return { x: b.cx, y: b.cy };
}

/** Wie weit die naechste Karte eines Ablagestapels herausschaut (M12.5). */
export const STACK_OFFSET = 6;

/**
 * Der Platz der `n`-ten Karte auf einem Ablagestapel (`layout: 'stack'`, M12.5).
 *
 * Auf der `Ablage` lagen sechs Bösewicht-Aktionskarten auf **exakt derselben
 * Koordinate**; die aufliegende Karte, die beim Mischen draußen bleiben muss,
 * war nicht mehr herauszugreifen. Übereinanderliegen ist bei `stack` der Zweck
 * (M8.9 Regel 2) — unsichtbar zu werden ist es nicht. Ein Stapel am Tisch ist
 * versetzt genug, dass man sieht, wie viele es sind.
 *
 * `zIndex` wird hier nicht angefasst: die zuletzt gelegte Karte liegt oben,
 * weil `topZIndex` (M8.9/D2) ihr den höchsten gibt. Der Versatz trägt das
 * mit — sie ist zugleich die, die am weitesten heraussteht.
 *
 * **Der Deckel ist keine Kosmetik.** Ob eine Karte „in" einer Zone liegt,
 * entscheidet `zoneContains` über ihren Mittelpunkt. Wandert der aus der Form,
 * findet `clear_zone` sie nicht mehr und `require_zone` sieht sie nicht — der
 * Ablagestapel verlöre seine unterste Karte an den Tisch. Ein Viertel der
 * kürzeren Seite liegt auch in einem Kreis und in einem Sechseck noch drin.
 *
 * **K4: der Deckel kennt jetzt die Form.** Der Bericht der sechsten Partie:
 * „nach etwa sechs Karten liegt alles deckungsgleich … was bei Karten wie
 * BÖSEWICHTSCHÄDEL (‚6 oder mehr Bösewicht-Aktionen auf dem Ablagestapel')
 * regelrelevant ist." Bei `min(w,h)/4` waren es für die 200×280 große `Ablage`
 * neun Lagen — knapp an der Zahl, auf die es ankommt.
 *
 * `/4` ist der Wert, der auch in einem Kreis und in einem Sechseck trägt. In
 * einem **Rechteck** liegt der Mittelpunkt noch bis knapp unter `min(w,h)/2`
 * drin; `0,45` lässt einen Rand und verdoppelt die Lagen. Die Form stand
 * ohnehin schon da, der Deckel hat nur nicht danach gefragt.
 *
 * ponytail: über dem Deckel laufen die weiteren Karten wieder deckungsgleich —
 * in einem Rechteck ab der fünfzehnten, im Kreis ab der neunten. Die oberste
 * bleibt greifbar (höchster zIndex). Wer mehr braucht, fächert in zwei
 * Richtungen statt in eine.
 */
export function stackPoint(zone, n = 0) {
  const c = zoneCenter(zone);
  const b = box(zone);
  const i = Number.isFinite(Number(n)) && Number(n) > 0 ? Math.floor(Number(n)) : 0;
  const share = String(zone?.shape || 'rect') === 'rect' ? 0.45 : 0.25;
  const d = Math.min(i * STACK_OFFSET, Math.min(b.w, b.h) * share);
  return { x: c.x + d, y: c.y + d };
}

/**
 * Is (x, y) inside the zone's shape? Real point-in-shape, not the bounding box:
 * for a circle or a hexagon the box corners stick out well beyond the figure,
 * and a token "in" a hex board space that visibly is not would be worse than no
 * shapes at all.
 *
 * Both tests run on the box-normalised offset u, v ∈ [0, 1] from the centre, so
 * a squashed circle is an ellipse and a squashed hexagon stays a hexagon.
 */
export function zoneContains(zone, x, y) {
  const b = box(zone);
  if (b.w <= 0 || b.h <= 0) return false;
  const u = Math.abs(x - b.cx) / (b.w / 2);
  const v = Math.abs(y - b.cy) / (b.h / 2);

  switch (String(zone?.shape || 'rect')) {
    case 'circle':
      return u * u + v * v <= 1;
    // Pointy-top: vertices top and bottom, full width at the waist.
    case 'hex':
    case 'hex-pointy':
      return u <= 1 && v <= 1 - u / 2;
    // Flat-top: the same hexagon turned by 90°, so u and v swap roles.
    case 'hex-flat':
      return v <= 1 && u <= 1 - v / 2;
    default:
      return u <= 1 && v <= 1;
  }
}

/**
 * Is this zone bound to the side of its anchor that is currently NOT showing?
 * (M10.13.) `resolveZones` decides that – a zone on its own has no way to know
 * – and leaves the answer on the zone, so every reader here is one comparison.
 *
 * `zoneContains` deliberately does not ask: it answers the pure question of
 * shape ("is this point in that hexagon"), and an away-facing zone is still
 * that hexagon. Whether it counts is a different question, and it is asked at
 * the three places below, which is everything that hit-tests, accepts or
 * counts.
 */
const facingAway = (zone) => zone?.facingAway === true;

/**
 * Wird diese Zone beim Spielen gezeichnet? (M15.5)
 *
 * Bis M15.5 wurden Zonen **nur im Mehrspielerraum** gezeichnet — am
 * Hotseat-Tisch war keine der dreissig sichtbar, weder Rahmen noch
 * Namensschild (Audit-Fund 8, Befund N5: der Spieler musste sich von Hand
 * merken, wem welche Ausruestungskarte gehoert). Umgekehrt zeichnete der Raum
 * **alle**, auch die sechzehn, die nur eine aufgedruckte Markerleiste
 * nachzeichnen und deren Namensschild breiter ist als die Zone selbst.
 *
 * Dasselbe Feld, das Raster seit M3b haben — mit dem **umgekehrten
 * Vorgabewert**, und das ist kein Versehen: ein Raster liegt ueber einem Brett,
 * auf dem meist schon eines aufgedruckt ist, eine Zone ueber nichts. „Feld
 * fehlt" heisst beim Raster darum „nicht zeichnen" und bei der Zone
 * „zeichnen". Beide Vorgaben geben das bisherige Verhalten wieder, wie jedes
 * neue Feld in dieser Datei.
 *
 * Nur ein ausdrueckliches `false` legt eine Zone still. Aus einer Zeichenkette
 * wird nicht geschlossen: still zu raten waere schlimmer als zu zeichnen.
 */
export function zoneShownInPlay(zone) {
  return !!zone && zone.showInPlay !== false;
}

/**
 * Wo das Namensschild einer Zone hängt (M16.1).
 *
 * Bis hierher stand es **im** Kasten oben links, also auf Platz 1. Bei der
 * `Buyin'/Beatin'-Leiste` verdeckte es 73 % des obersten
 * Reihenfolge-Plättchens — und auf dieser Leiste steht, wer als Erster dran
 * ist (Befund F1, `docs/partie8-zonen.md`). Dieselbe Ursache bei vier
 * weiteren Zonen (55 / 15 / 13 / 9 %).
 *
 * `ZONE_LABEL_HEIGHT` ist gemessen, nicht geschätzt: ein einzeiliges Schild
 * ist am laufenden Tisch 19 Weltpunkte hoch, dazu 2 Punkte Luft. Einzeilig
 * **muss** es sein — im Kasten brach es um, sobald der Name breiter war als
 * die Zone, und war dann 33 statt 19 Punkte hoch; mit zwei möglichen Höhen
 * hätte diese Rechnung zwei Antworten. `ZONE_LABEL_WIDTH` ist die Breite des
 * Streifens, gegen den geprüft wird: das breiteste Schild des Tisches misst
 * einzeilig 118 Weltpunkte.
 */
export const ZONE_LABEL_GAP = 2;
export const ZONE_LABEL_HEIGHT = 19 + ZONE_LABEL_GAP;
export const ZONE_LABEL_WIDTH = 120;

/**
 * Darf das Schild über den oberen Rand, oder muss es unter den unteren?
 *
 * Die Spec wollte „darüber, und wo darüber kein Platz ist (eine Zone am oberen
 * Rand des Bretts), darunter". Einen oberen Brettrand gibt es nicht: keine
 * Weltgrenze, keine Kamerabeschränkung, und seit M15.5/AS1 trägt keine
 * Kameraebene mehr `overflow-hidden` — ein Schild bei negativem `y` wird ganz
 * normal gezeichnet. Ins Leere stoßen kann es also nicht.
 *
 * Der Fall, der stattdessen zählt, ist nachgemessen: der Streifen über einer
 * Zone kann in die **Fläche einer anderen Zone** fallen, und damit auf ein
 * Stück, das dort liegt. Über der `Buyin'/Beatin'-Leiste` (y = 212,4) liegt
 * `Bösewicht-Platz` (y = 149,2 … 198,8) — 7,4 von 49,6 Punkten, also 15 % des
 * Bösewicht-Plättchens. „Immer oben" tauscht den Fehler aus, statt ihn zu
 * beheben.
 *
 * Gegen Kästen, nicht gegen Formen: das Schild ist ein Rechteck, und ein
 * Sechseck, dessen Ecke frei ist, wäre eine Genauigkeit, die niemand sieht.
 * Abgewandte Zonen zählen nicht mit — was nicht da ist, liegt nicht im Weg
 * (M10.13). Sind beide Seiten besetzt, bleibt es oben: dann ist keine Seite
 * besser, und oben ist die Regel.
 */
export function zoneLabelAbove(zone, zones = []) {
  if (!zone) return true;
  const b = box(zone);
  const strip = (top) => ({ x: b.x, y: top, w: Math.max(b.w, ZONE_LABEL_WIDTH), h: ZONE_LABEL_HEIGHT });
  const hits = (s) => (Array.isArray(zones) ? zones : []).some((other) => {
    if (!other || other === zone || (other.id && zone.id && other.id === zone.id)) return false;
    if (facingAway(other)) return false;
    const o = box(other);
    return s.x < o.x + o.w && o.x < s.x + s.w && s.y < o.y + o.h && o.y < s.y + s.h;
  });
  return !hits(strip(b.y - ZONE_LABEL_HEIGHT)) || hits(strip(b.y + b.h));
}

/** The zone under a point, or null. Later zones are drawn on top, so they win. */
export function zoneAt(zones, x, y) {
  if (!Array.isArray(zones)) return null;
  for (let i = zones.length - 1; i >= 0; i--) {
    if (!facingAway(zones[i]) && zoneContains(zones[i], x, y)) return zones[i];
  }
  return null;
}

/**
 * Die Farbnamen einer Zone und was sie am Bildschirm bedeuten.
 *
 * Lag bis M19.6 in `client/src/components/ZoneOverlay.jsx`. Seit `cardTint`
 * braucht sie eine zweite Stelle, und zwei Tabellen wären zwei Antworten
 * darauf, welches Grün gemeint ist (M6). `null` ist der Rückfall für eine Zone
 * ohne Farbe — der Rahmen, den sie heute schon bekommt.
 */
export const ZONE_COLOR_HEX = {
  red: '#ef4444',
  blue: '#3b82f6',
  green: '#22c55e',
  purple: '#a855f7',
  orange: '#f97316',
  yellow: '#eab308',
  null: '#94a3b8',
};

/**
 * Welche Farbe eine Karte trägt, weil sie dort liegt, wo sie liegt — oder
 * `null` (Spec M19.6).
 *
 * Der Befund der zehnten Partie: M18 unterscheidet angelegt von weggepackt über
 * die **Zone** (`color: "green"` gegen `null`), und das bleibt so — „angelegt"
 * ist eine Lage, kein Feld an der Karte. Unterschieden wurde dadurch aber die
 * *Fläche*, nicht die Karte: wer eine Karte ansieht, sieht ihr nichts an.
 *
 * Deshalb wird die Darstellung aus der **Lage** abgeleitet, und zwar hier und
 * nicht im JSX: der Client hat keine Testinfrastruktur. Gefragt wird `zoneAt` —
 * dieselbe Funktion, mit der `handleObjDragEnd` entscheidet, in welcher Zone
 * eine Karte landet; eine zweite Suche wäre eine zweite Antwort. Und weil
 * `zoneAt` von hinten sucht, gewinnt bei überlappenden Zonen die spätere.
 *
 * Eine Zone ohne Farbe gibt `null`, nicht den grauen Rückfall: `null` heißt
 * „diese Karte ist nichts Besonderes", und der Ruhezustand der Karte bleibt,
 * wie er ist. Ein unbekannter Farbname gibt ebenfalls `null` — eine geratene
 * Farbe wäre eine Aussage, die niemand getroffen hat.
 */
export function cardTint(zones, card) {
  const x = Number(card?.x);
  const y = Number(card?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const zone = zoneAt(zones, x, y);
  if (!zone?.color) return null;
  return ZONE_COLOR_HEX[zone.color] || null;
}

/**
 * `card` | `asset` | `die`. No list (or an empty one) is no restriction **for cards and assets**.
 *
 * **Dice are the exception: a zone takes a die only if it names `die` explicitly.** Dice never
 * snapped to or counted in a zone before, and every zone of an existing game lists `card`, `asset` or
 * nothing - "nothing" must not suddenly mean "dice too", or `capacity`, `require_zone` and the drop
 * behaviour of a running game would change. A dice box is made by writing `accepts: ['die']`.
 */
export function zoneAccepts(zone, kind) {
  const list = zone?.accepts;
  if (kind === 'die') return Array.isArray(list) && list.includes('die');
  if (!Array.isArray(list) || list.length === 0) return true;
  return list.includes(kind);
}

/** Does this zone name `die` in `accepts`? (The only zones dice snap to and are counted in.) */
export const zoneTakesDice = (zone) => zoneAccepts(zone, 'die');

/** The three kinds of dice at the table, in the order `getGameState` writes them. */
export const DICE_KEYS = ['dice', 'customDice', 'hitDice'];

/**
 * The object lists a zone counts and snaps against: cards and tokens always, **dice only if the zone
 * takes dice**. One answer for the executor (`occupancy`, `zoneRoom`) and the table (drop handlers).
 */
export function occupantLists(zone, state) {
  const lists = [state?.cards, state?.tokens];
  if (zoneTakesDice(zone)) for (const k of DICE_KEYS) lists.push(state?.[k]);
  return lists;
}

/** The objects (cards, tokens and - for dice zones - dice) that lie in the zone. */
export function zoneOccupants(zone, state) {
  return objectsInZone(zone, ...occupantLists(zone, state));
}

/**
 * Where a die dropped at (die.x, die.y) comes to rest: `{ x, y, snapped, zone }`.
 *
 * Only a zone that takes dice, snaps and has places claims the drop (the last such zone under the
 * point wins, like `zoneAt`). `others` are all other objects at the table (cards, tokens, other dice)
 * - the ones on a place keep it taken, so a die goes to the nearest FREE place exactly like a token.
 * Nothing about the die itself changes: value / face stay with the caller.
 */
export function snapDie(zones, die, others = []) {
  const stay = { x: die.x, y: die.y, snapped: false, zone: null };
  const zone = zoneAt((Array.isArray(zones) ? zones : []).filter(zoneTakesDice), die.x, die.y);
  if (!zone?.snap || !zoneSlots(zone)?.length) return stay;
  const taken = others.filter(o => o && o !== die && zoneContains(zone, o.x, o.y));
  const p = snapPoint(zone, die.x, die.y, taken);
  return { x: p.x, y: p.y, snapped: true, zone };
}

/**
 * Edge length (table pixels) of a die that rests in this zone: the smaller side of the zone box, but
 * never more than the gap between two of its places, minus a margin - so neighbouring dice never
 * overlap. Clamped to 24 ... 96. A zone without places is measured by its box alone.
 */
export const DIE_DOCK_MIN = 24;
export const DIE_DOCK_MAX = 96;
export function dieDockSize(zone) {
  const b = box(zone);
  let limit = Math.min(b.w, b.h);
  const slots = zoneSlots(zone);
  if (slots && slots.length > 1) {
    let gap = Infinity;
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      gap = Math.min(gap, Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y));
    }
    limit = Math.min(limit, gap);
  }
  return Math.max(DIE_DOCK_MIN, Math.min(DIE_DOCK_MAX, Math.round(limit - 10)));
}

/**
 * The explicitly listed places of a `layout: 'slots'` zone, or null.
 * An empty or missing list is no list: the zone has no places, like `free`.
 */
function explicitSlots(zone) {
  const list = zone?.layout === 'slots' ? zone?.slots : null;
  return Array.isArray(list) && list.length ? list : null;
}

/**
 * Fixed number of places, or null for unlimited.
 *
 * Explicit places win over `capacity`: the places *are* the places, and a
 * disagreeing number would make every reader (rejection, dealing, sharing out)
 * count against a bar that does not exist.
 */
export function zoneCapacity(zone) {
  const explicit = explicitSlots(zone);
  if (explicit) return explicit.length;
  const c = zone?.capacity;
  return typeof c === 'number' && Number.isFinite(c) && c > 0 ? Math.floor(c) : null;
}

/**
 * Why this zone refuses one more object of `kind`, or null if it does not.
 * One sentence, because it ends up verbatim in the step protocol and in the
 * hint the player sees after a rejected drag.
 */
export function zoneRejects(zone, kind, occupied = 0) {
  const name = zone?.label ? `"${zone.label}"` : 'zone';
  // First, because it is not a property of the contents: the zone is not there
  // at all. This is the one guard every placing path runs through – `zoneRoom`
  // for the dealing steps, directly for `place_stack`, `place_asset` and
  // `reveal_next`, and the drop handler on the table (M10.13 rule 3).
  if (facingAway(zone)) return `zone ${name} is on the side of its anchor that is not showing`;
  if (!zoneAccepts(zone, kind)) return `zone ${name} does not accept ${kind}s`;
  const cap = zoneCapacity(zone);
  if (cap !== null && occupied >= cap) return `zone ${name} is full (${cap})`;
  return null;
}

/**
 * How many of `objects` (anything with x/y) currently sit in the zone.
 *
 * The object a zone is anchored to is not one of them: a zone printed on the
 * board is not a place where the board lies. Counting it would make a boss bar
 * with four places hold three as soon as the board's centre happens to fall
 * inside it – and the step protocol would blame a full zone.
 *
 * M11.8: **hat die Zone feste Plätze, zählen die belegten Plätze** – nicht,
 * was im Rechteck liegt. Eine beiseitegelegte Bösewicht-Aktionskarte, die
 * geometrisch in der Heldentaten-Auslage lag, aber auf keinem ihrer sechs
 * Plätze, machte die Auslage um eins voller, als sie war, und verschob die
 * Platzsuche. Dieselbe Familie wie M8.1 („in einem Stapel liegt nichts frei")
 * und M9.4 („ein Stapel ist ein Ding"): gezählt wird, was einen Platz einnimmt.
 *
 * `objectsInZone` bleibt, wie es ist. Es beantwortet die andere Frage – *was*
 * liegt hier –, und `clear_zone` soll die fremde Karte sehr wohl mitnehmen.
 */
export function countInZone(zone, ...lists) {
  const free = freeSlots(zone, ...lists);
  return free === null ? objectsInZone(zone, ...lists).length : zoneSlots(zone).length - free.length;
}

/**
 * Liegt dieses Objekt **auf** diesem Platz? (M11.8)
 *
 * Dieselbe Prüfung, die `snapPoint` seit jeher für `taken` benutzt: ein Platz
 * ist ein Punkt, und belegt ist er von dem, was genau dort liegt. Hier steht
 * sie einmal, statt zweimal mit zwei Toleranzen – eine zweite Zahl wäre eine
 * zweite Antwort darauf, was „auf einem Platz" heißt.
 *
 * Dass die Toleranz so eng ist, ist kein Versehen: jeder Weg, der etwas auf
 * einen Platz legt (`zoneSlotFor`, `zoneSlotNumbered`, `snapPoint`), rechnet
 * denselben Punkt aus. Was danebenliegt, hat ihn nicht bekommen, sondern liegt
 * daneben – und das ist genau der Befund.
 */
const onSlot = (slot, o) => Math.abs(o?.x - slot.x) < 0.5 && Math.abs(o?.y - slot.y) < 0.5;

/**
 * Die Plätze der Zone, auf denen nichts liegt – oder `null`, wenn die Frage
 * keine ist (M11.8).
 *
 * `null` heißt „diese Zone hat keine Plätze zu vergeben": entweder hat sie gar
 * keine (`free`, kein Layout, kein `capacity`), oder sie ist ein Ablagestapel,
 * und dessen einer Platz nimmt beliebig viele Karten – jede deckt die vorige
 * zu, das ist der Zweck. Beide Fälle verhalten sich danach wie bisher.
 */
export function freeSlots(zone, ...lists) {
  if (zone?.layout === 'stack') return null;
  const slots = zoneSlots(zone);
  if (!slots || !slots.length) return null;
  const objects = objectsInZone(zone, ...lists);
  return slots.filter(s => !objects.some(o => onSlot(s, o)));
}

/** The objects themselves, same rule – for steps that need one, not a number. */
export function objectsInZone(zone, ...lists) {
  // Nothing is in a zone that is not there (M10.13). Without this, `clear_zone
  // Ablage` would sweep the shop cards that geometrically lie in the discard's
  // box while the board shows the village side - the reported bug, with a
  // broom instead of a hand.
  if (facingAway(zone)) return [];
  const anchorId = zone?.anchor?.assetId || null;
  const found = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const o of list) {
      if (anchorId && (o?.assetId || o?.id) === anchorId) continue;
      if (zoneContains(zone, o?.x, o?.y)) found.push(o);
    }
  }
  return found;
}

// ── Slots ────────────────────────────────────────────────────────────────────

/** Position of the i-th of n places for a given arrangement. */
function spread(zone, layout, i, n) {
  const b = box(zone);
  const frac = (i + 0.5) / Math.max(1, n);
  if (layout === 'row') return { x: b.x + b.w * frac, y: b.cy };
  return { x: b.cx, y: b.y + b.h * frac }; // column
}

/** Pull a point towards the centre until it is inside the shape (grid corners). */
function intoShape(zone, p) {
  if (zoneContains(zone, p.x, p.y)) return p;
  const c = zoneCenter(zone);
  let t = 0.5;
  for (let k = 0; k < 8; k++) {
    const q = { x: c.x + (p.x - c.x) * t, y: c.y + (p.y - c.y) * t };
    if (zoneContains(zone, q.x, q.y)) return q;
    t /= 2;
  }
  return c;
}

/**
 * The fixed places of a zone, or null when it has none.
 *
 * `capacity` is what turns a layout into places: four boss slots are four slots
 * because the bar holds four, not because of how wide it is. So `row`, `column`
 * and `grid` need a capacity; without one they only say how loose contents line
 * up and nothing snaps. `grid` without capacity in particular has no cell count
 * to derive a cell size from – guessing one from the object size would be a
 * rule the zone cannot know. `stack` is the exception: one place, the centre,
 * capacity or not. `free` never snaps, by definition.
 */
export function zoneSlots(zone) {
  const layout = zone?.layout;

  // Explicit places: fractions of the zone's OWN box, so they ride along with
  // the box and anchoring (M3a) needs to know nothing about them. Not pushed
  // through `intoShape`: that exists to rescue *derived* grid corners from
  // sticking out of a circle. A measured point is not a guess, and quietly
  // moving it would hide the author's error instead of showing it.
  if (layout === 'slots') {
    const explicit = explicitSlots(zone);
    if (!explicit) return null;
    const b = box(zone);
    return explicit.map(s => ({ x: b.x + num(s?.relX, 0) * b.w, y: b.y + num(s?.relY, 0) * b.h }));
  }

  if (layout === 'stack') return [zoneCenter(zone)];
  if (layout === 'free' || !layout) return null;

  const cap = zoneCapacity(zone);
  if (cap === null) return null;

  if (layout === 'row' || layout === 'column') {
    return Array.from({ length: cap }, (_, i) => spread(zone, layout, i, cap));
  }

  if (layout === 'grid') {
    const b = box(zone);
    // Columns follow the zone's own proportions, so a wide zone gets a wide grid.
    const cols = Math.min(cap, Math.max(1, Math.round(Math.sqrt((cap * b.w) / Math.max(1, b.h)))));
    const rows = Math.ceil(cap / cols);
    return Array.from({ length: cap }, (_, i) => intoShape(zone, {
      x: b.x + (b.w * ((i % cols) + 0.5)) / cols,
      y: b.y + (b.h * (Math.floor(i / cols) + 0.5)) / rows,
    }));
  }

  return null; // unknown layout: treated like none
}

/** The number of the k-th place: the one written at it, else its position from 1. */
const slotNumber = (slot, k) => (Number.isFinite(slot?.n) ? slot.n : k + 1);

/**
 * The place that carries the number `n`, or null (M8.10).
 *
 * Every place has a number: the one written at it (`slots[i].n`), and otherwise
 * its position, counting from 1. That is the whole rule, and it is what lets a
 * bar be addressed by what is *printed* on it rather than by how full it is –
 * "the marker goes on field 15" is not "the marker is the 15th thing here".
 *
 * The numbers live in the zone data for a reason: the Accuracy bar of Townsfolk
 * Tussle runs from -4, and a Health bar bends back on itself. Both are
 * properties of a printed board, not of an engine, so they are measured into
 * `slots` and never calculated here.
 *
 * A number that does not exist is null, not the nearest place. A marker asked
 * for field 13 of a twelve-field bar is an author's mistake and belongs in the
 * step protocol, not quietly on field 12.
 */
export function zoneSlotNumbered(zone, n) {
  // Empty is not zero: `Number('')` would be 0, and a step that forgot its
  // place would silently address one instead of saying it has none.
  if (n === null || n === undefined || n === '') return null;
  const want = Number(n);
  if (!Number.isFinite(want)) return null;
  const points = zoneSlots(zone);
  if (!points || !points.length) return null;
  const explicit = explicitSlots(zone);
  const i = explicit
    ? explicit.findIndex((s, k) => slotNumber(s, k) === want)
    : want - 1;
  return i >= 0 && i < points.length ? points[i] : null;
}

/**
 * The number of the place a point lies on, or null (M30.7) – `zoneSlotNumbered`
 * the other way round, over the same table.
 *
 * One tolerance: `onSlot`, the one `freeSlots` and `snapPoint` already ask with.
 * No "nearest place": what lies beside its place did not get the point, and
 * that is the finding (M8.10) – guessing which place it meant would answer the
 * cleaning-up question silently.
 *
 * **0 is a number.** The Accuracy bar runs from -4 to 5, so callers compare
 * `=== null`; `if (nr)` would read place 0 as "no place". A point that is no
 * number at all (`''`, `null`, text) is null as well, not 0 – `onSlot` would
 * coerce it.
 */
export function zoneSlotNumberAt(zone, x, y) {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!isNum(x) || !isNum(y)) return null;
  const points = zoneSlots(zone);
  if (!points || !points.length) return null;
  const explicit = explicitSlots(zone);
  const k = points.findIndex(s => onSlot(s, { x, y }));
  return k < 0 ? null : slotNumber(explicit?.[k], k);
}

/**
 * Where the i-th of n objects a setup step puts into this zone belongs.
 * With fixed places it is place i; without, it is the old spread along the
 * longer axis, unchanged – that is what keeps zones saved before M2 identical.
 */
export function zoneSlotFor(zone, i = 0, n = 1) {
  const slots = zoneSlots(zone);
  if (slots && slots.length) return slots[Math.min(Math.max(0, i), slots.length - 1)];
  const b = box(zone);
  return spread(zone, b.h >= b.w ? 'column' : 'row', i, n);
}

/**
 * Where an object dropped by hand at (x, y) comes to rest: the nearest free
 * place if the zone snaps, otherwise the drop point itself.
 * `taken` are the points already occupied (a stack has one place and ignores
 * them – that is the point of stacking).
 */
export function snapPoint(zone, x, y, taken = []) {
  if (!zone?.snap) return { x, y };
  // M12.5: ein Ablagestapel hat **einen** Platz, aber nicht eine Koordinate.
  // Ohne diese Zeile spraenge eine von Hand hingezogene Karte unter den Faecher
  // zurueck, den `deal_to_zone` gerade gelegt hat — Tisch und Aufbau saegten
  // Verschiedenes ueber dieselbe Zone.
  if (zone.layout === 'stack') return stackPoint(zone, taken.length);
  const slots = zoneSlots(zone);
  if (!slots || !slots.length) return { x, y };

  const free = slots.filter(s => !taken.some(t => onSlot(s, t)));
  const pool = free.length ? free : slots;
  const dist = (s) => (s.x - x) ** 2 + (s.y - y) ** 2;
  return pool.reduce((best, s) => (dist(s) < dist(best) ? s : best), pool[0]);
}
