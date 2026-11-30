/* part:page.script.kit.plan-furnish */
/**
 * Plan furniture
 * Furniture and fittings for a kit.plan: one element type, "furniture", a catalogue of items to place (beds, sofas, tables, kitchen and bathroom fittings, storage, plants, rugs), a tool with a palette in the surface's side column, and each item's shape in 2D and in 3D. Every item is real size in millimetres, and Kit.planFurnish.item adds your own.
 *
 * What it is: registrations and a catalogue. An item is data; how a kind of item looks is its form.
 *   furniture  {geom: {kind: "point", p, rot, size: [width, depth]}, props: {item, name, h, color}}   item is a catalogue id; an id this page does not know is still drawn, as a box of its size
 *   Kit.planFurnish.item({id, label, group, size: [w, d], h, form, color}) -> the item, frozen; the same id replaces
 *   Kit.planFurnish.form(name, {draw(w, d) -> shapes, solids(w, d, h) -> boxes}) -> the form; the same name replaces
 *       shapes  [["r", x, y, w, h, radius] | ["e", cx, cy, rx, ry] | ["l", x1, y1, x2, y2]] in mm from the item's centre, before it is turned
 *       boxes   [[x, y, w, d, z0, h, "soft" | undefined, round]] in mm from the centre; "soft" takes the light colour (a mattress, a cushion); round makes a cylinder
 *   Forms that come with it: box, table, round, bed, sofa, chair, basin, toilet, bath, hob, store, rug.
 *   Kit.planFurnish.items() -> [item]      Kit.planFurnish.colors {name: css}
 *   Tool "furniture" (F): choose an item in the palette, click to place it. It stays selected: R turns it a quarter turn (Shift R: 15 degrees), Select drags it, the inspector sets its size.
 *   For a 3D reader the type has extrude(el) -> solids [{at, size, rot, z, h, color, round, part: "furniture"}] (the shape kit.plan-3d reads).
 *
 * @id        kit.plan-furnish
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.1.0
 * @updated   2026-11-30
 * @summary   Furniture and fittings for a plan: a catalogue of real-size items by room, a palette tool to place and turn them, a 2D symbol and 3D solids per form, and a registry to add items and forms.
 * @tags      plan, floorplan, furniture, interior, decorator, bed, sofa, table, kitchen, bathroom, palette, catalogue
 * @requires  kit.plan, kit.plan-surface
 * @files     kit/plan/furnish.css
 * @provides  Kit.planFurnish.item, Kit.planFurnish.items, Kit.planFurnish.form, Kit.planFurnish.colors, Kit.planFurnish.furniture
 * @config    Kit.planFurnish.item(def) | id, label, group, size [w, d] mm, h mm, form (default box), color (a name in Kit.planFurnish.colors)
 * @config    Kit.planFurnish.form(name, def) | draw(w, d) -> 2D shapes, solids(w, d, h) -> 3D boxes
 * @config    furniture | {type: "furniture", geom: {kind: "point", p, rot, size}, props: {item, name, h, color}}; tool "furniture" (key F)
 * @tokens    --panel --sunk --ink --ink-2 --rule --accent --f-ui
 * @globals   none
 * @db        note None of its own: its elements are planEls docs written through kit.plan.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan;
const colors = { wood: '#b98a55', white: '#f2f0ea', grey: '#9aa0a6', dark: '#3d4248', blue: '#5b7fa6', green: '#6f9a6a', terracotta: '#c0704a', sand: '#d8c7a3' };
const body = (w, d, r) => ['r', -w / 2, -d / 2, w, d, r == null ? 20 : r];
const forms = new Map(), items = new Map();
const form = (name, def) => { forms.set(name, def); return def; };
const item = def => { if (!def || !def.id || !Array.isArray(def.size)) throw new TypeError('Kit.planFurnish.item needs an id and a size'); const x = Object.freeze({ label: def.id, group: 'Other', h: 750, form: 'box', color: 'wood', ...def }); items.set(x.id, x); return x; };

form('box', { draw: (w, d) => [body(w, d)], solids: (w, d, h) => [[0, 0, w, d, 0, h]] });
form('round', { draw: (w, d) => [['e', 0, 0, w / 2, d / 2], ['e', 0, 0, w / 5, d / 5]], solids: (w, d, h) => [[0, 0, w, d, 0, h, null, true]] });
form('rug', { draw: (w, d) => [body(w, d, 0), ['r', -w / 2 + 120, -d / 2 + 120, w - 240, d - 240, 0]], solids: (w, d) => [[0, 0, w, d, 0, 15]] });
form('store', { draw: (w, d) => [body(w, d, 0), ['l', -w / 2, -d / 2, w / 2, d / 2], ['l', -w / 2, d / 2, w / 2, -d / 2]], solids: (w, d, h) => [[0, 0, w, d, 0, h]] });
form('table', {
  draw: (w, d) => [body(w, d)],
  solids: (w, d, h) => [[0, 0, w, d, h - 40, 40], ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [i * (w / 2 - 60), j * (d / 2 - 60), 60, 60, 0, h - 40])]
});
form('bed', {
  draw: (w, d) => [body(w, d), ['l', -w / 2, -d / 2 + d * 0.32, w / 2, -d / 2 + d * 0.32], ...(w < 1200 ? [0] : [-w / 4, w / 4]).map(x => ['r', x - Math.min(w, 1400) * 0.19, -d / 2 + 90, Math.min(w, 1400) * 0.38, d * 0.16, 60])],
  solids: (w, d, h) => [[0, 0, w, d, 0, 300], [0, 40, w - 60, d - 120, 300, 220, 'soft'], [0, -d / 2 + 40, w, 80, 0, h]]
});
form('sofa', {
  draw: (w, d) => { const a = Math.min(180, w * 0.12); return [body(w, d, 60), ['r', -w / 2, -d / 2, w, d * 0.26, 60], ['r', -w / 2, -d / 2, a, d, 60], ['r', w / 2 - a, -d / 2, a, d, 60]]; },
  solids: (w, d, h) => { const a = Math.min(180, w * 0.12); return [[0, d * 0.13, w - 2 * a, d * 0.74, 0, 420, 'soft'], [0, -d / 2 + d * 0.13, w, d * 0.26, 0, h], [-w / 2 + a / 2, 0, a, d, 0, 600], [w / 2 - a / 2, 0, a, d, 0, 600]]; }
});
form('chair', { draw: (w, d) => [body(w, d, 60), ['r', -w / 2, -d / 2, w, d * 0.2, 40]], solids: (w, d, h) => [[0, 0, w, d, 0, 450], [0, -d / 2 + 30, w, 60, 450, h - 450]] });
form('basin', { draw: (w, d) => [body(w, d), ['e', 0, d * 0.05, w * 0.36, d * 0.32], ['e', 0, -d * 0.36, 25, 25]], solids: (w, d, h) => [[0, 0, w, d, 0, h]] });
form('toilet', { draw: (w, d) => [['r', -w / 2, -d / 2, w, d * 0.28, 30], ['e', 0, d * 0.14, w * 0.42, d * 0.36]], solids: (w, d, h) => [[0, -d / 2 + d * 0.14, w, d * 0.28, 0, h], [0, d * 0.14, w * 0.84, d * 0.72, 0, 420, null, true]] });
form('bath', { draw: (w, d) => [body(w, d, 0), ['r', -w / 2 + 70, -d / 2 + 70, w - 140, d - 140, Math.min(w, d) / 3], ['e', -w / 2 + 220, 0, 30, 30]], solids: (w, d, h) => [[0, 0, w, d, 0, h]] });
form('hob', { draw: (w, d) => [body(w, d, 0), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ['e', i * w * 0.22, j * d * 0.22, Math.min(w, d) * 0.14, Math.min(w, d) * 0.14])], solids: (w, d, h) => [[0, 0, w, d, 0, h]] });

// id, label, group, width, depth, height, form, colour
for (const [id, label, group, w, d, h, f, color] of [
  ['sofa-3', 'Sofa, 3 seats', 'Living', 2200, 950, 850, 'sofa', 'grey'], ['sofa-2', 'Sofa, 2 seats', 'Living', 1600, 900, 850, 'sofa', 'grey'], ['armchair', 'Armchair', 'Living', 850, 850, 850, 'sofa', 'blue'],
  ['coffee-table', 'Coffee table', 'Living', 1100, 600, 420, 'table', 'wood'], ['tv-unit', 'TV unit', 'Living', 1800, 420, 500, 'box', 'dark'], ['bookcase', 'Bookcase', 'Living', 900, 320, 2000, 'store', 'wood'],
  ['rug', 'Rug', 'Living', 2400, 1700, 15, 'rug', 'sand'], ['plant', 'Plant', 'Living', 500, 500, 1200, 'round', 'green'],
  ['dining-table-6', 'Dining table, 6', 'Dining', 1800, 900, 750, 'table', 'wood'], ['dining-table-4', 'Dining table, 4', 'Dining', 1200, 800, 750, 'table', 'wood'], ['round-table', 'Round table', 'Dining', 1100, 1100, 750, 'round', 'wood'],
  ['chair', 'Chair', 'Dining', 450, 480, 880, 'chair', 'wood'], ['sideboard', 'Sideboard', 'Dining', 1600, 450, 800, 'box', 'wood'],
  ['bed-king', 'Bed, king', 'Bedroom', 1800, 2050, 1000, 'bed', 'wood'], ['bed-queen', 'Bed, queen', 'Bedroom', 1600, 2050, 1000, 'bed', 'wood'], ['bed-single', 'Bed, single', 'Bedroom', 950, 2000, 1000, 'bed', 'wood'],
  ['bedside', 'Bedside table', 'Bedroom', 450, 400, 550, 'box', 'wood'], ['wardrobe', 'Wardrobe', 'Bedroom', 1800, 600, 2200, 'store', 'white'], ['dresser', 'Dresser', 'Bedroom', 1200, 480, 850, 'box', 'wood'], ['cot', 'Cot', 'Bedroom', 700, 1300, 950, 'bed', 'white'],
  ['counter', 'Counter', 'Kitchen', 1200, 600, 900, 'box', 'white'], ['sink', 'Sink', 'Kitchen', 800, 600, 900, 'basin', 'grey'], ['hob', 'Hob', 'Kitchen', 600, 600, 900, 'hob', 'dark'], ['fridge', 'Fridge', 'Kitchen', 700, 700, 1800, 'store', 'grey'],
  ['oven-tower', 'Oven tower', 'Kitchen', 600, 600, 2100, 'store', 'dark'], ['island', 'Island', 'Kitchen', 1800, 900, 900, 'box', 'white'], ['stool', 'Stool', 'Kitchen', 380, 380, 650, 'round', 'wood'],
  ['toilet', 'Toilet', 'Bathroom', 380, 680, 780, 'toilet', 'white'], ['basin', 'Basin', 'Bathroom', 600, 460, 850, 'basin', 'white'], ['vanity-2', 'Double vanity', 'Bathroom', 1400, 500, 850, 'box', 'white'],
  ['bath', 'Bath', 'Bathroom', 1700, 750, 560, 'bath', 'white'], ['shower', 'Shower', 'Bathroom', 900, 900, 60, 'bath', 'white'],
  ['desk', 'Desk', 'Office', 1400, 700, 740, 'table', 'wood'], ['office-chair', 'Office chair', 'Office', 600, 600, 950, 'chair', 'dark'], ['cabinet', 'Filing cabinet', 'Office', 460, 600, 1300, 'store', 'grey'],
  ['washer', 'Washing machine', 'Utility', 600, 600, 850, 'round', 'white'], ['boiler', 'Boiler', 'Utility', 450, 350, 700, 'box', 'white'], ['shoe-rack', 'Shoe rack', 'Utility', 900, 320, 500, 'box', 'wood']
]) item({ id, label, group, size: [w, d], h, form: f, color });

const look = el => { const it = items.get((el.props || {}).item) || {}, [w, d] = el.geom.size || it.size || [600, 600]; return { it, w, d, h: (el.props || {}).h || it.h || 750, f: forms.get(it.form) || forms.get('box'), color: colors[(el.props || {}).color || it.color] || colors.wood }; };
const furniture = P.type({
  name: 'furniture', v: 1, label: 'Furniture', geom: 'point',
  props: { name: { type: 'text', default: '' }, h: { type: 'length', default: null, label: 'Height' }, color: { type: 'color', default: null, options: [['', 'As the item'], ...Object.keys(colors)] }, item: { type: 'text', hidden: true } },
  draw2d(el, d) {
    const { w, d: dp, f, color } = look(el), p = el.geom.p, a = { 'vector-effect': 'non-scaling-stroke' };
    return d.svg('g', { class: 'kit-pf', transform: `translate(${p[0]} ${p[1]}) rotate(${el.geom.rot || 0})`, style: '--kit-pf-c:' + color }, f.draw(w, dp).map(([k, ...n]) =>
      k === 'r' ? d.svg('rect', { ...a, x: n[0], y: n[1], width: n[2], height: n[3], rx: n[4] }) : k === 'e' ? d.svg('ellipse', { ...a, cx: n[0], cy: n[1], rx: n[2], ry: n[3] }) : d.svg('line', { ...a, x1: n[0], y1: n[1], x2: n[2], y2: n[3] })));
  },
  extrude(el) {
    const { w, d, h, f, color } = look(el), p = el.geom.p, rot = el.geom.rot || 0, t = rot * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t);
    return f.solids(w, d, h).map(([x, y, sw, sd, z, sh, soft, round]) => ({ at: [p[0] + x * cs - y * sn, p[1] + x * sn + y * cs], size: [sw, sd], rot, z, h: sh, color: soft ? colors.white : color, round: !!round, part: 'furniture' }));
  }
});

let chosen = 'sofa-3';
const make = (c, p) => { const it = items.get(chosen); return { type: 'furniture', levelId: c.levelId, geom: { kind: 'point', p, rot: c.s.rot || 0, size: it.size.slice() }, props: { item: it.id }, host: null, z: 1 }; };
Kit.planSurface.tool({
  name: 'furniture', label: 'Furniture', key: 'F', writes: true, hint: 'Choose an item on the right, then click to place it. R turns the one just placed.',
  down(e, c) { if (!items.has(chosen)) return; const id = P.newId(); if (c.apply([{ op: 'add', id, data: make(c, c.snap(c.world(e))) }])) c.select([id]); },
  move(e, c) { if (!items.has(chosen)) return; const n = furniture.draw2d(make(c, c.snap(c.world(e))), { svg: c.svg, px: c.px }); n.setAttribute('opacity', '0.55'); c.preview(n); },
  cancel(c) { c.preview(null); }
});
Kit.planSurface.panel({
  name: 'furniture',
  show(c) {
    if (c.tool !== 'furniture') return null;
    const el = (tag, cls, txt) => { const n = document.createElement(tag); n.className = cls; if (txt != null) n.textContent = txt; return n; }, box = el('div', 'kit-pf-pal'), groups = new Map();
    for (const it of items.values()) (groups.get(it.group) || groups.set(it.group, []).get(it.group)).push(it);
    for (const [name, list] of groups) {
      const g = el('div', 'kit-pf-items'); box.append(el('h3', 'kit-pf-h', name), g);
      for (const it of list) {
        const b = el('button', 'kit-pf-item', it.label); b.type = 'button'; b.title = `${it.size[0]} × ${it.size[1]} mm`; b.setAttribute('aria-pressed', String(it.id === chosen));
        b.onclick = () => { chosen = it.id; box.querySelectorAll('[aria-pressed="true"]').forEach(x => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); c.status(`${it.label}: click on the plan to place it.`); };
        g.append(b);
      }
    }
    return box;
  }
});

Kit.planFurnish = { item, items: () => [...items.values()], form, colors, furniture };
})();
/* /part:page.script.kit.plan-furnish */
