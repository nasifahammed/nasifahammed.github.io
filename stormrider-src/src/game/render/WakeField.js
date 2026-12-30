import * as THREE from 'three';
import { G } from './globals.js';
import { drawPass, makePass } from './Fullscreen.js';

export const MAX_BOATS = 6;

/**
 * A scrolling window of water around the player running a 2D wave equation.
 * Hulls press on it, so V-shaped wakes, propeller wash and interference between
 * boats come out of the simulation instead of being drawn on.
 * R height · G previous height · B surface foam · A aerated water below
 */
const STEP_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev; uniform sampler2D uFoamTex;
uniform vec2 uOrigin; uniform vec2 uShift; uniform float uSize; uniform float uTexel; uniform float uC2;
uniform vec4 uBoatA[${MAX_BOATS}]; // x, z, dirX, dirZ
uniform vec4 uBoatB[${MAX_BOATS}]; // speed01, contact, turn, boost
uniform vec4 uSplash[4];           // x, z, radius, strength
void main(){
  vec2 uv=vUv+uShift; vec2 w=uOrigin+vUv*uSize;
  if(uv.x<=0.||uv.y<=0.||uv.x>=1.||uv.y>=1.){ gl_FragColor=vec4(0.); return; }
  vec4 c=texture2D(uPrev,uv);
  vec4 l=texture2D(uPrev,uv-vec2(uTexel,0.)), r=texture2D(uPrev,uv+vec2(uTexel,0.));
  vec4 d=texture2D(uPrev,uv-vec2(0.,uTexel)), u=texture2D(uPrev,uv+vec2(0.,uTexel));
  vec4 av=(l+r+d+u)*.25;
  float h=(2.*c.r-c.g+uC2*4.*(av.r-c.r));
  h=mix(h,av.r,.012)*.9925;
  float foam=mix(c.b,av.b,.035)*.9945;
  float aer=mix(c.a,av.a,.05)*.9968;
  vec2 grad=vec2(r.r-l.r,u.r-d.r)/(2.*uTexel*uSize);
  float n=texture2D(uFoamTex,w*.11).b, n2=texture2D(uFoamTex,w*.37+.3).g;
  for(int i=0;i<${MAX_BOATS};i++){
    vec4 b=uBoatA[i], s=uBoatB[i]; if(s.y<=0.) continue;
    vec2 q=w-b.xy; if(dot(q,q)>240.) continue;
    float lon=dot(q,b.zw), lat=q.x*b.w-q.y*b.z;
    float sp=s.x, al=abs(lat);
    float body=smoothstep(-5.4,-3.8,lon)*(1.-smoothstep(1.2,4.2,lon));
    float press=exp(-lat*lat*.75)*body*(.006+.024*sp)*s.y;
    float side=exp(-pow((al-1.9)*1.5,2.))*body*(.002+.013*sp)*s.y;
    float hump=exp(-lat*lat*.9)*exp(-pow((lon+7.2)*.8,2.))*.020*sp*s.y;
    h+=-press+side*(1.-.6*sign(lat)*s.z)+hump;
    float jag=.55+.9*n*n2*2.;
    float wash=exp(-pow(lat/(.75+.35*n),4.))*smoothstep(-7.6,-6.4,lon)*(1.-smoothstep(-4.6,-3.9,lon));
    foam=max(foam,wash*jag*clamp(sp*1.6,0.,1.)*s.y);
    aer=max(aer,wash*clamp(sp*1.8+s.w,0.,1.)*s.y);
    float ch=exp(-pow((al-1.45-.25*n)*2.6,2.))*smoothstep(-5.6,-4.4,lon)*(1.-smoothstep(1.,2.4,lon));
    foam=max(foam,ch*jag*clamp(sp*1.3-.08,0.,.95)*(1.-.5*sign(lat)*s.z)*s.y);
  }
  for(int i=0;i<4;i++){ vec4 s=uSplash[i]; if(s.w<=0.) continue; float k=length(w-s.xy)/s.z;
    h+=s.w*.16*(exp(-pow((k-1.)*3.,2.))-1.2*exp(-k*k*5.)); foam=max(foam,s.w*(1.-smoothstep(.5,1.25,k+n*.35))); aer=max(aer,s.w*(1.-smoothstep(.3,1.,k))); }
  // Steep little waves in the wake break into foam themselves
  foam=max(foam,clamp((length(grad)-.40)*1.4,0.,.6)*(.4+n));
  vec2 e=smoothstep(0.,.06,vUv)*(1.-smoothstep(.94,1.,vUv)); float ed=mix(.9,1.,e.x*e.y);
  gl_FragColor=vec4(clamp(h,-1.6,1.6)*ed,c.r*ed,clamp(foam,0.,1.),clamp(aer,0.,1.));
}`;

export class WakeField {
  constructor(renderer, { size = 300, resolution = 1024 }) {
    this.renderer = renderer;
    this.size = size;
    this.res = resolution;
    this.cell = size / resolution;
    const make = () => new THREE.WebGLRenderTarget(resolution, resolution, {
      type: THREE.HalfFloatType, depthBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.rt = [make(), make()];
    this.flip = 0;
    this.origin = new THREE.Vector2();
    this.acc = 0;
    const dt = 1 / 60;
    const c = Math.min(7.2, (0.62 * this.cell) / dt); // wave speed kept inside the CFL limit
    this.mat = makePass(STEP_FS, {
      uPrev: { value: null }, uFoamTex: G.uFoamTex,
      uOrigin: { value: this.origin }, uShift: { value: new THREE.Vector2() },
      uSize: { value: size }, uTexel: { value: 1 / resolution },
      uC2: { value: ((c * dt) / this.cell) ** 2 },
      uBoatA: { value: Array.from({ length: MAX_BOATS }, () => new THREE.Vector4()) },
      uBoatB: { value: Array.from({ length: MAX_BOATS }, () => new THREE.Vector4()) },
      uSplash: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)) },
    });
    this.uniforms = {
      uWake: { value: this.rt[0].texture },
      uWakeOrigin: { value: this.origin },
      uWakeSize: { value: size },
      uWakeTexel: { value: 1 / resolution },
    };
    this.splashes = [];
    this.clear();
  }

  clear() {
    const r = this.renderer;
    const col = r.getClearColor(new THREE.Color());
    const a = r.getClearAlpha();
    r.setClearColor(0, 0);
    this.rt.forEach((t) => { r.setRenderTarget(t); r.clear(true, false, false); });
    r.setRenderTarget(null);
    r.setClearColor(col, a);
  }

  addSplash(x, z, radius, strength) {
    if (this.splashes.length < 4) this.splashes.push([x, z, radius, strength]);
  }

  /** @param boats racers with pos, forward, speed01, contact, steer, boosting */
  update(dt, boats, focusX, focusZ) {
    this.acc = Math.min(this.acc + dt, 3.5 / 60);
    const u = this.mat.uniforms;
    let first = true;
    while (this.acc >= 1 / 60) {
      this.acc -= 1 / 60;
      const ox = Math.round((focusX - this.size / 2) / this.cell) * this.cell;
      const oz = Math.round((focusZ - this.size / 2) / this.cell) * this.cell;
      u.uShift.value.set((ox - this.origin.x) / this.size, (oz - this.origin.y) / this.size);
      this.origin.set(ox, oz);
      for (let i = 0; i < MAX_BOATS; i++) {
        const b = boats[i];
        if (!b) { u.uBoatB.value[i].set(0, 0, 0, 0); continue; }
        // Boats are at their end-of-frame position; back-date the earlier sub-steps.
        const back = this.acc;
        u.uBoatA.value[i].set(b.pos.x - b.vel.x * back, b.pos.z - b.vel.z * back, Math.sin(b.yaw), Math.cos(b.yaw));
        u.uBoatB.value[i].set(Math.min(b.speed / 46, 1.35), b.contact, b.steer, b.boosting ? 1 : 0);
      }
      for (let i = 0; i < 4; i++) {
        const s = first && this.splashes[i];
        if (s) u.uSplash.value[i].set(...s);
        else u.uSplash.value[i].set(0, 0, 1, 0);
      }
      if (first) this.splashes.length = 0;
      first = false;
      u.uPrev.value = this.rt[this.flip].texture;
      this.flip ^= 1;
      drawPass(this.renderer, this.mat, this.rt[this.flip]);
    }
    this.uniforms.uWake.value = this.rt[this.flip].texture;
  }

  dispose() {
    this.rt.forEach((t) => t.dispose());
    this.mat.dispose();
  }
}
