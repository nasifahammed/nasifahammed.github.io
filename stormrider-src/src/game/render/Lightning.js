import * as THREE from 'three';
import { G, commonUniforms, COMMON_GLSL } from './globals.js';

/** Distant forked lightning. Flashes light clouds, sea and spray; thunder follows late. */
export class Lightning {
  constructor(scene, onThunder) {
    this.onThunder = onThunder;
    this.wait = 6;
    this.t = 9;
    this.power = 0;
    this.max = 260;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.max * 4 * 3);
    this.aux = new Float32Array(this.max * 4 * 2);
    const idx = [];
    for (let i = 0; i < this.max; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aAux', new THREE.BufferAttribute(this.aux, 2));
    this.geo.setIndex(idx);
    this.k = { value: 0 };
    this.mat = new THREE.ShaderMaterial({
      uniforms: commonUniforms({ uK: this.k }),
      vertexShader: 'attribute vec2 aAux; varying vec2 vA; varying vec3 vW; void main(){ vA=aAux; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vA; varying vec3 vW; uniform float uK; ${COMMON_GLSL}
        void main(){ float x=1.-abs(vA.x); float a=pow(x,1.5)*.25+smoothstep(.72,.95,x); float top=1.-smoothstep(500.,1000.,vW.y);
        gl_FragColor=vec4(vec3(.74,.84,1.)*a*vA.y*uK*16.*top*(1.-.55*fogAmount(cameraPosition,vW)),1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 55;
    scene.add(this.mesh);
  }

  strike(camera) {
    // Usually somewhere ahead, so it is seen
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const a = Math.atan2(dir.x, dir.z) + (Math.random() - 0.5) * 2.1;
    const dist = 2600 + Math.random() * 3600;
    const cx = camera.position.x + Math.sin(a) * dist;
    const cz = camera.position.z + Math.cos(a) * dist;
    const side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
    let n = 0;
    const seg = (p, q, w, b) => {
      if (n >= this.max) return;
      const o = n * 12;
      const s = side.clone().multiplyScalar(w);
      [[p, -1], [p, 1], [q, -1], [q, 1]].forEach(([v, k], i) => {
        this.pos[o + i * 3] = v.x + s.x * k;
        this.pos[o + i * 3 + 1] = v.y;
        this.pos[o + i * 3 + 2] = v.z + s.z * k;
        this.aux[n * 8 + i * 2] = k;
        this.aux[n * 8 + i * 2 + 1] = b;
      });
      n++;
    };
    const walk = (p, dx, w, b, depth) => {
      let cur = p.clone();
      let drift = dx;
      while (cur.y > 0 && n < this.max) {
        const step = 16 + Math.random() * 38;
        drift = drift * 0.86 + (Math.random() - 0.5) * 1.0;
        const nx = cur.clone().addScaledVector(side, drift * step);
        nx.y -= step * (0.55 + Math.random() * 0.6);
        seg(cur, nx, w, b);
        if (depth < 2 && Math.random() < 0.13) walk(nx, drift + (Math.random() < 0.5 ? -1.5 : 1.5), w * 0.55, b * 0.45, depth + 1);
        cur = nx;
        if (depth > 0 && Math.random() < 0.085) break;
      }
    };
    walk(new THREE.Vector3(cx, 1050, cz), 0, dist * 0.0024, 1, 0);
    this.geo.setDrawRange(0, n * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAux.needsUpdate = true;
    G.uFlashDir.value.set(cx - camera.position.x, dist * 0.17, cz - camera.position.z).normalize();
    this.t = 0;
    this.power = (0.75 + Math.random() * 0.6) * (1 - (dist - 2600) / 9000);
    this.onThunder(dist / 900 + 0.4, this.power); // sound lags, compressed for pacing
  }

  update(dt, storm, camera) {
    this.wait -= dt;
    if (this.wait <= 0) {
      if (storm > 0.25) this.strike(camera);
      this.wait = (5 + Math.random() * 13) / (0.35 + storm);
    }
    this.t += dt;
    const t = this.t;
    // Leader, return stroke, two flickering re-strikes
    const f = t < 0.6 ? Math.exp(-t * 16) + 0.75 * Math.exp(-(((t - 0.13) / 0.03) ** 2)) + 0.5 * Math.exp(-(((t - 0.24) / 0.045) ** 2)) : 0;
    G.uFlash.value = f * this.power;
    this.k.value = f;
    this.mesh.visible = f > 0.01;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
