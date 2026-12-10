/* part:page.script.kit.plan-export */
/**
 * Plan export and import
 * Takes a kit.plan out of the page and back in: a level as a drawing (SVG) or a picture (PNG), the whole plan as data (JSON), and that data imported into another plan as new levels. The Export tool on a kit.plan-surface puts the four buttons in the side column; each function also works alone.
 *
 * What it is: readers of the plan, and one writer that goes through the plan's checked apply.
 *   Kit.planExport.svg(plan, levelId, {display, layers}) -> string | null   the level as a standalone SVG in millimetres (viewBox in mm, 1200 px wide): every element by its type's draw2d and the
 *       surface's layers (areas, lengths; layers: false leaves them out), with the colours of the page as it looks now written into the file, so it needs no stylesheet. null when the level is empty.
 *   Kit.planExport.png(plan, levelId, {width}) -> Promise<Blob | null>      that drawing as a picture, width px wide (default 2400)
 *   Kit.planExport.data(plan) -> {schema: "plan-export/1", plan, levels: [[id, body]], els: [[id, body]]}   everything but the photos, which stay with the page that holds them
 *   Kit.planExport.ops(plan, data) -> ops   the levels and elements of an export as new ones (new ids, hosts kept together), for plan.apply; throws a TypeError when data is not an export
 *   Kit.planExport.save(filename, data) -> Promise   offers the file through the downloads capability, or as a plain download link where the page has none
 *   With kit.plan-3d loaded, 3D model (OBJ) saves Kit.plan3d.obj(plan): as .obj where the page downloads by itself, as .obj.txt through the downloads capability, which takes no 3D format.
 *   Tool "export" (E): Drawing, Picture, Plan data, and for a viewer who can write, Import plan data. An import is one undo step.
 *
 * @id        kit.plan-export
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.2.1
 * @updated   2026-11-30
 * @summary   A plan out of the page and back: a level as a standalone SVG or a PNG, the whole plan as JSON, and an import of that JSON as new levels in one undoable step.
 * @tags      plan, floorplan, export, import, svg, png, json, download, print
 * @requires  kit.plan, kit.plan-surface
 * @files     kit/plan/export.css
 * @provides  Kit.planExport.svg, Kit.planExport.png, Kit.planExport.data, Kit.planExport.ops, Kit.planExport.save
 * @config    Kit.planExport.svg(plan, levelId, opts) | display (m, mm, ft-in; default the plan's), layers (default true)
 * @config    Kit.planExport.save(filename, data) | the downloads capability, declared as {downloads: true}; without it, a download link
 * @tokens    --ink-2 --f-ui
 * @globals   none
 * @related   kit.plan-3d
 * @changed   Its tool sits in the File group of the rail.
 * @db        note None of its own: an import writes planLevels and planEls through kit.plan.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan, NS = 'http://www.w3.org/2000/svg', WIDTH = 1200;
const mk = (tag, attrs, kids) => { const n = document.createElementNS(NS, tag); for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]); if (kids) n.append(...kids); return n; };
const PAINT = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'opacity', 'font-family', 'font-weight', 'letter-spacing', 'paint-order'];

function svg(plan, levelId, { display, layers = true } = {}) {
  const els = plan.list('els', levelId), pts = [];
  for (const [, b] of els) { const s = plan.seg(b), g = b.geom, r = g.size ? Math.hypot(g.size[0], g.size[1]) / 2 : 0; pts.push(...(s ? s.flat() : g.kind === 'point' ? [g.p[0] - r, g.p[1] - r, g.p[0] + r, g.p[1] + r] : g.pts)); }
  if (pts.length < 4) return null;
  const [x1, y1, x2, y2] = P.geo.bbox(pts), pad = 600, w = x2 - x1 + 2 * pad, h = y2 - y1 + 2 * pad, k = w / WIDTH, px = n => n * k, units = display || (plan.doc || {}).display || 'm';
  // drawn inside a hidden surface, so the page's own styles reach it; then every colour is written into the nodes
  const stage = document.createElement('div'), holder = document.createElement('div'); holder.className = 'kit-ps'; stage.className = 'kit-ps-stage'; holder.style.cssText = 'position:absolute;left:-99999px;top:0;width:1200px;height:800px;visibility:hidden';
  const root = mk('svg', { xmlns: NS, class: 'kit-ps-svg', viewBox: `${x1 - pad} ${y1 - pad} ${w} ${h}`, width: WIDTH, height: Math.round(h / k) });
  const kids = els.map(([, b]) => { const t = P.typeOf(b.type); try { return t && t.draw2d ? t.draw2d(b, { svg: mk, px, seg: plan.seg(b), selected: false, host: b.host ? plan.els.get(b.host) || null : null, display: units }) : null; } catch (e) { return null; } }).filter(Boolean);
  const over = layers ? Kit.planSurface.layers().filter(l => l.on !== false).map(l => { try { return l.draw({ plan, levelId, svg: mk, px, display: () => units }); } catch (e) { return null; } }).filter(Boolean) : [];
  stage.append(root); holder.append(stage); document.body.append(holder);
  root.append(mk('rect', { x: x1 - pad, y: y1 - pad, width: w, height: h, style: 'fill:' + getComputedStyle(stage).backgroundColor }), ...kids, mk('g', null, over));
  const all = [...root.querySelectorAll('*')].slice(1);      // every node's paint is read before any class goes: a rule may hang on a parent's class
  for (const n of all) {
    const cs = getComputedStyle(n), fixed = n.getAttribute('vector-effect') === 'non-scaling-stroke', scale = v => v.replace(/[\d.]+/g, x => +(parseFloat(x) * k).toFixed(2));      // a stroke that kept its screen width becomes that width in mm
    for (const p of PAINT) { const v = cs.getPropertyValue(p); if (v) n.style.setProperty(p, fixed && (p === 'stroke-width' || (p === 'stroke-dasharray' && v !== 'none')) ? scale(v) : v); }
  }
  for (const n of all) for (const k of ['class', 'vector-effect', 'data-id']) n.removeAttribute(k);
  root.removeAttribute('class'); const out = new XMLSerializer().serializeToString(root); holder.remove(); return out;
}

async function png(plan, levelId, { width = 2400, ...o } = {}) {
  const text = svg(plan, levelId, o); if (!text) return null;
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), im = new Image();
  try { im.src = url; await im.decode(); const cv = document.createElement('canvas'); cv.width = width; cv.height = Math.round(width * im.naturalHeight / im.naturalWidth); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); return await new Promise(r => cv.toBlob(r, 'image/png')); }
  finally { URL.revokeObjectURL(url); }
}

const data = plan => ({ schema: 'plan-export/1', plan: plan.doc || null, levels: plan.list('levels'), els: [...plan.els].filter(([id]) => !plan.problems.has('els/' + id)) });      // a doc that failed the checks is not passed on
function ops(plan, d) {
  if (!d || d.schema !== 'plan-export/1' || !Array.isArray(d.levels) || !Array.isArray(d.els)) throw new TypeError('not a plan export');
  const ids = new Map(), id = old => ids.get(old) || ids.set(old, P.newId()).get(old), n = plan.levels.size, out = [];
  d.levels.forEach(([old, l], i) => out.push({ op: 'add', in: 'levels', id: id(old), data: { name: String((l && l.name) || 'Imported level').slice(0, 60), order: n + i, elevation: 0, height: (l && l.height) || 3000 } }));
  for (const [old, b] of d.els) { if (!b || !ids.has(b.levelId)) continue; const { planId, created, updated, ...rest } = b; out.push({ op: 'add', id: id(old), data: { ...rest, levelId: ids.get(b.levelId), host: b.host ? id(b.host) : null } }); }
  return out;
}

async function save(filename, body) {
  const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
  if (dl) return dl.save({ filename, data: body });
  const a = document.createElement('a'); a.href = URL.createObjectURL(body instanceof Blob ? body : new Blob([body])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return { status: 'saved' };
}

Kit.planSurface.tool({ name: 'export', label: 'Export', key: 'E', group: 'File', hint: 'Save this level as a drawing or a picture, or the whole plan as data.', down: () => 'pan' });
Kit.planSurface.panel({
  name: 'export',
  show(c) {
    if (c.tool !== 'export') return null;
    const box = document.createElement('div'), name = ext => (String((c.plan.doc || {}).name || 'plan') + '-' + String((c.plan.levels.get(c.levelId) || {}).name || 'level')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.' + ext; box.className = 'kit-px';
    const btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'kit-ps-btn'; b.textContent = label; b.onclick = async () => {
      try { const r = await fn(); if (r !== false) c.status(label + ': done.'); } catch (e) { c.status(e && e.code === 'declined' ? 'Not saved: you declined.' : label + ' did not work: ' + ((e && (e.code || e.message)) || 'failed') + '.'); } }; box.append(b); };
    const none = () => { c.status('This level is empty: nothing to export.'); return false; };
    btn('Drawing (SVG)', async () => { const t = svg(c.plan, c.levelId); return t ? save(name('svg'), t) : none(); });
    btn('Picture (PNG)', async () => { const b = await png(c.plan, c.levelId); return b ? save(name('png'), b) : none(); });
    if (Kit.plan3d) btn('3D model (OBJ)', async () => { const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; return save(name('obj').replace(/-[^-.]*\.obj$/, '.obj') + (dl ? '.txt' : ''), Kit.plan3d.obj(c.plan)); });      // the downloads capability takes no 3D format: saved as text, the .txt comes off
    btn('Plan data (JSON)', () => save(name('json').replace(/-[^-.]*\.json$/, '.json'), JSON.stringify(data(c.plan))));
    if (c.plan.canWrite()) {
      const file = document.createElement('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true; box.append(file);
      file.onchange = async () => { try { const list = ops(c.plan, JSON.parse(await file.files[0].text())); if (await c.apply(list)) c.status(`Imported ${list.filter(o => !o.in).length} elements on ${list.filter(o => o.in).length} new levels. Undo removes them.`); } catch (e) { c.status('Not imported: that file is not a plan export.'); } file.value = ''; };
      btn('Import plan data', () => { file.click(); return false; });
    }
    const note = document.createElement('p'); note.className = 'kit-px-note'; note.textContent = 'The drawing is in millimetres and keeps the look of the page. Photos stay with this page.'; box.append(note);
    return box;
  }
});

Kit.planExport = { svg, png, data, ops, save };
})();
/* /part:page.script.kit.plan-export */
