// The film: one deterministic function of time. Every shot says where the camera is and what moves; scrubbing just works.
import {THREE,V,Q,clamp,lerp,smooth,ease,noise,wob,TIMES,mixTime,setAir,sunVec,AIR,envFrom,makeSky,TX,makeTextures,std,rng,canvas,tex,M4} from './core.js';
import {makeTerrain,makeRiver,makeBridge,makePlants,makeGrass,makePuffs,height,hillTop,HILL,FIELD,riverZ,MOSQUE,WATER,cityMask} from './land.js';
import {makeCity,houses,laneAt,HALL,hallMats,NORIA,inHall} from './city.js';
import {makeWings,makeStork,flapStork,makeFeathers,makeBirds} from './wings.js';
import {makeLibrary,makeGlobeRoom,makeWorkshop,shaft,motes} from './sets.js';
import {makeMoon,makeLunarGround,lunarHeight,CR} from './moon.js';
import {CUES,SCENES,DURATION} from './timeline.js';
export {CUES,SCENES,DURATION};
const cue=Object.fromEntries(CUES.map(c=>[c.id,c.t]));const IMPACT=cue.i3-5.2,STEP=cue.g3;

// smooth interpolation through [time,a,b,c...] keys
export function track(K){const n=K.length,d=K[0].length-1;return t=>{if(t<=K[0][0])t=K[0][0];if(t>=K[n-1][0])t=K[n-1][0];let i=0;while(i<n-2&&t>K[i+1][0])i++;const a=K[i],b=K[i+1],h=b[0]-a[0],s=(t-a[0])/h,m=(j,c)=>{const p=K[Math.max(0,j-1)],q=K[Math.min(n-1,j+1)];return(q[c]-p[c])/(q[0]-p[0])},s2=s*s,s3=s2*s,o=[];for(let c=1;c<=d;c++)o.push((2*s3-3*s2+1)*a[c]+(s3-2*s2+s)*h*m(i,c)+(-2*s3+3*s2)*b[c]+(s3-s2)*h*m(i+1,c));return o}}
const E=(s,l,y)=>[HILL.x+.62*s+.78*l,y,HILL.z+.78*s-.62*l];
// dolly: [px,py,pz, lx,ly,lz, fov] from a to b, nearly linear so the camera never stops breathing
const go=(a,b,o={})=>u=>{const k=lerp(u,ease(u),o.e??.35),q=a.map((x,i)=>lerp(x,b[i],k));return{p:q.slice(0,3),l:q.slice(3,6),fov:q[6],...o}};

export async function buildStage(renderer,progress){
  const st={renderer},tick=async(n,f)=>{progress(n);await new Promise(r=>setTimeout(r));return f()};
  await tick('Mixing plaster, clay and stone',makeTextures);
  // light probes for each hour, from the same sky the camera sees
  st.env={};await tick('Reading the sky',()=>{const s=new THREE.Scene(),k=makeSky();k.material.uniforms.uGnd.value=1;s.add(k);for(const n in TIMES){setAir({...TIMES[n],stars:0});AIR.sky.value[2]=0;st.env[n]=envFrom(renderer,s)}
    const r=new THREE.Scene(),bx=(x,y,z,a,b,c,col,i)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(a,b,c),new THREE.MeshBasicMaterial({color:new THREE.Color(col).multiplyScalar(i)}));m.position.set(x,y,z);r.add(m)};const rm=new THREE.Mesh(new THREE.BoxGeometry(10,6,10),new THREE.MeshBasicMaterial({color:new THREE.Color('#b08a66').multiplyScalar(.75),side:THREE.BackSide}));r.add(rm);bx(0,-2.9,0,10,.1,10,'#7a4a2c',.45);bx(4.9,.8,0,.1,2.4,2.2,'#ffe2b8',9);bx(-4.9,.4,2.4,.1,.7,.5,'#ffa860',10);bx(-2,.0,-4.9,.4,.6,.1,'#ffb070',9);bx(1.6,1.2,4.9,2.4,.35,.1,'#ffd9a8',5);bx(0,2.9,0,1.8,.1,8,'#3a2618',.6);for(let i=0;i<5;i++)bx(-4+i*2,0,-4.8,.25,5,.2,'#2a1a10',.5);st.env.room=envFrom(renderer,r)});
  const W=st.world=new THREE.Scene();W.fog=new THREE.FogExp2(0,1e-4);st.sky=makeSky();W.add(st.sky);
  const sun=st.sun=new THREE.DirectionalLight(0xffffff,4);sun.castShadow=true;sun.shadow.mapSize.setScalar(Q.shadow);sun.shadow.normalBias=.35;sun.shadow.bias=-.0002;W.add(sun,sun.target);
  await tick('Raising the hills of the Sierra Morena',()=>W.add(makeTerrain()));
  await tick('Letting in the river',()=>{st.river=makeRiver();W.add(st.river,makeBridge())});
  st.plants=makePlants();await tick('Building the city, house by house',()=>{st.city=makeCity(st.plants);W.add(st.city)});
  await tick('Planting palms, olives and cypress',()=>{for(const[x,z,k,s]of[[-24,78,'p',1.05],[-14,98,'p',.9],[22,76,'p',1.1],[28,100,'c',.95],[-28,99,'c',1],[14,103,'o',1],[-31,83,'o',1.05],[31,88,'o',.95]])st.plants.userData.city(x,z,k,s);for(const[x,z]of[[-120,112],[-150,160],[-112,165],[-168,120]])st.plants.userData.city(x,z,'p',1);st.plants.userData.finish();W.add(st.plants);
    st.grassHill=makeGrass(...E(6,0,0).filter((_,i)=>i!=1),34,Q.low?2600:8500,['#a3985a','#8f8f4e','#c0a968','#7f8646']);st.grassField=makeGrass(FIELD.x,FIELD.z,46,Q.low?3000:9000,['#c2a765','#b3984f','#a7964f','#8d8a48']);W.add(st.grassHill,st.grassField)});
  await tick('Lighting the hearths',()=>{const r=rng(17),L=[],D=[];houses.filter((_,i)=>i%29==0).slice(0,34).forEach(h=>{for(let i=0;i<(Q.low?4:7);i++)L.push([h.x+2,h.y+6,h.z,1.5,0,i/7+r()*.05])});for(let i=0;i<(Q.low?26:64);i++){const x=(r()-.5)*760;L.push([x,WATER+1.6+r()*3.5,riverZ(x)+(r()-.5)*130,26+r()*26,1,r()])}for(let i=0;i<34;i++)D.push([FIELD.x+(r()-.5)*2,height(FIELD.x,FIELD.z)+.3,FIELD.z+(r()-.5)*2,1.6+r()*1.5,2,r()]);st.puffs=makePuffs(L);st.dust=makePuffs(D);W.add(st.puffs,st.dust);
    st.shafts=new THREE.Group();for(const q of[-2,-1,0,1,2])shaft(st.shafts,[0,0,0],[1,-.29,0],20,3,3,1.15,1.35,'#ffcd92',.10);st.shafts.children.forEach((m,i)=>{m.rotation.y=-Math.PI/2;m.position.set((i-2)*HALL.px,HALL.floor+3.9,HALL.z0+.4)});motes(st.shafts,[0,HALL.floor+3,HALL.z0+14],[18,6,26],Q.low?160:420,'#ffd9a0',2.4);W.add(st.shafts)});
  await tick('Preening the wings',()=>{st.wings=makeWings();st.storks=[0,1,2].map(makeStork);st.birds=makeBirds(70);st.fly=makeFeathers(Q.low?70:130);st.hero=makeFeathers(1);W.add(st.wings,...st.storks,st.birds,st.fly,st.hero);
    const m=new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{tM:{value:null}},vertexShader:'varying vec2 vU;void main(){vU=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 vU;uniform sampler2D tM;void main(){float r=dot(vU,vU);float z=sqrt(max(0.,1.-r));vec2 uv=vec2(atan(vU.x,z)/6.2832+.19,asin(vU.y)/3.1416+.5);vec3 c=texture2D(tM,uv).rgb;gl_FragColor=vec4(c*c*vec3(1.,.93,.80)*5.2*(.75+.25*z),smoothstep(1.,.96,r));}'}));m.renderOrder=-5;m.visible=false;st.disc=m;W.add(m)});
  await tick('Shelving the scrolls',()=>st.library=makeLibrary(st.env.room));await tick('Engraving the brass globe',()=>st.globe=makeGlobeRoom(st.env.room));await tick('Opening the workshop',()=>st.shop=makeWorkshop(st.env.room));
  await tick('Shaping the Moon',()=>{st.moon=makeMoon();st.ground=makeLunarGround();st.disc.material.uniforms.tM.value=st.moon.userData.moon.material.map;for(const s of[st.moon,st.ground]){const f=makeFeathers(1);s.add(f);s.userData.f=f}const c=st.moon.userData.stars.clone();st.ground.add(c)});
  // the hall keeps its own dim daylight
  hallMats.forEach(m=>{m.envMap=st.env.morn;m.envMapIntensity=.20});
  st.cam=new THREE.PerspectiveCamera(40,1.78,.12,9000);st.lastEnv=null;return st}

const _q=new THREE.Quaternion(),_e=new THREE.Euler(),_m=new THREE.Matrix4();
const feather=(m,i,p,rx,ry,rz,s)=>m.setMatrixAt(i,_m.compose(V(...p),_q.setFromEuler(_e.set(rx,ry,rz,'YXZ')),V(s,s,s)));
// put the wings on a path; they pitch and bank from their own motion
function fly(o,path,t,x={}){const p=path(t),a=path(t-.25),b=path(t+.25),dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],h=Math.atan2(-dx,-dz),a2=path(t-.6),b2=path(t+.6);let dh=Math.atan2(-(b2[0]-p[0]),-(b2[2]-p[2]))-Math.atan2(-(p[0]-a2[0]),-(p[2]-a2[2]));dh=Math.atan2(Math.sin(dh),Math.cos(dh));
  o.position.set(p[0],p[1]+wob(t*.8,2)*.16,p[2]);o.rotation.set(Math.atan2(dy,Math.hypot(dx,dz))*.8+(x.pitch||0)+wob(t*.9,4)*.02,h+(x.yaw||0),clamp(dh*1.3,-.7,.7)+(x.roll||0)+wob(t*.7,1)*.05,'YXZ');return{p,h}}
const wingState=(o,s)=>{const u=o.userData.u;for(const k in u)u[k].value=k=='uK'?2:0;for(const k in s)u[k].value=s[k]};
const local=(h,p,r,u,f)=>[p[0]+Math.cos(h)*r-Math.sin(h)*f,p[1]+u,p[2]-Math.sin(h)*r-Math.cos(h)*f];       // right / up / forward of the flyer

// ---- flight paths
const hy=hillTop,rest=E(-5,0,0),restY=height(rest[0],rest[2])+1.5;
const launch=track([[STEP-3,...E(-5,0,restY)],[STEP+.1,...E(-4.6,0,restY)],[STEP+1.5,...E(2,0,restY+.1)],[137.4,...E(15,0,hy-4)],[139.4,...E(42,1,hy-24)],[141.4,...E(78,3,hy-41)],[143.1,...E(112,5,hy-43)],[145,...E(150,6,hy-37)]]);
const P2=track([[143,-318,82,-478],[146.5,-282,84,-420],[150,-248,82,-366],[153,-216,78,-312]]);
const P3=track([[149,-196,70,-300],[153,-150,68,-240],[157,-96,64,-186],[160,-60,60,-150]]);
const P4=track([[156,-86,47,-170],[160,-50,45,-112],[164,-26,44,-48],[166,-20,44,-16]]);
const P5=track([[162,-34,46,40],[165,-46,45,100],[168,-54,42,162],[171,-50,40,214]]);
const P6=track([[167,-20,58,96],[170,34,57,132],[173,96,54,160],[176,160,50,176]]);
const D1=track([[174,372,44,150],[177,402,38.5,126],[179.4,428,33,112],[181,440,33.5,102],[183.5,462,27,90],[185,478,25,84]]);
const D2=track([[187,455,31,96],[188.5,474,27.5,86],[189.5,487,25.5,80],[190.4,499,20.5,72],[191.2,510,14.6,66],[IMPACT,FIELD.x-1,height(FIELD.x,FIELD.z)+.75,FIELD.z+.6],[IMPACT+.5,FIELD.x+1.4,height(FIELD.x,FIELD.z)+.42,FIELD.z-.4],[IMPACT+1.3,FIELD.x+2,height(FIELD.x,FIELD.z)+.36,FIELD.z-.7],[400,FIELD.x+2,height(FIELD.x,FIELD.z)+.36,FIELD.z-.7]]);
const gy=height(FIELD.x,FIELD.z);
const storkLand=track([[182.5,FIELD.x-38,gy+9.5,FIELD.z+31],[184.4,FIELD.x-31,gy+4.4,FIELD.z+26],[185.8,FIELD.x-27.4,gy+1.75,FIELD.z+23.4],[186.8,FIELD.x-26.2,gy+.86,FIELD.z+22.5],[190,FIELD.x-26,gy+.72,FIELD.z+22.4]]);
const swirl=(c,r,n,s=1,o={})=>({type:'swallow',mode:'swirl',c,r,n,speed:s,...o}),stream=(c,r,n,dir,o={})=>({type:'dove',mode:'stream',c,r,n,dir,...o});

const chase=(path,off,lk,fov,x={})=>(u,t,S)=>{const{p,h}=S.pose,q=off(u,t),l=lk(u,t);return{p:local(h,p,...q),l:local(h,p,...l),fov:typeof fov=='function'?fov(u):fov,...x}};
const nz=HALL.z0,fl=HALL.floor;
// ---- the shot list. set: which scene; T: time of day; sh: shadow radius; rf: river reflection; run: per-frame action; diss: dissolve seconds
export const SHOTS=[
 {t:0,set:'world',T:'dawn',sh:190,rf:1,rays:1.0,cam:go([-342,4.6,303,-60,15,331,34],[-312,5.6,306,-60,17,330,31]),fl:[stream([-190,24,300],70,16,[.93,.12,.35],{speed:1.6}),swirl([-120,20,320],50,10,.8)]},
 {t:9.2,set:'world',T:'dawn',T2:'morn',mix:[.05,.45],sh:210,rf:1,rays:.8,diss:1.4,cam:go([-196,12,372,-34,14,228,40],[-140,66,330,6,4,120,40]),fl:[stream([-60,34,230],80,22,[.8,.1,-.6],{speed:1.7}),swirl([0,40,160],60,14)]},
 {t:16.9,set:'world',T:'dawn',T2:'morn',mix:[.35,.7],sh:230,rays:.7,diss:1.2,cam:go([-250,66,196,60,12,20,38],[-146,50,150,120,12,-10,36]),fl:[swirl([-60,44,90],55,26),stream([0,40,60],90,12,[.9,.05,-.4],{speed:1.8})]},
 {t:24.5,set:'world',T:'morn',cheat:[66,46],expo:1.12,sh:46,diss:.9,near:1,cam:(u)=>{const z=lerp(-118,-101,u),a=laneAt(3,z),b=laneAt(3,z+22);return{p:[a[0]+.4,height(...a)+lerp(1.5,2.3,u),a[1]],l:[b[0]-.5,height(...b)+3.0,b[1]],fov:44}},fl:(()=>{const c=laneAt(3,-80);return[swirl([c[0],height(...c)+13,c[1]],16,16,.8),{type:'dove',mode:'burst',c:[...[0].map(()=>laneAt(3,-101)[0]),height(...laneAt(3,-101))+.12,laneAt(3,-101)[1]],r:2.6,n:9,t0:26.4,a:1.4}]})()},
 {t:30.6,set:'world',T:'morn',sh:44,rf:1,near:1,cam:go([NORIA.x+20,4.0,NORIA.z+25,NORIA.x-1,7.6,NORIA.z,40],[NORIA.x+13,3.2,NORIA.z+21,NORIA.x-2,8.4,NORIA.z,42]),fl:[swirl([NORIA.x-8,17,NORIA.z],20,12,.9)]},
 {t:35.6,set:'world',T:'morn',sh:80,rays:.35,cam:go([-40,25,30,-6,35,63,36],[-28,31,34,-7,37,63,34]),fl:[swirl([-14,38,56],20,34,1.1)],run(S,t){S.stork(0,a=>{const k=t*.42+2;return[-8+Math.cos(k)*17,40+Math.sin(t*.3)*1.5,63+Math.sin(k)*15]},t,.82)}},
 {t:42.1,set:'world',T:'morn',sh:60,diss:1,cam:go([25,12.4,107,-5,21,66,42],[20,12.9,101,-7,25,64,40]),fl:[{type:'dove',mode:'burst',c:[8,MOSQUE.y+.22,96],r:9,n:26,t0:43.4,a:-2.2},swirl([-8,38,64],18,14)]},
 {t:47.6,set:'world',T:'morn',cheat:[-83,16.5],sh:58,hall:1,diss:1,expo:2.15,ao:1,vig:.75,cam:go([.0,fl+1.7,nz-5,.4,fl+3.3,nz+22,46],[.0,fl+1.95,nz+13,.0,fl+3.5,nz+40,43])},
 {t:54.0,set:'world',T:'morn',cheat:[-79,17.5],sh:52,hall:1,expo:2.25,vig:.7,cam:u=>{const k=u;return{p:[lerp(-1.6,2.2,k),fl+1.35,nz+lerp(15,11,k)],l:[lerp(-9,-3.4,k),fl+lerp(5.2,6.6,k),nz+lerp(7,1,k)],fov:48,roll:lerp(-.03,.03,k)}},fl:[{type:'dove',mode:'stream',c:[-3,fl+6,nz+6],r:10,n:4,dir:[.3,.05,-1],speed:1.2,h:1.5}]},
 {t:59.7,set:'library',diss:1.2,expo:1.75,blur:.8,focus:3.6,range:1.1,cam:go([-.2,1.75,5.3,-3.3,1.75,1.4,42],[-1.0,1.8,1.5,-3.4,1.65,-3.2,42])},
 {t:66.6,set:'library',diss:.7,expo:1.12,blur:1.7,range:.10,auto:1,cam:go([-.15,1.68,2.35,.62,.9,1.12,36],[.42,1.52,1.72,.76,.9,1.06,34])},
 {t:72.3,set:'globe',diss:1.2,expo:1.25,blur:2.1,range:.10,cam:u=>{const a=lerp(.9,1.5,u),r=lerp(1.12,1.26,u);return{p:[Math.cos(a)*r,1.42+lerp(.34,.22,u),Math.sin(a)*r],l:[Math.cos(a)*.05-lerp(.1,.0,u),1.44,.05],fov:33,focus:r-.56}}},
 {t:80.2,set:'globe',diss:1,expo:1.35,cam:go([1.5,1.55,2.5,0,1.55,0,42],[-1.4,1.25,3.9,.2,2.35,-.6,56])},
 {t:cue.e3-.7,set:'globe',diss:.7,expo:1.25,blur:.7,auto:1,range:.6,cam:go([-2.3,1.5,1.35,1.5,2.35,-.05,38],[-1.7,1.55,1.0,3.6,3.3,-.25,36]),sky:'morn'},
 {t:95.1,set:'shop',diss:1.1,expo:1.02,sky:'morn',lit:1,cam:go([3.5,2.7,4.3,.2,1.25,-.1,46],[1.5,3.0,4.6,.1,1.25,-.1,46])},
 {t:101.4,set:'shop',diss:.8,expo:1.02,sky:'morn',blur:.9,auto:1,range:.55,cam:go([.7,2.7,2.9,1.5,1.3,.1,40],[2.9,2.5,2.7,1.9,1.35,.0,42])},
 {t:108.7,set:'shop',diss:.9,expo:1.0,sky:'morn',cam:go([-3.0,1.6,4.6,.1,1.55,-.3,50],[-.3,2.0,5.2,0,1.6,-.4,52])},
 {t:116,set:'world',T:'gold',sh:42,near:1,diss:1.3,rays:.6,cam:go([...E(-17,-4.5,hy+6.6),...E(18,3,hy-9),42],[...E(-14.8,-1.0,hy+5.6),...E(24,1.4,hy-9),40]),fl:[swirl(E(30,10,hy+8),26,10)],run:(S,t)=>S.ready(t)},
 {t:124.2,set:'world',T:'gold',sh:26,near:1,blur:.5,auto:1,range:1.6,rays:.8,cam:go([...E(-1.4,7.2,restY+.5),...E(-5,1.0,restY+.15),32],[...E(-3.4,6.7,restY+.1),...E(-5,1.6,restY+.25),30]),run:(S,t)=>S.ready(t)},
 {t:130.9,set:'world',T:'gold',sh:30,near:1,rays:.5,cam:go([...E(4.5,-4.4,restY+4.6),...E(-5,.2,restY+.1),44],[...E(3.6,-1.2,restY+3.4),...E(-5,0,restY+.3),42]),run:(S,t)=>S.ready(t)},
 {t:STEP+.1,set:'world',T:'gold',sh:60,near:1,rays:.4,cam:(u,t,S)=>{const p=S.pose.p,a=E(-13+u*17,-2.4+u,restY+4.4-u*u*4.5);return{p:a,l:[p[0],p[1],p[2]],fov:lerp(46,40,u)}},run(S,t){S.wings.visible=true;S.pose=fly(S.wings,launch,t);const l=smooth(STEP+1,STEP+2,t);wingState(S.wings,{uFlut:.02+.05*l,uFlex:.2+.9*l,uTwist:.1*l,uFlap:.04})}},
 {t:138,set:'world',T:'gold',sh:80,near:1,rays:.4,path:launch,W:t=>{const k=smooth(142.2,143.6,t);return{uFlut:.075-.03*k,uFlex:lerp(.75,1.75,k),uTwist:.05*wob(t*3,1),uFlap:lerp(.12,.05,k)}},rot:t=>({pitch:-.28*(1-smooth(141.6,143.4,t)),roll:.12*wob(t*2.2,3)*(1-smooth(142,143.5,t))}),cam:chase(launch,u=>[lerp(2.4,-1.8,u),lerp(6.2,4.8,u),lerp(-5.6,-7.4,u)],u=>[0,lerp(-3,-1.8,u),8],54,{shake:1.6})},
 {t:144.0,set:'world',T:'gold',sh:130,rays:.3,path:P2,W:t=>({uFlut:.04,uFlex:1.5+.2*Math.sin(t*1.3),uTwist:.05*wob(t,1),uFlap:.05+.05*Math.sin(t*1.3)}),cam:chase(P2,u=>[lerp(-3.5,3,u),lerp(4.8,6.2,u),lerp(-7.5,-9,u)],u=>[0,-3.4,12],50,{shake:.7}),fl:[swirl([-255,86,-385],34,14)]},
 {t:150.2,set:'world',T:'gold',sh:110,rays:.5,diss:.6,path:P3,W:t=>({uFlut:.04,uFlex:1.45+.2*Math.sin(t*1.1),uTwist:.04*wob(t,2),uFlap:.05+.04*Math.sin(t*1.1)}),cam:chase(P3,u=>[lerp(8.4,6.6,u),lerp(2.4,4.2,u),lerp(4.6,-2.5,u)],u=>[lerp(.4,-.6,u),-.2,lerp(.2,1.4,u)],44,{shake:.5}),run(S,t){S.escort(t,[[3.4,-.4,-2.0],[-4.2,1.3,1.8],[-6.2,.6,-3.4]])}},
 {t:157,set:'world',T:'gold',sh:120,diss:.6,path:P4,W:t=>({uFlut:.04,uFlex:1.4,uTwist:.05*wob(t,3),uFlap:.06+.05*Math.sin(t*1.2)}),cam:chase(P4,u=>[lerp(1.5,-1.5,u),lerp(13,17,u),lerp(-2.5,-5,u)],u=>[0,-20,lerp(7,9,u)],50,{shake:.4}),fl:[swirl([-46,30,-110],42,30)],run(S,t){S.escort(t,[[5.2,-3,3],[-5.4,-4,-2.6]])}},
 {t:163.3,set:'world',T:'gold',T2:'late',mix:[0,.35],sh:150,rf:1,rays:.55,diss:.6,path:P5,W:t=>({uFlut:.04,uFlex:1.5,uTwist:.06*wob(t,4),uFlap:.05+.05*Math.sin(t)}),cam:chase(P5,u=>[lerp(-3,2.5,u),lerp(5.6,4.4,u),lerp(-8.6,-8,u)],u=>[0,-3.2,12],52,{shake:.6}),fl:[stream([-60,34,190],60,14,[.5,.05,.85])]},
 {t:168.6,set:'world',T:'gold',T2:'late',mix:[.35,.6],sh:120,rays:.9,diss:.6,path:P6,W:t=>({uFlut:.045,uFlex:1.6+.25*Math.sin(t*1.2),uTwist:.05*wob(t,5),uFlap:.06+.07*Math.sin(t*1.2)}),cam:chase(P6,u=>[lerp(-5.4,2.4,u),lerp(-3.6,3.6,u),lerp(8.4,7.4,u)],u=>[0,.1,0],46,{shake:.5}),run(S,t){S.escort(t,[[5.4,1.2,-4],[-4.8,1.8,-6],[7.4,.2,-9]])}},
 {t:174.7,set:'world',T:'late',sh:120,rays:.6,diss:.9,path:D1,W:t=>{const k=smooth(177,182,t);return{uFlut:.05+.05*k,uFlex:1.4-.5*k,uTwist:.22*k*wob(t*2.6,1),uFlap:.05+.14*k*wob(t*3,2)}},rot:t=>{const k=smooth(177,182,t);return{pitch:.20*k*Math.sin(t*2.1),roll:.42*k*wob(t*1.6,5),yaw:.18*k*wob(t*1.3,8)}},cam:chase(D1,u=>[lerp(5.5,3.0,u),lerp(3.4,3.9,u),lerp(-7.6,-7.0,u)],u=>[0,-.4,6],52,{shake:1})},
 {t:183.4,set:'world',T:'late',sh:22,near:1,blur:.55,auto:1,range:.8,rays:.5,diss:.4,cam:(u,t)=>{const p=storkLand(t);return{p:[FIELD.x-22.6-u*.4,gy+.75,FIELD.z+27.2],l:[p[0],p[1]+.1,p[2]],fov:lerp(17,22,u)}},run(S,t){const s=S.storks[0];s.visible=true;const p=storkLand(t),k=smooth(184.0,185.6,t),f=smooth(186.6,187.6,t);S.pose=null;s.position.set(...p);const fp=flapStork(s,t,0,(1-k)*.8,1.15);s.position.y+=fp;s.rotation.set(lerp(.02,.95,k)*(1-f*.85),Math.atan2(-.8,.6)+Math.PI*0+.0,0,'YXZ');s.userData.legs.rotation.x=1.2*smooth(184.2,185.8,t);const uu=s.userData.u;if(f>0){uu.uFlap.value=lerp(uu.uFlap.value,.7,f);uu.uFlex.value=lerp(uu.uFlex.value,.4,f)}}},
 {t:188.3,set:'world',T:'late',sh:60,near:1,rays:.3,path:D2,W:t=>{const k=smooth(188.5,191,t);return{uFlut:.11,uFlex:.5,uTwist:.35*wob(t*4,1),uFlap:.20*wob(t*4,2)+.18*k,uLoss:.10*k}},rot:t=>{const k=smooth(188.6,191.4,t);return{pitch:-.25*k+.25*wob(t*2.2,1)*k,roll:.75*k*wob(t*2.0,5)+.3*k,yaw:.35*k*wob(t*1.8,8)}},cam:chase(D2,u=>[lerp(1.6,.9,u),lerp(2.2,1.5,u),lerp(-6.0,-5.0,u)],u=>[0,lerp(-.4,-.2,u),5],lerp(56,60,.5),{shake:4}),run(S,t){S.shed(t,188.4,D2)}},
 {t:IMPACT,set:'world',T:'late',sh:20,near:1,rays:.6,blur:.2,auto:1,range:4,cam:go([FIELD.x-4.6,gy+2.0,FIELD.z+9.4,FIELD.x+1.4,gy+1.0,FIELD.z-.6,44],[FIELD.x-2.6,gy+2.9,FIELD.z+8.4,FIELD.x+1.7,gy+.7,FIELD.z-.7,42],{jolt:IMPACT}),run:(S,t)=>S.wreck(t)},
 {t:199.4,set:'world',T:'late',T2:'dusk',mix:[0,.16],sh:46,rays:1,diss:1.3,cam:u=>{const k=ease(u);return{p:[FIELD.x+lerp(10.5,12.5,k),gy+lerp(3.2,4.2,k),FIELD.z+lerp(-6.5,-7,k)],l:[FIELD.x+lerp(0,-40,k),gy+lerp(.5,lerp(4,9,k),k),FIELD.z+lerp(0,16,k)],fov:lerp(40,46,k)}},fl:[swirl([FIELD.x-50,gy+22,FIELD.z+5],26,26,.8)],run(S,t){S.wreck(t);S.stork(1,()=>[FIELD.x-34+(t-199)*3.2,gy+13+(t-199)*.8,FIELD.z+2],t,.25)}},
 {t:206.6,set:'world',T:'dusk',sh:120,diss:1.6,moon:1,cam:go([-236,74,236,-40,30,10,40],[-226,82,226,-20,92,10,38]),run(S,t){const k=(t-206.6)/10,c=S.cam;S.hero.visible=true;const d=2.6,a=lerp(-.17,.06,k)+.04*Math.sin(t*.9),b=lerp(-.17,.10,ease(k));S.heroView={d,x:a,y:b,rx:.5+.5*Math.sin(t*.8),ry:t*.35,rz:.7*Math.sin(t*.6)}}},
 {t:216,set:'moon',diss:1.6,expo:.95,L:[.55,.25,.8],earth:[2200,-90,900],cam:go([-20,8,360,14,4,0,34],[40,16,262,10,2,0,36]),run(S,t){const k=(t-216)/8;S.floatF(S.moon,3.2,lerp(.12,-.42,k),lerp(-.16,.16,k),t)}},
 {t:224,set:'moon',diss:1,expo:.95,L:[.82,.16,-.55],earth:[-160,30,880],cam:u=>{const k=ease(u),a=lerp(1.72,2.62,k),r=lerp(214,176,u);return{p:[Math.sin(a)*r,lerp(20,14,u),Math.cos(a)*r],l:[lerp(66,0,k),lerp(10,-4,k),lerp(78,0,k)],fov:40}}},
 {t:230.4,set:'ground',diss:1,expo:1.0,cam:u=>{const k=ease(clamp(u*1.05));return{p:[lerp(-90,30,k),lerp(215,125,k),lerp(60,-40,k)],l:[lerp(-6,4,k),lerp(-40,-16,k),lerp(CR.z+20,CR.z+10,k)],fov:lerp(48,42,k)}}},
 {t:cue.j4+1.2,set:'ground',diss:1.4,expo:1.0,sun:[-400,105,20],cam:(u,t,S)=>{const c=S.ground.userData.crest;return{p:[c[0]-1.1+u*.9,c[1]+1.75+u*.25,c[2]+4.6+u*.5],l:[c[0]-.9+u*.2,c[1]+lerp(.9,.7,u),c[2]-3],fov:44}},run(S,t){const f=S.ground.userData.f,[x,,z0]=S.ground.userData.crest,z=z0+1.5,y=lunarHeight(x,z)-.12,a=t-(cue.j4+1.2),k=clamp(a/6.5),q=ease(k);feather(f,0,[x+Math.sin(a*.9)*.5*(1-k),y+.42+(1-q)*2.2,z+Math.cos(a*.7)*.3*(1-k)],lerp(.5*Math.sin(a*1.1),-1.25,q),.35+(1-q)*a*.3,.6*(1-q)*Math.cos(a*1.3)+.12*q,1.1);f.instanceMatrix.needsUpdate=true}},
];
SHOTS.forEach((s,i)=>{s.i=i;s.t1=SHOTS[i+1]?.t??DURATION});
export const shotAt=t=>{let i=SHOTS.length-1;while(i>0&&t<SHOTS[i].t)i--;return SHOTS[i]};

// ---- helpers the shots call
export function wire(st){const S=st,r=rng(23),RR=[...Array(200)].map(()=>[r(),r(),r(),r(),r(),r()]);
  S.ready=t=>{const w=S.wings,g=.5+.5*wob(t*.8,3),p=E(-5,0,0);w.visible=true;w.position.set(p[0],restY+.03*wob(t,1),p[2]);w.rotation.set(-.02+.03*wob(t*.9,5),Math.atan2(-.62,-.78),.04*wob(t*.7,2),'YXZ');wingState(w,{uFlut:.03+.03*g,uFlex:.15+.35*g,uTwist:.08*wob(t*1.4,1),uFlap:.05+.05*g});S.pose={p:[p[0],restY,p[2]],h:Math.atan2(-.62,-.78)}};
  S.stork=(i,f,t,gl=0)=>{const s=S.storks[i],p=f(t),q=f(t+.1);s.visible=true;const b=flapStork(s,t,i*2.1,gl);s.position.set(p[0],p[1]+b,p[2]);const dx=q[0]-p[0],dy=q[1]-p[1],dz=q[2]-p[2];s.rotation.set(Math.atan2(dy,Math.hypot(dx,dz))*.7,Math.atan2(-dx,-dz),gl>.5?.35:0,'YXZ')};
  S.escort=(t,L)=>L.forEach((o,i)=>{const s=S.storks[i],{p,h}=S.pose,w=smooth(-.2,.5,Math.sin(t*.55+i*2)),b=flapStork(s,t*.94,i*1.9,w*.9);s.visible=true;s.position.set(...local(h,p,o[0]+wob(t*.5,i)*.5,o[1]+wob(t*.6,i+4)*.35+b,o[2]+wob(t*.4,i+9)*.7));s.rotation.set(.03,h+wob(t*.5,i+2)*.06,wob(t*.6,i+6)*.14,'YXZ')});
  S.shed=(t,t0,path)=>{const f=S.fly;f.visible=true;let n=0;for(let i=0;i<f.count0;i++){const q=RR[i%200],b=t0+q[0]*(IMPACT-t0),a=t-b;if(a<0)continue;const p=path(b);feather(f,n++,[p[0]+(q[1]-.5)*3+Math.sin(a*2+q[2]*9)*.5-a*2,p[1]+(q[3]-.3)*1.2-a*.5+a*a*.0,p[2]+(q[4]-.5)*3+a*.8],a*4*q[2],q[3]*6+a*3,a*3*q[4],.5+q[5]*.4)}f.count=n;f.instanceMatrix.needsUpdate=true};
  S.wreck=t=>{const a=t-IMPACT,w=S.wings;w.visible=true;const p=D2(t),k=smooth(0,1.3,a);w.position.set(p[0],p[1]+.35*k,p[2]);w.rotation.set(lerp(-.5,.34,k)+.02*Math.exp(-a)*Math.sin(a*20),-.55,lerp(.7,.26,k),'YXZ');wingState(w,{uLoss:.12+.45*smooth(0,.5,a),uBreak:smooth(0,.35,a),uFlut:.012+.10*Math.exp(-a*1.2)+.012*(.5+.5*wob(t,3)),uFlex:lerp(1.4,-.25,k),uTwist:.1*Math.exp(-a*2)*Math.sin(a*14),uFlap:.03});S.dust.material.uniforms.uBurst.value=a;S.dust.material.uniforms.uAmt.value.z=1;S.dust.visible=true;
    const f=S.fly;f.visible=true;for(let i=0;i<f.count0;i++){const q=RR[i%200],v=q[0]*2.2+.5,an=q[1]*6.283,x=FIELD.x+1+Math.cos(an)*v*(1-Math.exp(-a*1.5))*2.6+a*.10*(1-q[3]),z=FIELD.z-.3+Math.sin(an)*v*(1-Math.exp(-a*1.5))*2.6,up=(1-Math.exp(-a*2.2))*(1.2+q[2]*4.2),fall=(.32+q[3]*.38)*a,g=gy+.05+q[5]*.22,y=Math.max(g,gy+.6+up-fall),on=y>g?1:0;const s=on?1:.0;feather(f,i,[x+Math.sin(a*1.3+q[4]*9)*.4*on,y,z+Math.cos(a*1.1+q[5]*9)*.4*on],on?.6*Math.sin(a*1.6+q[2]*6):.12*(q[2]-.5),q[4]*6+(on?a*.7:up),on?.7*Math.cos(a*1.4+q[3]*6):.2*(q[3]-.5),.45+q[5]*.4)}f.count=f.count0;f.instanceMatrix.needsUpdate=true};
  S.floatF=(sc,d,x,y,t)=>{S.viewF={f:sc.userData.f,d,x,y,rx:.6+.5*Math.sin(t*.7),ry:t*.3,rz:.8*Math.sin(t*.5)}};
  S.fly.count0=S.fly.count;return S}

// ---- light and air for one instant
const _t=V();
export function applyWorld(S,P,center,radius,env,o={}){setAir(P);AIR.night.value=smooth(6,-2,P.el);const d=o.cheat?sunVec(...o.cheat):P.el<-1?sunVec(-60,38):sunVec(P.az,Math.max(P.el,2.2)),s=S.sun;
  s.color.setRGB(...P.sun);s.intensity=P.si*(o.hall?1.5:1);const c=s.shadow.camera,R=radius;if(c.right!=R){c.left=c.bottom=-R;c.right=c.top=R;c.near=1;c.far=R*2+700;c.updateProjectionMatrix();s.shadow.normalBias=clamp(R/Q.shadow*4.2,.02,.6)}
  const tx=2*R/Q.shadow*4;_t.set(Math.round(center[0]/tx)*tx,Math.round(center[1]/tx)*tx,Math.round(center[2]/tx)*tx);s.target.position.copy(_t);s.position.copy(_t).addScaledVector(d,R+350);
  if(S.lastEnv!=env){S.world.environment=S.env[env];S.lastEnv=env}S.world.environmentIntensity=P.ei;hallMats.forEach(m=>m.envMapIntensity=o.hall?.24:.13*P.ei+.04);S.world.fog.density=1e-4}

export function frame(S,lens,t,opt={}){const sh=shotAt(t),u=clamp((t-sh.t)/(sh.t1-sh.t)),cam=S.cam,o=lens.o;AIR.time.value=t+20;S.pose=null;S.heroView=S.viewF=null;let scene;
  if(sh.set=='world'){scene=S.world;const P=sh.T2?mixTime(TIMES[sh.T],TIMES[sh.T2],lerp(...sh.mix,u)):TIMES[sh.T];
    S.wings.visible=false;S.storks.forEach(s=>s.visible=false);S.fly.visible=S.hero.visible=S.dust.visible=false;S.disc.visible=!!sh.moon;
    if(sh.path){S.wings.visible=true;S.pose=fly(S.wings,sh.path,t,sh.rot?.(t));wingState(S.wings,sh.W(t))}sh.run?.(S,t);
    const c=sh.cam(u,t,S);S.c=c;const fw=V(...c.l).sub(V(...c.p)),L=fw.length();fw.normalize();const k=Math.min(sh.sh*.72,Math.max(L*.5,sh.sh*.5));const ctr=sh.path&&sh.sh<100?S.pose.p:sh.near?c.l:[c.p[0]+fw.x*k,Math.max(6,c.p[1]+fw.y*k),c.p[2]+fw.z*k];
    applyWorld(S,P,ctr,sh.sh,sh.T,{cheat:sh.cheat,hall:sh.hall});o.exp=P.exp*(sh.expo||1);S.birds.userData.update(t,sh.fl);S.city.userData.lod(c.p[0],c.p[2]);S.shafts.visible=!!sh.hall;S.hall??=S.city.getObjectByName('hall');S.hall.visible=Math.abs(c.p[0])<52&&c.p[2]>40&&c.p[2]<190&&c.p[1]<30;const a=c.p;S.puffs.material.uniforms.uAmt.value.set(sh.hall?0:P.el<0?.5:1,P==TIMES.gold||sh.T=='late'||sh.hall?0:sh.T=='dawn'?1:.35,0);
    S.grassHill.visible=Math.hypot(a[0]-HILL.x,a[2]-HILL.z)<260;S.grassField.visible=Math.hypot(a[0]-FIELD.x,a[2]-FIELD.z)<230;S.city.children.find(q=>q.name=='noria').userData.wheel.rotation.z=-t*.42;AIR.wind.value=sh.T=='gold'?1.5:1;S.river.visible=!sh.hall;
    o.sun=P.el>-1?sunVec(P.az,P.el):null;o.rays=(sh.rays||0);S.reflect=sh.rf&&!sh.hall}
  else{o.sun=null;o.rays=0;S.reflect=false;if(sh.sky){setAir({...TIMES[sh.sky],fd:0,fw:0})}else setAir({...TIMES.morn,fd:0,fw:0});AIR.sky.value[3]=1;
    if(sh.set=='library'){scene=S.library;const d=scene.userData;d.upd(t);const q=((t-68.2)/2.6);d.page.value=ease(clamp(q))*.985+.0;feather(d.feather,0,[1.18+.02*Math.sin(t*.5),.93+.35*Math.max(0,1-smooth(66.6,71.5,t))*1.6,1.42+.05*Math.sin(t)],.15+.5*(1-smooth(66.6,71.5,t))*Math.sin(t*1.4),2.4+.5*Math.sin(t*.8)*(1-smooth(66.6,71.5,t)),.25*Math.sin(t*1.2)*(1-smooth(66.6,71.5,t)),.36);feather(d.feather,1,[-.42,.885,1.42],0,.6,0,.3);feather(d.feather,2,[-.2,.89,1.5],0,1.2,0,.26);d.feather.instanceMatrix.needsUpdate=true}
    if(sh.set=='globe'){scene=S.globe;const d=scene.userData,k=smooth(79.5,83.5,t)*(1-smooth(cue.e3-.6,cue.e3+1.5,t)),cl=smooth(84.6,87.2,t)*(1-smooth(90.4,91.5,t)),ls=t-(cue.e2+3.4),fl=ls>0&&ls<1.3?(opt.calm?.25:1)*(Math.exp(-ls*5)+.8*Math.exp(-Math.pow((ls-.28)*14,2))+.5*Math.exp(-Math.pow((ls-.62)*11,2))):0;d.globe.rotation.y=t*.13+2.2;d.birds.userData.update(t,[{type:'dove',mode:'swirl',c:[13,7.4,-2.2],r:5,n:7,h:3,speed:.8}]);d.stars.rotation.set(0,t*.05,-(90-37.9)*Math.PI/180);d.su.uA.value=k*1.2;d.cu.uA.value=cl*.95;d.cu.uF.value=fl*1.6;d.bolt.visible=fl>.28;d.spot.intensity=lerp(190,26,k);d.pts[0].intensity=lerp(5,2.2,k)*(1+.1*Math.sin(t*13)+.07*Math.sin(t*29));d.pts[1].intensity=3.4+fl*150;scene.environmentIntensity=lerp(.62,.26,k)}
    if(sh.set=='shop'){scene=S.shop;const d=scene.userData,k=track([[95,.02],[101.4,.40],[104,.52],[108.7,.90],[111.5,1.08],[120,1.08]])(t)[0],b=smooth(110.5,113,t);wingState(d.wings,{uK:k,uFlut:.012*b,uFlex:.25*b*(1+Math.sin(t*1.5)),uFlap:-.03+b*(.07+.07*Math.sin(t*1.5)),uTwist:.02*Math.sin(t)*b});d.wings.position.y=1.52+b*.12+b*.03*Math.sin(t*1.5);d.wings.rotation.x=lerp(.52,.62,b)}
    if(sh.set=='moon'){scene=S.moon;const d=scene.userData;d.light.position.set(...sh.L).multiplyScalar(500);d.earth.position.set(...sh.earth);d.earth.rotation.y=2.4+t*.01;d.earth.material.uniforms.uL.value.set(...sh.L).normalize();d.moon.rotation.y=.6+t*.002;d.f.visible=!!sh.run;sh.run?.(S,t)}
    if(sh.set=='ground'){scene=S.ground;const l=scene.userData.light;l.position.set(...(sh.sun||[-420,130,-420]));l.target.position.set(...[0,0,-200]);scene.userData.f.visible=!!sh.run;sh.run?.(S,t)}
    S.c=sh.cam(u,t,S);o.exp=sh.expo||1}
  const c=S.c,hk=opt.calm?0:(sh.set=='moon'||sh.set=='ground'?.15:1)*(c.shake??.35),j=c.jolt&&!opt.calm?Math.exp(-(t-c.jolt)*3.2)*.16:0;
  setCam(cam,c.p,c.l,c.fov,(c.roll||0)+hk*.006*wob(t*1.3,9),opt.aspect);if(hk){const s=hk*.0032;cam.rotateX(s*wob(t*1.7,1)+j*Math.sin(t*61)*.3);cam.rotateY(s*wob(t*1.5,2)+j*Math.sin(t*47)*.3)}cam.updateMatrixWorld();
  for(const v of[S.heroView&&{...S.heroView,f:S.hero},S.viewF])if(v){const q=V(v.x*v.d*1.25,v.y*v.d,-v.d).applyMatrix4(cam.matrixWorld);feather(v.f,0,[q.x,q.y,q.z],v.rx,v.ry,v.rz,1.0);v.f.instanceMatrix.needsUpdate=true}
  if(S.disc.visible&&scene==S.world){S.disc.position.set(cam.position.x+1700,cam.position.y+500,cam.position.z-1560);S.disc.scale.setScalar(105);S.disc.lookAt(cam.position)}
  o.blur=sh.blur||0;o.range=sh.range||.3;o.focus=c.focus??(sh.auto?V(...c.p).distanceTo(V(...c.l)):sh.focus||6);o.vig=sh.vig??.55;o.bloom=sh.set=='world'?1:1.15;o.aoR=sh.set=='world'?(sh.hall?.9:1.4):.6;o.ao=sh.set=='moon'||sh.set=='ground'?0:1;o.sat=sh.set=='ground'||sh.set=='moon'?.92:1.07;
  // fades: open from black, blink at impact, close to black
  o.fadeCol=[0,0,0];o.fade=Math.max(1-smooth(0,3.2,t),smooth(DURATION-3.2,DURATION-.4,t));if(t>IMPACT-.05&&t<IMPACT+.9)o.fade=Math.max(o.fade,.92*(1-smooth(IMPACT+.05,IMPACT+.9,t)));
  return{scene,shot:sh}}
export function setCam(cam,p,l,fov,roll=0,aspect){const a=aspect||cam.aspect;cam.aspect=a;const f=a<1.7?2*Math.atan(Math.tan(fov*Math.PI/360)*Math.pow(1.7/a,.52))*180/Math.PI:fov;if(Math.abs(cam.fov-f)>1e-4||cam.la!=a){cam.fov=f;cam.la=a;cam.updateProjectionMatrix()}cam.position.set(...p);cam.up.set(0,1,0);cam.lookAt(...l);if(roll)cam.rotateZ(roll);cam.updateMatrixWorld()}
