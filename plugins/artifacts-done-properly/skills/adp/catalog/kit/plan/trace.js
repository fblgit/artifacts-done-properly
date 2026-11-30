/* part:page.script.kit.plan-trace */
/**
 * Plan trace
 * Turns a photo of a plan into the plan. The Trace button on a kit.plan-surface sends the level's photo to Claude, which answers with one JSON payload (the printed dimensions, the walls, the room names, all in image coordinates); the kit works out the real scale from the dimensions, converts to millimetres and shows it over the photo. Before anyone is asked, Claude gets its own trace back drawn on the photo and corrects it; then Keep writes it in one step that one Undo removes, Check again sends it round once more, Discard writes nothing. What comes back is a draft to correct by dragging, not a survey.
 *
 * What it is: the ingest of docs/plan-kits.md. Three parts, each usable alone:
 *   Kit.planTrace.prompt(w, h) -> the request sent with the image
 *   Kit.planTrace.build(payload, {w, h, H, levelId, underlayId, grid}) -> {ops, H, lines: [{id, a, b, n}] (each wall written and its number in the payload), found: {dimensions, walls, doors, windows, stairs, furniture, labels}, notes: [text]}
 *       payload  {dimensions: [{mm, a: [x, y], b: [x, y]}], walls: [{a, b, t}], doors: [{p, w}], windows: [{p, w}], stairs: [{a, b, steps}], labels: [{text, p}], furniture: [{item, p, w, d, rot}]}; every coordinate is 0 to 1000 across the image (x of its width, y of its height),
 *                so it does not matter how the image was resized on the way. The payload is a model's answer: every field is checked and a bad entry is dropped, never trusted.
 *       Scale: the longest horizontal dimension gives mm per pixel across, the longest vertical one gives it down (so a photo taken at a slant is corrected on each axis); with only
 *       one, both axes use it; with none, the underlay's own H is kept and a note says to calibrate by hand. Walls near an axis are squared, ends closer than 120 mm are welded,
 *       ends land on the grid, thickness is clamped to 75 to 400 mm. A door or window lands on the nearest wall within 400 mm, centred on its point; one with no wall near it is dropped.
 *       Furniture is asked for and read only where kit.plan-furnish is loaded: item must be one of its catalogue ids, sizes are clamped to 200 to 6000 mm, the turn lands on 15 degrees.
 *   Kit.planTrace.pixels(image) -> Promise<{w, h, ink: Uint8Array}> (1 where the print is darker than the paper round it) and Kit.planTrace.snap(payload, pixels) -> {payload, moved, walls, fit: [ax, bx, ay, by]}:
 *       a model reads what a plan shows but places it a few percent off, so the answer is put on the print. One stretch and shift per axis for everything, the one that lays the most wall length on ink;
 *       then each wall moves onto the middle of its printed line or pair of lines, which gives its thickness too; ends that met still meet; a dimension's end moves to the line that crosses it.
 *       A wall with no ink under it stays where the model put it. Runs on each answer before build.
 *   Kit.planTrace.review(w, h, payload) -> the request of the second pass, sent with the photo and Kit.planTrace.overlay(image, built) -> Promise<Blob>, the photo with the built trace drawn on it (walls numbered)
 *   Kit.planTrace.run(c) -> Promise<found | null>   what the button does, for a surface tool context c: asks, builds, has it checked, previews, and on Keep applies. A level traced before has that trace replaced, with what was put on its walls since.
 *   Kit.planTrace.ask   async ({image: Blob, images: [Blob], prompt}) -> payload (images is the photo alone, or the photo and the drawn-on one). The default asks page-side Claude (the sample capability with images). Set it to plug another agent in.
 * The button is hidden from a viewer who cannot write. Where Claude cannot take images the status line says so and nothing changes.
 *
 * @id        kit.plan-trace
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.5.0
 * @updated   2026-11-30
 * @summary   A Trace button for a plan surface: Claude reads the photo under a level and returns dimensions, walls, doors, windows, stairs and room names, checks its own trace drawn on the photo, and on Keep they become a calibrated, editable plan in one undoable step.
 * @tags      plan, floorplan, trace, photo, vision, claude, sample, ingest, calibrate, walls
 * @requires  kit.plan, kit.plan-surface, kit.plan-building
 * @files     none
 * @provides  Kit.planTrace.prompt, Kit.planTrace.review, Kit.planTrace.build, Kit.planTrace.pixels, Kit.planTrace.snap, Kit.planTrace.overlay, Kit.planTrace.run, Kit.planTrace.ask
 * @config    Kit.planTrace.ask | async ({image, images, prompt}) -> payload; default: the sample capability, declared as {sample: {images: true}}
 * @config    Kit.planTrace.build(payload, opts) | w, h (the photo's pixels), H (the underlay's, kept when no dimension is found), levelId, underlayId, grid (mm, default 50)
 * @globals   none
 * @db        note None of its own: it writes planUnderlays.H and planEls (walls, doors, windows, stairs, furniture, labels) through kit.plan.
 * @related   kit.plan-furnish
 * @changed   The answer is put on the printed lines (a fit of the whole trace to the ink, then each wall), with wall thickness read from the print; Claude checks its trace drawn on the photo; Keep, Check again or Discard over a preview.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan;
const MAX = { walls: 400, labels: 100, dimensions: 20, doors: 100, windows: 100, stairs: 20, furniture: 150 };
const pieces = () => P.typeOf('furniture') && Kit.planFurnish ? Kit.planFurnish.items() : [];      // furniture is read only where kit.plan-furnish is loaded
const pt = v => Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && n >= -50 && n <= 1050) ? v : null;
const list = (v, n) => Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object') : [];

const prompt = (w, h) => { const its = pieces(); return `This image (${w} x ${h} pixels) is a photo of an architectural floor plan. Trace it.

Reply with only one JSON object, no prose:
{"dimensions": [{"mm": 12500, "a": [x, y], "b": [x, y]}],
 "walls": [{"a": [x, y], "b": [x, y], "t": 6}],
 "doors": [{"p": [x, y], "w": 40}],
 "windows": [{"p": [x, y], "w": 60}],
 "stairs": [{"a": [x, y], "b": [x, y], "steps": 14}],
 "labels": [{"text": "LIVING", "p": [x, y]}]${its.length ? `,
 "furniture": [{"item": "bed-king", "p": [x, y], "w": 90, "d": 100, "rot": 0}]` : ''}}

Coordinates: x is 0 at the left edge and 1000 at the right edge of the image; y is 0 at the top and 1000 at the bottom. Use one decimal.
- dimensions: each printed overall dimension. a and b are the two ends of its dimension line (where the ticks or arrows are); mm is the printed length in millimetres.
- walls: every wall as the centreline of its double line, one straight segment per run between corners or junctions, a and b its two ends. Walls that meet share the same point. Run a wall straight through door and window openings. t is the wall's thickness in the same units as x.
- doors: each door, p the middle of its opening on the wall line, w the width of the opening in the same units as x. A double door is one door with the full width.
- windows: each window, p the middle of it on the wall line, w its width.
- stairs: each flight, a and b two opposite corners of the rectangle its treads fill, steps the number of treads.
- labels: each room name, p its centre.${its.length ? `
- furniture: each drawn piece of furniture or fitting, p its centre, w its width and d its depth in the same units as x, rot the degrees it is turned clockwise from upright on the page (its back or head at the top is 0). item is the closest of: ${its.map(i => i.id).join(', ')}.` : ''}
Leave out dimension lines, ${its.length ? '' : 'furniture, '}hatching, stamps, and anything showing through from the back of the sheet.`; };

// what Claude reads on the second pass: the photo, the first answer and that answer drawn on the photo
const review = (w, h, payload) => `Two images of one architectural floor plan (${w} x ${h} pixels). The first is the photo. The second is the same photo with your trace of it drawn on top: each wall is a red line with its number in "walls" below (from 1) at its middle, doors are green, windows blue, stairs orange, furniture purple, each room name a magenta dot.

Your trace:
${JSON.stringify(Object.fromEntries(Object.keys(MAX).map(k => [k, list(payload && payload[k], MAX[k])])))}

Check the drawing against the photo, wall by wall:
- a red line lies on the middle of a printed wall for its whole length: move the ends that are off it;
- every printed wall has a line: add the missing ones. A line where the print has no wall (a dimension line, a stair tread, furniture, a door swing) goes;
- walls that meet on the print share one point, so each printed room is closed by lines;
- a door or window sits on the wall where it is printed;
- when all the lines are shifted or shrunk the same way against the print, correct every coordinate, not only the worst.
Reply with only the corrected trace, complete, as one JSON object in the same format and coordinates (x 0 to 1000 across the image, y 0 to 1000 down).`;

async function ask({ image, images, prompt }) {
  const sample = window.claude && window.claude.use ? await window.claude.use('sample') : null;
  if (!sample) throw Object.assign(new Error('Claude is not available on this page'), { code: 'unavailable' });
  const lim = await sample.limits().catch(() => null);
  if (!lim || !lim.images) throw Object.assign(new Error('this page cannot send images to Claude'), { code: 'images_unavailable' });
  return sample.json(prompt, { images: (images || [image]).slice(-lim.images.maxCount), modelTier: 'complex', cache: false });      // where only one image fits, the drawn-on one goes
}

function build(payload, { w, h, H, levelId, underlayId, grid = 50 } = {}) {
  const px = p => [p[0] / 1000 * w, p[1] / 1000 * h], notes = [], ops = [], p = payload && typeof payload === 'object' ? payload : {};
  // scale: mm per pixel on each axis, from the longest printed dimension along it
  let hx = null, vy = null;
  for (const d of list(p.dimensions, MAX.dimensions)) {
    const a = pt(d.a), b = pt(d.b); if (!a || !b || !(d.mm > 0)) continue;
    const A = px(a), B = px(b), dx = Math.abs(B[0] - A[0]), dy = Math.abs(B[1] - A[1]), e = { mm: d.mm, len: Math.max(dx, dy), at: dx >= dy ? Math.min(A[0], B[0]) : Math.min(A[1], B[1]) };
    if (e.len < 20) continue;
    if (dx >= dy) { if (!hx || e.mm > hx.mm) hx = e; } else if (!vy || e.mm > vy.mm) vy = e;
  }
  let sx = hx && hx.mm / hx.len, sy = vy && vy.mm / vy.len;
  if (sx && sy && (sx / sy > 1.25 || sy / sx > 1.25)) { notes.push('The two printed dimensions disagree; the longer one was used.'); if (hx.mm > vy.mm) sy = sx; else sx = sy; }
  sx = sx || sy; sy = sy || sx;
  if (sx) { H = [sx, 0, -sx * (hx ? hx.at : 0), 0, sy, -sy * (vy ? vy.at : 0), 0, 0, 1]; ops.push({ op: 'update', in: 'underlays', id: underlayId, patch: { H } }); }
  else notes.push('No printed dimension was read: use Calibrate to give the plan its real size.');
  const mmPer = sx ? (sx + sy) / 2 : Math.hypot(H[0], H[3]), world = q => P.geo.H.apply(H, px(q)), round = n => Math.round(n / grid) * grid;

  // walls: square the near-axis ones, weld close ends, put ends on the grid
  const ends = [], weld = q => { const hit = ends.find(e => P.geo.dist(e, q) < 120); if (hit) return hit; ends.push(q); return q; };
  let walls = 0; const built = [];
  for (const [n, x] of list(p.walls, MAX.walls).entries()) {
    const a0 = pt(x.a), b0 = pt(x.b); if (!a0 || !b0) continue;
    let a = world(a0), b = world(b0); const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    if (dy < Math.max(120, dx * 0.04)) a[1] = b[1] = (a[1] + b[1]) / 2; else if (dx < Math.max(120, dy * 0.04)) a[0] = b[0] = (a[0] + b[0]) / 2;
    a = weld(a.map(round)); b = weld(b.map(round)); if (P.geo.dist(a, b) < 200) continue;
    const t = Number.isFinite(x.t) && x.t > 0 ? Math.min(400, Math.max(75, Math.round(x.t / 1000 * w * mmPer / 25) * 25)) : 150;
    const id = P.newId(); built.push({ id, a, b, n: n + 1 });
    ops.push({ op: 'add', id, data: { type: 'wall', levelId, geom: { kind: 'segment', a: a.slice(), b: b.slice() }, props: { thickness: t, from: 'trace' }, host: null, z: 0 } }); walls++;
  }
  // doors and windows: each lands on the nearest wall within 400 mm, centred on the point given
  const found = { doors: 0, windows: 0, stairs: 0 };
  for (const [key, type, lo, hi, dflt] of [['doors', 'door', 600, 2400, 900], ['windows', 'window', 400, 4000, 1200]]) for (const x of list(p[key], MAX[key])) {
    const q = pt(x.p); if (!q) continue;
    const at = world(q), best = built.map(wl => ({ wl, h: P.geo.toSeg(at, wl.a, wl.b) })).sort((m, n) => m.h.d - n.h.d)[0]; if (!best || best.h.d > 400) continue;
    const L = P.geo.dist(best.wl.a, best.wl.b), want = Number.isFinite(x.w) && x.w > 0 ? Math.round(x.w / 1000 * w * (sx || mmPer) / 50) * 50 : dflt, width = Math.min(Math.max(lo, Math.min(hi, want)), Math.floor((L - 100) / 50) * 50); if (width < 300) continue;
    ops.push({ op: 'add', data: { type, levelId, geom: { kind: 'hosted', at: Math.round(Math.max(0, Math.min(L - width, best.h.t * L - width / 2)) / 10) * 10, width }, props: type === 'door' ? { swing: 0, from: 'trace' } : { from: 'trace' }, host: best.wl.id, z: 1 } }); found[key]++;
  }
  for (const x of list(p.stairs, MAX.stairs)) {
    const a0 = pt(x.a), b0 = pt(x.b); if (!a0 || !b0) continue;
    const a = world(a0).map(round), b = world(b0).map(round), sw = Math.abs(b[0] - a[0]), sh = Math.abs(b[1] - a[1]); if (Math.min(sw, sh) < 300) continue;
    const steps = Number.isInteger(x.steps) && x.steps > 1 && x.steps < 60 ? x.steps : Math.max(2, Math.round(Math.max(sw, sh) / 250));
    ops.push({ op: 'add', data: { type: 'stair', levelId, geom: { kind: 'polygon', pts: [a[0], a[1], b[0], a[1], b[0], b[1], a[0], b[1]], closed: true }, props: { steps, up: 0, from: 'trace' }, host: null, z: 1 } }); found.stairs++;
  }
  let labels = 0;
  for (const x of list(p.labels, MAX.labels)) {
    const q = pt(x.p), text = typeof x.text === 'string' ? x.text.trim().slice(0, 60) : ''; if (!q || !text) continue;
    ops.push({ op: 'add', data: { type: 'label', levelId, geom: { kind: 'point', p: world(q).map(round) }, props: { text, from: 'trace' }, host: null, z: 1 } }); labels++;
  }
  const known = new Map(pieces().map(i => [i.id, i])); found.furniture = 0;
  for (const x of known.size ? list(p.furniture, MAX.furniture) : []) {
    const q = pt(x.p), it = known.get(x.item); if (!q || !it) continue;
    const mm = (v, dflt) => Number.isFinite(v) && v > 0 ? Math.min(6000, Math.max(200, Math.round(v / 1000 * w * (sx || mmPer) / 50) * 50)) : dflt;
    ops.push({ op: 'add', data: { type: 'furniture', levelId, geom: { kind: 'point', p: world(q).map(round), rot: Number.isFinite(x.rot) ? ((Math.round(x.rot / 15) * 15) % 360 + 360) % 360 : 0, size: [mm(x.w, it.size[0]), mm(x.d, it.size[1])] }, props: { item: it.id, from: 'trace' }, host: null, z: 1 } }); found.furniture++;
  }
  return { ops, H, lines: built, found: { dimensions: (hx ? 1 : 0) + (vy ? 1 : 0), walls, ...found, labels }, notes };
}

// Where the print's ink is: 1 for a pixel darker than the paper around it. A model reads what a plan shows but places it only roughly; the ink says where the lines are.
async function pixels(image) {
  const bmp = await createImageBitmap(image), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h), B = 32, bw = Math.ceil(w / B), sum = new Float64Array(bw * Math.ceil(h / B)), cnt = new Float64Array(sum.length), ink = new Uint8Array(w * h);
  for (let i = 0; i < lum.length; i++) { lum[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000; const b = ((i / w | 0) / B | 0) * bw + (i % w / B | 0); sum[b] += lum[i]; cnt[b]++; }
  for (let i = 0; i < lum.length; i++) { const b = ((i / w | 0) / B | 0) * bw + (i % w / B | 0); ink[i] = lum[i] < sum[b] / cnt[b] - 30 ? 1 : 0; }
  return { w, h, ink };
}
// Puts a model's answer on the print. First one stretch and shift per axis for everything (a model tends to shrink or shift the whole plan), chosen as the one that lays the most wall length on ink; then each wall
// moves a few pixels onto the middle of its own printed line or pair of lines, which also gives its thickness; ends that met still meet. A wall with no ink under it stays where the model put it.
function snap(payload, px) {
  const p = payload && typeof payload === 'object' ? payload : {}, { w, h, ink } = px, u = Math.max(w, h) / 1000, R = Math.round, at = (x, y) => (x = R(x), y = R(y), x >= 0 && y >= 0 && x < w && y < h ? ink[y * w + x] : 0);
  const P2 = q => [q[0] / 1000 * w, q[1] / 1000 * h], back = q => [+(q[0] / w * 1000).toFixed(1), +(q[1] / h * 1000).toFixed(1)];
  const walls = list(p.walls, MAX.walls).map(x => { const a = pt(x.a), b = pt(x.b); if (!a || !b) return null; const A = P2(a), B = P2(b), dx = Math.abs(B[0] - A[0]), dy = Math.abs(B[1] - A[1]); return { x, A, B, v: dx * 4 < dy ? 1 : dy * 4 < dx ? 0 : -1 }; }).filter(Boolean);
  // per axis: scale a and shift b that put the most wall length within a few pixels of ink
  const fit = v => {
    const ls = walls.filter(l => l.v === v), i = v ? 0 : 1, j = 1 - i, r = R(4 * u), cover = (a, b) => { let k = 0, n = 0; for (const l of ls) { const c = R(l.A[i] * a + b), lo = Math.min(l.A[j], l.B[j]), hi = Math.max(l.A[j], l.B[j]); for (let t = lo; t <= hi; t += 3) { n++; for (let o = -r; o <= r; o++) if (v ? at(c + o, t) : at(t, c + o)) { k++; break; } } } return n ? k / n : 0; };
    let best = [cover(1, 0) + 0.05, 1, 0];      // the answer as given wins unless another placement covers clearly more
    const tries = []; for (let a = -30; a <= 30; a++) for (let b = -R(40 * u); b <= 40 * u; b++) tries.push([1 + a * 0.002, b, Math.abs(a) + Math.abs(b)]);
    if (ls.length > 1) for (const [a, b] of tries.sort((m, n) => m[2] - n[2])) { const c = cover(a, b); if (c > best[0] + 0.005) best = [c, a, b]; }      // nearest the answer first, so equal placements keep the nearer
    return best;
  };
  const fx = fit(1), fy = fit(0), T = q => [q[0] * fx[1] + fx[2], q[1] * fy[1] + fy[2]], frac = (a, b) => { const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 2) + 1; let k = 0; for (let i = 0; i <= n; i++) k += at(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); return k / (n + 1); };
  let moved = 0;
  for (const l of walls) {
    l.o = (l.A[l.v ? 0 : 1] + l.B[l.v ? 0 : 1]) / 2; l.A = T(l.A); l.B = T(l.B); l.A0 = l.A; l.B0 = l.B; if (l.v < 0) continue;
    const i = l.v ? 0 : 1, sh = (q, o) => { const c = q.slice(); c[i] += o; return c; }, W = R(12 * u);
    for (let pass = 0; pass < 2; pass++) {      // again from where it landed: the first pass may have found one line of a pair
    let best = null;
    for (const d of [0, -2, 2, -4, 4]) { const prof = []; for (let o = -W; o <= W; o++) prof.push(frac(sh(l.A, o - d), sh(l.B, o + d))); const m = Math.max(...prof); if (!best || m > best.m + 0.05) best = { m, d, prof }; }
    if (best.m < 0.45) break;
    const on = best.prof.map((f, k) => f >= 0.6 * best.m ? k - W : null).filter(o => o != null), groups = [[on[0]]]; for (const o of on.slice(1)) if (o - groups[groups.length - 1].slice(-1)[0] <= W) groups[groups.length - 1].push(o); else groups.push([o]);
    const gr = groups.sort((m, n) => Math.min(...m.map(Math.abs)) - Math.min(...n.map(Math.abs)))[0], c = (gr[0] + gr[gr.length - 1]) / 2;
    l.A = sh(l.A, c - best.d); l.B = sh(l.B, c + best.d); l.t = gr[gr.length - 1] - gr[0] + 1;
    }
    if (l.t) moved++;
  }
  // an end that lay on another wall's line goes to where the two moved lines cross
  const cross = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], k = r[0] * s[1] - r[1] * s[0]; if (Math.abs(k) < 1e-6) return null; const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / k; return [a[0] + r[0] * t, a[1] + r[1] * t]; };
  for (const l of walls) for (const e of ['A', 'B']) {
    const m = walls.filter(o => o !== l && o.v !== l.v).map(o => ({ o, d: P.geo.toSeg(l[e + '0'], o.A0, o.B0).d })).sort((x, y) => x.d - y.d)[0];
    if (m && m.d <= 10 * u) l['n' + e] = cross(l.A, l.B, m.o.A, m.o.B);
  }
  for (const l of walls) { l.x.a = back(l.nA || l.A); l.x.b = back(l.nB || l.B); if (l.t) l.x.t = +(l.t / w * 1000).toFixed(1); }
  // everything else rides the stretch and shift the walls ended up with (a line through where they were and where they are); a dimension's end then looks for the line that crosses it
  for (const [v, f] of [[1, fx], [0, fy]]) {
    const ps = walls.filter(l => l.v === v && l.t).map(l => [l.o, (l.A[v ? 0 : 1] + l.B[v ? 0 : 1]) / 2]), n = ps.length, mx = ps.reduce((t, q) => t + q[0], 0) / n, my = ps.reduce((t, q) => t + q[1], 0) / n, sxx = ps.reduce((t, q) => t + (q[0] - mx) ** 2, 0);
    if (n > 1 && sxx > (50 * u) ** 2) { f[1] = ps.reduce((t, q) => t + (q[0] - mx) * (q[1] - my), 0) / sxx; f[2] = my - f[1] * mx; }
  }
  const mv = q => pt(q) ? back(T(P2(q))) : q;
  for (const k of ['doors', 'windows', 'labels', 'furniture']) for (const x of list(p[k], MAX[k])) x.p = mv(x.p);
  for (const x of list(p.stairs, MAX.stairs)) { x.a = mv(x.a); x.b = mv(x.b); }
  for (const x of list(p.dimensions, MAX.dimensions)) {
    const a = pt(x.a), b = pt(x.b); if (!a || !b) continue; const A = T(P2(a)), B = T(P2(b)), i = Math.abs(B[0] - A[0]) >= Math.abs(B[1] - A[1]) ? 0 : 1;
    for (const q of [A, B]) { let best = [0.6, 0]; for (let o = -R(10 * u); o <= 10 * u; o++) { const m = q.slice(), c = q.slice(), d = q.slice(); m[i] = c[i] = d[i] = q[i] + o; c[1 - i] -= 30 * u; d[1 - i] += 30 * u; const f = Math.max(frac(c, m), frac(m, d)); if (f > best[0]) best = [f, o]; } q[i] += best[1]; }      // the crossing line may run to one side only
    x.a = back(A); x.b = back(B);
  }
  return { payload: p, moved, walls: walls.length, fit: [fx[1], fx[2], fy[1], fy[2]] };
}

// the built trace as plain shapes in world mm; one list feeds the picture Claude checks and the preview on the surface
const INK = { wall: '#e11d48', door: '#16a34a', window: '#2563eb', stair: '#ea580c', furniture: '#9333ea', label: '#c026d3' };
function shapes(out) {
  const wl = new Map(out.lines.map(x => [x.id, x])), res = [];
  for (const o of out.ops) {
    if (o.op !== 'add') continue; const d = o.data, g = d.geom, h = wl.get(d.host);
    if (d.type === 'wall') res.push({ k: 'wall', pts: [g.a, g.b], n: wl.get(o.id).n });
    else if (h) { const L = P.geo.dist(h.a, h.b), at = t => [h.a[0] + (h.b[0] - h.a[0]) * t / L, h.a[1] + (h.b[1] - h.a[1]) * t / L]; res.push({ k: d.type, pts: [at(g.at), at(g.at + g.width)] }); }
    else if (g.kind === 'polygon') res.push({ k: d.type, closed: true, pts: g.pts.flatMap((v, i) => i % 2 ? [] : [[v, g.pts[i + 1]]]) });
    else if (g.size) { const t = g.rot * Math.PI / 180, c = Math.cos(t), n = Math.sin(t); res.push({ k: d.type, closed: true, pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [g.p[0] + x * g.size[0] / 2 * c - y * g.size[1] / 2 * n, g.p[1] + x * g.size[0] / 2 * n + y * g.size[1] / 2 * c]) }); }
    else res.push({ k: d.type, pts: [g.p] });
  }
  return res;
}
async function overlay(image, out) {
  const bmp = await createImageBitmap(image), k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height)), cv = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), g = cv.getContext('2d'), inv = P.geo.H.inv(out.H);
  g.drawImage(bmp, 0, 0, cv.width, cv.height); g.lineCap = 'round'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const s of shapes(out)) {
    const q = s.pts.map(p => P.geo.H.apply(inv, p).map(v => v * k)); g.strokeStyle = g.fillStyle = INK[s.k]; g.lineWidth = s.k === 'door' || s.k === 'window' ? 6 : 2;
    g.beginPath(); if (q.length === 1) g.arc(q[0][0], q[0][1], 5, 0, 7); else q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    if (s.closed) g.closePath(); if (q.length === 1) g.fill(); else g.stroke();
    if (s.n) { const m = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], t = String(s.n), w = g.measureText(t).width + 6; g.fillStyle = '#fff'; g.fillRect(m[0] - w / 2, m[1] - 7, w, 14); g.fillStyle = INK.wall; g.fillText(t, m[0], m[1] + 1); }
  }
  return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('no picture')), 'image/jpeg', 0.9));
}
// on the surface, nothing written: each shape where it falls on the photo as the photo lies now, before the trace's own scale is saved
function show(c, out, u, dim) {
  const inv = P.geo.H.inv(out.H), on = p => P.geo.H.apply(u.H, P.geo.H.apply(inv, p));
  c.preview(c.svg('g', null, shapes(out).map(s => { const q = s.pts.map(on); return q.length === 1 ? c.svg('circle', { cx: q[0][0], cy: q[0][1], r: c.px(4), fill: INK[s.k] })
    : c.svg(s.closed ? 'polygon' : 'polyline', { points: q.flat().join(' '), fill: 'none', stroke: INK[s.k], 'stroke-width': s.k === 'door' || s.k === 'window' ? 5 : 2.5, 'vector-effect': 'non-scaling-stroke' }); })), dim);
}

let busy = false;
async function run(c) {
  const u = c.underlay(c.centre && c.centre()); if (!u) { c.status('Add a photo first: Trace reads the photo under this level.'); return null; }
  if (busy) return null; busy = true;
  // an earlier trace of this level goes when the new one is kept, with whatever was put on its walls since
  const old = () => { const els = c.plan.list('els', c.levelId), tr = new Set(els.filter(([, b]) => (b.props || {}).from === 'trace').map(([id]) => id)); return els.filter(([id, b]) => tr.has(id) || tr.has(b.host)).map(([id]) => id); };
  try {
    if (old().length && await c.ask('This level has a trace already; a new one replaces it.', null, ['Trace again', 'Cancel']) !== 'Trace again') return null;
    c.status('Claude is reading the plan. This can take a minute…');
    const image = await c.image(u[1]), opts = { w: u[1].w, h: u[1].h, H: u[1].H, levelId: c.levelId, underlayId: u[0] };
    const px = await Kit.planTrace.pixels(image).catch(() => null), place = pl => { try { const r = px && snap(pl, px); if (r) placed = `${r.moved} of ${r.walls} walls put on the printed lines. `; } catch (e) { /* the answer as the model placed it */ } return pl; };
    let placed = '', payload = place(await Kit.planTrace.ask({ image, images: [image], prompt: prompt(u[1].w, u[1].h) })), out = build(payload, opts);
    if (!out.found.walls && !out.found.labels) { c.status('Nothing was traced: Claude found no walls in this photo.'); return null; }
    for (;;) {      // Claude looks at its own trace on the photo before anyone is asked to keep it
      c.status('Claude is checking its trace against the photo…'); let note = `Checked against the photo (${out.found.walls} walls before the check)`;
      try { const again = await Kit.planTrace.ask({ image, images: [image, await Kit.planTrace.overlay(image, out)], prompt: review(u[1].w, u[1].h, payload) }), was = placed, o2 = build(place(again), opts); if (!o2.found.walls) placed = was; if (!o2.found.walls) throw 0; payload = again; out = o2; }
      catch (e) { note = 'The check against the photo did not run, so this is the first reading'; }
      show(c, out, u[1], old().length); const f = out.found;      // what a kept trace would replace goes faint under the preview
      c.status(`${note}. ${placed}${f.walls} walls, ${f.doors} doors, ${f.windows} windows, ${f.stairs} stairs, ${f.furniture} pieces of furniture and ${f.labels} names from ${f.dimensions} printed dimensions. ${out.notes.join(' ')}`);
      const pick = await c.ask('Keep this trace?', null, ['Keep', 'Check again', 'Discard']); if (pick === 'Check again') continue;
      c.preview(null); if (pick !== 'Keep') { c.status('Trace discarded: nothing was written.'); return null; }
      break;
    }
    if (!await c.apply([...old().map(id => ({ op: 'remove', id })), ...out.ops])) return null;
    c.fit(); c.status('Trace kept. Drag what is off; Undo removes it.');
    return out.found;
  } catch (e) {
    c.status(e && e.code === 'not_granted' ? 'Tracing needs your permission to ask Claude.' : 'Not traced: ' + ((e && e.message) || (e && e.code) || 'the request failed') + '.'); return null;
  } finally { busy = false; }
}

Kit.planTrace = { prompt, review, build, pixels, snap, overlay, run, ask };
Kit.planSurface.tool({ name: 'trace', label: 'Trace', key: 'T', group: 'Photo', writes: true, hint: 'Claude reads the photo in the middle of the view, checks its own trace against it, then asks you to keep it.', run });
})();
/* /part:page.script.kit.plan-trace */
