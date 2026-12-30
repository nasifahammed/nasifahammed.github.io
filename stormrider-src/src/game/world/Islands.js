import * as THREE from 'three';
import { patchMaterial } from '../render/materials.js';
import { Kit, box, cyl } from './BoatModel.js';
import { commonUniforms, COMMON_GLSL, setWaterLayer } from '../render/globals.js';

// x, z, radius, height, seed
const NEAR = [
  [-205, 325, 84, 40, 1], [-185, -255, 96, 52, 2], [255, 170, 150, 92, 3], [-745, 330, 130, 76, 4],
  [-700, -350, 160, 104, 5], [140, -680, 118, 60, 6], [-290, 830, 150, 84, 7],
];
const STACKS = [
  [62, -95, 13, 17, 11], [78, -72, 7, 9, 12], [-86, 215, 11, 15, 13], [-232, 470, 10, 13, 14], [-604, 395, 15, 25, 15],
  [-425, 330, 12, 14, 16], [-250, 60, 13, 19, 17], [-372, -110, 12, 16, 18], [-520, -300, 14, 22, 19],
  [-340, -500, 13, 18, 20], [-130, -430, 11, 14, 21], [60, 330, 14, 24, 22],
];
const FAR = [
  [2100, 1500, 620, 300, 31], [900, 2900, 760, 360, 32], [-2100, 2300, 700, 330, 33], [-3300, -300, 820, 420, 34],
  [-1500, -2600, 640, 260, 35], [1700, -2300, 780, 340, 36], [3600, -500, 900, 380, 37],
];

function hash2(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y);
  const f = x - i, g = y - j;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const a = hash2(i, j, s), b = hash2(i + 1, j, s), c = hash2(i, j + 1, s), d = hash2(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function ridged(x, y, s, oct) {
  let a = 0.5, r = 0, w = 1;
  for (let o = 0; o < oct; o++) {
    let n = 1 - Math.abs(noise(x, y, s + o * 7) * 2 - 1);
    n *= n * w;
    w = Math.min(Math.max(n * 1.8, 0), 1);
    r += n * a;
    a *= 0.5;
    x = x * 2.03 + 11.3;
    y = y * 2.03 - 4.7;
  }
  return r;
}
const ss = THREE.MathUtils.smoothstep;

function islandHeight([cx, cz, r, h, seed], x, z, oct = 5) {
  const dx = (x - cx) / r;
  const dz = (z - cz) / r;
  const d0 = Math.hypot(dx, dz);
  if (d0 > 1.7) return -40;
  const warp = noise(dx * 2.1 + 9, dz * 2.1 - 3, seed) * 0.55 + noise(dx * 5.3, dz * 5.3, seed + 3) * 0.2 - 0.36;
  const d = d0 + warp;
  const small = r < 20;
  const cliff = small ? ss(1.02 - d, 0, 0.55) : ss(0.86 - d, 0, 0.16);
  const shelf = ss(1.45 - d, 0, 0.7);
  const rd = ridged(dx * (small ? 1.2 : 1.9) + seed, dz * (small ? 1.2 : 1.9) - seed, seed, oct);
  const dome = Math.max(0, 1 - Math.max(d, 0));
  const body = cliff * (0.24 + 0.36 * rd) + dome ** 1.25 * (0.32 + 0.75 * rd) * cliff;
  return -26 * (1 - shelf) - 2.5 + cliff * 2.5 + body * h * 1.15;
}

export function terrainHeight(x, z) {
  let m = -40;
  for (const i of NEAR) if (Math.hypot(x - i[0], z - i[1]) < i[2] * 1.7) m = Math.max(m, islandHeight(i, x, z));
  for (const i of STACKS) if (Math.hypot(x - i[0], z - i[1]) < i[2] * 1.7) m = Math.max(m, islandHeight(i, x, z));
  return m;
}

function islandMesh(spec, material, res) {
  const [cx, cz, r] = spec;
  const half = r * 1.45;
  const n = res + 1;
  const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = cx + (i / res - 0.5) * 2 * half;
      const z = cz + (j / res - 0.5) * 2 * half;
      const o = (j * n + i) * 3;
      pos[o] = x; pos[o + 1] = islandHeight(spec, x, z, r > 400 ? 6 : 5); pos[o + 2] = z;
    }
  }
  const idx = [];
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      if (Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) < -16) continue;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, material);
}

export const SEABED_SIZE = 2600;
export function bakeSeabed(res = 512) {
  const data = new Uint16Array(res * res);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const x = ((i + 0.5) / res - 0.5) * SEABED_SIZE;
      const z = ((j + 0.5) / res - 0.5) * SEABED_SIZE;
      const edge = i === 0 || j === 0 || i === res - 1 || j === res - 1;
      data[j * res + i] = THREE.DataUtils.toHalfFloat(edge ? 40 : -terrainHeight(x, z));
    }
  }
  const t = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return { texture: t, size: SEABED_SIZE };
}

/** Lighthouse with a sweeping beam, sited on the island beside the first straight. */
function lighthouse() {
  const k = new Kit();
  const prof = [[4.2, 0], [4.0, 1.2], [3.1, 1.6], [2.0, 20], [2.0, 20.2], [3.0, 20.8], [3.0, 21.1], [1.5, 21.1]];
  k.add(new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(...p)), 32), '#d9d6cd', [0.7, 0]);
  for (const y of [6, 13]) k.add(cyl(2.92 - (y - 1.6) * 0.0598 + 0.02, 3.06 - (y - 1.6) * 0.0598 + 0.02, 3, 32), '#9c2f22', [0.6, 0], { p: [0, y, 0] });
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; k.add(cyl(0.04, 0.04, 1.1, 5), '#2a2d30', [0.5, 0.6], { p: [Math.cos(a) * 2.8, 21.6, Math.sin(a) * 2.8] }); }
  k.add(new THREE.TorusGeometry(2.8, 0.05, 6, 32), '#2a2d30', [0.5, 0.6], { p: [0, 22.15, 0], r: [Math.PI / 2, 0, 0] });
  k.add(cyl(1.25, 1.25, 2.3, 16), '#ffd9a0', [0.3, 0, 5], { p: [0, 22.4, 0] });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.add(box(0.12, 2.4, 0.12, 0.02, 1), '#1c1f22', [0.5, 0.5], { p: [Math.cos(a) * 1.4, 22.4, Math.sin(a) * 1.4] }); }
  k.add(new THREE.ConeGeometry(1.9, 1.7, 20), '#9c2f22', [0.5, 0.1], { p: [0, 24.4, 0] });
  k.add(box(7, 3.4, 5, 0.1, 1), '#c9c6bd', [0.8, 0], { p: [6.4, 1.2, 0] });
  k.add(new THREE.CylinderGeometry(0.1, 3.6, 2.2, 4, 1), '#4a2a24', [0.8, 0], { p: [6.4, 3.9, 0], r: [0, Math.PI / 4, 0], s: [1.45, 1, 1.05] });
  k.add(box(0.9, 1, 0.1, 0.02, 1), '#ffc36b', [0.5, 0, 2.5], { p: [5.2, 1.6, 2.5] });
  return k.buildOpen();
}

export class Islands {
  constructor(scene, quality) {
    this.group = new THREE.Group();
    this.rock = patchMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0 }), { rock: true });
    const q = quality.terrain;
    for (const s of NEAR) this.group.add(islandMesh(s, this.rock, Math.round(150 * q)));
    for (const s of STACKS) this.group.add(islandMesh(s, this.rock, Math.round(46 * q)));
    for (const s of FAR) this.group.add(islandMesh(s, this.rock, Math.round(110 * q)));
    this.colliders = STACKS.map(([x, z, r]) => ({ x, z, r: r * 0.95 }));

    const kitMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true }), { kit: true });
    this.kitMat = kitMat;
    const lh = new THREE.Mesh(lighthouse(), kitMat);
    // Seat it on the highest ground on the track-facing side.
    let best = [255, 170, -99];
    for (let i = 0; i < 400; i++) {
      const a = (i / 400) * Math.PI * 14;
      const r = (i / 400) * 95;
      const x = 225 + Math.cos(a) * r * 0.6, z = 130 + Math.sin(a) * r * 0.6;
      const h = terrainHeight(x, z);
      if (h > best[2]) best = [x, z, h];
    }
    lh.position.set(best[0], best[2] - 1.5, best[1]);
    this.group.add(lh);
    this.lamp = lh.position.clone().add(new THREE.Vector3(0, 22.4, 0));

    const beamGeo = new THREE.PlaneGeometry(1, 1, 1, 1).translate(0.5, 0, 0);
    this.beamMat = new THREE.ShaderMaterial({
      uniforms: commonUniforms(),
      vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position.x*260.,position.y*mix(1.6,34.,position.x),0.,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vW; ${COMMON_GLSL}
        void main(){ float v=abs(vUv.y-.5)*2.; float a=pow(1.-v,2.2)*pow(1.-vUv.x,1.7);
        float f=1.-fogAmount(cameraPosition,vW); gl_FragColor=vec4(vec3(1.,.86,.62)*a*(.35+.9*uRain)*.55*f,1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    this.beam = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(beamGeo, this.beamMat);
      m.rotation.order = 'YXZ';
      m.rotation.y = i < 2 ? 0 : Math.PI;
      m.rotation.x = i % 2 ? Math.PI / 2 : 0;
      m.frustumCulled = false;
      this.beam.add(m);
    }
    this.beam.position.copy(this.lamp);

    this.group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
    setWaterLayer(this.group);
    scene.add(this.group, this.beam);
  }

  update(time) { this.beam.rotation.y = time * 0.55; }

  dispose() {
    this.group.traverse((o) => o.geometry && o.geometry.dispose());
    this.rock.dispose();
    this.kitMat.dispose();
    this.beamMat.dispose();
  }
}
