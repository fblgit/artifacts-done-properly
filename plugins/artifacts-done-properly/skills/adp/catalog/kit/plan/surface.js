/* part:page.script.kit.plan-surface */
/**
 * Plan surface
 * The screen of a kit.plan: a pan and zoom SVG in millimetres over photo underlays, with a toolbar of registered tools. Kit.planSurface.mount(box, {plan, assets}) draws one level; Select, Calibrate and Measure come with it, and Kit.planSurface.tool adds more (kit.plan-building adds Wall). It knows no element type: each is drawn by its type's draw2d, or as a dashed placeholder from its geom.
 *
 * What it is: world millimetres to screen pixels (screen = k * world + offset), an HTML layer of underlay images under the SVG (each image carries its 3x3 H as a CSS matrix3d,
 * so a homography needs no change here), snapping (to ends, to the plan's axis, to a grid), selection, and a registry of tools. A tool turns pointer input into plan.apply(ops).
 * API:
 *   Kit.planSurface.tool({name, label, key, group, writes, hint, down(e, c), move(e, c), up(e, c), done(c), cancel(c)}) -> the tool, frozen; the same name replaces
 *       c  {plan, levelId, s (the tool's own state, emptied on every switch), world(e) -> [x, y] mm, snap(p, {from, skip}) -> p, px(n) -> mm that n screen px cover,
 *           svg(tag, attrs, kids), preview(node | null, dim?) (dim: the plan's own elements go faint under it), ghost(Map id -> body | null) (draw these bodies instead, nothing written), apply(ops) -> Promise | null (a refusal goes to the status line),
 *           hit(p) -> id | null, selection() -> [id], select(ids), underlay(p?) -> [id, body] | null (the photo under world point p, else the first), centre() -> the world point at the middle of the view, ask(label, value, choices?) -> Promise<string | null> (a line of text, or with choices one button each and the one pressed), status(text), display()}
 *           also image(underlayBody) -> Promise<Blob> (the photo itself) and fit()
 *       down may return "pan" to hand the drag to the surface. writes: true hides the tool from a viewer who cannot write.
 *       A tool with run(c) is an action: its button calls run and the current tool stays (kit.plan-trace's Trace is one).
 *   Kit.planSurface.layer({name, label, on, draw(c)}) -> the layer, frozen: something drawn over the elements from the plan as it is now (room areas, wall lengths). draw returns an SVG node
 *       or null and is called on every repaint; each layer gets a toggle on the bar, on unless on: false. The bar also has the units of the plan (m, mm, ft-in), kept in the plan doc.
 *   Kit.planSurface.panel({name, show(c)}) -> the panel, frozen: show returns a Node to put in the side column, or null for nothing now (an inspector shows for a selection, a
 *       palette for its tool). c.tool is the current tool's name. The column appears only while some panel has something to show.
 *   It registers one element type of its own, "label": {geom: {kind: "point", p}, props: {text, size (mm, default 300)}}, a name written on the plan.
 *   Kit.planSurface.mount(box, {plan, levelId, tools, assets, assetUrl, grid}) -> {setLevel(id), setTool(name), fit(), destroy()}
 *       tools     the names on the bar, in order (default: every registered tool)
 *       assets    the assets capability, or null: without it the Add photo button is not shown
 *       assetUrl  (id) -> url of an underlay's asset (default "/_blob/" + id);  grid  the snap step in mm (default 50)
 *   An underlay shows the asset named in its doc, or src: the relative path of an image published with the page. The foot counts the docs kit.plan left out, with their codes.
 *   A type's draw2d(el, d) gets d {svg, px, seg ([a, b] of a segment or hosted element), selected, host (the body of the element it sits on, or null), display (the plan's units)}.
 *   It also registers "dimension": {geom: {kind: "segment", a, b}, props: {text}}, a dimension line that stays on the plan and reads its own length; the Dimension tool (I) draws one.
 *   Square up (Q): click the four corners of a rectangle of known size on the photo and type its width and height; the photo gets a homography that also takes out its slant.
 *   A type with outline: true (a roof) is picked by its edge only, so what lies under it can still be selected.
 *   Deleting an element also deletes what sits on it; dragging a hosted element slides it along its host.
 *   The Name tool (L) writes a label. R turns the selected elements that have a direction a quarter turn (Shift R: 15 degrees).
 *   The bar shows each level as a button (a list when there are more than six), then + Level.
 *   Keyboard: the tools' own keys, Escape cancels, Enter ends a chain, Delete removes the selection, Cmd or Ctrl Z undoes (with Shift: redoes), + and - zoom, 0 fits.
 *   Pointer: wheel zooms at the cursor; drag with the middle button, with Space held, or on empty space with Select, pans.
 *
 * @id        kit.plan-surface
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.5.0
 * @updated   2026-11-30
 * @summary   A pan and zoom drawing surface in millimetres over a photo underlay, with snapping, selection, undo and a registry of tools; Select, Calibrate and Measure built in.
 * @tags      plan, floorplan, surface, svg, zoom, pan, snap, underlay, calibrate, measure, tools
 * @requires  kit.plan
 * @files     kit/plan/surface.css
 * @provides  Kit.planSurface.tool, Kit.planSurface.tools, Kit.planSurface.layer, Kit.planSurface.layers, Kit.planSurface.panel, Kit.planSurface.panels, Kit.planSurface.mount
 * @config    Kit.planSurface.mount(box, opts) | plan (from Kit.plan.open), levelId, tools [names], assets (the capability or null), assetUrl(id), grid (mm); returns {setLevel, setTool, fit, destroy}
 * @config    Kit.planSurface.tool(def) | name, label, key, group (its heading in the tool rail: "" for none, Draw by default, Measure, Photo, or a new one), writes, hint, down, move, up, done, cancel (each gets (e, c)), or run(c) for an action
 * @config    Kit.planSurface.layer(def) | name, label, on (default true), draw(c) -> SVG node or null
 * @config    Kit.planSurface.panel(def) | name, show(c) -> Node or null
 * @config    markup | div.kit-ps > div.kit-ps-bar (levels, layers, units, undo, zoom) + div.kit-ps-main (nav.kit-ps-rail (the tools, grouped) + div.kit-ps-stage (div.kit-ps-under + svg.kit-ps-svg) + aside.kit-ps-side) + div.kit-ps-foot; give .kit-ps a height (--kit-ps-h, default 620px)
 * @tokens    --bg --panel --sunk --ink --ink-2 --rule --accent --danger --f-ui --f-mono --kit-ps-h?
 * @globals   none
 * @db        note None of its own: it reads and writes through the plan it is given (kit.plan).
 * @related   kit.plan-building
 * @changed   Tools sit in a rail down the side, grouped (a tool's group); levels are tabs in a slim top bar with the view controls; ask() takes choices.
 */
(function () {
'use strict';
const Kit = window.Kit = window.Kit || { version: '0.1.0' };
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, kids) => { const n = document.createElementNS(NS, tag); for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]); if (kids) n.append(...kids); return n; };
const el = (tag, cls, txt, attrs) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const tools = new Map(), layers = new Map(), panels = new Map(), GROUPS = ['', 'Draw', 'Measure', 'Photo'];      // the rail's groups in order; a tool names its own with group, any other name follows these
const panel = def => { if (!def || !def.name || typeof def.show !== 'function') throw new TypeError('Kit.planSurface.panel needs a name and show(c)'); const x = Object.freeze({ ...def }); panels.set(x.name, x); return x; };
const layer = def => { if (!def || !def.name || typeof def.draw !== 'function') throw new TypeError('Kit.planSurface.layer needs a name and draw(c)'); const l = Object.freeze({ label: def.name, on: true, ...def }); layers.set(l.name, l); return l; };
const tool = def => { if (!def || !def.name) throw new TypeError('Kit.planSurface.tool needs a name'); const t = Object.freeze({ label: def.name, ...def }); tools.set(t.name, t); return t; };
const shift = (g, dx, dy) => g.kind === 'segment' ? { a: [g.a[0] + dx, g.a[1] + dy], b: [g.b[0] + dx, g.b[1] + dy] }
  : g.kind === 'point' ? { p: [g.p[0] + dx, g.p[1] + dy] } : g.kind === 'polygon' ? { pts: g.pts.map((n, i) => n + (i % 2 ? dy : dx)) } : null;

function mount(box, { plan, levelId, tools: names, assets = null, assetUrl = id => '/_blob/' + id, grid = 50 } = {}) {
  const P = Kit.plan, G = P.geo, view = { k: 0.04, x: 40, y: 40 }, sel = new Set(), imgs = new Map();
  const hidden = new Set([...layers.values()].filter(l => !l.on).map(l => l.name));      // the layers this mount has switched off
  let level = levelId || null, cur = null, ghost = null, pan = null, space = false, raf = 0, asking = null, fitted = false;
  const root = el('div', 'kit-ps', null, { tabindex: '0' }), bar = el('div', 'kit-ps-bar', null, { role: 'toolbar', 'aria-label': 'Levels and view' }), rail = el('nav', 'kit-ps-rail', null, { 'aria-label': 'Plan tools' });
  const stage = el('div', 'kit-ps-stage'), under = el('div', 'kit-ps-under'), foot = el('div', 'kit-ps-foot'), main = el('div', 'kit-ps-main'), side = el('aside', 'kit-ps-side', null, { 'aria-label': 'Details' });
  const gEls = svg('g'), gLay = svg('g', { class: 'kit-ps-layers' }), gSel = svg('g'), gPre = svg('g'), world = svg('g', null, [gEls, gLay, gSel, gPre]), sv = svg('svg', { class: 'kit-ps-svg', role: 'img', 'aria-label': 'Plan' }, [world]);
  const statusEl = el('span', 'kit-ps-status'), bad = el('span', 'kit-ps-bad'), where = el('span', 'kit-ps-where'), askBox = el('form', 'kit-ps-ask'), empty = el('div', 'kit-ps-empty');
  stage.append(under, sv, empty); foot.append(statusEl, askBox, bad, where); main.append(rail, stage, side); root.append(bar, main, foot); box.append(root);

  const px = n => n / view.k, display = () => (plan.doc || {}).display || 'm';
  const status = t => { statusEl.textContent = t || (cur && cur.hint) || ''; };
  const worldOf = e => { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k]; };
  const bodyOf = id => (ghost && ghost.get(id)) || plan.els.get(id);
  // the level's photo: the topmost one under world point p when given, else the first
  const underlay = p => {
    const us = plan.list('underlays', level), on = ([, u]) => { if (!p || !Array.isArray(u.H)) return false; const q = G.H.apply(G.H.inv(u.H), p); return q[0] >= 0 && q[0] <= u.w && q[1] >= 0 && q[1] <= u.h; };
    return [...us].reverse().find(on) || us[0] || null;
  };
  const segOf = b => plan.seg(b);

  function snap(p, { from, skip } = {}) {
    for (const [id, b] of plan.list('els', level)) {
      if (skip && skip.includes(id)) continue;
      const s = segOf(b); if (s) for (const q of s) if (G.dist(p, q) < px(10)) return q.slice();
    }
    const round = n => Math.round(n / grid) * grid;
    if (from) {
      const t = ((plan.doc || {}).axis || 0) * Math.PI / 180, u = [Math.cos(t), Math.sin(t)], vx = p[0] - from[0], vy = p[1] - from[1];
      const du = vx * u[0] + vy * u[1], dn = -vx * u[1] + vy * u[0];
      if (Math.abs(dn) < px(8)) return [from[0] + round(du) * u[0], from[1] + round(du) * u[1]];
      if (Math.abs(du) < px(8)) return [from[0] - round(dn) * u[1], from[1] + round(dn) * u[0]];
    }
    return [round(p[0]), round(p[1])];
  }
  function hit(p) {
    const list = plan.list('els', level);
    for (let i = list.length - 1; i >= 0; i--) {
      const [id, b] = list[i], g = b.geom, s = segOf(b), tol = Math.max(((b.props || {}).thickness || 0) / 2, px(6));
      if (s ? G.toSeg(p, s[0], s[1]).d <= tol : g.kind === 'point' ? onPoint(p, g) : nearPoly(p, g, (P.typeOf(b.type) || {}).outline)) return id;
    }
    return null;
  }
  function onPoint(p, g) {      // inside its turned rectangle when it has a size, else near the point
    if (!g.size) return G.dist(p, g.p) <= px(8);
    const t = -(g.rot || 0) * Math.PI / 180, dx = p[0] - g.p[0], dy = p[1] - g.p[1];
    return Math.abs(dx * Math.cos(t) - dy * Math.sin(t)) <= g.size[0] / 2 + px(3) && Math.abs(dx * Math.sin(t) + dy * Math.cos(t)) <= g.size[1] / 2 + px(3);
  }
  function nearPoly(p, g, edgeOnly) {
    const q = g.pts, n = q.length; let inside = false;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      if ((g.closed || i) && G.toSeg(p, [q[j], q[j + 1]], [q[i], q[i + 1]]).d <= px(6)) return true;
      if ((q[i + 1] > p[1]) !== (q[j + 1] > p[1]) && p[0] < (q[j] - q[i]) * (p[1] - q[i + 1]) / (q[j + 1] - q[i + 1]) + q[i]) inside = !inside;
    }
    return !!g.closed && inside && !edgeOnly;
  }
  function apply(ops) {
    try { const p = plan.apply(ops); p.catch(e => status('Not saved: ' + ((e && e.code) || 'the write failed'))); return p; }
    catch (e) { if (!(e instanceof P.Refused)) throw e; status('Refused: ' + [...new Set(e.problems.map(x => x.code))].join(', ')); return null; }
  }
  function ask(label, value, choices) {      // a line of text, or with choices one button each
    if (asking) asking(null);
    return new Promise(resolve => {
      const input = el('input', null, null, { type: 'text', 'aria-label': label }), ok = el('button', 'kit-ps-btn', 'OK', { type: 'submit' }), no = el('button', 'kit-ps-btn', 'Cancel', { type: 'button' });
      const end = v => { asking = null; askBox.replaceChildren(); askBox.onsubmit = null; root.focus(); resolve(v); };
      input.value = value || ''; asking = end;
      askBox.replaceChildren(el('label', null, label), ...(choices ? choices.map((t, i) => { const b = el('button', i ? 'kit-ps-btn' : 'kit-ps-btn kit-ps-primary', t, { type: 'button' }); b.onclick = () => end(t); return b; }) : [input, ok, no]));
      askBox.onsubmit = e => { e.preventDefault(); end(input.value.trim() || null); }; no.onclick = () => end(null);
      input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') end(null); }; if (!choices) setTimeout(() => input.focus(), 30);      // after the click that asked has finished taking the focus
    });
  }
  const c = {
    plan, s: {}, world: worldOf, centre: () => { const r = stage.getBoundingClientRect(); return worldOf({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); }, snap, px, svg, apply, hit, underlay, ask, status, display, fit,
    image: u => fetch(u.asset ? assetUrl(u.asset) : u.src).then(r => { if (!r.ok) throw new Error('image ' + r.status); return r.blob(); }),
    get levelId() { return level; },
    preview(node, dim) { gPre.replaceChildren(...(node ? [node] : [])); gEls.style.opacity = gLay.style.opacity = node && dim ? 0.15 : ''; },
    ghost(m) { ghost = m; draw(); },
    get tool() { return cur ? cur.name : null; },
    selection: () => [...sel], select(ids) { sel.clear(); ids.forEach(i => sel.add(i)); draw(); }
  };

  // ------------------------------------------------------------ drawing
  function placeholder(b, s) {
    const a = { class: 'kit-ps-unknown', 'vector-effect': 'non-scaling-stroke' }, g = b.geom;
    if (s) return svg('line', { ...a, x1: s[0][0], y1: s[0][1], x2: s[1][0], y2: s[1][1] });
    if (g.kind === 'point') { const [w, d] = g.size || [px(14), px(14)]; return svg('rect', { ...a, x: g.p[0] - w / 2, y: g.p[1] - d / 2, width: w, height: d, transform: g.rot ? `rotate(${g.rot} ${g.p[0]} ${g.p[1]})` : null }); }
    return svg(g.closed ? 'polygon' : 'polyline', { ...a, points: g.pts.join(' ') });
  }
  function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
  function paint() {
    if (!plan.levels.has(level)) level = (plan.list('levels')[0] || [null])[0];
    world.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
    const marks = [], els = [];
    for (const [id] of plan.list('els', level)) {
      const b = bodyOf(id), t = P.typeOf(b.type), s = segOf(b), d = { svg, px, seg: s, selected: sel.has(id), host: b.host ? bodyOf(b.host) : null, display: display() };
      const node = (t && t.draw2d && t.draw2d(b, d)) || placeholder(b, s); node.dataset.id = id; els.push(node);
      if (!sel.has(id)) continue;
      const hl = placeholder(b, s); hl.setAttribute('class', 'kit-ps-hl'); marks.push(hl);
      if (b.geom.kind === 'segment') for (const q of s) marks.push(svg('circle', { class: 'kit-ps-handle', cx: q[0], cy: q[1], r: px(5), 'vector-effect': 'non-scaling-stroke' }));
    }
    gEls.replaceChildren(...els); gSel.replaceChildren(...marks);
    paintSide();
    gLay.replaceChildren(...[...layers.values()].filter(l => !hidden.has(l.name)).map(l => { try { return l.draw(c); } catch (e) { return null; } }).filter(Boolean));
    const seen = new Set();
    for (const [id, u] of plan.list('underlays', level)) {
      const src = u.asset ? assetUrl(u.asset) : /^[\w.\-/]+$/.test(u.src || '') && !u.src.includes('//') ? u.src : null, h = u.H;
      if (!src || !Array.isArray(h) || h.length !== 9) continue;
      let im = imgs.get(id); if (!im) { im = el('img', null, null, { alt: '', draggable: 'false' }); im.src = src; imgs.set(id, im); under.append(im); }
      seen.add(id); im.style.width = u.w + 'px'; im.style.height = u.h + 'px'; im.style.opacity = u.opacity ?? 0.6;
      im.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k}) matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,${h[8]})`;
    }
    for (const [id, im] of imgs) if (!seen.has(id)) { im.remove(); imgs.delete(id); }
    const codes = [...plan.problems.values()];      // docs that failed the checks: counted here, never drawn as if sound
    bad.textContent = codes.length ? `${codes.length} left out: ${[...new Set(codes)].join(', ')}` : '';
    paintBar();
    if (!fitted && plan.doc) { fitted = true; fit(); }      // once per level, never under a drawing in progress
  }
  // the side column: every registered panel that has something to show now; rebuilt only when its key changes, so typing in it is not interrupted
  let sideKey = null;
  function paintSide() {
    const key = JSON.stringify([cur && cur.name, [...sel], [...sel].map(id => plan.els.get(id)), display(), plan.canWrite()]); if (key === sideKey) return; sideKey = key;
    const kids = [...panels.values()].map(x => { try { return x.show(c); } catch (e) { return null; } }).filter(Boolean);
    side.replaceChildren(...kids); side.hidden = !kids.length; main.toggleAttribute('data-side', !!kids.length);
  }
  function fit() {
    const pts = [];
    for (const [, b] of plan.list('els', level)) { const s = segOf(b), g = b.geom; pts.push(...(s ? s.flat() : g.kind === 'point' ? g.p : g.pts)); }
    for (const [, u] of plan.list('underlays', level)) if (Array.isArray(u.H)) for (const q of [[0, 0], [u.w, 0], [u.w, u.h], [0, u.h]]) pts.push(...G.H.apply(u.H, q));
    const r = stage.getBoundingClientRect(); if (pts.length < 4 || !r.width) return;
    const [x1, y1, x2, y2] = G.bbox(pts), k = Math.min((r.width - 60) / Math.max(x2 - x1, 1), (r.height - 60) / Math.max(y2 - y1, 1));
    view.k = k; view.x = (r.width - (x1 + x2) * k) / 2; view.y = (r.height - (y1 + y2) * k) / 2; draw();
  }
  function zoom(f, cx, cy) {
    const r = stage.getBoundingClientRect(), x = cx == null ? r.width / 2 : cx - r.left, y = cy == null ? r.height / 2 : cy - r.top, k = Math.min(5, Math.max(0.002, view.k * f));
    view.x = x - (x - view.x) * k / view.k; view.y = y - (y - view.y) * k / view.k; view.k = k; draw();
  }

  // ------------------------------------------------------------ bar
  const shown = () => (names || [...tools.keys()]).map(n => tools.get(n)).filter(t => t && (!t.writes || plan.canWrite()));
  function setTool(name) {
    const t = tools.get(name); if (!t) return;
    if (cur && cur.cancel) cur.cancel(c);
    cur = t; c.s = {}; c.preview(null); ghost = null; status(); barKey = ''; draw();
  }
  const btn = (label, title, fn, attrs) => { const b = el('button', 'kit-ps-btn', label, { type: 'button', title, ...attrs }); b.onclick = () => { fn(); root.focus(); }; return b; };
  let barKey = '';
  function paintBar() {
    const can = plan.canWrite(), lv = plan.list('levels'), u = underlay(), key = JSON.stringify([[...layers.keys()], [...hidden], display(), shown().map(t => t.name), cur && cur.name, lv.map(x => [x[0], x[1].name]), level, can, !!assets, u && u[0], !!plan.doc]);
    empty.hidden = !!plan.doc; if (key === barKey) return; barKey = key;
    if (!plan.doc) {
      empty.replaceChildren(el('p', null, can ? 'No plan here yet.' : 'No plan here yet, and you cannot start one.'));
      if (can) empty.append(btn('Start a plan', 'Create the plan and its first level', () => apply([
        { op: 'add', in: 'plans', id: plan.id, data: { schema: 'plan/1', name: 'Plan', display: 'm', axis: 0, created: Date.now() } },
        { op: 'add', in: 'levels', data: { name: 'Ground floor', order: 0, elevation: 0, height: 3000 } }]), { class: 'kit-ps-btn kit-ps-primary' }));
    }
    // up to six levels are buttons, one press each; more than that become a list
    let picks;
    if (lv.length > 6) { const pick = el('select', 'kit-ps-level', null, { 'aria-label': 'Level' }); for (const [id, l] of lv) { const o = el('option', null, l.name || id); o.value = id; o.selected = id === level; pick.append(o); } pick.onchange = () => setLevel(pick.value); picks = [pick]; }
    else picks = lv.map(([id, l]) => btn(l.name || id, 'Level: ' + (l.name || id), () => setLevel(id), { class: 'kit-ps-btn kit-ps-tab', 'aria-pressed': String(id === level) }));
    const units = el('select', 'kit-ps-level', null, { 'aria-label': 'Units' });
    for (const [v, t] of [['m', 'm, m²'], ['mm', 'mm, m²'], ['ft-in', 'ft-in, sq ft']]) { const o = el('option', null, t); o.value = v; o.selected = v === display(); units.append(o); }
    units.disabled = !can; units.onchange = () => apply([{ op: 'update', in: 'plans', id: plan.id, patch: { display: units.value } }]);
    const group = (...kids) => { kids = kids.filter(Boolean); if (!kids.length) return ''; const g = el('div', 'kit-ps-group'); g.append(...kids); return g; };
    const file = el('input', null, null, { type: 'file', accept: 'image/*', hidden: '' }); file.onchange = () => file.files[0] && addPhoto(file.files[0]);
    const fade = el('input', null, null, { type: 'range', min: '0', max: '1', step: '0.05', 'aria-label': 'Photo opacity' });
    if (u) { fade.value = u[1].opacity ?? 0.6; fade.oninput = () => { const im = imgs.get(u[0]); if (im) im.style.opacity = fade.value; }; fade.onchange = () => apply([{ op: 'update', in: 'underlays', id: u[0], patch: { opacity: +fade.value } }]); }
    // the top bar is where you are and how you look at it; the rail down the side is what you do, in groups
    bar.replaceChildren(
      group(...picks, can && btn('+', 'Add a level', async () => { const n = await ask('Level name', 'First floor'); if (n) apply([{ op: 'add', in: 'levels', data: { name: n, order: lv.length, elevation: 0, height: 3000 } }]); })),
      group(...[...layers.values()].map(l => btn(l.label, 'Show or hide: ' + l.label, () => { if (!hidden.delete(l.name)) hidden.add(l.name); barKey = ''; draw(); }, { 'aria-pressed': String(!hidden.has(l.name)) })), units),
      group(can && btn('Undo', 'Undo (Cmd Z)', () => plan.undo()), can && btn('Redo', 'Redo (Cmd Shift Z)', () => plan.redo())),
      group(btn('−', 'Zoom out', () => zoom(1 / 1.25)), btn('Fit', 'Fit the plan (0)', fit), btn('+', 'Zoom in', () => zoom(1.25))));
    const by = new Map(GROUPS.map(g => [g, []]));
    for (const t of shown()) { const g = t.group == null ? 'Draw' : t.group; if (!by.has(g)) by.set(g, []); const b = btn(t.label, t.hint || t.label, () => t.run ? t.run(c) : setTool(t.name), { class: 'kit-ps-tool', 'aria-label': t.label, ...(t.run ? {} : { 'aria-pressed': String(t === cur) }) }); if (t.key) b.append(el('kbd', null, t.key)); by.get(g).push(b); }
    if (can && assets) by.get('Photo').unshift(btn('Add photo', 'Put a photo of a plan under this level', () => file.click(), { class: 'kit-ps-tool' }), file);
    if (u && can) { const row = el('label', 'kit-ps-fade', 'Fade'); row.append(fade); by.get('Photo').push(row); }
    rail.replaceChildren(...[...by].filter(([, kids]) => kids.length).flatMap(([g, kids]) => [g && el('h4', null, g), ...kids]).filter(Boolean));
  }
  async function addPhoto(blob) {
    status('Uploading the photo…');
    try {
      const url = URL.createObjectURL(blob), im = new Image(); im.src = url; await im.decode(); URL.revokeObjectURL(url);
      const a = await assets.upload(blob);
      await apply([{ op: 'add', in: 'underlays', data: { levelId: level, asset: a.id, w: im.naturalWidth, h: im.naturalHeight, H: [10, 0, 0, 0, 10, 0, 0, 0, 1], opacity: 0.6 } }]);
      status('Photo added. Use Calibrate to give it its real size.'); fit();
    } catch (e) { status('The photo was not added: ' + ((e && e.code) || 'upload failed')); }
  }
  function setLevel(id) { level = id; sel.clear(); fitted = false; barKey = ''; draw(); }

  // ------------------------------------------------------------ input
  stage.addEventListener('pointerdown', e => {
    if (e.target.closest('.kit-ps-empty')) return;
    root.focus(); try { stage.setPointerCapture(e.pointerId); } catch (x) { /* a pointer that is already gone */ }
    if (e.button === 1 || space || !cur || (cur.down && cur.down(e, c)) === 'pan') pan = { x: e.clientX - view.x, y: e.clientY - view.y };
  });
  stage.addEventListener('pointermove', e => {
    const p = worldOf(e); where.textContent = P.fmt(p[0], display()) + ', ' + P.fmt(p[1], display());
    if (pan) { view.x = e.clientX - pan.x; view.y = e.clientY - pan.y; draw(); } else if (cur && cur.move) cur.move(e, c);
  });
  stage.addEventListener('pointerup', e => { if (pan) pan = null; else if (cur && cur.up) cur.up(e, c); });
  stage.addEventListener('dblclick', () => cur && cur.done && cur.done(c));
  stage.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY); }, { passive: false });
  root.addEventListener('keyup', e => { if (e.key === ' ') space = false; });
  root.addEventListener('keydown', e => {
    if (e.target !== root) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key;
    if (k === ' ') space = true;
    else if (mod && k.toLowerCase() === 'z') e.shiftKey ? plan.redo() : plan.undo();
    else if (mod) return;
    else if (k === 'Escape') { if (cur && cur.cancel) cur.cancel(c); c.s = {}; c.preview(null); ghost = null; sel.clear(); status(); draw(); }
    else if (k === 'Enter') { if (cur && cur.done) cur.done(c); }
    else if ((k === 'Delete' || k === 'Backspace') && sel.size) {      // what sits on a removed element goes with it
      for (const [id, b] of plan.els) if (b.host && sel.has(b.host)) sel.add(id);
      apply([...sel].map(id => ({ op: 'remove', id }))); sel.clear();
    }
    else if (k.toLowerCase() === 'r' && sel.size) {      // turn what has a direction: a quarter turn, or 15 degrees with Shift
      const ops = [...sel].map(id => [id, plan.els.get(id)]).filter(([, b]) => b && b.geom.kind === 'point').map(([id, b]) => ({ op: 'update', id, patch: { geom: { rot: (((b.geom.rot || 0) + (e.shiftKey ? 15 : 90)) % 360) } } }));
      if (ops.length) apply(ops);
    }
    else if (k === '+' || k === '=') zoom(1.25); else if (k === '-') zoom(1 / 1.25); else if (k === '0') fit();
    else { const t = shown().find(t => t.key && t.key.toLowerCase() === k.toLowerCase()); if (!t) return; if (t.run) t.run(c); else setTool(t.name); }
    e.preventDefault();
  });

  const off = plan.on(draw);
  setTool((shown().find(t => !t.run) || {}).name); paint();
  return { setLevel, setTool, fit, destroy() { off(); cancelAnimationFrame(raf); if (asking) asking(null); root.remove(); } };
}

// ---------------------------------------------------------------- built-in tools
tool({
  name: 'select', label: 'Select', key: 'V', group: '', hint: 'Click an element to select it, drag to move it, drag an end to reshape it. Drag empty space to pan.',
  down(e, c) {
    const p = c.world(e), ids = c.selection(), one = ids.length === 1 && c.plan.els.get(ids[0]);
    if (one && one.geom.kind === 'segment') for (const end of ['a', 'b']) if (Kit.plan.geo.dist(p, one.geom[end]) < c.px(9)) { c.s = { end, id: ids[0], other: one.geom[end === 'a' ? 'b' : 'a'] }; return; }
    const id = c.hit(p);
    if (!id) { c.select([]); return 'pan'; }
    c.select(e.shiftKey ? (ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id]) : ids.includes(id) ? ids : [id]);
    c.s = { from: p };
  },
  move(e, c) {
    const s = c.s, p = c.world(e); if (!c.plan.canWrite() || !(e.buttons & 1)) return;
    if (s.end) { s.patch = new Map([[s.id, { geom: { [s.end]: c.snap(p, { from: s.other, skip: [s.id] }) } }]]); }
    else if (s.from && Kit.plan.geo.dist(p, s.from) > c.px(3)) {
      s.patch = new Map();
      for (const id of c.selection()) {
        const b = c.plan.els.get(id), h = b.geom.kind === 'hosted' && c.plan.els.get(b.host);
        if (h) {      // a door or window slides along its wall
          const { a, b: e } = h.geom, L = Kit.plan.geo.dist(a, e) || 1, along = ((p[0] - s.from[0]) * (e[0] - a[0]) + (p[1] - s.from[1]) * (e[1] - a[1])) / L;
          s.patch.set(id, { geom: { at: Math.round(Math.max(0, Math.min(L - b.geom.width, b.geom.at + along)) / 10) * 10 } });
        } else { const g = Kit.planSurface.shift(b.geom, p[0] - s.from[0], p[1] - s.from[1]); if (g) s.patch.set(id, { geom: g }); }
      }
    }
    if (s.patch) c.ghost(new Map([...s.patch].map(([id, pt]) => [id, { ...c.plan.els.get(id), geom: { ...c.plan.els.get(id).geom, ...pt.geom } }])));
  },
  up(e, c) { const patch = c.s.patch; c.s = {}; c.ghost(null); if (patch && patch.size) c.apply([...patch].map(([id, pt]) => ({ op: 'update', id, patch: pt }))); },
  cancel(c) { c.ghost(null); }
});

tool({
  name: 'calibrate', label: 'Calibrate', key: 'C', group: 'Photo', writes: true, hint: 'Click the two ends of a length printed on the photo, then type that length.',
  async down(e, c) {
    const s = c.s, u = c.underlay((s.pts || [])[0] || c.world(e)), H = Kit.plan.geo.H; if (!u) return c.status('Add a photo first.');
    (s.pts = s.pts || []).push(c.world(e)); if (s.pts.length < 2) return;
    const [w1, w2] = s.pts, mm = Kit.plan.parseLen(await c.ask('Real length (mm, m, or ft-in)', '') || ''); c.s = {}; c.preview(null);
    if (!mm) return c.status('No length given: the photo is unchanged.');
    // the measured line is taken to run along the plan's nearer axis, which also squares the photo up
    const inv = H.inv(u[1].H), t = ((c.plan.doc || {}).axis || 0) * Math.PI / 180, ang = Math.atan2(w2[1] - w1[1], w2[0] - w1[0]) - t, to = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2) + t;
    c.apply([{ op: 'update', in: 'underlays', id: u[0], patch: { H: H.fit(H.apply(inv, w1), H.apply(inv, w2), w1, [w1[0] + mm * Math.cos(to), w1[1] + mm * Math.sin(to)]) } }]);
    c.status('Calibrated: that length is now ' + Kit.plan.fmt(mm, c.display()) + '.');
  },
  move(e, c) { const s = c.s.pts, p = c.world(e); if (s && s.length === 1) c.preview(c.svg('line', { class: 'kit-ps-rule', x1: s[0][0], y1: s[0][1], x2: p[0], y2: p[1], 'vector-effect': 'non-scaling-stroke' })); },
  cancel(c) { c.preview(null); }
});

tool({
  name: 'measure', label: 'Measure', key: 'M', group: 'Measure', hint: 'Click points to measure a length; three or more also give the area. Enter or double-click ends.',
  down(e, c) { const s = c.s; if (s.done || !s.pts) { s.pts = []; s.done = false; } const p = c.snap(c.world(e)); s.pts.push(p); this.show(c, p); },
  move(e, c) { if (c.s.pts && !c.s.done) this.show(c, c.snap(c.world(e))); },
  done(c) { if (c.s.pts) { c.s.done = true; this.show(c); } },
  cancel(c) { c.preview(null); },
  show(c, tip) {
    const P = Kit.plan, raw = tip ? [...c.s.pts, tip] : c.s.pts, flat = raw.filter((q, i) => !i || P.geo.dist(q, raw[i - 1]) > 0).flat(), n = flat.length / 2; if (n < 2) return;
    const len = P.geo.len({ kind: 'polygon', pts: flat }), text = P.fmt(len, c.display()) + (n > 2 ? '  ·  ' + P.fmtArea(P.geo.area(flat), c.display()) : '');
    c.preview(c.svg('g', null, [
      c.svg(n > 2 ? 'polygon' : 'polyline', { class: 'kit-ps-rule', points: flat.join(' '), 'vector-effect': 'non-scaling-stroke' }),
      Object.assign(c.svg('text', { class: 'kit-ps-rule-t', x: flat[flat.length - 2] + c.px(10), y: flat[flat.length - 1] - c.px(10), 'font-size': c.px(13) }), { textContent: text })]));
    c.status(text);
  }
});

Kit.plan.type({
  name: 'label', v: 1, label: 'Label', geom: 'point', props: { text: { type: 'text', default: '' }, size: { type: 'length', default: 300 } },
  draw2d: (b, d) => Object.assign(d.svg('text', { class: 'kit-ps-label', x: b.geom.p[0], y: b.geom.p[1], 'font-size': Math.max((b.props || {}).size || 300, d.px(9)), 'text-anchor': 'middle', 'dominant-baseline': 'middle' }), { textContent: String((b.props || {}).text || '').slice(0, 80) })
});

tool({
  name: 'label', label: 'Name', key: 'L', writes: true, hint: 'Click where the name goes, then type it. A name inside a room names the room.',
  async down(e, c) { const p = c.snap(c.world(e)), text = await c.ask('Name', ''); if (text) c.apply([{ op: 'add', data: { type: 'label', levelId: c.levelId, geom: { kind: 'point', p }, props: { text: text.slice(0, 60) }, host: null, z: 2 } }]); }
});

tool({
  name: 'square', label: 'Square up', key: 'Q', group: 'Photo', writes: true, hint: 'Click the four corners of a rectangle whose size you know, going round it, then type its width and height. A slanted photo is squared up.',
  async down(e, c) {
    const s = c.s, u = c.underlay((s.pts || [])[0] || c.world(e)), G = Kit.plan.geo; if (!u) return c.status('Add a photo first.');
    (s.pts = s.pts || []).push(c.world(e)); this.show(c); if (s.pts.length < 4) return;
    const w = s.pts, [mw, mh] = (await c.ask('Width x height of that rectangle (4 m x 3 m)', '') || '').split(/x|×|by/i).map(t => Kit.plan.parseLen(t || '')); c.s = {}; c.preview(null);
    if (!mw || !mh) return c.status('No size given: the photo is unchanged.');
    // the first side is taken to run along the plan's nearer axis; the second turns the way the clicks went
    const t = ((c.plan.doc || {}).axis || 0) * Math.PI / 180, to = Math.round((Math.atan2(w[1][1] - w[0][1], w[1][0] - w[0][0]) - t) / (Math.PI / 2)) * (Math.PI / 2) + t, ux = [Math.cos(to), Math.sin(to)];
    const turn = (w[1][0] - w[0][0]) * (w[2][1] - w[1][1]) - (w[1][1] - w[0][1]) * (w[2][0] - w[1][0]) < 0 ? -1 : 1, n = [-ux[1] * turn, ux[0] * turn], at = (i, j) => [w[0][0] + i * mw * ux[0] + j * mh * n[0], w[0][1] + i * mw * ux[1] + j * mh * n[1]];
    const inv = G.H.inv(u[1].H), H = G.H.fit4(w.map(p => G.H.apply(inv, p)), [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]);
    if (!H || !H.every(Number.isFinite)) return c.status('Those four points do not make a rectangle: the photo is unchanged.');
    c.apply([{ op: 'update', in: 'underlays', id: u[0], patch: { H } }]); c.status('Squared up: that rectangle is now ' + Kit.plan.fmt(mw, c.display()) + ' by ' + Kit.plan.fmt(mh, c.display()) + '.');
  },
  move(e, c) { if (c.s.pts) this.show(c, c.world(e)); },
  cancel(c) { c.preview(null); },
  show(c, tip) { const q = tip ? [...c.s.pts, tip] : c.s.pts; c.preview(c.svg('polygon', { class: 'kit-ps-rule', points: q.flat().join(' '), 'vector-effect': 'non-scaling-stroke' })); }
});

Kit.plan.type({
  name: 'dimension', v: 1, label: 'Dimension', geom: 'segment', props: { text: { type: 'text', default: '', label: 'Text instead of the length' } },
  draw2d(b, d) {
    const { a, b: e } = b.geom, L = Kit.plan.geo.dist(a, e) || 1, u = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], n = [-u[1], u[0]], k = d.px(5), size = Math.max(180, d.px(11)), m = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2];
    let ang = Math.atan2(u[1], u[0]) * 180 / Math.PI; if (ang > 90 || ang <= -90) ang += 180;
    const ln = (p, q) => d.svg('line', { x1: p[0], y1: p[1], x2: q[0], y2: q[1], 'vector-effect': 'non-scaling-stroke' }), tick = p => ln([p[0] + (n[0] + u[0]) * k, p[1] + (n[1] + u[1]) * k], [p[0] - (n[0] + u[0]) * k, p[1] - (n[1] + u[1]) * k]);
    return d.svg('g', { class: 'kit-ps-dim' }, [ln(a, e), tick(a), tick(e),
      Object.assign(d.svg('text', { x: m[0], y: m[1] - size * 0.45, 'font-size': size, 'text-anchor': 'middle', transform: `rotate(${ang} ${m[0]} ${m[1]})` }), { textContent: String((b.props || {}).text || '').slice(0, 40) || Kit.plan.fmt(L, d.display || 'm') })]);
  }
});
tool({
  name: 'dimension', label: 'Dimension', key: 'I', group: 'Measure', writes: true, hint: 'Click the two ends of a length to keep its dimension on the plan.',
  down(e, c) {
    const s = c.s, p = c.snap(c.world(e), { from: s.from }); if (!s.from) { s.from = p; return; }
    c.s = {}; c.preview(null); if (Kit.plan.geo.dist(s.from, p) > 1) c.apply([{ op: 'add', data: { type: 'dimension', levelId: c.levelId, geom: { kind: 'segment', a: s.from, b: p }, props: {}, host: null, z: 2 } }]);
  },
  move(e, c) { const s = c.s; if (s.from) { const p = c.snap(c.world(e), { from: s.from }); c.preview(c.svg('line', { class: 'kit-ps-rule', x1: s.from[0], y1: s.from[1], x2: p[0], y2: p[1], 'vector-effect': 'non-scaling-stroke' })); } },
  cancel(c) { c.preview(null); }
});

Kit.planSurface = { tool, tools: () => [...tools.values()], layer, layers: () => [...layers.values()], panel, panels: () => [...panels.values()], mount, shift };
})();
/* /part:page.script.kit.plan-surface */
