import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { COMMON_GLSL, G, commonUniforms } from './globals.js';
import { drawPass, makePass } from './Fullscreen.js';

const DEPTH = /* glsl */ `
uniform highp sampler2D uDepth; uniform mat4 uInvProj; uniform mat4 uCamWorld;
// Snapped to texel centres: half-res passes would otherwise land on texel corners,
// where rounding differs per row and flat water appears to shadow itself.
vec3 viewPos(vec2 uv){ vec2 ds=vec2(textureSize(uDepth,0)); uv=(floor(uv*ds+.01)+.5)/ds; vec4 p=uInvProj*vec4(vec3(uv,textureLod(uDepth,uv,0.).r)*2.-1.,1.); return p.xyz/p.w; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

// Ground-truth ambient occlusion: horizon search per slice, integrated against
// the cosine lobe, so creases darken without the haloes of classic SSAO.
const AO_FS = /* glsl */ `
varying vec2 vUv; uniform vec2 uTexel; uniform float uProjY;
${DEPTH}
void main(){
  vec3 p=viewPos(vUv); if(-p.z>80.){ gl_FragColor=vec4(1.); return; }
  vec3 r=viewPos(vUv+vec2(uTexel.x,0.)), l=viewPos(vUv-vec2(uTexel.x,0.)), t=viewPos(vUv+vec2(0.,uTexel.y)), b=viewPos(vUv-vec2(0.,uTexel.y));
  vec3 dx=abs(r.z-p.z)<abs(l.z-p.z)?r-p:p-l, dy=abs(t.z-p.z)<abs(b.z-p.z)?t-p:p-b;
  vec3 n=normalize(cross(dx,dy)), v=normalize(-p);
  const float RAD=1.25; float reach=min(RAD*uProjY*.5/(-p.z),.22); float asp=uTexel.x/uTexel.y;
  float j=ign(gl_FragCoord.xy), j2=ign(gl_FragCoord.yx+37.3); float vis=0.;
  for(int s=0;s<AO_SLICES;s++){
    float phi=(float(s)+j)*3.14159265/float(AO_SLICES); vec2 om=vec2(cos(phi),sin(phi));
    vec3 d=vec3(om,0.); vec3 ortho=d-dot(d,v)*v; vec3 axis=normalize(cross(d,v)); vec3 pn=n-axis*dot(n,axis);
    float len=max(length(pn),1e-4); float cn=clamp(dot(pn,v)/len,0.,1.); float gn=sign(dot(ortho,pn))*acos(cn);
    vec2 hc=vec2(-1.);
    for(int k=0;k<AO_STEPS;k++){
      float f=(float(k)+j2)/float(AO_STEPS); f=f*f+.012; vec2 o=vec2(om.x*asp,om.y)*f*reach;
      for(int e=0;e<2;e++){ vec3 q=viewPos(vUv+(e==0?-o:o))-p; float d2=dot(q,q); float w=clamp(1.-d2/(RAD*RAD),0.,1.);
        float c=mix(-1.,dot(q,v)/sqrt(max(d2,1e-6)),w*w*(3.-2.*w)); if(e==0) hc.x=max(hc.x,c); else hc.y=max(hc.y,c); }
    }
    float h0=gn+clamp(-acos(clamp(hc.x,-1.,1.))-gn,-1.5708,1.5708), h1=gn+clamp(acos(clamp(hc.y,-1.,1.))-gn,-1.5708,1.5708);
    vis+=len*.25*((cn+2.*h0*sin(gn)-cos(2.*h0-gn))+(cn+2.*h1*sin(gn)-cos(2.*h1-gn)));
  }
  float ao=clamp(vis/float(AO_SLICES),0.,1.);
  gl_FragColor=vec4(mix(ao,1.,smoothstep(30.,70.,-p.z)),-p.z,0.,1.);
}`;

// Light shafts: what a ray towards the light can see of the bright sky.
const SHAFT_FS = /* glsl */ `
varying vec2 vUv; uniform sampler2D uScene; uniform vec3 uLight; uniform vec3 uLightCol; uniform float uFloor; uniform float uAspect;
${DEPTH}
void main(){
  if(uLight.z<=0.){ gl_FragColor=vec4(0.); return; }
  vec2 d=(uLight.xy-vUv)*.94/float(SHAFT_STEPS); vec2 uv=vUv+d*ign(gl_FragCoord.xy); float acc=0., w=1., ws=0.;
  for(int i=0;i<SHAFT_STEPS;i++){
    vec2 q=clamp(uv,.002,.998); float sky=step(.99999,textureLod(uDepth,q,0.).r);
    float l=dot(textureLod(uScene,q,0.).rgb,vec3(.3,.5,.2)); acc+=sky*min(max(l-uFloor,0.),1.6)*w; ws+=w; w*=.955; uv+=d; }
  float r=length((vUv-uLight.xy)*vec2(uAspect,1.));
  gl_FragColor=vec4(uLightCol*uLight.z*acc/ws*exp(-r*1.9),1.);
}`;

// Volumetric-style sea mist: a short march through drifting 3D noise.
const MIST_FS = /* glsl */ `
precision highp sampler3D;
varying vec2 vUv; uniform sampler3D uNoise3D; uniform float uMist;
${COMMON_GLSL}
${DEPTH}
void main(){
  vec3 vp=viewPos(vUv); float dz=length(vp); vec3 rd=normalize((uCamWorld*vec4(vp,0.)).xyz); vec3 ro=uCamWorld[3].xyz;
  float far=min(dz,210.); const int N=MIST_STEPS; float dt=far/float(N); float t=dt*ign(gl_FragCoord.xy);
  float mu=max(dot(rd,uSunDir),0.); vec3 lit=fogColor(rd)*.95+uSunColor*(.012+.10*pow(mu,8.)); float T=1.; vec3 c=vec3(0.);
  for(int i=0;i<N;i++){ vec3 p=ro+rd*t; float h=exp(-max(p.y,0.)*.16);
    vec3 q=p*vec3(.011,.03,.011)+vec3(uTime*.035,0.,uTime*.016); float n=texture(uNoise3D,q).r*.65+texture(uNoise3D,q*2.7).a*.35;
    float d=smoothstep(.40,.95,n)*h*uMist*smoothstep(2.,14.,t); float a=1.-exp(-d*dt); c+=T*a*lit; T*=1.-a; t+=dt; }
  gl_FragColor=vec4(c,T);
}`;

const COMPOSE_FS = /* glsl */ `
varying vec2 vUv; uniform sampler2D uScene; uniform sampler2D uAO; uniform sampler2D uMistTex; uniform sampler2D uShaftTex; uniform vec2 uHalf; uniform float uUseAO;
void main(){
  vec3 c=max(texture2D(uScene,vUv).rgb,0.);
  if(uUseAO>.5){
    vec2 m=texture2D(uAO,vUv).rg; float a=m.r, w=1.; // depth-aware blur
    for(int i=0;i<8;i++){ float t=float(i)*.7854; vec2 q=texture2D(uAO,vUv+vec2(cos(t),sin(t))*uHalf*(i%2==0?1.4:2.6)).rg; float k=exp(-abs(q.g-m.g)*5.); a+=q.r*k; w+=k; }
    a/=w; float l=dot(c,vec3(.333)); c*=mix(1.,a,.80*(1.-smoothstep(.7,2.2,l))); // lit highlights are not ambient
  }
  vec4 m=vec4(0.); vec3 sh=vec3(0.);
  // 3x3 box matches the noise tile of interleaved gradient noise, cancelling it
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 o=vUv+vec2(x,y)*uHalf; m+=texture2D(uMistTex,o); sh+=texture2D(uShaftTex,o).rgb; } m/=9.;
  gl_FragColor=vec4(min(c*m.a+m.rgb+sh/9.,vec3(40.)),1.);
}`;

// Per-pixel motion blur from depth reprojection. Pixels on the player's boat
// use the boat's own motion, so the hull stays crisp while the sea streaks.
const MOTION_FS = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDiffuse; uniform mat4 uPrevVP; uniform vec3 uCamDelta; uniform mat4 uBoatInv; uniform mat4 uBoatPrev; uniform float uShutter; uniform float uAspect;
${DEPTH}
vec3 boatPos(vec3 rel){ return (uBoatInv*vec4(rel,1.)).xyz; }
bool onBoat(vec3 l){ return abs(l.x)<1.75&&abs(l.z)<6.1&&l.y>-.75&&l.y<2.6; }
void main(){
  vec4 src=texture2D(tDiffuse,vUv); if(uShutter<=0.){ gl_FragColor=src; return; }
  vec3 vp=viewPos(vUv); vec3 rel=mat3(uCamWorld)*vp; vec3 l=boatPos(rel); bool me=onBoat(l);
  vec3 prev=me?(uBoatPrev*vec4(l,1.)).xyz:rel+uCamDelta;
  vec4 q=uPrevVP*vec4(prev,1.); vec2 v=(vUv-(q.xy/max(q.w,.01)*.5+.5))*uShutter;
  float m=length(v*vec2(uAspect,1.)); if(m<.0012){ gl_FragColor=src; return; }
  v*=min(1.,.055/m); float j=ign(gl_FragCoord.xy)-.5; vec3 c=src.rgb; float w=1.;
  for(int i=0;i<BLUR_TAPS;i++){ float t=(float(i)+.5+j)/float(BLUR_TAPS)-.5; vec2 uv=clamp(vUv+v*t,.001,.999);
    if(!me){ vec3 o=viewPos(uv); if(o.z>vp.z+1.5&&onBoat(boatPos(mat3(uCamWorld)*o))) continue; } // don't smear the hull over the water
    c+=texture2D(tDiffuse,uv).rgb; w+=1.; }
  gl_FragColor=vec4(c/w,1.);
}`;

const GRADE_FS = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime; uniform float uAspect; uniform float uExposure;
uniform vec2 uFocus; uniform float uLens; uniform float uSmear; uniform float uStorm; uniform float uFade;
float h1(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 h2(vec2 p){ return vec2(h1(p),h1(p+19.19)); }
// Rain beading on the lens: static dots plus a few that streak outwards at speed.
vec2 lens(vec2 uv,float t,float amt,out float m){
  vec2 o=vec2(0.); m=0.;
  for(int l=0;l<2;l++){ float sc=l==0?7.:15.; vec2 q=uv*vec2(uAspect,1.)*sc; q.y+=t*(l==0?.12:.03); vec2 i=floor(q); vec2 f=fract(q)-.5; vec2 r=h2(i+float(l)*31.);
    float life=fract(t*(.10+.12*r.x)+r.y); float on=step(1.-amt*(l==0?.30:.42),h1(i+7.7+floor(t*(.10+.12*r.x)+r.y)));
    vec2 d=f-(r-.5)*.6; d.y*=.8; float s=(l==0?.17:.20)*(.4+.6*r.y)*(1.-life*.6); float k=smoothstep(s,s*.2,length(d))*on; o+=d/s*k*(l==0?.020:.010); m+=k; }
  return o;
}
vec3 aces(vec3 v){
  const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  v=A*v; vec3 a=v*(v+.0245786)-.000090537; vec3 b=v*(.983729*v+.4329510)+.238081; return clamp(B*(a/b),0.,1.);
}
void main(){
  vec2 uv=vUv; float m; vec2 lo=lens(uv,uTime,uLens,m); uv-=lo;
  if(uSmear>.01){ float n=sin(uv.x*41.+uTime*3.)*.5+sin(uv.x*97.-uTime*5.)*.5; uv.y+=n*.012*uSmear; uv.x+=sin(uv.y*33.)*.004*uSmear; }
  vec2 d=uv-uFocus; float r=length(d*vec2(uAspect,1.));
  float ca=.0011*r*r; vec3 c;
  c.r=texture2D(tDiffuse,uv+d*ca).r; c.g=texture2D(tDiffuse,uv).g; c.b=texture2D(tDiffuse,uv-d*ca).b;
  c*=1.+m*.10;
  c*=uExposure;
  c=aces(c*1.15);
  // Grade: teal-blue shadows, neutral mids, a little warmth left in the highlights
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,mix(1.02,.90,uStorm));
  c=mix(c*vec3(.86,1.005,1.10)+vec3(0.,.0012,.0030),c,smoothstep(.0,.46,l));
  c*=mix(vec3(1.),vec3(1.02,1.,.97),smoothstep(.55,1.,l));
  c=mix(c,c*c*(3.-2.*c),.22);
  vec2 v=(vUv-.5)*vec2(1.,.92); c*=1.-dot(v,v)*.62;
  c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
  float g=h1(gl_FragCoord.xy+fract(uTime)*91.7)-.5; c+=g*(.020-.010*l);
  gl_FragColor=vec4(c*uFade,1.);
}`;

class ScenePass extends Pass {
  constructor(fx) { super(); this.fx = fx; }

  setSize(w, h) { this.fx.resizeTargets(w, h); }

  render(renderer, writeBuffer) {
    const { fx } = this;
    renderer.setRenderTarget(fx.sceneRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(fx.scene, fx.camera);

    const cam = fx.camera;
    fx.inv.value.copy(cam.projectionMatrixInverse);
    fx.world.value.copy(cam.matrixWorld);
    if (fx.ao) {
      fx.aoMat.uniforms.uProjY.value = cam.projectionMatrix.elements[5];
      drawPass(renderer, fx.aoMat, fx.aoRT);
    }
    drawPass(renderer, fx.mistMat, fx.mistRT);
    if (fx.shafts) { fx.aimShafts(); drawPass(renderer, fx.shaftMat, fx.shaftRT); }
    drawPass(renderer, fx.composeMat, writeBuffer);
  }
}

class MotionBlurPass extends Pass {
  constructor(fx) { super(); this.fx = fx; }

  render(renderer, writeBuffer, readBuffer) {
    this.fx.motionMat.uniforms.tDiffuse.value = readBuffer.texture;
    drawPass(renderer, this.fx.motionMat, writeBuffer);
  }
}

class GradePass extends Pass {
  constructor(mat) { super(); this.mat = mat; this.needsSwap = false; }

  render(renderer, writeBuffer, readBuffer) {
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    drawPass(renderer, this.mat, this.renderToScreen ? null : writeBuffer);
  }
}

export class PostFX {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.ao = quality.ao;
    this.sceneRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.msaa });
    this.sceneRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const half = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.aoRT = half();
    this.shaftRT = half();
    this.shafts = quality.shaftSteps;
    this.mistRT = half();
    this.inv = { value: new THREE.Matrix4() };
    this.world = { value: new THREE.Matrix4() };
    const depth = { uDepth: { value: this.sceneRT.depthTexture }, uInvProj: this.inv, uCamWorld: this.world };
    this.halfTexel = { value: new THREE.Vector2() };
    this.aoMat = makePass(AO_FS, { ...depth, uTexel: this.halfTexel, uProjY: { value: 1 } }, { defines: { AO_SLICES: quality.aoSlices || 1, AO_STEPS: quality.aoSteps || 1 } });
    this.aspect = { value: 1 };
    this.shaftMat = makePass(SHAFT_FS, {
      ...depth, uScene: { value: this.sceneRT.texture }, uLight: { value: new THREE.Vector3() }, uLightCol: { value: new THREE.Color() },
      uFloor: { value: 0.6 }, uAspect: this.aspect,
    }, { defines: { SHAFT_STEPS: quality.shaftSteps || 1 } });
    this.motionMat = makePass(MOTION_FS, {
      ...depth, tDiffuse: { value: null }, uPrevVP: { value: new THREE.Matrix4() }, uCamDelta: { value: new THREE.Vector3() },
      uBoatInv: { value: new THREE.Matrix4() }, uBoatPrev: { value: new THREE.Matrix4() }, uShutter: { value: 0 }, uAspect: this.aspect,
    }, { defines: { BLUR_TAPS: quality.blurTaps || 1 } });
    this.mist = { value: 0.01 };
    this.mistMat = makePass(MIST_FS, { ...commonUniforms(depth), uNoise3D: G.uNoise3D, uMist: this.mist }, { defines: { MIST_STEPS: quality.mistSteps } });
    this.composeMat = makePass(COMPOSE_FS, {
      uScene: { value: this.sceneRT.texture }, uAO: { value: this.aoRT.texture }, uMistTex: { value: this.mistRT.texture }, uShaftTex: { value: this.shaftRT.texture },
      uHalf: this.halfTexel, uUseAO: { value: this.ao ? 1 : 0 },
    });
    this.gradeMat = makePass(GRADE_FS, {
      tDiffuse: { value: null }, uTime: G.uTime, uAspect: this.aspect, uExposure: { value: 1 },
      uFocus: { value: new THREE.Vector2(0.5, 0.5) }, uLens: { value: 0 }, uSmear: { value: 0 }, uStorm: G.uStorm,
      uFade: { value: 1 },
    });
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.composer.setPixelRatio(1);
    this.composer.addPass(new ScenePass(this));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.13, 0.5, 1.5);
    this.composer.addPass(this.bloom);
    if (quality.blurTaps) this.composer.addPass(new MotionBlurPass(this));
    this.composer.addPass(new GradePass(this.gradeMat));

  }

  resizeTargets(w, h) {
    this.sceneRT.setSize(w, h);
    const hw = Math.max(2, w >> 1);
    const hh = Math.max(2, h >> 1);
    this.aoRT.setSize(hw, hh);
    this.mistRT.setSize(hw, hh);
    this.shaftRT.setSize(hw, hh);
    this.halfTexel.value.set(1 / hw, 1 / hh);
    this.aspect.value = w / h;
  }

  setSize(w, h) { this.composer.setSize(w, h); }

  /** Shafts follow the sun, or a lightning strike while it burns. */
  aimShafts() {
    const u = this.shaftMat.uniforms;
    const flash = G.uFlash.value;
    const dir = flash > 0.12 ? G.uFlashDir.value : G.uSunDir.value;
    const p = this.camera.position.clone().addScaledVector(dir, 5000).project(this.camera);
    const ahead = dir.dot(this.camera.getWorldDirection(new THREE.Vector3()));
    const off = Math.max(Math.abs(p.x), Math.abs(p.y));
    const vis = ahead > 0.05 ? THREE.MathUtils.clamp(1.8 - off, 0, 1) : 0;
    u.uLight.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, vis);
    if (flash > 0.12) { u.uLightCol.value.setRGB(0.5, 0.62, 0.9).multiplyScalar(flash * 0.8); u.uFloor.value = 0.35; }
    else { u.uLightCol.value.copy(G.uSunColor.value).multiplyScalar(0.075); u.uFloor.value = 0.55; }
  }

  /** Feed camera and boat motion to the blur. `strength` is the shutter opening. */
  setMotion(boat, dt, strength, cut) {
    const { camera } = this;
    const u = this.motionMat.uniforms;
    const cam = camera.position;
    const rot = camera.matrixWorldInverse.clone().setPosition(0, 0, 0);
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, rot);
    const now = boat.matrixWorld.clone();
    const e = now.elements;
    now.setPosition(e[12] - cam.x, e[13] - cam.y, e[14] - cam.z);
    if (this.prevVP && !cut && dt > 1e-3) {
      u.uPrevVP.value.copy(this.prevVP);
      u.uCamDelta.value.subVectors(cam, this.prevCam);
      u.uBoatInv.value.copy(now).invert();
      u.uBoatPrev.value.copy(this.prevBoat);
      u.uShutter.value = Math.min((strength / 60) / dt, 1.2);
    } else u.uShutter.value = 0;
    this.prevVP = vp;
    this.prevCam = cam.clone();
    this.prevBoat = now;
  }

  render(dt) { this.composer.render(dt); }

  dispose() {
    [this.sceneRT, this.aoRT, this.mistRT, this.shaftRT].forEach((t) => t.dispose());
    [this.aoMat, this.shaftMat, this.motionMat, this.mistMat, this.composeMat, this.gradeMat].forEach((m) => m.dispose());
    this.bloom.dispose();
    this.composer.dispose();
  }
}
