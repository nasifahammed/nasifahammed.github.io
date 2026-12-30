import * as THREE from 'three';
import { CASCADES } from '../sim/spectrum.js';
import { COMMON_GLSL, G, commonUniforms } from './globals.js';

const QUAD = [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0];

/** Falling streaks in a box that wraps around the camera, plus surface splashes. */
export class Rain {
  constructor(scene, count, fft) {
    const quad = (n) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const s = new Float32Array(n * 4);
      for (let i = 0; i < s.length; i++) s[i] = Math.random();
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4));
      g.instanceCount = n;
      return g;
    };
    this.count = count;
    this.camVel = { value: new THREE.Vector3() };
    this.wind = { value: new THREE.Vector3(3.5, 0, 1.6) };
    const blend = {
      transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    };
    this.streakMat = new THREE.ShaderMaterial({
      ...blend,
      uniforms: commonUniforms({ uCamVel: this.camVel, uWindV: this.wind }),
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uTime; uniform vec3 uCamVel; uniform vec3 uWindV; varying float vA; varying float vY; varying vec3 vW; varying float vX;
        const vec3 BOX=vec3(44.,26.,44.);
        void main(){
          float sp=21.+aSeed.w*7.; vec3 v=vec3(uWindV.x,-sp,uWindV.z);
          vec3 p=aSeed.xyz*BOX+v*uTime; vec3 c=cameraPosition;
          p=c+mod(p-c+BOX*.5,BOX)-BOX*.5;
          vec3 rel=v-uCamVel; float s=length(rel); vec3 d=rel/s;
          float len=clamp(s*.021,.35,1.5); vec3 toC=c-p; float dist=length(toC);
          vec3 side=normalize(cross(d,toC)); float w=.0065+dist*.00085;
          vec3 q=p-d*len*position.y+side*position.x*w;
          vA=smoothstep(.8,3.2,dist)*(1.-smoothstep(14.,22.,dist)); vY=position.y; vX=position.x*2.; vW=q;
          gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: /* glsl */ `
        ${COMMON_GLSL}
        varying float vA; varying float vY; varying vec3 vW; varying float vX;
        void main(){
          vec3 V=normalize(vW-cameraPosition); float mu=max(dot(V,uSunDir),0.);
          // A streak is a lens: it shows the bright sky behind and above it.
          vec3 c=skyRadiance(normalize(V+vec3(0.,.35,0.)),4.)*1.05+uSunColor*(.018+.25*pow(mu,14.))+vec3(.7,.82,1.)*uFlash*.9;
          float a=vA*(1.-vX*vX)*sin(3.14159*clamp(vY,0.,1.))*(.13+.12*uRain);
          gl_FragColor=vec4(c*a,a*.75); }`,
    });
    this.streaks = new THREE.Mesh(quad(count), this.streakMat);
    this.streaks.renderOrder = 85;

    const [L0, L1] = CASCADES.map((c) => c.size.toFixed(4));
    this.splashMat = new THREE.ShaderMaterial({
      ...blend,
      uniforms: { ...commonUniforms(), uDisp0: fft.uniforms.uDisp0, uDisp1: fft.uniforms.uDisp1, uN: { value: fft.N } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uTime; uniform sampler2D uDisp0; uniform sampler2D uDisp1; uniform float uN;
        varying vec2 vUv; varying float vK; varying vec3 vW; varying float vS;
        void main(){
          float t=uTime*(2.6+aSeed.z)+aSeed.w*50.; float cyc=floor(t), k=fract(t);
          vec2 r=fract(sin(vec2(dot(vec2(cyc,aSeed.x*91.),vec2(12.99,78.23)),dot(vec2(cyc+3.7,aSeed.y*57.),vec2(39.35,11.13))))*43758.5453);
          const float B=40.; vec2 xz=r*B; xz=cameraPosition.xz+mod(xz-cameraPosition.xz+B*.5,B)-B*.5;
          vec3 d=textureLod(uDisp0,xz/${L0}+.5/uN,0.).xyz+textureLod(uDisp1,xz/${L1}+.5/uN,0.).xyz;
          vec3 p=vec3(xz.x+d.x,d.y+.01,xz.y+d.z);
          vec3 toC=cameraPosition-p; vec3 side=normalize(vec3(toC.z,0.,-toC.x));
          float s=(.055+.055*aSeed.z)*(.5+k*.9);
          p+=side*position.x*s*1.5+vec3(0.,1.,0.)*position.y*s*1.4;
          vUv=vec2(position.x*2.,position.y); vK=k; vW=p; vS=aSeed.z*9.;
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: /* glsl */ `
        ${COMMON_GLSL}
        varying vec2 vUv; varying float vK; varying vec3 vW; varying float vS;
        void main(){
          // Little crown: a soft flared cup with a few beads thrown clear
          float x=vUv.x, y=vUv.y; float open=.30+.55*vK; float h=.62*sin(3.14*min(vK*1.2+.08,1.));
          float ax=abs(x); float wall=smoothstep(.20,.0,abs(ax-open*(.45+y*.75)))*smoothstep(h,h*.25,y);
          float cup=smoothstep(open,open*.2,ax)*smoothstep(h*.45,0.,y)*.6;
          float a=(wall*.30+cup*.7)*smoothstep(0.,.06,y+.03);
          for(int i=0;i<3;i++){ float fi=float(i); vec2 c=vec2((fract(vS*1.7+fi*.37)-.5)*1.3*(.4+vK),h*(.8+.5*fract(vS*2.3+fi*.61))); a+=smoothstep(.075,.02,length(vec2(x-c.x,(y-c.y)*1.1)))*.9; }
          a*=(1.-vK)*.55*(1.-smoothstep(12.,20.,length(vW-cameraPosition)));
          vec3 c=(skyAmbient()*1.35+uSunColor*.05); gl_FragColor=vec4(c*a,a); }`,
    });
    this.splashes = new THREE.Mesh(quad(Math.round(count * 0.32)), this.splashMat);
    this.splashes.renderOrder = 65;
    for (const m of [this.streaks, this.splashes]) { m.frustumCulled = false; scene.add(m); }
  }

  update(camVel) {
    this.camVel.value.lerp(camVel, 0.2);
    const r = G.uRain.value;
    this.streaks.visible = this.splashes.visible = r > 0.02;
    this.streaks.geometry.instanceCount = Math.floor(this.count * Math.min(r, 1));
    this.splashes.geometry.instanceCount = Math.floor(this.count * 0.32 * Math.min(r, 1));
  }

  dispose() {
    this.streaks.geometry.dispose();
    this.splashes.geometry.dispose();
    this.streakMat.dispose();
    this.splashMat.dispose();
  }
}
