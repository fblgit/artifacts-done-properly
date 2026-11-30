# Plan kits: design

Status: nine kits are built (`catalog/kit/plan/`, 2026-11-30): the model, the surface (with dimension lines and two calibrations), the building types (wall, door, window, stair, roof), the trace, rooms with areas and floor finishes, the inspector, furniture, the 3D view, and export and import. All were run on the local emulator. The first version of the trace (walls and names) also ran with Claude on a published page; doors, windows, stairs and rooms have run on the emulator only. On the published page (version 4) the real traced plan was seen with its rooms and areas over the photo, standing in 3D, with the furniture palette and the export panel open; nothing was written there. Editing was exercised with real clicks on a separate private test page holding a throwaway plan: furniture placed and turned, the inspector, a dimension line, a roof, 3D, and the export's save prompt. Square up on a slanted sheet, stairs, a second level and a pitched roof ran there too. The Trace button's own call to Claude for doors, windows, stairs and furniture has not run: it needs the owner's consent prompt. The same prompt was answered by the session's Claude for a drawn test plan and built correctly (see the evidence table).

A family of catalog kits for scaled plans: take a floorplan photo, make it a record people and agents edit, measure it, furnish it and show it in 3D. A floorplan is the first use; the core knows nothing about houses.

## Criteria

| # | Criterion | Source |
|---|---|---|
| C1 | A received floorplan becomes computerised and editable | request, 2026-11-29 |
| C2 | Measurement | request |
| C3 | Building, decorating and 2D to 3D are reachable | request |
| C4 | Generic, dynamic, flexible: not one house, not only houses | owner's steering |
| C5 | YAGNI: build the first slice only | owner's steering |
| C6 | Later slices extend, nothing is rebuilt | owner's steering |
| C7 | A full suite: home and interior design, floorplan, furniture, elements, 2D and a 3D view | owner's goal, 2026-11-30 |

## What the code does today, and what follows from it

| Fact (file) | Ruling |
|---|---|
| `kit.canvas` keeps one db doc per element in `els`, filtered by `canvasId`, written through `put`/`upd`/`del` with optimistic local patches and a history of create, update and delete ops (`kit/canvas.js:40,78,152-160`) | Same shape here: one doc per element, filtered by level. Two people or agents moving different walls never overwrite each other. |
| `kit.canvas` is in screen pixels, zoom 0.15 to 4, with a fixed set of element types and its geometry private to the factory (`kit/canvas.js:9,244`) | A sibling kit, not an extension. A plan needs real units and open types; neither fits without rewriting the canvas. |
| `kit.view-registry` registers by name, the same name replaces, a problem is a typed code, and a missing renderer draws a designed empty state (`kit/view-registry.js`) | The element-type registry and the tool registry copy that contract. No second view registry: a plan view is an ordinary mount that a page may also register with `Kit.views`. |
| `layout.viewer3d` takes `model(ctx) -> {group, parts, readouts}` and owns camera, sidebar, theme and three.js loading (`kit/layout/viewer3d.js`) | 3D is an adapter that returns that `model`. No new viewer. |
| `kit.store` needs the `htm-preact` global; `viewer3d` and `view-registry` are plain DOM (`kit/store.js:31,58`) | Plan kits are plain DOM and take `col(name)`, a function that returns a db collection. `kit.plan` keeps its own one-write-per-doc queue and makes its own ids, so `kit.store` is not needed at all. |
| An extra kit has no update path: a new version of an installed extra is held, never applied (`docs/kit-json.md`, "Update") | These kits go in the base catalog (`catalog/kit/plan/`). A family that grows by slices cannot live where updates are refused. See open question Q1. |
| Capabilities: `assets` stores an uploaded image and serves it at `/_blob/<id>`; `sample` with `images: true` lets the page ask Claude about an image | The underlay photo is an asset, its id kept in a db doc. Tracing by the page itself is possible later with `sample`. |

## Architecture

```mermaid
flowchart TB
  subgraph s1["Built"]
    T3["kit.plan-3d<br/>solids from each type's extrude, shown in layout.viewer3d"]
    FU["kit.plan-furnish<br/>type furniture, items and forms, palette tool"]
    IN["kit.plan-inspector<br/>a form from geom and the type's props"]
    EX["kit.plan-export<br/>SVG, PNG, JSON out; JSON in as new levels"]
    P["kit.plan<br/>model, ops, history, type registry, geometry, units<br/>no DOM"]
    S["kit.plan-surface<br/>world-to-screen, pan, zoom, underlay, snap<br/>registries: tools, layers and panels; tools: select, calibrate, square up, measure, dimension, name; types: label, dimension"]
    B["kit.plan-building<br/>types and tools: wall, door, window, stair, roof"]
    AR["kit.plan-areas<br/>rooms from the wall graph, areas, floor finishes, wall lengths, table<br/>derived, nothing stored"]
    TR["kit.plan-trace<br/>action: Trace; photo to Claude, answer to plan"]
  end
  CL["Claude<br/>sample with images"]
  DB[("db<br/>plans, planLevels, planUnderlays, planEls")]
  AS[("assets<br/>underlay images")]
  AG["Agent session<br/>ArtifactData"]
  V3["layout.viewer3d (exists)"]

  S --> P
  B --> P
  B --> S
  P <--> DB
  S --> AS
  AG --> DB
  T3 --> P
  T3 --> V3
  AR --> P
  AR --> S
  FU --> P
  FU --> S
  IN --> P
  IN --> S
  EX --> P
  EX --> S
  TR -.-> FU
  T3 -.-> AR
  TR --> P
  TR --> S
  TR --> B
  TR --> CL
```

The fixed core is small: `kit.plan` owns the record and the only write path; `kit.plan-surface` owns the screen. Neither names a wall. Everything a house needs arrives through registries: element types in the model; tools, layers and panels on the surface.

### The six seams

1. **Real units.** Every coordinate is millimetres in world space, y down. An underlay carries its own transform from image pixels to world. Nothing stored is in screen pixels.
2. **Stable ids and hosts.** Each element is one doc with its own id. An element that sits on another (a door on a wall) names it in `host` and places itself along it, so it follows when the host moves.
3. **Geometry is generic, meaning is a type.** An element has a `geom` of a known kind (`point`, `segment`, `polygon`, `hosted`) and a `type` name. The core draws, hit-tests, snaps and measures from `geom` alone. The type adds properties, looks and 3D.
4. **One write path in the page, one check for everything.** In the page, `Kit.plan.apply(ops)` is the only way the record changes: a tool, undo, an import and the trace all call it. An agent writes the same docs through ArtifactData and the page receives them by snapshot, so there is no command channel to build. Those docs never pass `apply`, so the same checks run on every doc that arrives by snapshot: one that fails is listed as a problem with its code and drawn as a placeholder or left out, and never stops the view.
5. **Tools and views are modules.** A tool turns pointer input into ops. A view reads the plan and listens. They never call each other.
6. **Versioned schema.** The plan doc names `plan/1`. Writes are patches and the db merges nested objects (`db.d.ts`, `update`), so fields a reader does not know survive, inside `geom` and `props` too. An array is replaced whole, so every array here is one flat list of numbers that is one value (`a`, `b`, `pts`, `H`). A page that meets a newer major version opens read-only and says so.

## Records

```mermaid
erDiagram
  plans ||--o{ planLevels : has
  planLevels ||--o{ planUnderlays : shows
  planLevels ||--o{ planEls : holds
  planEls ||--o{ planEls : hosts
  plans {
    string schema "plan/1"
    string name
    string display "m | mm | ft-in"
    number axis "degrees, the plan's main direction"
  }
  planLevels {
    string planId
    string name
    number order
    number elevation "mm"
    number height "mm"
  }
  planUnderlays {
    string planId
    string levelId
    string asset "assets id"
    array H "9 numbers, image px to world mm"
    number opacity
  }
  planEls {
    string planId
    string levelId
    string type
    number v "type version"
    object geom
    object props
    string host "element id or null"
  }
```

Collection names are config (`names: {plans, levels, underlays, els}`) and live under the page's `pathTemplate`, so a board that also has a `kit.canvas` keeps its own `els`.

### Payloads

Plan, `plans/<planId>`:

```json
{ "schema": "plan/1", "name": "House A", "display": "m", "axis": 0, "created": 1795990000000, "author": "<user id>" }
```

Level, `planLevels/<levelId>`:

```json
{ "planId": "p1", "name": "Ground floor", "order": 0, "elevation": 0, "height": 3000 }
```

Underlay, `planUnderlays/<id>`. `H` is a row-major 3×3 homography; a two-point calibration writes the affine special case (last row `0, 0, 1`), a four-corner one writes the full matrix, with no schema change:

```json
{ "planId": "p1", "levelId": "l0", "asset": "9f2c…", "w": 900, "h": 1280,
  "H": [21.4, 0, -3100, 0, 21.4, -2600, 0, 0, 1], "opacity": 0.6 }
```

`asset` is an assets id. `src` may stand in its place: the relative path of an image published with the page.

```json
{ "planId": "p1", "levelId": "l0", "src": "plans/ground.jpg", "w": 900, "h": 1280, "H": [10, 0, 0, 0, 10, 0, 0, 0, 1] }
```

Element, `planEls/<id>`. A wall, then a door hosted on it, then a stair:

```json
{ "planId": "p1", "levelId": "l0", "type": "wall", "v": 1,
  "geom": { "kind": "segment", "a": [0, 0], "b": [4200, 0] },
  "props": { "thickness": 150 }, "host": null, "z": 0,
  "author": "<user id>", "created": 1795990000000, "updated": 1795990000000 }
```

```json
{ "planId": "p1", "levelId": "l0", "type": "door", "v": 1,
  "geom": { "kind": "hosted", "at": 1200, "width": 900 },
  "props": { "swing": 0 }, "host": "<wall id>", "z": 1 }
```

`swing` is 0 to 3: the hinge end and the side the leaf opens to. A window is the same doc with `type: "window"` and no swing.

```json
{ "planId": "p1", "levelId": "l0", "type": "stair", "v": 1,
  "geom": { "kind": "polygon", "pts": [2000, 4000, 3200, 4000, 3200, 7000, 2000, 7000], "closed": true },
  "props": { "steps": 12, "up": 0 }, "host": null, "z": 1 }
```

`geom` kinds:

| kind | fields | used by |
|---|---|---|
| `point` | `p: [x, y]`, `rot` degrees, optional `size: [w, d]` | furniture, fixtures, labels |
| `segment` | `a`, `b` | walls, dimensions |
| `polygon` | `pts: [x0, y0, x1, y1, …]` (flat, as `kit.canvas` keeps `pts`), `closed` | open areas, slabs, free rooms |
| `hosted` | `at` mm from the host's `a`, `width` | doors, windows |

Ops, the argument of `Kit.plan.apply(ops, {record})`. One call is one undo step:

```json
[ { "op": "add",    "id": "e7", "data": { "type": "wall", "levelId": "l0", "geom": { "kind": "segment", "a": [0, 0], "b": [4200, 0] }, "props": { "thickness": 150 } } },
  { "op": "update", "id": "e3", "patch": { "geom": { "b": [0, 3000] } } },
  { "op": "remove", "id": "e2" } ]
```

A patch names only what changes; the rest of `geom` stays. `apply` checks every op before writing any. Refusal codes: `BAD_OP`, `BAD_GEOM` (malformed, or not the kind its known type draws), `MISSING_HOST`, `UNKNOWN_LEVEL`, `NEWER_SCHEMA`, `READ_ONLY`. An unknown `type` is not refused: it is kept and drawn from its `geom` as a dashed placeholder, so a page with fewer kits never damages a record made with more.

## Registries

Element type, in `kit.plan`. The same name replaces; the value returned is frozen:

```js
Kit.plan.type({
  name: 'wall', v: 1, label: 'Wall', geom: 'segment',
  props: { thickness: { type: 'length', default: 150 }, height: { type: 'length', default: null } },
  draw2d(el, d) {},            // -> SVG node; d {svg(tag, attrs, kids), px(n) -> mm under n screen px, seg, selected}; colours come from CSS
  extrude(el, x) {},           // optional -> [solid], plain data in mm, no three.js; x {height, host, guests}; read by kit.plan-3d
  migrate(el, fromV) {}        // optional -> el at the current v
});
```

Tool, in `kit.plan-surface`:

```js
Kit.planSurface.tool({
  name: 'wall', label: 'Wall', key: 'W', icon,
  down(e, ctx) {}, move(e, ctx) {}, up(e, ctx) {}, cancel(ctx) {}
  // c {plan, levelId, s, world(e) -> [x, y] mm, snap(p, {from, skip}) -> p, px, svg, preview(node), ghost(map), apply(ops),
  //    hit(p), selection(), select(ids), underlay(), ask(label, value, choices?), status(text), display()}
});
```

The surface's frame: a slim bar on top says where you are and how you look at it (levels as tabs, layer toggles, units, undo, zoom); a rail down the side holds what you do, grouped. A tool names its group (`group`: none for Select, `Draw` by default, `Measure`, `Photo`, or a new name, which gets its own heading after those); under 640 px the rail lies flat above the drawing.

Layer, in `kit.plan-surface`: something drawn over the elements from the plan as it is now. Each gets a toggle on the bar:

```js
Kit.planSurface.layer({ name: 'areas', label: 'Areas', on: true, draw(c) {} });   // -> SVG node or null, on every repaint
```

Panel, in `kit.plan-surface`: a node for the side column, or null. The column shows only while a panel has something:

```js
Kit.planSurface.panel({ name: 'inspector', show(c) {} });   // c is the tool context; c.tool is the current tool's name
```

A type may carry flags other kits read. `bounds: true` (the wall has it) says the element is an edge of a room. `opening: {sill, head}` (door, window) says how it cuts the wall it sits on. A prop spec may carry `label`, `options` (for `choice` and `color`), `min`, `max` and `hidden`; the inspector builds its form from them.

Mounts:

```js
const plan = await Kit.plan.open({ col, planId, names });  // -> {doc, levels, underlays, els, problems, list, seg, apply, undo, redo, on(fn) -> off, canWrite}
Kit.planSurface.mount(box, { plan, levelId, tools: ['select', 'wall', 'door', 'window', 'stair', 'furniture', 'label', 'dimension', 'measure', 'calibrate', 'square', 'trace', 'export'], assets });
Kit.planAreas.mount(tableBox, { plan });                 // every level's rooms in m² and sq ft, with totals
Kit.planAreas.rooms(plan, levelId);                      // -> [{name, area, gross, pts, at, floor, color}], mm²
Kit.plan3d.mount(box3d, { plan });                       // layout.viewer3d must be loaded; follows the plan
Kit.plan3d.solids(plan);                                 // -> [solid + {levelId, base, el}], no three.js
Kit.planExport.svg(plan, levelId);                       // -> a standalone SVG in mm, or null; .png() -> Blob; .data() -> JSON; .ops(plan, data) -> an import
```

## Flows

There are two ways in from a photo. The kit's own is Trace, below. The other needs no tool at all: a session agent reads the photo and writes the same docs, because the db is the interface. That second way, from a photo to an editable level:

```mermaid
sequenceDiagram
  actor U as Person
  participant S as kit.plan-surface
  participant A as assets
  participant D as db
  participant G as Agent (ArtifactData)
  U->>S: drop the photo
  S->>A: upload(blob)
  A-->>S: {id, url}
  S->>D: set planUnderlays (asset, w, h, H = 10 mm per px)
  U->>S: calibrate: two points and a length
  S->>D: update planUnderlays.H
  U->>G: "trace this level"
  G->>D: read planUnderlays (asset, H)
  G->>A: read the image by asset id
  G->>D: batch set planEls (walls in mm)
  D-->>S: snapshot
  S-->>U: walls over the photo
  U->>S: drag the ones that are off
  S->>D: update planEls
```

The agent reads the photo in pixels and converts with `H`, so what it writes is already millimetres. A house of about 60 walls is two ArtifactData batches (50 writes each). The person drawing the walls with the wall tool is the same flow without the agent.

Trace, as built (`kit.plan-trace`): the person adds the photo and presses Trace; the kit does the rest.

```mermaid
sequenceDiagram
  actor U as Person
  participant S as kit.plan-surface
  participant T as kit.plan-trace
  participant C as Claude (sample, images)
  participant P as kit.plan
  U->>S: Add photo, then Trace
  S->>T: run(c)
  T->>S: image(underlay)
  T->>C: the photo and the prompt
  C-->>T: {dimensions, walls, labels}, coordinates 0 to 1000
  T->>T: snap: the answer is fitted to the print's ink, each wall onto its printed line
  T->>T: build: scale per axis, square, weld, grid, drop bad entries
  loop once, then again on "Check again"
    T->>T: overlay: the photo with the built trace drawn on it, walls numbered
    T->>C: the photo, the drawn-on photo, the first answer, the review prompt
    C-->>T: the corrected answer, complete
    T->>T: snap and build again
    T->>S: preview over the photo, nothing written
    S-->>U: Keep, Check again or Discard
  end
  T->>P: on Keep: apply([earlier trace removed, underlay H, walls, labels]), one undo step
  P-->>S: redraw
  S-->>U: the plan over the photo, to correct by dragging
```

Placement comes from the print, not from the model (`Kit.planTrace.snap`). A model reads what a plan shows but places it a few percent off: on the owner's photo the first live trace, measured against the print, was shrunk about 4 % toward the image's top-left corner, walls and dimension ends alike, so the lines sat off the print while the millimetres were only about 1 % out; the second live trace, after its check pass, looked off the same way in the owner's screenshot. So before `build`:

1. The photo becomes an ink mask: a pixel darker than the paper round it.
2. One stretch and shift per axis is searched (within 6 % and 4 % of the image) for the placement that lays the most wall length on ink. The answer as given wins unless another covers clearly more.
3. Each wall moves up to 1.2 % of the image onto the middle of its own printed line or pair of lines, with a small tilt allowed for a slanted photo. The width of that pair is the wall's thickness. A wall with no ink under it stays put.
4. An end that lay on another wall's line goes to where the two moved lines cross.
5. Doors, windows, stairs, names and furniture ride the stretch and shift the walls ended up with; each dimension end then moves to the line that crosses it, since those two ends set every length.

The status line says how many walls were put on the print.

The second pass exists because a model placing coordinates on a photo cannot see where they land. The first live trace of a real photo (2026-11-30) showed it: the lines sat a little inside the printed walls all round and the outer wall was missing at one end, and nothing told the model. Now it is shown its own lines on the photo and asked to correct them before a person is asked anything. If that call fails, the first reading is offered and the status line says so. Discard writes nothing. A level traced before has that trace (elements with `props.from: "trace"`, and anything since hosted on its walls) removed in the same step as the new one is written, because a new trace sets the photo's scale and the old elements would no longer lie on it.

The answer Claude is asked for, and `build` accepts. Coordinates run 0 to 1000 across the image, so a resize on the way changes nothing:

```json
{ "dimensions": [{ "mm": 12500, "a": [169, 28], "b": [713, 36] }],
  "walls": [{ "a": [172, 180], "b": [172, 830], "t": 7 }],
  "doors": [{ "p": [520, 260], "w": 50 }],
  "windows": [{ "p": [480, 125], "w": 110 }],
  "stairs": [{ "a": [310, 500], "b": [425, 625], "steps": 12 }],
  "labels": [{ "text": "LIVING", "p": [552, 472] }] }
```

A door or window lands on the nearest traced wall within 400 mm, centred on its point; one with no wall near it is dropped.

## Rooms and areas

`kit.plan-areas` stores nothing. On every change it rebuilds the rooms from the elements whose type has `bounds: true`:

```mermaid
flowchart LR
  W["walls of a level"] --> C["cut where they cross or touch<br/>within 80 mm"]
  C --> G["graph: nodes and edges"]
  G --> F["walk the faces"]
  F --> O["drop the outside<br/>of each connected group"]
  O --> R["rooms: outline, gross area"]
  L["label elements"] -->|inside a room| R
  R --> N["area inside the walls:<br/>gross less half a thickness along the outline"]
  N --> V1["Areas layer on the plan"]
  N --> V2["table: m² and sq ft, total per level"]
```

- **Area** is inside the walls and approximate: the gross area to the centrelines, less half of each wall's thickness along the outline. Corners are counted once too often, so it reads slightly under.
- **A room needs closing walls.** A porch or patio with an open side is not a room until a wall, even a thin one, closes it. Trace is told to run walls through door and window openings for this reason.
- **Names** come from `label` elements inside the room; several are joined, so an open-plan space reads "DINING / LIVING".
- **Lengths** is a second layer: each wall's length written along it, off until switched on.
- **Units** are the plan's (`m`, `mm`, `ft-in`), set from the bar and kept in the plan doc; the table always shows both m² and sq ft.

Write path, the same for every tool, undo and import:

```mermaid
flowchart LR
  T["tool, undo, import"] -->|ops| A["Kit.plan.apply"]
  A --> C{"checks"}
  C -->|refused| R["typed code, nothing written"]
  C -->|sound| L["local patch"]
  L --> V["views redraw"]
  L --> W["db put, upd, del<br/>one queue per doc"]
  W --> N["snapshot to every open page"]
  X["agent: ArtifactData"] --> N
  N --> V
```

## Furniture, inspector and 3D

**Furniture** is one element type and data. An item is a catalogue row; how a kind of item looks, in 2D and in 3D, is its form. 38 items in 7 groups and 12 forms come with the kit; a page adds its own with `Kit.planFurnish.item` and `Kit.planFurnish.form`. An element whose item the page does not know is still drawn, as a box of its size.

```json
{ "type": "furniture", "levelId": "l0", "geom": { "kind": "point", "p": [7000, 3000], "rot": 90, "size": [1800, 2050] },
  "props": { "item": "bed-king", "name": "", "h": null, "color": "" }, "host": null, "z": 1 }
```

**A room's finish** is a prop of the label that names it (`props.floor`: wood, tile, stone, carpet, concrete). `kit.plan-areas` adds that prop to the label type, tints the room with it and returns it from `rooms()`.

**The inspector** knows no type either. Its form is the element's geometry (a segment's length, a hosted element's width and position, a point's size and turn, a polygon's area) and then the props its type declares. Each committed field is one `apply`, so one undo step.

**3D** is a reader. Each type says what it is in 3D as plain boxes and slabs in millimetres; `kit.plan-3d` collects them, and only its `mount` touches three.js.

```json
{ "at": [5000, 0], "size": [8200, 150], "rot": 0, "z": 0, "h": 2700, "color": "#e9e5dc", "part": "walls" }
```

A solid is a box (or a cylinder), a slab over an outline (`pts`), or a list of triangles (`tris`, for a pitched roof). `Kit.plan3d.obj(plan)` writes the same list as an OBJ file.

```mermaid
flowchart LR
  E["planEls of every level"] --> X["each type's extrude(el, x)<br/>x: level height, host, guests"]
  R["Kit.planAreas.rooms"] --> SL["one slab per closed room, in its finish"]
  X --> SO["Kit.plan3d.solids<br/>plain data, mm"]
  SL --> SO
  SO --> M["Kit.plan3d.mount<br/>meshes, scaled to fit, one group per level"]
  M --> V["layout.viewer3d<br/>orbit, lift levels apart, switch parts"]
  PL["plan.on"] -.->|rebuild| M
```

A wall is cut around what sits on it: full height between openings, a sill under and a head over each, from the guest type's `opening`. A level stands at its `elevation`, or on the level below when it has none.

## Dimension lines, export and import

A **dimension** is an element like any other (`{type: "dimension", geom: {kind: "segment", a, b}, props: {text}}`): it reads its own length in the plan's units unless `text` is set, and it is in the drawing an export makes.

**Export** reads; **import** writes through `apply`, so it is checked and is one undo step.

```json
{ "schema": "plan-export/1", "plan": { "schema": "plan/1", "display": "m" },
  "levels": [["l0", { "name": "Ground floor", "height": 3000 }]],
  "els": [["w1", { "levelId": "l0", "type": "wall", "geom": { "kind": "segment", "a": [0, 0], "b": [4000, 0] }, "props": { "thickness": 150 } }]] }
```

The SVG is drawn by each type's own `draw2d` and the surface's layers inside a hidden surface, then every node's computed paint is written into it, so the file needs no stylesheet and a new type exports without a line of export code. Photos are not exported: they are assets of the page that holds them. A doc that failed the checks is left out. An import makes new levels and new ids and keeps each door on its wall.

## Calibration

Generic, two levels:

- **Trace does it from the photo.** It reads the printed dimensions and takes mm per pixel from the longest one across and the longest one down, each on its own axis, so a sheet photographed at a slant is corrected along both. No clicking.
- **Two points and a length**, by hand with the Calibrate tool, gives scale and rotation. The printed overall dimension of a plan is such a pair.
- **Four corners of a rectangle of known size** gives a homography that also removes the perspective of a photographed sheet. Built: the Square up tool takes four clicks round the rectangle and its width and height; `Kit.plan.geo.H.fit4` solves it. The surface draws the underlay as an HTML image under the SVG with a CSS `matrix3d`, because an SVG transform is affine only.

Two dimension lines are two separate segments, not the corners of one rectangle: they give scale on each axis and no perspective fix.

## Slices

| Slice | Adds | Touches the core? |
|---|---|---|
| 1, built | `kit.plan`, `kit.plan-surface` (select, calibrate, measure, underlay, snap to end, axis and grid), `kit.plan-building` with `wall` | builds it |
| 2, built | `door`, `window`, `stair` types and their tools, the Name tool for `label`, four-corner calibration (Square up) | no: registrations. Hosted elements needed two surface behaviours: they slide along their host, and they are deleted with it |
| 3, built | `kit.plan-areas`: rooms found from the wall graph, areas, wall lengths and a table. Derived, never stored | one addition: the layer registry |
| 4, built | `kit.plan-3d`: walks levels, collects each type's `extrude` solids, shows them in `layout.viewer3d` | no: a reader. `extrude` returns data, not three.js objects |
| 5, built | `kit.plan-furnish`: the `furniture` type, items and forms, a palette tool, the same in 3D. R turns a selected point element | one addition: the panel registry (the side column) |
| 7, built | `kit.plan-inspector`: edits any selected element from its geometry and its type's props. Floor finishes in `kit.plan-areas` | no: a panel |
| 8, built | `kit.plan-export` (SVG, PNG, JSON, import), the `dimension` type and tool, furniture read by the trace where `kit.plan-furnish` is loaded | one addition: `draw2d` gets the plan's units |
| 9, built | `roof` (a roof, deck or slab: a polygon with a thickness, a lift and a pitch; above 0 a gable or a hip stands on the plate) with its tool, and a wall's `finish` (plaster, brick, concrete, wood, stone, glass), both seen in 3D; roofs have their own switch there, off at first | one addition: a type with `outline: true` is picked by its edge only |
| 10, built | The model as a Wavefront OBJ (`Kit.plan3d.obj`, metres, y up), offered by Export. The downloads capability takes no 3D format, so there it is saved as `.obj.txt`. A solid may now be a list of triangles | no |
| later | Layered walls | not known to need any |
| 6, built with slice 1 | `kit.plan-trace`: the Trace button sends the photo to Claude (`sample` with images) and turns its answer into the plan. Needed one generic addition to the surface: a tool with `run` is an action. Brought the `label` type forward from slice 2 for the room names | one addition: action tools |

Slice one is done when, on a scratch artifact with a photographed plan that prints two dimensions:

1. the photo uploads and shows as an underlay that survives a reload;
2. calibrating on one printed dimension makes the measure tool read the other within 2 %;
3. a wall drawn by a person and a wall written by an agent through ArtifactData both appear on a second open page without a reload;
4. undo and redo restore a moved wall;
5. an element of an unregistered type shows as a placeholder and is unchanged in the db after other edits;
6. `adp_catalog.py` passes for the entries;
7. Trace on that photo gives a plan whose walls sit on the photo's walls closely enough to correct by dragging.

Where each stands (2026-11-30):

| # | Evidence | Kind |
|---|---|---|
| 1 | On the published page the owner added a photo: the underlay doc holds an assets id and the photo's size. On the emulator an underlay survived a reload | done, live (read from the db) |
| 2 | Two clicks a known number of px apart, typed as a length, gave exactly that length per px, and a second span then measured to match. Not yet done on the real ends of both printed lines | partial |
| 3 | A wall written from outside the page appeared without a reload, on one open page, on the emulator | partial |
| 4 | A dragged wall end was undone and redone, read back from the emulator's db | done, emulator |
| 5 | An element of type `spaceship` drew as a placeholder and kept its props; a malformed one was left out | done, emulator |
| 6 | `adp_catalog.py` passes, 149 entries; `tools/roundtrip.py` passes; `tests/test_plan_kit.py` passes | done |
| 7 | The whole Trace path ran on the emulator with a stand-in answer in Claude's place: 6 walls, 2 doors, 1 window, 1 stair and 3 names landed on the photo. With Claude, on the published page, the first version traced a first-floor photo: every wall orthogonal and every room name found, with the scale read from both printed dimensions (the two axes agreed within 3 %). Seen on the published page, the traced walls lie on the photo's walls by eye and every closed room carries its area; no distance between them was measured. The owner then ran Trace as built at version 10 on that photo: 32 walls, 10 doors, 5 windows, 1 stair and 10 names were written (read back from the db). It landed on top of the plan already there and moved the photo's scale, so two plans overlapped; drawn on the photo by `overlay`, the new lines sat inside the printed walls and the outer wall was short at one end. No furniture was traced | partial, live |
| rooms | On the stand-in plan the table listed its two named rooms in m² and sq ft with a total, with the areas drawn in the rooms and wall lengths along the walls. A test checks a 10 × 6 m box split in two: 24 and 36 m² gross | done, emulator |
| inspector | Selecting a door showed Width, From wall start and Swing; a table's width typed as 1400 and its colour set to blue were written and redrawn. A wall showed Length, Thickness and Height; 200 and 3000 typed were written (the far end moved along the wall). A door's position typed past its wall was refused with the allowed range | done, emulator |
| furniture | The palette listed 38 items; a bed, a sofa, a table and a toilet were placed by click; R turned the last one to 90 (read from the db). A sofa turned a quarter was missed by a click along its old long side and taken by one along its new long side | done, emulator |
| finishes | A label's `floor` set to wood tinted its room on the plan | done, emulator |
| 3D | The stand-in plan stood up: 6 walls with a door opening and a window pane, a stair of steps, 4 pieces of furniture, 2 room slabs; readouts for rooms and floor area. A test checks the solids: a wall cut in three by a door, a turned bed's headboard, a slab per room. A wall written from outside appeared in the open view (6 walls became 7); a second level of four walls stood 3300 mm up and lifted with the slider. On the published page the real traced plan stood up: every wall, a slab per closed room, the readouts and the rooms table under it | done, emulator and live (view only) |
| dimension | Two clicks left a dimension element that read 10.60 m on the plan | done, emulator |
| square up | Four clicks and "4 m x 3 m" replaced the underlay's H with a homography (its bottom row no longer 0, 0, 1). A test squares a slanted quadrilateral to 4000 × 3000 exactly. Not tried on a real slanted photo | partial, emulator |
| trace, furniture | A test builds a traced bed in mm, turned to the nearest 15 degrees, and drops an item the catalogue does not know. Not run with Claude | unit only |
| export | The SVG had no class or vector-effect left, and drew as a PNG with walls, openings, furniture in colour, a tinted room, areas and the dimension line. A test imports an export back as new levels with the door on its new wall. The download prompt itself was not exercised (the emulator has no downloads capability) | partial, emulator |
| live editing | On a private test page (its own db, a throwaway two-room plan written through ArtifactData, which the page drew without a reload), with real clicks: a sofa placed and turned with R, a bed placed, selected and narrowed to 1400 in the inspector, a dimension line reading 4.95 m, a roof whose corners snapped to the wall ends, the room tinted by its finish, all read back from the db. The 3D view showed walls, the window, the door, both pieces and, switched on, the roof. Drawing (SVG) raised the save prompt with the file's name and size; it was cancelled and the status line said so | done, live |
| live, round two | On the same test page: a stair drawn with two clicks; a sheet drawn slanted (a quadrilateral marked 5 m x 4 m) squared up by four clicks and the typed size, after which it drew as a true rectangle; in 3D a 30 degree gable roof, the stair, and a second level with a brick and a glass wall lifted above the first. The level picker was a native list the test browser could not operate; levels are now buttons on the bar (a list only past six), and pressing First floor switched and refitted the view. This pass found that the size field did not take the focus after the last click; fixed | done, live |
| OBJ | three.js's OBJLoader parsed the emulator plan's model: 22 objects, 656 triangles, no bad number, and the same height as the solids (floor slabs at -0.1 m, top at 6 m). A test checks an object per element and metres with y up. Apple's ModelIO (the reader behind Preview and Quick Look) loaded a model with a hipped roof written by the kit in node: 226 vertices, 9.15 × 4.63 × 6.15 m as drawn, and SceneKit rendered it. Writing that model, a stair given a segment was accepted and drew nothing; a known type with the wrong kind of geometry is now refused | done, parsed twice |
| trace, as an agent | The session's Claude was shown a drawn test plan (two rooms, a door, two windows, a stair, a bed, a sofa, two printed dimensions) and answered `Kit.planTrace.prompt` by eye. `build` gave the 9000 × 6000 outline and the dividing wall exactly, the door within 15 mm, the windows within 25 mm, and both pieces within 50 mm of the drawing. Written to the test page, it drew over the drawing with its rooms' areas and stood in 3D. The model had drawn the plan it then read, so this shows the prompt, the payload and the build, not how well a real photo is read; the page's own call (the sample capability) was not used | done, agent path |
| hip | On the test page a roof's form was set to hip through the db: the 3D view showed four slopes meeting at a short ridge. A test checks the ridge stops half the span short of each end. The form was not changed through the inspector's list | done, live (test page) |
| published, version 7 | After the publish that carried the hip roofs and level buttons, the published plan showed its level as a button, its rooms' areas over the photo, and stood in 3D (46 walls, 10 rooms). View only; nothing written. Version 8 (the geometry check) drew the same plan | done, live |
| trace, second pass | Built after that run. A test drives the button with stand-ins for Claude and the picture: the second call carries the photo and the drawn-on photo, Check again calls once more, Discard writes nothing, Keep writes, a later trace replaces the earlier one, and a failed check offers the first reading. On the emulator, with the real photo and a stand-in answer: the picture was made (the photo with numbered red walls; the faults above are plain in it), the preview drew over the photo, the db stayed unchanged through Check again, and Keep replaced 13 traced elements with 34. With the owner's 114 stacked elements loaded there, the plan went faint under the red preview and Discard left the db as it was. Claude's own second call has not run | unit and emulator |
| trace, on the print | A test snaps a trace of a printed box, shrunk 4 %, back onto the middle of its double lines with their thickness, a name riding along. On the emulator, with the owner's photo and the first live trace (its dimension ends rebuilt from the stored scale, their height on the sheet assumed): all 32 walls moved onto the printed walls, seen at 1:1; doors and windows stayed on them; both dimension ends landed within 1 px of the printed extension lines by eye, giving a scale within 0.2 % of one measured by hand on the photo. Then through the Trace button there, with a stand-in answer and the real fit: the status line read 32 of 32 walls put on the printed lines, the preview lay on the photo, and Keep replaced the 114 stacked elements with 57; the table listed ten closed rooms and no slivers. Not run with Claude's own answer | unit and emulator |
| tool rail | The bar was fourteen equal buttons wrapping onto two rows. Now levels are tabs in a slim top bar with layers, units, undo and zoom, and the tools sit in a rail down the side under Draw, Measure, Photo and File, each with its key. Seen on the emulator at 1280 px, dark and light, and with the surface 500 px wide (the rail lies flat and scrolls; the Export panel's buttons keep their outline). On the published page, version 12, the bar and rail drew over the real plan with Add photo in the Photo group; view only | done, live |
| two photos | A level draws every photo it has; Calibrate and Square up act on the photo under the first click (the first photo when none is). On the test page a level with two photos was calibrated by two clicks on the second: it resized, the first stayed; Square up then made its slanted rectangle a true 5 m by 4 m, again leaving the first. Trace reads the photo in the middle of the view (source only: running it needs the consent prompt) | done, live (test page) |

Tests follow the repo rule: no more test lines than code lines, and the catalog's existing preview and sample harness before any new one.

## Open questions

| # | Question | Proposed | Decided |
|---|---|---|---|
| Q1 | Base catalog or extras? | Base catalog, group `Plan kit`, because extras cannot be updated | yes, 2026-11-30 |
| Q2 | Three entries in slice one, or one? | Three: the split between core, surface and building types is the extension seam; one entry would let wall code leak into the core | yes, 2026-11-30 |
| Q3 | Who may trace: the session agent only (slice one), or also the page (`sample`, slice 6)? | Session agent first: no extra capability, no consent prompt | reversed by the owner, 2026-11-30: the kit traces, through the page. `Kit.planTrace.ask` is the plug for any other agent |
| Q4 | Wall corners: stroked centrelines with joins as a draw concern, or stored join geometry? | Stroked centrelines; nothing about joins is stored | yes, 2026-11-30 |
| Q5 | Accuracy of an assisted trace from a phone photo | Unknown until slice one runs on the two test plans; guess 100 to 200 mm | open: as the model places it, a few percent of the image (see Trace). After the fit to the print, on one photo on the emulator: walls on their printed lines, scale within 0.2 %. Not yet seen with Claude's own answer |
| Q6 | Should a trace be written as soon as Claude answers? | Yes, with Undo | no, the owner, 2026-11-30: the model looks at the photo and its proposal together before it is done, and the person accepts or rejects a preview |
| Q7 | The surface's bar | One wrapping row of buttons | redesigned at the owner's request, 2026-11-30: top bar and grouped tool rail |

The test plans are private photos and stay out of the repository.
