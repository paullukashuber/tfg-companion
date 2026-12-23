// 3D view of one structure, built from the same quads the game draws.
import * as THREE from '../vendor/three.module.min.js';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { db, getJson } from './data.js';

let assets, assetsFor;
function loadAssets() {
  if (assetsFor !== db.meta.key) {
    assetsFor = db.meta.key;
    assets = Promise.all([getJson('meshes.json'), new THREE.TextureLoader().loadAsync(`data/blocks.png?v=${encodeURIComponent(db.meta.key)}`)]).then(([json, texture]) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.flipY = false;
      // Quads arrive as strings to keep the export small; split each mesh only when it is first used.
      const parsed = new Map();
      const mesh = i => {
        let m = parsed.get(i);
        if (!m) parsed.set(i, m = { opaque: !!json.meshes[i].o, quads: json.meshes[i].q.map(q => q.split(',').map(Number)) });
        return m;
      };
      return { mesh, sprites: json.sprites, texture, width: texture.image.width, height: texture.image.height };
    });
    assets.catch(() => { assetsFor = null; });
  }
  return assets;
}

const SIDES = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];

export class Viewer {
  constructor(stage, { onHover, onClick }) {
    this.stage = stage;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    stage.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x303b3b);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', () => this.render());
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)), new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.box.visible = false;
    this.scene.add(this.box);
    this.ray = new THREE.Raycaster();
    const canvas = this.renderer.domElement;
    let down = null;
    canvas.addEventListener('pointermove', e => { if (e.buttons) return; const b = this.hit(e); this.outline(b); onHover(b); });
    canvas.addEventListener('pointerleave', () => { this.outline(-1); onHover(-1); });
    canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) { const b = this.hit(e); this.outline(b); onClick(b); } down = null; });
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(stage);
    this.fit();
  }

  fit() {
    const { clientWidth: w, clientHeight: h } = this.stage;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  render() { this.renderer.render(this.scene, this.camera); }

  hit(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), this.camera);
    const hits = this.ray.intersectObjects(this.group.children, false);
    return hits.length ? hits[0].object.userData.blocks[Math.floor(hits[0].faceIndex / 2)] : -1;
  }

  outline(block) {
    const visible = block >= 0;
    if (!visible && !this.box.visible) return;
    this.box.visible = visible;
    if (visible) this.box.position.set(this.shape.at[block * 4] + .5, this.shape.at[block * 4 + 1] + .5, this.shape.at[block * 4 + 2] + .5);
    this.render();
  }

  frame(shape) {
    const [x, y, z] = shape.size, reach = Math.hypot(x, y, z);
    this.controls.target.set(x / 2, y / 2, z / 2);
    // Start in front of the controller, slightly to the side and above.
    const c = shape.controller;
    let dx = -.55, dz = -.8;
    if (c) {
      const edges = [[c[2], 0, -1], [z - 1 - c[2], 0, 1], [c[0], -1, 0], [x - 1 - c[0], 1, 0]].sort((a, b) => a[0] - b[0])[0];
      dx = edges[1] * .85 + (edges[1] ? 0 : -.45); dz = edges[2] * .85 + (edges[2] ? 0 : -.45);
    }
    const d = reach * 1.55 + 1.5;
    this.camera.position.set(x / 2 + dx * d, y / 2 + .5 * d, z / 2 + dz * d);
    this.camera.far = d * 6;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** visible(blockIndex) decides what is drawn, dim(blockIndex) what fades into the background. */
  async show(shape, { visible = () => true, dim = NEVER, reframe = false } = {}) {
    const a = await loadAssets();
    if (this.disposed) return;
    this.shape = shape;
    const n = shape.at.length / 4, solid = new Set(), key = (x, y, z) => x + z * 1000 + y * 1e6;
    for (let i = 0; i < n; i++) if (visible(i) && !dim(i) && a.mesh(shape.cells[shape.at[i * 4 + 3]][0]).opaque) solid.add(key(shape.at[i * 4], shape.at[i * 4 + 1], shape.at[i * 4 + 2]));
    const layers = [0, 1].map(() => ({ position: [], uv: [], color: [], index: [], blocks: [] }));
    const color = new THREE.Color();
    for (let i = 0; i < n; i++) {
      if (!visible(i)) continue;
      const [x, y, z, cell] = shape.at.slice(i * 4, i * 4 + 4), faded = dim(i);
      for (const q of a.mesh(shape.cells[cell][0]).quads) {
        const side = SIDES[q[1]];
        if (side && solid.has(key(x + side[0], y + side[1], z + side[2]))) continue;
        const out = layers[faded ? 1 : q[2]], base = out.position.length / 3, sprite = a.sprites[q[0]];
        // The game's fixed light: top bright, bottom dark, two sides in between.
        const ax = q[9] - q[4], ay = q[10] - q[5], az = q[11] - q[6], bx = q[14] - q[4], by = q[15] - q[5], bz = q[16] - q[6];
        const nx = Math.abs(ay * bz - az * by), ny = az * bx - ax * bz, nz = Math.abs(ax * by - ay * bx);
        const shade = Math.abs(ny) > nx && Math.abs(ny) > nz ? (ny > 0 ? 1 : .55) : nz > nx ? .82 : .66;
        color.setRGB((q[3] >> 16 & 255) / 255 * shade, (q[3] >> 8 & 255) / 255 * shade, (q[3] & 255) / 255 * shade, THREE.SRGBColorSpace);
        for (let v = 0; v < 4; v++) {
          const o = 4 + v * 5;
          out.position.push(x + q[o], y + q[o + 1], z + q[o + 2]);
          out.uv.push((sprite[0] + .01 + q[o + 3] * (sprite[2] - .02)) / a.width, (sprite[1] + .01 + q[o + 4] * (sprite[3] - .02)) / a.height);
          out.color.push(color.r, color.g, color.b);
        }
        out.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        out.blocks.push(i);
      }
    }
    for (const c of this.group.children) { c.geometry.dispose(); c.material.dispose(); }
    this.group.clear();
    layers.forEach((l, i) => {
      if (!l.index.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(l.position, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(l.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(l.color, 3));
      g.setIndex(l.index);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: a.texture, vertexColors: true, side: THREE.DoubleSide, alphaTest: i ? 0 : .1, transparent: !!i, opacity: i && dim !== NEVER ? .35 : 1, depthWrite: !i }));
      m.userData.blocks = l.blocks;
      this.group.add(m);
    });
    this.outline(-1);
    if (reframe) this.frame(shape);
    this.render();
  }

  dispose() {
    this.disposed = true;
    this.resize.disconnect();
    this.controls.dispose();
    for (const c of this.group.children) { c.geometry.dispose(); c.material.dispose(); }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
export const NEVER = () => false;
