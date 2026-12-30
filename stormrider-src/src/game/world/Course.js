import * as THREE from 'three';
import { patchMaterial } from '../render/materials.js';
import { Kit, box, cyl, CHROME } from './BoatModel.js';
import { commonUniforms, COMMON_GLSL, setWaterLayer } from '../render/globals.js';

const RED = '#d3321c';
const GREEN = '#0f8a55';
const WHITE = '#e8e9e6';

// Tall inflatable race buoy that marks each gate.
function gateBuoy(col) {
  const k = new Kit();
  const seg = (y0, y1, r0, r1, c) => k.add(cyl(r1, r0, y1 - y0, 32), c, [0.38, 0.0], { p: [0, (y0 + y1) / 2, 0] });
  k.add(new THREE.SphereGeometry(1.16, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#1b1d20', [0.6, 0], { p: [0, -0.5, 0], s: [1, 0.6, 1] });
  seg(-0.5, 0.35, 1.16, 1.18, '#1b1d20');
  seg(0.35, 1.5, 1.18, 1.08, col);
  seg(1.5, 2.2, 1.08, 1.0, WHITE);
  seg(2.2, 3.3, 1.0, 0.84, col);
  k.add(new THREE.SphereGeometry(0.84, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), col, [0.38, 0], { p: [0, 3.3, 0], s: [1, 0.42, 1] });
  for (const [y, r] of [[0.35, 1.19], [1.5, 1.09], [2.2, 1.01], [3.3, 0.85]]) k.add(new THREE.TorusGeometry(r, 0.035, 8, 40), '#22252a', [0.6, 0], { p: [0, y, 0], r: [Math.PI / 2, 0, 0] });
  k.add(cyl(0.12, 0.16, 0.3, 14), '#c9ced2', CHROME, { p: [0, 3.78, 0] });
  k.add(cyl(0.13, 0.13, 0.22, 14), col === RED ? '#ff2a12' : '#18ff7a', [0.3, 0, 9], { p: [0, 4.02, 0] });
  k.add(cyl(0.16, 0.16, 0.04, 14), '#c9ced2', CHROME, { p: [0, 4.15, 0] });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; k.add(new THREE.TorusGeometry(0.12, 0.025, 6, 14), '#d8dcdf', CHROME, { p: [Math.cos(a) * 1.2, 0.36, Math.sin(a) * 1.2], r: [0, -a, 0] }); }
  return k.buildOpen();
}

// Small steel navigation buoy lining the course.
function navBuoy(col) {
  const k = new Kit();
  k.add(new THREE.LatheGeometry([[0, -0.7], [0.5, -0.6], [0.78, -0.2], [0.80, 0.16], [0.70, 0.30], [0.24, 0.40]].map((p) => new THREE.Vector2(...p)), 24), col, [0.42, 0.1]);
  k.add(new THREE.TorusGeometry(0.80, 0.045, 8, 28), '#1d2024', [0.8, 0], { p: [0, 0.10, 0], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    k.add(cyl(0.022, 0.03, 1.25, 7), col, [0.5, 0.3], { p: [Math.cos(a) * 0.25, 0.95, Math.sin(a) * 0.25], r: [-Math.sin(a) * 0.16, 0, Math.cos(a) * 0.16] });
  }
  k.add(cyl(0.21, 0.21, 0.05, 16), col, [0.5, 0.3], { p: [0, 1.2, 0] });
  k.add(cyl(0.20, 0.24, 0.34, 16), col, [0.45, 0.1], { p: [0, 1.75, 0] });
  k.add(cyl(0.06, 0.06, 0.12, 10), col === RED ? '#ff2a12' : '#18ff7a', [0.3, 0, 6], { p: [0, 1.98, 0] });
  return k.buildOpen();
}

function bannerTexture() {
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 192;
  const c = cv.getContext('2d');
  c.fillStyle = '#0c1116'; c.fillRect(0, 0, 2048, 192);
  const s = 32;
  for (let i = 0; i < 2048 / s; i++) for (let j = 0; j < 6; j++) {
    if (i * s > 560 && i * s < 1488) continue;
    c.fillStyle = (i + j) % 2 ? '#eef0f0' : '#101418';
    c.fillRect(i * s, j * s, s, s);
  }
  c.fillStyle = '#ff5a1f'; c.fillRect(576, 0, 14, 192); c.fillRect(1458, 0, 14, 192);
  c.fillStyle = '#f3f5f5'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'italic 800 128px "Saira Variable", "Arial Narrow", sans-serif';
  c.fillText('STORMRIDER', 1024, 102, 820);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function gantry(half) {
  const k = new Kit();
  const H = 10.5;
  const steel = [0.4, 0.85];
  for (const s of [1, -1]) {
    const x = s * half;
    for (const dz of [1.7, -1.7]) {
      k.add(new THREE.CapsuleGeometry(0.8, 5.2, 8, 20), RED, [0.4, 0], { p: [x + s * 0.4, 0.15, dz], r: [0, 0, Math.PI / 2] });
      k.add(cyl(0.82, 0.82, 0.8, 20), WHITE, [0.4, 0], { p: [x + s * 0.4, 0.15, dz], r: [0, 0, Math.PI / 2] });
    }
    k.add(box(5.4, 0.14, 4.4, 0.03, 1), '#3a4046', [0.7, 0.3], { p: [x + s * 0.4, 0.98, 0] });
    for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) k.add(cyl(0.075, 0.075, H, 8), '#aab0b5', steel, { p: [x + dx, H / 2 + 1, dz] });
    for (let i = 0; i < 9; i++) {
      const y = 1.4 + i * (H / 9);
      const L = Math.hypot(1.2, H / 9);
      const an = Math.atan2(1.2, H / 9) * (i % 2 ? 1 : -1);
      for (const dz of [-0.6, 0.6]) k.add(cyl(0.035, 0.035, L, 6), '#aab0b5', steel, { p: [x, y + H / 18, dz], r: [0, 0, an] });
      for (const dx of [-0.6, 0.6]) k.add(cyl(0.035, 0.035, L, 6), '#aab0b5', steel, { p: [x + dx, y + H / 18, 0], r: [an, 0, 0] });
    }
    k.add(box(0.10, H - 0.6, 0.10, 0.02, 1), '#ff7a33', [0.4, 0, 3.4], { p: [x - s * 0.72, H / 2 + 1, 0] });
  }
  const W = half * 2 + 1.4;
  for (const [dy, dz] of [[0, -0.6], [0, 0.6], [2.1, -0.6], [2.1, 0.6]]) k.add(cyl(0.075, 0.075, W, 8), '#aab0b5', steel, { p: [0, H + dy, dz], r: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 22; i++) k.add(cyl(0.032, 0.032, 2.6, 6), '#aab0b5', steel, { p: [-W / 2 + (i + 0.5) * (W / 22), H + 1.05, i % 2 ? 0.6 : -0.6], r: [0, 0, i % 2 ? 0.62 : -0.62] });
  for (let i = 0; i < 9; i++) {
    const x = -half + (i + 0.5) * ((half * 2) / 9);
    k.add(box(0.5, 0.26, 0.34, 0.05, 2), '#1a1d20', [0.5, 0.4], { p: [x, H - 0.26, 0] });
    k.add(box(0.42, 0.03, 0.26, 0.01, 1), '#ffe2bd', [0.3, 0, 6], { p: [x, H - 0.40, 0] });
  }
  return k.buildOpen();
}

// Ribbon of light arching over the active checkpoint.
const FX_FS = /* glsl */ `
varying vec2 vUv; varying vec3 vW; uniform vec3 uColor; uniform float uOpacity;
${COMMON_GLSL}
void main(){
  float x=vUv.x, y=vUv.y; float edge=smoothstep(0.,.08,y)*smoothstep(1.,.92,y);
  float line=smoothstep(.10,.0,min(y,1.-y));
  float d=abs(x-.5)*2.; float ch=fract(d*26.+abs(y-.5)*1.1+uTime*1.6);
  float chev=smoothstep(.45,.5,ch)*smoothstep(.95,.9,ch)*edge;
  float a=(line*1.0+chev*.42)*uOpacity; float f=1.-fogAmount(cameraPosition,vW);
  gl_FragColor=vec4(uColor*a*2.1*f,a);
}`;
const BEAM_FS = /* glsl */ `
varying vec2 vUv; varying vec3 vW; uniform vec3 uColor; uniform float uOpacity;
${COMMON_GLSL}
void main(){ float v=1.-abs(vUv.x-.5)*2.; float a=pow(v,2.5)*pow(1.-vUv.y,1.6)*uOpacity; float f=1.-fogAmount(cameraPosition,vW)*.7;
  gl_FragColor=vec4(uColor*a*1.5*f,a); }`;
const FX_VS = 'varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }';

class GateFx {
  constructor(half) {
    this.group = new THREE.Group();
    const mat = (fs) => new THREE.ShaderMaterial({
      vertexShader: FX_VS, fragmentShader: fs, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: commonUniforms({ uColor: { value: new THREE.Color('#ff8a3c') }, uOpacity: { value: 1 } }),
    });
    this.mats = [mat(FX_FS), mat(BEAM_FS)];
    const pts = [];
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI; pts.push([Math.cos(a) * half, 3.6 + Math.sin(a) ** 0.7 * 5.4]); }
    const pos = [], uv = [], idx = [];
    pts.forEach(([x, y], i) => {
      pos.push(x, y, -0.55, x, y, 0.55);
      uv.push(i / 40, 0, i / 40, 1);
      if (i < 40) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const arch = new THREE.Mesh(g, this.mats[0]);
    this.group.add(arch);
    this.beams = [];
    for (const s of [1, -1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 34).translate(0, 17, 0), this.mats[1]);
      b.position.set(s * half, 3.4, 0);
      this.beams.push(b);
      this.group.add(b);
    }
    this.group.traverse((o) => { o.renderOrder = 75; });
  }

  place(gate, y, camera) {
    this.group.position.set(gate.pos.x, y, gate.pos.z);
    this.group.rotation.y = Math.atan2(gate.dir.x, gate.dir.z);
    for (const b of this.beams) {
      const p = b.getWorldPosition(new THREE.Vector3());
      b.rotation.y = Math.atan2(camera.position.x - p.x, camera.position.z - p.z) - this.group.rotation.y;
    }
  }

  set(color, opacity) {
    this.mats.forEach((m) => { m.uniforms.uColor.value.set(color); m.uniforms.uOpacity.value = opacity; });
    this.group.visible = opacity > 0.01;
  }
}

/** Everything floating on the circuit: gates, buoys, the start/finish gantry. */
export class Course {
  constructor(scene, track) {
    this.track = track;
    this.group = new THREE.Group();
    this.mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true }), { kit: true, sss: true });
    const left = [], right = [], navL = [], navR = [];
    const at = (s, off) => {
      const p = track.pointAt(s);
      const d = track.dirAt(s);
      return { x: p.x + d.z * off, z: p.z - d.x * off, y: 0, seed: Math.random() * 9 };
    };
    for (const g of track.gates) {
      if (g.index === 0) continue;
      left.push(at(g.s, track.gateHalf));
      right.push(at(g.s, -track.gateHalf));
    }
    const n = Math.round(track.length / 62);
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n;
      if (track.gates.some((g) => Math.abs(((g.s - s + 1.5) % 1) - 0.5) * track.length < 26)) continue;
      navL.push(at(s, 26));
      navR.push(at(s, -26));
    }
    const inst = (geo, list, r, m) => {
      const im = new THREE.InstancedMesh(geo, this.mat, list.length);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.castShadow = true;
      this.group.add(im);
      list.forEach((b) => { b.r = r; b.mass = m; b.push = new THREE.Vector2(); b.vel = new THREE.Vector2(); });
      return { im, list };
    };
    this.sets = [
      inst(gateBuoy(RED), left, 1.25, 1), inst(gateBuoy(GREEN), right, 1.25, 1),
      inst(navBuoy(RED), navL, 0.85, 0.3), inst(navBuoy(GREEN), navR, 0.85, 0.3),
    ];
    this.buoys = this.sets.flatMap((s) => s.list);

    const g0 = track.gates[0];
    this.gantry = new THREE.Group();
    this.gantry.rotation.order = 'YXZ';
    const frame = new THREE.Mesh(gantry(track.gateHalf + 2), this.mat);
    const half = track.gateHalf + 2;
    this.bannerMat = patchMaterial(new THREE.MeshStandardMaterial({ map: bannerTexture(), roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.16 }));
    this.bannerMat.emissiveMap = this.bannerMat.map;
    for (const s of [1, -1]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 - 1.4, 2.1), this.bannerMat);
      b.position.set(0, 11.55, s * 0.72);
      if (s < 0) b.rotation.y = Math.PI;
      this.gantry.add(b);
    }
    this.gantry.add(frame);
    this.gantry.position.copy(g0.pos);
    this.gantry.rotation.y = Math.atan2(g0.dir.x, g0.dir.z);
    this.group.add(this.gantry);
    const d = g0.dir;
    this.posts = [1, -1].map((s) => ({ x: g0.pos.x + d.z * half * s, z: g0.pos.z - d.x * half * s, r: 2.6, fixed: true }));

    setWaterLayer(this.group);
    this.fx = [new GateFx(track.gateHalf), new GateFx(track.gateHalf)];
    this.fx.forEach((f) => this.group.add(f.group));
    scene.add(this.group);
  }

  update(time, dt, sea, camera, nextGate, showFx) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3();
    for (const { im, list } of this.sets) {
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        // Moored: a knocked buoy drifts back to station.
        b.vel.addScaledVector(b.push, -dt * 2.2).multiplyScalar(Math.exp(-dt * 1.3));
        b.push.addScaledVector(b.vel, dt);
        const x = b.x + b.push.x;
        const z = b.z + b.push.y;
        const far = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 > 640000;
        const h = sea.heightAt(x, z);
        b.y = h;
        let hx = 0, hz = 0;
        if (!far) { hx = sea.heightAt(x + 1.5, z) - h; hz = sea.heightAt(x, z + 1.5) - h; }
        e.set(hz * 0.5 + b.vel.y * 0.06 + Math.sin(time * 1.3 + b.seed) * 0.04, b.seed, -hx * 0.5 - b.vel.x * 0.06 + Math.cos(time * 1.1 + b.seed) * 0.04);
        m.compose(p.set(x, h, z), q.setFromEuler(e), one);
        im.setMatrixAt(i, m);
      }
      im.instanceMatrix.needsUpdate = true;
    }
    const g0 = this.track.gates[0];
    const [a, b] = this.posts;
    const ha = sea.heightAt(a.x, a.z), hb = sea.heightAt(b.x, b.z);
    this.gantry.position.y = (ha + hb) * 0.35;
    this.gantry.rotation.z = Math.atan2((ha - hb) * 0.45, 40);
    this.gantry.rotation.x = Math.sin(time * 0.7) * 0.012;

    for (let i = 0; i < 2; i++) {
      const g = this.track.gates[(nextGate + i) % this.track.gateCount];
      const vis = showFx ? (i === 0 ? 0.85 + 0.15 * Math.sin(time * 5) : 0.22) : 0;
      this.fx[i].set(g === g0 ? '#dfe9f2' : '#ff7a2a', vis);
      if (vis) this.fx[i].place(g, sea.heightAt(g.pos.x, g.pos.z) * 0.5, camera);
    }
  }

  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.mat.dispose();
    this.bannerMat.map.dispose();
    this.bannerMat.dispose();
  }
}
