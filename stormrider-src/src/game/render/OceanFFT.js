import * as THREE from 'three';
import { buildSpectrum, CASCADES } from '../sim/spectrum.js';
import { drawPass, makePass } from './Fullscreen.js';

const HEAD = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D;
`;

// Animate the spectrum and pack eight real output fields into four complex ones.
const SPECTRUM_FS = HEAD + /* glsl */ `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2D uH0; uniform float uT; uniform vec3 uL; uniform float uAmp;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); int c=p.x/N; ivec2 i=ivec2(p.x%N,p.y);
  vec2 n=vec2(i.x<N/2?i.x:i.x-N, i.y<N/2?i.y:i.y-N);
  float L=c==0?uL.x:(c==1?uL.y:uL.z);
  vec2 k=6.283185307*n/L; float km=max(length(k),1e-4);
  float w=sqrt(9.81*km);
  float ph=mod(w*uT,6.283185307); float cs=cos(ph), sn=sin(ph);
  vec4 h0=texelFetch(uH0,p,0)*uAmp;
  vec2 h=vec2(h0.x*cs+h0.y*sn, -h0.x*sn+h0.y*cs)+vec2(h0.z*cs-h0.w*sn, h0.z*sn+h0.w*cs);
  vec2 ih=vec2(-h.y,h.x);
  vec2 Dx=ih*k.x/km, Dz=ih*k.y/km, Sx=ih*k.x, Sz=ih*k.y;
  vec2 Dxx=-h*k.x*k.x/km, Dzz=-h*k.y*k.y/km, Dxz=-h*k.x*k.y/km;
  o0=vec4(h+vec2(-Dx.y,Dx.x), Dz+vec2(-Dxz.y,Dxz.x));
  o1=vec4(Sx+vec2(-Sz.y,Sz.x), Dxx+vec2(-Dzz.y,Dzz.x));
}`;

// One radix-2 Stockham butterfly for all cascades (tiled along x).
const FFT_FS = HEAD + /* glsl */ `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2D uT0; uniform sampler2D uT1; uniform int uNs; uniform int uVertical;
vec2 cm(vec2 a,vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); }
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); int tile=(p.x/N)*N; ivec2 q=ivec2(p.x%N,p.y);
  int x=uVertical==1?q.y:q.x;
  int m=x%(2*uNs); int i0=(x/(2*uNs))*uNs+(m%uNs); int i1=i0+N/2;
  float a=3.14159265359*float(m)/float(uNs); vec2 w=vec2(cos(a),sin(a));
  ivec2 a0=uVertical==1?ivec2(tile+q.x,i0):ivec2(tile+i0,q.y);
  ivec2 a1=uVertical==1?ivec2(tile+q.x,i1):ivec2(tile+i1,q.y);
  vec4 u0=texelFetch(uT0,a0,0), v0=texelFetch(uT0,a1,0);
  vec4 u1=texelFetch(uT1,a0,0), v1=texelFetch(uT1,a1,0);
  o0=u0+vec4(cm(w,v0.xy),cm(w,v0.zw));
  o1=u1+vec4(cm(w,v1.xy),cm(w,v1.zw));
}`;

// Unpack to displacement + slope maps and accumulate whitecap foam over time.
const ASSEMBLE_FS = HEAD + /* glsl */ `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2D uT0; uniform sampler2D uT1; uniform sampler2D uPrev;
uniform int uC; uniform float uChop; uniform float uDecay; uniform vec2 uFoam;
void main(){
  ivec2 q=ivec2(gl_FragCoord.xy); ivec2 p=q+ivec2(uC*N,0);
  vec4 a=texelFetch(uT0,p,0), b=texelFetch(uT1,p,0);
  float dxx=b.z*uChop, dzz=b.w*uChop, dxz=a.w*uChop;
  float J=(1.+dxx)*(1.+dzz)-dxz*dxz;
  float foam=texelFetch(uPrev,q,0).a*uDecay;
  foam=max(foam,clamp((uFoam.x-J)*uFoam.y,0.,1.));
  o0=vec4(a.y*uChop,a.x,a.z*uChop,J);
  o1=vec4(b.x/max(1.+dxx,.35),b.y/max(1.+dzz,.35),J,foam);
}`;

export class OceanFFT {
  constructor(renderer, N, spectrum) {
    this.renderer = renderer;
    this.N = N;
    this.choppiness = 1;
    this.amplitude = 1;
    const { h0, slopeVar } = buildSpectrum({ ...spectrum, N });
    this.slopeVar = slopeVar;
    const count = CASCADES.length;
    const atlas = new Float32Array(N * count * N * 4);
    for (let c = 0; c < count; c++) {
      for (let j = 0; j < N; j++) {
        atlas.set(h0[c].subarray(j * N * 4, (j + 1) * N * 4), (j * N * count + c * N) * 4);
      }
    }
    this.h0 = new THREE.DataTexture(atlas, N * count, N, THREE.RGBAFormat, THREE.FloatType);
    this.h0.needsUpdate = true;

    const floatOK = renderer.extensions.has('EXT_color_buffer_float');
    const type = floatOK ? THREE.FloatType : THREE.HalfFloatType;
    const work = () => new THREE.WebGLRenderTarget(N * count, N, {
      count: 2, type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: false, generateMipmaps: false,
    });
    this.ping = work();
    this.pong = work();
    const outRT = () => {
      const rt = new THREE.WebGLRenderTarget(N, N, {
        count: 2, type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      });
      rt.textures[1].anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return rt;
    };
    this.outputs = CASCADES.map(() => [outRT(), outRT()]);
    this.flip = 0;

    const defines = { N };
    const o = { glslVersion: THREE.GLSL3, defines };
    this.spectrumMat = makePass(SPECTRUM_FS, {
      uH0: { value: this.h0 }, uT: { value: 0 }, uAmp: { value: 1 },
      uL: { value: new THREE.Vector3(...CASCADES.map((c) => c.size)) },
    }, o);
    this.fftMat = makePass(FFT_FS, {
      uT0: { value: null }, uT1: { value: null }, uNs: { value: 1 }, uVertical: { value: 0 },
    }, o);
    this.assembleMat = makePass(ASSEMBLE_FS, {
      uT0: { value: null }, uT1: { value: null }, uPrev: { value: null }, uC: { value: 0 },
      uChop: { value: 1 }, uDecay: { value: 1 }, uFoam: { value: new THREE.Vector2() },
    }, o);
    // Jacobian threshold and gain for whitecaps, per cascade.
    this.foam = [[0.79, 2.4], [0.72, 1.8], [0.2, 1]];
    this.foamLife = [3.4, 1.9, 0.5];

    this.uniforms = {
      uDisp0: { value: null }, uDisp1: { value: null }, uDisp2: { value: null },
      uSlope0: { value: null }, uSlope1: { value: null }, uSlope2: { value: null },
    };
  }

  update(time, dt) {
    const { renderer: r, spectrumMat, fftMat, assembleMat, N } = this;
    spectrumMat.uniforms.uT.value = time;
    spectrumMat.uniforms.uAmp.value = this.amplitude;
    drawPass(r, spectrumMat, this.ping);
    let src = this.ping;
    let dst = this.pong;
    for (let v = 0; v < 2; v++) {
      fftMat.uniforms.uVertical.value = v;
      for (let ns = 1; ns < N; ns *= 2) {
        fftMat.uniforms.uNs.value = ns;
        fftMat.uniforms.uT0.value = src.textures[0];
        fftMat.uniforms.uT1.value = src.textures[1];
        drawPass(r, fftMat, dst);
        [src, dst] = [dst, src];
      }
    }
    this.flip ^= 1;
    const u = assembleMat.uniforms;
    u.uT0.value = src.textures[0];
    u.uT1.value = src.textures[1];
    u.uChop.value = this.choppiness;
    for (let c = 0; c < CASCADES.length; c++) {
      const next = this.outputs[c][this.flip];
      u.uC.value = c;
      u.uPrev.value = this.outputs[c][this.flip ^ 1].textures[1];
      u.uDecay.value = Math.exp(-dt / this.foamLife[c]);
      u.uFoam.value.set(...this.foam[c]);
      drawPass(r, assembleMat, next);
      this.uniforms[`uDisp${c}`].value = next.textures[0];
      this.uniforms[`uSlope${c}`].value = next.textures[1];
    }
  }

  dispose() {
    this.ping.dispose();
    this.pong.dispose();
    this.h0.dispose();
    this.outputs.flat().forEach((t) => t.dispose());
    [this.spectrumMat, this.fftMat, this.assembleMat].forEach((m) => m.dispose());
  }
}
