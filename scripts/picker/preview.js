// 3D footprint preview for the asset picker.
//
// One grid cell = 1 unit here. The model is scaled by its kit's scale, its
// bounding box is centred on the footprint and its bottom put on the floor,
// the same way the game places it (DESIGN.md §6.2). North is -Z.
//
// Blue box: the footprint (cells the piece claims in the grid).
// Orange box: the model's real size. Anything orange outside blue sticks out.
// Green box and arrows: the way through a passage or doorway wall.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const W = 296,
  H = 260;
const BLUE = 0x2f6fde,
  ORANGE = 0xf08a24,
  GREEN = 0x2fa84f;

let renderer, scene, camera, controls, root;
const loader = new GLTFLoader();
const cache = new Map(); // url -> Promise<THREE.Object3D>
let token = 0;

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(W, H);
  renderer.domElement.style.cssText = "display:block;width:100%;height:auto;border-radius:10px;cursor:grab";
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef0f3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  camera = new THREE.PerspectiveCamera(35, W / H, 0.05, 500);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.addEventListener("change", draw);
  root = new THREE.Group();
  scene.add(root);
}

const draw = () => renderer.render(scene, camera);

function loadModel(url) {
  if (!cache.has(url))
    cache.set(
      url,
      loader
        .loadAsync(url)
        .then((g) => g.scene)
        .catch((e) => {
          cache.delete(url);
          throw e;
        }),
    );
  return cache.get(url);
}

/** Box edges from (x0,y0,z0) to (x1,y1,z1). */
function boxLines(x0, y0, z0, x1, y1, z1, color, dashed = false) {
  const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0));
  const mat = dashed
    ? new THREE.LineDashedMaterial({
        color,
        dashSize: 0.08,
        gapSize: 0.06,
        depthTest: false,
        transparent: true,
      })
    : new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true });
  const lines = new THREE.LineSegments(geo, mat);
  lines.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  if (dashed) lines.computeLineDistances();
  lines.renderOrder = 2;
  return lines;
}

function label(text, color = "#1d2330") {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  ctx.font = "bold 40px system-ui";
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 32, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(0.45, 0.45, 1);
  s.renderOrder = 3;
  return s;
}

/**
 * Shows `url` in `host` with a footprint of `size` = [w, h, d] cells.
 * Returns the model's size in cells after `scale`, as [x, y, z].
 */
export async function showPreview(host, { url, size, scale, uphill, shape, through, clearance }) {
  if (!renderer) init();
  host.replaceChildren(renderer.domElement);
  const mine = ++token;
  const model = await loadModel(url);
  if (mine !== token) return null; // another preview was requested meanwhile

  root.clear();
  const [w, h, d] = size;

  // Ground grid on whole cells, 2 cells beyond the footprint; lines inside the footprint in blue
  const pts = [],
    cols = [];
  const grey = new THREE.Color(0xc9cdd4),
    blue = new THREE.Color(BLUE);
  const line = (x0, z0, x1, z1, c) => {
    pts.push(x0, 0.001, z0, x1, 0.001, z1);
    cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
  };
  for (let x = -2; x <= w + 2; x++) line(x, -2, x, d + 2, grey);
  for (let z = -2; z <= d + 2; z++) line(-2, z, w + 2, z, grey);
  for (let x = 1; x < w; x++) line(x, 0, x, d, blue);
  for (let z = 1; z < d; z++) line(0, z, w, z, blue);
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  gridGeo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  root.add(new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ vertexColors: true })));
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.12, depthWrite: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(w / 2, 0.002, d / 2);
  root.add(floor);
  root.add(boxLines(0, 0, 0, w, h, d, BLUE));

  // The model, scaled and centred on the footprint
  const m = model.clone();
  m.scale.setScalar(scale);
  m.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(m);
  m.position.set(w / 2 - (b.min.x + b.max.x) / 2, -b.min.y, d / 2 - (b.min.z + b.max.z) / 2);
  root.add(m);
  const s = b.getSize(new THREE.Vector3());
  root.add(
    boxLines(w / 2 - s.x / 2, 0, d / 2 - s.z / 2, w / 2 + s.x / 2, s.y, d / 2 + s.z / 2, ORANGE, true),
  );

  // Compass: N is -Z. Uphill arrow for slopes.
  const n = label("N");
  n.position.set(w / 2, 0.05, -1.1);
  root.add(n);
  if (uphill) {
    const dir = { n: [0, 0, -1], e: [1, 0, 0], s: [0, 0, 1], w: [-1, 0, 0] }[uphill];
    const v = new THREE.Vector3(...dir);
    const len = (Math.abs(dir[0]) ? w : d) * 0.8;
    const arrow = new THREE.ArrowHelper(
      v,
      new THREE.Vector3(w / 2, h + 0.05, d / 2).addScaledVector(v, -len / 2),
      len,
      0xc93838,
      0.25,
      0.18,
    );
    arrow.renderOrder = 3;
    arrow.traverse((o) => o.material && Object.assign(o.material, { depthTest: false }));
    root.add(arrow);
  }

  // Way through (passages, doorway walls): green box over the open levels, arrows along it
  let ways = [];
  if (shape === "passage" && through && clearance) ways = through === "both" ? ["ns", "ew"] : [through];
  if (shape === "wall" && clearance) ways = [s.x < s.z ? "ew" : "ns"]; // crosses the thin side of the wall
  if (ways.length) {
    const top = Math.min(clearance, h);
    if (shape === "passage") {
      const open = new THREE.Mesh(
        new THREE.BoxGeometry(w, top, d),
        new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.16, depthWrite: false }),
      );
      open.position.set(w / 2, top / 2, d / 2);
      root.add(open);
      root.add(boxLines(0, 0, 0, w, top, d, GREEN, true));
    } // a doorway wall is thin: arrows only
    for (const way of ways) {
      const v = way === "ns" ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      const len = (way === "ns" ? d : w) + 1.2;
      const mid = new THREE.Vector3(w / 2, Math.min(0.35, top / 2), d / 2);
      for (const sign of [1, -1]) {
        const dir = v.clone().multiplyScalar(sign);
        const arrow = new THREE.ArrowHelper(dir, mid, len / 2, GREEN, 0.25, 0.18);
        arrow.renderOrder = 3;
        arrow.traverse((o) => o.material && Object.assign(o.material, { depthTest: false }));
        root.add(arrow);
      }
    }
  }

  // Frame everything, seen from the south-east and above
  const r = Math.max(w, h, d, s.x, s.y, s.z) * 0.9 + 0.6;
  const target = new THREE.Vector3(w / 2, Math.max(h, s.y) / 2, d / 2);
  camera.position.copy(target).add(new THREE.Vector3(1.1, 0.9, 1.5).normalize().multiplyScalar(r * 2.1));
  controls.target.copy(target);
  controls.update();
  draw();
  return [s.x, s.y, s.z];
}
