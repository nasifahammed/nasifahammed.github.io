// The silk-and-feather wings (each feather is its own mesh inside one draw call), the white stork, and small birds.
import {THREE,V,Q,Geo,M4,rgb,std,patch,TX,rng,noise,clamp,lerp,smooth,AIR,GLOW,glowU,glowP} from './core.js';
const FILL='totalEmissiveRadiance+=diffuseColor.rgb*(uSunColG*.13+vec3(.42,.46,.62)*uNight*.5);';      // light scattered inside the vane
const cat=(P)=>{const c=new THREE.CatmullRomCurve3(P.map(p=>V(...p)));return s=>c.getPoint(clamp(s))};
const spar=cat([[.26,.0,-.05],[1.1,.10,-.36],[2.15,.17,-.56],[3.2,.13,-.34],[4.15,.05,.14]]);
const VP=/*glsl*/`attribute float aT;attribute vec3 aR;attribute vec2 aF;uniform float uK,uFlex,uFlap,uTwist,uLoss,uFlut,uBreak;varying float vK;
vec3 wingPos(vec3 p){float k=clamp((uK*1.12-aT)/.12,0.,1.);k=k*k*(3.-2.*k);vK=k;float q=1.-k,rd=aF.y;vec3 l=p-aR;
 if(q>0.){float a=q*(2.+rd*5.),c=cos(a),s=sin(a);l.xz=mat2(c,s,-s,c)*l.xz;l.xy=mat2(c,-s,s,c)*l.xy;l*=smoothstep(0.,.3,k);
  p=aR+l+vec3(sin(rd*40.+q*5.)*1.5+sign(aR.x)*q*.8,.9+rd*1.7+sin(q*7.+rd*9.)*.3,1.2+cos(rd*31.+q*4.)*1.5)*q;}
 float ls=step(rd,uLoss*.42)*step(.02,aF.x+aF.y*.0+.5*step(.4,aT));if(ls>0.&&uLoss>0.&&aT>.4)p=vec3(0.,-500.,0.);
 float s=p.x<0.?-1.:1.,x=max(abs(p.x)-.25,0.);p.y+=sin(uTime*(11.+rd*7.)+aR.x*5.+rd*20.)*uFlut*aF.x*aF.x*(.4+rd);
 p.y+=uFlex*x*x*.030+uTwist*s*p.z*x*.16;float A=uFlap*(.55+.45*smoothstep(0.,4.,x))+(s<0.?-uBreak*smoothstep(1.6,2.3,x)*1.05:uBreak*.22);p.y+=sin(A)*x;p.x=s*(abs(p.x)-x+cos(A)*x);return p;}`;
function uniforms(){const u={};for(const k of['uK','uFlex','uFlap','uTwist','uLoss','uFlut','uBreak'])u[k]={value:k=='uK'?2:0};return u}
class WG extends Geo{                                                          // Geo + birth order, root and freedom per vertex
  tag(k0,T,R,f){const n=this.count-k0,a=[],b=[],c=[];for(let i=0;i<n;i++){a.push(T);b.push(...R);c.push(typeof f=='number'?0:f.x[i],typeof f=='number'?f:f.r)}this.attr('aT',1,a);this.attr('aR',3,b);this.attr('aF',2,c);return this}
  feather(R,th,len,w,base,tip,T,rd,o={}){const k=this.count,m=o.m||1,dx=Math.cos(th)*m,dz=Math.sin(th),fx=[],S=Q.low?4:7,cv=(rd-.5)*.10*len;this.grid(2,S,(u,v)=>{const q=(u-.5)*w,b=cv*v*v;fx.push(v);const y=(o.lift||0)*v*len-(o.droop??.07)*len*v*v+(o.y||0)-Math.abs(u-.5)*w*.16;return[R[0]+dx*len*v-dz*m*(q+b)*1,R[1]+y,R[2]+dz*len*v+dx*m*(q+b)]},(u,v)=>{const t=smooth(o.t0??.45,1,v),s=.9+rd*.2;return[lerp(base[0],tip[0],t)*s,lerp(base[1],tip[1],t)*s,lerp(base[2],tip[2],t)*s]},{flip:m>0});return this.tag(k,T,R,{x:fx,r:rd})}}
const mirror=(p,m)=>[p[0]*m,p[1],p[2]];
// pal: {pri,sec,gc,lc,mc} each [base,tip]
export function plumage(g,pal,sp=spar,o={}){const r=rng(77),n=o.n||1;const c=k=>pal[k].map(rgb),T0=o.t0??.42;let q=0;const N=132;const birth=()=>T0+(1-T0)*clamp(q++/(N*2));
  for(const m of[1,-1]){const row=(k,cnt,s0,s1,th,len,w,y,op={})=>{const[a,b]=c(k);for(let i=0;i<cnt;i++){const f=i/(cnt-1),s=lerp(s0,s1,f),p=sp(s),R=mirror([p.x,p.y+y+i*.0016,p.z+(op.z||.03)],m);g.feather(R,th(f)+(r()-.5)*.05,len(f)*(.96+r()*.08),w(f),a,b,birth(),r(),{m,...op})}};
    row('pri',11,.60,1,f=>lerp(1.42,.16,Math.pow(f,.9)),f=>lerp(1.42,1.95,Math.sin(f*2.2))*(1-f*.12),f=>.30-.05*f,0,{droop:.05,t0:.35});
    row('sec',17,.02,.60,f=>lerp(1.62,1.44,f),f=>lerp(1.62,1.60,f),()=>.33,.005,{droop:.09,t0:.5});
    row('gc',26,.02,.97,f=>lerp(1.6,.42,Math.pow(f,2.2)),f=>1.0-.28*f,()=>.27,.035,{lift:.02,t0:.55});
    row('lc',30,.02,.96,f=>lerp(1.6,.55,Math.pow(f,2.4)),f=>.66-.2*f,()=>.22,.062,{lift:.02,t0:.5,z:.01});
    row('mc',34,.01,.98,f=>lerp(1.58,.6,Math.pow(f,2.4)),f=>.40-.12*f,()=>.18,.085,{lift:.02,z:-.05});if(o.under&&!Q.low)row('lc',22,.05,.9,f=>lerp(1.6,.6,Math.pow(f,2.4)),()=>.42,()=>.2,-.05,{lift:-.03})}
  return g}
function mats(u,glow){const key='wing',b={u:{...u,...glowU,uNight:AIR.night},vp:VP,v:'transformed=wingPos(position);'};
  const dep=(map)=>{const m=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map,alphaTest:map?.45:0,side:THREE.DoubleSide});return patch(m,{...b,key:key+'d'+!!map})};
  return{f:patch(std({map:TX.feather,alphaTest:.45,alphaToCoverage:true,side:THREE.DoubleSide,roughness:.92}),{...b,key:key+'f',fp:glowP+'uniform float uNight;',f:GLOW(glow)+FILL}),s:patch(std({map:TX.silk.map,normalMap:TX.silk.normalMap,side:THREE.DoubleSide,roughness:.5}),{...b,key:key+'s',fp:glowP+'varying float vK;',f:GLOW(.9)}),w:patch(std({map:TX.wood.map,normalMap:TX.wood.normalMap,roughness:.6}),{...b,key:key+'w'}),df:dep(TX.feather),dn:dep(null)}}
const add=(G,geo,m,d)=>{const o=new THREE.Mesh(geo.build(),m);o.castShadow=o.receiveShadow=true;o.customDepthMaterial=d;o.frustumCulled=false;G.add(o);return o};

export function makeWings(){const G=new THREE.Group(),u=uniforms(),M=mats(u,.42),F=new WG(),S=new WG(),W=new WG(),r=rng(12);
  plumage(F,{pri:['#dcb98a','#4b3323'],sec:['#ecd0a4','#8d6642'],gc:['#f6e2bf','#bd9263'],lc:['#fdf0d8','#dcb88a'],mc:['#fffaf0','#f0d9b2']},spar,{under:0});
  const wood=[1.15,.98,.78],lea=[.55,.33,.22];let q=0;const rod=(pts,R,c=wood)=>{const k=W.count;W.tube(pts,R,Q.low?5:8,c,{s:.8});const m=pts[pts.length>>1];W.tag(k,.02+.30*(q++/44),m,r())};
  for(const m of[1,-1]){rod([...Array(15)].map((_,i)=>{const p=spar(i/14);return mirror([p.x,p.y-.02,p.z-.02],m)}),v=>.044-.022*v);rod([...Array(9)].map((_,i)=>{const p=spar(i/9*.66);return mirror([p.x,p.y-.10,p.z+.52-.1*i/9],m)}),.017);
    for(let i=0;i<10;i++){const s=.05+i*.094,p=spar(s),L=1.0-.25*s*s,a=lerp(1.6,.75,Math.pow(s,2.2));rod([0,.3,.65,1].map(v=>mirror([p.x+Math.cos(a)*L*v,p.y-.04-Math.sin(v*3.1)*-.035,p.z+Math.sin(a)*L*v],m)),v=>.016-.008*v)}
    // silk skin, slack between the ribs
    const k=S.count,xs=[];S.grid(44,8,(U,v)=>{const s=.01+U*.96,p=spar(s),L=(1.02-.25*s*s)*v,a=lerp(1.6,.75,Math.pow(s,2.2)),rib=Math.abs(Math.sin((s-.05)/.094*Math.PI));xs.push(v*.25);return mirror([p.x+Math.cos(a)*L,p.y-.045-rib*Math.sin(v*3.0)*.055,p.z+Math.sin(a)*L],m)},[1.0,.95,.84],{su:4.4,sv:1,flip:m>0});for(let i=0;i<=8;i++)for(let j=0;j<=44;j++){const s=j/44;S.attr('aT',1,[.30+s*.12]);const p=spar(s);S.attr('aR',3,mirror([p.x,p.y,p.z+.3],m));S.attr('aF',2,[xs[i*45+j],.3])}
    // silk ribbons and lashings
    for(let i=0;i<0;i++){const p=spar(.12+i*.22);const kk=S.count,fx=[];S.grid(2,10,(U,v)=>{fx.push(v*1.0);return mirror([p.x+(U-.5)*.06,p.y-.05-v*.16,p.z+.98+v*(.75+i*.12)],m)},rgb(['#b23a2c','#e9dcc0','#c48a2f','#b23a2c'][i]),{});S.tag(kk,.42,mirror([p.x,p.y,p.z+.9],m),{x:fx,r:r()})}
    for(let i=0;i<9;i++){const p=spar(.04+i*.115),kk=W.count;W.tube([-1,-.3,.3,1].map((v,j)=>mirror([p.x+v*.05,p.y-.02,p.z-.02],m)),.052-.025*i/9,8,lea);W.tag(kk,.28,mirror([p.x,p.y,p.z],m),r())}}
  // the empty harness: willow hoops, silk, a mantle of small feathers, and no tail at all
  const body=(v)=>[.24*Math.pow(Math.sin(Math.PI*clamp(v*.9+.07)),.7),-.10+.05*Math.sin(v*3.1),-.42+v*1.65];
  {const kk=S.count;S.grid(18,14,(U,v)=>{const[R,y,z]=body(v),a=-U*6.2832;return[Math.cos(a)*R,y+Math.sin(a)*R*.72,z]},[1,.95,.84],{cu:1,su:1.6,sv:1.7});for(let i=kk;i<S.count;i++){S.attr('aT',1,[.36]);S.attr('aR',3,[0,0,0]);S.attr('aF',2,[0,.5])}}
  for(let i=0;i<7;i++){const[R,y,z]=body(.08+i*.14);rod([...Array(17)].map((_,j)=>[Math.cos(j/16*6.283)*(R+.012),y+Math.sin(j/16*6.283)*(R+.012)*.72,z]),.011)}for(const x of[-.16,.16])rod([[x,-.16,-.45],[x*1.2,-.2,.2],[x*.6,-.12,1.2]],.018);rod([[-.75,.03,-.18],[0,-.02,-.30],[.75,.03,-.18]],.03);rod([[-.62,-.28,-.05],[.62,-.28,-.05]],.018);
  for(const x of[-.42,.42]){rod([[x,-.05,-.2],[x*1.05,-.28,-.05]],.012,lea);rod([[x*.5,-.12,.1],[x*.55,-.42,.2],[x*.2,-.2,.5]],.012,lea)}
  const mc=['#f0e2c6','#cfae80'].map(rgb),dk=['#b8946a','#7a5a3c'].map(rgb);for(let j=0;j<9;j++)for(let i=0;i<9;i++){const v=.06+j*.095,[R,y,z]=body(v),a=.25+i/8*2.64+(j%2)*.15,cx=Math.cos(a)*R*1.03,cy=y+Math.sin(a)*R*.75,rd=r();const[A,B]=j>6?dk:mc;F.feather([cx,cy+.012+(8-j)*.004,z],1.57+(r()-.5)*.2-cx*.25,.33+j*.01,.16,A,B,.6+.38*j/9,rd,{droop:.10,y:0})}
  add(G,F,M.f,M.df);add(G,S,M.s,M.dn);add(G,W,M.w,M.dn);G.userData.u=u;return G}

// White stork (Ciconia ciconia), built on the same plumage at life size, with the tail the wings never had.
export function makeStork(){const G=new THREE.Group(),u=uniforms(),M=mats(u,.45),F=new WG(),B=new WG(),LG=new Geo(),I=new THREE.Group();const bl=['#2b2a2e','#0d0d10'],wh=['#f6f1e6','#e2dac9'];
  plumage(F,{pri:bl,sec:['#35333a','#101014'],gc:['#d9d2c4','#5a565a'],lc:wh,mc:wh},spar,{});for(let i=0;i<13;i++){const f=i/12-.5;F.feather([f*.35,.10-Math.abs(f)*.06,1.55],1.5708-f*1.5,1.35,.36,...[wh[0],wh[1]].map(rgb),0,.3+Math.abs(f)*.3,{droop:.03,t0:.6})}
  const prof=[[-2.55,.0,.46],[-2.35,.05,.44],[-2.15,.17,.40],[-1.9,.20,.36],[-1.65,.15,.28],[-1.3,.15,.16],[-.9,.24,.04],[-.4,.44,-.10],[.2,.52,-.14],[.8,.44,-.10],[1.35,.26,-.02],[1.8,.05,.05]];const cv=new THREE.CatmullRomCurve3(prof.map(p=>V(p[1],p[2],p[0])));
  const T=(k)=>{for(let i=k;i<B.count;i++){B.attr('aT',1,[0]);B.attr('aR',3,[0,0,0]);B.attr('aF',2,[0,.5])}};let k=0;B.grid(16,34,(U,v)=>{const p=cv.getPoint(v),a=-U*6.2832;return[Math.cos(a)*p.x,p.y+Math.sin(a)*p.x*.92,p.z]},(U,v)=>{const s=.9+noise(U*30,v*60)*.14;return[.93*s,.90*s,.83*s]},{cu:1});T(k);
  k=B.count;B.tube([[0,.455,-2.35],[0,.42,-2.9],[0,.36,-3.55]],v=>.085*(1-v*.93),8,rgb('#c4391f'));for(const s of[-1,1]){B.lathe(s*.145,.43,-2.2,[[0,-.03],[.034,0],[0,.03]],8,[.02,.02,.02]);LG.tube([[s*.16,0,-.1],[s*.17,.03,.95],[s*.15,.0,2.1]],.036,6,rgb('#c4391f'));for(let j=-1;j<2;j++)LG.tube([[s*.15,0,2.1],[s*.15+j*.10,-.28,2.12]],.02,5,rgb('#c4391f'))}T(k);
  add(I,F,M.f,M.df);const bm=patch(std({roughness:.7}),{u,vp:VP,v:'transformed=wingPos(position);',key:'storkbody'});add(I,B,bm,M.dn);const lm=new THREE.Mesh(LG.build(),std({roughness:.6}));lm.castShadow=true;lm.position.set(0,-.36,.6);I.add(lm);G.userData.legs=lm;I.scale.setScalar(.245);G.add(I);G.userData.u=u;return G}
// t: time, glide 0..1
export function flapStork(s,t,ph=0,glide=0,amp=1){const u=s.userData.u,c=t*7.2+ph;s.userData.legs.rotation.x=0;u.uFlap.value=(Math.sin(c)*.52+.10)*(1-glide)*amp+.08*glide;u.uFlex.value=.35-Math.cos(c)*.45*(1-glide)+.45*glide;u.uTwist.value=Math.cos(c)*.10*(1-glide);u.uFlut.value=.018;return -Math.sin(c-.4)*.05*(1-glide)}

// one hero feather and drifting ones
export function makeFeathers(n,cols=[['#f0e2c6','#b08a5c'],['#b48d60','#3a2a1e'],['#e2cba4','#82603f']]){const g=new Geo();g.grid(4,12,(u,v)=>[(u-.5)*.23+Math.sin(v*2)*.03,-Math.abs(u-.5)*.05-v*v*.10+.06*v,(v-.5)*.95],(u,v)=>{const s=lerp(1,.42,smooth(.5,1,v));return[s,s*.96,s*.9]},{flip:true});
  const m=new THREE.InstancedMesh(g.build(),patch(std({map:TX.feather,alphaTest:.45,alphaToCoverage:true,side:THREE.DoubleSide,roughness:.62}),{key:'loose',u:{...glowU,uNight:AIR.night},fp:glowP+'uniform float uNight;',f:GLOW(.5)+FILL}),n);const r=rng(4);for(let i=0;i<n;i++)m.setColorAt(i,new THREE.Color(cols[i%cols.length][0]).multiplyScalar(.8+r()*.3));m.frustumCulled=false;m.castShadow=true;return m}

// ---------------------------------------------------------------- small birds, 2 draw calls for everyone
export function makeBirds(max=70){const mk=(kind)=>{const g=new Geo(),sw=kind=='swallow',aw=[];const B=(sw?[[-.10,.0],[-.075,.02],[-.02,.028],[.05,.018],[.09,.004]]:[[-.19,.0],[-.165,.03],[-.12,.036],[-.04,.062],[.06,.052],[.14,.02],[.17,.008]]);const top=sw?[.06,.08,.16]:[.86,.85,.84],bot=sw?[.85,.74,.62]:[.93,.92,.9];
    g.grid(8,B.length-1,(u,v)=>{const q=B[Math.round(v*(B.length-1))],a=-u*6.283;return[Math.cos(a)*q[1],Math.sin(a)*q[1]*.9,q[0]]},(u,v,p)=>p[1]>0?top:bot,{cu:1});let k=g.count;aw.push(...new Array(k).fill(0));
    const L=sw?.17:.33,C=sw?.045:.14;for(const s of[-1,1]){k=g.count;g.grid(6,3,(u,v)=>{const x=s*(.015+u*L),sweep=sw?-.02+u*u*.13:-.05+Math.sin(u*2.6)*-.05+u*u*.16,c=C*(sw?(1-u*.9):(1-Math.pow(u,2.4)*.72));return[x,.02,sweep+(v-.35)*c]},(u,v)=>{const d=sw?1:(u>.6?.55:v>.7?.78:1);return top.map(q=>q*d)},{flip:s<0});for(let i=k;i<g.count;i++)aw.push(Math.abs(g.p[i*3])/L)}
    k=g.count;if(sw)for(const s of[-1,1])g.quad([s*.004,0,.07],[s*.02,0,.075],[s*.05,0,.19],[s*.045,0,.19],top);else g.grid(4,2,(u,v)=>{const a=(u-.5)*1.1;return[Math.sin(a)*(.03+v*.15),.0,.13+Math.cos(a)*v*.15]},(u,v)=>v>.7?[.5,.5,.52]:top);aw.push(...new Array(g.count-k).fill(0));g.attr('aW',1,aw);const geo=g.build(),ph=new THREE.InstancedBufferAttribute(new Float32Array(max*3),3);geo.setAttribute('aB',ph);
    const m=new THREE.InstancedMesh(geo,patch(std({side:THREE.DoubleSide,roughness:.7}),{key:'bird',vp:'attribute float aW;attribute vec3 aB;',v:'{float c=uTime*aB.y+aB.x;float a=(sin(c)*.95+.15)*aB.z+.12*(1.-aB.z);float w=aW;float a2=a+cos(c)*-.55*w*aB.z;float l=abs(position.x);transformed.y+=sin(a2)*l;transformed.x=sign(position.x)*cos(a2)*l;transformed.z+=w*w*.10*aB.z*(.5-.5*sin(c));}'}),max);m.frustumCulled=false;m.castShadow=true;m.count=0;m.userData.b=ph;return m};
  const S=mk('swallow'),D=mk('dove'),G=new THREE.Group();G.add(S,D);const r=rng(99),R=[...Array(max)].map(()=>[r(),r(),r(),r(),r(),r()]),P=V(),P2=V(),M=new THREE.Matrix4(),up=V(0,1,0),q=new THREE.Quaternion(),e=new THREE.Euler(0,0,0,'YXZ'),sc=V();
  const at=(f,t,i,o)=>{const a=R[i],s=f.speed||1;if(f.mode=='stream'){const u=((t*s*.05+a[0])%1)*2-1,d=f.dir||[1,0,0],w=f.r;return o.set(f.c[0]+d[0]*u*w*1.6+(a[1]-.5)*w*.9*Math.abs(d[2])+Math.sin(t*.7+a[2]*9)*1.5,f.c[1]+d[1]*u*w+(a[3]-.5)*(f.h??w*.3)+Math.sin(t*1.3+a[4]*20)*.8,f.c[2]+d[2]*u*w*1.6+(a[1]-.5)*w*.9*Math.abs(d[0])+Math.cos(t*.6+a[5]*9)*1.5)}
    if(f.mode=='burst'){const l=Math.max(0,t-f.t0-a[0]*1.1),v=l*l/(l+.8),an=(f.a||0)+(a[1]-.5)*1.9,k=5+a[2]*4;return o.set(f.c[0]+(a[3]-.5)*f.r+Math.cos(an)*v*k,f.c[1]+v*(1.6+a[4]*2.2)+Math.sin(l*2+a[5]*6)*.2*Math.min(l,1),f.c[2]+(a[5]-.5)*f.r+Math.sin(an)*v*k)}
    const w=f.r*(.35+.75*a[0]),k=s*(.35+.3*a[1])*(a[2]<.35?-1:1)*22/Math.max(8,w),ph=a[3]*6.283;return o.set(f.c[0]+Math.cos(t*k+ph)*w+Math.sin(t*k*2.3+ph)*w*.25,f.c[1]+(a[4]-.5)*(f.h??f.r*.5)+Math.sin(t*k*3.1+a[5]*9)*f.r*.07,f.c[2]+Math.sin(t*k*1.1+ph)*w+Math.cos(t*k*1.9+ph)*w*.2)};
  G.userData.update=(t,flocks)=>{const n={swallow:0,dove:0};let id=0;for(const f of flocks||[]){const m=f.type=='dove'?D:S,k=f.type||'swallow';for(let i=0;i<f.n&&n[k]<max;i++,id++){const j=(id*7)%max;at(f,t,j,P);at(f,t+.04,j,P2);P2.sub(P);const sp=P2.length()/.04,rest=f.mode=='burst'&&sp<.3;if(rest)P2.set(Math.cos(R[j][2]*6),0,Math.sin(R[j][2]*6));else P2.normalize();e.set(Math.asin(clamp(P2.y,-1,1)),Math.atan2(-P2.x,-P2.z),Math.sin(t*1.7+j)*.35*(rest?0:1));q.setFromEuler(e);sc.setScalar(f.s||1);M.compose(P,q,sc);const x=n[k]++;m.setMatrixAt(x,M);const sw=k=='swallow',gl=sw?smooth(.1,.5,Math.sin(t*1.9+j*2.1)):0;m.userData.b.setXYZ(x,j*1.7,sw?34:26,rest?0:1-gl)}}
    for(const[m,k]of[[S,'swallow'],[D,'dove']]){m.count=n[k];m.visible=n[k]>0;m.instanceMatrix.needsUpdate=true;m.userData.b.needsUpdate=true}};return G}
