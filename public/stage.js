import * as T from './vendor/three.module.min.js';
import { createHead } from './heads.js';

const { sin, cos, PI } = Math;
const V = (x,y,z) => new T.Vector3(x,y,z);
const black = 0x160f11, bronze = 0xb58042, brass = 0xe8ac57, ebony = 0x291614;
const oak = 0x743a20, walnut = 0x4d2418, wine = 0x79242a, bone = 0xf4d9ae;

export function buildStage(scene) {
  const box = new T.BoxGeometry();
  const barrel = new T.CylinderGeometry(1,1,1,12);
  const round = new T.SphereGeometry(1,14,9);
  const finish = new T.MeshStandardMaterial({ roughness: .64 });
  const up = V(0,1,0), brush = new T.Object3D();
  const heads = [];

  // Store a transform and a tint per part. All the key tops, for instance,
  // share the same draw call as the floorboards and the bench legs.
  let frame = new T.Matrix4(), parts = new Map();
  function place(geometry, color, x,y,z, w,h,d, rotation) {
    brush.position.set(x,y,z);
    brush.scale.set(w,h,d);
    if (rotation?.isQuaternion) brush.quaternion.copy(rotation);
    else brush.rotation.set(0,0,rotation || 0);
    brush.updateMatrix();
    if (!parts.has(geometry)) parts.set(geometry, []);
    parts.get(geometry).push([frame.clone().multiply(brush.matrix), new T.Color(color)]);
  }
  const block = (...a) => place(box, ...a);
  const oval = (...a) => place(round, ...a);
  const drum = (c,x,y,z,r,h) => place(barrel,c,x,y,z,r,h,r);
  function rod(c, a, b, r) {
    const mid = a.clone().lerp(b,.5);
    const axis = b.clone().sub(a);
    const length = axis.length();
    place(barrel,c,mid.x,mid.y,mid.z,r,length,r,new T.Quaternion().setFromUnitVectors(up,axis.normalize()));
  }
  function local(x,y,z,yaw,fn,roll=0) {
    const previous = frame;
    frame = frame.clone().multiply(new T.Matrix4().makeRotationY(yaw).setPosition(x,y,z)).multiply(new T.Matrix4().makeRotationZ(roll));
    fn();
    frame = previous;
  }
  function bake(parent) {
    for (const [geometry, instances] of parts) {
      const mesh = new T.InstancedMesh(geometry, finish, instances.length);
      instances.forEach(([matrix,color],i) => {
        mesh.setMatrixAt(i,matrix);
        mesh.setColorAt(i,color);
      });
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
  }

  function stool(x,z,y=.48,r=.19) {
    oval(0x210f0d,x,.004,z,r*1.32,.003,r);
    for (const s of [-1,1]) {
      for (const t of [-1,1]) rod(walnut,V(x+r*.73*s,0,z+r*.73*t),V(x+r*.47*s,y,z+r*.47*t),.023);
      rod(oak,V(x-r*.64,.155,z+r*.64*s),V(x+r*.64,.155,z+r*.64*s),.014);
      rod(oak,V(x+r*.64*s,.155,z-r*.64),V(x+r*.64*s,.155,z+r*.64),.014);
    }
    drum(ebony,x,y-.047,z,r,.06);
    drum(bronze,x,y-.025,z,r+.002,.009);
    oval(wine,x,y,z,r,.047,r);
  }

  function bottle(x,y,z,color) {
    drum(color,x,y+.084,z,.044,.166);
    oval(color,x,y+.16,z,.044,.044,.044);
    drum(color,x,y+.222,z,.018,.092);
    drum(bronze,x,y+.268,z,.021,.012);
    drum(0xd7a56c,x,y+.091,z,.045,.084);
    drum(wine,x,y+.093,z,.046,.031);
  }

  function piano() {
    block(ebony,0,.646,0,1.54,1.292,.37);
    block(walnut,0,.357,.19,1.41,.63,.064);
    block(black,0,.062,.22,1.52,.11,.13);
    for (const y of [.13,.62,1.24,1.292]) block(oak,0,y,.204,1.51,.031,.065);
    block(walnut,0,1.312,0,1.614,.052,.475);
    block(bronze,0,1.294,.239,1.583,.007,.009);
    for (const side of [-1,1]) {
      const x = side*.747;
      block(oak,x,.65,.08,.067,1.28,.54);
      block(walnut,x,.793,.36,.079,.146,.228);
      block(walnut,x,.95,.246,.079,.352,.142,-.015*side);
      drum(ebony,x,.358,.42,.034,.71);
      for (const y of [.104,.574,.612,.684]) drum(bronze,x,y,.42,.046,.014);
      oval(oak,x,.51,.42,.05,.072,.05);
      for (const t of [.046,.657]) block(oak,side*t,.374,.235,.025,.463,.026);
      // Two inset panels and an inlaid brass fan on the fallboard.
      block(walnut,side*.493,1.056,.206,.404,.273,.069);
      block(ebony,side*.493,1.056,.245,.355,.223,.016);
      for (let k=0;k<8;k++) {
        const a = .21+k*.17;
        rod(bronze,V(.025*side,.94,.256),V(side*.256*sin(a),.94+.232*cos(a),.256),.005);
      }
    }
    block(walnut,0,.742,.325,1.49,.073,.299);
    block(black,0,.79,.319,1.411,.043,.302);
    block(bronze,0,.747,.477,1.439,.009,.007);
    block(oak,0,.907,.257,1.432,.036,.121);
    for (let i=0;i<52;i++) {
      const x = (i-25.5)*.0269;
      block(i%5===0 ? 0xddbd8d : bone,x,.821,.375,.0257,.031,.196);
      if (i<51 && ![1,4].includes(i%7)) block(black,x+.01345,.845,.337,.0157,.037,.125);
    }
    for (const x of [-.052,0,.052]) block(brass,x,.049,.321,.025,.019,.154);
    block(ebony,0,.461,.797,.717,.059,.312);
    block(0x732d1f,0,.507,.797,.711,.053,.306);
    for (const x of [-.309,.309]) for (const z of [.694,.9]) block(walnut,x,.22,z,.046,.44,.046);
    for (const x of [-.225,0,.225]) for (const z of [.729,.865]) drum(bronze,x,.536,z,.008,.005);
    bottle(-.61,1.338,.034,0x35231d);
  }

  function guitar() {
    // Curved maple soundboard, dark rosewood sides, raised bridge and six tuners.
    const shape = new T.Shape();
    shape.moveTo(-.29,0);
    for (const s of [1,-1]) {
      if (s===1) {
        shape.bezierCurveTo(-.29,.172,-.146,.249,-.017,.153);
        shape.bezierCurveTo(.09,.079,.109,.164,.188,.146);
        shape.bezierCurveTo(.255,.131,.267,.081,.267,0);
      } else {
        shape.bezierCurveTo(.267,-.081,.255,-.131,.188,-.146);
        shape.bezierCurveTo(.109,-.164,.09,-.079,-.017,-.153);
        shape.bezierCurveTo(-.146,-.249,-.29,-.172,-.29,0);
      }
    }
    const shell = new T.ExtrudeGeometry(shape,{depth:.098,bevelThickness:.007,bevelSize:.007,bevelSegments:2,curveSegments:9});
    place(shell,0x602314,0,0,0,1,1,1);
    place(shell,0xe2af6e,0,0,.104,1,1,.05);
    place(shell,0xac531c,0,0,.11,.966,.966,.04);
    for (const [r,c,z] of [[.077,walnut,.114],[.07,bone,.116],[.065,black,.118]]) {
      oval(c,.04,0,z,r,r,.002);
    }
    block(ebony,-.133,0,.124,.043,.147,.02);
    block(bone,-.128,0,.135,.007,.091,.007);
    block(ebony,.411,0,.114,.579,.065,.018);
    block(walnut,.757,0,.104,.14,.09,.035);
    for (let i=0;i<17;i++) block(bronze,.146+.016*i+.001*i*i,0,.126,.004,.064,.003);
    for (let i=0;i<6;i++) block(bone,.275,(i-2.5)*.009,.134,.808,.0016,.002);
    for (const s of [-1,1]) for (let i=0;i<3;i++) {
      const x = .716+i*.04;
      drum(brass,x,s*.051,.106,.006,.031);
      oval(bone,x,s*.068,.106,.014,.012,.008);
    }
  }

  const arm = new T.Group();
  function regular(musician) {
    const coat = musician ? 0x253344 : 0x5f3023;
    const shirt = musician ? 0xe6c496 : 0x8e6544;
    const skin = musician ? 0xb8793d : 0xaf7438;
    stool(0,0);
    for (const s of [-1,1]) {
      const knee = V(.206*s,.532,.324);
      const ankle = V(.219*s,.123,musician && s===1?.208:.387);
      rod(0x372526,V(.105*s,.56,0),knee,.104);
      oval(0x372526,knee.x,knee.y,knee.z,.106,.105,.105);
      rod(0x2d2021,knee,ankle,.084);
      oval(ebony,ankle.x,.082,ankle.z+.05,.09,.08,.162);
      block(black,ankle.x,.024,ankle.z+.05,.171,.036,.272);
    }
    oval(coat,0,.842,0,.256,.367,.175);
    oval(coat,0,1.038,0,.287,.169,.16);
    oval(shirt,0,1.099,.123,.129,.167,.056);
    for (const s of [-1,1]) block(coat,.111*s,1.047,.159,.078,.34,.044,-.45*s);
    oval(wine,0,1.16,.182,.089,.039,.023);
    for (let i=0;i<3;i++) oval(brass,0,.827+i*.063,.181,.012,.012,.008);
    drum(skin,0,1.238,0,.122,.19);
    const actor = new T.Group();
    actor.applyMatrix4(frame.clone().multiply(new T.Matrix4().makeTranslation(0,1.418,.047)));
    const head=createHead(musician ? 5 : 6);
    actor.add(head);
    scene.add(actor);
    head.userData.ready.catch(() => actor.visible=false);
    heads.push({actor,head,musician,base:actor.rotation.y});
    for (const s of [-1,1]) {
      const elbow=V(.325*s,musician ? (s<0?.981:.841) : .843, .169);
      rod(shirt,V(.202*s,1.075,0),elbow,.081);
      oval(shirt,.209*s,1.075,.026,.095,.099,.1);
      oval(shirt,elbow.x,elbow.y,elbow.z,.087,.082,.084);
      const hand=musician ? (s<0 ? V(-.083,.806,.353) : V(.476,1.005,.327)) : V(.151*s,.838,.435);
      function sleeve() {
        rod(skin,elbow,hand,.053);
        rod(shirt,elbow,elbow.clone().lerp(hand,.375),.072);
        rod(bone,elbow.clone().lerp(hand,.307),elbow.clone().lerp(hand,.41),.076);
        oval(skin,hand.x,hand.y,hand.z,.061,.052,.047);
        for (let i=0;i<4;i++) oval(skin,hand.x+(i-1.5)*.022,hand.y-.01,hand.z+.023,.014,.052,.026,-.146*s);
      }
      if (musician && s<0) {
        // Pivot the picking hand at the elbow. Its instances remain rigid together.
        arm.applyMatrix4(frame.clone().multiply(new T.Matrix4().makeTranslation(...elbow.toArray())));
        const outer=parts, origin=frame;
        parts=new Map();
        frame=new T.Matrix4().makeTranslation(-elbow.x,-elbow.y,-elbow.z);
        sleeve();
        bake(arm);
        scene.add(arm);
        parts=outer;
        frame=origin;
      } else sleeve();
    }
    if (musician) local(-.079,.851,.203,0,guitar,.31);
  }

  function mic() {
    for (let i=0;i<3;i++) rod(black,V(0,.085,0),V(.231*sin(i*2.094),.014,.231*cos(i*2.094)),.014);
    drum(black,0,.572,0,.016,1.08);
    drum(bronze,0,1.169,0,.01,.37);
    drum(black,0,1.114,0,.027,.058);
    rod(black,V(-.046,1.314,.064),V(.15,1.369,-.15),.024);
    oval(0xb79775,.153,1.371,-.15,.049,.05,.049);
    const cable = new T.CatmullRomCurve3([
      V(-.046,1.314,.064), V(-.099,1.212,.06), V(-.078,.451,.019), V(-.112,.057,.08),
      V(-.24,.014,.217),V(.152,.014,.238),V(.436,.014,.175),V(1,.014,-.022),V(1.19,.014,-.887),
    ]).getPoints(62);
    for (let i=1;i<cable.length;i++) rod(black,cable[i-1],cable[i],.008);
  }

  // The worn apron of the stage runs across the front of the boards.
  block(ebony,2.35,.068,-3.1,3.3,.136,1.6);
  for (let i=0;i<10;i++) block([oak,0x71381c,0x632b17][i%3],2.35,.147,-3.82+i*.16,3.3,.026,.156);
  block(oak,2.35,.076,-2.298,3.3,.086,.029);
  for (const y of [.039,.116]) block(bronze,2.35,y,-2.277,3.3,.01,.01);
  for (let i=0;i<24;i++) oval(brass,.75+i*.139,.079,-2.278,.011,.011,.008);
  block(0x411518,2.434,.163,-3.091,2.95,.006,1.203);
  for (const s of [-1,1]) {
    block(0xb66e3b,2.434,.167,-3.091+.554*s,2.85,.003,.013);
    block(0xb66e3b,2.434+1.418*s,.167,-3.091,.013,.003,1.107);
  }
  local(2.946,.168,-3.601,-.093,piano);
  local(1.452,.168,-3.229,-.198,()=>regular(true));
  local(1.165,.168,-2.716,-.198,mic);
  const spot = new T.SpotLight(0xffc581,13,4.9,.665,.73,1.74);
  spot.position.set(1.644,3.15,-1.82);
  spot.target.position.set(2.07,.817,-3.29);
  scene.add(spot,spot.target);

  local(-3.3,0,-1.3,.67,() => {
    local(0,0,-.703,0,()=>regular(false));
    stool(-.727,.067);
    stool(.17,.773);
    drum(ebony,0,.727,0,.5,.071);
    drum(oak,0,.765,0,.498,.017);
    drum(bronze,0,.744,0,.501,.006);
    drum(walnut,0,.359,0,.094,.691);
    drum(ebony,0,.044,0,.31,.081);
    bottle(.259,.774,-.081,0x482219);
    bottle(-.268,.774,.154,0x27322c);
    drum(0xead8be,0,.785,-.228,.077,.013);
    drum(0xb27239,0,.853,-.228,.05,.127);
    drum(bone,0,.91,-.228,.052,.026);
    for (let i=0;i<3;i++) block(bone,.13*i-.08,.776,.151+.028*i,.091,.004,.133);
  });
  bake(scene);
  return seconds => {
    arm.rotation.z = sin(seconds*5.4)*.146+.04*cos(seconds*2.7);
    for (const { actor, head, musician, base } of heads) {
      actor.rotation.set(musician ? .084+.076*sin(seconds*2.7) : .164+.045*sin(seconds*1.91),
        base+(musician ? .097*sin(seconds*.72) : .42*sin(seconds*.597)),.044*cos(seconds*1.35),'YXZ');
      head.userData.update(seconds,0,'');
    }
  };
}
