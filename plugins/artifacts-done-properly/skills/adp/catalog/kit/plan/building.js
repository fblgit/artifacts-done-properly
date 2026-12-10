/* part:page.script.kit.plan-building */
/**
 * Plan building types
 * What a building is made of, registered on a kit.plan and its surface: wall, door, window and stair, each with its tool. A wall is a centreline with a thickness; a door or a window sits on a wall and moves with it; a stair is a rectangle of treads with an arrow. Everything is in millimetres. The core never learns about any of them.
 *
 * What it is: registrations only.
 *   wall    {geom: {kind: "segment", a, b}, props: {thickness (150), height}}; bounds: true, so room finders (kit.plan-areas) count it as an edge of a room
 *   door    {geom: {kind: "hosted", at, width (900)}, host: <wall id>, props: {swing: 0 to 3}}; swing picks the hinge end and the side the leaf opens to
 *   window  {geom: {kind: "hosted", at, width (1200)}, host: <wall id>}
 *   roof    {geom: {kind: "polygon", pts, closed: true}, props: {thickness (200), lift (mm above the floor; the level's height when not set), pitch (degrees; above 0 a gable or a hip stands on the plate), form (gable | hip)}}; a roof, a deck or a slab
 *   stair   {geom: {kind: "polygon", pts: 4 corners, closed: true}, props: {steps, up: 0 | 1}}; treads run across the longer side, the arrow points up the flight
 * A wall's finish (plaster, brick, concrete, wood, stone, glass) is a prop, seen in 3D. Roof (O): click its corners, Enter ends.
 * Tools: Wall (W): click to start, click again for each corner, Enter or double-click ends. Door (D) and Window (N): click a wall to place one centred on the click; with Door, click a door to
 * turn its swing. Stair (S): click two opposite corners. Drag any of them with Select; a door or window slides along its wall.
 * For a 3D reader each type has extrude(el, x) -> solids (x: {height (the level's), host, guests}); a wall is cut around what sits on it, by that type's opening {sill, head} in mm.
 * Kit.planBuilding holds the registered types {wall, door, window, stair}, and opening(host, at, width) -> the [a, b] of a hosted span.
 *
 * @id        kit.plan-building
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.5.0
 * @updated   2026-11-30
 * @summary   Wall, door, window and stair for a plan, each with its tool: walls chained and snapped, doors and windows hosted on a wall with a swing, stairs as treads with an arrow.
 * @tags      plan, floorplan, wall, door, window, stair, building, tool, element type
 * @requires  kit.plan, kit.plan-surface
 * @files     kit/plan/building.css
 * @provides  Kit.planBuilding.wall, Kit.planBuilding.door, Kit.planBuilding.window, Kit.planBuilding.stair, Kit.planBuilding.roof, Kit.planBuilding.opening, Kit.planBuilding.finishes
 * @config    wall | {type: "wall", geom: {kind: "segment", a, b}, props: {thickness, height}}; tool "wall" (key W)
 * @config    door, window | {type, geom: {kind: "hosted", at, width}, host, props: {swing}}; tools "door" (D) and "window" (N)
 * @config    stair | {type: "stair", geom: {kind: "polygon", pts, closed: true}, props: {steps, up}}; tool "stair" (S)
 * @tokens    --ink --ink-2 --sunk --bg
 * @globals   none
 * @db        note None of its own: its elements are planEls docs written through kit.plan.
 * @changed   A roof type and tool, flat, gabled or hipped; a wall's finish.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan, G = P.geo;
const thick = el => (el && el.props && el.props.thickness) || 150;
const line = (svg, a, b, w, cls) => svg('line', { class: cls, x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'stroke-width': w, 'stroke-linecap': 'square' });
const thin = (svg, a, b) => svg('line', { class: 'kit-pb-thin', x1: a[0], y1: a[1], x2: b[0], y2: b[1], 'vector-effect': 'non-scaling-stroke' });
const add = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k];
const frame = s => { const w = G.dist(s[0], s[1]) || 1, u = [(s[1][0] - s[0][0]) / w, (s[1][1] - s[0][1]) / w]; return { w, u, n: [-u[1], u[0]] }; };
const opening = (host, at, width) => { const f = frame([host.geom.a, host.geom.b]); return [add(host.geom.a, f.u, at), add(host.geom.a, f.u, at + width)]; };
// the hole an opening cuts in its wall
const gap = (d, s, f) => { const t = thick(d.host) / 2 + 12; return d.svg('polygon', { class: 'kit-pb-gap', points: [add(s[0], f.n, t), add(s[1], f.n, t), add(s[1], f.n, -t), add(s[0], f.n, -t)].flat().join(' ') }); };

const finishes = { brick: '#b5654a', concrete: '#a9aaa6', wood: '#b98a55', stone: '#8f8a80', glass: '#9cc4e4' };      // a wall's finish, seen in 3D
const wall = P.type({
  name: 'wall', v: 1, label: 'Wall', geom: 'segment', bounds: true,
  props: { thickness: { type: 'length', default: 150 }, height: { type: 'length', default: null }, finish: { type: 'choice', default: '', options: [['', 'Plaster'], ...Object.keys(finishes)] } },
  draw2d: (el, d) => line(d.svg, el.geom.a, el.geom.b, thick(el), 'kit-pb-wall'),
  extrude(el, x) {      // full height between the openings, a sill under and a head over each
    const f = frame([el.geom.a, el.geom.b]), t = thick(el), H = (el.props && el.props.height) || x.height, rot = Math.atan2(f.u[1], f.u[0]) * 180 / Math.PI, out = [];
    const fin = (el.props && el.props.finish) || '', piece = (from, to, z, h) => { if (to - from > 1 && h > 1) out.push({ at: add(el.geom.a, f.u, (from + to) / 2), size: [to - from, t], rot, z, h, color: finishes[fin] || '#e9e5dc', opacity: fin === 'glass' ? 0.4 : undefined, part: 'walls' }); };
    let at = -t / 2;
    for (const g of x.guests.filter(g => (P.typeOf(g.type) || {}).opening).sort((p, q) => p.geom.at - q.geom.at)) {
      const o = P.typeOf(g.type).opening, a = Math.max(at, g.geom.at), b = Math.min(f.w, g.geom.at + g.geom.width); if (b <= a) continue;
      piece(at, a, 0, H); piece(a, b, 0, o.sill); piece(a, b, o.head, H - o.head); at = b;
    }
    piece(at, f.w + t / 2, 0, H); return out;
  }
});
// a door leaf or a pane of glass, standing in its opening
const pane = (el, x, depth, color, opacity) => { if (!x.host) return []; const s = opening(x.host, el.geom.at, el.geom.width), f = frame(s), o = P.typeOf(el.type).opening;
  return [{ at: add(s[0], f.u, f.w / 2), size: [f.w, depth], rot: Math.atan2(f.u[1], f.u[0]) * 180 / Math.PI, z: o.sill, h: o.head - o.sill, color, opacity, part: 'openings' }]; };

const door = P.type({
  name: 'door', v: 1, label: 'Door', geom: 'hosted', opening: { sill: 0, head: 2100 }, extrude: (el, x) => pane(el, x, 40, '#b98a55'),
  props: { swing: { type: 'choice', default: 0, options: [[0, 'Hinge at start, one side'], [1, 'Hinge at end, one side'], [2, 'Hinge at start, other side'], [3, 'Hinge at end, other side']] } },
  draw2d(el, d) {
    const s = d.seg; if (!s) return null;
    const f = frame(s), sw = (el.props && el.props.swing) || 0, hinge = s[sw & 1], other = s[1 - (sw & 1)], tip = add(hinge, f.n, (sw & 2 ? -1 : 1) * f.w);
    const cw = (tip[0] - hinge[0]) * (other[1] - hinge[1]) - (tip[1] - hinge[1]) * (other[0] - hinge[0]) > 0 ? 1 : 0;
    return d.svg('g', { class: 'kit-pb-door' }, [gap(d, s, f), thin(d.svg, hinge, tip),
      d.svg('path', { class: 'kit-pb-thin kit-pb-arc', d: `M${tip[0]} ${tip[1]} A${f.w} ${f.w} 0 0 ${cw} ${other[0]} ${other[1]}`, 'vector-effect': 'non-scaling-stroke' })]);
  }
});

const windowT = P.type({
  name: 'window', v: 1, label: 'Window', geom: 'hosted', props: {}, opening: { sill: 900, head: 2100 }, extrude: (el, x) => pane(el, x, 30, '#9cc4e4', 0.45),
  draw2d(el, d) {
    const s = d.seg; if (!s) return null;
    const f = frame(s), t = thick(d.host) / 2;
    return d.svg('g', { class: 'kit-pb-window' }, [gap(d, s, f), thin(d.svg, add(s[0], f.n, t), add(s[1], f.n, t)), thin(d.svg, add(s[0], f.n, -t), add(s[1], f.n, -t)), thin(d.svg, s[0], s[1]),
      thin(d.svg, add(s[0], f.n, t), add(s[0], f.n, -t)), thin(d.svg, add(s[1], f.n, t), add(s[1], f.n, -t))]);
  }
});

function flight(el) {
  const q = el.geom.pts; if (q.length !== 8) return null;
  let c = [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]];
  if (G.dist(c[0], c[1]) < G.dist(c[1], c[2])) c = [c[1], c[2], c[3], c[0]];      // c0 to c1 is the flight
  return { c, n: Math.max(2, Math.min(60, (el.props && el.props.steps) || 12)), f: frame([c[0], c[1]]), side: [c[3][0] - c[0][0], c[3][1] - c[0][1]] };
}
const stair = P.type({
  name: 'stair', v: 1, label: 'Stair', geom: 'polygon', props: { steps: { type: 'integer', default: 12 }, up: { type: 'integer', default: 0 } },
  draw2d(el, d) {
    const q = el.geom.pts, fl = flight(el); if (!fl) return null;
    const { c, n, f, side } = fl, kids = [d.svg('polygon', { class: 'kit-pb-stair', points: q.join(' '), 'vector-effect': 'non-scaling-stroke' })];
    for (let i = 1; i < n; i++) { const p = add(c[0], f.u, f.w * i / n); kids.push(thin(d.svg, p, [p[0] + side[0], p[1] + side[1]])); }
    let a = [c[0][0] + side[0] / 2, c[0][1] + side[1] / 2], b = add(a, f.u, f.w); if (el.props && el.props.up) [a, b] = [b, a];
    const dir = frame([a, b]), tip = add(b, dir.u, -f.w / n / 2), h = Math.min(f.w / n, 300);
    kids.push(thin(d.svg, add(a, dir.u, f.w / n / 2), tip), thin(d.svg, tip, add(add(tip, dir.u, -h), dir.n, h / 2)), thin(d.svg, tip, add(add(tip, dir.u, -h), dir.n, -h / 2)));
    return d.svg('g', null, kids);
  },
  extrude(el, x) {      // solid steps rising along the flight
    const fl = flight(el); if (!fl) return [];
    const { c, n, f, side } = fl, mid = [c[0][0] + side[0] / 2, c[0][1] + side[1] / 2], rot = Math.atan2(f.u[1], f.u[0]) * 180 / Math.PI;
    return Array.from({ length: n }, (_, i) => ({ at: add(mid, f.u, f.w * (i + 0.5) / n), size: [f.w / n, Math.hypot(side[0], side[1])], rot, z: 0, h: x.height * ((el.props && el.props.up) ? n - i : i + 1) / n, color: '#cdbfa6', part: 'stairs' }));
  }
});

Kit.planSurface.tool({
  name: 'wall', label: 'Wall', key: 'W', writes: true, hint: 'Click to start a wall, click again for each corner. Enter or double-click ends.',
  down(e, c) {
    const s = c.s, p = c.snap(c.world(e), { from: s.from });
    if (s.from && G.dist(s.from, p) > 1) c.apply([{ op: 'add', data: { type: 'wall', levelId: c.levelId, geom: { kind: 'segment', a: s.from, b: p }, props: { thickness: wall.props.thickness.default }, host: null, z: 0 } }]);
    s.from = p;
  },
  move(e, c) { const s = c.s; if (s.from) { const n = line(c.svg, s.from, c.snap(c.world(e), { from: s.from }), wall.props.thickness.default, 'kit-pb-wall'); n.setAttribute('opacity', '0.45'); c.preview(n); } },
  done(c) { c.s = {}; c.preview(null); },
  cancel(c) { c.preview(null); }
});

// Door and Window: one tool shape. A click on a wall places one centred there; a click on a door turns its swing.
function openingTool(type, label, key, width) {
  const spot = (e, c) => {
    const p = c.world(e), id = c.hit(p), b = id && c.plan.els.get(id);
    if (!b || !P.typeOf(b.type) || !P.typeOf(b.type).bounds) return { id, b };
    const L = G.dist(b.geom.a, b.geom.b), w = Math.min(width, Math.floor((L - 100) / 50) * 50); if (w < 300) return { short: true };
    return { host: id, hb: b, w, at: Math.round(Math.max(0, Math.min(L - w, G.toSeg(p, b.geom.a, b.geom.b).t * L - w / 2)) / 10) * 10 };
  };
  Kit.planSurface.tool({
    name: type.name, label, key, writes: true, hint: `Click a wall to put a ${type.name} there.` + (type === door ? ' Click a door to turn its swing.' : ''),
    down(e, c) {
      const s = spot(e, c);
      if (s.host) c.apply([{ op: 'add', data: { type: type.name, levelId: c.levelId, geom: { kind: 'hosted', at: s.at, width: s.w }, props: type === door ? { swing: 0 } : {}, host: s.host, z: 1 } }]);
      else if (s.b && s.b.type === 'door' && type === door) c.apply([{ op: 'update', id: s.id, patch: { props: { swing: (((s.b.props || {}).swing || 0) + 1) % 4 } } }]);
      else c.status(s.short ? 'That wall is too short for it.' : `Click on a wall to place a ${type.name}.`);
    },
    move(e, c) {
      const s = spot(e, c); if (!s.host) return c.preview(null);
      const n = type.draw2d({ props: {} }, { svg: c.svg, px: c.px, seg: opening(s.hb, s.at, s.w), host: s.hb }); n.setAttribute('opacity', '0.6'); c.preview(n);
    },
    cancel(c) { c.preview(null); }
  });
}
openingTool(door, 'Door', 'D', 900);
openingTool(windowT, 'Window', 'N', 1200);

Kit.planSurface.tool({
  name: 'stair', label: 'Stair', key: 'S', writes: true, hint: 'Click two opposite corners of the stair.',
  rect: (a, b) => [a[0], a[1], b[0], a[1], b[0], b[1], a[0], b[1]],
  down(e, c) {
    const s = c.s, p = c.snap(c.world(e)); if (!s.from) { s.from = p; return; }
    const w = Math.abs(p[0] - s.from[0]), h = Math.abs(p[1] - s.from[1]); c.s = {}; c.preview(null);
    if (Math.min(w, h) < 300) return c.status('Too small for a stair.');
    c.apply([{ op: 'add', data: { type: 'stair', levelId: c.levelId, geom: { kind: 'polygon', pts: this.rect(s.from, p), closed: true }, props: { steps: Math.max(2, Math.round(Math.max(w, h) / 250)), up: 0 }, host: null, z: 1 } }]);
  },
  move(e, c) { const s = c.s; if (s.from) c.preview(c.svg('polygon', { class: 'kit-pb-stair', opacity: 0.6, points: this.rect(s.from, c.snap(c.world(e))).join(' '), 'vector-effect': 'non-scaling-stroke' })); },
  cancel(c) { c.preview(null); }
});

const roof = P.type({
  name: 'roof', v: 1, label: 'Roof', geom: 'polygon', outline: true, props: { thickness: { type: 'length', default: 200 }, lift: { type: 'length', default: null, label: 'Height above the floor', min: 0 }, pitch: { type: 'integer', default: 0, label: 'Pitch (degrees, 0 is flat)', min: 0, max: 60 }, form: { type: 'choice', default: 'gable', label: 'Pitched as', options: ['gable', 'hip'] } },
  draw2d: (el, d) => d.svg('polygon', { class: 'kit-pb-roof', points: el.geom.pts.join(' '), 'vector-effect': 'non-scaling-stroke' }),
  extrude(el, x) {      // a plate, and over it, when pitched, a gable or a hip along the longer side of its bounding box
    const q = el.geom.pts, p = el.props || {}; if (q.length < 6) return [];
    const z = p.lift ?? x.height, h = p.thickness || 200, out = [{ pts: q, z, h, color: '#8c5a4a', part: 'roofs' }], pitch = Math.min(60, p.pitch || 0); if (!(pitch > 0)) return out;
    const [x1, y1, x2, y2] = G.bbox(q), wide = x2 - x1 >= y2 - y1, lo = wide ? [x1, x2] : [y1, y2], ac = wide ? [y1, y2] : [x1, x2], mid = (ac[0] + ac[1]) / 2, top = z + h + Math.tan(pitch * Math.PI / 180) * (ac[1] - ac[0]) / 2;
    const inset = p.form === 'hip' ? Math.min(ac[1] - ac[0], lo[1] - lo[0]) / 2 : 0, along = (i, j) => j === 2 ? lo[i] + (i ? -inset : inset) : lo[i];      // a hip pulls each end of the ridge in by half the span
    const at = (i, j, up) => wide ? [along(i, j), j === 2 ? mid : ac[j], up ? top : z + h] : [j === 2 ? mid : ac[j], along(i, j), up ? top : z + h], tri = (...c) => c.flat();
    const tris = [0, 1].flatMap(j => [tri(at(0, j), at(1, j), at(1, 2, 1)), tri(at(0, j), at(1, 2, 1), at(0, 2, 1))]).concat([0, 1].map(i => tri(at(i, 0), at(i, 1), at(i, 2, 1)))).flat();
    return out.concat({ tris, color: '#8c5a4a', part: 'roofs' });
  }
});
Kit.planSurface.tool({
  name: 'roof', label: 'Roof', key: 'O', writes: true, hint: 'Click the corners of a roof or a slab, going round it. Enter or double-click ends.',
  down(e, c) { const s = c.s; (s.pts = s.pts || []).push(c.snap(c.world(e), { from: s.pts && s.pts[s.pts.length - 1] })); this.show(c); },
  move(e, c) { if (c.s.pts) this.show(c, c.snap(c.world(e), { from: c.s.pts[c.s.pts.length - 1] })); },
  done(c) {
    const pts = (c.s.pts || []).filter((q, i, a) => !i || G.dist(q, a[i - 1]) > 1); c.s = {}; c.preview(null); if (pts.length < 3) return c.status('A roof needs three corners.');
    c.apply([{ op: 'add', data: { type: 'roof', levelId: c.levelId, geom: { kind: 'polygon', pts: pts.flat(), closed: true }, props: { thickness: 200 }, host: null, z: 3 } }]);
  },
  cancel(c) { c.preview(null); },
  show(c, tip) { const q = tip ? [...c.s.pts, tip] : c.s.pts; c.preview(c.svg('polygon', { class: 'kit-pb-roof', points: q.flat().join(' '), 'vector-effect': 'non-scaling-stroke' })); }
});

Kit.planBuilding = { wall, door, window: windowT, stair, roof, opening, finishes };
})();
/* /part:page.script.kit.plan-building */
