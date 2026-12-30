import * as T from './vendor/three.module.min.js';

export function paint(w,h,draw) {
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function cloth() {
  return paint(1024,1024,(c,w,h)=>{
    const pool=c.createRadialGradient(512,515,0,512,512,506);
    pool.addColorStop(0,'#ad3445');
    pool.addColorStop(.6,'#87192e');
    pool.addColorStop(.92,'#531021');
    pool.addColorStop(1,'#300b18');
    c.fillStyle=pool;c.fillRect(0,0,w,h);
    const data=c.getImageData(0,0,w,h);
    for(let i=0;i<data.data.length;i+=4) {
      const grain=(Math.random()-.5)*23;
      for(let j=0;j<3;j++) data.data[i+j]+=grain;
    }
    c.putImageData(data,0,0);
    c.translate(512,512);
    function ring(r,width) {
      c.lineWidth=width;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
    }
    c.strokeStyle='#eab985ab';ring(454,2);ring(448,1);
    c.strokeStyle='#ffe79d57';ring(107,1.5);ring(112,1);
    c.strokeStyle='#f3bd7c80';
    c.setLineDash([1,5]);ring(459,3);ring(101,2);c.setLineDash([]);
    c.fillStyle='#fdd4908c';
    for(let i=0;i<24;i++){
      c.rotate(Math.PI/12);c.beginPath();
      c.moveTo(-6,451);c.lineTo(0,439);c.lineTo(6,451);c.lineTo(0,463);c.fill();
    }
    c.fillStyle='#611621';c.textAlign='center';c.font='bold 78px Georgia';c.fillText('♠',0,25);
  });
}

function wallpaper(){
  return paint(512,512,c=>{
    const shade=c.createLinearGradient(0,0,512,0);
    for(let i=0;i<=32;i++) shade.addColorStop(i/32,i%2?'#43263b':'#211526');
    c.fillStyle=shade;c.fillRect(0,0,512,512);
    c.strokeStyle='#99693d72';c.lineWidth=1;
    for(let x=-64;x<=576;x+=128) for(let y=0;y<=512;y+=128) {
      for(let r=12;r<=82;r+=10){
        c.beginPath();c.arc(x,y,r,Math.PI*1.17,Math.PI*1.83);c.stroke();
      }
      c.beginPath();c.moveTo(x-64,y-64);c.lineTo(x,y);c.lineTo(x+64,y-64);c.stroke();
    }
  });
}

function woodGrain(floor=false) {
  return paint(768,512,(c,w,h)=>{
    c.fillStyle=floor?'#26131a':'#4b1e18';c.fillRect(0,0,w,h);
    for(let n=0;n<3600;n++){
      const y=Math.random()*h;
      const bias=.5+Math.sin(y*.082);
      c.strokeStyle=n%2?'#0c070f39':'#fca35b1e';
      c.beginPath();c.moveTo(0,y);
      c.bezierCurveTo(190,y+bias*16,470,y-12+bias*4,w,y);c.stroke();
    }
    if (floor) {
      c.fillStyle='#100711aa';
      for(let i=0;i<32;i++){
        c.fillRect(0,i*16,w,1.5);
        for(let x=i*103%152;x<w;x+=152)c.fillRect(x,i*16,1,16);
      }
      const shade=c.createRadialGradient(w/2,h/2,42,w/2,h/2,235);
      shade.addColorStop(0,'#090310e6');shade.addColorStop(.56,'#1606134d');
      shade.addColorStop(.78,'#080210e6');shade.addColorStop(1,'#1508177d');
      c.fillStyle=shade;c.fillRect(0,0,w,h);
    }
  });
}

// One continuous banquette with a recessed plinth, piping and sprung seat.
// Offset the diamonds along the curved back and tuck them at each button.
function booth(scene, stud) {
  const rows = [[0,-.29,0],[.08,-.29,1],[.09,-.33,2],[.12,-.33,2],
    [.13,-.33,1],[.31,-.33,1],[.33,-.39,0],[.39,-.4,3],[.45,-.39,3],
    [.46,-.385,4],[.464,-.38,4],[.485,-.35,3],[.494,-.23,3],[.48,.005,0]];
  const dy=.19;
  for(let i=0;i<=32;i++) rows.push([.48+dy*i/8,0,3,i/8]);
  rows.push([1.25,-.013,4],[1.262,-.015,4],[1.272,-.01,3],[1.29,.02,3],
    [1.30,.07,3],[1.29,.09,2],[1.284,.12,1],[1.27,.14,1],[0,.14,1]);
  const palette=[0x10070e,0x31141a,0x9a5a27,0x55131d,0x822e29].map(hex=>new T.Color(hex));
  const xyz=[],idx=[],rgb=[];
  const panels=36, steps=panels*16;
  for (const [y,r,kind,v] of rows) {
    const start=xyz.length/3;
    for(let j=0;j<steps;j++){
      const a=2*Math.PI*j/steps;
      let radius=r,occ=(y===.494 ? .55 : 1);
      if(v!==undefined){
        const u=j*2*panels/steps;
        const dx=Math.sin(Math.PI*.5*(u+v)), dz=Math.sin(Math.PI*.5*(u-v));
        const tuft=Math.pow(.012+dx*dx*dz*dz,.28);
        const tuck=Math.exp(-(dx*dx+dz*dz)*4);
        radius=.01-.064*tuft+.019*tuck;
        occ=(.34+tuft*.74)*(1-.28*tuck)*Math.min(1,.45+v*.53);
        if(v%1===0 && v>0 && v<4 && j%8===0 && (j/8+v)%2===0)
          stud(Math.sin(a)*3.012,y,Math.cos(a)*2.452,a);
      }
      xyz.push((3+radius)*Math.sin(a),y,(2.44+radius)*Math.cos(a));
      const color=palette[kind];
      rgb.push(color.r*occ,color.g*occ,color.b*occ);
      if(start){
        const p=start+j,q=start+(j+1)%steps;
        idx.push(p-steps,p,q,q,q-steps,p-steps);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(idx);
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.computeVertexNormals();
  const sofa=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.54}));
  sofa.receiveShadow=true;
  scene.add(sofa);
}

export function buildRoom(scene) {
  // Batch the repeated architecture, bar stocking, wood trim and pendant lamps.
  const cube=new T.BoxGeometry(), round=new T.CylinderGeometry(1,1,1,24);
  const batch=new Map();
  const color=(hex,roughness=.65,metalness=0)=>new T.MeshStandardMaterial({color:hex,roughness,metalness});
  const brass=color(0xd99949,.29,.52),walnut=color(0x512320,.48),ebony=color(0x23141c),leather=color(0x4d1920,.44);
  const grain=new T.MeshStandardMaterial({map:woodGrain(),roughness:.48});
  const bulb=new T.MeshBasicMaterial({color:0xffdc91});
  const shine=new T.MeshBasicMaterial({color:0xf79c44});
  function put(geo,mat,x,y,z,w,h,d,ry=0,rz=0) {
    const m=new T.Object3D();
    m.position.set(x,y,z);m.rotation.set(0,ry,rz,'YXZ');m.scale.set(w,h,d);m.updateMatrix();
    if(!batch.has(geo))batch.set(geo,new Map());
    const materials=batch.get(geo);
    if(!materials.has(mat))materials.set(mat,[]);
    materials.get(mat).push(m.matrix);
  }
  const box=(...a)=>put(cube,...a),cyl=(...a)=>put(round,...a);
  const wall=new T.MeshStandardMaterial({map:wallpaper(),roughness:1});
  wall.map.wrapS=wall.map.wrapT=T.RepeatWrapping;wall.map.repeat.set(4,1.8);
  box(wall,0,1.95,-4,13,3.9,.1);
  box(wall,0,1.95,4,13,3.9,.1);
  for(const s of [-1,1])box(wall,s*5.4,1.95,0,8,3.9,.1,Math.PI/2);
  box(new T.MeshStandardMaterial({map:woodGrain(true),roughness:.86}),0,-.03,0,12,.06,9);
  box(ebony,0,3.93,0,12,.08,9);
  for(const s of [-1,1]){
    box(ebony,0,.56,s*3.88,11,1.1,.14);
    for(const y of [1.12,3.42,3.65])box(brass,0,y,s*3.78,11,.036,.08);
    for(let i=-4;i<=4;i++){
      box(grain,i*1.3,1.84,s*3.8,.16,3.66,.2);
      box(brass,i*1.3,2.46,s*3.68,.013,1.75,.013);
    }
  }
  // Recessed mahogany pilasters frame the side walls as the camera turns.
  for(const s of [-1,1]){
    box(ebony,s*5.28,.59,0,.21,1.18,8);
    for (const y of [1.19,1.23,3.45]) box(brass,s*5.13,y,0,.06,.022,8);
    for(let i=-3;i<=3;i++){
      const z=i*1.28;
      box(grain,s*5.18,1.88,z,.18,3.76,.21);
      box(brass,s*5.08,2.38,z,.015,2.36,.017);
      for(const y of [1.36,3.34])box(brass,s*5.11,y,z,.15,.037,.24);
    }
  }
  const bottleMats=[0x944837,0x213634,0x342137,0xaf5c20,0x64262a].map(col=>color(col,.21,.18));
  const label=color(0xc7915c);
  // Amber spill from concealed strip lights falls off between each shelf.
  const amber=paint(384,160,(c,w,h)=>{
    const wash=c.createLinearGradient(0,0,0,h);
    wash.addColorStop(0,'#4a1d12');wash.addColorStop(.51,'#291019');
    wash.addColorStop(.90,'#be5420');wash.addColorStop(1,'#ffbd54');
    c.fillStyle=wash;c.fillRect(0,0,w,h);
    const shade=c.createLinearGradient(0,0,w,0);
    shade.addColorStop(0,'#110917ac');shade.addColorStop(.25,'#1f081500');
    shade.addColorStop(.75,'#1f081500');shade.addColorStop(1,'#110917ac');
    c.fillStyle=shade;c.fillRect(0,0,w,h);
  });
  const amberPanel=new T.MeshBasicMaterial({map:amber});
  const bottle=new T.LatheGeometry([[.001,0],[.04,0],[.046,.007],[.046,.185],
    [.043,.201],[.025,.222],[.018,.23],[.018,.305],[.022,.31],[.022,.319]]
    .map(v=>new T.Vector2(...v)),12);
  for(const x of [-3.45,-2.05,2.05,3.45]) {
    box(ebony,x,1.86,-3.63,1.38,2.6,.24);
    for(const side of [-1,1]) box(grain,x+side*.68,1.86,-3.49,.075,2.6,.23);
    for(let j=0;j<4;j++) {
      const y=1.06+j*.52;
      box(grain,x,y,-3.48,1.38,.066,.34);
      box(amberPanel,x,y+.267,-3.486,1.30,.471,.02);
      box(shine,x,y+.056,-3.47,1.28,.015,.02);
      box(brass,x,y,-3.30,1.33,.012,.016);
      for(let i=0;i<9;i++){
        const k=(j*7+i*3+Math.round(17+x*3))%11;
        if(k===2)continue;
        const mat=bottleMats[k%5],scale=.83+k*.033,bx=x+(i-4)*.14;
        put(bottle,mat,bx,y+.032,-3.4,1,scale,1);
        cyl(brass,bx,y+.032+.307*scale,-3.4,.022,.033,.022);
        cyl(k%2?label:brass,bx,y+.034+.10*scale,-3.4,.047,.067,.047);
      }
    }
  }
  // Three-dimensional wall lights and their soft amber spill.
  const halo=paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'#ffd48bbb');g.addColorStop(.25,'#fb903b62');g.addColorStop(1,'#ff832500');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  const glow=new T.SpriteMaterial({map:halo,transparent:true,blending:T.AdditiveBlending,depthWrite:false});
  for(const x of [-4.55,-1.31,1.31,4.55]){
    box(ebony,x,2.19,-3.25,.32,1,.22);
    for(let i=-1;i<=1;i++) {
      const h=i===0?.72:.47;
      cyl(bulb,x+i*.091,2.22,-3.09,.039,h,.039);
      cyl(brass,x+i*.091,2.21-h/2,-3.09,.053,.07,.053);
    }
    const light=new T.Sprite(glow);light.position.set(x,2.22,-3.01);light.scale.set(2.16,2.3,1);scene.add(light);
  }
  const silk=paint(256,128,(c,w,h)=>{
    const light=c.createLinearGradient(0,0,0,h);
    light.addColorStop(0,'#cc6324');light.addColorStop(.62,'#ffe4a2');light.addColorStop(1,'#ffb444');
    c.fillStyle=light;c.fillRect(0,0,w,h);
    c.fillStyle='#5a16062b';
    for(let j=0;j<w;j+=8)c.fillRect(j,0,2,h);
  });
  const shade=new T.MeshBasicMaterial({map:silk});
  const lamp=new T.CylinderGeometry(.13,.26,.25,32);
  for(const z of [-2.7,0,2.7])for(const x of [-4.08,4.08]){
    cyl(walnut,x,.43,z,.08,.88,.08);cyl(grain,x,.9,z,.78,.08,.78);
    cyl(brass,x,1.17,z,.026,.48,.026);
    cyl(brass,x,.965,z,.156,.04,.156);
    cyl(brass,x,1.306,z,.263,.018,.263);
    cyl(brass,x,1.56,z,.133,.018,.133);
    put(lamp,shade,x,1.43,z,1,1,1);
    const light=new T.Sprite(glow);
    light.position.set(x*.93,1.45,z*.98);light.scale.set(1.64,1.64,1);scene.add(light);
  }
  for(const s of [-1,1])for(const z of [-1.28,1.28]){
    box(ebony,s*4.98,2.16,z,.29,.96,.34);
    for(let j=-1;j<=1;j++){
      const h=j===0 ? .58 : .38;
      cyl(brass,s*4.76,2.2-h/2,z+j*.088,.034,.17,.034);
      cyl(bulb,s*4.76,2.2,z+j*.088,.036,h,.036);
    }
    const light=new T.Sprite(glow);
    light.position.set(s*4.68,2.2,z);light.scale.set(2,2,1);scene.add(light);
  }
  cyl(brass,0,3.18,0,.032,1.5,.032);
  put(new T.CylinderGeometry(.17,.61,.24,48),brass,0,2.52,0,1,1,1);
  cyl(bulb,0,2.385,0,.57,.035,.57);
  cyl(walnut,0,2.41,0,.62,.032,.62);
  const sign=paint(768,330,c=>{
    const patina=c.createRadialGradient(384,145,25,384,145,310);
    patina.addColorStop(0,'#491c19');patina.addColorStop(1,'#160c14');
    c.fillStyle=patina;c.fillRect(0,0,768,330);
    c.strokeStyle='#b26c33';c.lineWidth=3;
    c.strokeRect(8,8,752,314);c.strokeRect(15,15,738,300);
    for(const x of [15,753])for(const y of [15,315]){
      for(let r=23;r<=68;r+=9){
        c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke();
      }
    }
    c.textAlign='center';c.fillStyle='#ffda87';c.shadowColor='#ff872f';c.shadowBlur=17;
    c.font='bold 122px Georgia';c.fillText('BLUFF',384,192);
    c.font='64px Georgia';c.fillText('♠   ♥   ♦   ♣',384,280);
    c.shadowBlur=0;c.strokeStyle='#d89948';c.lineWidth=3;
    for(const y of [54,65,295]){c.beginPath();c.moveTo(90,y);c.lineTo(678,y);c.stroke()}
  });
  box(ebony,0,2.22,-3.58,2.24,1.08,.18);
  put(new T.PlaneGeometry(2.2,.95),new T.MeshBasicMaterial({map:sign,transparent:true}),0,2.22,-3.48,1,1,1);
  const stud=new T.SphereGeometry(1,8,6);
  booth(scene,(x,y,z,a)=>put(stud,brass,x,y,z,.014,.014,.012,a));
  // A raised mahogany edge enclosing a recessed, woven playing surface.
  const top=new T.CylinderGeometry(1,1,1,112);
  for(const [y,h,rx,rz,mat] of [[.66,.17,1.30,.94,grain],[.717,.019,1.302,.944,brass],[.747,.04,1.298,.942,walnut],[.767,.02,1.28,.93,brass],[.773,.012,1.255,.917,leather]])
    put(top,mat,0,y,0,rx,h,rz);
  const felt=new T.Mesh(new T.CircleGeometry(1,128),new T.MeshStandardMaterial({map:cloth(),roughness:.94}));
  felt.rotation.x=-Math.PI/2;felt.position.y=.78;felt.scale.set(1.21,.875,1);felt.receiveShadow=true;scene.add(felt);
  const rail=new T.Mesh(new T.TorusGeometry(1,.038,12,120),leather);
  rail.rotation.x=Math.PI/2;rail.position.y=.783;rail.scale.set(1.253,.91,1);rail.receiveShadow=rail.castShadow=true;scene.add(rail);
  cyl(walnut,0,.34,0,.31,.7,.31);
  for(const [geo,materials] of batch) for(const [mat,matrices] of materials) {
    const mesh=new T.InstancedMesh(geo,mat,matrices.length);
    mesh.receiveShadow=!mat.isMeshBasicMaterial;
    mesh.castShadow=geo===top;
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));scene.add(mesh);
  }
  scene.background=new T.Color(0x160c16);
  scene.fog=new T.FogExp2(0x180816,.09);
  const sky=new T.HemisphereLight(0xf5e3ff,0x99546c,.68);
  const pool=new T.PointLight(0xffd49e,4.9,3.6,1.7);
  pool.position.set(0,2.27,.23);
  const key=new T.DirectionalLight(0xffdfb8,1.75);
  key.position.set(-2,4.9,2.15);
  key.castShadow=true;
  key.shadow.mapSize.set(1536,1536);
  Object.assign(key.shadow.camera,{left:-2.42,right:2.42,top:2.98,bottom:-1.87,near:.5,far:10});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.00023;
  key.shadow.normalBias=.005;
  key.shadow.radius=3;
  const rim=new T.DirectionalLight(0xff9a4a,2.9);
  rim.position.set(1.5,1.34,-3);
  scene.add(sky,pool,key,rim);
}

export function chair() {
  const group=new T.Group();
  const upholstery=new T.MeshStandardMaterial({color:0x631e28,roughness:.47});
  const frame=new T.MeshStandardMaterial({color:0x492121,roughness:.4});
  const seat=new T.Mesh(new T.SphereGeometry(1,22,16),upholstery);
  seat.position.y=.426;seat.scale.set(.39,.08,.355);
  const back=seat.clone();back.position.set(0,.94,-.24);back.scale.set(.39,.6,.135);
  const edge=back.clone();edge.material=frame;edge.scale.set(.41,.63,.115);edge.position.z=-.29;
  group.add(seat,back,edge);
  for (const side of [-1,1]){
    const arm=seat.clone();arm.position.set(.35*side,.71,.02);arm.scale.set(.073,.073,.32);group.add(arm);
    for(const z of [-.22,.22]){
      const post=new T.Mesh(new T.CylinderGeometry(.04,.025,.7,8),frame);
      post.position.set(.32*side,.35,z);group.add(post);
    }
  }
  return group;
}
