// Hangar: load the map, build the world, and draw only when something changes.
import * as THREE from "three";
import { createWorld, detectQuality } from "./world.js";
import { layout, reconcileLayout } from "./layout.js";
import { Building, buildIsland, buildSheds, createShared, decorate, islandGeometry, setModelStyle, currentModelStyle, setSizeBy, currentSizeBy } from "./city.js";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { lensById, pending, CHANGE, LAYERS } from "./lenses.js";
import { createUI } from "./ui.js";
import { icon } from "./icons.js";
import { sound } from "./sound.js";
import { createLife } from "./life.js";
import { clamp, easeInOut, lerp } from "./util.js";
import { api, embedded, tellHost, listenHost, applyPalette } from "./host.js";
import { createHarbors } from "./harbors.js";
import { fitWorld, homeView } from "./camera-view.js";
import { bindWorldPinch } from "./world-pinch.js";
import { dressIsland, createEnvironment, disposeEnvironment } from "./environments.js";
import { composeWorld } from "./composition.js";
import { WORLD_STYLES, worldStyleById } from "./world-styles.js";
import { projectMeasurementText } from "./project-size.js";

const params = new URLSearchParams(location.search);
document.body.classList.toggle("hangar-embedded", embedded);
let hostHidden = false;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const loading = document.getElementById("loading");

async function loadDoc() {
  try {
    const r = await fetch(api("/api/atlas"), { cache: "no-store" });
    if (r.ok) return { doc: await r.json(), local: true };
  } catch {}
  const r = await fetch("atlas.json", { cache: "no-store" });
  if (!r.ok) throw new Error("No map data. Start Hangar with `py engine/main.py`, or publish one with `py engine/main.py publish`.");
  return { doc: await r.json(), local: false };
}

async function boot() {
  if (embedded && ["repo", "tools"].includes(params.get("pane"))) {
    const { doc } = await loadDoc();
    const { startProjectPane } = await import("./project-pane.js");
    return startProjectPane(doc, params);
  }
  const quality = detectQuality(params.get("quality"));
  if (quality.tier === "none") throw new Error("This browser cannot draw 3D (WebGL is off). Try another browser, or turn on hardware acceleration.");
  const { doc, local } = await loadDoc();
  if (!doc.repos?.length) throw new Error("The map is empty. Run `py engine/main.py scan` and reload.");
  const app = start(doc, local, quality);
  window.atlas = app; // for the console and for tests
}

function start(doc, local, quality) {
  const canvas = document.getElementById("scene");
  const world = createWorld(canvas, document.getElementById("labels"), quality);
  const { scene, camera, controls } = world;
  const shadows = quality.tier === "high";
  document.body.classList.toggle("lite", quality.tier === "low");

  // ---------- build ----------
  let savedStyle;
  try { savedStyle = localStorage.getItem("bt-world-style"); } catch { /* storage may be unavailable */ }
  setModelStyle(params.get("style") || savedStyle);
  const plan = layout(doc);
  const shared = createShared();
  const islands = [], buildings = [], byRepo = new Map();
  for (const spot of plan.islands) {
    const isl = buildIsland(spot, shared, shadows);
    isl.shadows = shadows;
    scene.add(isl.group);
    islands.push(isl);
    const here = [];
    for (const cell of spot.cells) {
      const b = new Building(cell.repo, cell, isl, shared, shadows);
      b.onMap = !cell.repo.hidden;
      buildings.push(b);
      here.push(b);
      byRepo.set(cell.repo.id, b);
    }
    isl.sheds = buildSheds(isl, here, shared, shadows);
    addScenery(isl);
    isl.buildings = here;
    isl.group.visible = here.some(b => b.onMap);
    isl.label.addEventListener("click", (e) => { e.stopPropagation(); focusIsland(isl); });
  }
  let viewPlan = composeWorld(plan, currentModelStyle()), environment = null, environmentSignature = "";
  const islandMeshes = [];
  world.frame(viewPlan.extent);
  const life = createLife(world, islands, quality);
  function dressWorld() {
    const style = currentModelStyle();
    viewPlan = composeWorld(plan, style);
    if (Math.abs(world.extent - viewPlan.extent) > 0.01) world.frame(viewPlan.extent);
    for (const island of islands) {
      const g = viewPlan.groups.get(island.spot.id);
      island.presentation = g;
      island.group.position.set(g.x, g.y, g.z);
      island.tag.position.set(g.label.x, g.label.y, g.label.z);
      for (const b of island.buildings) {
        const p = viewPlan.projects.get(b.repo.id);
        if (!p) continue;
        b.group.position.set(p.x, p.y, p.z);
        if (p.heading !== null) b.group.rotation.y = p.heading;
        if (!b.nameTag) {
          const tag = document.createElement("button"); tag.className = "project-name"; tag.textContent = b.repo.name;
          tag.addEventListener("click", event => { event.stopPropagation(); select(b.repo, { fly: true }); });
          b.nameTag = new CSS2DObject(tag); b.nameTag.position.y = b.height + 1.3; b.nameTag.visible = false; b.group.add(b.nameTag);
        }
        if (b.nameTag) {
          b.nameTag.element.title = projectMeasurementText(b.repo, b.sizeBy);
          b.nameTag.element.classList.toggle("is-unmeasured", !b.hasMeasurement);
        }
      }
      dressIsland(island, style);
    }
    const signature = JSON.stringify([style, [...viewPlan.groups], [...viewPlan.projects], doc.repos.map(r => [r.id, !!r.hidden, r.topics])]);
    if (signature !== environmentSignature) {
      disposeEnvironment(environment); environment = createEnvironment(world, plan, viewPlan); environmentSignature = signature;
    }
    islandMeshes.splice(0, islandMeshes.length, ...(style === "buildings" ? islands.flatMap(i => [i.rock, i.plots]) : environment.children.filter(o => o.userData.ground)));
    life.setVisible(style === "buildings");
    harbors?.setVisible(style === "buildings");
    document.body.classList.toggle("world-space", ["galaxy", "constellation", "neural", "fleet"].includes(style));
    world.setStyle(style);
    canvas.setAttribute("aria-label", `${worldStyleById(style).name}: a spatial view of your projects. Use search or the project list to reach any project.`);
  }
  const harbors = embedded ? createHarbors(islands) : null;
  dressWorld();
  const pickables = buildings.flatMap((b) => b.pickables);
  const pennants = buildings.filter((b) => b.pennant).map((b) => b.pennant);

  // A small marker over every building with something waiting: uncommitted, to push, to pull, pull requests.
  const markers = [];
  function updateMarker(b) {
    const p = pending(b.repo);
    if (!p.any) {
      if (b.marker) { markers.splice(markers.indexOf(b.marker), 1); b.marker.removeFromParent(); b.marker = null; }
      return;
    }
    const tag = b.marker?.element || document.createElement("button");
    tag.className = "pending";
    tag.title = [p.dirty && `${p.dirty} uncommitted`, p.push && "not pushed", p.pull && "needs a pull", p.prs && `${p.prs} pull requests`].filter(Boolean).join(", ");
    tag.innerHTML = [
      p.dirty ? `<span style="--c:${CHANGE.commit}">${icon("edit")}${p.dirty}</span>` : "",
      p.push ? `<span style="--c:${CHANGE.push}">${icon("up")}</span>` : "",
      p.pull ? `<span style="--c:${CHANGE.pull}">${icon("down")}</span>` : "",
      p.prs ? `<span style="--c:${CHANGE.prs}">${icon("pr")}${p.prs}</span>` : "",
    ].join("");
    if (b.marker) return;
    tag.addEventListener("click", (e) => { e.stopPropagation(); select(b.repo, { fly: true }); });
    const obj = new CSS2DObject(tag);
    obj.userData.repo = b.repo.id;
    obj.position.set(0, Math.max(b.height, b.flagTop || 0) + 2.6, 0);
    obj.visible = false;
    b.group.add(obj);
    b.marker = obj;
    markers.push(obj);
  }
  for (const b of buildings) updateMarker(b);

  // Markers are HTML: cheap at rest, costly in motion (a layout and repaint per frame each). They hide while the
  // camera moves and come back when it rests, so moving costs what it did before there were markers.
  let markersShown = true, labelsDirty = true;
  function syncMarkers() {
    labelsDirty = true;
  }

  // A green tag over every repo whose app is running on this machine, in every lens; kept fresh from /api/apps.
  const runMarks = new Map();
  const workMarks = new Map();
  let workSignature = "";
  let lastJobs = [];
  function showWork(jobs) {
    lastJobs = Array.isArray(jobs) ? jobs : [];
    const active = new Map((Array.isArray(jobs) ? jobs : []).filter(j => ["running", "stopping"].includes(j.state)).map(j => [j.repo, j]));
    const signature = JSON.stringify([...active].map(([repo, j]) => [repo, j.id, j.provider, j.state]));
    if (signature === workSignature) return;
    workSignature = signature;
    harbors?.setWork([...active.values()]);
    for (const b of buildings) {
      const job = active.get(b.repo.id);
      let marker = workMarks.get(b.repo.id);
      if (job && !marker) {
        const tag = document.createElement("button");
        tag.className = "work-mark";
        marker = new CSS2DObject(tag);
        marker.position.set(0, Math.max(b.height, b.flagTop || 0) + 4.6, 0);
        b.group.add(marker);
        workMarks.set(b.repo.id, marker);
        tag.addEventListener("click", (e) => { e.stopPropagation(); select(b.repo, { fly: true }); tellHost("job", { id: marker.userData.job }); });
      }
      if (marker) {
        marker.userData.live = !!job;
        if (job) {
          marker.userData.job = job.id;
          const label = `${job.provider === "claude" ? "Claude" : "Codex"} · ${job.state === "stopping" ? "stopping" : "working"}`;
          if (marker.element.textContent !== label) marker.element.textContent = label;
        }
      }
    }
    if (state.lens === "working" || state.lens === "default") setLens(state.lens);
    syncMarkers(); wake();
  }
  let appTimer;
  async function refreshApps() {
    clearTimeout(appTimer);
    try {
      const s = await (await fetch(api("/api/apps"), { cache: "no-store" })).json();
      app.apps = s;
      const running = new Map(s.apps.map((a) => [a.repo, a.running.map((x) => ({ ...x, repo: a.repo }))]));
      let touched = false;
      for (const b of buildings) {
        const live = (b.repo.members ?? [b.repo]).flatMap((r) => running.get(r.id) ?? []);
        let mk = runMarks.get(b.repo.id);
        if (live.length && !mk) {
          const tag = document.createElement("button");
          tag.className = "run-mark";
          tag.addEventListener("click", (e) => {
            e.stopPropagation();
            const port = Number(e.target.closest?.("[data-port]")?.dataset.port);
            // A project in several repositories: the app belongs to the one that runs it.
            const owner = mk.userData.running?.find((x) => x.port === port)?.repo;
            if (port && app.canControlApps !== false) appAction("open", owner ? { ...b.repo, id: owner } : b.repo, { port, how: "window" });
            else select(b.repo, { fly: true });
          });
          mk = new CSS2DObject(tag);
          mk.position.set(0, Math.max(b.height, b.flagTop || 0) + (b.marker ? 4.8 : 2.6), 0);
          b.group.add(mk);
          runMarks.set(b.repo.id, mk);
        }
        if (mk) {
          mk.userData.running = live;
          const ports = live.map((x) => `:${x.port}`).join(" ");
          if (mk.userData.ports !== ports) {  // touch the page only when something changed
            const pictured = (b.repo.sites || []).find((s) => s.logo), logo = pictured?.logo;
            mk.element.innerHTML = (logo ? `<img class="logo" alt="" src="${api(`/api/logo?repo=${encodeURIComponent(pictured.repo ?? b.repo.id)}&v=${logo.hash}`)}">` : icon("play"))
              + live.map((x) => `<span class="port" data-port="${Number(x.port)}" title="Open :${Number(x.port)} in its own window">:${Number(x.port)}</span>`).join("");
            mk.element.title = `${b.repo.name} is running · click a port to open it`;
            mk.userData.ports = ports;
            mk.userData.live = live.length > 0;
            touched = true;
          }
        }
      }
      if (touched) { syncMarkers(); wake(); }
      ui.apps(s);
    } catch { /* the server is restarting: try again shortly */ }
    if (document.hidden || hostHidden) return;
    const busy = app.apps?.apps?.some((a) => Object.values(a.jobs || {}).some((j) => j.state === "starting"));
    appTimer = setTimeout(refreshApps, busy ? 2000 : 8000);
  }
  /** Start, stop or open a repo's app; the server picks the command and the process. */
  async function appAction(action, repo, extra = {}) {
    try {
      const res = await post("/api/apps", { action, repo: repo.id, ...extra });
      ui.toast({ start: `Starting ${repo.name}`, stop: `Stopped ${repo.name}`, open: `Opening ${repo.name}` }[action] || "Done");
      setTimeout(refreshApps, 700);
      return res;
    } catch (e) { ui.toast(e.message, true); }
  }


  const ringGeo = new THREE.RingGeometry(3.6, 4.3, 48).rotateX(-Math.PI / 2);
  const selRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: "#ff8a3d", transparent: true, opacity: 0.95, depthWrite: false }));
  const hoverRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, depthWrite: false }));
  selRing.visible = hoverRing.visible = false;
  const selTagEl = document.createElement("div");
  selTagEl.className = "selected-tag";
  const selTag = new CSS2DObject(selTagEl);
  selTag.visible = false;
  selRing.renderOrder = hoverRing.renderOrder = 2;

  // ---------- state ----------
  const state = {
    lens: "map", layers: { ...LAYERS }, night: 0, nightTarget: 0, time: null, hover: null, selected: null, fly: null, filter: null, framing: "world",
    dirty: true, lastInput: performance.now(), autoRotate: quality.tier !== "low" && !reducedMotion,
    moving: new Set(), renderMs: [], downgraded: false, started: performance.now(),
  };

  const app = {
    doc, local, world, islands, buildings, quality,
    setLens, select, deselect, setTime, toggleNight, open, changes, sync, appAction, apps: null, rescan, copy, saveNotes, setAttention, sound,
    setStyle, get style() { return currentModelStyle(); }, get composition() { return viewPlan; }, get environment() { return environment; }, home: () => goHome(),
    focusIsland: (id) => { const isl = islands.find((i) => i.spot.id === id); if (isl) focusIsland(isl); },
    step: (d) => {
      const b = state.selected;
      if (!b) return;
      const list = b.island.buildings.filter(item => item.onMap !== false), next = list[(list.indexOf(b) + d + list.length) % list.length];
      if (!next) return;
      select(next.repo, { fly: true });
    },
  };
  const ui = createUI(app);

  // Keep scene objects and the camera alive across catalog changes. Only plots
  // belonging to changed islands need new instances; the terrain stays put.
  const footprint = spot => JSON.stringify(spot.cells.map(c => [c.repo.id, c.x, c.z]));
  const surfaces = spot => JSON.stringify(spot.cells.map(c => [c.repo.id, !!c.repo.hidden, !!c.repo.onMachine, c.repo.sites]));
  const buildingShape = repo => JSON.stringify([repo.stage, repo.empty, repo.sizeKB, repo.commitCount, repo.family, repo.recency, repo.homepage, repo.openPRs, repo.sites]);
  for (const isl of islands) {
    isl.footprint = footprint(isl.spot); isl.surfaces = surfaces(isl.spot); isl.radius = isl.spot.radius;
  }
  function addScenery(isl) {
    if (isl.scenery) {
      isl.scenery.traverse(mesh => {
        if (!mesh.isInstancedMesh) return;
        mesh.dispose();
        if (mesh.material !== shared.pole) mesh.material.dispose();
      });
      isl.scenery.removeFromParent();
    }
    isl.scenery = new THREE.Group();
    isl.group.add(isl.scenery);
    decorate({ ...isl, group: isl.scenery }, shared, shadows, quality.tier === "low");
  }
  function updateCatalog(fresh) {
    if (!Array.isArray(fresh?.repos) || !Array.isArray(fresh?.families)) return;
    Object.assign(doc, fresh);
    reconcileLayout(plan, doc);
    for (const b of buildings) b.onMap = false;
    for (const spot of plan.islands) {
      let isl = islands.find(i => i.spot.id === spot.id);
      if (!isl) {
        isl = buildIsland(spot, shared, shadows); isl.shadows = shadows;
        scene.add(isl.group); islands.push(isl);
        isl.label.addEventListener("click", e => { e.stopPropagation(); focusIsland(isl); });
        harbors?.add(isl);
      }
      isl.buildings = [];
      for (const cell of spot.cells) {
        let b = byRepo.get(cell.repo.id);
        // A scan may change one building's size or extra folders. Replace only
        // that building; organization-only edits reuse the existing geometry.
        if (b && (buildingShape(b.repo) !== buildingShape(cell.repo) || b.style !== currentModelStyle() || b.sizeBy !== currentSizeBy())) {
          const old = b;
          b = new Building(cell.repo, cell, isl, shared, shadows);
          buildings.splice(buildings.indexOf(old), 1, b); byRepo.set(cell.repo.id, b);
          for (const mesh of old.pickables) pickables.splice(pickables.indexOf(mesh), 1);
          pickables.push(...b.pickables);
          if (old.pennant) pennants.splice(pennants.indexOf(old.pennant), 1);
          if (b.pennant) pennants.push(b.pennant);
          if (old.marker) { markers.splice(markers.indexOf(old.marker), 1); old.marker.removeFromParent(); }
          for (const map of [runMarks, workMarks]) {
            const marker = map.get(cell.repo.id);
            if (marker) { marker.removeFromParent(); map.delete(cell.repo.id); }
          }
          if (state.selected === old) { state.selected = b; b.group.add(selTag); selTag.position.y = Math.max(b.height, b.flagTop || 0) + 2.4; }
          if (state.hover === old) setHover(null);
          state.moving.delete(old);
          old.group.removeFromParent();
          for (const material of old.facades) { material.map?.dispose(); material.emissiveMap?.dispose(); material.dispose(); }
          for (const material of old.solids) material.dispose();
          old.beam?.material.dispose();
          old.halo?.material.dispose();
          if (old.nameTag) { old.nameTag.element.remove(); old.nameTag.removeFromParent(); }
          for (const { material } of old.visualMaterials || []) material.dispose();
          for (const geometry of old.formGeometries || []) geometry.dispose();
          old.group.traverse(mesh => { if (mesh.isLineSegments) mesh.geometry.dispose(); });
        }
        if (!b) {
          b = new Building(cell.repo, cell, isl, shared, shadows);
          buildings.push(b); byRepo.set(cell.repo.id, b);
          pickables.push(...b.pickables);
          if (b.pennant) pennants.push(b.pennant);
        }
        const movedFamily = b.island !== isl;
        b.repo = cell.repo; b.cell = cell; b.island = isl;
        if (movedFamily) isl.environmentKey = null;
        b.onMap = !cell.repo.hidden;
        if (b.group.parent !== isl.group) isl.group.add(b.group);
        b.group.position.set(cell.x, 0.6, cell.z);
        b.setNight(state.night);
        updateMarker(b);
        isl.buildings.push(b);
      }
      const visible = isl.buildings.filter(b => b.onMap);
      isl.group.visible = visible.length > 0;
      // Preserve the current bobbing offset as well as the horizontal position.
      isl.group.position.x = spot.x; isl.group.position.z = spot.z;
      isl.label.querySelector("b").textContent = spot.family.name;
      isl.label.querySelector("i").textContent = visible.length;
      if (isl.radius !== spot.radius) {
        isl.rock.geometry.dispose();
        isl.rock.geometry = islandGeometry(spot.radius, spot.seed, isl.color);
        isl.tag.position.z = -spot.radius * 0.92;
        isl.radius = spot.radius;
      }
      const shape = footprint(spot), surface = surfaces(spot);
      if (isl.footprint !== shape) { addScenery(isl); isl.footprint = shape; }
      if (isl.surfaces !== surface) {
        const old = isl.plots;
        isl.plots = new THREE.InstancedMesh(shared.geo.plot, old.material, Math.max(1, visible.length));
        isl.plots.count = visible.length; isl.plots.receiveShadow = shadows; isl.plots.userData.island = spot;
        const matrix = new THREE.Matrix4(), color = isl.color.clone().lerp(new THREE.Color("#d8d2c2"), 0.5);
        visible.forEach((b, index) => {
          isl.plots.setMatrixAt(index, matrix.makeTranslation(b.cell.x, 0.3, b.cell.z));
          isl.plots.setColorAt(index, b.repo.onMachine ? color.clone().lerp(new THREE.Color("#fff4d6"), 0.35) : color.clone().multiplyScalar(0.94));
        });
        old.removeFromParent(); old.dispose(); isl.group.add(isl.plots);
        if (isl.sheds) { isl.sheds.removeFromParent(); isl.sheds.dispose(); isl.sheds.material.dispose(); }
        isl.sheds = buildSheds(isl, visible, shared, shadows);
        isl.surfaces = surface;
      }
    }
    for (const b of buildings) if (!b.onMap) b.apply();
    rank.clear();
    [...islands].filter(i => i.group.visible).sort((a, b) => b.buildings.filter(x => x.onMap).length - a.buildings.filter(x => x.onMap).length).forEach((isl, i) => rank.set(isl, i));
    if (state.selected?.onMap === false) { state.fly = null; controls.enabled = true; deselect(); }
    else if (state.selected) {
      const b = state.selected;
      b.island.group.add(selRing); selRing.position.copy(b.group.position); selRing.position.y += 0.08;
    }
    setHover(null);
    workSignature = ""; showWork(lastJobs);
    setLens(state.lens); setTime(state.time);
    if (local) refreshApps();
    dressWorld();
    if (state.selected) { selRing.position.copy(state.selected.group.position); selRing.position.y += 0.08; }
    if (state.selected) describeSelection(state.selected);
    highlightRelations(state.selected?.repo.id);
    selRing.visible = !!state.selected && !["constellation", "neural"].includes(currentModelStyle());
    cullLabels(); wake();
  }

  function setStyle(id) {
    if (!setModelStyle(id)) return;
    try { localStorage.setItem("bt-world-style", id); } catch { /* this visit only */ }
    updateCatalog(doc);
    document.getElementById("world-style").value = id;
    tellHost("style", { style: id });
    if (!state.framing) state.framing = state.selected ? "project" : "world";
    reframe(900);
    wake();
  }
  // The standalone world has the same choices; the embedded host supplies its own chooser.
  const styleSelect = document.getElementById("world-style");
  for (const style of WORLD_STYLES) {
    const option = document.createElement("option"); option.value = style.id; option.textContent = style.name; styleSelect.append(option);
  }
  styleSelect.value = currentModelStyle();
  styleSelect.addEventListener("change", () => setStyle(styleSelect.value));

  // ---------- camera ----------
  const included = b => b?.onMap !== false && b?.target.born > 0 && (!state.filter || state.filter.has(b.repo.id));
  function modelPoints(b) {
    b.island.group.updateWorldMatrix(true, false);
    const transform = new THREE.Matrix4().compose(b.group.position, b.group.quaternion, new THREE.Vector3().setScalar(b.formScale))
      .premultiply(b.island.group.matrixWorld);
    return corners(b.modelBounds).map(p => p.applyMatrix4(transform));
  }
  function corners({ min, max }) {
    return [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new THREE.Vector3(x, y, z))));
  }
  function framePoints(points, theta, phi, padding) {
    const center = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
    const aspect = (canvas.clientWidth || 1000) / (canvas.clientHeight || 700);
    const radius = fitWorld(points.map(p => p.clone().sub(center)), theta, phi, aspect, THREE.MathUtils.degToRad(camera.fov), padding);
    controls.maxDistance = Math.max(260, viewPlan.extent * 3.5, radius * 1.25);
    return { target: center, radius, theta, phi };
  }
  function home(group) {
    const style = currentModelStyle(), whole = !group && !state.filter && state.time == null;
    const items = (group?.buildings || buildings).filter(included);
    const points = items.flatMap(modelPoints);
    if (style === "buildings" && (whole || group)) {
      for (const island of group ? [group] : islands) {
        if (island.group.visible) points.push(...corners(new THREE.Box3().setFromObject(island.rock)));
      }
    } else if (style === "airplanes" && whole) {
      const apron = new THREE.Box3();
      for (const part of environment?.children || []) if (!part.userData.ground) apron.expandByObject(part);
      if (!apron.isEmpty()) points.push(...corners(apron));
    }
    if (!points.length) {
      const fallback = homeView(viewPlan.extent, embedded, canvas.clientWidth, canvas.clientHeight);
      return { ...fallback, target: new THREE.Vector3(fallback.target.x, fallback.target.y, fallback.target.z) };
    }
    const padding = group || !whole ? { minimum: 26, padX: 4, padY: 7 } : undefined;
    return framePoints(points, viewPlan.theta, viewPlan.phi, padding);
  }
  function projectFrame(b) {
    // Look across the gate from the open apron so the pier cannot hide the plane.
    const theta = b.style === "airplanes" ? (b.group.rotation.y > 0 ? -0.72 : -Math.PI + 0.72) : viewPlan.theta;
    const view = framePoints(modelPoints(b), theta, .98, { minimum: 24, padX: 2.4, padY: 5 });
    view.target = besideCard(view.target, view.radius, view.phi, view.theta);
    return view;
  }
  function reframe(duration = 0) {
    if (!state.framing) return;
    const view = state.framing === "project" && state.selected
      ? projectFrame(state.selected)
      : home(typeof state.framing === "object" ? state.framing : null);
    if (duration) flyTo(view.target, view.radius, view.phi, duration, view.theta);
    else { state.fly = null; controls.enabled = true; place(view); }
  }
  const sphericalOf = (pos, target) => new THREE.Spherical().setFromVector3(pos.clone().sub(target));
  function place(view) {
    controls.target.copy(view.target);
    camera.position.copy(view.target).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(view.radius, view.phi, view.theta)));
    camera.lookAt(view.target);
    controls.update();
  }
  function flyTo(target, radius, phi, ms = 1100, targetTheta) {
    if (![target.x, target.y, target.z, radius].every(Number.isFinite) || radius <= 0) return;
    if (ms >= 900 && state.ready) sound.fly();
    const from = sphericalOf(camera.position, controls.target);
    if (!(from.radius > 0)) from.radius = radius;
    const theta = Number.isFinite(targetTheta) ? targetTheta : from.theta;
    state.fly = {
      t0: performance.now(), ms: reducedMotion ? 1 : ms,
      fromTarget: controls.target.clone(), toTarget: target.clone(),
      from: { r: from.radius, phi: from.phi, theta: from.theta },
      to: { r: radius, phi: phi ?? clamp(from.phi, 0.7, 1.1), theta },
    };
    state.autoRotate = false;
    controls.enabled = false;
    setHover(null);
    ui.tip(null);
    wake();
  }
  function stepFly(now) {
    const f = state.fly;
    const k = easeInOut(clamp((now - f.t0) / f.ms, 0, 1));
    const target = f.fromTarget.clone().lerp(f.toTarget, k);
    const r = Math.exp(lerp(Math.log(f.from.r), Math.log(f.to.r), k));
    const lift = Math.sin(k * Math.PI) * 0.12;
    const s = new THREE.Spherical(r, clamp(lerp(f.from.phi, f.to.phi, k) - lift, 0.15, 1.35), lerp(f.from.theta, f.to.theta, k));
    controls.target.copy(target);
    camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(s));
    camera.lookAt(target);
    if (k >= 1) {
      state.fly = null;
      controls.enabled = true;
      controls.update();
    }
  }
  /** Aim a little to the right of the subject when the card is open, so the subject lands in the visible part. */
  function besideCard(target, radius, phi, theta = sphericalOf(camera.position, controls.target).theta) {
    const card = document.getElementById("card");
    if (card.hidden || !innerWidth || !innerHeight) return target; // a window with no size has no "beside"
    if (innerWidth < 860) {
      // A bottom sheet: aim nearer the camera on the ground so the subject rises into the open sky above it.
      const toward = new THREE.Vector3(Math.sin(theta), 0, Math.cos(theta));
      const unitsPerPx = (2 * radius * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / innerHeight;
      return target.clone().addScaledVector(toward, (card.offsetHeight / 2) * unitsPerPx / Math.cos(phi));
    }
    const dir = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, phi, theta));
    const right = new THREE.Vector3().crossVectors(dir.negate(), camera.up).normalize();
    const unitsPerPx = (2 * radius * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / innerHeight;
    return target.clone().addScaledVector(right, (card.offsetWidth / 2 + 7) * unitsPerPx);
  }
  const focusBuilding = (b) => {
    state.framing = "project";
    const view = projectFrame(b);
    flyTo(view.target, view.radius, view.phi, 1100, view.theta);
  };
  function focusIsland(isl, notify = true) {
    deselect(false);
    ui.showDistrict(isl.spot);
    if (notify) tellHost("district", { family: isl.spot.id });
    state.framing = isl;
    reframe(1100);
  }

  // ---------- lenses, time, night ----------
  function setLens(id) {
    const lens = lensById(id);
    if (state.ready && lens.id !== state.lens) sound.click();
    state.lens = lens.id;
    for (const b of buildings) {
      const target = lens.target(b.repo, b, state.layers);
      if (lens.id === "default" && state.layers.work && workMarks.get(b.repo.id)?.userData.live) target.glow = 1;
      if (lens.id === "working") {
        target.dim = workMarks.get(b.repo.id)?.userData.live ? 0 : 0.85;
        target.glow = workMarks.get(b.repo.id)?.userData.live ? 1 : 0;
      }
      if (state.filter && !state.filter.has(b.repo.id)) target.dim = Math.max(target.dim, 0.9);
      b.setTarget(target);
      state.moving.add(b);
    }
    ui.showLens(lens.id === "default" ? "map" : lens.id);
    syncMarkers();
    if (currentModelStyle() === "buildings" && ["where", "map", "default"].includes(lens.id)) for (const i of islands) i.sheds && (i.sheds.visible = true);
    wake();
  }
  function setTime(t, user) {
    state.time = t;
    for (const b of buildings) {
      const born = Date.parse(b.repo.createdAt || b.repo.lastActivity || "");
      b.setTarget({ born: t == null ? 1 : Number.isFinite(born) && born <= t ? 1 : 0 });
      state.moving.add(b);
    }
    for (const i of islands) if (i.sheds) i.sheds.visible = t == null && currentModelStyle() === "buildings";
    if (state.selected && state.selected.target.born <= 0) deselect();
    highlightRelations(state.hover?.repo.id || state.selected?.repo.id);
    if (user) state.autoRotate = false;
    wake();
  }
  function toggleNight(force) {
    state.nightTarget = force ?? (state.nightTarget > 0.5 ? 0 : 1);
    sound.night(state.nightTarget > 0.5);
    ui.showNight(state.nightTarget > 0.5);
    try { localStorage.setItem("atlas.night", String(state.nightTarget)); } catch {}
    wake();
  }

  // ---------- selection ----------
  function describeSelection(b) {
    const measurement = projectMeasurementText(b.repo, currentSizeBy());
    selTagEl.title = `${b.repo.name} · ${measurement}`;
  }
  function select(repo, { fly = false } = {}) {
    const b = byRepo.get(repo.id);
    if (!b || b.onMap === false) return;
    state.selected = b;
    b.island.group.add(selRing);
    selRing.position.copy(b.group.position); selRing.position.y += 0.08;
    selRing.visible = !["constellation", "neural"].includes(currentModelStyle());
    selTagEl.textContent = repo.name;
    describeSelection(b);
    b.group.add(selTag);
    selTag.position.set(0, Math.max(b.height, b.flagTop || 0) + 2.4, 0);
    selTag.visible = true;
    syncMarkers();
    sound.pick();
    if (!reducedMotion) { b.state.hover = 2.4; b.setTarget({ hover: state.hover === b ? 1 : 0 }); state.moving.add(b); }
    ui.showRepo(repo);
    tellHost("select", { repo: repo.id });
    highlightRelations(repo.id);
    ui.toggleList(false);
    history.replaceState(null, "", `#repo=${encodeURIComponent(repo.id)}`);
    if (fly) focusBuilding(b);
    wake();
  }
  function deselect(clearHash = true) {
    state.selected = null;
    if (state.framing === "project") state.framing = null;
    selRing.visible = false;
    selTag.visible = false;
    selTag.removeFromParent();
    syncMarkers();
    ui.hideCard();
    tellHost("select", { repo: null });
    highlightRelations(null);
    if (clearHash) history.replaceState(null, "", location.pathname + location.search);
    wake();
  }

  // ---------- picking ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let pointer = null, down = null;
  const pick = (x, y) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, false).find(({ object }) => {
      const b = object.userData.building;
      return b?.group.visible && included(b);
    });
    if (hit) return { building: hit.object.userData.building };
    const land = ray.intersectObjects(islandMeshes, false).find(h => h.object.visible && h.object.parent.visible);
    return land ? { island: islands.find((i) => i.spot === land.object.userData.island) } : {};
  };
  let relatedProjects = new Set();
  function highlightRelations(id) {
    relatedProjects = environment?.userData.focus?.(id, key => included(byRepo.get(key))) || new Set();
    syncMarkers(); wake();
  }
  function setHover(b) {
    if (state.hover === b) return;
    if (state.hover) { state.hover.setTarget({ hover: 0 }); state.moving.add(state.hover); }
    state.hover = b;
    if (b) {
      b.setTarget({ hover: 1 });
      state.moving.add(b);
      b.island.group.add(hoverRing);
      hoverRing.position.copy(b.group.position); hoverRing.position.y += 0.06;
    }
    hoverRing.visible = !!b && b !== state.selected && !["constellation", "neural"].includes(currentModelStyle());
    highlightRelations(b?.repo.id || state.selected?.repo.id);
    document.body.classList.toggle("hovering", !!b);
    wake();
  }
  canvas.addEventListener("pointermove", (e) => { pointer = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerleave", () => { pointer = null; setHover(null); ui.tip(null); });
  canvas.addEventListener("pointerdown", (e) => {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    document.body.classList.add("dragging");
    interacted();
  });
  window.addEventListener("pointerup", () => document.body.classList.remove("dragging"));
  canvas.addEventListener("click", (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const p = pick(e.clientX, e.clientY);
    if (p.building) select(p.building.repo, { fly: true });
    else if (p.island) focusIsland(p.island);
    else deselect();
  });
  canvas.addEventListener("dblclick", (e) => {
    const p = pick(e.clientX, e.clientY);
    if (p.building) return;
    const hit = ray.intersectObjects(islandMeshes, false).find(h => h.object.visible && h.object.parent.visible);
    if (hit) flyTo(hit.point, Math.max(controls.minDistance * 1.6, camera.position.distanceTo(controls.target) * 0.5));
  });
  // A right click opens actions; a right drag still rotates the world.
  canvas.addEventListener("contextmenu", (e) => {
    if (!embedded) return;
    e.preventDefault();
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const target = pick(e.clientX, e.clientY);
    if (target.building) tellHost("context", { repo: target.building.repo.id, x: e.clientX, y: e.clientY });
    else if (target.island) tellHost("island-context", { family: target.island.spot.id });
  });
  document.getElementById("labels").addEventListener("contextmenu", e => {
    if (!embedded) return;
    const label = e.target.closest(".district-label");
    const island = islands.find(i => i.label === label);
    if (island) { e.preventDefault(); tellHost("island-context", { family: island.spot.id }); }
  });
  function pinchZoom(pinch) {
    let deltaY = pinch.deltaY;
    if (Number.isFinite(pinch.scaleRatio) && pinch.scaleRatio > 0) {
      // Convert Safari's magnification to wheel pixels for our vendored controls,
      // retaining their cursor anchor and min/max distance limits.
      deltaY = Math.log(pinch.scaleRatio) / (Math.log(0.95) * controls.zoomSpeed * 0.01);
    }
    if (!Number.isFinite(deltaY) || deltaY === 0) return;
    state.fly = null; controls.enabled = true; interacted();
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new WheelEvent("wheel", {
      deltaY, deltaMode: 0, cancelable: true,
      clientX: Number.isFinite(pinch.clientX) ? pinch.clientX : rect.left + rect.width / 2,
      clientY: Number.isFinite(pinch.clientY) ? pinch.clientY : rect.top + rect.height / 2,
    }));
    wake();
  }
  bindWorldPinch(document, pinchZoom, event => !!event.target?.closest?.("#scene, #labels"));

  controls.addEventListener("start", () => { state.framing = null; interacted(); ui.tip(null); });
  controls.addEventListener("change", () => (state.dirty = true));

  function interacted() {
    state.lastInput = performance.now();
    if (state.autoRotate) state.autoRotate = false;
    if (!document.getElementById("hint").hidden && performance.now() - state.started > 1500) ui.hideHint();
    wake();
  }

  // ---------- keys and the pad ----------
  controls.listenToKeyEvents(window);
  const turn = (a) => {
    state.framing = null;
    const s = sphericalOf(camera.position, controls.target);
    flyTo(controls.target.clone(), s.radius, s.phi, 420, s.theta + a);
  };
  const zoom = (f) => {
    state.framing = null;
    const s = sphericalOf(camera.position, controls.target);
    flyTo(controls.target.clone(), clamp(s.radius * f, controls.minDistance, controls.maxDistance), s.phi, 380);
  };
  const goHome = (notify = true) => { deselect(); if (notify) tellHost("district", { family: null }); state.framing = "world"; reframe(1100); };
  const PAD = { in: () => zoom(0.7), out: () => zoom(1.4), left: () => turn(Math.PI / 4), right: () => turn(-Math.PI / 4), home: goHome };
  for (const b of document.querySelectorAll(".pad button")) b.addEventListener("click", () => { interacted(); PAD[b.dataset.pad](); });
  document.querySelector(".brand").addEventListener("click", (e) => { e.preventDefault(); goHome(); });
  window.addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === "/") { e.preventDefault(); if (embedded) tellHost("search"); else document.getElementById("q").focus(); }
    else if (k === "Escape") { if (!document.getElementById("list").hidden) ui.toggleList(false); else deselect(); ui.hideHint(); }
    else if (k >= "1" && k <= "5") setLens(["map", "changes", "where", "activity", "shipped"][+k - 1]);
    else if (k === "n" || k === "N") toggleNight();
    else if (k === "m" || k === "M") document.getElementById("btn-sound").click();
    else if ((k === "[" || k === "]") && state.selected) app.step(k === "]" ? 1 : -1);
    else if (k === "l" || k === "L") ui.toggleList();
    else if (k === "h" || k === "H") goHome();
    else if (k === "q" || k === "Q") turn(Math.PI / 6);
    else if (k === "e" || k === "E") turn(-Math.PI / 6);
    else if (k === "+" || k === "=") zoom(0.75);
    else if (k === "-" || k === "_") zoom(1.33);
    else if (k === "f" || k === "F") state.selected && focusBuilding(state.selected);
    else if (k === "?") document.getElementById("btn-help").click();
    else return;
    interacted();
  });

  // ---------- local actions ----------
  async function post(path, body) {
    const r = await fetch(api(path), { method: "POST", headers: { "Content-Type": "application/json", "X-Hangar": "1", "X-Hangar": "1" }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    return data;
  }
  async function open(repo, site, how, intent) {
    const a = (doc.apps || []).find((x) => x.id === how);
    try {
      await post("/api/open", { repo: repo.id, site, with: how, intent });
      ui.toast(a?.kind === "agent" ? `Starting ${a.name} in ${repo.name}` : how === "folder" ? "Opening the folder" : `Opening in ${a?.name || how}`);
    } catch (e) { ui.toast(e.message, true); }
  }
  /** Pull or push repos (the server decides which folders), then let the map offer itself fresh when the rescan ends. */
  async function sync(action, repos) {
    const { results } = await post("/api/git", { action, repos });
    ui.scanning(true, "Updating the map...");
    const watch = async () => {
      const s = await (await fetch(api("/api/status"), { cache: "no-store" })).json().catch(() => ({}));
      if (s.scanning) return setTimeout(watch, 1500);
      ui.scanning(false);
      if (s.generatedAt && s.generatedAt !== doc.generatedAt) ui.news();
    };
    setTimeout(watch, 1500);
    return results;
  }
  /** The exact files, commits and pull requests waiting on a repo, read live by the local server. */
  async function changes(repo) {
    const r = await fetch(api(`/api/changes?repo=${encodeURIComponent(repo.id)}`), { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }
  async function rescan() {
    try {
      await post("/api/rescan", { github: true });
      ui.scanning(true, "Scanning GitHub and this machine...");
      ui.toast("Scanning GitHub and this machine");
      const was = doc.generatedAt;
      const poll = async () => {
        const s = await (await fetch(api("/api/status"), { cache: "no-store" })).json();
        if (s.scanning) return setTimeout(poll, 1500);
        ui.scanning(false);
        if (s.error) return ui.toast(s.error, true);
        if (s.generatedAt !== was) location.reload();
      };
      setTimeout(poll, 1500);
    } catch (e) { ui.toast(e.message, true); }
  }
  /** Focus, Park, Hide or none: saved in the spine, then the map is redrawn around it. */
  async function setAttention(repo, state) {
    try {
      const fields = state === "hidden" ? { hidden: true } : state === null && repo.hidden ? { hidden: false } : { focus: state === "focus", parked: state === "parked" };
      await post("/api/notes", { repo: repo.id, fields });
      ui.toast({ focus: "Marked as Focus", parked: "Parked · category preserved", hidden: "Off the map" }[state] || "Updated · category preserved");
      const keep = state === "hidden" ? "" : `#repo=${encodeURIComponent(repo.id)}`;
      setTimeout(() => { location.replace(location.pathname + location.search + keep); location.reload(); }, 450);
    } catch (e) { ui.toast(e.message, true); }
  }
  async function saveNotes(repo, fields) {
    const before = repo.family;
    const res = await post("/api/notes", { repo: repo.id, fields });
    Object.assign(repo, res.repo);
    ui.toast("Saved");
    if (res.repo.family !== before) return location.reload();
    ui.showRepo(repo);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); ui.toast("Copied"); } catch { ui.toast("Copy failed", true); }
  }

  // ---------- loop ----------
  function wake() { state.dirty = true; }
  const ambient = () => quality.tier !== "low" && !reducedMotion && !document.hidden && !hostHidden && performance.now() - state.lastInput < 45000;
  let last = performance.now(), labelTick = 0, lastDraw = 0, sharpAt = 0, soft = false, lastMove = 0;
  const lastCam = new THREE.Vector3(), lastTarget = new THREE.Vector3();
  const fullRatio = world.renderer.getPixelRatio();
  function loop(now) {
    requestAnimationFrame(loop);
    if (hostHidden || document.hidden) { last = now; return; }
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    let changed = state.dirty, ambientOnly = !state.dirty, moved = false, labelsNow = false;
    if (state.fly) { stepFly(now); changed = true; ambientOnly = false; moved = true; }
    if (!Number.isFinite(camera.position.x + camera.position.y + camera.position.z + controls.target.x + controls.target.y + controls.target.z)) {
      // Never leave the camera lost in NaN (it can only draw black from there): go back to the whole map.
      state.fly = null;
      controls.enabled = true;
      place(home());
      changed = true;
      moved = true;
    }
    if (state.autoRotate && !state.fly && performance.now() - state.started < 90000) {
      const s = sphericalOf(camera.position, controls.target);
      s.theta += dt * 0.035;
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s));
      camera.lookAt(controls.target);
      changed = true;
      labelsNow = true;  // slow enough to keep the markers, at the ambient 30 frames a second
    }
    if (controls.enabled && controls.update(dt)) {
      changed = true;
      ambientOnly = false;
      // The tail of a drag's glide is too slow to notice: the markers come back during it, not after it.
      const step = camera.position.distanceTo(lastCam) + controls.target.distanceTo(lastTarget);
      if (step > 0.0015 * camera.position.distanceTo(controls.target)) moved = true;
    }
    lastCam.copy(camera.position);
    lastTarget.copy(controls.target);
    if (moved) lastMove = now;
    const resting = now - lastMove > 160;
    if (resting !== markersShown) { markersShown = resting; cullLabels(); changed = true; ambientOnly = false; }
    if (Math.abs(state.nightTarget - state.night) > 0.001) {
      state.night = lerp(state.night, state.nightTarget, 1 - Math.exp(-dt * 3.2));
      if (Math.abs(state.nightTarget - state.night) < 0.003) state.night = state.nightTarget;
      world.setNight(state.night);
      for (const b of buildings) b.setNight(state.night);
      life.setNight(state.night);
      changed = true;
      ambientOnly = false;
    }
    if (state.moving.size) {
      for (const b of state.moving) if (!b.step(dt)) state.moving.delete(b);
      changed = true;
      ambientOnly = false;
    }
    if (ambient()) {
      const t = now / 1000;
      world.drift(t);
      life.update(t);
      if (currentModelStyle() === "buildings") for (const i of islands) i.group.position.y = i.spot.y + Math.sin(t * 0.35 + i.bob) * 0.5;
      const pulse = 0.75 + Math.sin(t * 2.4) * 0.25;
      shared.beacon.color.setRGB(1, 0.91 * pulse + 0.09, 0.66 * pulse + 0.1);
      shared.red.color.setRGB(Math.sin(t * 3) > 0 ? 1 : 0.35, 0.22, 0.2);
      if (selRing.visible) selRing.material.opacity = 0.65 + Math.sin(t * 4) * 0.3;
      changed = true;
    }
    if (pointer && !state.fly) {
      const p = pick(pointer.x, pointer.y);
      setHover(p.building || null);
      ui.tip(p.building?.repo, pointer.x, pointer.y, p.building && projectMeasurementText(p.building.repo, currentSizeBy()));
      pointer = null;
    }
    // On the light tier, draw at reduced resolution while things move and once more at full size when they stop.
    if (quality.tier === "low") {
      if (changed && !soft) { world.renderer.setPixelRatio(fullRatio * 0.6); world.resize(); soft = true; }
      if (changed) sharpAt = now + 180;
      else if (soft && now >= sharpAt) { world.renderer.setPixelRatio(fullRatio); world.resize(); soft = false; changed = true; }
    }
    if (!changed) return;
    // Pennants turn to face the camera, so a flag is never seen edge-on.
    if (pennants.length) {
      const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      const flutter = ambient() ? now / 1000 : 0;
      pennants.forEach((p, i) => (p.rotation.y = az + (flutter ? Math.sin(flutter * 2.2 + i) * 0.18 : 0)));
    }
    // Slow ambient motion (clouds, bobbing, beacons) needs no more than 30 frames a second.
    if (ambientOnly && now - lastDraw < 33) return;
    lastDraw = now;
    if (labelsDirty || ++labelTick % 6 === 0 || state.fly) cullLabels();
    const t0 = performance.now();
    world.render(labelsNow || !ambientOnly);  // the ambient drift alone never needs the labels laid out again
    watch(performance.now() - t0);
    state.dirty = false;
  }

  // Far out, only the bigger districts keep their names; zoom in and the rest appear.
  const bySize = [...islands].sort((a, b) => b.spot.cells.length - a.spot.cells.length);
  const rank = new Map(bySize.map((isl, i) => [isl, i]));
  const measuredLabels = new WeakMap();
  function cullLabels() {
    labelsDirty = false;
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const toolbar = embedded ? width <= 790 ? 102 : 49 : 4;
    const d = camera.position.distanceTo(controls.target);
    const overview = buildings.length > 25 && (state.framing === "world" && !state.filter || d > viewPlan.extent * 0.95);
    const badgeLayer = state.lens === "changes" || (state.lens === "default" && state.layers.attention);
    const layer = id => state.lens !== "default" || state.layers[id];
    const occupied = [];
    const point = new THREE.Vector3();
    const placeLabel = (object, force = false, group = false) => {
      if (!object) return false;
      object.getWorldPosition(point).project(camera);
      const x = (point.x + 1) * width / 2, y = (1 - point.y) * height / 2;
      const text = object.element.textContent || "";
      const measured = measuredLabels.get(object.element);
      if (object.element.isConnected && measured?.text !== text) {
        measuredLabels.set(object.element, { text, width: object.element.offsetWidth, height: object.element.offsetHeight });
      }
      const size = measuredLabels.get(object.element);
      const w = Math.max(36, size?.width || text.length * 7 + 25) + 9;
      const h = Math.max(22, size?.height || 25) + 6;
      const inView = point.z >= -1 && point.z <= 1 && x >= w / 2 && x <= width - w / 2
        && y >= h / 2 + toolbar && y <= height - h / 2 - 12;
      // The selected name may cover other labels, never the buttons over the map.
      if (force ? y < h / 2 + toolbar : (!inView || occupied.some(r => Math.abs(x - r.x) * 2 < w + r.w && Math.abs(y - r.y) * 2 < h + r.h))) {
        object.visible = false;
        return false;
      }
      occupied.push({ x, y, w, h });
      object.visible = true;
      if (group) object.element.inert = false;
      return true;
    };
    for (const m of markers) m.visible = false;
    for (const m of runMarks.values()) m.visible = false;
    for (const m of workMarks.values()) m.visible = false;
    for (const b of buildings) if (b.nameTag) b.nameTag.visible = false;
    if (state.selected && selTag.visible) {
      placeLabel(selTag, true);
      if (markersShown && included(state.selected)) {
        const work = workMarks.get(state.selected.repo.id), run = runMarks.get(state.selected.repo.id);
        const working = work?.userData.live && layer("work") && placeLabel(work);
        if (!working && run?.userData.live && layer("apps")) placeLabel(run);
      }
    }

    const groups = [...islands].sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity));
    let shownGroups = 0;
    for (const island of groups) {
      const members = island.buildings.filter(b => b.onMap !== false && b.target.born > 0 && (!state.filter || state.filter.has(b.repo.id)));
      const waiting = badgeLayer && overview ? members.filter(b => b.marker).length : 0;
      const summary = waiting ? ` · ${waiting} waiting` : "";
      if (island.label.querySelector("i").textContent !== members.length + summary) {
        island.label.querySelector("i").textContent = members.length + summary;
        island.label.setAttribute("aria-label", `Explore ${island.spot.family.name}, ${members.length} projects${summary}`);
      }
      island.tag.visible = false;
      island.label.inert = true;
      island.label.classList.remove("far");
      if (members.length && shownGroups < (width < 600 ? 6 : 22) && placeLabel(island.tag, false, true)) shownGroups++;
    }
    if (!markersShown) return;

    const candidates = buildings.filter(b => b.group.visible && (!state.filter || state.filter.has(b.repo.id)))
      .map(b => ({ b, distance: camera.position.distanceTo(b.group.getWorldPosition(point)) }))
      .sort((a, b) => Number(b.b === state.hover) - Number(a.b === state.hover)
        || Number(relatedProjects.has(b.b.repo.id)) - Number(relatedProjects.has(a.b.repo.id))
        || a.distance - b.distance);
    let shown = 0;
    for (const { b, distance } of candidates) {
      if (shown >= (width < 600 ? 9 : 18)) break;
      const id = b.repo.id, engaged = b === state.selected || b === state.hover;
      const focused = engaged || relatedProjects.has(id);
      const close = distance * 0.013 < b.formScale * Math.max(5, b.height);
      const run = runMarks.get(id), work = workMarks.get(id);
      if (work?.visible || run?.visible) continue;
      if (work?.userData.live && layer("work") && placeLabel(work)) { shown++; continue; }
      if (run?.userData.live && layer("apps") && (!overview || focused || shown < 2) && placeLabel(run)) { shown++; continue; }
      if (overview && !focused) continue;
      const badge = badgeLayer && b !== state.selected && (close || focused) ? b.marker : null;
      if (badge && placeLabel(badge)) { shown++; continue; }
      if (b.nameTag && b !== state.selected && (close || focused) && placeLabel(b.nameTag)) {
        b.nameTag.element.classList.toggle("is-related", relatedProjects.has(id));
        shown++;
      }
    }
  }

  /** If drawing is slow on the high tier, drop shadows and bloom once, and say so. */
  function watch(ms) {
    if (state.downgraded || quality.tier !== "high") return;
    state.renderMs.push(ms);
    if (state.renderMs.length < 60) return;
    const avg = state.renderMs.reduce((a, b) => a + b, 0) / state.renderMs.length;
    state.renderMs = [];
    if (avg < 26) return;
    state.downgraded = true;
    world.lite();
    ui.toast("Switched to lighter graphics to keep things smooth");
  }

  // ---------- go ----------
  window.addEventListener("resize", () => { world.resize(); reframe(); syncMarkers(); wake(); });
  document.addEventListener("visibilitychange", wake);
  world.resize();
  let night = params.get("night");
  if (night == null) try { night = localStorage.getItem("atlas.night"); } catch {}
  const hour = new Date().getHours();
  const startNight = night != null ? +night > 0.5 : hour < 6 || hour >= 19;
  state.night = state.nightTarget = startNight ? 1 : 0;
  world.setNight(state.night);
  for (const b of buildings) b.setNight(state.night);
  life.setNight(state.night);
  life.update(0);
  ui.showNight(startNight);
  place(home());
  setLens(params.get("lens") || (local ? "changes" : "map"));
  for (const b of buildings) {
    Object.assign(b.state, { dim: b.target.dim, glow: b.target.glow, born: b.target.born });
    b.state.tint.copy(b.target.tint);
    if (b.state.ghost !== b.target.ghost) b.setGhost((b.state.ghost = b.target.ghost));
    b.apply();
  }
  state.moving.clear();

  function freshVisit() {
    try {
      const last = +localStorage.getItem("atlas.lastOpen") || 0;
      localStorage.setItem("atlas.lastOpen", String(Date.now()));
      return Date.now() - last > 30 * 60000;
    } catch { return true; }
  }
  const deep = decodeURIComponent((location.hash.match(/repo=([^&]+)/) || [])[1] || "");
  if (deep && byRepo.has(deep)) setTimeout(() => select(byRepo.get(deep).repo, { fly: true }), 400);
  else if (quality.tier !== "low" && !reducedMotion && innerWidth > 0 && innerHeight > 0 && freshVisit()) {
    // The opening: the camera sweeps in from high above while the city rises, island by island from the middle out.
    // Only on a fresh visit: reloading after a rescan should not make anyone wait for it again.
    const t0 = performance.now();
    for (const b of buildings) {
      const d = Math.hypot(b.island.spot.x + b.cell.x, b.island.spot.z + b.cell.z);
      b.state.born = 0;
      b.apply();
      b.delayUntil = t0 + 350 + d * 4 + (b.cell.x * 7 + b.cell.z * 3) % 90;
      b.setTarget({ born: 1 });
      state.moving.add(b);
    }
    const h = home();
    place({ ...h, radius: h.radius * 1.85, phi: 0.36, theta: h.theta - 0.6 });
    flyTo(h.target, h.radius, h.phi, 2800, h.theta);
    state.autoRotate = true;
  }

  const notes = (doc.warnings || []).map((w) => w.replace(/[<>&]/g, ""));
  if (quality.software) notes.push("Your browser is drawing 3D on the processor, so Hangar is using light graphics. Turn on <b>hardware acceleration</b> in the browser's settings for the full view.");
  if (notes.length) ui.notice(`${icon(quality.software && notes.length === 1 ? "cpu" : "alert")}<span>${notes.join("<br>")}</span>`);
  let seen = false;
  try { seen = localStorage.getItem("atlas.hint") === "1"; localStorage.setItem("atlas.hint", "1"); } catch {}
  if (!seen) ui.showHint();

  if (local) refreshApps();
  document.addEventListener("visibilitychange", () => { if (local && !document.hidden) refreshApps(); });

  // While Hangar runs locally it rescans in the background; offer the new map instead of reloading under the person.
  if (local) {
    const check = async () => {
      try {
        if (hostHidden || document.hidden) { setTimeout(check, 60000); return; }
        const s = await (await fetch(api("/api/status"), { cache: "no-store" })).json();
        if (!s.scanning && s.generatedAt && s.generatedAt !== doc.generatedAt) ui.news();
        else setTimeout(check, 60000);
      } catch { setTimeout(check, 120000); }
    };
    setTimeout(check, 60000);
  }
  state.ready = true;
  listenHost((message) => {
    if (message.type === "catalog") updateCatalog(message.doc);
    if (message.type === "select") {
      const repo = byRepo.get(message.repo)?.repo;
      if (repo) select(repo, { fly: true });
      else if (message.repo === null) deselect();
    }
    if (message.type === "lens" && ["default", "map", "changes", "where", "activity", "shipped", "working"].includes(message.lens)) setLens(message.lens);
    if (message.type === "layers" && message.layers && typeof message.layers === "object") {
      for (const id of Object.keys(LAYERS)) state.layers[id] = message.layers[id] === undefined ? LAYERS[id] : !!message.layers[id];
      if (state.lens === "default") setLens("default"); else syncMarkers();
      wake();
    }
    if (message.type === "district") {
      const island = islands.find(i => i.spot.id === message.family);
      // The host already applied this choice. Echoing it can erase a newer search.
      if (island) focusIsland(island, false); else if (message.family === null) goHome(false);
    }
    if (message.type === "filter") {
      state.filter = Array.isArray(message.repos) ? new Set(message.repos.filter(id => typeof id === "string")) : null;
      setLens(state.lens);
      highlightRelations(state.hover?.repo.id || state.selected?.repo.id);
      if (state.framing && state.framing !== "project") reframe();
    }
    if (message.type === "theme") {
      toggleNight(message.night ? 1 : 0);
      const palette = applyPalette(message.palette);
      harbors?.setColors(palette);
      if (/^#[0-9a-f]{6}$/i.test(palette.door || "")) selRing.material.color.set(palette.door);
      wake();
    }
    if (message.type === "pinch") pinchZoom(message);
    if (message.type === "style") setStyle(message.style);
    if (message.type === "size" && setSizeBy(message.by)) { updateCatalog(doc); reframe(); }
    if (message.type === "map-controls") document.body.classList.toggle("show-map-controls", !!message.visible);
    if (message.type === "work") showWork(message.jobs);
    if (message.type === "visibility") {
      hostHidden = !message.visible;
      if (hostHidden) { clearTimeout(appTimer); state.autoRotate = false; }
      else { world.resize(); wake(); if (local) refreshApps(); }
    }
  });
  requestAnimationFrame(loop);
  world.render();
  tellHost("ready");
  setTimeout(() => { loading.classList.add("gone"); document.body.classList.remove("booting"); }, 60);
  setTimeout(() => loading.remove(), 800);
  return app;
}

// Installable: the service worker, and an Install button whenever the browser offers to install Hangar.
if (!embedded && "serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Hangar: offline shell unavailable", e));
}
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  const b = document.getElementById("btn-install");
  b.innerHTML = `${icon("download")}<span>Install app</span>`;
  b.hidden = false;
  b.onclick = async () => {
    b.hidden = true;
    await installPrompt.prompt();
    installPrompt = null;
  };
});
window.addEventListener("appinstalled", () => (document.getElementById("btn-install").hidden = true));

boot().catch((e) => {
  tellHost("error", { message: String(e.message || e) });
  loading.classList.add("error");
  loading.innerHTML = `<p>${String(e.message || e).replace(/[<>&]/g, "")}</p>`;
  console.error(e);
});
