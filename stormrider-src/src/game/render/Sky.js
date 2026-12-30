import * as THREE from 'three';
import { COMMON_GLSL, G, commonUniforms } from './globals.js';
import { drawPass, makePass } from './Fullscreen.js';

/**
 * Ray-marched storm clouds, rendered a few tiles per frame into a sky map that
 * is then cross-faded with the previous one. The dome, the ocean reflections,
 * the fog and the boat reflections all read this same map, so light agrees.
 */
const SKY_FS = /* glsl */ `
precision highp float; precision highp sampler3D;
varying vec2 vUv;
uniform sampler3D uNoise3D; uniform sampler2D uPrevSky; uniform float uHasPrev;
uniform float uCloudTime; uniform float uCover; uniform float uStormy; uniform vec3 uSun; uniform vec3 uSunCol;
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow;
const float R=2.6e6; const float H0=950.; const float H1=3300.;
float hash(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float shell(float y,float h){ float b=R*y; return (2.*R*h+h*h)/(b+sqrt(b*b+2.*R*h+h*h)); }
vec2 uvOf(vec3 d){ return vec2(atan(d.z,d.x)*0.15915494+0.5, sqrt(clamp(d.y,0.,1.))); }

float density(vec3 p,float h,bool fine){
  vec3 wind=vec3(uCloudTime*22.,0.,uCloudTime*9.);
  vec3 q=p+wind;
  float big=texture(uNoise3D,vec3(q.xz/21000.,.31)).a*.58+texture(uNoise3D,vec3(q.xz/6500.,.73)).a*.42;
  big=clamp((big-.5)*1.45+.5,0.,1.);
  // Break in the overcast towards the low sun.
  vec2 s=normalize(uSun.xz); float along=dot(p.xz,s), across=abs(dot(p.xz,vec2(-s.y,s.x)));
  float gap=smoothstep(2500.,13000.,along)*(1.-smoothstep(.10,.62,across/max(along,1.)));
  float cover=uCover-gap*(.40-.22*uStormy);
  float c=smoothstep(1.-cover-.22,1.-cover+.30,big);
  if(c<=0.) return 0.;
  float shape=texture(uNoise3D,q/vec3(5200.,4200.,5200.)).r;
  float prof=smoothstep(0.,.10,h)*(1.-smoothstep(.45,1.,h));
  float d=clamp((shape*prof-(1.-c)*.78)/max(1.-(1.-c)*.78,.05),0.,1.);
  if(d<=0.) return 0.;
  if(fine){
    vec3 e=texture(uNoise3D,q/vec3(1150.,900.,1150.)+vec3(0.,-uCloudTime*.004,0.)).rgb;
    float er=mix(1.-e.b,e.b,clamp(h*4.,0.,1.));
    d=clamp((d-er*.34)/(1.-er*.34),0.,1.);
  }
  return d;
}
float hg(float c,float g){ return (1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.0796; }

void main(){
  float y=vUv.y*vUv.y; float az=(vUv.x-.5)*6.2831853; float r=sqrt(max(1.-y*y,0.));
  vec3 d=vec3(cos(az)*r,y,sin(az)*r);
  float mu=dot(d,uSun);
  float flat_=dot(normalize(d.xz+1e-5),normalize(uSun.xz));
  // Clear air behind the clouds
  float warm=pow(clamp(flat_*.5+.5,0.,1.),12.);
  vec3 hor=mix(uHorizon,uGlow,warm*.85);
  vec3 sky=mix(hor,uZenith,pow(y,.42));
  sky+=uSunCol*(.020*pow(max(mu,0.),12.)+.05*pow(max(mu,0.),90.)+1.6*pow(max(mu,0.),1800.));

  float t0=shell(y,H0), t1=min(shell(y,H1),t0+15000.);
  float maxD=52000.; vec3 col=vec3(0.); float T=1.;
  float meanT=0., wsum=0.;
  if(t0<maxD){
    float dt=(t1-t0)/float(STEPS); float t=t0+dt*hash(gl_FragCoord.xy);
    float ph=mix(hg(mu,.72),hg(mu,-.12),.42)+.10*hg(mu,.9)*(1.-uStormy*.6);
    float sig=.0052;
    for(int i=0;i<STEPS;i++){
      vec3 p=d*t; float alt=p.y+dot(p.xz,p.xz)/(2.*R); float h=(alt-H0)/(H1-H0);
      float de=density(p,h,true);
      if(de>.002){
        float ls=0.; float st=150.;
        for(int j=0;j<LSTEPS;j++){ vec3 lp=p+uSun*st; float la=lp.y+dot(lp.xz,lp.xz)/(2.*R);
          ls+=density(lp,(la-H0)/(H1-H0),false)*st*.85; st*=1.75; }
        float beer=exp(-ls*sig*.75)+.22*exp(-ls*sig*.14);
        float powder=1.-exp(-de*9.);
        // Dark underbellies, lighter tops: ambient grows with height.
        vec3 amb=mix(vec3(.036,.050,.068),vec3(.36,.43,.51),pow(clamp(h*1.25,0.,1.),.85))*(1.-.45*uStormy);
        amb+=uGlow*.05*warm;
        vec3 L=uSunCol*beer*ph*mix(.6,1.,powder)*.62+amb;
        float a=1.-exp(-de*sig*dt);
        col+=T*a*L; meanT+=t*T*a; wsum+=T*a; T*=1.-a;
        if(T<.015) break;
      }
      t+=dt;
    }
  }
  float dist=wsum>0.?meanT/wsum:t0;
  // Aerial perspective on the cloud deck
  float haze=1.-exp(-pow(dist/21000.,1.35));
  vec3 cl=mix(col,hor*.92*(1.-T),haze);
  vec3 o=sky*T+cl;

  // Rain curtains hanging below the deck
  float n=texture(uNoise3D,vec3(az*.55,uCloudTime*.0016,.2)).a*.6+texture(uNoise3D,vec3(az*1.9,.4,uCloudTime*.003)).a*.4;
  float elev=y;
  float shaft=smoothstep(.50,.72,n)*smoothstep(.20,.02,elev)*(1.-warm*.75);
  float fibre=.75+.25*texture(uNoise3D,vec3(az*9.+elev*2.5,.1,.6)).a;
  o=mix(o,uHorizon*vec3(.40,.43,.47),shaft*fibre*(.35+.4*uStormy));
  // Bright band where sky meets sea
  o=mix(o,hor*1.02,exp(-elev*46.)*.62);

  // Crepuscular rays: smear brightness of the previous map away from the sun
  if(uHasPrev>.5){
    vec3 acc=vec3(0.); float w=1.,ws=0.;
    for(int i=1;i<=12;i++){ vec3 q=normalize(mix(d,uSun,float(i)/13.*.92)); acc+=textureLod(uPrevSky,uvOf(q),2.).rgb*w; ws+=w; w*=.93; }
    acc/=ws; vec3 ex=max(acc-vec3(.62),0.);
    o+=min(ex,vec3(2.))*.16*smoothstep(-.1,.9,mu)*smoothstep(-.01,.08,uSun.y);
  }
  gl_FragColor=vec4(min(o,vec3(24.)),1.);
}`;

const DOME_VS = /* glsl */ `
varying vec3 vDir;
void main(){ vDir=(modelMatrix*vec4(position,0.)).xyz; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }
`;
const DOME_FS = /* glsl */ `
varying vec3 vDir;
${COMMON_GLSL}
uniform mediump sampler3D uNoise3D; uniform float uEnv;
void main(){
  vec3 d=normalize(vDir);
  if(uEnv>.5){
    // Environment probe: the lower half is dark sea so hulls get a real horizon line.
    if(d.y<0.){
      float f=pow(1.+d.y,5.); vec3 r=skyRadiance(vec3(d.x,-d.y,d.z),5.);
      vec3 sea=vec3(.012,.034,.044)*2.*dot(skyAmbient(),vec3(.4))+r*(.03+.6*f);
      gl_FragColor=vec4(sea,1.); return; }
    gl_FragColor=vec4(min(skyRadiance(d,1.),vec3(6.)),1.); return;
  }
  // Wispy detail the map is too coarse to hold
  vec2 uv=skyUV(vec3(d.x,max(d.y,0.),d.z));
  vec3 p=vec3(d.xz/(max(d.y,0.)+.16)*.9,uTime*.0012);
  vec3 n=texture(uNoise3D,p).rgb*.65+texture(uNoise3D,p*2.7).rgb*.35;
  vec3 dd=normalize(vec3(d.x,max(d.y,0.),d.z)+(vec3(n.r,n.g,n.b)-.52)*vec3(.045,.022,.045)*smoothstep(.0,.25,d.y));
  vec3 c=skyRadiance(dd,0.);
  float l=dot(c,vec3(.333));
  c*=1.+(n.b-.45)*.30*smoothstep(.02,.3,d.y)*(1.-smoothstep(1.,4.,l));
  c+=flashLight(d)*(.35+1.3*smoothstep(.06,.5,l))*(.55+.9*n.r);
  gl_FragColor=vec4(c,1.);
}`;

export class Sky {
  constructor(renderer, noise, { width = 2048, steps = 40, tiles = 64 }) {
    this.renderer = renderer;
    this.cols = tiles / 4;
    this.tileCount = tiles;
    const height = width / 4;
    const make = () => new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType, depthBuffer: false,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
      generateMipmaps: true,
    });
    this.maps = [make(), make(), make()];
    this.maps.forEach((m) => renderer.initRenderTarget(m));
    this.width = width;
    this.height = height;
    this.a = 0; this.b = 1; this.c = 2;
    this.tile = 0;
    G.uNoise3D.value = noise;
    this.params = {
      cover: 0.7, stormy: 0.4,
      zenith: new THREE.Color(), horizon: new THREE.Color(), glow: new THREE.Color(),
      sun: new THREE.Color(),
    };
    this.mat = makePass(SKY_FS, {
      uNoise3D: G.uNoise3D, uPrevSky: { value: null }, uHasPrev: { value: 0 },
      uCloudTime: { value: 0 }, uCover: { value: 0.7 }, uStormy: { value: 0.4 },
      uSun: G.uSunDir, uSunCol: { value: this.params.sun },
      uZenith: { value: this.params.zenith }, uHorizon: { value: this.params.horizon },
      uGlow: { value: this.params.glow },
    }, { defines: { STEPS: steps, LSTEPS: 4 } });

    const geo = new THREE.SphereGeometry(1, 48, 24);
    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: DOME_VS, fragmentShader: DOME_FS,
      uniforms: commonUniforms({ uNoise3D: G.uNoise3D, uEnv: { value: 0 } }),
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
    });
    this.dome = new THREE.Mesh(geo, this.domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 50;

    this.envMat = new THREE.ShaderMaterial({
      vertexShader: DOME_VS, fragmentShader: DOME_FS,
      uniforms: commonUniforms({ uNoise3D: G.uNoise3D, uEnv: { value: 1 } }),
      side: THREE.BackSide, depthWrite: false, toneMapped: false,
    });
    this.envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(geo, this.envMat);
    envDome.frustumCulled = false;
    this.envScene.add(envDome);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.env = null;
  }

  latch(time) {
    const u = this.mat.uniforms;
    u.uCloudTime.value = time;
    u.uCover.value = this.params.cover;
    u.uStormy.value = this.params.stormy;
  }

  renderTiles(target, from, count) {
    const { cols } = this;
    const tw = this.width / cols;
    const th = this.height / 4;
    target.scissorTest = true;
    for (let i = from; i < from + count; i++) {
      target.scissor.set((i % cols) * tw, Math.floor(i / cols) * th, tw, th);
      // Build the mip chain only once the map is complete: the mips are the
      // blurred sky used by rough water, fog and ambient light.
      target.texture.mipmapsAutoUpdate = i === this.tileCount - 1;
      drawPass(this.renderer, this.mat, target);
    }
    target.scissorTest = false;
  }

  /** Fill every map immediately (used once while loading). */
  prime(time) {
    this.a = 0;
    this.b = 1;
    this.c = 2;
    this.latch(time);
    const u = this.mat.uniforms;
    u.uHasPrev.value = 0;
    u.uPrevSky.value = this.maps[this.c].texture; // never sample the map being drawn
    this.renderTiles(this.maps[this.a], 0, this.tileCount);
    u.uHasPrev.value = 1;
    u.uPrevSky.value = this.maps[this.a].texture;
    this.renderTiles(this.maps[this.b], 0, this.tileCount);
    this.a = this.b;
    this.tile = 0;
    this.bind(0);
    this.bakeEnvironment();
  }

  bind(mix) {
    G.uSkyA.value = this.maps[this.a].texture;
    G.uSkyB.value = this.maps[this.b].texture;
    G.uSkyMix.value = mix;
  }

  update(time, perFrame = 1) {
    if (this.tile === 0) {
      this.latch(time);
      this.mat.uniforms.uPrevSky.value = this.maps[this.b].texture;
    }
    const n = Math.min(perFrame, this.tileCount - this.tile);
    this.renderTiles(this.maps[this.c], this.tile, n);
    this.tile += n;
    if (this.tile >= this.tileCount) {
      this.a = this.b;
      this.b = this.c;
      this.c = 3 - this.a - this.b;
      this.tile = 0;
      this.bakes = (this.bakes || 0) + 1;
      if (this.bakes % 5 === 0) this.bakeEnvironment();
    }
    const m = this.a === this.b ? 0 : this.tile / this.tileCount;
    this.bind(m);
  }

  bakeEnvironment() {
    const old = this.env;
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 10, { size: 128 });
    if (this.onEnvironment) this.onEnvironment(this.env.texture);
    if (old) old.dispose();
  }

  dispose() {
    this.maps.forEach((m) => m.dispose());
    if (this.env) this.env.dispose();
    this.pmrem.dispose();
    this.mat.dispose();
    this.domeMat.dispose();
    this.envMat.dispose();
  }
}
