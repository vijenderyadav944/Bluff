import * as T from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const models = 'raccoon red-fox grizzly-bear common-raven snow-leopard bighorn-sheep barn-owl black-leopard white-pet-rabbit african-lioness zebra deer south-asian-woman-head'.split(' ');
const loader = new GLTFLoader();
const cache = new Map();
const scales = [ .89, .96, .78, .83, .89, .88, .85, .85, .91, .91, 1, .9, .96 ];

function load(id) {
  if (!cache.has(id)) {
    cache.set(id, loader.loadAsync('cast/' + models[id] + '.glb').then(file => {
      const mesh = file.scene.children[0];
      mesh.material.metalness = 0;
      mesh.material.roughness = .91;
      mesh.material.normalScale.setScalar(.75);
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    }).catch(err => {
      cache.delete(id);
      throw err;
    }));
  }
  return cache.get(id);
}


// Landmarks are in local model space. The cornea sits on the scanned surface,
// then the lower and upper lids meet along the curve of the eyeball.
const eyes = [
  [.087,.028,.051,.029,.39,0xb99161], [.075,.046,.051,.027,.38,0x8da874],
  [.067,.082,.046,.025,.46,0xc3925c], [.113,.070,.044,.027,.73,0xb5a273],
  [.09,.057,.051,.029,.52,0x86ad85], [.084,.014,.039,.025,.78,0xcfa25d],
  [.113,-.012,.056,.048,.26,0xad7743], [.106,.083,.054,.028,.56,0xe6c266],
  [.106,.068,.046,.031,.78,0x9984a8], [.073,.046,.045,.027,.43,0xc79742],
  [.052,.064,.033,.022,.87,0xad7840], [.081,.031,.042,.027,.73,0xb77e44],
  [.042,.016,.023,.009,.21,0x6d412b]
];
const black = new T.MeshStandardMaterial({color:0x180f15, roughness:.69});
const brass = new T.MeshStandardMaterial({color:0xdba050,metalness:.48,roughness:.33});
const glint = new T.MeshBasicMaterial({color:0xfff4df});
const sphere=new T.SphereGeometry(1,22,14);
const coats=[0x4d3f37,0x96391e,0x4b3023,0x181623,0x887366,0x614334,0xd5ac89,0x231e24,0xc8ad9d,0x9c5a32,0x33252a,0x874a2a,0x703524];

function oval(parent,mat,x,y,z,w,h,d) {
  const m=new T.Mesh(sphere,mat);
  m.position.set(x,y,z);
  m.scale.set(w,h,d);
  parent.add(m);
  return m;
}

function trace(mesh,x,y) {
  const ray=new T.Raycaster(new T.Vector3(x,y,.8),new T.Vector3(0,0,-1));
  return ray.intersectObject(mesh,false)[0]?.point.z;
}

function sculptEyes(mesh,id) {
  const [x,y,w,h,turn,tint]=eyes[id];
  const iris=new T.MeshStandardMaterial({color:tint,roughness:.33,emissive:tint,emissiveIntensity:.23});
  const lid=new T.MeshStandardMaterial({color:coats[id]});
  const white=new T.MeshStandardMaterial({color:0xe8dbc2, roughness:.35});
  const sockets=[];
  for (const s of [-1,1]) {
    const z=trace(mesh,x*s,y);
    if(z===undefined)continue;
    const socket=new T.Group();
    socket.position.set(x*s,y,z+.001);
    socket.rotation.order='YXZ';
    socket.rotation.y=s*turn;
    mesh.add(socket);
    const eye=new T.Group();
    socket.add(eye);
    const roundness=id===6?1.12:.91;
    const r=h*roundness;
    oval(eye,black,0,0,0,w*1.09,h*1.16,h*.72);
    oval(eye,white,0,0,h*.23,w,h,h*.61);
    const gaze=new T.Group();
    eye.add(gaze);
    oval(gaze,black,0,0,h*.52,r*1.09,h*.976,r*.44);
    oval(gaze,iris,0,0,h*.64,r,h*.91,r*.42);
    oval(gaze,black,0,.03*h,h*.8,r*.635,h*.78,r*.36);
    oval(gaze,glint,-r*.27,h*.36,h*1.135,r*.166,r*.166,.0014);
    const upper=oval(socket,id===12?black:lid,0,h*.91,0,w*1.16,h*.49,h*.9);
    const brow=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([
      new T.Vector3(-s*w*.88,0,.003),new T.Vector3(0,.006,.005),
      new T.Vector3(s*w*.73,.006,0),new T.Vector3(s*w*1.13,-.002,-.011)
    ]),12,id===12?.0024:.006,7),id===2||id===0?black:lid);
    if (id!==12) socket.add(brow);
    sockets.push({s,eye,gaze,socket,upper,brow});
  }
  return (t,anger,face)=>{
    const cycle=(t+id*.731)%(4.1+.28*(id%5));
    const blink=Math.max(0,1-Math.abs(cycle-2.1)/.112);
    const squint=face==='scrunch'?.48:face==='pout'?-.08:anger*.32;
    for(const {s,eye,socket,upper,brow,gaze} of sockets) {
      const open=1-.94*blink-squint*(1-blink);
      eye.scale.y=open;
      socket.rotation.z=s*(.09+(id%3)*.025+anger*.22-(face==='pout'?.24:0));
      upper.position.y=h*(.91-.78*blink-squint*.68);
      upper.rotation.z=s*(.036+anger*.09);
      brow.position.y=h*(1.53-.37*anger+.07*Math.sin(t*1.67+s));
      gaze.position.x=-s*w*.14+Math.sin(t*.95+id)*w*.064;
    }
  };
}

function costume(mesh,id) {
  if (id===2 || id===0) {
    const cap=new T.Group();
    mesh.add(cap);
    cap.position.set(0,id===2?.228:.185,-.008);
    cap.rotation.set(.09,.04,id===2?-.083:.07);
    const tweed=new T.MeshStandardMaterial({color:id===2?0x533426:0x211e26,roughness:.95});
    oval(cap,black,0,-.025,.065,.196,.045,.211);
    oval(cap,tweed,0,.025,.022,.212,.091,.204);
    oval(cap,tweed,0,.015,.133,.195,.051,.154);
    oval(cap,brass,0,.003,.282,.012,.008,.006);
    for(const d of [-1,1]) {
      const seam=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([
        new T.Vector3(.151*d,.005,-.115),new T.Vector3(.091*d,.103,.002),new T.Vector3(.106*d,.081,.12),new T.Vector3(.148*d,.023,.206)
      ]),20,.002,5),black);
      cap.add(seam);
    }
  }
  if ([1,4,8,9,11,12].includes(id)) {
    const [x,y,w]=eyes[id];
    const gem=new T.MeshStandardMaterial({color:id===8?0x1548ad:0x9e1521,metalness:.35,roughness:.18});
    for (const s of [-1,1]) {
      const u=id===12?.084:id===8?.127:x+w*1.78;
      const base=id===12?-.048:id===8?.102:.117;
      const z=trace(mesh,s*u,base);
      if (z===undefined) continue;
      const ring=new T.Mesh(new T.TorusGeometry(id===12?.014:.021,.0032,8,24),brass);
      ring.position.set(u*s,base-.016,z);ring.rotation.y=s*.44;mesh.add(ring);
      oval(mesh,gem,u*s,base-.041,z,.008,.014,.008);
    }
  }
  if (id===12) {
    const y=.056;
    oval(mesh,new T.MeshStandardMaterial({color:0x961525}),0,y,trace(mesh,0,y),.005,.006,.002);
  }
}

// Preload the occupied seats only. Every instance owns its face geometry.
export function prepareCast(players) {
  return Promise.all(players.filter(p => p.character !== null).map(p => load(p.character)));
}

export function createHead(id) {
  const root = new T.Group();
  let mesh, animateEyes;
  root.scale.setScalar(scales[id]);
  root.position.y = id===12 ? -.056 : -.041;
  root.position.z = id===12 ? .019 : .006;
  root.userData.ready = load(id).then(source => {
    mesh = source.clone();
    mesh.geometry = source.geometry.clone();
    animateEyes=sculptEyes(mesh,id);
    costume(mesh,id);
    root.add(mesh);
    return mesh;
  });
  root.userData.update = (t, anger, expression) => {
    if (!mesh) return;
    const upset = expression === 'angry' ? 1 : anger / 3;
    animateEyes(t,upset,expression);
    mesh.rotation.x = (id===2?.023:.085) + upset * .085;
    mesh.rotation.z = expression==='pout'?.083:expression==='scrunch'?-.067:0;
  };
  return root;
}
