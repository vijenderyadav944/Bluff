// After Hours. The table, walls and lights exist immediately; furniture streams in after.
import * as T from './vendor/three.module.min.js';
import manifest from './bar/manifest.js';
import { loader } from './figure.js';

const { PI, sin, cos } = Math;
export const TABLE = .78;
const M = (x,y,z,turn=0,s=1) => new T.Matrix4().compose(new T.Vector3(x,y,z),
  new T.Quaternion().setFromEuler(new T.Euler(0,turn,0)),new T.Vector3(s,s,s));

function surface(key,x,y,extra={}) {
  const material=new T.MeshStandardMaterial({color:0x4a3226,roughness:.85,...extra});
  const url=manifest.textures[key];
  if (url) new T.TextureLoader().load(url,map=>{
    map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.set(x,y);
    map.anisotropy=8;
    material.map=map;
    material.color.set(extra.tint ?? 0xffffff);
    material.needsUpdate=true;
  });
  delete extra.tint;
  return material;
}

/* Every prop shares one texture set, so tint goes into vertex colours and the whole
   room collapses into a handful of draw calls. */
const buckets={};
let props;
function bucketOf(prop,m) {
  if (prop==='prop-pendant-lamp' && m.name==='Enamel') return 'lamp';
  if (['Coral','Teal','Amber'].includes(m.name)) return 'lit';
  if (m.name==='Mirror') return 'mirror';
  if (m.transparent) return 'glass';
  if (!m.map) return 'plain';
  return m.metalness>.5 ? 'metal' : m.roughness<.55 ? 'satin' : 'matte';
}
function makeBuckets(sample) {
  const {map,normalMap,roughnessMap}=sample;
  const base={vertexColors:true,map,normalMap,roughnessMap};
  Object.assign(buckets,{
    matte:new T.MeshStandardMaterial({...base,roughness:.75}),
    satin:new T.MeshStandardMaterial({...base,roughness:.42}),
    metal:new T.MeshStandardMaterial({...base,roughness:.34,metalness:.8}),
    plain:new T.MeshStandardMaterial({vertexColors:true,roughness:.62}),
    glass:new T.MeshStandardMaterial({vertexColors:true,roughness:.08,transparent:true,opacity:.62,depthWrite:false}),
    mirror:new T.MeshStandardMaterial({color:0x6b5a45,roughness:.3,metalness:.6,emissive:0xff8a2e,emissiveIntensity:.1}),
    lit:new T.MeshBasicMaterial({vertexColors:true}),
    lamp:new T.MeshBasicMaterial({color:0xffe2ad}),
  });
}
const glow={Coral:[1.25,.13,.04],Teal:[.02,.5,.46],Amber:[1.7,.68,.13]};

// Bake placements into one geometry per bucket. Reads through getX, which undoes quantisation.
function merge(items) {
  const parts=new Map();
  for (const [name,places] of items) {
    const source=props.get(name);
    if (!source) continue;
    for (const {mesh,local} of source) {
      const key=bucketOf(name,mesh.material);
      if (!parts.has(key)) parts.set(key,{position:[],normal:[],uv:[],color:[],index:[]});
      const part=parts.get(key), g=mesh.geometry;
      const tint=glow[mesh.material.name] ?? mesh.material.color.toArray();
      const flat=mesh.material.name==='Label';
      const {position,normal,uv}=g.attributes, v=new T.Vector3(), n=new T.Matrix3();
      for (const place of places) {
        const m=place.clone().multiply(local), start=part.position.length/3;
        n.getNormalMatrix(m);
        for (let i=0;i<position.count;i++) {
          part.position.push(...v.fromBufferAttribute(position,i).applyMatrix4(m));
          part.normal.push(...v.fromBufferAttribute(normal,i).applyMatrix3(n).normalize());
          part.uv.push(uv && !flat?uv.getX(i):.02,uv && !flat?uv.getY(i):.02);
          part.color.push(tint[0],tint[1],tint[2]);
        }
        const flip=m.determinant()<0;
        for (let i=0;i<g.index.count;i+=3) {
          const a=g.index.getX(i),b=g.index.getX(i+1),c=g.index.getX(i+2);
          part.index.push(start+a,start+(flip?c:b),start+(flip?b:c));
        }
      }
    }
  }
  const group=new T.Group();
  for (const [key,part] of parts) {
    const g=new T.BufferGeometry();
    for (const [name,size] of [['position',3],['normal',3],['uv',2],['color',3]]) g.setAttribute(name,new T.Float32BufferAttribute(part[name],size));
    g.setIndex(part.index);
    const mesh=new T.Mesh(g,buckets[key]);
    mesh.userData.shared=true;
    mesh.receiveShadow=!['lit','lamp','glass'].includes(key);
    group.add(mesh);
  }
  return group;
}

const ready=loader.loadAsync(manifest.props).then(file=>{
  props=new Map();
  file.scene.updateMatrixWorld(true);
  let sample;
  for (const holder of file.scene.children) {
    const list=[], inverse=holder.matrixWorld.clone().invert();
    holder.traverse(mesh=>{
      if (!mesh.isMesh) return;
      if (mesh.material.map) sample??=mesh.material;
      list.push({mesh,local:inverse.clone().multiply(mesh.matrixWorld)});
    });
    props.set(holder.name,list);
  }
  makeBuckets(sample);
});
ready.catch(err=>console.error('Bar furniture failed to load',err));

// Small movable pieces share geometry between seats.
const pieces=new Map();
export function piece(name) {
  const holder=new T.Group();
  ready.then(()=>{
    if (!pieces.has(name)) pieces.set(name,merge([[name,[new T.Matrix4()]]]));
    const copy=pieces.get(name).clone();
    copy.traverse(m=>{ if(m.isMesh){ m.castShadow=m.material!==buckets.glass; m.userData.shared=true; m.renderOrder=1; } });
    holder.add(copy);
  }).catch(()=>{});
  return holder;
}

export function paint(w,h,draw) {
  const map=canvas(w,h,c=>draw(c,w,h));
  map.anisotropy=4;
  return map;
}
function canvas(w,h,draw) {
  const c=document.createElement('canvas');
  c.width=w; c.height=h;
  draw(c.getContext('2d'));
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}
function neon() {
  return canvas(1024,440,c=>{
    c.textAlign='center'; c.lineJoin='round';
    const tube=(draw,color)=>{
      c.shadowColor=color; c.strokeStyle=color;
      for (const [blur,width] of [[46,9],[20,8],[8,7]]) { c.shadowBlur=blur; c.lineWidth=width; draw(); }
      c.shadowBlur=3; c.strokeStyle='#fff0e4'; c.lineWidth=2.6; draw();
    };
    c.font='bold 214px Georgia';
    tube(()=>c.strokeText('BLUFF',512,250),'#ff3038');
    tube(()=>{ c.beginPath(); c.roundRect(34,34,956,372,54); c.stroke(); },'#ff3038');
    c.font='84px Georgia';
    tube(()=>c.strokeText('♠  ♥  ♦  ♣',512,362),'#ffab45');
  });
}
function halo(color) {
  return new T.SpriteMaterial({blending:T.AdditiveBlending,depthWrite:false,transparent:true,map:canvas(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,color+'b0'); g.addColorStop(.25,color+'4a'); g.addColorStop(1,color+'00');
    c.fillStyle=g; c.fillRect(0,0,128,128);
  })});
}

export function buildBar(scene,renderer) {
  const W=5.3,B=-4.35,F=4.35,H=3.45;
  scene.background=new T.Color(0x0b0807);
  scene.fog=new T.FogExp2(0x120a07,.045);

  // A few warm panels give brass and glass something to reflect. Rendered once.
  const studio=new T.Scene();
  studio.background=new T.Color(0x0d0705);
  for (const [x,y,z,w,h,color] of [[0,3,0,2.4,2.4,0xffd9a0],[0,1.6,-4,5,1.4,0xa84d18],[4,1.4,0,1.4,2,0x6b1512],[-4,1.6,1,1.2,2,0x2a3a35]]) {
    const panel=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color,side:T.DoubleSide}));
    panel.position.set(x,y,z); panel.lookAt(0,1,0); studio.add(panel);
  }
  const pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(studio,.04).texture;
  scene.environmentIntensity=.55;
  pmrem.dispose();

  const add=(geo,mat,x,y,z,rx=0,ry=0)=>{
    const m=new T.Mesh(geo,mat);
    m.position.set(x,y,z); m.rotation.set(rx,ry,0); m.receiveShadow=true;
    scene.add(m);
    return m;
  };
  const plane=(w,h)=>new T.PlaneGeometry(w,h);
  add(plane(2*W,F-B),surface('floor',4,3.4,{roughness:.72}),0,0,(F+B)/2,-PI/2);
  const brick=surface('brick',6.2,3,{roughness:.93});
  add(plane(2*W,H),brick,0,H/2,B);
  add(plane(2*W,H),brick,0,H/2,F,0,PI);
  add(plane(F-B,H),brick,-W,H/2,(F+B)/2,0,PI/2);
  add(plane(F-B,H),brick,W,H/2,(F+B)/2,0,-PI/2);
  // Faces down only, so the overhead camera sees through it.
  add(plane(2*W,F-B),surface('ceiling',8,6.6,{color:0x1a100c}),0,H,(F+B)/2,PI/2);

  // Panelling, rails and ceiling beams in one draw.
  const wood=surface('panelling',1,1,{color:0x2b1710,roughness:.6});
  const boxes=[];
  const box=(x,y,z,w,h,d)=>boxes.push(new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(w,h,d)));
  for (const s of [-1,1]) {
    const z=s<0?B:F, x=s*W;
    box(0,.5,z-s*.02,2*W,1,.05); box(0,1.02,z-s*.05,2*W,.06,.12); box(0,.07,z-s*.045,2*W,.14,.1); box(0,H-.08,z-s*.05,2*W,.16,.12);
    box(x-s*.02,.5,0,.05,1,F-B); box(x-s*.05,1.02,0,.12,.06,F-B); box(x-s*.045,.07,0,.1,.14,F-B); box(x-s*.05,H-.08,0,.12,.16,F-B);
    for (let i=-5;i<=5;i++) box(i*.98,.55,z-s*.055,.1,.88,.03);
    for (let i=-4;i<=4;i++) box(x-s*.055,.55,i*.98,.03,.88,.1);
    for (const p of [-1.9,1.9]) box(x-s*.1,H/2,p,.2,H,.24);
  }
  const trim=new T.InstancedMesh(new T.BoxGeometry(1,1,1),wood,boxes.length);
  boxes.forEach((m,i)=>trim.setMatrixAt(i,m));
  trim.receiveShadow=true;
  scene.add(trim);

  /* Table */
  const walnut=new T.MeshStandardMaterial({color:0x2a140c,roughness:.42});
  const brass=new T.MeshStandardMaterial({color:0xb98238,roughness:.32,metalness:.85});
  const round=new T.CylinderGeometry(1,1,1,96);
  const slab=(mat,y,h,x,z)=>{ const m=add(round,mat,0,y,0); m.scale.set(x,h,z); return m; };
  slab(walnut,.735,.075,1.29,.93).castShadow=true;
  slab(brass,.7,.016,1.296,.936);
  slab(walnut,.665,.055,1.2,.85);
  const lip=add(new T.TorusGeometry(1,.022,12,120),walnut,0,.762,0,PI/2);
  lip.scale.set(1.279,.919,.9);
  const top=add(new T.CircleGeometry(1,96),surface('tabletop',1,1,{roughness:.61}),0,TABLE,0,-PI/2);
  top.scale.set(1.272,.912,1);
  // Recessed double inlay around the playing surface.
  for (const r of [.91,.926]) {
    const ring=add(new T.RingGeometry(r,r+.003,144),brass,0,TABLE+.0004,0,-PI/2);
    ring.scale.copy(top.scale);
  }
  const mark=add(plane(.62,.62),new T.MeshBasicMaterial({transparent:true,depthWrite:false,opacity:.5,map:canvas(256,256,c=>{
    c.strokeStyle=c.fillStyle='#160804'; c.lineWidth=3;
    for (const r of [118,108]) { c.beginPath(); c.arc(128,128,r,0,2*PI); c.stroke(); }
    c.textAlign='center'; c.font='110px Georgia'; c.fillText('♠',128,166);
  })}),0,TABLE+.0012,-.075,-PI/2);
  mark.receiveShadow=false;
  slab(walnut,.36,.6,.15,.15);
  slab(walnut,.12,.05,.34,.34); slab(walnut,.05,.1,.48,.48); slab(brass,.05,.012,.486,.486); slab(brass,.6,.03,.19,.19);

  /* Light: one shadowed pool over the table, small coloured sources behind. */
  scene.add(new T.HemisphereLight(0xffe7d6,0x523647,.72));
  const key=new T.SpotLight(0xffdfba,15,7,1.1,.78,1.7);
  key.position.set(0,2.45,.06); key.target.position.set(0,.6,-.05);
  key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.camera.near=.3; key.shadow.camera.far=5;
  key.shadow.bias=-.0012; key.shadow.normalBias=.026; key.shadow.radius=1.6;
  const fill=new T.PointLight(0xffefd9,3.4,5.5,1.5); fill.position.set(-.66,1.95,1.85);
  const shelf=new T.PointLight(0xff9a3d,4.8,4.6,1.6); shelf.position.set(0,2,-3.35);
  const red=new T.PointLight(0xff2a24,7,4.4,1.7); red.position.set(0,2.5,-3.2);
  const stage=new T.PointLight(0xffb060,7,4,1.7); stage.position.set(3.4,2.3,-2.7);
  const rim=new T.DirectionalLight(0xffbb85,1.65); rim.position.set(1.7,1.4,-3.4);
  scene.add(key,key.target,fill,shelf,red,stage,rim);

  const warm=halo('#ffb35c'), ruby=halo('#ff3a30');
  const spot=(mat,x,y,z,s)=>{ const g=new T.Sprite(mat); g.position.set(x,y,z); g.scale.set(s,s,1); scene.add(g); return g; };
  const sign=add(plane(1.42,.61),new T.MeshBasicMaterial({map:neon(),transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false}),0,2.34,-3.78);
  sign.receiveShadow=false;
  const board=add(new T.BoxGeometry(1.5,.68,.04),new T.MeshStandardMaterial({color:0x080506,roughness:.7}),0,2.34,-3.82);
  board.castShadow=false;
  spot(ruby,0,2.34,-3.7,2.6);

  // Painted light on the wall behind each sconce. Cheaper than another real light.
  const wash=new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.34,map:canvas(256,256,c=>{
    const g=c.createRadialGradient(128,128,4,128,128,127);
    g.addColorStop(0,'#d87a2c'); g.addColorStop(.35,'#7c3b12'); g.addColorStop(.7,'#2a1205'); g.addColorStop(1,'#000000');
    c.fillStyle=g; c.fillRect(0,0,256,256);
  })});
  const sconces=[];
  const wall=(x,z,turn)=>{
    const pool=add(plane(2.5,3.4),wash,x+sin(turn)*.03,1.95,z+cos(turn)*.03,0,turn); pool.receiveShadow=false; sconces.push(M(x,1.72,z,turn)); spot(warm,x+sin(turn)*.2,2,z+cos(turn)*.2,1.5); };
  for (const x of [-2.15,2.08,-4.92]) wall(x,B+.03,0);
  for (const z of [-2.75,0,2.75]) { wall(-W+.03,z,PI/2); wall(W-.03,z,-PI/2); }

  ready.then(()=>{
    const bottles={'bottle-whiskey':[],'bottle-gin':[],'bottle-wine':[],'bottle-decanter':[]};
    const kinds=Object.keys(bottles);
    let n=0;
    for (const y of SHELVES) for (let i=0;i<13;i++) {
      n++;
      if ((n*7)%11===0) continue;
      const x=-1.5+i*.25+.04*sin(n*9);
      bottles[kinds[(n*5+(n>>2))%4]].push(M(x,y,-4.07+.03*cos(n*5),n,1.06+.22*sin(n*2.4)));
      if (i<12 && n%3!==1) bottles[kinds[n%4]].push(M(x+.11,y,-4.01,n*.8,.72+.19*cos(n)));
    }
    const room=merge([
      ['prop-back-bar',[M(0,0,-4.1)]],['prop-bar-counter',[M(0,0,-2.95)]],
      ['prop-bar-stool',[-1.35,-.45,.45,1.35].map((x,i)=>M(x,0,-2.33+.04*sin(i*4),i))],
      ['prop-booth',[M(-W+.44,0,-1.0,PI/2),M(-W+.44,0,1.1,PI/2),M(W-.44,0,-.55,-PI/2),M(W-.44,0,1.5,-PI/2),M(-1.6,0,F-.44,PI),M(1.6,0,F-.44,PI)]],
      ['prop-entrance-door',[M(-4.2,0,B+.1)]],['prop-jukebox',[M(-2.95,0,-3.95,.12)]],
      ['prop-pendant-lamp',[M(0,2.32,0,0,1.15)]],['prop-wall-sconce',sconces],
      ['stage-piano',[M(1.25,0,-.32)]],
      ...Object.entries(bottles),
      ['glass-beer',[M(-1.05,1.1,-2.9,.5),M(1.2,1.1,-2.85,2)]],['glass-rocks',[M(.55,1.1,-2.8),M(.7,1.1,-2.92)]],
      ['clutter-candle',[M(-.42,TABLE,.02),M(-.2,1.1,-2.85)]],['clutter-ashtray',[M(-.86,TABLE,.3,.4,.85)]],['clutter-nuts',[M(.93,TABLE,.22,1,.9)]],
    ]);
    // Room glass goes first, then portraits and drinks sort by distance on top of it.
    room.traverse(m=>{ m.renderOrder=-1; });
    scene.add(room);
    const cable=new T.Mesh(new T.CylinderGeometry(.012,.012,.8,8),walnut);
    cable.position.set(0,3.1,0); scene.add(cable);
  }).catch(()=>{});
  spot(warm,0,2.36,0,1.1);
  const flame=spot(warm,-.42,TABLE+.1,.02,.3);

  return {
    ready,
    update(t) {
      const flick=.86+.09*sin(t*11.3)+.05*sin(t*23.7);
      flame.scale.setScalar(.3*flick);
      sign.material.opacity=sin(t*.71)>.985 && sin(t*47)>0 ? .45 : 1;
    },
    // Called when the device cannot hold the frame rate.
    simplify() { key.shadow.mapSize.set(512,512); key.shadow.map?.dispose(); key.shadow.map=null; }
  };
}
// Shelf tops measured from the back bar model.
const SHELVES=[.817,1.365,1.912];
