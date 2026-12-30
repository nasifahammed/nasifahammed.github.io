import * as THREE from 'three';
import { COMMON_GLSL, G, commonUniforms } from './globals.js';
import { drawPass, makePass } from './Fullscreen.js';

// 2x2 atlas: torn sheet of water, droplet cluster, mist, smoke.
const ATLAS_FS = /* glsl */ `
precision highp float; precision highp sampler3D; varying vec2 vUv; uniform sampler3D uNoise3D;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec2 h2(vec2 p){ return vec2(h1(p),h1(p+17.7)); }
float drops(vec2 p,float n,float lo,float hi){
  vec2 q=p*n, i=floor(q); float m=0.;
  for(int a=-1;a<=1;a++) for(int b=-1;b<=1;b++){ vec2 c=i+vec2(a,b); vec2 o=c+.2+.6*h2(c); float r=mix(lo,hi,pow(h1(c+3.3),3.)); m=max(m,smoothstep(r,r*.35,length(q-o))*step(.35,h1(c+9.1))); }
  return m;
}
void main(){
  vec2 cell=floor(vUv*2.); vec2 p=fract(vUv*2.); vec2 q=p*2.-1.; float r=length(q); float o=0.;
  float seed=cell.x+cell.y*2.;
  float n1=texture(uNoise3D,vec3(p*.9+seed*.37,.21+seed*.2)).g, n2=texture(uNoise3D,vec3(p*2.6,.55)).b, n3=texture(uNoise3D,vec3(p*1.4+.3,.8)).a;
  float edge=1.-smoothstep(.30,.96,r+(n3-.5)*.9);
  if(seed<.5){ // torn, stringy sheet: fine filaments inside a soft body
    float f1=1.-abs(texture(uNoise3D,vec3(p*vec2(3.1,1.1),.31)).a*2.-1.), f2=1.-abs(texture(uNoise3D,vec3(p*vec2(6.3,2.4),.67)).a*2.-1.), n4=texture(uNoise3D,vec3(p*5.2,.13)).b;
    float s=pow(f1,3.)*.55+pow(f2,4.)*.45+n4*.30+n1*.25-.18; o=clamp(s,0.,1.)*edge*edge+drops(p,26.,.08,.30)*edge*.55; }
  else if(seed<1.5){ o=max(drops(p,9.,.10,.38),drops(p+.37,17.,.10,.34)*.85)*(1.-smoothstep(.45,.98,r)); }
  else if(seed<2.5){ o=pow(max(1.-r,0.),1.6)*(.55+.9*n1)*(.6+.7*n3); }
  else { o=pow(max(1.-r,0.),1.2)*clamp(n1*1.5-.25,0.,1.); }
  gl_FragColor=vec4(vec3(clamp(o,0.,1.)),1.);
}`;

const VS = /* glsl */ `
attribute vec4 aPos;   // xyz, birth
attribute vec4 aVel;   // xyz, life
attribute vec4 aData;  // size, type, seed, drag
uniform float uTime; uniform float uWind; varying vec2 vUv; varying vec4 vA; varying vec3 vW; varying float vViewZ;
void main(){
  float age=uTime-aPos.w, life=aVel.w, k=age/life;
  if(age<0.||k>=1.||life<=0.){ gl_Position=vec4(0.,0.,-9.,1.); return; }
  float type=aData.y, dr=aData.w; float e=(1.-exp(-dr*age))/dr;
  float g=type>2.5?-1.2:(type>1.5?1.2:9.8);
  vec3 p=aPos.xyz+aVel.xyz*e+vec3(uWind*.6*age,-g*(age-e)/dr,uWind*.25*age);
  vec3 v=aVel.xyz*exp(-dr*age)+vec3(0.,-g*e,0.);
  float grow=type>1.5?mix(.6,3.4,sqrt(k)):(type>.5?mix(.8,1.5,k):mix(.45,2.1,sqrt(k)));
  float size=aData.x*grow;
  vec4 mv=viewMatrix*vec4(p,1.);
  vec2 c=position.xy; float a=aData.z*6.283+age*(aData.z-.5)*2.5;
  vec2 off;
  if(type<1.5){ // stretch along screen-space motion
    vec3 vv=(viewMatrix*vec4(v,0.)).xyz; float sp=length(vv.xy); vec2 d=sp>.3?vv.xy/sp:vec2(0.,1.);
    float st=1.+min(sp*(type>.5?.085:.075),2.0); off=d*c.y*st+vec2(d.y,-d.x)*c.x; if(aData.z>.5) c.x=-c.x;
  } else off=mat2(cos(a),sin(a),-sin(a),cos(a))*c;
  mv.xy+=off*size;
  vW=p; vViewZ=-mv.z;
  vec2 cell=type<.5?vec2(0.,0.):(type<1.5?vec2(1.,0.):(type<2.5?vec2(0.,1.):vec2(1.,1.)));
  vUv=(cell+position.xy*.98+.5*.98+.01)*.5;
  vA=vec4(k,type,aData.z,smoothstep(1.2,4.,vViewZ));
  gl_Position=projectionMatrix*mv;
}`;

const FS = /* glsl */ `
${COMMON_GLSL}
uniform sampler2D uAtlas; varying vec2 vUv; varying vec4 vA; varying vec3 vW; varying float vViewZ;
void main(){
  float t=texture2D(uAtlas,vUv).r; float k=vA.x, type=vA.y; float a;
  // Water tears apart as it ages: the threshold rises instead of just fading.
  if(type<1.5) a=smoothstep(k*.62,k*.62+(type<.5?.62:.40),t)*(1.-smoothstep(.5,1.,k))*(type<.5?.58:.72)*smoothstep(0.,.05,k);
  else if(type<2.5) a=t*.17*smoothstep(0.,.12,k)*pow(1.-k,1.4);
  else a=t*.20*smoothstep(0.,.1,k)*(1.-k);
  a*=vA.w; if(a<.004) discard;
  vec3 V=normalize(vW-cameraPosition); float mu=max(dot(V,uSunDir),0.);
  float ph=.16+.55*pow(mu,5.)+1.4*pow(mu,40.); // spray glows when backlit
  vec3 col=(skyAmbient()*1.15+uSunColor*ph*.30)*vec3(.90,.95,.98);
  if(type>2.5) col*=.30;
  col*=.78+.35*t;
  col=applyFog(col,cameraPosition,vW);
  gl_FragColor=vec4(col*a,a);
}`;

export const SPRAY = { SHEET: 0, DROPS: 1, MIST: 2, SMOKE: 3 };

/**
 * Pool behind every boat's spray, drawn as one instanced mesh. The CPU only
 * writes a spawn record into a ring buffer; flight, drag and break-up run in the shader.
 */
export class Spray {
  constructor(renderer, scene, capacity) {
    this.used = 0;
    this.emitters = [];
    this.atlas = new THREE.WebGLRenderTarget(1024, 1024, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    const m = makePass(ATLAS_FS, { uNoise3D: G.uNoise3D });
    drawPass(renderer, m, this.atlas);
    renderer.setRenderTarget(null);
    m.dispose();

    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = capacity;
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * 12), 12);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', new THREE.InterleavedBufferAttribute(this.buf, 4, 0));
    g.setAttribute('aVel', new THREE.InterleavedBufferAttribute(this.buf, 4, 4));
    g.setAttribute('aData', new THREE.InterleavedBufferAttribute(this.buf, 4, 8));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS,
      uniforms: { ...commonUniforms({ uAtlas: { value: this.atlas.texture }, uWind: { value: 1 } }) },
      transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 70;
    scene.add(this.mesh);
  }

  /** Reserve an independent slice of the pool. */
  createEmitter(capacity) {
    const e = new SprayEmitter(this, this.used, capacity);
    this.used += capacity;
    this.emitters.push(e);
    return e;
  }

  flush() {
    // three.js clears the ranges itself once they have reached the GPU.
    for (const e of this.emitters) {
      if (!e.pending) continue;
      const start = (e.head - e.pending + e.cap) % e.cap;
      const first = Math.min(e.pending, e.cap - start);
      this.buf.addUpdateRange((e.base + start) * 12, first * 12);
      if (first < e.pending) this.buf.addUpdateRange(e.base * 12, (e.pending - first) * 12);
      this.buf.needsUpdate = true;
      e.pending = 0;
    }
  }

  clear() {
    this.buf.array.fill(0);
    this.buf.clearUpdateRanges();
    this.buf.needsUpdate = true;
    this.emitters.forEach((e) => { e.pending = 0; });
  }

  dispose() {
    this.atlas.dispose();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/**
 * One boat's spray: its own particle budget, ring buffer and emission rates.
 * Emitters share a single draw call but never steal each other's particles.
 */
class SprayEmitter {
  constructor(pool, base, capacity) {
    this.buf = pool.buf;
    this.base = base;
    this.cap = capacity;
    this.head = 0;
    this.pending = 0;
    this.acc = [0, 0, 0, 0, 0];
  }

  emit(type, x, y, z, vx, vy, vz, size, life, drag = 0.9) {
    const o = (this.base + this.head) * 12;
    const a = this.buf.array;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = G.uTime.value;
    a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life;
    a[o + 8] = size; a[o + 9] = type; a[o + 10] = Math.random(); a[o + 11] = drag;
    this.head = (this.head + 1) % this.cap;
    this.pending = Math.min(this.pending + 1, this.cap);
  }

  /** Per-frame emission. `lod` thins out distant boats. */
  update(b, dt, lod) {
    const sp = Math.min(b.speed / 46, 1.4);
    if (b.contact < 0.05 || lod <= 0) return;
    const { fwd } = b;
    const sx = fwd.z, sz = -fwd.x; // port
    const R = Math.random;
    const bow = b.pitch;
    const { acc } = this;
    const run = (i, rate, fn) => {
      acc[i] += rate * dt * lod;
      let n = Math.floor(acc[i]);
      acc[i] -= n;
      for (n = Math.min(n, 24); n > 0; n--) fn();
    };
    const at = (lon, lat, up) => [b.pos.x + fwd.x * lon + sx * lat, b.pos.y + up + lon * Math.sin(bow) + lat * Math.sin(b.roll), b.pos.z + fwd.z * lon + sz * lat];
    const wet = b.contact;
    if (sp > 0.12) {
      // Chine spray peels outwards from where the hull meets the water
      run(0, 230 * sp * sp * wet, () => {
        const s = R() < 0.5 - b.steer * 0.28 ? 1 : -1;
        const lon = 1.9 - R() * 3.6 - sp * 0.6;
        const [x, y, z] = at(lon, s * (1.30 + R() * 0.15), -0.12);
        const out = (3.2 + R() * 5.2) * (0.35 + sp * 0.75);
        const up = (1.0 + R() * 3.4) * (0.35 + sp * 0.75);
        const c = 0.62 + R() * 0.22;
        this.emit(R() < 0.62 ? 0 : 1, x, y, z, b.vel.x * c + sx * s * out, up, b.vel.z * c + sz * s * out, 0.42 + R() * 0.70, 0.45 + R() * 0.55, 1.1);
      });
      // Rooster tail off the propellers
      run(1, (250 * sp * sp + 170 * b.boostFx) * wet, () => {
        const lat = (R() - 0.5) * 1.5;
        const [x, y, z] = at(-5.3 - R() * 1.2, lat, -0.25);
        const up = (2.2 + R() * 5.6) * (0.3 + sp * 0.75) * (1 + 0.45 * b.boostFx);
        const c = 0.30 + R() * 0.34;
        this.emit(R() < 0.55 ? 0 : 1, x, y, z, b.vel.x * c + sx * lat * 1.5 + (R() - 0.5) * 2, up, b.vel.z * c + sz * lat * 1.5 + (R() - 0.5) * 2, 0.36 + R() * 0.75, 0.6 + R() * 0.8, 0.85);
      });
      run(2, 90 * sp * sp * wet, () => {
        const [x, y, z] = at(-5 - R() * 3, (R() - 0.5) * 2.6, 0.3);
        this.emit(2, x, y, z, b.vel.x * 0.3, 1.2 + R() * 1.4, b.vel.z * 0.3, 1.5 + R() * 1.6, 1.3 + R() * 1.3, 0.9);
      });
      // Hard turns throw a wall of water off the outside of the hull
      const slip = Math.abs(b.slip);
      if (slip > 2.2) {
        const s = Math.sign(b.slip);
        run(3, Math.min(slip, 11) * 34 * wet, () => {
          const [x, y, z] = at(1.5 - R() * 6, s * 1.35, -0.1);
          const out = slip * (0.35 + R() * 0.5);
          this.emit(R() < 0.6 ? 0 : 1, x, y, z, b.vel.x * 0.55 + sx * s * out, 1.6 + R() * 4.4, b.vel.z * 0.55 + sz * s * out, 0.4 + R() * 0.8, 0.6 + R() * 0.7, 0.9);
        });
      }
    }
    // Exhaust: thicker under load
    run(4, (7 + 26 * Math.max(b.throttle, 0) * (1.2 - Math.min(sp, 1))) * (0.5 + lod * 0.5), () => {
      const s = R() < 0.5 ? 1 : -1;
      const [x, y, z] = at(-5.0, s * 0.74, 0.36);
      this.emit(3, x, y, z, b.vel.x * 0.72 - fwd.x * 2.5, 0.35, b.vel.z * 0.72 - fwd.z * 2.5, 0.30 + R() * 0.3, 0.7 + R() * 0.7, 1.3);
    });
  }

  burst(b, strength) {
    const n = Math.round(50 + 110 * strength);
    const R = Math.random;
    for (let i = 0; i < n; i++) {
      const s = R() < 0.5 ? 1 : -1;
      const lon = 3.6 - R() * 7;
      const sx = b.fwd.z * s, sz = -b.fwd.x * s;
      const out = (2.5 + R() * 7) * (0.5 + strength);
      this.emit(R() < 0.6 ? 0 : 1, b.pos.x + b.fwd.x * lon + sx * 1.2, b.pos.y - 0.1, b.pos.z + b.fwd.z * lon + sz * 1.2,
        b.vel.x * 0.75 + sx * out, (1.5 + R() * 5.5) * (0.45 + strength * 0.8), b.vel.z * 0.75 + sz * out, 0.4 + R() * 0.8, 0.6 + R() * 0.8, 0.95);
    }
  }
}
