"""kit.plan in node with a stand-in db: the write path, the checks, undo, snapshot docs and the geometry; kit.plan-trace's build; kit.plan-areas' rooms; kit.plan-3d's solids (docs/plan-kits.md).
Skipped when node is not on PATH."""
import os
import shutil
import subprocess
import unittest

PLAN_JS = os.path.join(os.path.dirname(__file__), '..', 'plugins', 'artifacts-done-properly', 'skills', 'adp', 'catalog', 'kit', 'plan', 'plan.js')
TRACE_JS = os.path.join(os.path.dirname(PLAN_JS), 'trace.js')
AREAS_JS = os.path.join(os.path.dirname(PLAN_JS), 'areas.js')
MORE_JS = [os.path.join(os.path.dirname(PLAN_JS), n) for n in ('building.js', 'furnish.js', 'view3d.js', 'inspector.js', 'export.js')]

HARNESS = r"""
const assert = require('assert'); global.window = {}; require(process.argv[1]); const P = window.Kit.plan;
const store = {}, subs = [];                      // {collection: {id: body}}, as the db: update merges objects and replaces arrays
const merge = (a, b) => { const o = {...a}; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] ? merge(o[k], b[k]) : b[k]; return o; };
const snap = n => ({docs: Object.entries(store[n] || {}).map(([id, d]) => ({id, exists: true, data: () => d}))});
const fire = () => subs.forEach(f => f());
const col = n => ({
  doc: id => ({ set: async d => { (store[n] = store[n] || {})[id] = d; fire(); }, update: async d => { store[n][id] = merge(store[n][id], d); fire(); }, delete: async () => { delete store[n][id]; fire(); },
                onSnapshot: next => { const f = () => { const d = (store[n] || {})[id]; next({id, exists: !!d, data: () => d}); }; subs.push(f); f(); return () => {}; } }),
  where: () => ({ onSnapshot: next => { const f = () => next(snap(n)); subs.push(f); f(); return () => {}; } }) });
const tick = () => new Promise(r => setTimeout(r, 5));
(async () => {
  P.type({name: 'wall', geom: 'segment'});
  const plan = await P.open({col, planId: 'p1'});
  await plan.apply([{op: 'add', in: 'plans', id: 'p1', data: {schema: 'plan/1', display: 'm'}}, {op: 'add', in: 'levels', id: 'l0', data: {name: 'G'}}]);
  const wall = {type: 'wall', levelId: 'l0', geom: {kind: 'segment', a: [0, 0], b: [4000, 0]}, props: {thickness: 150, future: 1}};
  await plan.apply([{op: 'add', id: 'w1', data: wall}, {op: 'add', id: 'x1', data: {...wall, type: 'spaceship'}}]);
  assert.equal(store.planEls.w1.planId, 'p1'); assert.equal(store.planEls.x1.type, 'spaceship');           // an unknown type is kept
  const codes = ops => { try { plan.apply(ops); } catch (e) { return e.problems.map(p => p.code).join(); } };
  assert.equal(codes([{op: 'add', data: {...wall, geom: {kind: 'segment', a: [0, 0]}}}]), 'BAD_GEOM'); assert.equal(codes([{op: 'add', data: {...wall, geom: {kind: 'point', p: [0, 0]}}}]), 'BAD_GEOM');   // a wall is a segment
  assert.equal(codes([{op: 'add', data: {...wall, levelId: 'nope'}}]), 'UNKNOWN_LEVEL');
  assert.equal(codes([{op: 'add', data: {...wall, type: 'door', geom: {kind: 'hosted', at: 100, width: 900}, host: 'gone'}}]), 'MISSING_HOST');
  assert.equal(codes([{op: 'update', id: 'never', patch: {}}]), 'BAD_OP');
  await plan.apply([{op: 'add', id: 'd1', data: {...wall, type: 'door', geom: {kind: 'hosted', at: 1000, width: 900}, host: 'w1'}}]);
  assert.deepEqual(plan.seg(plan.els.get('d1')), [[1000, 0], [1900, 0]]);
  assert.equal(codes([{op: 'remove', id: 'w1'}]), 'MISSING_HOST');                                       // a host with a guest stays
  await plan.apply([{op: 'update', id: 'w1', patch: {geom: {b: [5000, 0]}}}]);                           // a patch names only what changes
  assert.deepEqual(store.planEls.w1.geom, {kind: 'segment', a: [0, 0], b: [5000, 0]}); assert.equal(store.planEls.w1.props.future, 1);
  plan.undo(); await tick(); assert.deepEqual(store.planEls.w1.geom.b, [4000, 0]);
  plan.redo(); await tick(); assert.deepEqual(store.planEls.w1.geom.b, [5000, 0]);
  store.planEls.agent = {planId: 'p1', levelId: 'l0', type: 'wall', geom: {kind: 'segment', a: [0, 'x'], b: [1, 1]}}; fire(); await tick();   // a doc an agent wrote
  assert.equal(plan.problems.get('els/agent'), 'BAD_GEOM'); assert.ok(!plan.list('els', 'l0').some(([id]) => id === 'agent')); assert.equal(plan.list('els', 'l0').length, 3);
  store.plans.p1 = {schema: 'plan/2'}; fire(); await tick(); assert.equal(codes([{op: 'remove', id: 'x1'}]), 'NEWER_SCHEMA');
  const H = P.geo.H.fit([100, 100], [600, 100], [0, 0], [12500, 0]), back = P.geo.H.apply(P.geo.H.inv(H), [12500, 0]);
  assert.deepEqual(P.geo.H.apply(H, [600, 100]).map(Math.round), [12500, 0]); assert.deepEqual(back.map(Math.round), [600, 100]);
  assert.equal(P.geo.area([0, 0, 4000, 0, 4000, 3000, 0, 3000]), 12e6); assert.equal(P.geo.len({kind: 'polygon', pts: [0, 0, 3000, 0, 3000, 4000]}), 7000);
  assert.equal(P.parseLen('12500'), 12500); assert.equal(P.parseLen('12.5 m'), 12500); assert.equal(Math.round(P.parseLen("41'-0\"")), 12497); assert.equal(P.parseLen('long'), null);
  assert.equal(P.fmt(19432, 'm'), '19.43 m'); assert.equal(P.fmt(12500, 'ft-in'), "41'-0\""); assert.equal(P.fmtArea(12e6, 'm'), '12 m²');
  // a model's answer, coordinates 0 to 1000 across a 1000 x 2000 px photo: 500 px = 10000 mm across, 1000 px = 20000 mm down
  window.Kit.planSurface = {tool() {}, layer() {}, panel() {}}; require(process.argv[2]); require(process.argv[3]);
  const t = window.Kit.planTrace.build({dimensions: [{mm: 10000, a: [100, 50], b: [600, 52]}, {mm: 20000, a: [900, 100], b: [901, 600]}, {mm: -1, a: [0, 0], b: [9, 9]}],
    walls: [{a: [100, 100], b: [600, 101], t: 8}, {a: [601, 100.5], b: [600, 600]}, {a: [1, 2]}, {a: [100, 100], b: [100.2, 100.1]}],
    doors: [{p: [350, 102], w: 45}, {p: [300, 400], w: 45}], windows: [{p: [601, 350]}], stairs: [{a: [200, 200], b: [300, 400], steps: 14}], labels: [{text: ' LIVING ', p: [350, 350]}, {text: 7, p: [1, 1]}]},
    {w: 1000, h: 2000, H: [10, 0, 0, 0, 10, 0, 0, 0, 1], levelId: 'l0', underlayId: 'u1'});
  assert.deepEqual(t.found, {dimensions: 2, walls: 2, doors: 1, windows: 1, stairs: 1, furniture: 0, labels: 1});      // the door with no wall near it is dropped assert.deepEqual(t.H, [20, 0, -2000, 0, 20, -4000, 0, 0, 1]);
  const [u, w1, w2, dr, wn, st, lb] = t.ops;
  assert.deepEqual([dr.data.host, dr.data.geom], [w1.id, {kind: 'hosted', at: 4550, width: 900}]); assert.deepEqual([wn.data.host, wn.data.geom], [w2.id, {kind: 'hosted', at: 9400, width: 1200}]);
  assert.deepEqual([st.data.geom.pts, st.data.props.steps], [[2000, 4000, 4000, 4000, 4000, 12000, 2000, 12000], 14]); assert.equal(u.in, 'underlays');
  assert.deepEqual(w1.data.geom, {kind: 'segment', a: [0, 0], b: [10000, 0]}); assert.equal(w1.data.props.thickness, 150);   // squared, on the grid, t 8 px = 160 mm
  assert.deepEqual(w2.data.geom, {kind: 'segment', a: [10000, 0], b: [10000, 20000]});                                        // its end welded to the first wall's
  assert.deepEqual([lb.data.props.text, lb.data.geom.p], ['LIVING', [5000, 10000]]);
  assert.equal(window.Kit.planTrace.build({walls: 'x'}, {w: 9, h: 9, H: [10, 0, 0, 0, 10, 0, 0, 0, 1]}).notes.length, 1);
  // rooms: a 10 x 6 m box of 200 mm walls, split at x = 4 m by a wall that overshoots; a label in the left room
  const rp = await P.open({col, planId: 'p2'}), W = (a, b) => ({op: 'add', data: {type: 'wall', levelId: 'g', geom: {kind: 'segment', a, b}, props: {thickness: 200}}});
  P.type({name: 'wall', geom: 'segment', bounds: true});
  await rp.apply([{op: 'add', in: 'levels', id: 'g', data: {name: 'G'}}, W([0, 0], [10000, 0]), W([10000, 0], [10000, 6000]), W([10000, 6000], [0, 6000]), W([0, 6000], [0, 0]), W([4000, -500], [4000, 6000]),
    {op: 'add', data: {type: 'label', levelId: 'g', geom: {kind: 'point', p: [2000, 3000]}, props: {text: 'KITCHEN'}}}]);
  const rs = window.Kit.planAreas.rooms(rp, 'g');
  assert.deepEqual(rs.map(r => [r.name, r.gross / 1e6]), [['KITCHEN', 24], ['', 36]]); assert.equal(rs[0].area / 1e6, 24 - 20 * 0.1);      // 20 m of outline, half of 200 mm lost along it
  // 3D: each type's own extrude, as plain solids. A door cuts its wall in three; a bed is a base, a mattress and a headboard; each room gets a slab
  for (const f of process.argv.slice(4)) require(f);
  const top = [...rp.els].find(([, b]) => b.geom.b && b.geom.b[0] === 10000 && b.geom.b[1] === 0)[0];
  await rp.apply([{op: 'add', id: 'dr', data: {type: 'door', levelId: 'g', geom: {kind: 'hosted', at: 1000, width: 900}, host: top}},
    {op: 'add', id: 'bed', data: {type: 'furniture', levelId: 'g', geom: {kind: 'point', p: [7000, 3000], rot: 90, size: [1800, 2050]}, props: {item: 'bed-king'}}}]);
  const so = window.Kit.plan3d.solids(rp), of = id => so.filter(x => x.el === id);
  assert.deepEqual(of(top).map(x => [x.size[0], x.z, x.h]), [[1100, 0, 2700], [900, 2100, 600], [8200, 0, 2700]]);
  assert.deepEqual([of('dr')[0].at, of('dr')[0].h, of('bed').length, so.filter(x => x.part === 'floors').length], [[1450, 0], 2100, 3, 2]);
  assert.deepEqual(of('bed')[2].at.map(Math.round), [7985, 3000]);                                          // the headboard, turned a quarter with the bed
  assert.deepEqual(window.Kit.planInspector.fields(rp.els.get('dr'), P.typeOf('door')).map(f => f.key), ['width', 'at', 'props.swing']);
  assert.deepEqual(window.Kit.planInspector.fields(rp.els.get('dr'), P.typeOf('door'), rp).map(f => f.max), [9000, 9100, undefined]);      // a door stays on its 10 m wall
  // four corners of a slanted 4 x 3 m rectangle squared up; a traced bed lands in mm, a piece the catalogue does not know is dropped
  const sq = [[100, 100], [520, 130], [500, 420], [90, 380]], H4 = P.geo.H.fit4(sq, [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]);
  assert.deepEqual(sq.map(q => P.geo.H.apply(H4, q).map(Math.round)), [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]); assert.equal(P.geo.H.fit4([[0, 0], [1, 1], [2, 2], [3, 3]], sq), null);
  const tf = window.Kit.planTrace.build({furniture: [{item: 'bed-king', p: [500, 500], w: 90, d: 100, rot: 92}, {item: 'throne', p: [1, 1]}]}, {w: 1000, h: 2000, H: [20, 0, 0, 0, 20, 0, 0, 0, 1], levelId: 'g'});
  assert.deepEqual([tf.found.furniture, tf.ops[0].data.geom], [1, {kind: 'point', p: [10000, 20000], rot: 90, size: [1800, 2000]}]); assert.ok(/bed-king/.test(window.Kit.planTrace.prompt(9, 9)));
  // a model's trace of a printed box, shrunk 4 % toward the corner: the fit and the snap put each wall on the middle of its pair of lines, and a name rides along
  const ink = new Uint8Array(1e6), line = (x1, y1, x2, y2) => { for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) ink[y * 1000 + x] = 1; }, sh = v => +(v / 1.04).toFixed(1);
  for (const o of [0, 10]) { line(200 + o, 300, 200 + o, 710); line(800 + o, 300, 800 + o, 710); line(200, 300 + o, 810, 300 + o); line(200, 700 + o, 810, 700 + o); }
  const sn = window.Kit.planTrace.snap({walls: [[205, 305, 805, 305], [805, 305, 805, 705], [805, 705, 205, 705], [205, 705, 205, 305]].map(q => ({a: [sh(q[0]), sh(q[1])], b: [sh(q[2]), sh(q[3])]})), labels: [{text: 'A', p: [sh(500), sh(500)]}]}, {w: 1000, h: 1000, ink});
  assert.deepEqual([sn.moved, sn.payload.walls.map(x => [...x.a, ...x.b, x.t].map(Math.round)), sn.payload.labels[0].p.map(Math.round)], [4, [[205, 305, 805, 305, 11], [805, 305, 805, 705, 11], [805, 705, 205, 705, 11], [205, 705, 205, 305, 11]], [500, 500]]);
  // the button: Claude sees the photo and its first trace drawn on it; Discard writes nothing, Keep writes, a later trace replaces the earlier one
  const tp = await P.open({col, planId: 'p3'}), T = window.Kit.planTrace, pay = {walls: [{a: [100, 100], b: [600, 100]}], labels: [{text: 'A', p: [300, 300]}]}, seen = [], said = [];
  await tp.apply([{op: 'add', in: 'levels', id: 'g', data: {name: 'G'}}]); let picks = [], fail = false;
  const tc = {plan: tp, levelId: 'g', underlay: () => ['u1', {w: 1000, h: 2000, H: [10, 0, 0, 0, 10, 0, 0, 0, 1]}], image: async () => 'photo', svg: () => ({}), px: n => n, preview() {}, fit() {}, status: t => said.push(t), apply: ops => tp.apply(ops), ask: async () => picks.shift()};
  T.overlay = async () => 'drawn'; T.pixels = async () => ({w: 1000, h: 2000, ink: new Uint8Array(2e6)}); T.ask = async a => { seen.push(a.images.join()); if (fail && a.images[1]) throw 0; return a.images[1] ? {...pay, walls: [...pay.walls, {a: [100, 100], b: [100, 600]}]} : pay; };
  const traced = () => tp.list('els', 'g').filter(([, e]) => (e.props || {}).from === 'trace').length;
  picks = ['Check again', 'Discard']; assert.equal(await T.run(tc), null); assert.deepEqual([seen, traced()], [['photo', 'photo,drawn', 'photo,drawn'], 0]);
  picks = ['Keep']; assert.equal((await T.run(tc)).walls, 2); assert.equal(traced(), 3);
  picks = ['Trace again', 'Keep']; fail = true; await T.run(tc); assert.equal(traced(), 2); assert.ok(/first reading/.test(said.join()) && /0 of 1 walls put on/.test(said.join()) && T.review(9, 9, pay).includes('"walls":[{"a":[100,100]'));
  await rp.apply([{op: 'add', id: 'rf', data: {type: 'roof', levelId: 'g', geom: {kind: 'polygon', pts: [0, 0, 10000, 0, 10000, 6000, 0, 6000], closed: true}, props: {}}}, {op: 'update', id: top, patch: {props: {finish: 'brick'}}}]);
  const s2 = window.Kit.plan3d.solids(rp); assert.deepEqual([s2.find(x => x.el === 'rf').z, s2.find(x => x.el === 'rf').part, s2.find(x => x.el === top).color], [2700, 'roofs', '#b5654a']);
  await rp.apply([{op: 'update', id: 'rf', patch: {props: {pitch: 45}}}]);      // a 45 degree gable over 10 x 6 m rises 3 m from the plate; the model is an OBJ in metres
  const gable = window.Kit.plan3d.solids(rp).find(x => x.tris), o = window.Kit.plan3d.obj(rp);
  assert.deepEqual([gable.tris.length, Math.round(Math.max(...gable.tris.filter((_, i) => i % 3 === 2)))], [54, 2700 + 200 + 3000]); await rp.apply([{op: 'update', id: 'rf', patch: {props: {form: 'hip'}}}]); const hip = window.Kit.plan3d.solids(rp).find(x => x.tris).tris, ridge = hip.filter((_, i) => i % 3 === 0 && hip[i + 2] > 5000);
  assert.deepEqual([Math.min(...ridge), Math.max(...ridge)], [3000, 7000]);      // a hip's ridge stops 3 m short of each end
  assert.ok(/^o roofs_rf$/m.test(o) && /^v 10 5\.9 3$/m.test(o) && !/NaN/.test(o));
  // an export imported back: new levels, every element under a new id, the door still on its wall
  const X = window.Kit.planExport, back2 = X.ops(rp, JSON.parse(JSON.stringify(X.data(rp)))), nd = back2.find(o => o.data.type === 'door');
  const nl = rp.levels.size; assert.deepEqual([back2.filter(o => o.in === 'levels').length, back2.length - nl, back2.some(o => o.id === 'dr')], [nl, rp.els.size - 1, false]);      // the malformed doc stays behind assert.ok(back2.some(o => o.id === nd.data.host && o.data.type === 'wall'));
  await rp.apply(back2); assert.equal(rp.levels.size, 2 * nl); assert.throws(() => X.ops(rp, {schema: 'x'}), TypeError);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
"""


@unittest.skipUnless(shutil.which('node'), 'node is not on PATH')
class PlanKit(unittest.TestCase):
    def test_model(self):
        r = subprocess.run(['node', '-e', HARNESS, os.path.abspath(PLAN_JS), os.path.abspath(TRACE_JS), os.path.abspath(AREAS_JS)] + [os.path.abspath(p) for p in MORE_JS], capture_output=True, text=True, encoding='utf-8')
        self.assertEqual(r.stdout.strip(), 'ok', r.stderr)


if __name__ == '__main__':
    unittest.main()
