# Plan kits: design

Status: five kits are built (`catalog/kit/plan/`, 2026-11-30): the model, the surface, the building types (wall, door, window, stair), the trace, and rooms with areas. All were run on the local emulator. The first version of the trace (walls and names) also ran with Claude on a published page; doors, windows, stairs and rooms have run on the emulator only. 3D and furnishing are design only.

A family of catalog kits for scaled plans: take a floorplan photo, make it a record people and agents edit, measure it, and later show it in 3D and furnish it. A floorplan is the first use; the core knows nothing about houses.

## Criteria

| # | Criterion | Source |
|---|---|---|
| C1 | A received floorplan becomes computerised and editable | request, 2026-11-29 |
| C2 | Measurement | request |
| C3 | Building, decorating and 2D to 3D are reachable | request |
| C4 | Generic, dynamic, flexible: not one house, not only houses | owner's steering |
| C5 | YAGNI: build the first slice only | owner's steering |
| C6 | Later slices extend, nothing is rebuilt | owner's steering |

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
  subgraph later["Later slices: each is a registration or a reader"]
    T3["kit.plan-3d<br/>adapter to layout.viewer3d"]
    FU["kit.plan-furnish<br/>item types and a picker"]
  end
  subgraph s1["Built"]
    P["kit.plan<br/>model, ops, history, type registry, geometry, units<br/>no DOM"]
    S["kit.plan-surface<br/>world-to-screen, pan, zoom, underlay, snap<br/>registries: tools and layers; tools: select, calibrate, measure; type: label"]
    B["kit.plan-building<br/>types and tools: wall, door, window, stair"]
    AR["kit.plan-areas<br/>rooms from the wall graph, areas, wall lengths, table<br/>derived, nothing stored"]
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
  TR --> P
  TR --> S
  TR --> B
  TR --> CL
```

The fixed core is small: `kit.plan` owns the record and the only write path; `kit.plan-surface` owns the screen. Neither names a wall. Everything a house needs arrives through two registries.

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

A patch names only what changes; the rest of `geom` stays. `apply` checks every op before writing any. Refusal codes: `BAD_OP`, `BAD_GEOM`, `MISSING_HOST`, `UNKNOWN_LEVEL`, `NEWER_SCHEMA`, `READ_ONLY`. An unknown `type` is not refused: it is kept and drawn from its `geom` as a dashed placeholder, so a page with fewer kits never damages a record made with more.

## Registries

Element type, in `kit.plan`. The same name replaces; the value returned is frozen:

```js
Kit.plan.type({
  name: 'wall', v: 1, label: 'Wall', geom: 'segment',
  props: { thickness: { type: 'length', default: 150 }, height: { type: 'length', default: null } },
  draw2d(el, d) {},            // -> SVG node; d {svg(tag, attrs, kids), px(n) -> mm under n screen px, seg, selected}; colours come from CSS
  extrude(el, ctx) {},         // optional -> three.js object; ctx {THREE, mat, level}; read only by kit.plan-3d
  migrate(el, fromV) {}        // optional -> el at the current v
});
```

Tool, in `kit.plan-surface`:

```js
Kit.planSurface.tool({
  name: 'wall', label: 'Wall', key: 'W', icon,
  down(e, ctx) {}, move(e, ctx) {}, up(e, ctx) {}, cancel(ctx) {}
  // c {plan, levelId, s, world(e) -> [x, y] mm, snap(p, {from, skip}) -> p, px, svg, preview(node), ghost(map), apply(ops),
  //    hit(p), selection(), select(ids), underlay(), ask(label, value), status(text), display()}
});
```

Layer, in `kit.plan-surface`: something drawn over the elements from the plan as it is now. Each gets a toggle on the bar:

```js
Kit.planSurface.layer({ name: 'areas', label: 'Areas', on: true, draw(c) {} });   // -> SVG node or null, on every repaint
```

A type may carry flags other kits read. `bounds: true` (the wall has it) says the element is an edge of a room.

Mounts:

```js
const plan = await Kit.plan.open({ col, planId, names });  // -> {doc, levels, underlays, els, problems, list, seg, apply, undo, redo, on(fn) -> off, canWrite}
Kit.planSurface.mount(box, { plan, levelId, tools: ['select', 'wall', 'door', 'window', 'stair', 'measure', 'calibrate', 'trace'], assets });
Kit.planAreas.mount(tableBox, { plan });                 // every level's rooms in m² and sq ft, with totals
Kit.planAreas.rooms(plan, levelId);                      // -> [{name, area, gross, pts, at}], mm²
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
  T->>T: build: scale per axis, square, weld, grid, drop bad entries
  T->>P: apply([underlay H, walls, labels]), one undo step
  P-->>S: redraw
  S-->>U: the plan over the photo, to correct by dragging
```

The answer Claude is asked for, and `build` accepts. Coordinates run 0 to 1000 across the image, so a resize on the way changes nothing:

```json
{ "dimensions": [{ "mm": 10716, "a": [169, 28], "b": [713, 36] }],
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

## Calibration

Generic, two levels:

- **Trace does it from the photo.** It reads the printed dimensions and takes mm per pixel from the longest one across and the longest one down, each on its own axis, so a sheet photographed at a slant is corrected along both. No clicking.
- **Two points and a length**, by hand with the Calibrate tool, gives scale and rotation. The printed overall dimension of a plan is such a pair.
- **Four corners of a rectangle of known size** gives a homography that also removes the perspective of a photographed sheet. Later slice; `H` already holds it. The surface draws the underlay as an HTML image under the SVG with a CSS `matrix3d`, because an SVG transform is affine only.

Two dimension lines are two separate segments, not the corners of one rectangle: they give scale on each axis and no perspective fix.

## Slices

| Slice | Adds | Touches the core? |
|---|---|---|
| 1, built | `kit.plan`, `kit.plan-surface` (select, calibrate, measure, underlay, snap to end, axis and grid), `kit.plan-building` with `wall` | builds it |
| 2, built except two items | `door`, `window`, `stair` types and their tools. Still to do: a tool for `label` (the type is built), four-corner calibration | no: registrations. Hosted elements needed two surface behaviours: they slide along their host, and they are deleted with it |
| 3, built | `kit.plan-areas`: rooms found from the wall graph, areas, wall lengths and a table. Derived, never stored | one addition: the layer registry |
| 4 | `kit.plan-3d`: walks levels and calls each type's `extrude`, returns `layout.viewer3d`'s `model` | no: a reader |
| 5 | `kit.plan-furnish`: item types (`point` with `size`), a picker, and the same in 3D | no: registrations |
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
| 2 | Two clicks 489 px apart typed as 10716 gave 21.914 mm per px, and 1000 px then measured 21.90 m. Not yet done on the real ends of both printed lines | partial |
| 3 | A wall written from outside the page appeared without a reload, on one open page, on the emulator | partial |
| 4 | A dragged wall end was undone and redone, read back from the emulator's db | done, emulator |
| 5 | An element of type `spaceship` drew as a placeholder and kept its props; a malformed one was left out | done, emulator |
| 6 | `adp_catalog.py` passes, 144 entries; `tools/roundtrip.py` passes; `tests/test_plan_kit.py` passes | done |
| 7 | The whole Trace path ran on the emulator with a stand-in answer in Claude's place: 6 walls, 2 doors, 1 window, 1 stair and 3 names landed on the photo. With Claude, on the published page, the first version traced a first-floor photo: 46 walls, all orthogonal, and all 10 room names, with the scale read from both printed dimensions (19.50 and 19.99 mm per px). How closely the walls sit on the photo was not inspected, and doors, windows and stairs have not been traced by Claude yet | partial, live (read from the db) |
| rooms | On that traced plan the table read BATH 5 4.49 m² (48.4 sq ft) and GUEST ROOM 19.60 m² (211.0 sq ft), with the areas drawn in the rooms and wall lengths along the walls. A test checks a 10 × 6 m box split in two: 24 and 36 m² gross | done, emulator |

Tests follow the repo rule: no more test lines than code lines, and the catalog's existing preview and sample harness before any new one.

## Open questions

| # | Question | Proposed | Decided |
|---|---|---|---|
| Q1 | Base catalog or extras? | Base catalog, group `Plan kit`, because extras cannot be updated | yes, 2026-11-30 |
| Q2 | Three entries in slice one, or one? | Three: the split between core, surface and building types is the extension seam; one entry would let wall code leak into the core | yes, 2026-11-30 |
| Q3 | Who may trace: the session agent only (slice one), or also the page (`sample`, slice 6)? | Session agent first: no extra capability, no consent prompt | reversed by the owner, 2026-11-30: the kit traces, through the page. `Kit.planTrace.ask` is the plug for any other agent |
| Q4 | Wall corners: stroked centrelines with joins as a draw concern, or stored join geometry? | Stroked centrelines; nothing about joins is stored | yes, 2026-11-30 |
| Q5 | Accuracy of an assisted trace from a phone photo | Unknown until slice one runs on the two test plans; guess 100 to 200 mm | open |

The test plans are private photos and stay out of the repository.
