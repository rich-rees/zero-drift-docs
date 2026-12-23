(() => {
  const bundle = window.BUNDLE;
  // Every dictionary keyed by a source-derived string (node ids, types, ADR
  // numbers, tags) is prototype-free: a map file with `type: __proto__` or
  // `constructor` must index a slot, not Object.prototype (CR-010).
  const dict = () => Object.create(null);
  const nodeIndex = dict();
  for (const n of bundle.nodes) nodeIndex[n.data.id] = n.data;

  // Friendly display names, derived from the concept-id slug (endpoints carry
  // methods+path as their title — precise, but noise on a map). The full
  // technical title stays in the tooltip and detail header. Acronym = initials,
  // shown inside the circle in the lanes view.
  const isLightHex = (hex) => {
    const v = parseInt(hex.slice(1), 16);
    const r = v >> 16, g = (v >> 8) & 255, b = v & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b > 150;
  };
  // Module titles are full repo paths — captions show the basename (or the
  // last two segments where basenames collide, e.g. bank/BankTable.tsx); the
  // full path stays in the tooltip, detail header and resource link.
  const baseCounts = dict();
  for (const n of bundle.nodes) {
    if (n.data.type !== "Module") continue;
    const b = n.data.label.split("/").pop();
    baseCounts[b] = (baseCounts[b] || 0) + 1;
  }
  // Endpoint labels are URL paths ("/api/journeys/[id]") — humanize them for
  // the map, dropping whatever leading segments EVERY endpoint shares (an
  // "/api", a "/v1", nothing at all) rather than keying on any
  // one framework's convention; the exact path stays in the tooltip. The
  // shared prefix never eats a route whole: at least one segment of the
  // shortest route stays, so "/jobs" + "/jobs/{id}" caption as "Jobs" and
  // "Jobs {id}", not "Jobs" and "{id}" (CR-004; same rule as the renderer).
  const routeSegs = bundle.nodes.filter((n) => n.data.type === "API Endpoint")
    .map((n) => n.data.label.split("/").filter(Boolean));
  let commonRoute = routeSegs.length ? [...routeSegs[0]] : [];
  for (const segs of routeSegs) {
    let i = 0;
    while (i < commonRoute.length && i < segs.length && commonRoute[i] === segs[i]) i++;
    commonRoute = commonRoute.slice(0, i);
  }
  const shortest = Math.min(...routeSegs.map((s) => s.length), Infinity);
  if (commonRoute.length >= shortest) commonRoute = commonRoute.slice(0, Math.max(0, shortest - 1));
  for (const n of bundle.nodes) {
    const d = n.data;
    if (d.type === "API Endpoint") {
      const segs = d.label.split("/").filter(Boolean);
      const own = segs.length > commonRoute.length ? segs.slice(commonRoute.length) : segs.slice(-1);
      d.display = own
        .map((w) => (/^[\[{].*[\]}]$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
    } else if (d.type === "Module") {
      const segs = d.label.split("/");
      d.display = segs.slice(baseCounts[segs[segs.length - 1]] > 1 ? -2 : -1).join("/");
    } else {
      d.display = d.label;
    }
    // Acronym = initials of words AND path segments — "/" splits too, so
    // "/settings/environment" -> SE rather than falling into the raw-slice
    // fallback ("/SE") that path-shaped titles used to hit. The single-word
    // fallback slices the word, not the raw display, so "/bank" -> BAN.
    const words = d.display.replace(/[^A-Za-z0-9 _\-\[\]{}/]/g, "").split(/[\s_\-/]+/)
      .filter((w) => w && !/^[\[{]/.test(w)); // all dynamic segments ([id], {id}), not just [id]
    d.acr = (words.length >= 2 ? words.map((w) => w[0]).join("") : (words[0] || d.display).slice(0, 3))
      .toUpperCase().slice(0, 4);
  }

  // Backlinks reflect the full bundle truth (including edges the graph
  // suppresses as cross-cutting) — the detail panel never hides a relationship.
  const backlinks = dict();
  for (const e of bundle.edges) {
    const { source, target } = e.data;
    (backlinks[target] ||= []).push(source);
  }

  // ---------- derived facts ----------
  // Lanes dispatch on display TYPE (node ids are bundle paths and carry no
  // architecture meaning of their own).
  // Functions sit in their own band beneath Tables: sharing a lane
  // put a trigger function *next to* its tables, collapsing the join edges
  // into invisible sub-node-width stubs. Storage buckets stay with Tables.
  // UI Components get a band of their own (they are many); Background Tasks share the
  // API band (they are few and sit at the same depth); External Services
  // stay on the rail, since their edges come from several bands (ZDD 2.1).
  // Data Access (decision 0037) sits between the API and the tables it
  // reaches: route -> repository function -> table reads top to bottom. An
  // empty lane takes no space, so a map with none looks as it always did.
  const LANE_BY_TYPE = {
    "UI Surface": 0, "UI Component": 1, "Feature": 2, "API Endpoint": 3, "Background Task": 3,
    "Data Access": 4, "Table": 5, "Storage Bucket": 5, "Database Function": 6,
  };
  const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined); // CR-010: static tables, source keys
  const layerOf = (id) => own(LANE_BY_TYPE, nodeIndex[id]?.type) ?? "rail";

  // Auth mode is the deriver's facts.auth, carried on node data — mechanical
  // truth from the middleware matcher, never a hand-maintained list or a
  // prose parse.
  const authMode = dict();
  for (const n of bundle.nodes) {
    if (n.data.type === "API Endpoint") authMode[n.data.id] = n.data.auth || "session";
  }
  const AUTH_LABELS = {
    hmac: "HMAC-signed callback", "cron-secret": "CRON secret bearer",
    "session-in-handler": "in-handler session check",
    public: "NO auth guard",
  };

  // Cross-cutting concerns are attributes, not edges: an edge to the auth
  // feature/service from a plain session-auth endpoint is the norm (the
  // overwhelming majority) and carries no information as an arrow — it is
  // stated in the detail panel instead. Exceptions keep their edges.
  // Hubs come from zdd.config.json via the renderer.
  const AUTH_HUBS = new Set((bundle.viewer && bundle.viewer.authHubs) || []);
  const isSuppressed = (e) => {
    const { source, target } = e.data;
    const hub = AUTH_HUBS.has(source) ? source : AUTH_HUBS.has(target) ? target : null;
    if (!hub) return false;
    const other = hub === source ? target : source;
    return authMode[other] === "session";
  };
  const visEdges = bundle.edges.filter((e) => !isSuppressed(e));

  const degree = dict();
  for (const e of visEdges) {
    degree[e.data.source] = (degree[e.data.source] || 0) + 1;
    degree[e.data.target] = (degree[e.data.target] || 0) + 1;
  }
  const HUB_DEG = 20;
  // A UI component used by this many nodes or more is a hub at a lower bar:
  // a design-system primitive's thirty "used by" edges would be the hairball.
  // Its caption carries the count instead; the detail panel lists every user.
  const FAN_IN = Number((bundle.viewer && bundle.viewer.componentFanIn) || 8);
  const fanIn = dict();
  for (const e of visEdges) {
    const t = nodeIndex[e.data.target], s = nodeIndex[e.data.source];
    if (t && t.type === "UI Component" && e.data.verb === "uses") fanIn[t.id] = (fanIn[t.id] || 0) + 1;
    if (s && s.type === "UI Component" && e.data.verb === "usedBy") fanIn[s.id] = (fanIn[s.id] || 0) + 1;
  }
  const isHub = (id) => (degree[id] || 0) >= HUB_DEG || (nodeIndex[id]?.type === "UI Component" && (fanIn[id] || 0) >= FAN_IN);
  for (const n of bundle.nodes) if (n.data.type === "UI Component" && (fanIn[n.data.id] || 0) >= FAN_IN) n.data.display = `${n.data.display} · used by ${fanIn[n.data.id]}`;

  // Product areas, derived from concept tags (never a hand-maintained list).
  // Tags that describe properties rather than areas are excluded; areas with
  // fewer than 4 concepts fold into "Other".
  // Exclusions come from zdd.config.json (viewer.nonAreaTags) — property and
  // tech tags (a library's name used as a tag) must not surface as product
  // areas. With none configured, nothing is excluded: the viewer carries no
  // project's tags (decision 0036).
  const NON_AREA_TAGS = new Set(
    (bundle.viewer && bundle.viewer.nonAreaTags) || [],
  );
  const rawArea = (d) => {
    for (const t of d.tags || []) if (!NON_AREA_TAGS.has(t)) return t;
    return null;
  };
  const areaCounts = dict();
  for (const n of bundle.nodes) {
    const a = rawArea(n.data);
    if (a) areaCounts[a] = (areaCounts[a] || 0) + 1;
  }
  const MIN_AREA = 4;
  const titleCase = (s) => s.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const areaOf = (d) => {
    const a = rawArea(d);
    return a && areaCounts[a] >= MIN_AREA ? titleCase(a) : "Other";
  };
  const AREAS = [...new Set(bundle.nodes.map((n) => areaOf(n.data)))]
    .sort((a, b) => (a === "Other") - (b === "Other") || a.localeCompare(b));

  // ---------- theming ----------
  // Dark mode uses the dark-surface steps of the same hues, validated
  // all-pairs against #0f172a. Dark caps at 4 categorical slots, so Feature
  // folds to neutral there — its own lane/stack position carries identity.
  const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const DARK_NODE = {
    "#2a78d6": "#3987e5", "#e87ba4": "#d55181", "#eda100": "#c98500",
    "#4a3aa7": "#94a3b8", "#008300": "#008300",
    "#0d9488": "#14b8a6", "#b45309": "#d97706",
    "#9333ea": "#a855f7", "#475569": "#94a3b8",
  };
  const themedColor = (d) => (theme() === "dark" ? (own(DARK_NODE, d.color) || d.color) : d.color);
  const THEMES = {
    light: { ink: "#0f172a", halo: "#f8fafc", border: "#0f172a", authx: "#c98500",
             sel: "#f59e0b", edge: "#94a3b8", cross: "#475569", lit: "#1c5cab" },
    // Dark canvas is neutral black (#141414 panel) — halo must match it so
    // label backgrounds blend instead of leaving blue-slate boxes.
    dark:  { ink: "#e7e7e7", halo: "#141414", border: "#4a4a4a", authx: "#fab219",
             sel: "#f8fafc", edge: "#414141", cross: "#8f8f8f", lit: "#86b6ef" },
  };
  function makeStyle() {
    const T = THEMES[theme()];
    return [
      { selector: "node", style: {
          // Features are curated vertical slices, not components — the diamond
          // marks them as labels-of-slices in every view.
          shape: (ele) => (ele.data("type") === "Feature" ? "diamond" : "ellipse"),
          "background-color": (ele) => themedColor(ele.data()), label: "data(display)", color: T.ink,
          "font-size": 11, "text-valign": "bottom", "text-margin-y": 4, "text-wrap": "wrap",
          "text-max-width": 120, "text-background-color": T.halo,
          "text-background-opacity": 0.85, "text-background-padding": 2,
          width: "data(size)", height: "data(size)", "border-width": 1, "border-color": T.border } },
      { selector: "node.authx", style: { "border-width": 4, "border-color": T.authx } },
      { selector: "node.lbl", style: { "text-opacity": 1 } },
      { selector: "node.dim", style: { opacity: 0.15 } },
      { selector: "node:selected", style: { "border-width": 3, "border-color": T.sel } },
      { selector: "edge", style: {
          width: 1.2, "line-color": T.edge, "curve-style": "straight",
          "target-arrow-shape": "none", opacity: 0.12 } },
      // Typed edges (decision 0016): a subscription is dashed; a call or a
      // write points at what it reaches; a component-to-component edge is
      // recorded but hidden until a node is lit.
      { selector: "edge[verb = 'subscribes']", style: { "line-style": "dashed" } },
      { selector: "edge[verb = 'calls'], edge[verb = 'writes'], edge[verb = 'dependsOn']", style: { "target-arrow-shape": "triangle", "arrow-scale": 0.7 } },
      { selector: "edge.c2c", style: { opacity: 0 } },
      { selector: "edge.crossarea", style: { opacity: 0.3, "line-color": T.cross } },
      { selector: "edge.hubedge", style: { opacity: 0 } },
      { selector: "edge.lit", style: { opacity: 0.95, width: 1.6, "line-color": T.lit, "z-index": 9 } },
      { selector: "edge.offdim", style: { opacity: 0.02 } },
      { selector: "edge.dim", style: { opacity: 0.02 } },
    ];
  }

  let cy = null;
  const graphEl = document.getElementById("graph");
  const overlay = document.getElementById("overlay");
  const legendEl = document.getElementById("legend");
  const crumbsEl = document.getElementById("crumbs");
  const indexEl = document.getElementById("index-panel");
  let laneLabels = [];

  function addLaneLabel(text, x, y, pin) {
    const el = document.createElement("div");
    el.className = "lane-label";
    el.textContent = text;
    overlay.appendChild(el);
    laneLabels.push({ el, x, y, pin });
  }
  // In-circle acronyms are HTML overlay divs (cytoscape has one label slot,
  // which the short title uses). Each tracks its cytoscape node live, so they
  // survive drags and layout runs in every view.
  function addAcrs(fontBase = 15) {
    for (const n of cy.nodes()) {
      const d = n.data();
      const el = document.createElement("div");
      el.className = "node-acr";
      el.textContent = d.acr;
      el.style.color = isLightHex(themedColor(d)) ? "#0f172a" : "#ffffff";
      overlay.appendChild(el);
      laneLabels.push({ el, cynode: n, base: fontBase, acr: true });
    }
    cy.on("position", "node", () => positionLaneLabels());
    positionLaneLabels();
  }
  function positionLaneLabels() {
    if (!cy) return;
    const z = cy.zoom(), p = cy.pan();
    for (const item of laneLabels) {
      const { el, pin, acr } = item;
      let x = item.x, y = item.y;
      if (acr) {
        const mp = item.cynode.position();
        x = mp.x; y = mp.y;
        const px = item.base * z;
        el.style.visibility = px < 6 ? "hidden" : "visible";
        el.style.fontSize = Math.min(px, 26) + "px";
      }
      el.style.left = pin ? "12px" : (x * z + p.x) + "px";
      el.style.top = (y * z + p.y) + "px";
    }
  }

  const BASE_FONT = 11;
  const LABEL_ZOOM_MIN = 0.55;
  function makeCy(elements, opts = {}) {
    if (cy) cy.destroy();
    overlay.innerHTML = "";
    laneLabels = [];
    cy = cytoscape({
      container: graphEl, elements, style: makeStyle(),
      layout: { name: "preset" }, wheelSensitivity: 0.2,
      autoungrabify: opts.locked ?? true,
    });
    cy.minZoom(0.05);
    cy.maxZoom(5);
    for (const n of cy.nodes()) {
      const am = authMode[n.id()];
      if (am && am !== "session" && am !== "is-auth") n.addClass("authx");
    }
    // Labels hold constant screen size so zooming in separates them; below
    // LABEL_ZOOM_MIN they hide (hover/select reveals via .lbl).
    const refreshLabels = () => {
      const z = cy.zoom();
      cy.batch(() => {
        cy.nodes().style({
          "font-size": Math.max(0.5, Math.min(48, BASE_FONT / z)),
          "text-max-width": Math.max(70, 120 / z),
          "text-opacity": opts.alwaysLabel || z >= LABEL_ZOOM_MIN ? 1 : 0,
        });
        cy.edges().style({ width: Math.max(0.4, Math.min(1.6, 1.6 / z)) });
      });
    };
    let raf = null;
    cy.on("zoom", () => { if (!raf) raf = requestAnimationFrame(() => { raf = null; refreshLabels(); positionLaneLabels(); }); });
    cy.on("pan", positionLaneLabels);

    const light = (n) => cy.batch(() => {
      cy.edges().removeClass("lit").addClass("offdim");
      cy.nodes().addClass("dim").removeClass("lbl");
      n.removeClass("dim").addClass("lbl");
      n.connectedEdges().removeClass("offdim").addClass("lit");
      n.neighborhood("node").removeClass("dim").addClass("lbl");
    });
    const unlight = () => cy.batch(() => {
      cy.edges().removeClass("lit offdim");
      cy.nodes().removeClass("dim lbl");
    });
    const tip = document.getElementById("tooltip");
    cy.on("mouseover", "node", (e) => {
      light(e.target);
      const d = e.target.data();
      tip.innerHTML = `<b></b><span></span>`;
      tip.querySelector("b").textContent = d.label;
      tip.querySelector("span").textContent = d.description ? " — " + d.description : "";
      tip.hidden = false;
    });
    cy.on("mousemove", (e) => {
      if (tip.hidden || !e.renderedPosition) return;
      tip.style.left = Math.min(e.renderedPosition.x + 16, graphEl.clientWidth - 340) + "px";
      tip.style.top = (e.renderedPosition.y + 18) + "px";
    });
    cy.on("mouseout", "node", () => {
      tip.hidden = true;
      const sel = cy.$("node:selected");
      sel.length ? light(sel) : unlight();
    });
    cy.on("select", "node", (e) => light(e.target));
    // Deselect closes the detail slide-out; a select in the same tap (node →
    // node) reopens it before paint, so only true deselects visibly close.
    cy.on("unselect", "node", () => { unlight(); detailEl.classList.remove("open"); });
    cy.on("tap", (e) => { if (e.target === cy) { unlight(); closePanels(); } });
    cy.on("tap", "node", (e) => { if (currentView !== "explorer") renderDetail(e.target.id()); });
    refreshLabels();
    return cy;
  }

  // Fit the graph, but never below a zoom where acronyms are legible — on
  // small screens you land readable at the top of the map and pan, rather
  // than seeing 123 unreadably small circles.
  function fitWithFloor(pad, floor) {
    cy.fit(undefined, pad);
    if (cy.zoom() < floor) {
      cy.zoom(floor);
      const bb = cy.elements().boundingBox();
      cy.pan({
        x: graphEl.clientWidth / 2 - (floor * (bb.x1 + bb.x2)) / 2,
        y: 30 - floor * bb.y1,
      });
    }
    positionLaneLabels();
  }

  const markHubEdges = () => {
    for (const e of cy.edges()) {
      if (isHub(e.source().id()) || isHub(e.target().id())) e.addClass("hubedge");
      if (e.data("verb") === "uses" && nodeIndex[e.source().id()]?.type === "UI Component" && nodeIndex[e.target().id()]?.type === "UI Component") e.addClass("c2c");
    }
  };
  const presetNodes = (pos) => bundle.nodes
    .filter((n) => pos[n.data.id])
    .map((n) => ({ data: n.data, position: pos[n.data.id] }));

  // ---------- views ----------
  const LANE_NAMES = ["UI Surfaces", "UI Components", "Features — curated slices", "API & Background Tasks", "Data Access", "Tables", "DB Functions"];

  function viewLanes() {
    const lanes = LANE_NAMES.map(() => []);
    const rail = [];
    for (const n of bundle.nodes) {
      // Modules (lib/component files) would swamp the orientation view — the
      // lanes view hides them as a display choice; explorer/columns/force and
      // the detail panel's backlinks still show them in full.
      if (n.data.type === "Module") continue;
      const l = layerOf(n.data.id);
      (l === "rail" ? rail : lanes[l]).push(n.data.id);
    }
    // Order within a lane: 3 barycenter sweeps against neighbour positions,
    // seeded by area so related nodes start adjacent; then wrap into rows.
    const adj = dict();
    for (const e of visEdges) {
      (adj[e.data.source] ||= []).push(e.data.target);
      (adj[e.data.target] ||= []).push(e.data.source);
    }
    const xIndex = new Map();
    lanes.forEach((ids) => {
      ids.sort((a, b) => (areaOf(nodeIndex[a]) + a).localeCompare(areaOf(nodeIndex[b]) + b));
      ids.forEach((id, i) => xIndex.set(id, i));
    });
    for (let sweep = 0; sweep < 3; sweep++) {
      lanes.forEach((ids) => {
        const score = dict();
        for (const id of ids) {
          const ns = (adj[id] || []).map((o) => xIndex.get(o)).filter((v) => v !== undefined);
          score[id] = ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : xIndex.get(id);
        }
        ids.sort((a, b) => score[a] - score[b]);
        ids.forEach((id, i) => xIndex.set(id, i));
      });
    }
    const PER_ROW = 12, GAPX = 150, ROW_H = 96, LANE_PAD = 190;
    const laneW = (n) => Math.min(n, PER_ROW) * GAPX;
    const maxW = Math.max(...lanes.map((l) => laneW(l.length)));
    // Lane baselines are cumulative — a lane that wraps to many rows pushes
    // the next lane down instead of overlapping it.
    const laneY = [];
    let yCursor = 0;
    lanes.forEach((ids) => {
      laneY.push(yCursor);
      if (ids.length) yCursor += Math.ceil(ids.length / PER_ROW) * ROW_H + LANE_PAD;
    });
    const pos = dict();
    lanes.forEach((ids, li) => {
      const order = [...ids].sort((a, b) => xIndex.get(a) - xIndex.get(b));
      const off = (maxW - laneW(order.length)) / 2;
      order.forEach((id, i) => {
        pos[id] = { x: off + (i % PER_ROW) * GAPX, y: laneY[li] + Math.floor(i / PER_ROW) * ROW_H };
      });
    });
    // Rail starts below its label's screen-space box: lane labels hold
    // constant pixel size while the layout scales, so at fit zoom a y:-22
    // label overlapped the first rail node.
    // 110px pitch: each rail node's below-node caption needs clearance before
    // the next circle — 78 left captions touching the following node.
    rail.sort().forEach((id, i) => { pos[id] = { x: maxW + 260, y: 40 + i * 110 }; });
    // Hidden Module nodes take their edges with them (cytoscape rejects edges
    // with absent endpoints).
    const laneEdges = visEdges.filter((e) => pos[e.data.source] && pos[e.data.target]);
    makeCy([...presetNodes(pos), ...laneEdges]);
    cy.nodes().style({ width: 46, height: 46 });
    markHubEdges();
    addAcrs();
    // An empty band takes no room: its label is skipped and its height is
    // zero (a repo with no components or functions keeps its old picture).
    LANE_NAMES.forEach((nm, i) => { if (lanes[i].length) addLaneLabel(nm, 0, laneY[i] - 44, true); });
    addLaneLabel("Apps & Services", maxW + 190, -70);
    fitWithFloor(40, 0.65);
    legendEl.innerHTML = "<b>Architecture view.</b> UI → components → features → API &amp; background tasks → data access → tables → functions, top to bottom; apps &amp; external services on the rail. Dashed = subscribes; a component used by many shows the count and lights its edges on hover. Features (◆) are curated vertical slices, not an architectural tier — the Area coupling view shows the feature-first projection. Hover or tap a node to light its connections; high-traffic nodes show edges only then. <span class=\"authdot\"></span>&nbsp;= auth exception — ordinary session auth is stated per endpoint, not drawn.";
    legendEl.hidden = false;
  }

  function viewColumns() {
    const cols = dict();
    for (const a of AREAS) cols[a] = [];
    for (const n of bundle.nodes) cols[areaOf(n.data)].push(n.data.id);
    const GAPX = 340, GAPY = 46;
    const pos = dict(), colOf = dict();
    AREAS.forEach((area, ci) => {
      const ids = cols[area];
      ids.sort((a, b) => {
        const la = layerOf(a) === "rail" ? LANE_NAMES.length : layerOf(a);
        const lb = layerOf(b) === "rail" ? LANE_NAMES.length : layerOf(b);
        return la - lb || a.localeCompare(b);
      });
      ids.forEach((id, i) => {
        pos[id] = { x: ci * GAPX + (i % 2) * 110, y: Math.floor(i / 2) * GAPY * 2 + (i % 2) * GAPY };
        colOf[id] = ci;
      });
    });
    makeCy([...presetNodes(pos), ...visEdges]);
    cy.nodes().style({ width: 40, height: 40 });
    for (const e of cy.edges()) if (colOf[e.source().id()] !== colOf[e.target().id()]) e.addClass("crossarea");
    markHubEdges();
    addAcrs(13);
    AREAS.forEach((a, ci) => addLaneLabel(a, ci * GAPX - 20, -56));
    fitWithFloor(40, 0.65);
    legendEl.innerHTML = "<b>Area coupling view.</b> One column per product area, each stacked UI → API → data access → tables. Wiring inside an area is assumed (very faint); the darker edges crossing columns are the coupling between areas. <span class=\"authdot\"></span>&nbsp;= auth exception.";
    legendEl.hidden = false;
  }

  // Explorer: no overview at all — one node and its direct connections,
  // click a neighbour to walk. The only view where every edge is traceable
  // by construction.
  let crumbs = [];
  function egoElements(id) {
    const els = [{ data: { ...nodeIndex[id] } }];
    const seen = new Set([id]);
    const edges = [];
    for (const e of visEdges) {
      const { source, target } = e.data;
      if (source !== id && target !== id) continue;
      const other = source === id ? target : source;
      if (!seen.has(other)) { seen.add(other); els.push({ data: { ...nodeIndex[other] } }); }
      edges.push({ data: { ...e.data } });
    }
    return [...els, ...edges];
  }
  function focusNode(id, fromCrumb) {
    if (!fromCrumb) {
      crumbs = crumbs.slice(-7);
      if (crumbs[crumbs.length - 1] !== id) crumbs.push(id);
    }
    makeCy(egoElements(id), { alwaysLabel: true });
    cy.layout({ name: "concentric", concentric: (n) => (n.id() === id ? 2 : 1), levelWidth: () => 1, animate: false, padding: 70, minNodeSpacing: 34 }).run();
    cy.nodes().style({ width: 44, height: 44 });
    cy.$id(id).style({ width: 58, height: 58 });
    addAcrs();
    cy.$id(id).select();
    renderDetail(id);
    indexEl.querySelectorAll(".item").forEach((el) => el.classList.toggle("on", el.dataset.id === id));
    crumbsEl.hidden = false;
    // DOM construction, never innerHTML: titles are source-derived (CR-001).
    crumbsEl.textContent = "Path: ";
    crumbs.forEach((c, i) => {
      if (i) crumbsEl.appendChild(document.createTextNode(" › "));
      const b = document.createElement("button");
      b.textContent = nodeIndex[c].display;
      b.addEventListener("click", () => {
        crumbs = crumbs.slice(0, i + 1);
        focusNode(crumbs[crumbs.length - 1], true);
      });
      crumbsEl.appendChild(b);
    });
    cy.on("tap", "node", (e) => { if (e.target.id() !== id) focusNode(e.target.id()); });
  }
  function viewExplorer() {
    indexEl.hidden = false;
    const byType = dict();
    for (const n of bundle.nodes) (byType[n.data.type] ||= []).push(n.data);
    const listEl = document.getElementById("index-list");
    listEl.textContent = "";
    // Built with DOM nodes: type, id and display title all come from the
    // repo and must land as text (CR-001).
    for (const t of Object.keys(byType).sort()) {
      const details = document.createElement("details");
      details.open = true;
      const summary = document.createElement("summary");
      summary.textContent = `${t} (${byType[t].length})`;
      details.appendChild(summary);
      for (const d of byType[t].sort((a, b) => a.display.localeCompare(b.display))) {
        const btn = document.createElement("button");
        btn.className = "item";
        btn.dataset.id = d.id;
        btn.textContent = d.display;
        btn.addEventListener("click", () => focusNode(d.id));
        details.appendChild(btn);
      }
      listEl.appendChild(details);
    }
    legendEl.hidden = true;
    crumbs = [];
    // A greenfield bundle has no nodes yet — say so instead of throwing on
    // nodes[0] (CR-011).
    if (!bundle.nodes.length) {
      crumbsEl.hidden = false;
      crumbsEl.textContent = "No nodes yet — the map and metadata are empty.";
      return;
    }
    // Default focus comes from zdd.config.json via the renderer.
    const focus = bundle.viewer && bundle.viewer.defaultFocus;
    focusNode(focus && nodeIndex[focus] ? focus : bundle.nodes[0].data.id);
  }

  function viewForce() {
    makeCy([...bundle.nodes.map((n) => ({ data: n.data })), ...visEdges], { locked: false });
    markHubEdges();
    const s = 1.6;
    cy.layout({
      name: "cose", animate: false, padding: 30,
      nodeRepulsion: () => 400000 * s * s, idealEdgeLength: () => 45 * s,
      componentSpacing: 40 * s, nodeOverlap: 10, gravity: 1 / s, numIter: 1500,
    }).run();
    cy.nodes().style({ width: 40, height: 40 });
    addAcrs(13);
    fitWithFloor(30, 0.6);
    legendEl.innerHTML = "<b>Force view.</b> Emergent layout — kept as a fallback; the lanes/columns/explorer views are usually more readable.";
    legendEl.hidden = false;
  }

  // GitHub's /tree/ form is for directories; files need /blob/. And GitHub's
  // web UI 404s raw [ ] in blob URLs (a file-tree router's dynamic dirs like [id])
  // while accepting the percent-encoded form — parens like (app) are fine
  // raw, so encode only the brackets (verified logged-in: raw → 404,
  // %5Bid%5D → renders). Extension on the last segment = file.
  // The renderer already refuses a repoBase that is not http(s) and a
  // resource that is not a bare repo-relative path; this is the viewer's own
  // belt (CR-002): anything scheme-shaped renders as a dead, text-only link.
  const SAFE_BASE = /^(https?:\/\/[^\s]*)?$/i;
  // Whitespace/control anywhere is refused outright: a browser strips them
  // from a URL, so " javascript:x" would parse as a scheme (CR-002).
  // A dot segment, raw or percent-encoded, is refused too: the browser
  // resolves it against repoBase, so `../../other/repo` or `%2e%2e/…` would
  // leave the repo (CR-170). A backslash counts as a slash in an http URL.
  const dotSegment = (s) => {
    let d;
    try { d = decodeURIComponent(s); } catch { return true; }
    return d === "." || d === "..";
  };
  const safeResource = (r) => !/[\s\x00-\x1f\x7f]/.test(r) && !/^[a-z][a-z0-9+.-]*:/i.test(r) && !r.startsWith("//") && !r.startsWith("/") && !r.split(/[\/\\]/).some(dotSegment);
  // `file`: the caller knows it is a file (a blessing's exemplar), so an
  // extensionless one (`Makefile`) still gets /blob/ (CR-169).
  function githubHref(resource, file) {
    const base = bundle.repoBase || "";
    if (!SAFE_BASE.test(base) || !safeResource(resource)) return null;
    const isFile = file || /\.[A-Za-z0-9]+$/.test(resource.split("/").pop());
    const path = resource.replace(/\[/g, "%5B").replace(/\]/g, "%5D");
    return (isFile ? base.replace("/tree/", "/blob/") : base) + path;
  }

  // ---------- slide-out panels ----------
  // One panel open at a time: node detail or the docs peek (glossary / ADRs /
  // blessings / unread).
  const detailEl = document.getElementById("detail");
  const docsEl = document.getElementById("docs");
  const detailBack = document.getElementById("detail-back");
  // The peek page a node was opened from (decision 0043): the detail panel
  // offers a way back to it until the panels close.
  let peekReturn = null;
  const openPanel = (el) => {
    for (const p of [detailEl, docsEl]) p.classList.toggle("open", p === el);
  };
  const closePanels = () => {
    detailEl.classList.remove("open");
    docsEl.classList.remove("open");
    peekReturn = null;
    detailBack.hidden = true;
  };
  document.getElementById("detail-close").addEventListener("click", () => {
    closePanels();
    if (cy) cy.$("node:selected").unselect();
  });
  document.getElementById("docs-close").addEventListener("click", closePanels);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanels(); });

  // ---------- docs peek (glossary + ADR corpus, ADR-0021; blessings, 0043) ----------
  // bundle.docs is a read-only render projection of the glossary (zdd/glossary.md), zdd/adr/
  // and the blessing store — single-sourced by render.mjs, proven in sync by `render --check`.
  const ADR_BY_NUM = dict();
  for (const a of (bundle.docs && bundle.docs.adrs) || []) ADR_BY_NUM[a.num] = a;
  const ADR_BY_PATH = dict(); // repo-relative file -> number
  for (const a of (bundle.docs && bundle.docs.adrs) || []) ADR_BY_PATH[`${a.dir || "zdd/adr"}/${a.file}`] = a.num;
  // A relative link in a store body, normalized against the doc's own
  // directory (../ resolved), as a repo path.
  function resolveLink(href, baseDir) {
    const parts = (baseDir + "/" + href).split("/").filter((s) => s !== ".");
    const stack = [];
    for (const p of parts) p === ".." ? stack.pop() : stack.push(p);
    return stack.join("/");
  }
  // The embedded ADR a body link opens in the peek, or null: a bare
  // NNNN-*.md read from an ADR folder (an ADR citing another) or from the
  // glossary (as it always was), or a link that resolves to an ADR's own
  // file (a blessing's ../adr/0002-x.md). A numbered file anywhere else is
  // not an ADR — from a blessing, `0002-x.md` is a file beside it (CR-168,
  // CR-180).
  const ADR_DIRS = new Set(((bundle.docs && bundle.docs.adrs) || []).map((a) => a.dir || "zdd/adr"));
  function adrForLink(href, baseDir) {
    const sibling = /^(\d{4})-[\w.-]+\.md$/.exec(href);
    if (sibling && ADR_BY_NUM[sibling[1]] && (baseDir === "" || ADR_DIRS.has(baseDir))) return sibling[1];
    return ADR_BY_PATH[resolveLink(href, baseDir).split("/").filter(Boolean).join("/")] || null;
  }
  const BLESSINGS = (bundle.docs && bundle.docs.blessings) || [];
  const UNREAD = (bundle.docs && bundle.docs.unread) || [];
  const GAPS = (bundle.docs && bundle.docs.gaps) || [];
  const BLESSING_BY_ID = dict();
  for (const b of BLESSINGS) BLESSING_BY_ID[b.id] = b;
  // Latest store change: which entries the most recent
  // store-touching push changed — highlighted so a reader sees "what just
  // changed"; the moment someone else merges store-touching commits, the
  // highlight moves to theirs.
  const CHANGED = (bundle.docs && bundle.docs.changed) || { adrs: [], glossaryTerms: [] };
  const CHANGED_ADR = dict();
  for (const c of CHANGED.adrs) CHANGED_ADR[c.file] = c.status;
  const CHANGED_TERMS = new Set(CHANGED.glossaryTerms);
  function changedBadge(status) {
    const b = document.createElement("span");
    b.className = "changed-badge";
    b.textContent = status; // "new" | "updated"
    b.title = "Changed in the latest push that touched the glossary or ADRs";
    return b;
  }
  const docsTitle = document.getElementById("docs-title");
  const docsSource = document.getElementById("docs-source");
  const docsBody = document.getElementById("docs-body");
  const docsBack = document.getElementById("docs-back");
  const docsFilter = document.getElementById("docs-filter");

  // Where a glossary entry's colon is: straight after its bold name, or after
  // one bracketed part on the same line, which may hold links. The engine
  // reads the same shapes (lib/glossary.mjs). Null when it is no entry.
  function termColon(strong) {
    let node = strong.nextSibling;
    if (!node || node.nodeType !== 3) return null;
    if (node.nodeValue.startsWith(":")) return { node, at: 0 };
    if (!/^[ \t]*\(/.test(node.nodeValue)) return null;
    let depth = 0;
    for (; node; node = node.nextSibling) {
      const text = node.nodeType === 3 ? node.nodeValue : node.textContent;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === "\n") return null;
        if (text[i] === "(") depth++;
        else if (text[i] === ")" && --depth === 0) {
          return node.nodeType === 3 && text[i + 1] === ":" ? { node, at: i + 1 } : null;
        }
      }
    }
    return null;
  }

  function renderDocMarkdown(md, baseDir, opts = {}, target = docsBody) {
    // safeMarked, never marked.parse: store text is source-derived (CR-007).
    target.innerHTML = safeMarked.parse(md || "");
    // Glossary entries are `**Term**: description` paragraphs, with or
    // without aliases in brackets before the colon — promote the defined term
    // to a block title (underlined via .term) so it reads apart from bold
    // cross-references inside descriptions. The aliases stay as written.
    if (opts.terms) {
      target.querySelectorAll("p").forEach((p) => {
        const first = p.firstChild;
        if (!first || first.nodeType !== 1 || first.tagName !== "STRONG") return;
        const colon = termColon(first);
        if (!colon) return;
        first.classList.add("term");
        const { node, at } = colon;
        node.nodeValue = node.nodeValue.slice(0, at) + node.nodeValue.slice(at).replace(/^:\s*/, at ? " " : "");
        if (CHANGED_TERMS.has(first.textContent)) {
          p.classList.add("changed-entry");
          first.after(changedBadge("updated"));
        }
      });
    }
    // Relative links inside store bodies: sibling NNNN-*.md ADRs resolve
    // in-page, and so does a link that resolves to an embedded ADR's own
    // file (a blessing's `../adr/0002-x.md`) — a numbered file anywhere else
    // is not an ADR (CR-168); everything else repo-relative goes to GitHub.
    target.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href");
      if (!href || /^[a-z]+:/i.test(href) || href.startsWith("#")) {
        if (/^https?:/i.test(href || "")) { a.target = "_blank"; a.rel = "noopener"; }
        return;
      }
      const num = adrForLink(href, baseDir);
      if (num) {
        a.setAttribute("href", "javascript:void(0)");
        a.addEventListener("click", (e) => { e.preventDefault(); openAdr(num); });
        return;
      }
      const out = githubHref(resolveLink(href, baseDir));
      if (out === null) { a.removeAttribute("href"); return; }
      a.setAttribute("href", out);
      a.target = "_blank";
      a.rel = "noopener";
    });
    linkifyAdrMentions(target);
    docsEl.scrollTop = 0;
  }

  // Peek history (decision 0043): every page the peek shows is an entry;
  // drilling in pushes one, back pops one and names where it goes. A list
  // entry keeps its filter text, so back returns to the list as it was.
  let peekHistory = [];
  const peekLabel = (entry) => {
    if (entry.kind === "glossary") return "Glossary";
    if (entry.kind === "adrs") return "All ADRs";
    if (entry.kind === "blessings") return "All blessings";
    if (entry.kind === "unread") return "Unread";
    if (entry.kind === "gaps") return "Known gaps";
    if (entry.kind === "adr") return `ADR-${entry.num}`;
    const b = BLESSING_BY_ID[entry.id];
    return (b && b.question) || entry.id;
  };
  const LIST_KINDS = new Set(["glossary", "adrs", "blessings", "unread", "gaps"]);
  // A header button starts a fresh history; a link followed inside the open
  // peek pushes onto it; a page opened from outside the peek (an ADR cited in
  // a node's body) gets its list behind it, as the ADR back always had.
  function peekGo(entry, fresh) {
    if (fresh) peekHistory = [entry];
    else if (docsEl.classList.contains("open") && peekHistory.length) peekHistory.push(entry);
    else if (entry.kind === "adr") peekHistory = [{ kind: "adrs", filter: "" }, entry];
    else if (entry.kind === "blessing") peekHistory = [{ kind: "blessings", filter: "" }, entry];
    else peekHistory = [entry];
    showPeek();
  }
  function showPeek() {
    const entry = peekHistory[peekHistory.length - 1];
    if (!entry) return;
    const prev = peekHistory[peekHistory.length - 2];
    docsBack.hidden = !prev;
    docsBack.textContent = prev ? `← ${peekLabel(prev)}` : "";
    const isList = LIST_KINDS.has(entry.kind);
    docsFilter.hidden = !isList;
    if (isList) docsFilter.value = entry.filter || "";
    if (entry.kind === "glossary") renderGlossary();
    else if (entry.kind === "adrs") renderAdrIndex();
    else if (entry.kind === "adr") renderAdr(entry.num);
    else if (entry.kind === "blessings") renderBlessingIndex();
    else if (entry.kind === "unread") renderUnread();
    else if (entry.kind === "gaps") renderGaps();
    else renderBlessing(entry.id);
    if (isList) applyFilter();
    docsEl.scrollTop = 0;
    openPanel(docsEl);
    peekReturn = null;
    detailBack.hidden = true;
  }
  docsBack.addEventListener("click", () => {
    if (peekHistory.length < 2) return;
    peekHistory.pop();
    showPeek();
  });

  // The filter (decision 0043): one box for every list. An entry is a
  // glossary term (its paragraph and what follows it up to the next term or
  // heading), an ADR row or a blessing row; a heading stays while any entry
  // under it matches.
  let filterEntries = [];
  const norm = (s) => String(s || "").toLowerCase();
  function applyFilter() {
    const entry = peekHistory[peekHistory.length - 1];
    if (!entry || !LIST_KINDS.has(entry.kind)) return;
    entry.filter = docsFilter.value;
    const q = norm(docsFilter.value.trim());
    let shown = 0;
    for (const f of filterEntries) {
      const hit = !q || f.text.includes(q);
      for (const el of f.els) el.hidden = !hit;
      if (hit && f.els.length) shown++;
    }
    for (const h of docsBody.querySelectorAll(":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6")) {
      if (!q) { h.hidden = false; continue; }
      // Its section runs to the next heading of the same or a higher rank,
      // so a match under a sub-heading keeps every heading above it (CR-174).
      const rank = Number(h.tagName[1]);
      let el = h.nextElementSibling;
      let any = false;
      while (el && !(/^H[1-6]$/.test(el.tagName) && Number(el.tagName[1]) <= rank)) {
        if (!/^H[1-6]$/.test(el.tagName) && !el.hidden && !el.classList.contains("filter-empty")) any = true;
        el = el.nextElementSibling;
      }
      h.hidden = !any;
    }
    let empty = docsBody.querySelector(":scope > .filter-empty");
    if (q && !shown) {
      if (!empty) {
        empty = document.createElement("p");
        empty.className = "muted filter-empty";
        docsBody.appendChild(empty);
      }
      empty.textContent = `Nothing matches “${docsFilter.value.trim()}”.`;
    } else if (empty) empty.remove();
  }
  docsFilter.addEventListener("input", applyFilter);
  // Glossary entries for the filter: the term paragraphs and what follows
  // each, or, in a glossary written without `**Term**:` paragraphs, every
  // top-level block on its own. Text before the first term is preamble and
  // hides while a filter is set.
  function glossaryEntries() {
    const blocks = [...docsBody.children];
    const hasTerms = blocks.some((el) => el.querySelector(":scope > strong.term"));
    const out = [];
    let cur = null;
    for (const el of blocks) {
      if (/^H[1-6]$/.test(el.tagName)) { cur = null; continue; }
      if (!hasTerms) { out.push({ els: [el], text: norm(el.textContent) }); continue; }
      if (el.querySelector(":scope > strong.term")) {
        cur = { els: [el], text: norm(el.textContent) };
        out.push(cur);
      } else if (cur) {
        cur.els.push(el);
        cur.text += " " + norm(el.textContent);
      } else out.push({ els: [el], text: "" }); // preamble: hidden by any filter
    }
    return out;
  }

  function renderGlossary() {
    docsTitle.textContent = "Glossary";
    docsSource.textContent = "zdd/glossary.md — the ubiquitous language; rendered from the repo, never edited here";
    renderDocMarkdown(bundle.docs && bundle.docs.glossary, "", { terms: true });
    filterEntries = glossaryEntries();
  }
  function renderAdrIndex() {
    docsTitle.textContent = "Architecture Decision Records";
    docsSource.textContent = "zdd/adr/ — full decision record; rendered from the repo, never edited here";
    docsBody.innerHTML = "";
    filterEntries = [];
    for (const a of (bundle.docs && bundle.docs.adrs) || []) {
      const btn = document.createElement("button");
      btn.className = "adr-item";
      const strong = document.createElement("b");
      strong.textContent = `ADR-${a.num}`;
      btn.appendChild(strong);
      if (CHANGED_ADR[a.file]) {
        btn.classList.add("changed-entry");
        btn.appendChild(changedBadge(CHANGED_ADR[a.file]));
      }
      const span = document.createElement("span");
      span.className = "muted";
      span.textContent = a.title;
      btn.appendChild(span);
      btn.addEventListener("click", () => openAdr(a.num));
      docsBody.appendChild(btn);
      filterEntries.push({ els: [btn], text: norm(`ADR-${a.num} ${a.title}`) });
    }
  }
  function renderAdr(num) {
    const a = ADR_BY_NUM[num];
    if (!a) return;
    docsTitle.textContent = `ADR-${a.num}`;
    const dir = a.dir || "zdd/adr"; // a harness ADR says where it lives (decision 0033)
    docsSource.textContent = `${dir}/${a.file}`;
    renderDocMarkdown(a.body, dir);
  }
  function openAdr(num) {
    if (!ADR_BY_NUM[num]) return;
    peekGo({ kind: "adr", num });
  }
  const openGlossary = () => peekGo({ kind: "glossary", filter: "" }, true);
  const openAdrIndex = () => peekGo({ kind: "adrs", filter: "" }, true);
  const openBlessingIndex = () => peekGo({ kind: "blessings", filter: "" }, true);

  // ---------- blessings (decision 0043) ----------
  // A blessing names the code to start from for a kind of work, asked as a
  // trigger question. The list is the store in the engine's order (high
  // first, then by question, then id — decision 0045); importance, kind and
  // app are chips, never headings.
  function chip(text, cls, title) {
    const s = document.createElement("span");
    s.className = `tag ${cls}`;
    s.textContent = text;
    if (title) s.title = title;
    return s;
  }
  // A high blessing (decision 0045) arrives first in the list, so pinning
  // is the engine's order; the viewer only marks it.
  const HIGH_TITLE = "High importance: often needed and costly to reinvent — follow it, or say in the pattern plan why not";
  const pageName = (p) => (p ? p.title || p.path : "");
  const whereText = (w) => (w ? w.path + (w.symbol ? ` (${w.symbol})` : "") : "");
  function renderBlessingIndex() {
    docsTitle.textContent = "Blessings";
    docsSource.textContent = "The blessing store (paths.blessingsDir, zdd/blessings/ by default) — the code to copy or extend, by trigger question; rendered from the repo, never edited here";
    docsBody.innerHTML = "";
    filterEntries = [];
    if (!BLESSINGS.length) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "No blessings yet. A blessing names the code to copy or extend for a kind of work, and the pattern to refuse — one file per blessing in the blessing store.";
      docsBody.appendChild(p);
      return;
    }
    for (const b of BLESSINGS) {
      const btn = document.createElement("button");
      btn.className = "adr-item blessing-item";
      const head = document.createElement("b");
      if (b.question) head.textContent = b.question;
      else {
        head.append(Object.assign(document.createElement("em"), { textContent: "(no trigger question)" }), " ", b.opening || "");
      }
      btn.appendChild(head);
      const meta = document.createElement("span");
      meta.className = "muted blessing-meta";
      if (b.importance === "high") meta.append(chip("high", "high-chip", HIGH_TITLE));
      if (b.where) meta.append(Object.assign(document.createElement("code"), { textContent: whereText(b.where) }));
      if (b.kind) meta.append(chip(b.kind, "kind-chip", "How to use the exemplar"));
      if (b.appliesTo) meta.append(chip(pageName(b.appliesTo), "app-chip", "A house rule for this app"));
      btn.appendChild(meta);
      btn.addEventListener("click", () => peekGo({ kind: "blessing", id: b.id }));
      docsBody.appendChild(btn);
      filterEntries.push({ els: [btn], text: norm([b.question, b.opening, b.id, whereText(b.where), b.kind, b.importance, b.appliesTo && b.appliesTo.path, pageName(b.appliesTo)].join(" ")) });
    }
  }
  // ---------- unread (decision 0048) ----------
  // What the adapters saw and could not read, unanswered first (the engine's
  // order). Source-derived text, so textContent only (CR-007).
  function renderUnread() {
    docsTitle.textContent = "Unread";
    docsSource.textContent = "What the adapters saw and could not read — each is fixed in the adapter or marked fine once in zdd/config.json; rendered from the repo, never edited here";
    docsBody.innerHTML = "";
    filterEntries = [];
    for (const i of UNREAD) {
      const row = document.createElement("div");
      row.className = "unread-item";
      row.append(Object.assign(document.createElement("b"), { textContent: i.what }));
      const meta = document.createElement("span");
      meta.className = "muted blessing-meta";
      meta.append(i.why === null ? chip("not answered", "high-chip", "Lint holds this until the adapter is fixed or the item is marked fine") : chip("marked fine", "kind-chip", "Marked fine in zdd/config.json"));
      const file = Object.assign(document.createElement("code"), { textContent: i.file });
      const href = githubHref(i.file, true);
      if (href === null) meta.append(file);
      else {
        const link = Object.assign(document.createElement("a"), { href, title: "Open the file on GitHub", target: "_blank", rel: "noopener", className: "external" });
        link.append(file);
        meta.append(link);
      }
      row.append(meta);
      if (i.why !== null) row.append(Object.assign(document.createElement("span"), { className: "muted unread-why", textContent: i.why }));
      docsBody.appendChild(row);
      filterEntries.push({ els: [row], text: norm([i.what, i.file, i.adapter, i.id, i.why].join(" ")) });
    }
  }
  // ---------- known gaps (decision 0049) ----------
  // Records that should link and do not, which no adapter maps yet: the
  // parts of the map not to trust. Each opens its node, with the way back.
  function renderGaps() {
    docsTitle.textContent = "Known gaps";
    docsSource.textContent = "Parts of the map not to trust: each should link and does not, and no adapter maps it yet — answered once in zdd/config.json; rendered from the repo, never edited here";
    docsBody.innerHTML = "";
    filterEntries = [];
    const entry = peekHistory[peekHistory.length - 1];
    for (const g of GAPS) {
      const row = document.createElement("div");
      row.className = "unread-item gap-item";
      const title = document.createElement("b");
      title.append(nodeLink(g.node, g.title, entry));
      row.append(title);
      const meta = document.createElement("span");
      meta.className = "muted blessing-meta";
      meta.append(chip(g.kind, "kind-chip"), chip(g.direction === "reachNothing" ? "reaches nothing" : "nothing reaches it", "high-chip", "The map is missing this record's links: read the code here"));
      if (g.file) {
        const file = Object.assign(document.createElement("code"), { textContent: g.file });
        const href = githubHref(g.file, true);
        if (href === null) meta.append(file);
        else {
          const link = Object.assign(document.createElement("a"), { href, title: "Open the file on GitHub", target: "_blank", rel: "noopener", className: "external" });
          link.append(file);
          meta.append(link);
        }
      }
      row.append(meta);
      row.append(Object.assign(document.createElement("span"), { className: "muted unread-why", textContent: g.why }));
      docsBody.appendChild(row);
      filterEntries.push({ els: [row], text: norm([g.title, g.kind, g.file, g.id, g.why].join(" ")) });
    }
  }
  // A map page or record a blessing names: a link that opens its node, with
  // the way back to this blessing; plain text when no node has it.
  function nodeLink(node, text, entry) {
    if (!node || !nodeIndex[node]) return document.createTextNode(text);
    const a = document.createElement("a");
    a.className = "internal";
    a.href = "javascript:void(0)";
    a.textContent = text;
    a.addEventListener("click", (e) => { e.preventDefault(); revealFromPeek(node, entry); });
    return a;
  }
  function renderBlessing(id) {
    const b = BLESSING_BY_ID[id];
    if (!b) return;
    const entry = peekHistory[peekHistory.length - 1];
    docsTitle.textContent = b.question || b.id;
    docsSource.textContent = b.file || "";
    docsBody.innerHTML = "";
    const chips = document.createElement("div");
    chips.className = "blessing-chips";
    if (b.importance === "high") chips.append(chip("high", "high-chip", HIGH_TITLE));
    if (b.kind) chips.append(chip(b.kind, "kind-chip", "How to use the exemplar"));
    if (b.appliesTo) chips.append(chip(pageName(b.appliesTo), "app-chip", "A house rule for this app"));
    if (chips.childNodes.length) docsBody.appendChild(chips);
    const dl = document.createElement("dl");
    dl.className = "frontmatter";
    const row = (label, ...content) => {
      dl.append(Object.assign(document.createElement("dt"), { textContent: label }));
      const dd = document.createElement("dd");
      dd.append(...content);
      dl.append(dd);
    };
    if (b.where) {
      const href = githubHref(b.where.path, true);
      let link;
      if (href !== null) {
        link = Object.assign(document.createElement("a"), { href, textContent: b.where.path, title: "Open the exemplar on GitHub", target: "_blank", rel: "noopener", className: "external" });
      } else link = document.createTextNode(b.where.path);
      row("Exemplar", link, ...(b.where.symbol ? [" (", Object.assign(document.createElement("code"), { textContent: b.where.symbol }), ")"] : []));
    } else row("Exemplar", "— none given");
    if (b.appliesTo) row("Applies to", nodeLink(b.appliesTo.node, pageName(b.appliesTo), entry));
    if (b.firstBuiltIn) row("First built in", nodeLink(b.firstBuiltIn.node, pageName(b.firstBuiltIn), entry));
    if (b.usedBy !== undefined) {
      if (b.usedBy === null) row("Used by", "unknown to ZDD");
      else if (!b.usedBy.count) row("Used by", "nothing ZDD sees");
      else {
        const parts = [];
        b.usedBy.shown.forEach((u, i) => {
          if (i) parts.push(", ");
          parts.push(nodeLink(u.node, u.title, entry));
        });
        if (b.usedBy.count > b.usedBy.shown.length) parts.push(`, +${b.usedBy.count - b.usedBy.shown.length} more`);
        parts.push(" — extending it means retesting them");
        row(`Used by ${b.usedBy.count}`, ...parts);
      }
    }
    if (b.adrs.length) {
      const parts = [];
      b.adrs.forEach((num, i) => {
        if (i) parts.push(", ");
        parts.push(document.createTextNode(`ADR-${num}`));
      });
      row("Cites", ...parts);
    }
    docsBody.appendChild(dl);
    docsBody.appendChild(document.createElement("hr"));
    const md = document.createElement("div");
    docsBody.appendChild(md);
    const dir = (b.file || "").split("/").slice(0, -1).join("/");
    renderDocMarkdown(b.body, dir, {}, md);
    linkifyAdrMentions(dl);
  }
  // Open a node from a blessing (decision 0043): the detail panel slides in
  // as it does from the graph, and its back button returns to the blessing.
  function revealFromPeek(node, entry) {
    reveal(node);
    peekReturn = entry;
    detailBack.textContent = `← ${peekLabel(entry)}`;
    detailBack.hidden = false;
  }
  detailBack.addEventListener("click", () => {
    if (!peekReturn) return;
    const i = peekHistory.lastIndexOf(peekReturn);
    if (i >= 0) peekHistory = peekHistory.slice(0, i + 1);
    else peekHistory = [peekReturn];
    showPeek();
  });
  document.getElementById("btn-glossary").addEventListener("click", openGlossary);
  document.getElementById("btn-adrs").addEventListener("click", openAdrIndex);
  document.getElementById("btn-blessings").addEventListener("click", openBlessingIndex);
  // Only there when an adapter reported something (the viewer's index.mjs).
  const btnUnread = document.getElementById("btn-unread");
  if (btnUnread) btnUnread.addEventListener("click", () => peekGo({ kind: "unread", filter: "" }, true));
  // Only there when a gap is answered as known (decision 0049).
  const btnGaps = document.getElementById("btn-gaps");
  if (btnGaps) btnGaps.addEventListener("click", () => peekGo({ kind: "gaps", filter: "" }, true));

  // Bare ADR-NNNN citations in any rendered markdown become in-page links —
  // the 15 formerly-dead references this panel exists to resurrect. Text-node
  // walk; code/pre and existing anchors are left alone.
  function linkifyAdrMentions(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.parentElement.closest("code, pre, a")
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    const targets = [];
    while (walker.nextNode()) {
      if (/ADR-\d{4}/.test(walker.currentNode.nodeValue)) targets.push(walker.currentNode);
    }
    for (const node of targets) {
      const frag = document.createDocumentFragment();
      let rest = node.nodeValue;
      let m;
      while ((m = /ADR-(\d{4})/.exec(rest))) {
        frag.appendChild(document.createTextNode(rest.slice(0, m.index)));
        if (ADR_BY_NUM[m[1]]) {
          const a = document.createElement("a");
          a.className = "internal";
          a.textContent = m[0];
          a.href = "javascript:void(0)";
          const num = m[1];
          a.addEventListener("click", (e) => { e.preventDefault(); openAdr(num); });
          frag.appendChild(a);
        } else {
          frag.appendChild(document.createTextNode(m[0]));
        }
        rest = rest.slice(m.index + m[0].length);
      }
      frag.appendChild(document.createTextNode(rest));
      node.parentNode.replaceChild(frag, node);
    }
  }

  // ---------- detail panel ----------
  function renderDetail(conceptId) {
    const data = nodeIndex[conceptId];
    if (!data) return;
    document.getElementById("detail-content").hidden = false;
    openPanel(detailEl);
    detailEl.scrollTop = 0;

    const chip = document.getElementById("detail-type");
    chip.textContent = data.type;
    chip.style.background = themedColor(data);
    document.getElementById("detail-title").textContent = data.label;
    document.getElementById("detail-id").textContent = conceptId;
    document.getElementById("detail-description").textContent = data.description || "—";

    const authEl = document.getElementById("detail-auth");
    const am = authMode[conceptId];
    if (!am) { authEl.hidden = true; }
    else {
      authEl.hidden = false;
      const label = Object.hasOwn(AUTH_LABELS, am) ? AUTH_LABELS[am] : am; // am is facts.auth — source-derived
      authEl.className = "auth-note" + (Object.hasOwn(AUTH_LABELS, am) ? " auth-exception" : "");
      authEl.textContent = "";
      if (am === "session") {
        authEl.textContent = "🔒 Session auth (middleware) — the norm; stated here rather than drawn as an edge.";
      } else if (am === "is-auth") {
        authEl.append("This ", Object.assign(document.createElement("em"), { textContent: "is" }), " the auth endpoint.");
      } else {
        const dot = document.createElement("span");
        dot.className = "authdot";
        authEl.append(dot, " ", Object.assign(document.createElement("b"), { textContent: "Auth exception:" }), ` ${label} — not behind the session middleware.`);
      }
    }

    const resourceEl = document.getElementById("detail-resource");
    resourceEl.innerHTML = "";
    const href = data.resource ? githubHref(data.resource) : null;
    if (href !== null && data.resource) {
      const a = document.createElement("a");
      a.href = href;
      a.textContent = data.resource;
      a.title = "Open the source on GitHub";
      a.target = "_blank";
      a.rel = "noopener";
      a.className = "external";
      resourceEl.appendChild(a);
    } else resourceEl.textContent = data.resource || "—";

    // App (decision 0018): the Application page the record sits under, or,
    // for a record under none, the apps reached by its inbound edges.
    const appEl = document.getElementById("detail-app");
    appEl.innerHTML = "";
    const appIds = data.app ? [data.app] : [...new Set((backlinks[conceptId] || []).concat(bundle.edges.filter((e) => e.data.source === conceptId && e.data.verb === "usedBy").map((e) => e.data.target)).map((id) => nodeIndex[id]?.app).filter(Boolean))].sort();
    if (!appIds.length) appEl.textContent = "—";
    else {
      appIds.forEach((id, i) => {
        if (i) appEl.append(", ");
        const a = document.createElement("a");
        a.textContent = nodeIndex[id]?.label || id;
        a.href = "javascript:void(0)";
        a.className = "internal";
        a.addEventListener("click", () => reveal(id));
        appEl.appendChild(a);
      });
      if (!data.app && appIds.length > 1) appEl.append(" (shared)");
    }

    const tagsEl = document.getElementById("detail-tags");
    tagsEl.innerHTML = "";
    if (data.tags && data.tags.length) {
      for (const t of data.tags) {
        const span = document.createElement("span");
        span.className = "tag";
        span.textContent = t;
        tagsEl.appendChild(span);
      }
    } else tagsEl.textContent = "—";

    const bodyEl = document.getElementById("detail-body");
    bodyEl.innerHTML = safeMarked.parse(bundle.bodies[conceptId] || "");
    rewriteInternalLinks(bodyEl);
    linkifyAdrMentions(bodyEl);

    const bl = backlinks[conceptId] || [];
    const blSection = document.getElementById("detail-backlinks");
    const blList = document.getElementById("backlinks-list");
    blList.innerHTML = "";
    blSection.hidden = !bl.length;
    for (const src of bl) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.textContent = nodeIndex[src]?.display || src;
      a.addEventListener("click", () => reveal(src));
      li.appendChild(a);
      const muted = document.createElement("span");
      muted.className = "muted";
      muted.textContent = ` (${src})`;
      li.appendChild(muted);
      blList.appendChild(li);
    }
  }

  function rewriteInternalLinks(root) {
    root.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href");
      if (!href) return;
      const ext = /\.(md|json)$/.exec(href);
      if (href.startsWith("/") && ext) {
        const target = href.slice(1, -ext[0].length);
        if (nodeIndex[target]) {
          a.className = "internal";
          a.setAttribute("href", "javascript:void(0)");
          a.addEventListener("click", (e) => { e.preventDefault(); reveal(target); });
          return;
        }
      }
      a.className = "external";
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener");
    });
  }

  // Bring a concept into view in whatever the current view is.
  function reveal(id) {
    if (currentView === "explorer") { focusNode(id); return; }
    // Selection first: unselecting the old node closes the detail panel
    // (the graph's unselect handler), so rendering before it opened the
    // panel only to close it again (CR-167).
    const n = cy.$id(id);
    if (n.length) {
      cy.$("node:selected").unselect();
      n.select();
    }
    renderDetail(id);
    if (n.length) cy.animate({ center: { eles: n }, zoom: Math.max(cy.zoom(), 0.8) }, { duration: 200 });
  }

  // ---------- header controls & view routing ----------
  const VIEWS = { lanes: viewLanes, columns: viewColumns, explorer: viewExplorer, force: viewForce };
  let currentView = null;

  const zoomSlider = document.getElementById("zoom");
  const sliderToZoom = (v) => 0.05 * Math.pow(100, v);
  const zoomToSlider = (z) => Math.log(z / 0.05) / Math.log(100);
  function syncZoomSlider() { if (cy) zoomSlider.value = Math.max(0, Math.min(1, zoomToSlider(cy.zoom()))); }
  zoomSlider.addEventListener("input", () => {
    if (!cy) return;
    cy.zoom({ level: sliderToZoom(parseFloat(zoomSlider.value)),
      renderedPosition: { x: graphEl.clientWidth / 2, y: graphEl.clientHeight / 2 } });
  });

  function showView(v) {
    if (!Object.hasOwn(VIEWS, v)) v = "lanes"; // `?view=constructor` must not reach Object.prototype (CR-100)
    currentView = v;
    indexEl.hidden = true;
    crumbsEl.hidden = true;
    document.getElementById("view").value = v;
    closePanels();
    VIEWS[v]();
    if (cy) cy.on("zoom", syncZoomSlider); // explorer on an empty graph builds no cy (CR-011)
    syncZoomSlider();
    try { history.replaceState(null, "", "?view=" + v); } catch { /* file:// */ }
  }

  document.getElementById("view").addEventListener("change", (e) => showView(e.target.value));
  document.getElementById("reset").addEventListener("click", () => showView(currentView));
  document.getElementById("theme-toggle").addEventListener("click", () => {
    const next = theme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("wiki-theme", next); } catch {}
    showView(currentView);
  });

  const typeSelect = document.getElementById("filter-type");
  for (const t of bundle.types) {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = t;
    typeSelect.appendChild(opt);
  }
  const applyDim = (pred) => {
    cy.nodes().forEach((n) => n.toggleClass("dim", !pred(n)));
    cy.edges().forEach((e) => e.toggleClass("dim", e.source().hasClass("dim") || e.target().hasClass("dim")));
  };
  typeSelect.addEventListener("change", (e) => {
    const t = e.target.value;
    if (currentView === "explorer") return;
    t ? applyDim((n) => n.data("type") === t) : cy.elements().removeClass("dim");
  });
  // App filter (decision 0018): each Application page, plus "Shared" for the
  // records reached from more than one app. Hidden when the map has no apps.
  const appSelect = document.getElementById("filter-app");
  const appsOfNode = (id) => {
    const d = nodeIndex[id];
    if (!d) return [];
    if (d.app) return [d.app];
    const reached = new Set();
    for (const src of backlinks[id] || []) if (nodeIndex[src]?.app) reached.add(nodeIndex[src].app);
    for (const e of bundle.edges) if (e.data.source === id && e.data.verb === "usedBy" && nodeIndex[e.data.target]?.app) reached.add(nodeIndex[e.data.target].app);
    return [...reached];
  };
  if (bundle.apps && bundle.apps.length) {
    appSelect.hidden = false;
    for (const a of bundle.apps) {
      const opt = document.createElement("option");
      opt.value = a.id;
      opt.textContent = a.title;
      appSelect.appendChild(opt);
    }
    const shared = document.createElement("option");
    shared.value = "__shared__";
    shared.textContent = "Shared by apps";
    appSelect.appendChild(shared);
    appSelect.addEventListener("change", (e) => {
      const v = e.target.value;
      if (currentView === "explorer") return;
      if (!v) { cy.elements().removeClass("dim"); return; }
      applyDim((n) => {
        const apps = appsOfNode(n.id());
        if (v === "__shared__") return apps.length > 1;
        return n.id() === v || apps.includes(v) || (n.data("layer") !== "metadata" && !apps.length);
      });
    });
  }
  document.getElementById("search").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    if (currentView === "explorer") {
      document.querySelectorAll("#index-list .item").forEach((el) => {
        el.style.display = !q || el.textContent.toLowerCase().includes(q) || el.dataset.id.includes(q) ? "block" : "none";
      });
      return;
    }
    q ? applyDim((n) => {
      const d = n.data();
      return ((d.label || "") + " " + d.id + " " + (d.tags || []).join(" ")).toLowerCase().includes(q);
    }) : cy.elements().removeClass("dim");
  });

  showView(new URLSearchParams(location.search).get("view") || "lanes");
})();
