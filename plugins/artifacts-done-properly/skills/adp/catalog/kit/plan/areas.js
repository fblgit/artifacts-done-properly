/* part:page.script.kit.plan-areas */
/**
 * Plan rooms and areas
 * Finds the rooms of a plan from its walls and measures them. Kit.planAreas.rooms(plan, levelId) returns every closed room with its name, its area and its outline; two layers put the areas and the wall lengths on a kit.plan-surface; Kit.planAreas.mount(box, {plan}) lists every level's rooms in m² and sq ft with totals. Nothing is stored: move a wall and every figure follows.
 *
 * What it is: a reader of kit.plan. Rooms are the faces of the graph the bounding elements make (every element whose type has bounds: true, the walls): segments are cut where they cross or
 * touch (within 80 mm), the faces are walked, and the outside of each connected group is dropped. An opening with no wall across it does not close a room.
 *   Kit.planAreas.rooms(plan, levelId) -> [{name, area, gross, pts, at, floor, color}]
 *       gross  mm² to the wall centrelines;  area  mm² inside the walls: gross less half the thickness of each wall along the outline (corners counted once too often, so slightly under)
 *       name   the text of every "label" element inside the room, joined with " / " ("" when none);  pts  the outline, flat;  at  where to write on it (the first label, else the centroid)
 *   Kit.planAreas.mount(box, {plan}) -> {destroy()}   a table: level, room, m², sq ft, a total per level; it redraws when the plan changes
 *   A room's floor finish: this kit adds a "floor" choice to the label type (wood, tile, stone, carpet, concrete); the areas layer tints the room with it and rooms() returns it with its colour.
 *       Kit.planAreas.finishes {name: css} holds the colours.
 *   Layers on the surface: "areas" (each room's area under its name, on) and "lengths" (each wall's length along it, off until switched on). Both follow the plan's units.
 *
 * @id        kit.plan-areas
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.2.0
 * @updated   2026-11-30
 * @summary   The rooms of a plan found from its walls, with each room's area in m² and sq ft, wall lengths on the drawing, and a table of rooms and totals per level; all derived, nothing stored.
 * @tags      plan, floorplan, rooms, area, square metres, square feet, measurements, lengths, table, derived
 * @requires  kit.plan, kit.plan-surface
 * @files     kit/plan/areas.css
 * @provides  Kit.planAreas.rooms, Kit.planAreas.mount, Kit.planAreas.finishes
 * @config    Kit.planAreas.rooms(plan, levelId) | returns [{name, area, gross, pts, at}], areas in mm²
 * @config    Kit.planAreas.mount(box, {plan}) | a table of every level's rooms; returns {destroy}
 * @tokens    --ink --ink-2 --rule --accent --panel --f-ui --f-mono
 * @globals   none
 * @db        note None: it reads the plan it is given and writes nothing.
 * @changed   Rooms take a floor finish from their name's label, drawn as a tint.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan, G = P.geo, TOL = 80;
const finishes = { wood: '#c9a26b', tile: '#cfd6d8', stone: '#a9a39a', carpet: '#9c8fb0', concrete: '#b5b5b0' };
{ const l = P.typeOf('label'); if (l) P.type({ ...l, props: { ...l.props, floor: { type: 'choice', default: '', label: 'Floor finish', options: [['', 'None'], ...Object.keys(finishes)] } } }); }
const inside = (p, q) => { let c = false; for (let i = 0, n = q.length, j = n - 2; i < n; j = i, i += 2) if ((q[i + 1] > p[1]) !== (q[j + 1] > p[1]) && p[0] < (q[j] - q[i]) * (p[1] - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; };
const signed = q => { let s = 0; for (let i = 0, n = q.length; i < n; i += 2) s += q[i] * q[(i + 3) % n] - q[(i + 2) % n] * q[i + 1]; return s / 2; };
function cross(a, b, c, d) {      // where segments ab and cd cross, or null
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
}

function rooms(plan, levelId) {
  const segs = [], labels = [], nodes = [];
  for (const [, b] of plan.list('els', levelId)) {
    const t = P.typeOf(b.type);
    if (t && t.bounds && b.geom.kind === 'segment') segs.push({ a: b.geom.a, b: b.geom.b, t: (b.props || {}).thickness || 0 });
    else if (b.type === 'label' && b.geom.kind === 'point') labels.push(b);
  }
  const node = p => { let i = nodes.findIndex(n => G.dist(n, p) < TOL); if (i < 0) i = nodes.push(p) - 1; return i; };
  for (const s of segs) { node(s.a); node(s.b); }
  // cut every segment where another one ends on it or crosses it
  const edges = new Map(), adj = nodes.map(() => []);
  for (const s of segs) {
    const cuts = [s.a, s.b];
    for (const o of segs) if (o !== s) { for (const q of [o.a, o.b]) { const h = G.toSeg(q, s.a, s.b); if (h.d < TOL) cuts.push(q); } const x = cross(s.a, s.b, o.a, o.b); if (x) cuts.push(x); }
    const ids = [...new Set(cuts.map(p => [G.toSeg(p, s.a, s.b).t, node(p)]).sort((x, y) => x[0] - y[0]).map(x => x[1]))];
    for (let i = 1; i < ids.length; i++) { const u = ids[i - 1], v = ids[i], k = u < v ? u + '-' + v : v + '-' + u; if (u !== v && !edges.has(k)) { edges.set(k, s.t); (adj[u] = adj[u] || []).push(v); (adj[v] = adj[v] || []).push(u); } }
  }
  for (let u = 0; u < nodes.length; u++) (adj[u] = adj[u] || []).sort((x, y) => Math.atan2(nodes[x][1] - nodes[u][1], nodes[x][0] - nodes[u][0]) - Math.atan2(nodes[y][1] - nodes[u][1], nodes[y][0] - nodes[u][0]));
  // walk the faces: after arriving at v from u, leave by the neighbour just before u around v
  const seen = new Set(), faces = [];
  for (let u0 = 0; u0 < nodes.length; u0++) for (const v0 of adj[u0]) {
    if (seen.has(u0 + '>' + v0)) continue;
    const ring = []; let u = u0, v = v0, guard = 0;
    do { seen.add(u + '>' + v); ring.push(u); const around = adj[v], w = around[(around.indexOf(u) - 1 + around.length) % around.length]; u = v; v = w; } while ((u !== u0 || v !== v0) && ++guard < 5000);
    faces.push(ring);
  }
  // of each connected group of walls, the largest face is its outside
  const group = new Map();
  for (const ring of faces) {
    const pts = ring.flatMap(i => nodes[i]), gross = Math.abs(signed(pts)); let root = ring[0];
    const stack = [root], comp = new Set(stack); while (stack.length) for (const w of adj[stack.pop()]) if (!comp.has(w)) { comp.add(w); stack.push(w); }
    root = Math.min(...comp);
    let lost = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; lost += G.dist(nodes[a], nodes[b]) * (edges.get(a < b ? a + '-' + b : b + '-' + a) || 0) / 2; }
    (group.get(root) || group.set(root, []).get(root)).push({ pts, gross, area: Math.max(0, gross - lost) });
  }
  const out = [];
  for (const list of group.values()) {
    list.sort((x, y) => y.gross - x.gross);
    for (const f of list.slice(1)) {
      if (f.gross < 300000) continue;
      const mine = labels.filter(l => inside(l.geom.p, f.pts)), n = f.pts.length / 2;
      const floor = (mine.map(l => (l.props || {}).floor).find(Boolean)) || '';
      let cx = 0, cy = 0; for (let i = 0; i < f.pts.length; i += 2) { cx += f.pts[i] / n; cy += f.pts[i + 1] / n; }
      out.push({ name: mine.map(l => String((l.props || {}).text || '')).filter(Boolean).join(' / '), area: f.area, gross: f.gross, pts: f.pts, at: mine.length ? mine[0].geom.p : [cx, cy], named: !!mine.length, floor, color: finishes[floor] || null });
    }
  }
  return out.sort((x, y) => (!x.name - !y.name) || x.name.localeCompare(y.name) || y.area - x.area);      // named rooms first
}

const sqm = mm2 => (mm2 / 1e6).toFixed(2), sqft = mm2 => (mm2 / 92903.04).toFixed(1);
function mount(box, { plan } = {}) {
  const root = document.createElement('div'); root.className = 'kit-pa'; box.append(root);
  const cell = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };
  const row = (tag, cells) => { const tr = document.createElement('tr'); cells.forEach((x, i) => tr.append(cell(tag, x, i > 1 ? 'num' : ''))); return tr; };
  function draw() {
    const table = document.createElement('table'), head = document.createElement('thead'), body = document.createElement('tbody'); table.className = 'kit-pa-table';
    head.append(row('th', ['Level', 'Room', 'm²', 'sq ft'])); table.append(head, body);
    let any = false;
    for (const [id, l] of plan.list('levels')) {
      const list = rooms(plan, id); if (!list.length) continue; any = true;
      list.forEach((r, i) => body.append(row('td', [i ? '' : l.name || id, r.name || 'Unnamed room', sqm(r.area), sqft(r.area)])));
      const sum = list.reduce((s, r) => s + r.area, 0), tr = row('td', ['', 'Total, ' + (l.name || id), sqm(sum), sqft(sum)]); tr.className = 'total'; body.append(tr);
    }
    root.replaceChildren(any ? table : cell('p', 'No closed rooms yet. A room appears here once walls close around it.', 'kit-pa-empty'));
    if (any) root.append(cell('p', 'Areas are inside the walls and approximate; they follow the walls as drawn.', 'kit-pa-note'));
  }
  const off = plan.on(draw); draw();
  return { destroy() { off(); root.remove(); } };
}

Kit.planSurface.layer({
  name: 'areas', label: 'Areas',
  draw(c) {
    const size = Math.max(260, c.px(11)), list = rooms(c.plan, c.levelId);
    return c.svg('g', { class: 'kit-pa-areas' }, [...list.filter(r => r.color).map(r => c.svg('polygon', { points: r.pts.join(' '), fill: r.color, 'fill-opacity': 0.4 })), ...list.map(r => Object.assign(c.svg('text', { x: r.at[0], y: r.at[1] + (r.named ? size * 1.5 : 0), 'font-size': size, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }), { textContent: P.fmtArea(r.area, c.display()) }))]);
  }
});
Kit.planSurface.layer({
  name: 'lengths', label: 'Lengths', on: false,
  draw(c) {
    const size = Math.max(180, c.px(10)), out = [];
    for (const [, b] of c.plan.list('els', c.levelId)) {
      const t = P.typeOf(b.type); if (!t || !t.bounds || b.geom.kind !== 'segment') continue;
      const { a, b: e } = b.geom, L = G.dist(a, e); if (L < size * 3) continue;
      let ang = Math.atan2(e[1] - a[1], e[0] - a[0]) * 180 / Math.PI; if (ang > 90 || ang <= -90) ang += 180;
      const m = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2], lift = ((b.props || {}).thickness || 0) / 2 + size * 0.7;
      out.push(Object.assign(c.svg('text', { x: m[0], y: m[1] - lift, 'font-size': size, 'text-anchor': 'middle', transform: `rotate(${ang} ${m[0]} ${m[1]})` }), { textContent: P.fmt(L, c.display()) }));
    }
    return c.svg('g', { class: 'kit-pa-lengths' }, out);
  }
});

Kit.planAreas = { rooms, mount, finishes };
})();
/* /part:page.script.kit.plan-areas */
