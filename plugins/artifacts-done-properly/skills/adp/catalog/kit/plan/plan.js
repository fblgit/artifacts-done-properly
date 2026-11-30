/* part:page.script.kit.plan */
/**
 * Plan model
 * The record of a scaled plan (a floorplan, a garden, an office layout) and the only way it changes. Kit.plan.open reads a plan, its levels, underlays and elements live from the db; plan.apply(ops) checks and writes; Kit.plan.type registers what an element is. Every coordinate is millimetres. No DOM: kit.plan-surface draws it.
 *
 * What it is: plan/1 (docs/plan-kits.md). One doc per element, so two people or agents editing different elements never overwrite each other.
 * An element is {planId, levelId, type, v, geom, props, host, z}. geom is generic and the core measures and checks from it alone:
 *   {kind: "point", p: [x, y], rot, size: [w, d]}   {kind: "segment", a: [x, y], b: [x, y]}
 *   {kind: "polygon", pts: [x0, y0, x1, y1, ...], closed}   {kind: "hosted", at, width} on the segment of the element named in host
 * Every array is one flat list of numbers, because the db replaces an array whole and merges objects.
 * API:
 *   Kit.plan.type({name, v, label, geom, props, draw2d, extrude, migrate}) -> the type, frozen; the same name replaces
 *       props {name: {type, default}}; draw2d(el, ctx) -> SVG node (kit.plan-surface calls it); extrude is for a 3D reader; migrate(el, fromV) -> el at v
 *   Kit.plan.typeOf(name) -> type | null      Kit.plan.types() -> [type]
 *   Kit.plan.open({col, planId, names, canWrite, onError}) -> Promise<plan>
 *       col(name) -> a db collection (the db capability's shape: doc(id).set/update/delete, where(...).onSnapshot); names {plans, levels, underlays, els} renames the collections
 *       plan  {id, doc, levels, underlays, els (Maps of id -> body), problems (Map of "in/id" -> code), readOnly, canWrite(),
 *              list(in, levelId?) -> [[id, body]] in order, seg(el) -> [a, b] | null, apply(ops, {record}), undo(), redo(), on(fn) -> off, close()}
 *       plan.apply(ops)  ops [{op: "add" | "update" | "remove", in: "els" (default) | "levels" | "underlays" | "plans", id, data | patch}]; one call is one undo step.
 *                        Every op is checked before any is written; a failure throws Kit.plan.Refused with .problems [{op, code}].
 *   Codes: BAD_OP, BAD_GEOM, MISSING_HOST, UNKNOWN_LEVEL, NEWER_SCHEMA, READ_ONLY. An unknown type is never refused: it is kept, and drawn from its geom.
 *   A doc that arrives by snapshot (an agent wrote it) gets the same checks: a failure is listed in plan.problems and the element is left out of list().
 *   Kit.plan.geo  dist, len(geom), area(pts), bbox(pts), toSeg(p, a, b) -> {d, t, p}, H.apply(H, p), H.inv(H), H.fit(p1, p2, w1, w2) (image px to world, similarity)
 *   Kit.plan.fmt(mm, display) and Kit.plan.fmtArea(mm2, display)   display "m" | "mm" | "ft-in";   Kit.plan.parseLen("12500", "12.5 m", "41'-0\"") -> mm | null
 *
 * @id        kit.plan
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.2.1
 * @updated   2026-11-30
 * @summary   The record of a scaled plan in millimetres: levels, underlays and one doc per element, a checked write path with undo, and a registry of element types.
 * @tags      plan, floorplan, model, millimetres, levels, elements, registry, undo, geometry, measure
 * @requires  none
 * @files     none
 * @provides  Kit.plan.type, Kit.plan.typeOf, Kit.plan.types, Kit.plan.open, Kit.plan.geo, Kit.plan.fmt, Kit.plan.fmtArea, Kit.plan.parseLen, Kit.plan.Refused, Kit.plan.newId
 * @config    Kit.plan.open({col, planId, names, canWrite, onError}) | col(name) returns a db collection; names {plans, levels, underlays, els}; canWrite a boolean or a function
 * @config    Kit.plan.type(def) | name, v, label, geom (point, segment, polygon, hosted), props, draw2d(el, ctx), extrude(el, ctx), migrate(el, fromV)
 * @globals   none
 * @db        reads plans; planLevels; planUnderlays; planEls (or the configured names), each filtered by planId, through onSnapshot / writes plans {schema, name, display, axis}; planLevels {planId, name, order, elevation, height}; planUnderlays {planId, levelId, asset or src, w, h, H, opacity}; planEls {planId, levelId, type, v, geom, props, host, z}
 * @changed   An element of a known type whose geometry is of another kind is refused (BAD_GEOM).
 * @related   kit.plan-surface, kit.plan-building
 */
(function () {
'use strict';
const Kit = window.Kit = window.Kit || { version: '0.1.0' };
const NAMES = { plans: 'plans', levels: 'planLevels', underlays: 'planUnderlays', els: 'planEls' };
const SCHEMA = 1, KINDS = ['point', 'segment', 'polygon', 'hosted'];
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const nums = (a, n) => Array.isArray(a) && (n ? a.length === n : a.length >= 4 && a.length % 2 === 0) && a.every(Number.isFinite);
const clone = v => JSON.parse(JSON.stringify(v));
// the db's update(): objects merge, anything else (arrays too) replaces
const merge = (a, b) => { const o = { ...a }; for (const k in b) o[k] = isObj(b[k]) && isObj(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(15)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

// ---------------------------------------------------------------- geometry
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const H = {
  apply(h, p) { const w = h[6] * p[0] + h[7] * p[1] + h[8]; return [(h[0] * p[0] + h[1] * p[1] + h[2]) / w, (h[3] * p[0] + h[4] * p[1] + h[5]) / w]; },
  inv(h) {
    const [a, b, c, d, e, f, g, i, j] = h, A = e * j - f * i, B = f * g - d * j, C = d * i - e * g, det = a * A + b * B + c * C;
    return [A, c * i - b * j, b * f - c * e, B, a * j - c * g, c * d - a * f, C, b * g - a * i, a * e - b * d].map(x => x / det);
  },
  // the similarity (scale, rotation, shift) that sends image points p1, p2 to world points w1, w2
  fit(p1, p2, w1, w2) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1], ux = w2[0] - w1[0], uy = w2[1] - w1[1], n = dx * dx + dy * dy;
    const a = (ux * dx + uy * dy) / n, b = (uy * dx - ux * dy) / n;
    return [a, -b, w1[0] - a * p1[0] + b * p1[1], b, a, w1[1] - b * p1[0] - a * p1[1], 0, 0, 1];
  },
  // the homography that sends four image points to four world points (a slanted photo of a rectangle squared up), or null when they do not span one
  fit4(src, dst) {
    const m = [];
    for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
      if (Math.abs(m[p][c]) < 1e-9) return null; [m[c], m[p]] = [m[p], m[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k]; }
    }
    return [...m.map((r, i) => r[8] / r[i]), 1];
  }
};
const geo = {
  dist, H,
  len(g) { if (g.kind === 'segment') return dist(g.a, g.b); if (g.kind === 'hosted') return g.width; if (g.kind !== 'polygon') return 0;
    let s = 0; const p = g.pts, n = p.length; for (let i = 2; i < n; i += 2) s += dist([p[i - 2], p[i - 1]], [p[i], p[i + 1]]);
    return g.closed ? s + dist([p[n - 2], p[n - 1]], [p[0], p[1]]) : s; },
  area(p) { let s = 0; for (let i = 0, n = p.length; i < n; i += 2) s += p[i] * p[(i + 3) % n] - p[(i + 2) % n] * p[i + 1]; return Math.abs(s) / 2; },
  bbox(p) { let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x1 = Math.min(x1, p[i]); x2 = Math.max(x2, p[i]); y1 = Math.min(y1, p[i + 1]); y2 = Math.max(y2, p[i + 1]); }
    return [x1, y1, x2, y2]; },
  toSeg(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], n = dx * dx + dy * dy, t = n ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / n)) : 0;
    const q = [a[0] + t * dx, a[1] + t * dy]; return { d: dist(p, q), t, p: q }; }
};

// ---------------------------------------------------------------- units
const r = (n, d) => n.toFixed(d).replace(/\.?0+$/, '');
function fmt(mm, display) {
  if (display === 'mm') return Math.round(mm) + ' mm';
  if (display !== 'ft-in') return (mm / 1000).toFixed(2) + ' m';
  const inches = Math.round(mm / 25.4); return Math.floor(inches / 12) + "'-" + (inches % 12) + '"';
}
const fmtArea = (mm2, display) => display === 'ft-in' ? r(mm2 / 92903.04, 1) + ' sq ft' : r(mm2 / 1e6, 2) + ' m²';
function parseLen(s) {
  s = String(s).trim().toLowerCase();
  let m = /^(\d+(?:\.\d+)?)\s*(?:'|ft)\s*-?\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?$/.exec(s);
  if (m) return (+m[1] * 12 + +(m[2] || 0)) * 25.4;
  m = /^(\d+(?:\.\d+)?)\s*(mm|cm|m)?$/.exec(s);
  return m && +m[1] > 0 ? +m[1] * ({ cm: 10, m: 1000 }[m[2]] || 1) : null;
}

// ---------------------------------------------------------------- types
const types = new Map();
function type(def) {
  if (!def || !def.name || !KINDS.includes(def.geom)) throw new TypeError('Kit.plan.type needs a name and a geom of ' + KINDS.join(', '));
  const t = Object.freeze({ v: 1, label: def.name, props: {}, ...def }); types.set(t.name, t); return t;
}

// ---------------------------------------------------------------- checks
class Refused extends Error { constructor(problems) { super('plan refused: ' + problems.map(p => p.code).join(', ')); this.problems = problems; } }
function badGeom(g) {
  if (!isObj(g)) return true;
  if (g.kind === 'point') return !nums(g.p, 2);
  if (g.kind === 'segment') return !nums(g.a, 2) || !nums(g.b, 2);
  if (g.kind === 'polygon') return !nums(g.pts);
  if (g.kind === 'hosted') return !Number.isFinite(g.at) || !(g.width > 0);
  return true;
}
// the one check, for an op before it is written and for a doc that arrived by snapshot
function checkEl(el, els, levels) {
  const t = types.get(el.type);
  if (badGeom(el.geom) || (t && t.geom && t.geom !== el.geom.kind)) return 'BAD_GEOM';   // a known type keeps its kind of geometry
  if (el.geom.kind === 'hosted') { const h = els.get(el.host); if (!h || !h.geom || h.geom.kind !== 'segment') return 'MISSING_HOST'; }
  if (levels && !levels.has(el.levelId)) return 'UNKNOWN_LEVEL';
  return null;
}

// ---------------------------------------------------------------- open
async function open({ col, planId, names, canWrite = true, onError } = {}) {
  if (typeof col !== 'function' || !planId) throw new TypeError('Kit.plan.open needs col(name) and planId');
  const N = { ...NAMES, ...names }, sets = { plans: new Map(), levels: new Map(), underlays: new Map(), els: new Map() };
  const pending = new Map(), chains = new Map(), listeners = new Set(), undoS = [], redoS = [], unsub = [];
  let queued = false, loaded = 0;
  const plan = {
    id: planId, levels: sets.levels, underlays: sets.underlays, els: sets.els, problems: new Map(),
    get doc() { return sets.plans.get(planId) || null; },
    get readOnly() { const m = /^plan\/(\d+)/.exec((plan.doc || {}).schema || ''); return !!m && +m[1] > SCHEMA; },
    canWrite: () => !plan.readOnly && (typeof canWrite === 'function' ? !!canWrite() : !!canWrite),
    list(name, levelId) {
      return [...sets[name]].filter(([id, d]) => !plan.problems.has(name + '/' + id) && (levelId == null || d.levelId === levelId))
        .sort((x, y) => ((x[1].order ?? x[1].z ?? 0) - (y[1].order ?? y[1].z ?? 0)) || (x[0] < y[0] ? -1 : 1));
    },
    seg(el) {
      const g = el.geom; if (g.kind === 'segment') return [g.a, g.b]; if (g.kind !== 'hosted') return null;
      const h = sets.els.get(el.host); if (!h || h.geom.kind !== 'segment') return null;
      const { a, b } = h.geom, L = dist(a, b) || 1, at = t => [a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L];
      return [at(g.at), at(g.at + g.width)];
    },
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    apply, undo: () => step(undoS, redoS), redo: () => step(redoS, undoS),
    close() { unsub.forEach(f => f()); listeners.clear(); }
  };
  function emit() { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; recheck(); listeners.forEach(f => f(plan)); }); }
  function recheck() {
    plan.problems.clear();
    for (const [id, d] of sets.els) {
      const t = types.get(d.type);
      if (t && t.migrate && (d.v || 1) < t.v) sets.els.set(id, t.migrate(clone(d), d.v || 1));
      const code = checkEl(sets.els.get(id), sets.els, loaded >= 4 ? sets.levels : null); if (code) plan.problems.set('els/' + id, code);
    }
    if (plan.readOnly) plan.problems.set('plans/' + planId, 'NEWER_SCHEMA');
  }
  // one write at a time per doc; a doc with a write in flight keeps its local body when a snapshot lands
  function write(name, id, fn) {
    const k = name + '/' + id; pending.set(k, (pending.get(k) || 0) + 1);
    const done = () => { const n = pending.get(k) - 1; if (n) pending.set(k, n); else pending.delete(k); };
    const p = (chains.get(k) || Promise.resolve()).then(() => fn(col(N[name]).doc(id))).then(done, e => { done(); if (onError) onError(e); else throw e; });
    chains.set(k, p.catch(() => {})); return p;
  }
  function apply(ops, { record = true } = {}) {
    const next = { plans: new Map(sets.plans), levels: new Map(sets.levels), underlays: new Map(sets.underlays), els: new Map(sets.els) };
    const bad = [], inverse = [], now = Date.now();
    if (!plan.canWrite()) throw new Refused(ops.map(op => ({ op, code: plan.readOnly ? 'NEWER_SCHEMA' : 'READ_ONLY' })));
    ops = ops.map(o => ({ in: 'els', ...o, id: o.id || newId() }));
    for (const o of ops) {
      const m = next[o.in], was = m && m.get(o.id);
      if (!m || !['add', 'update', 'remove'].includes(o.op) || (o.op !== 'add' && !was)) { bad.push({ op: o, code: 'BAD_OP' }); continue; }
      if (o.op === 'remove') { m.delete(o.id); inverse.unshift({ op: 'add', in: o.in, id: o.id, data: was }); continue; }
      const body = o.op === 'add' ? { ...(o.in === 'plans' ? {} : { planId }), ...clone(o.data), ...(o.in === 'els' ? { v: o.data.v || (types.get(o.data.type) || {}).v || 1, created: now } : {}) } : merge(was, clone(o.patch));
      if (o.in === 'els') body.updated = now;
      m.set(o.id, body); o.body = body;
      inverse.unshift(o.op === 'add' ? { op: 'remove', in: o.in, id: o.id } : { op: 'add', in: o.in, id: o.id, data: was });
    }
    for (const o of ops) if (o.in === 'els' && o.body) { const code = checkEl(next.els.get(o.id) || o.body, next.els, next.levels); if (code) bad.push({ op: o, code }); }
    for (const [id, d] of next.els) if (d.geom && d.geom.kind === 'hosted' && !next.els.has(d.host) && sets.els.has(d.host)) bad.push({ op: { id }, code: 'MISSING_HOST' });
    if (bad.length) throw new Refused(bad);
    for (const k in next) { sets[k].clear(); for (const [id, d] of next[k]) sets[k].set(id, d); }
    if (record) { undoS.push(inverse); if (undoS.length > 100) undoS.shift(); redoS.length = 0; }
    emit();
    return Promise.all(ops.map(o => write(o.in, o.id, ref => o.op === 'remove' ? ref.delete() : o.op === 'add' ? ref.set(o.body) : ref.update({ ...clone(o.patch), ...(o.in === 'els' ? { updated: now } : {}) })))).then(() => inverse);
  }
  function step(from, to) {
    const ops = from.pop(); if (!ops) return null;
    // an inverse "add" of a doc that still exists is a restore: set() replaces it whole
    const live = ops.filter(o => o.op !== 'remove' || sets[o.in].has(o.id));
    const back = [];
    for (const o of live) {
      const was = sets[o.in].get(o.id);
      back.unshift(o.op === 'remove' ? { op: 'add', in: o.in, id: o.id, data: was } : was ? { op: 'add', in: o.in, id: o.id, data: was } : { op: 'remove', in: o.in, id: o.id });
      if (o.op === 'remove') sets[o.in].delete(o.id); else sets[o.in].set(o.id, o.data);
      write(o.in, o.id, ref => o.op === 'remove' ? ref.delete() : ref.set(o.data));
    }
    to.push(back); emit(); return live;
  }
  await new Promise(resolve => {
    const t = setTimeout(resolve, 10000);
    const sub = (name, q) => {
      let first = true;
      unsub.push(q.onSnapshot(snap => {
        const m = sets[name], seen = new Set();
        for (const d of snap.docs) { seen.add(d.id); if (!pending.has(name + '/' + d.id)) m.set(d.id, d.data()); }
        for (const id of [...m.keys()]) if (!seen.has(id) && !pending.has(name + '/' + id)) m.delete(id);
        if (first) { first = false; if (++loaded >= 4) { clearTimeout(t); resolve(); } }
        emit();
      }, e => { if (onError) onError(e); clearTimeout(t); resolve(); }));
    };
    sub('plans', { onSnapshot: (next, err) => col(N.plans).doc(planId).onSnapshot(s => next({ docs: s.exists ? [s] : [] }), err) });
    for (const name of ['levels', 'underlays', 'els']) sub(name, col(N[name]).where('planId', '==', planId));
  });
  recheck();
  return plan;
}

Kit.plan = { type, typeOf: n => types.get(n) || null, types: () => [...types.values()], open, geo, fmt, fmtArea, parseLen, Refused, newId };
})();
/* /part:page.script.kit.plan */
