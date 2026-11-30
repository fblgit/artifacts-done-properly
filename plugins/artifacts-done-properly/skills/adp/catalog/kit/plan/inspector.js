/* part:page.script.kit.plan-inspector */
/**
 * Plan inspector
 * The properties of whatever is selected on a kit.plan-surface, in its side column: a wall's length and thickness, a door's width, position and swing, a stair's steps, a name's text, a piece of furniture's size and turn. The form is made from the element's geometry and from the props its type declares, so a new element type gets an inspector without writing one.
 *
 * What it is: one panel, registered on the surface, shown while Select has a selection. Every field writes through the plan's checked apply when it is committed (Enter or leaving the field),
 * so each edit is one undo step and a refused value changes nothing.
 *   From the geometry: segment: Length (the far end moves along the wall's direction); hosted: Width and Position along the host; point: Turn, and Width and Depth when it has a size; polygon: its area, to read.
 *   From the type's props {name: {type, default, label, options, min, max}}: length and integer are number fields (lengths in mm), text a text field, choice a select
 *       (options as [value] or [[value, label]]), color a select of named colours. A prop with hidden: true, and any prop the type does not declare, is left alone.
 *   Several elements selected: how many, and Delete. Delete also removes what sits on the element.
 * Kit.planInspector.fields(body, type, plan) -> [{key, label, kind, value, unit, options, min, max, read(v) -> patch}]   the fields of one element, for a page that builds its own form. With plan, a door stays on its wall and a wall stays as long as what sits on it.
 *
 * @id        kit.plan-inspector
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.1.0
 * @updated   2026-11-30
 * @summary   A properties panel for the selected plan element, built from its geometry and the props its type declares: lengths, widths, positions, turns, texts and choices, each edit one undo step.
 * @tags      plan, floorplan, inspector, properties, form, selection, edit, dimensions
 * @requires  kit.plan, kit.plan-surface
 * @files     kit/plan/inspector.css
 * @provides  Kit.planInspector.fields
 * @config    Kit.planInspector.fields(body, type, plan) | returns the field list of one element (with plan: a hosted element is kept on its wall, a wall no shorter than what sits on it); the panel itself needs no setup
 * @tokens    --bg --ink --ink-2 --rule --accent --danger --f-ui --f-mono
 * @globals   none
 * @db        note None of its own: it writes planEls through kit.plan.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan, G = P.geo;
const el = (tag, cls, txt, attrs) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const words = k => k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

function fields(b, type, plan) {
  const g = b.geom, out = [], num = (key, label, value, read, o) => out.push({ key, label, kind: 'number', unit: 'mm', value: Math.round(value), read, min: 1, ...o });
  if (g.kind === 'segment') {
    const L = G.dist(g.a, g.b) || 1, used = plan ? Math.max(0, ...[...plan.els.values()].filter(x => x.host && plan.els.get(x.host) === b).map(x => x.geom.at + x.geom.width)) : 0;      // not shorter than what sits on it
    num('length', 'Length', L, v => ({ geom: { b: [Math.round(g.a[0] + (g.b[0] - g.a[0]) * v / L), Math.round(g.a[1] + (g.b[1] - g.a[1]) * v / L)] } }), { min: Math.max(100, Math.ceil(used)) });
  } else if (g.kind === 'hosted') {
    const h = plan && plan.els.get(b.host), L = h && h.geom.kind === 'segment' ? Math.floor(G.dist(h.geom.a, h.geom.b)) : null;      // it stays on its wall
    num('width', 'Width', g.width, v => ({ geom: { width: v } }), { min: 300, max: L == null ? undefined : L - g.at });
    num('at', 'From wall start', g.at, v => ({ geom: { at: v } }), { min: 0, max: L == null ? undefined : L - g.width });
  } else if (g.kind === 'point') {
    if (g.size) { num('w', 'Width', g.size[0], v => ({ geom: { size: [v, g.size[1]] } }), { min: 50 }); num('d', 'Depth', g.size[1], v => ({ geom: { size: [g.size[0], v] } }), { min: 50 }); }
    if (g.size || g.rot != null) num('rot', 'Turn', g.rot || 0, v => ({ geom: { rot: ((v % 360) + 360) % 360 } }), { unit: '°', min: -360, max: 360 });
  } else if (g.kind === 'polygon' && g.closed) out.push({ key: 'area', label: 'Area', kind: 'read', value: (G.area(g.pts) / 1e6).toFixed(2) + ' m² · ' + (G.area(g.pts) / 92903.04).toFixed(1) + ' sq ft' });
  for (const [key, spec] of Object.entries((type && type.props) || {})) {
    if (!spec || spec.hidden) continue;
    const value = (b.props || {})[key] ?? spec.default, base = { key: 'props.' + key, label: spec.label || words(key), read: v => ({ props: { [key]: v } }) };
    if (spec.type === 'length' || spec.type === 'integer') out.push({ ...base, kind: 'number', unit: spec.type === 'length' ? 'mm' : '', value: value ?? '', min: spec.min ?? (spec.type === 'length' ? 1 : 0), max: spec.max });
    else if (spec.type === 'choice' || spec.type === 'color') out.push({ ...base, kind: 'choice', value: value ?? '', options: (spec.options || []).map(o => Array.isArray(o) ? o : [o, words(String(o))]) });
    else out.push({ ...base, kind: 'text', value: value ?? '' });
  }
  return out;
}

Kit.planSurface.panel({
  name: 'inspector',
  show(c) {
    const ids = c.selection(); if (c.tool !== 'select' || !ids.length) return null;
    const can = c.plan.canWrite(), box = el('div', 'kit-pi'), remove = () => { const all = new Set(ids); for (const [id, b] of c.plan.els) if (b.host && all.has(b.host)) all.add(id); c.select([]); c.apply([...all].map(id => ({ op: 'remove', id }))); };
    const del = el('button', 'kit-ps-btn kit-pi-del', 'Delete', { type: 'button' }); del.onclick = remove; del.hidden = !can;
    if (ids.length > 1) { box.append(el('h3', 'kit-pi-h', ids.length + ' selected'), del); return box; }
    const b = c.plan.els.get(ids[0]); if (!b) return null;
    const type = P.typeOf(b.type); box.append(el('h3', 'kit-pi-h', type ? type.label : b.type + ' (no kit for it here)'));
    for (const f of fields(b, type, c.plan)) {
      const row = el('label', 'kit-pi-row'), name = el('span', 'kit-pi-k', f.label + (f.unit ? ` (${f.unit})` : '')); let input;
      if (f.kind === 'read') input = el('output', 'kit-pi-v', f.value);
      else if (f.kind === 'choice') { input = el('select', 'kit-pi-in'); for (const [v, t] of f.options) { const o = el('option', null, t); o.value = v; o.selected = String(v) === String(f.value); input.append(o); } }
      else { input = el('input', 'kit-pi-in', null, { type: f.kind === 'number' ? 'number' : 'text', ...(f.min != null ? { min: f.min } : {}), ...(f.max != null ? { max: f.max } : {}) }); input.value = f.value; }
      if (f.read) {
        input.disabled = !can;
        input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); };
        input.onchange = () => {
          let v = input.value;
          if (f.kind === 'number') { v = Number(v); if (!Number.isFinite(v) || (f.min != null && v < f.min) || (f.max != null && v > f.max)) { input.value = f.value; return c.status(`${f.label} must be ${f.min != null ? 'at least ' + f.min : 'a number'}${f.max != null ? ' and at most ' + f.max : ''}.`); } }
          else if (f.kind === 'choice' && typeof f.options.find(o => String(o[0]) === v)?.[0] === 'number') v = Number(v);
          if (!c.apply([{ op: 'update', id: ids[0], patch: f.read(v) }])) input.value = f.value;
        };
      }
      row.append(name, input); box.append(row);
    }
    box.append(del); return box;
  }
});

Kit.planInspector = { fields };
})();
/* /part:page.script.kit.plan-inspector */
