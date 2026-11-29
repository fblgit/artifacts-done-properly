/* part:page.script.kit.plan-trace */
/**
 * Plan trace
 * Turns a photo of a plan into the plan. The Trace button on a kit.plan-surface sends the level's photo to Claude, which answers with one JSON payload (the printed dimensions, the walls, the room names, all in image coordinates); the kit works out the real scale from the dimensions, converts to millimetres and writes it all in one step that one Undo removes. What comes back is a draft to correct by dragging, not a survey.
 *
 * What it is: the ingest of docs/plan-kits.md. Three parts, each usable alone:
 *   Kit.planTrace.prompt(w, h) -> the request sent with the image
 *   Kit.planTrace.build(payload, {w, h, H, levelId, underlayId, grid}) -> {ops, H, found: {dimensions, walls, doors, windows, stairs, furniture, labels}, notes: [text]}
 *       payload  {dimensions: [{mm, a: [x, y], b: [x, y]}], walls: [{a, b, t}], doors: [{p, w}], windows: [{p, w}], stairs: [{a, b, steps}], labels: [{text, p}], furniture: [{item, p, w, d, rot}]}; every coordinate is 0 to 1000 across the image (x of its width, y of its height),
 *                so it does not matter how the image was resized on the way. The payload is a model's answer: every field is checked and a bad entry is dropped, never trusted.
 *       Scale: the longest horizontal dimension gives mm per pixel across, the longest vertical one gives it down (so a photo taken at a slant is corrected on each axis); with only
 *       one, both axes use it; with none, the underlay's own H is kept and a note says to calibrate by hand. Walls near an axis are squared, ends closer than 120 mm are welded,
 *       ends land on the grid, thickness is clamped to 75 to 400 mm. A door or window lands on the nearest wall within 400 mm, centred on its point; one with no wall near it is dropped.
 *       Furniture is asked for and read only where kit.plan-furnish is loaded: item must be one of its catalogue ids, sizes are clamped to 200 to 6000 mm, the turn lands on 15 degrees.
 *   Kit.planTrace.run(c) -> Promise<found | null>   what the button does, for a surface tool context c: asks, builds, applies, reports on the status line
 *   Kit.planTrace.ask   async ({image: Blob, prompt}) -> payload. The default asks page-side Claude (the sample capability with images). Set it to plug another agent in.
 * The button is hidden from a viewer who cannot write. Where Claude cannot take images the status line says so and nothing changes.
 *
 * @id        kit.plan-trace
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.3.1
 * @updated   2026-11-30
 * @summary   A Trace button for a plan surface: Claude reads the photo under a level and returns dimensions, walls, doors, windows, stairs and room names, which become a calibrated, editable plan in one undoable step.
 * @tags      plan, floorplan, trace, photo, vision, claude, sample, ingest, calibrate, walls
 * @requires  kit.plan, kit.plan-surface, kit.plan-building
 * @files     none
 * @provides  Kit.planTrace.prompt, Kit.planTrace.build, Kit.planTrace.run, Kit.planTrace.ask
 * @config    Kit.planTrace.ask | async ({image, prompt}) -> payload; default: the sample capability, declared as {sample: {images: true}}
 * @config    Kit.planTrace.build(payload, opts) | w, h (the photo's pixels), H (the underlay's, kept when no dimension is found), levelId, underlayId, grid (mm, default 50)
 * @globals   none
 * @db        note None of its own: it writes planUnderlays.H and planEls (walls, doors, windows, stairs, furniture, labels) through kit.plan.
 * @related   kit.plan-furnish
 * @changed   Of several photos on a level, reads the one in the middle of the view.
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

async function ask({ image, prompt }) {
  const sample = window.claude && window.claude.use ? await window.claude.use('sample') : null;
  if (!sample) throw Object.assign(new Error('Claude is not available on this page'), { code: 'unavailable' });
  const lim = await sample.limits().catch(() => null);
  if (!lim || !lim.images) throw Object.assign(new Error('this page cannot send images to Claude'), { code: 'images_unavailable' });
  return sample.json(prompt, { images: [image], modelTier: 'complex', cache: false });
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
  for (const x of list(p.walls, MAX.walls)) {
    const a0 = pt(x.a), b0 = pt(x.b); if (!a0 || !b0) continue;
    let a = world(a0), b = world(b0); const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    if (dy < Math.max(120, dx * 0.04)) a[1] = b[1] = (a[1] + b[1]) / 2; else if (dx < Math.max(120, dy * 0.04)) a[0] = b[0] = (a[0] + b[0]) / 2;
    a = weld(a.map(round)); b = weld(b.map(round)); if (P.geo.dist(a, b) < 200) continue;
    const t = Number.isFinite(x.t) && x.t > 0 ? Math.min(400, Math.max(75, Math.round(x.t / 1000 * w * mmPer / 25) * 25)) : 150;
    const id = P.newId(); built.push({ id, a, b });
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
  return { ops, H, found: { dimensions: (hx ? 1 : 0) + (vy ? 1 : 0), walls, ...found, labels }, notes };
}

let busy = false;
async function run(c) {
  const u = c.underlay(c.centre && c.centre()); if (!u) { c.status('Add a photo first: Trace reads the photo under this level.'); return null; }
  if (busy) return null; busy = true; c.status('Claude is reading the plan. This can take a minute…');
  try {
    const out = build(await Kit.planTrace.ask({ image: await c.image(u[1]), prompt: prompt(u[1].w, u[1].h) }), { w: u[1].w, h: u[1].h, H: u[1].H, levelId: c.levelId, underlayId: u[0] });
    if (!out.found.walls && !out.found.labels) { c.status('Nothing was traced: Claude found no walls in this photo.'); return null; }
    if (!await c.apply(out.ops)) return null;
    c.fit(); const f = out.found; c.status(`Traced ${f.walls} walls, ${f.doors} doors, ${f.windows} windows, ${f.stairs} stairs, ${f.furniture} pieces of furniture and ${f.labels} names from ${f.dimensions} printed dimensions. ${out.notes.join(' ')} Drag what is off; Undo removes the trace.`);
    return out.found;
  } catch (e) {
    c.status(e && e.code === 'not_granted' ? 'Tracing needs your permission to ask Claude.' : 'Not traced: ' + ((e && e.message) || (e && e.code) || 'the request failed') + '.'); return null;
  } finally { busy = false; }
}

Kit.planTrace = { prompt, build, run, ask };
Kit.planSurface.tool({ name: 'trace', label: 'Trace', key: 'T', writes: true, run });
})();
/* /part:page.script.kit.plan-trace */
