import * as THREE from 'three';
import { CASCADES } from '../sim/spectrum.js';
import { COMMON_GLSL, G, LAYER_WATER, commonUniforms } from './globals.js';
import { MAX_BOATS } from './WakeField.js';

const f = (n) => n.toFixed(6);
const [L0, L1, L2] = CASCADES.map((c) => c.size);

const VS = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
uniform float uCell; uniform float uHalf; uniform float uN; uniform vec2 uCenter;
uniform sampler2D uDisp0; uniform sampler2D uDisp1; uniform sampler2D uDisp2;
uniform sampler2D uWake; uniform vec2 uWakeOrigin; uniform float uWakeSize;
uniform sampler2D uSeabed; uniform float uSeabedSize;
varying vec3 vWorld; varying vec2 vBase; varying float vCrest;
void main(){
  // Nested grids centred on the camera. Odd vertices slide onto the next
  // coarser grid near each ring's edge, so there are no cracks or popping.
  float cell=uCell*exp2(position.y);
  vec2 c=floor(uCenter/(2.*cell)+.5)*2.*cell;
  vec2 wp=c+position.xz*cell;
  vec2 dd=abs(wp-uCenter); float m=smoothstep(.62,.88,max(dd.x,dd.y)/(uHalf*cell));
  wp-=mod(position.xz,2.)*cell*m;
  float ce=cell*(1.+m); float dist=max(dd.x,dd.y);
  float o=.5/uN;
  vec3 d=textureLod(uDisp0,wp/${f(L0)}+o,max(0.,log2(ce*uN/${f(L0)}))).xyz;
  if(dist<900.) d+=textureLod(uDisp1,wp/${f(L1)}+o,max(0.,log2(ce*uN/${f(L1)}))).xyz*(1.-smoothstep(300.,900.,dist));
  if(dist<60.) d+=textureLod(uDisp2,wp/${f(L2)}+o,max(0.,log2(ce*uN/${f(L2)}))).xyz*(1.-smoothstep(20.,60.,dist));
  float bed=textureLod(uSeabed,wp/uSeabedSize+.5,0.).r;
  d*=mix(.28,1.,smoothstep(1.,11.,bed));
  vec3 p=vec3(wp.x+d.x,d.y,wp.y+d.z);
  vCrest=d.y;
  vec2 wu=(p.xz-uWakeOrigin)/uWakeSize;
  if(wu.x>0.&&wu.y>0.&&wu.x<1.&&wu.y<1.) p.y+=textureLod(uWake,wu,0.).r;
  vBase=wp; vWorld=p;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*vec4(p,1.);
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const FS = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
${COMMON_GLSL}
uniform float uN; uniform vec3 uSlopeVar;
uniform sampler2D uSlope0; uniform sampler2D uSlope1; uniform sampler2D uSlope2;
uniform sampler2D uFoamTex;
uniform sampler2D uWake; uniform vec2 uWakeOrigin; uniform float uWakeSize; uniform float uWakeTexel;
uniform sampler2D uSeabed; uniform float uSeabedSize;
uniform vec2 uResolution; uniform float uNear; uniform float uFar;
uniform sampler2D uMirror; uniform mat4 uMirrorVP;
uniform sampler2D uBehind; uniform highp sampler2D uBehindDepth;
uniform vec4 uHullA[${MAX_BOATS}]; // position, yaw
uniform vec4 uHullB[${MAX_BOATS}]; // pitch, roll, boost glow, active
uniform vec3 uDeep; uniform vec3 uScatter;
varying vec3 vWorld; varying vec2 vBase; varying float vCrest;

float viewZ(float d){ return uNear*uFar/(uFar-(uFar-uNear)*d); }

// Expanding rings from raindrops: two offset cell layers.
vec2 rainRings(vec2 p,float t){
  vec2 g=vec2(0.);
  for(int l=0;l<2;l++){
    float sc=l==0?2.3:3.7; vec2 q=p*sc+float(l)*17.3; vec2 i=floor(q);
    for(int a=0;a<=1;a++) for(int b=0;b<=1;b++){
      vec2 c=i+vec2(a,b)-step(fract(q),vec2(.5));
      float h=hash12(c+float(l)*7.); float life=t*(1.1+h*.7)+h*37.; float cyc=floor(life); float k=fract(life);
      vec2 rnd=hash22(c+cyc*3.17); if(rnd.x>uRain*1.05) continue;
      vec2 dlt=q-(c+.25+.5*hash22(c+cyc*1.71)); float r=length(dlt);
      float w=r-k*.62; float ring=sin(w*34.)*exp(-w*w*160.)*(1.-k)*(1.-k);
      g+=dlt/max(r,.02)*ring;
    }
  }
  return g;
}

float D_GGX2(float nh,float a2){ float d=nh*nh*(a2-1.)+1.; return a2/(3.14159*d*d); }

void main(){
  vec3 toCam=cameraPosition-vWorld; float dist=length(toCam); vec3 V=toCam/dist;
  float glow=0., contact=1.;
  // Keep the sea out of open cockpits, and gather boost light on the water.
  for(int i=0;i<${MAX_BOATS};i++){
    vec4 A=uHullA[i], B=uHullB[i]; if(B.w<.5) continue;
    vec3 q=vWorld-A.xyz; float d2=dot(q.xz,q.xz);
    if(B.z>0.){ vec2 e=q.xz+vec2(sin(A.w),cos(A.w))*6.; glow+=B.z/(1.+dot(e,e)*.09); }
    if(d2>32.) continue;
    float s=sin(A.w), c=cos(A.w); float lon=q.x*s+q.z*c, lat=q.x*c-q.z*s;
    float y=q.y-lon*sin(B.x)-lat*sin(B.y);
    // Same planform and rising keel line as the hull loft
    float k=clamp((lon-.6)/4.7,0.,1.), st=clamp((lon-.6)/4.8,0.,1.); float keel=-.50+1.3*pow(st,2.7);
    float hw=1.20*(1.-pow(k,2.2))*clamp((y-keel)/.52,0.,1.);
    // Contact shadow: the hull blocks skylight from the water it sits on
    vec2 cs=vec2(max(abs(lat)-1.05*(1.-pow(k,2.2)),0.),max(abs(lon-.2)-4.4,0.)); float lift=clamp(-y*.55,0.,1.);
    contact*=1.-.72*(1.-lift)*exp(-dot(cs,cs)*mix(2.6,.7,lift));
    if(lon>-4.45&&lon<4.8&&abs(lat)<hw&&y<.95) discard;
  }

  vec2 uv0=vBase/${f(L0)}+.5/uN, uv1=vBase/${f(L1)}+.5/uN, uv2=vBase/${f(L2)}+.5/uN;
  vec2 fw=max(abs(dFdx(vBase)),abs(dFdy(vBase))); float foot=max(fw.x,fw.y);
  // Gusts roughen the surface in drifting patches (cat's-paws).
  float gust=texture2D(uFoamTex,vBase/410.+uTime*.004).b*.6+texture2D(uFoamTex,vBase.yx/1170.-uTime*.0016).b*.4;
  gust=mix(.55,1.5,smoothstep(.28,.72,gust));
  vec4 s0=texture2D(uSlope0,uv0), s1=texture2D(uSlope1,uv1);
  vec2 slope=s0.xy+s1.xy*mix(1.,gust,.5);
  float nearK=1.-smoothstep(60.,190.,dist);
  vec4 s2=vec4(0.);
  if(nearK>0.){ s2=texture2D(uSlope2,uv2); slope+=s2.xy*nearK*gust; }
  float bed=texture2D(uSeabed,vWorld.xz/uSeabedSize+.5).r;
  slope*=mix(.35,1.,smoothstep(0.,9.,bed));

  // Detail filtered away by mip-mapping comes back as roughness, so the sun
  // path stretches to the horizon instead of turning into a mirror.
  vec3 lost=clamp(log2(max(foot*uN/vec3(${f(L0)},${f(L1)},${f(L2)}),vec3(1e-3)))/vec3(6.,6.,5.),0.,1.);
  lost.z=max(lost.z,1.-nearK);
  float var=dot(lost,uSlopeVar*vec3(1.,1.,gust*gust))+.0009+uRain*.0022*smoothstep(8.,60.,dist);

  // Boat wakes
  vec2 wu=(vWorld.xz-uWakeOrigin)/uWakeSize; vec4 wk=vec4(0.);
  if(wu.x>.002&&wu.y>.002&&wu.x<.998&&wu.y<.998){
    wk=texture2D(uWake,wu);
    float e=uWakeTexel;
    float hx=texture2D(uWake,wu+vec2(e,0.)).r-texture2D(uWake,wu-vec2(e,0.)).r;
    float hz=texture2D(uWake,wu+vec2(0.,e)).r-texture2D(uWake,wu-vec2(0.,e)).r;
    slope+=clamp(vec2(hx,hz)/(2.*e*uWakeSize),-1.1,1.1);
  }
  #ifdef RIPPLES
  if(uRain>.02&&dist<46.) slope+=rainRings(vWorld.xz,uTime)*.62*(1.-smoothstep(14.,46.,dist));
  #endif

  // --- Foam coverage -----------------------------------------------------
  float crest=smoothstep(.15,1.35,vCrest);
  float caps=s0.a*.75+s1.a*(.16+.85*crest);
  caps*=mix(.72,1.12,uStorm);
  float shore=(1.-smoothstep(.2,3.2,bed+sin(uTime*.9+vCrest*2.+bed*1.6)*.7))*.95;
  float cover=max(max(caps,shore),wk.b);

  vec2 suv=gl_FragCoord.xy/uResolution;
  vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
  float nv=dot(N,V); if(nv<.03){ N=normalize(N+V*(.03-nv)); nv=.03; }

  // --- Refraction --------------------------------------------------------
  float wz=viewZ(gl_FragCoord.z);
  vec3 behind=vec3(0.), trans=vec3(0.);
  #ifdef REFRACT
  {
    vec2 off=N.xz*vec2(1.,-1.)*clamp(.9/wz,.0,.08); vec2 ruv=clamp(suv+off,.001,.999);
    float dz=viewZ(texture2D(uBehindDepth,ruv).r)-wz;
    if(dz<0.){ ruv=suv; dz=viewZ(texture2D(uBehindDepth,ruv).r)-wz; }
    vec4 b=texture2D(uBehind,ruv);
    float path=max(dz,0.)*1.2;
    trans=exp(-path*vec3(.62,.24,.21))*step(.5,b.a);
    behind=b.rgb*vec3(.75,.95,.95);
    float dz0=viewZ(texture2D(uBehindDepth,suv).r)-wz;
    if(dz0>-.02&&wz<240.) cover=max(cover,(1.-smoothstep(.05,.75,dz0))*.72);
  }
  #endif

  float lod=max(0.,log2(foot*90.));
  vec2 fuv=vBase+N.xz*.35;
  vec4 f1=texture2D(uFoamTex,fuv*.155), f2=texture2D(uFoamTex,fuv.yx*.47+vec2(.3,.7));
  float lace=clamp(f1.r*.72+f2.a*.42,0.,1.);
  float th=1.-clamp(cover,0.,1.)*.98;
  float foam=smoothstep(th,th+.42,lace+cover*.28)*smoothstep(.02,.22,cover);
  foam=mix(foam,cover*cover*.75,smoothstep(2.,6.,lod));
  foam*=.82+.18*f2.g;
  N=normalize(mix(N,normalize(N+vec3(f2.r-.4,0.,f2.g-.4)*.5),foam*.6));

  float shadow=1.;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    if(dist<120.){ DirectionalLightShadow ds=directionalLightShadows[0];
    shadow=getShadow(directionalShadowMap[0],ds.shadowMapSize,ds.shadowIntensity,ds.shadowBias,ds.shadowRadius,vDirectionalShadowCoord[0]);
    shadow=mix(shadow,1.,smoothstep(80.,120.,dist)); }
  #endif

  // --- Reflection --------------------------------------------------------
  float a=sqrt(2.*var); // Beckmann-like width from slope variance
  float a2=clamp(a*a,.0012,.5);
  float F=.02+.98*pow(1.-nv,5.*exp(-2.2*a))/(1.+18.*pow(a,1.5));
  vec3 R=reflect(-V,N); float below=R.y;
  R.y=abs(R.y)+a*.28; R=normalize(R);
  vec3 env=skyRadiance(R,clamp(log2(1.+a*46.),0.,6.))+flashLight(R)*.8;
  env*=mix(.42,1.,smoothstep(-.30,.04,below)); // reflecting another wave, not sky
  #ifdef PLANAR
  {
    vec4 m=uMirrorVP*vec4(vWorld+R*clamp(dist*.22,3.,16.),1.);
    vec2 mu=m.xy/m.w*.5+.5;
    if(m.w>0.&&mu.x>0.&&mu.x<1.&&mu.y>0.&&mu.y<1.){
      vec4 r=textureLod(uMirror,mu,clamp(log2(1.+a*22.+foot*3.),0.,4.)); vec2 ed=smoothstep(0.,.05,mu)*(1.-smoothstep(.95,1.,mu));
      env=mix(env,r.rgb/max(r.a,.001),r.a*ed.x*ed.y*smoothstep(-.35,-.05,below)); }
  }
  #endif

  vec3 Lh=normalize(uSunDir+V); float nh=max(dot(N,Lh),0.), nl=max(dot(N,uSunDir),0.);
  float vh=max(dot(V,Lh),0.);
  float vis=.25/max(mix(nl*nv,1.,.12),.05);
  vec3 spec=uSunColor*min(D_GGX2(nh,a2)*vis*nl,140.)*(.02+.98*pow(1.-vh,5.))*shadow;

  // --- Water body --------------------------------------------------------
  vec3 amb=skyAmbient()*contact; env*=mix(1.,contact,.55); spec*=contact;
  float up=max(vCrest+.55+wk.r*.8,0.);
  float back=pow(clamp(dot(normalize(uSunDir.xz),-normalize(V.xz+1e-4))*.5+.5,0.,1.),3.);
  float thru=back*pow(.5-.5*dot(uSunDir,N),2.)*up;
  vec3 body=uDeep*amb*(1.+.45*up);
  body+=uScatter*uSunColor*(thru*.115+.012*nv*nv*(.4+.6*shadow));
  body+=uScatter*amb*(.16*up*(1.-N.y)*5.+.05);
  // Shallow shelves around the islands
  float shal=1.-smoothstep(.5,10.,bed);
  body=mix(body,vec3(.035,.115,.108)*(amb*1.5+uSunColor*.05),shal*.75);
  // Churned, bubble-filled water
  body=mix(body,vec3(.10,.27,.27)*(amb*1.25+uSunColor*.05*(.4+.6*shadow)),wk.a*.72);
  body=mix(body,behind,trans);
  body*=mix(.55,1.,shadow*.5+.5);

  vec3 col=mix(body,env,F)+spec;

  vec3 foamLit=vec3(.80,.85,.88)*(amb*1.05+uSunColor*.25*(nl*.8+.12+.55*back*(1.-lace)*clamp(up,0.,1.))*shadow)*(.72+.38*lace); // thin froth glows when backlit
  col=mix(col,foamLit,clamp(foam,0.,1.)*.93);
  col+=glow*vec3(.10,.24,.55)*(.03+.35*foam+.5*F);

  col=applyFog(col,cameraPosition,vWorld);
  gl_FragColor=vec4(col,1.);
}`;

function buildClipmap(half, levels) {
  const pos = [];
  const idx = [];
  const n = half * 2 + 1;
  for (let l = 0; l < levels; l++) {
    const map = new Int32Array(n * n).fill(-1);
    const hole = l === 0 ? 0 : half / 2 - 2;
    const vert = (i, j) => {
      const k = j * n + i;
      if (map[k] < 0) {
        map[k] = pos.length / 3;
        pos.push(i - half, l, j - half);
      }
      return map[k];
    };
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const x = i - half;
        const z = j - half;
        if (hole && x >= -hole && x < hole && z >= -hole && z < hole) continue;
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
        if ((i + j) & 1) idx.push(a, c, b, b, c, d);
        else idx.push(a, d, b, a, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class Ocean {
  constructor({ fft, wake, quality, seabed }) {
    const { cell, half, levels } = quality.mesh;
    this.defines = {};
    if (quality.planar) this.defines.PLANAR = 1;
    if (quality.refraction) this.defines.REFRACT = 1;
    if (quality.ripples) this.defines.RIPPLES = 1;
    this.fft = fft;
    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...commonUniforms(),
      ...fft.uniforms,
      ...wake.uniforms,
      uFoamTex: G.uFoamTex,
      uCell: { value: cell }, uHalf: { value: half }, uN: { value: fft.N },
      uCenter: { value: new THREE.Vector2() },
      uSlopeVar: { value: new THREE.Vector3() },
      uSeabed: { value: seabed.texture }, uSeabedSize: { value: seabed.size },
      uResolution: { value: new THREE.Vector2() },
      uNear: { value: 0.5 }, uFar: { value: 14000 },
      uMirror: { value: null }, uMirrorVP: { value: new THREE.Matrix4() },
      uBehind: { value: null }, uBehindDepth: { value: null },
      uHullA: { value: Array.from({ length: MAX_BOATS }, () => new THREE.Vector4()) },
      uHullB: { value: Array.from({ length: MAX_BOATS }, () => new THREE.Vector4()) },
      uDeep: { value: new THREE.Vector3(0.020, 0.068, 0.086) },
      uScatter: { value: new THREE.Vector3(0.06, 0.42, 0.40) },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, uniforms: this.uniforms,
      defines: this.defines, lights: true, toneMapped: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(buildClipmap(half, levels), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 40; // after opaque hulls, before the sky dome
  }

  update(camera, boats) {
    const u = this.uniforms;
    u.uCenter.value.set(camera.position.x, camera.position.z);
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    const a2 = this.fft.amplitude ** 2;
    u.uSlopeVar.value.set(...this.fft.slopeVar).multiplyScalar(a2);
    for (let i = 0; i < MAX_BOATS; i++) {
      const b = boats[i];
      if (!b) { u.uHullB.value[i].set(0, 0, 0, 0); continue; }
      u.uHullA.value[i].set(b.pos.x, b.pos.y, b.pos.z, b.yaw);
      u.uHullB.value[i].set(b.pitch, b.roll, b.boostFx || 0, 1);
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/** Mirrored camera pass: boats, buoys and islands reflected in the sea. */
export class MirrorPass {
  constructor(renderer, scale) {
    this.renderer = renderer;
    this.scale = scale;
    // Mips give rough or distant water a blurrier, steadier reflection.
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.camera = new THREE.PerspectiveCamera();
    this.camera.matrixAutoUpdate = false;
    this.camera.layers.set(LAYER_WATER);
    this.plane = new THREE.Plane();
    this.vp = new THREE.Matrix4();
  }

  setSize(w, h) {
    this.rt.setSize(Math.max(4, Math.round(w * this.scale)), Math.max(4, Math.round(h * this.scale)));
  }

  render(scene, cam, level) {
    const c = this.camera;
    // Reflect the camera about y = level.
    const m = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * level, 0, 0, 1, 0, 0, 0, 0, 1);
    // Flip the camera's own Y as well, which keeps triangle winding intact.
    const flip = new THREE.Matrix4().makeScale(1, -1, 1);
    c.matrixWorld.multiplyMatrices(m, cam.matrixWorld).multiply(flip);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.matrixWorldAutoUpdate = false;
    c.projectionMatrix.copy(cam.projectionMatrix);
    // Oblique near plane: nothing below the waterline leaks into the mirror.
    const p = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(level - 0.35)).applyMatrix4(c.matrixWorldInverse);
    const q = new THREE.Vector4();
    const e = c.projectionMatrix.elements;
    q.x = (Math.sign(p.normal.x) + e[8]) / e[0];
    q.y = (Math.sign(p.normal.y) + e[9]) / e[5];
    q.z = -1;
    q.w = (1 + e[10]) / e[14];
    const cp = new THREE.Vector4(p.normal.x, p.normal.y, p.normal.z, p.constant);
    cp.multiplyScalar(2 / cp.dot(q));
    e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.setClearColor(0, 0);
    r.clear();
    r.render(scene, c);
  }
}

/** Half-resolution copy of everything solid, used to see through the water. */
export class BehindPass {
  constructor(renderer, scale) {
    this.renderer = renderer;
    this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.camera = new THREE.PerspectiveCamera();
  }

  setSize(w, h) {
    this.rt.setSize(Math.max(4, Math.round(w * this.scale)), Math.max(4, Math.round(h * this.scale)));
  }

  render(scene, cam) {
    const mask = cam.layers.mask;
    cam.layers.set(LAYER_WATER);
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.setClearColor(0, 0);
    r.clear();
    r.render(scene, cam);
    cam.layers.mask = mask;
  }
}
