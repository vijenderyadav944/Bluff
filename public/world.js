import * as T from './vendor/three.module.min.js';
import manifest from './bar/manifest.js';
import { buildBar, piece, paint } from './bar.js';
import { createFigure, hasFigure, loadFigure, gestureIcons } from './figure.js';
import { createStandee, loadStandee } from './standee.js';
import { seatAngle } from './seating.mjs';

const options = new URLSearchParams(location.search);
const drinks = ['glass-rocks','glass-rocks','glass-beer','bottle-decanter','glass-rocks','glass-beer','glass-rocks','glass-rocks','glass-rocks','bottle-wine','glass-rocks','glass-rocks','glass-rocks'];

// Fetch only the characters at this table, while everyone is still in the lobby.
function prepareCast(players) {
  return Promise.all(players.filter(p=>p.character!==null).map(p=>(hasFigure(p.character)?loadFigure:loadStandee)(p.character)));
}

const screen = $('screen-game');
const wrap = screen.querySelector('.table-wrap');
const down = $('view-down');
const view = $('switch-view');
const { clamp, lerp } = T.MathUtils;
const { sin, cos, PI } = Math;
const now = () => performance.now() / 1000;
const TABLE = .78;

function cardBack() {
  if (manifest.textures.cardBack) {
    const back = new T.TextureLoader().load(manifest.textures.cardBack);
    back.colorSpace = T.SRGBColorSpace;
    back.anisotropy = 8;
    return back;
  }
  return paint(256, 360, (c, w, h) => {
    c.fillStyle = '#fff0ce';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#6e1127';
    c.fillRect(8, 8, w-16, h-16);
    c.strokeStyle = '#efae6859';
    c.beginPath();
    for (let x=-h; x<w; x+=22) {
      c.moveTo(x,0); c.lineTo(x+h,h);
      c.moveTo(x,h); c.lineTo(x+h,0);
    }
    c.stroke();
    c.lineWidth = 3;
    c.strokeStyle = c.fillStyle = '#f9c876';
    for (const d of [18, 25]) c.strokeRect(d,d,w-2*d,h-2*d);
    c.textAlign = 'center';
    c.font = '130px Georgia';
    c.fillText('♠',128,222);
    c.font = '40px Georgia';
    for (const x of [47,209]) for (const y of [63,322]) c.fillText('♦',x,y);
  });
}

// Only backs exist in the renderer. Private faces stay in the accessible hand.
function createTable(renderer) {
  const canvas = renderer.domElement;
  canvas.className = 'salon';
  canvas.setAttribute('aria-hidden', 'true');
  wrap.prepend(canvas);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(65, 1, .025, 16);
  camera.rotation.order = 'YXZ';
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  const bar=buildBar(scene,renderer);
  const rigs = new Map();
  const card = new T.Mesh(new T.BoxGeometry(.118,.166,.0022),
    new T.MeshStandardMaterial({map:cardBack(), roughness:.52}));
  const shade = new T.Mesh(new T.PlaneGeometry(.42,.33),
    new T.MeshBasicMaterial({transparent:true, depthWrite:false, map:paint(96,96,c=>{
      const g = c.createRadialGradient(48,48,0,48,48,48);
      g.addColorStop(0,'#170311ce'); g.addColorStop(1,'#17031100');
      c.fillStyle=g; c.fillRect(0,0,96,96);
    })}));
  shade.rotation.x = -PI/2;
  const stack = new T.Group();
  scene.add(stack);
  for (let i=0; i<10; i++) {
    const back=card.clone();
    back.position.set(sin(i*3)*.027,.783+i*.0026,cos(i*4)*.019-.075);
    back.rotation.set(-PI/2,0,sin(i*8)*.36-.16);
    stack.add(back);
  }
  const shadow=shade.clone();
  shadow.position.set(0,.781,-.075);
  scene.add(shadow);

  let self, size=0, count=0, active=false, previous=0, w=0, h=0, ratio=1;
  let yaw=0, pitch=0, gaze=0, lookX=0, lookY=0, dragView=null;
  let overhead=false, orbit=-.52, elevation=.63;
  try { overhead=localStorage.getItem('bluff_camera')==='overhead'; } catch {}
  // rise runs 0..1 between the seat and the overhead camera. Past a third of the way the
  // viewer's own body is shown from outside.
  let rise=overhead?1:0, outside=overhead;
  const seatCam=new T.Object3D(), highCam=new T.PerspectiveCamera();
  seatCam.rotation.order='YXZ';
  let slow=0, quality=1.6;
  const flights=[];
  const turnCopy=wrap.querySelector('.center');
  const v=new T.Vector3();

  function createRig(player, mine) {
    const firstPerson=mine && !outside;
    const skinned=hasFigure(player.character);
    const body=skinned ? createFigure(player.character, firstPerson) : createStandee(player.character, firstPerson, mine);
    const root=new T.Group();
    const seat=piece('prop-tavern-chair');
    seat.position.z=-.03;
    root.add(body, seat);
    const fan=body.userData.cardAnchor;
    if (!firstPerson) {
      const drink=piece(drinks[player.character] ?? 'glass-rocks');
      drink.position.set(-.36,TABLE,.52);
      drink.scale.setScalar(.92);
      root.add(drink);
      // Portraits already hold painted cards.
      if (skinned) for (let i=0;i<6;i++) {
        const back=card.clone();
        back.castShadow=back.receiveShadow=true;
        fan.add(back);
      }
      const contact=shade.clone();
      contact.scale.set(2,1.12,1);
      contact.position.set(0,.782,.56);
      root.add(contact);
    }
    root.visible=false;
    body.userData.ready.then(()=>{ root.visible=true; }).catch(()=>toast('Character failed to load. Check the connection.'));
    scene.add(root);
    return {root, body, fan, skinned, player, mine, firstPerson, model:player.character, lean:0, glance:0};
  }

  function removeRig(rig) {
    scene.remove(rig.root);
    rigs.delete(rig.player.id);
    const shared=[card,shade];
    rig.root.traverse(obj=>{
      if (!obj.isMesh || shared.some(m=>m.geometry===obj.geometry)) return;
      if (obj.userData.shared) { if (obj.isSkinnedMesh) obj.skeleton.dispose(); if (obj.isSkinnedMesh || obj.userData.own) obj.material.dispose(); return; }
      obj.geometry.dispose();
      obj.material.dispose();
    });
  }

  let iconsFor=null;
  function drawIcons(id) {
    if (id===iconsFor || id===null || !hasFigure(id)) return;
    iconsFor=id;
    loadFigure(id).then(()=>new Promise(r=>setTimeout(r,1200))).then(()=>gestureIcons(renderer,id,['point','up','down','peace','finger']))
      .then(icons=>document.dispatchEvent(new CustomEvent('handicons',{detail:icons}))).catch(()=>{ iconsFor=null; });
  }

  function sync(viewer, seats, pileCount) {
    drawIcons(viewer.character);
    self=viewer.id;
    count=pileCount;
    size=seats.length;
    const players=[viewer,...seats];
    for (const rig of rigs.values()) {
      if (!players.some(p=>p.id===rig.player.id && p.character===rig.model && (!rig.mine || rig.firstPerson===!outside))) removeRig(rig);
    }
    players.forEach((player,i)=>{
      const rig=rigs.get(player.id) || createRig(player,!i);
      rigs.set(player.id,rig);
      rig.player=player;
      rig.node=faces.get(player.id);
      // One seating plan for both cameras. Players never move when the view changes.
      const a=seatAngle(i,size);
      rig.root.position.set(1.62*sin(a),0,-1.28*cos(a));
      rig.root.rotation.y=-a;
      rig.root.updateMatrixWorld();
      const shown=Math.min(6,player.cardCount);
      rig.fan.children.forEach((back,k)=>{
        const d=k-(shown-1)*.5;
        back.visible=k<shown;
        back.position.set(-d*.032,.018-.005*d*d,k*.003);
        back.rotation.z=d*.155;
      });
    });
    if (!active) {
      active=true;
      screen.classList.add('world-ready');
      updateCameraControls();
      requestAnimationFrame(frame);
    }
  }

  function pause() {
    active=false;
    for (const rig of rigs.values()) removeRig(rig);
    for (const f of flights) scene.remove(f.back,f.shade);
    flights.length=0;
    yaw=pitch=gaze=lookX=lookY=0;
    resetButton();
  }

  function send(id, n, anger, pickup) {
    const rig=rigs.get(id);
    if (!rig) return;
    const start=now();
    if (!pickup) rig.toss={start, duration:.62-anger*.052};
    for (let i=0;i<Math.min(n,8);i++) {
      const back=card.clone(), spot=shade.clone();
      back.visible=spot.visible=false;
      scene.add(back,spot);
      const end=stack.children[Math.min(9,Math.max(0,count+i))];
      flights.push({back,shade:spot,rig,pickup,anger,
        start:start+(pickup ? 0 : rig.toss.duration*.37)+i*.024,
        duration:pickup?.5:.51-anger*.083,
        position:end.position.clone(), angle:end.rotation.z, offset:(i-(n-1)*.5)*.017});
    }
  }

  function moveCards(time) {
    let hidden=0;
    for (let i=flights.length-1;i>=0;i--) {
      const f=flights[i];
      const t=(time-f.start)/f.duration;
      if (t>=1) {
        scene.remove(f.back,f.shade);
        flights.splice(i,1);
        continue;
      }
      if (!f.pickup) hidden++;
      if (t<0) continue;
      if (!f.source) {
        f.source=f.rig.fan.localToWorld(new T.Vector3(f.offset-.09,.018,.05));
      }
      const u=f.pickup?1-t:t;
      const arc=4*u*(1-u);
      const b=f.back;
      b.visible=f.shade.visible=true;
      b.position.lerpVectors(f.source,f.position,u);
      b.position.y+=arc*(.19-f.anger*.04);
      b.rotation.set(-PI/2+(1-u)*1.18,arc*.37,f.angle+(1-u)*(1.37+f.anger));
      f.shade.position.set(b.position.x,.781,b.position.z);
      f.shade.scale.setScalar(1+arc*.7);
    }
    stack.children.forEach((b,i)=>b.visible=i<count-hidden);
    shadow.visible=count>hidden;
  }

  function gesture(id,target,kind,delay=0) {
    const rig=rigs.get(id);
    if (rig) rig.signal={start:now()+delay,kind,target};
  }

  function expression(id,face) {
    const rig=rigs.get(id);
    if (rig) rig.mood={start:now(),face};
  }

  function moveRig(rig,time,ease) {
    const {player,signal,toss,mood,body,root}=rig;
    const t=reduced.matches?0:time;
    const phase=t+player.character*2.31;
    const progress=signal ? (time-signal.start)/1.84 : -1;
    const gesture=progress>=0 && progress<=1 && !reduced.matches ? signal.kind : null;
    const throwing=toss ? (time-toss.start)/toss.duration : 2;
    const throwProgress=throwing<=1 && !reduced.matches ? throwing : null;
    const emotion=mood && time-mood.start<2 ? mood.face : null;
    const upset=emotion==='angry' || emotion==='pout';
    const recoil=upset && !reduced.matches ? sin(Math.min(PI,(time-mood.start)*4)) : 0;
    const lean=player.isTurn ? .062 : sin(phase*.52)*.009-.015;
    rig.lean=lerp(rig.lean,rig.mine?0:lean-recoil*.20,ease);
    body.userData.update(t,{anger:player.anger,turn:player.isTurn,finished:player.finished,gesture,progress,throwProgress,lean:rig.lean,face:emotion,camera,closeGrip:clamp((camera.fov-65)/24,0,1)*(1-pitch)});
    if (rig.firstPerson) return;
    const period=10.8+1.7*cos(player.character*1.72);
    const cycle=phase % period;
    const glanceAway=!reduced.matches && cycle>period-3.2 && cycle<period-.9;
    let target=gesture ? signal.target : self;
    if (glanceAway && !gesture) {
      const neighbours=Array.from(rigs.keys()).filter(k=>k!==player.id && k!==self);
      if (neighbours.length) target=neighbours[Math.floor(phase/period)%neighbours.length];
    }
    const other=rigs.get(target);
    let glance=0;
    if (other) {
      root.worldToLocal(v.copy(other.root.position));
      glance=clamp(Math.atan2(v.x,v.z),-.93,.93);
    }
    rig.glance=lerp(rig.glance,glance*(gesture?1:.72),ease*.44);
    const checkCards=!reduced.matches && !gesture && throwProgress===null && cycle>2 && cycle<4.2
      ? .21*sin((cycle-2)*PI/2.2) : 0;
    body.userData.neckAnchor.rotation.set(
      -rig.lean*.5+.014*sin(phase*1.37)+.18*recoil+(player.isTurn?.065:0)+checkCards,
      rig.glance+.014*sin(phase*.83),.014*cos(phase*.71)+.12*recoil);
  }

  // Project each name / reaction target from the seat into screen space.
  function labels() {
    const maxWidth=Math.min(178, w/(size+.45));
    for (const {node,root,mine} of rigs.values()) {
      if (mine || !node) continue;
      // The plate rests on the table in front of the hands.
      v.set(0,TABLE,overhead?.6:.68).applyMatrix4(root.matrixWorld).project(camera);
      const y=Math.round((1-v.y)*.5*h);
      let x=Math.round((1+v.x)*.5*w);
      if (!overhead && (w<800 || (size>=4 && w<1150)) && Math.abs(yaw)<.055) x=(Number(node.style.getPropertyValue('--side'))+size*.5)*w/size;
      node.hidden=v.z>1 || x<-maxWidth*.33 || x>w+maxWidth*.33 || y<0 || y>h;
      if (node.hidden) continue;
      v.set(0,1.79,0).applyMatrix4(root.matrixWorld).project(camera);
      const width=Math.min(maxWidth,Math.max(62,2*Math.min(x,w-x)-6));
      node.style.width=Math.round(width)+'px';
      node.style.height=Math.max(50,Math.round(y-(1-v.y)*.5*h))+'px';
      node.style.transform='translate(-50%,-100%) translate('+x+'px,'+y+'px)';
    }
    v.set(0,.8,-.075).project(camera);
    turnCopy.style.left=Math.round((1+v.x)*.5*w)+'px';
    turnCopy.style.top=Math.round((1-v.y)*.5*h)+'px';
    turnCopy.style.setProperty('--pile-y',turnCopy.style.top);
  }

  function setQuality() {
    renderer.setPixelRatio(Math.min(devicePixelRatio,quality,Math.sqrt(2600000/(w*h))));
    renderer.setSize(w,h,false);
  }
  // Protect the frame rate: after a sustained slow spell, render fewer pixels, then softer shadows.
  function pace(gap) {
    if (gap>250 || options.has('hq')) return;
    slow=clamp(slow+(gap>25?1:-1.5),0,90);
    if (slow<90 || quality<=.7) return;
    slow=0;
    quality=Math.max(.7,Math.min(quality,devicePixelRatio)-.3);
    if (quality<=1) bar.simplify();
    setQuality();
  }

  let shadowTurn=false;
  function frame(ms) {
    if (!active) return;
    requestAnimationFrame(frame);
    if (document.hidden || ms-previous<16) return;
    pace(ms-previous);
    const ease=reduced.matches?1:1-Math.exp(-Math.min(100,ms-previous)*.012);
    const gap=Math.min(100,ms-previous);
    previous=ms;
    const time=ms/1000;
    if (w!==canvas.clientWidth || h!==canvas.clientHeight) {
      w=canvas.clientWidth; h=canvas.clientHeight;
      if (w && h) {
        ratio=w/h;
        setQuality();
      }
    }
    if (!w || !h) return;
    const tan=Math.max(.625, [0,0,.79,1.01,1.21,1.50][size]/ratio);
    yaw=lerp(yaw,lookX+gaze,ease);
    pitch=lerp(pitch,lookY,ease);
    camera.aspect=ratio;
    // Work out both cameras, then glide between them.
    highCam.position.set(4.28*cos(elevation)*sin(orbit),.86+4.28*sin(elevation),4.28*cos(elevation)*cos(orbit));
    highCam.lookAt(0,.51,0);
    seatCam.position.set(0,1.48+pitch*.05,1.075-pitch*.04);
    seatCam.rotation.set(-lerp(Math.min(.44,tan*.51),1.16,pitch),-yaw,0);
    const goal=overhead?1:0;
    rise=reduced.matches ? goal : rise+clamp(goal-rise,-gap/720,gap/720);
    const k=rise*rise*(3-2*rise);
    camera.position.lerpVectors(seatCam.position,highCam.position,k);
    camera.position.y+=.35*sin(PI*k);
    camera.quaternion.slerpQuaternions(seatCam.quaternion,highCam.quaternion,k);
    camera.fov=2*Math.atan(lerp(lerp(tan,.78,pitch),Math.max(.44,.55/ratio),k))*180/PI;
    camera.updateProjectionMatrix();
    if (outside!==rise>.3) { outside=rise>.3; renderPlayers(); }
    bar.update(reduced.matches?0:time);
    camera.updateMatrixWorld();
    for (const rig of rigs.values()) moveRig(rig,time,ease);
    moveCards(time);
    labels();
    // Shadows are as costly as the picture itself; every other frame is enough for people sitting down.
    renderer.shadowMap.autoUpdate=false;
    renderer.shadowMap.needsUpdate=(shadowTurn=!shadowTurn);
    renderer.render(scene,camera);
  }

  function resetButton() {
    const away=lookY>.28 || Math.abs(lookX)>.14;
    down.textContent=away?'Back to table':'Look down';
    screen.classList.toggle('looking-away',away);
  }
  function changeView(x,y) {
    gaze=0;
    lookX=clamp(x,-1.56,1.56);
    lookY=clamp(y,-.18,1);
    resetButton();
  }
  function updateCameraControls() {
    screen.classList.toggle('overhead',overhead);
    view.hidden=false;
    view.textContent=overhead?'First person':'Overhead';
    // Only 3D characters have a body to look down at.
    down.hidden=overhead || !rigs.get(self)?.skinned;
  }
  view.onclick=()=>{
    overhead=!overhead;
    changeView(0,0);
    try { localStorage.setItem('bluff_camera',overhead?'overhead':'first'); } catch {}
    updateCameraControls();
    renderPlayers();
  };
  down.onclick=()=>changeView(0,screen.classList.contains('looking-away')?0:1);
  document.addEventListener('keydown',e=>{
    if (!active || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,select,textarea')) return;
    if (e.code==='KeyC') { view.click(); return; }
    if (overhead) {
      if (e.key==='ArrowLeft') orbit-=.2;
      if (e.key==='ArrowRight') orbit+=.2;
      if (e.key==='Escape') { orbit=-.52; elevation=.63; }
      return;
    }
    if (e.code==='KeyV') down.click();
    if (e.key==='Escape' || e.key==='ArrowUp') changeView(0,0);
    if (e.key==='ArrowDown') changeView(0,1);
  });
  canvas.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    dragView={x:e.clientX,y:e.clientY,yaw:lookX,pitch:lookY,orbit,elevation};
  });
  canvas.addEventListener('pointermove',e=>{
    if (!dragView || !canvas.hasPointerCapture(e.pointerId)) return;
    if (overhead) {
      orbit=dragView.orbit+(dragView.x-e.clientX)*5/w;
      elevation=clamp(dragView.elevation+(e.clientY-dragView.y)*2/h,.31,.725);
      return;
    }
    changeView(dragView.yaw+(dragView.x-e.clientX)*3/w,dragView.pitch+(dragView.y-e.clientY)*2/h);
  });
  canvas.addEventListener('lostpointercapture',()=>{ dragView=null; });
  return {sync,pause,gesture,expression,prepareCast,
    stats:()=>({calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,pixelRatio:renderer.getPixelRatio()}),
    look(amount) { if (!dragView) gaze=amount*(Math.abs(amount)===1?.54:.038); },
    play(id,count,anger) { send(id,count,anger,false); },
    collect(id,count) { send(id,count,0,true); }
  };
}

const canvas=document.createElement('canvas');
const context=canvas.getContext('webgl2',{alpha:false,antialias:true});
if (context) {
  window.world3D=createTable(new T.WebGLRenderer({canvas,context,antialias:true}));
  if (state?.phase==='game') renderPlayers();
  if (state?.phase==='lobby') prepareCast(state.players).catch(console.error);
} else {
  const message=document.createElement('span');
  message.textContent='2D view · WebGL 2 unavailable';
  message.className='webgl-note';
  down.before(message);
}

