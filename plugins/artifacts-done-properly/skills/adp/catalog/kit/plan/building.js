/* part:page.script.kit.plan-building */
/**
 * Plan building types
 * What a building is made of, registered on a kit.plan and its surface: the wall type and the Wall tool. A wall is a centreline segment with a thickness in millimetres, drawn as a stroked line with square ends so corners close. Doors, windows and stairs join here later; the core never learns about them.
 *
 * What it is: registrations only. Kit.plan.type("wall") {geom: "segment", props: {thickness (default 150), height}}, and the tool "wall": click to start, click again for each
 * corner (every click is one wall and one undo step), Enter, double-click or Escape ends the chain. Ends snap to other ends, to the plan's axis and to the grid.
 * Kit.planBuilding.wall is the registered type, for a page that wants its defaults.
 *
 * @id        kit.plan-building
 * @kind      component
 * @group     Plan kit
 * @status    new
 * @version   0.1.0
 * @updated   2026-11-30
 * @summary   The wall element type and the Wall tool for a plan: centreline segments with a thickness in millimetres, drawn chained and snapped.
 * @tags      plan, floorplan, wall, building, tool, element type
 * @requires  kit.plan, kit.plan-surface
 * @files     none
 * @provides  Kit.planBuilding.wall
 * @config    wall | {type: "wall", geom: {kind: "segment", a, b}, props: {thickness, height}}; the tool is on the surface's bar as "wall" (key W)
 * @globals   none
 * @db        note None of its own: walls are planEls docs written through kit.plan.
 */
(function () {
'use strict';
const Kit = window.Kit, P = Kit.plan;
const thick = el => (el.props || {}).thickness || 150;
const line = (svg, a, b, w, cls) => svg('line', { class: cls, x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: 'currentColor', 'stroke-width': w, 'stroke-linecap': 'square' });

const wall = P.type({
  name: 'wall', v: 1, label: 'Wall', geom: 'segment',
  props: { thickness: { type: 'length', default: 150 }, height: { type: 'length', default: null } },
  draw2d: (el, d) => line(d.svg, el.geom.a, el.geom.b, thick(el), 'kit-pb-wall')
});

Kit.planSurface.tool({
  name: 'wall', label: 'Wall', key: 'W', writes: true, hint: 'Click to start a wall, click again for each corner. Enter or double-click ends.',
  down(e, c) {
    const s = c.s, p = c.snap(c.world(e), { from: s.from });
    if (s.from && P.geo.dist(s.from, p) > 1) c.apply([{ op: 'add', data: { type: 'wall', levelId: c.levelId, geom: { kind: 'segment', a: s.from, b: p }, props: { thickness: wall.props.thickness.default }, host: null, z: 0 } }]);
    s.from = p;
  },
  move(e, c) { const s = c.s; if (s.from) { const n = line(c.svg, s.from, c.snap(c.world(e), { from: s.from }), wall.props.thickness.default, 'kit-pb-wall'); n.setAttribute('opacity', '0.45'); c.preview(n); } },
  done(c) { c.s = {}; c.preview(null); },
  cancel(c) { c.preview(null); }
});

Kit.planBuilding = { wall };
})();
/* /part:page.script.kit.plan-building */
