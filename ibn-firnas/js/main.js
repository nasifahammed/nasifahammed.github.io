// Player: loading, audio, clock, controls, picture quality.
import {THREE,Q,Lens,aniso,clamp,smooth,TIMES} from './core.js';
import {buildStage,wire,frame,shotAt,SHOTS,CUES,SCENES,DURATION} from './film.js';
import {Explore,PLACES,HOURS} from './explore.js';
const $=s=>document.querySelector(s),B=document.body,qp=new URLSearchParams(location.search);if(qp.has('low'))Q.low=true;if(qp.has('high'))Q.low=false;Q.shadow=Q.low?1024:2560;
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const NAMES={dawn:'Dawn',city:'The waking city',mosque:'The great mosque',library:'The library',globe:'The brass globe',wings:'Silk and feathers',leap:'The hill',flight:'The flight',landing:'The landing',moon:'The Moon'},KEYS=Object.keys(SCENES);
const ICON={play:'<svg viewBox="0 0 24 24"><path class="solid" d="M7 4.5v15l12.5-7.5z"/></svg>',pause:'<svg viewBox="0 0 24 24"><path class="solid" d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>'};
let store={};try{store=JSON.parse(localStorage.getItem('firnas')||'{}')}catch{}const save=()=>{try{localStorage.setItem('firnas',JSON.stringify(store))}catch{}};

// ---- sound: three stems locked to one clock, plus a loop for Explore
const A={voice:null,music:null,nature:null,explore:null},vol={voice:1,music:.8,nature:.9,...(store.vol||{})};let got=0;const SIZE={voice:2.3e6,music:4.05e6,nature:3.05e6,explore:4.5e5},TOT=Object.values(SIZE).reduce((a,b)=>a+b);
async function loadAudio(on){await Promise.all(Object.keys(A).map(async n=>{try{const r=await fetch('audio/'+n+'.mp3');if(!r.ok)throw 0;const rd=r.body.getReader(),parts=[];for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;on(clamp(got/TOT))}const a=new Audio();a.preload='auto';a.src=URL.createObjectURL(new Blob(parts,{type:'audio/mpeg'}));if(n=='explore')a.loop=true;A[n]=a}catch(e){console.warn('sound missing:',n)}}));setVol()}
function setVol(){for(const n of['voice','music','nature'])if(A[n]){A[n].volume=vol[n];A[n].muted=vol[n]==0}if(A.explore)A.explore.volume=vol.nature}
const film=['voice','music','nature'];const sound={play(t){for(const n of film)if(A[n]){try{A[n].currentTime=t}catch{}A[n].play().catch(()=>{})}},stop(){for(const n of film)A[n]?.pause()},sync(t){for(const n of film){const a=A[n];if(a&&!a.paused&&!a.seeking&&Math.abs(a.currentTime-t)>(n=='voice'?.18:.3))a.currentTime=t}},roam(on){if(!A.explore)return;on?A.explore.play().catch(()=>{}):A.explore.pause()}};

// ---- renderer
const canvas=$('#c'),R=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',stencil:false,depth:false});R.outputColorSpace=THREE.LinearSRGBColorSpace;R.toneMapping=THREE.NoToneMapping;R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFSoftShadowMap;R.shadowMap.autoUpdate=true;R.info.autoReset=false;aniso.v=Math.min(Q.low?4:12,R.capabilities.getMaxAnisotropy());
const lens=new Lens(R);let lite=false,S,ex,mode='intro',t=0,playing=false,scale=1,qual=store.qual||'auto',capOn=store.cap!==false,W=1,H=1,ema=16,cool=0,last=0,shot=null,dis=null,ui=0,n=0,xt=0;
function cap(){const d=devicePixelRatio||1;return qual=='high'?Math.min(d,2):qual=='low'?.75:Math.min(d,Q.low?1.35:1.6)}
function size(){W=innerWidth;H=innerHeight;let d=cap()*scale;const m=Q.low?1.5e6:4.2e6;if(W*H*d*d>m&&qual!='high')d=Math.sqrt(m/(W*H));R.setPixelRatio(1);R.setSize(W*d|0,H*d|0,false);lens.size(W*d,H*d);const bar=mode=='film'&&W/H>1.45?Math.max(0,(H-W/2.2)/2,H*.055):0;document.documentElement.style.setProperty('--bar',Math.min(bar,H*.13)+'px');for(const s of S?[S.library,S.globe,S.shop,S.world]:[])s.traverse(o=>{if(o.material?.uniforms?.uH)o.material.uniforms.uH.value=H*d})}
addEventListener('resize',size);
function draw(scene){R.info.reset();n++;if(Q.low||lite)R.shadowMap.autoUpdate=n%2==0||!!dis?.fresh;if(S.reflect&&!lite&&scene==S.world){S.river.setK(1);S.river.reflect(R,scene,S.cam,lens.w,lens.h)}else S.river.setK(0);if(scene!=S.world&&scene!=S.moon&&scene!=S.ground){const f=scene.fog;scene.fog=null}lens.render(scene,S.cam)}

function show(time,dt){const sh=shotAt(time);if(sh!=shot){if(shot&&playing&&sh.i==shot.i+1&&sh.diss){lens.hold();dis={t:0,d:sh.diss,fresh:1}}else dis=null;shot=sh}
  const f=frame(S,lens,time,{aspect:W/H,calm});if(dis){dis.t+=dt;lens.o.prev=1-smooth(0,dis.d,dis.t);if(dis.t>dis.d)dis=null}else lens.o.prev=0;draw(f.scene);if(dis)dis.fresh=0}

// ---- overlays that follow the clock
const capEl=$('#cap span'),lab=$('#lab');let capId='',labId='';const LABS=[[17.6,23.6,'Córdoba','Capital of al-Andalus, 9th century'],[47.9,53.4,'The Great Mosque','As it stood after the enlargement of 848'],[232.2,240.5,'Ibn Firnas crater','89 km across, on the Moon’s far side']];
function overlay(){const c=capOn&&mode=='film'?CUES.find(c=>t>=c.t-.1&&t<c.t+c.d+.55):null,id=c?.id||'';if(id!=capId){capId=id;if(c)capEl.textContent=c.text;$('#cap').style.opacity=c?1:0}
  const on=mode=='film';$('#title').style.opacity=on?smooth(1.4,3,t)*(1-smooth(6.2,7.4,t)):0;$('#end').style.opacity=on?smooth(DURATION-13.2,DURATION-11.5,t)*(1-smooth(DURATION-2.6,DURATION-1,t)):0;const l=on?LABS.find(l=>t>l[0]&&t<l[1]):null,k=l?l[2]:'';if(k!=labId){labId=k;if(l){lab.children[0].textContent=l[2];lab.children[1].textContent=l[3]}lab.style.opacity=l?1:0}
  if(B.classList.contains('ui')||n%30==0){const p=t/DURATION*100;$('#fill').style.width=p+'%';$('#knob').style.left=p+'%';const m=x=>(x/60|0)+':'+String(x%60|0).padStart(2,'0'),tx=m(t)+' / '+m(DURATION);if($('#time').textContent!=tx){$('#time').textContent=tx;$('#seek').setAttribute('aria-valuenow',t|0);const ch=chapter();$('#chap').textContent=NAMES[ch];$('#seek').setAttribute('aria-valuetext',NAMES[ch]+', '+tx)}}}
const chapter=()=>KEYS.findLast(k=>t>=SCENES[k][0]-.01)||'dawn';
function setPlay(p){if(p&&t>=DURATION-.2)t=0;playing=p;B.classList.toggle('playing',p);$('#pp').innerHTML=ICON[p?'pause':'play'];p?sound.play(t):sound.stop();poke()}
function seek(x){t=clamp(x,0,DURATION-.05);dis=null;if(playing)sound.play(t);poke()}
function poke(){ui=performance.now();if(mode=='film')B.classList.add('ui')}

function loop(now){requestAnimationFrame(loop);const dt=Math.min(.25,(now-last)/1000||.016);last=now;if(document.hidden)return;
  if(mode=='film'){if(playing){const a=A.music;t+=dt;if(a&&!a.paused&&!a.seeking&&a.readyState>2){const e=a.currentTime-t;if(Math.abs(e)>.35)t=a.currentTime;else t+=e*.06}if((n&63)==0)sound.sync(t);if(t>=DURATION-.05){t=DURATION-.05;setPlay(false);endScreen()}}if(playing&&now-ui>2800&&$('#menu').hidden)B.classList.remove('ui');show(t,dt);overlay()}
  else if(mode=='roam'){xt+=dt;const f=ex.frame(S,lens,xt,dt,W/H,calm);lens.o.prev=0;draw(f.scene)}
  else if(mode=='intro'&&S){xt+=dt;show(3.4+(xt*.35)%5.4,dt)}
  // adaptive resolution keeps motion smooth on any machine
  if(qual=='auto'&&S&&(mode!='film'||playing)){const ms=(now-(loop.p||now));if(ms>0&&ms<250)ema+=(ms-ema)*.06;if(--cool<0){if(ema>25&&scale>.5){scale=Math.max(.5,scale*.86);size();cool=50}else if(ema>30&&!lite){lite=true;S.plants.traverse(o=>o.castShadow=false);cool=60}else if(ema<17.6&&scale<1&&n%240==0){scale=Math.min(1,scale*1.07);size();cool=140}}}loop.p=now}

// ---- modes
function toFilm(from){mode='film';sound.roam(false);ex.keys={};$('#intro').classList.add('off');setTimeout(()=>$('#intro').hidden=true,900);$('#exp').hidden=true;if(from!=null)t=from;shot=null;size();setPlay(true)}
function toRoam(){if(playing)setPlay(false);mode='roam';B.classList.remove('ui','playing');$('#menu').hidden=true;$('#intro').classList.add('off');setTimeout(()=>$('#intro').hidden=true,900);$('#title').style.opacity=$('#end').style.opacity=$('#cap').style.opacity=lab.style.opacity=0;capId=labId='';$('#exp').hidden=false;$('#stick').hidden=!Q.touch;sound.roam(true);size();hint()}
function endScreen(){$('#intro').hidden=false;$('#intro').classList.remove('off');$('#play').textContent='Watch again';mode='intro';size();xt=0;shot=null;B.classList.remove('ui')}
let hT;function hint(){const f=ex.mode=='fly';$('#hint').textContent=Q.touch?(f?'Drag to steer. Push the stick forward for speed, back to slow.':'Drag to look around. Use the stick to walk.'):(f?'Drag or A D to steer, W for speed, S to slow, Space to climb.':'Drag to look around. W A S D or arrows to walk, Shift to hurry.');$('#hint').style.opacity=1;clearTimeout(hT);hT=setTimeout(()=>$('#hint').style.opacity=0,6500)}
function setMode(m){ex.set(m);$('#m-walk').setAttribute('aria-pressed',m=='walk');$('#m-fly').setAttribute('aria-pressed',m=='fly');hint()}

function bind(){$('#play').onclick=()=>toFilm(0);$('#roam').onclick=$('#toexp').onclick=toRoam;$('#tofilm').onclick=()=>toFilm(t>=DURATION-1?0:t);$('#pp').onclick=()=>setPlay(!playing);const ch=d=>{const i=KEYS.indexOf(chapter());seek(d<0&&t-SCENES[KEYS[i]][0]>2.5?SCENES[KEYS[i]][0]:SCENES[KEYS[clamp(i+d,0,KEYS.length-1)]][0])};$('#back').onclick=()=>ch(-1);$('#next').onclick=()=>ch(1);
  const cc=()=>{capOn=!capOn;store.cap=capOn;save();$('#cc').setAttribute('aria-pressed',capOn)};$('#cc').onclick=cc;$('#cc').setAttribute('aria-pressed',capOn);$('#snd').onclick=()=>{const m=$('#menu');m.hidden=!m.hidden;$('#snd').setAttribute('aria-expanded',!m.hidden);poke()};
  for(const n of film){const i=$('#v-'+n);i.value=vol[n];i.oninput=()=>{vol[n]=+i.value;store.vol=vol;save();setVol()}}$('#qual').value=qual;$('#qual').onchange=e=>{qual=e.target.value;store.qual=qual;save();scale=1;size()};
  const fs=$('#fs'),el=document.documentElement;if(!el.requestFullscreen&&!el.webkitRequestFullscreen)fs.hidden=true;fs.onclick=()=>{document.fullscreenElement?document.exitFullscreen():(el.requestFullscreen?.()||Promise.resolve(el.webkitRequestFullscreen?.()))?.catch?.(()=>{fs.hidden=true})};
  const sk=$('#seek');KEYS.slice(1).forEach(k=>{const b=document.createElement('b');b.style.left=SCENES[k][0]/DURATION*100+'%';sk.append(b)});sk.setAttribute('aria-valuemax',DURATION|0);const at=e=>{const r=sk.getBoundingClientRect();seek((e.clientX-r.left)/r.width*DURATION)};sk.onpointerdown=e=>{sk.setPointerCapture(e.pointerId);at(e);sk.onpointermove=at};sk.onpointerup=sk.onpointercancel=()=>sk.onpointermove=null;
  addEventListener('pointermove',e=>{if(e.pointerType=='mouse')poke()});$('#stage').addEventListener('click',()=>{if(mode!='film')return;if(!$('#menu').hidden){$('#menu').hidden=true;return}if(Q.touch&&!B.classList.contains('ui'))return poke();setPlay(!playing)});
  addEventListener('keydown',e=>{if(e.target.matches?.('input,select'))return;const k=e.code;if(mode=='film'){if(k=='Space'&&e.target.tagName!='BUTTON'){e.preventDefault();setPlay(!playing)}if(k=='ArrowLeft')seek(t-5);if(k=='ArrowRight')seek(t+5);if(k=='KeyC')cc();if(k=='KeyF')fs.click();if(k=='KeyE')toRoam()}else if(mode=='roam'){if(/Arrow|Space/.test(k)&&e.target.tagName!='BUTTON')e.preventDefault();ex.keys[k]=true;if(k=='KeyF')setMode(ex.mode=='fly'?'walk':'fly');if(k=='Escape')$('#tofilm').click()}});addEventListener('keyup',e=>{ex.keys[e.code]=false});addEventListener('blur',()=>{ex.keys={}});
  // look and stick
  const st=$('#stage');let id=null,px,py;st.addEventListener('pointerdown',e=>{if(mode!='roam'||id!=null)return;id=e.pointerId;px=e.clientX;py=e.clientY;st.setPointerCapture(id)});st.addEventListener('pointermove',e=>{if(e.pointerId!==id)return;const k=(Q.touch?.0052:.0034);ex.look((e.clientX-px)*k*(ex.mode=='fly'?-.8:1),(e.clientY-py)*k*(ex.mode=='fly'?1:-1));px=e.clientX;py=e.clientY});const up=e=>{if(e.pointerId===id)id=null};st.addEventListener('pointerup',up);st.addEventListener('pointercancel',up);
  const j=$('#stick'),nub=j.firstElementChild;let jd=null;const mv=e=>{if(e.pointerId!==jd)return;const r=j.getBoundingClientRect();let x=(e.clientX-r.left-62)/46,y=(e.clientY-r.top-62)/46;const l=Math.max(1,Math.hypot(x,y));x/=l;y/=l;ex.stick=[x,y];nub.style.transform=`translate(${x*38}px,${y*38}px)`};j.onpointerdown=e=>{jd=e.pointerId;j.setPointerCapture(jd);mv(e)};j.onpointermove=mv;j.onpointerup=j.onpointercancel=()=>{jd=null;ex.stick=[0,0];nub.style.transform=''};
  $('#m-walk').onclick=()=>setMode('walk');$('#m-fly').onclick=()=>setMode('fly');for(const[k,v]of Object.entries(HOURS)){const b=document.createElement('button');b.textContent=k;b.setAttribute('aria-pressed',v==ex.time);b.onclick=()=>{ex.time=v;[...$('#tod').children].forEach(c=>c.setAttribute('aria-pressed',c==b));b.blur()};$('#tod').append(b)}
  PLACES.forEach((p,i)=>{const b=document.createElement('button');b.textContent=p[0];b.onclick=()=>{ex.go(i);if(i==5)setMode('fly'),ex.go(i);if(i==2)setMode('walk'),ex.go(i);b.blur()};$('#places').append(b)});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)setPlay(false)})}

(async()=>{const bar=$('#load i'),msg=$('#load span');let a=0,b=0;const upd=()=>bar.style.width=(a*.35+b*.65)*100+'%';const au=loadAudio(x=>{a=x;upd()});let i=0;const say=m=>{msg.textContent=m;b=i++/22;upd()};
  S=wire(await buildStage(R,say));ex=new Explore(S);size();
  // warm every shader and texture so cuts never stutter
  say('Rehearsing');lens.size(64,36);if(!qp.has('nowarm')){const seen=new Set();for(const s of SHOTS){const k=s.set+s.T+(s.run?1:0);if(seen.has(k))continue;seen.add(k);const f=frame(S,lens,(s.t+s.t1)/2,{aspect:1.8});draw(f.scene);b=.8+.2*s.i/SHOTS.length;upd();await new Promise(r=>setTimeout(r))}}
  size();say('Tuning the strings');if(!qp.has('noaudio'))await au;bind();setPlay(false);$('#load').hidden=true;$('#go').hidden=false;$('#intro').classList.remove('cold');
  window.film={seek:x=>{mode='film';t=x;shot=null},shot:(x,w,h)=>{mode='test';t=x;W=w;H=h;R.setSize(w,h,false);lens.size(w,h);const f=frame(S,lens,x,{aspect:w/h});lens.o.prev=0;draw(f.scene);return{calls:R.info.render.calls,tris:R.info.render.triangles}},roam:(o,w,h)=>{mode='test';if(o.m)ex.set(o.m);if(o.i!=null)ex.go(o.i);if(o.time)ex.time=o.time;Object.assign(ex,o.x||{});R.setSize(w,h,false);lens.size(w,h);let f;for(let i=0;i<(o.n||1);i++)f=ex.frame(S,lens,20+i*.03,.03,w/h);draw(f.scene);return ex.p.toArray()},S,ex,lens};
  if(!qp.has('test'))requestAnimationFrame(loop);window.ready=true})().catch(e=>{console.error(e);$('#load span').textContent='The film could not start here: '+e.message});
