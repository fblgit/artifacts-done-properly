/* part:page.script.kit.plan-3d */
/**
 * Plan in 3D
 * A kit.plan stood up: Kit.plan3d.mount(box, {plan}) shows every level in a layout.viewer3d, walls cut around their doors and windows, stairs rising, furniture in place and each closed room on its floor in its finish. It follows the plan: draw a wall in 2D and it stands here. It knows no element type: each type says what it is in 3D through its own extrude.
 *
 * What it is: a reader. Kit.plan3d.solids(plan) asks every element's type for its solids and returns them as plain data in millimetres, with no three.js; mount turns that list into meshes.
 *   A type's extrude(el, x) -> [solid]     x {height (the level's, mm), host (the body it sits on, or null), guests (the bodies sitting on it)}
 *       solid  {at: [x, y], size: [w, d], rot (degrees), z (mm above the level's floor), h, color (a colour token or css), opacity, round, part}   a box, or a cylinder when round
 *              {pts (flat outline), z, h, color, part}   a slab
 *              {tris (flat x, y, z of triangles, z in mm above the level's floor), color, part}   any other surface (a pitched roof)
 *       part names the layer it is switched with: walls, openings, stairs, furniture, floors, roofs, or one of your own (it gets no switch, and is always shown)
 *   Kit.plan3d.solids(plan, {levelId}) -> [solid + {levelId, base (the level's floor, mm), el}]   also one slab per closed room when kit.plan-areas is loaded
 *       A level stands at its elevation, or on top of the level below it (its height and a 300 mm slab) when it has none.
 *   Kit.plan3d.obj(plan) -> string   the same solids as a Wavefront OBJ model in metres, y up, one object per element
 *   Kit.plan3d.mount(box, {plan, title}) -> Promise<{rebuild(), destroy()}>   view controls: lift the levels apart, and a switch per part (roofs start switched off)
 *
 * @id        kit.plan-3d
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.2.0
 * @updated   2026-11-30
 * @summary   A plan in 3D: every level's walls with their door and window openings, stairs, furniture and room floors, built from each element type's own extrude and kept in step with the 2D plan.
 * @tags      plan, floorplan, 3d, three.js, walls, extrude, levels, furniture, viewer
 * @requires  kit.plan, layout.viewer3d
 * @files     none
 * @provides  Kit.plan3d.solids, Kit.plan3d.obj, Kit.plan3d.mount
 * @config    Kit.plan3d.mount(box, {plan, title}) | give the box a height (--kit-v3-h); returns a Promise of {rebuild, destroy}
 * @config    Kit.plan3d.solids(plan, {levelId}) | returns the solids in mm, no three.js needed
 * @config    network | the three.js module layout.viewer3d loads from cdnjs.cloudflare.com
 * @tokens    none
 * @globals   none
 * @db        note None: it reads the plan it is given and writes nothing.
 * @related   kit.plan-building, kit.plan-furnish, kit.plan-areas
 * @changed   Surfaces of triangles (a pitched roof), and the model as an OBJ file.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan, PARTS = [['walls', 'Walls'], ['openings', 'Doors and windows'], ['stairs', 'Stairs'], ['furniture', 'Furniture'], ['floors', 'Floors'], ['roofs', 'Roofs', false]];      // roofs start off: they hide the rooms

function solids(plan, { levelId } = {}) {
  const out = []; let top = 0;
  for (const [id, l] of plan.list('levels').slice().sort((a, b) => (a[1].order || 0) - (b[1].order || 0))) {
    const height = l.height || 2700, base = l.elevation || top; top = base + height + 300;
    if (levelId && id !== levelId) continue;
    const els = plan.list('els', id), guests = new Map();
    for (const [, b] of els) if (b.host) (guests.get(b.host) || guests.set(b.host, []).get(b.host)).push(b);
    for (const [el, b] of els) {
      const t = P.typeOf(b.type); if (!t || !t.extrude) continue;
      let list; try { list = t.extrude(b, { height, host: b.host ? plan.els.get(b.host) || null : null, guests: guests.get(el) || [] }); } catch (e) { continue; }      // one bad element does not take the model down
      for (const s of list || []) out.push({ ...s, levelId: id, base, el });
    }
    if (Kit.planAreas) for (const r of Kit.planAreas.rooms(plan, id)) out.push({ pts: r.pts, z: -100, h: 100, color: r.color || '#d6d1c4', part: 'floors', levelId: id, base });
  }
  return out;
}

// the model as a Wavefront OBJ: metres, y up; every box, cylinder and slab is a prism, a face per side
function obj(plan) {
  const out = ['# plan model, metres, y up'], f = n => +(n / 1000).toFixed(4); let n = 0, last = null;
  const v = (x, y, z) => { out.push(`v ${f(x)} ${f(z)} ${f(y)}`); return ++n; };
  for (const s of solids(plan)) {
    if (s.el !== last || !s.el) { out.push('o ' + (s.el ? s.part + '_' + s.el : s.part + '_' + n)); last = s.el; }
    if (s.tris) { for (let i = 0; i < s.tris.length; i += 9) out.push('f ' + [0, 3, 6].map(k => v(s.tris[i + k], s.tris[i + k + 1], s.base + s.tris[i + k + 2])).join(' ')); continue; }
    let ring = s.pts;
    if (!ring) { const t = (s.rot || 0) * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t), [w, d] = s.size, loc = s.round ? Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8) * w / 2, Math.sin(i * Math.PI / 8) * d / 2]) : [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
      ring = loc.flatMap(([x, y]) => [s.at[0] + x * cs - y * sn, s.at[1] + x * sn + y * cs]); }
    const k = ring.length / 2, lo = [], hi = []; for (let i = 0; i < k; i++) { lo.push(v(ring[2 * i], ring[2 * i + 1], s.base + s.z)); hi.push(v(ring[2 * i], ring[2 * i + 1], s.base + s.z + s.h)); }
    out.push('f ' + lo.slice().reverse().join(' '), 'f ' + hi.join(' ')); for (let i = 0; i < k; i++) { const j = (i + 1) % k; out.push(`f ${lo[i]} ${lo[j]} ${hi[j]} ${hi[i]}`); }
  }
  return out.join('\n') + '\n';
}

async function mount(box, { plan, title = 'Plan in 3D' } = {}) {
  if (!Kit.viewer3d) throw new Error('Kit.plan3d.mount needs layout.viewer3d');
  const v = await Kit.viewer3d.mount(box, {
    title, note: 'Every level of the plan, standing. It follows the drawing.', home: { pos: [150, 210, 250], tgt: [0, 20, 0] },
    view: [{ id: 'explode', label: 'Lift levels apart', type: 'range', value: 0, min: 0, max: 1, step: 0.05 }, ...PARTS.map(([id, label, on]) => ({ id, label, type: 'check', value: on !== false }))],
    model({ THREE, mat }) {
      const list = solids(plan), group = new THREE.Group(), levels = new Map(), mats = new Map(), pts = [];
      for (const s of list) pts.push(...(s.tris ? s.tris.filter((_, i) => i % 3 < 2) : s.pts || [s.at[0] - s.size[0] / 2, s.at[1] - s.size[1] / 2, s.at[0] + s.size[0] / 2, s.at[1] + s.size[1] / 2]));
      const [x1, y1, x2, y2] = pts.length ? P.geo.bbox(pts) : [0, 0, 1, 1], cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, U = 220 / Math.max(x2 - x1, y2 - y1, 3000);      // the plan fills about 220 units, whatever its size
      const paint = s => { const k = s.color + '|' + (s.opacity ?? 1) + (s.tris ? '|2' : ''); if (!mats.has(k)) mats.set(k, mat(s.color || '#e9e5dc', { ...(s.opacity != null ? { transparent: true, opacity: s.opacity } : {}), ...(s.tris ? { side: THREE.DoubleSide } : {}) })); return mats.get(k); };
      for (const s of list) {
        let m;
        if (s.tris) {
          const g = new THREE.BufferGeometry(), v = new Float32Array(s.tris.length); for (let i = 0; i < v.length; i += 3) { v[i] = (s.tris[i] - cx) * U; v[i + 1] = s.tris[i + 2] * U; v[i + 2] = (s.tris[i + 1] - cy) * U; }
          g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.computeVertexNormals(); m = new THREE.Mesh(g, paint(s));
        } else if (s.pts) {
          const shape = new THREE.Shape(); for (let i = 0; i < s.pts.length; i += 2) shape[i ? 'lineTo' : 'moveTo']((s.pts[i] - cx) * U, (s.pts[i + 1] - cy) * U);
          m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: s.h * U, bevelEnabled: false }), paint(s)); m.rotation.x = Math.PI / 2; m.position.y = (s.z + s.h) * U;
        } else {
          m = new THREE.Mesh(s.round ? new THREE.CylinderGeometry(0.5, 0.5, 1, 28) : new THREE.BoxGeometry(1, 1, 1), paint(s));
          m.scale.set(s.size[0] * U, s.h * U, s.size[1] * U); m.position.set((s.at[0] - cx) * U, (s.z + s.h / 2) * U, (s.at[1] - cy) * U); m.rotation.y = -(s.rot || 0) * Math.PI / 180;
        }
        m.userData.part = s.part;
        if (!levels.has(s.levelId)) { const g = new THREE.Group(); g.userData.base = s.base * U; levels.set(s.levelId, g); group.add(g); }
        levels.get(s.levelId).add(m);
      }
      const rooms = Kit.planAreas ? plan.list('levels').flatMap(([id]) => Kit.planAreas.rooms(plan, id)) : [], count = part => new Set(list.filter(s => s.part === part).map(s => s.el)).size;
      return { group, parts: { levels: [...levels.values()] }, readouts: list.length ? [
        { k: 'Levels', v: plan.levels.size }, { k: 'Walls', v: count('walls') }, { k: 'Doors and windows', v: count('openings') }, { k: 'Furniture', v: count('furniture') },
        ...(Kit.planAreas ? [{ k: 'Rooms', v: rooms.length }, { k: 'Floor area', v: P.fmtArea(rooms.reduce((n, r) => n + r.area, 0), (plan.doc || {}).display || 'm') }] : [])
      ] : [{ k: 'Plan', v: 'Nothing to stand up yet: draw a wall.' }] };
    },
    applyView({ view }, built) {
      built.parts.levels.forEach((g, i) => { g.position.y = g.userData.base + i * view.explode * 90; g.traverse(m => { if (m.isMesh) m.visible = view[m.userData.part] !== false; }); });
    }
  });
  let raf = 0; const off = plan.on(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; v.rebuild(); }); });
  return { rebuild: () => v.rebuild(), destroy() { off(); cancelAnimationFrame(raf); v.destroy(); } };
}

Kit.plan3d = { solids, obj, mount };
})();
/* /part:page.script.kit.plan-3d */
