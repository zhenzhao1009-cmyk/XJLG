/* Original CampusView character and city e-bike, authored entirely in geometry.
 * Metres; position is the ground point; yaw zero faces -Z. No downloaded models,
 * textures, scripts or runtime network access. Only owned avatar buffers change.
 */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const normalize = a => { const d = Math.hypot(...a) || 1; return a.map(v => v / d); };
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const IDENTITY = [1,0,0,0,1,0,0,0,1];
const rotateX = (p, a) => [p[0],p[1]*Math.cos(a)-p[2]*Math.sin(a),p[1]*Math.sin(a)+p[2]*Math.cos(a)];
const rotateY = (p, a) => [p[0]*Math.cos(a)-p[2]*Math.sin(a),p[1],p[0]*Math.sin(a)+p[2]*Math.cos(a)];
const basisX = a => [1,0,0,0,Math.cos(a),Math.sin(a),0,-Math.sin(a),Math.cos(a)];
function sphere(segments=12,rings=8,profile=null){
  const positions=[],normals=[],indices=[];
  for(let j=0;j<=rings;j++){
    const phi=j/rings*Math.PI,y=Math.cos(phi),r=Math.sin(phi);
    for(let i=0;i<=segments;i++){
      const theta=i/segments*TAU,x=r*Math.cos(theta),z=r*Math.sin(theta);
      const p=profile?profile(x,y,z):[x,y,z];positions.push(...p);normals.push(x,y,z);
    }
  }
  for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
    const a=j*(segments+1)+i,b=a+segments+1;
    if(j!==0)indices.push(a,b,a+1);
    if(j!==rings-1)indices.push(a+1,b,b+1);
  }
  // The authored profiles are gentle deformations; the analytic sphere normal
  // stays smooth across the duplicated longitude seam and both poles.
  return {positions,normals,indices};
}
// Superellipse cross-sections give clothing and bags soft stitched edges rather
// than stacking balls. All shapes are indexed, keeping mobile upload cost low.
function roundedShape(segments=12,rings=8,power=.62){
  return sphere(segments,rings,(x,y,z)=>{
    const r=Math.hypot(x,z),s=r>1e-7?Math.pow(r,.45)/r:0;
    return [Math.sign(x)*Math.pow(Math.abs(x)*s,power),Math.sign(y)*Math.pow(Math.abs(y),.68),Math.sign(z)*Math.pow(Math.abs(z)*s,power)];
  });
}
function torus(radius,tube,segments=32,sides=6){
  const positions=[],normals=[],indices=[];
  // Wheel axis is X, wheel lies in the YZ plane.
  for(let i=0;i<=segments;i++)for(let j=0;j<=sides;j++){
    const a=i/segments*TAU,b=j/sides*TAU,r=radius+tube*Math.cos(b);
    positions.push(tube*Math.sin(b),r*Math.cos(a),r*Math.sin(a));
    normals.push(Math.sin(b),Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a));
  }
  for(let i=0;i<segments;i++)for(let j=0;j<sides;j++){
    const a=i*(sides+1)+j,b=a+sides+1;indices.push(a,b,a+1,a+1,b,b+1);
  }
  return {positions,normals,indices};
}
const ROUND=sphere(12,8),SMALL=sphere(8,6),TINY=sphere(6,4),CLOTH=roundedShape(),SHOE=roundedShape(12,6,.6);
const HEAD=sphere(16,12,(x,y,z)=>[x*(y<-.15?1+.17*(y+.15):1),y,z*(z<0?.97:1)]);
const CAPSULE=sphere(12,8,(x,y,z)=>[x,Math.abs(y)<1e-6?0:Math.sign(y)*.60+y*.40,z]);
// An open sculpted cap, rather than a distorted sphere: a high forehead line,
// close sides and a lower nape. The cut edge stays inside the head, never folds
// over the eyes or cheeks. Longitudes run from the crown down to that hairline.
function hairCap(){
  const positions=[],normals=[],indices=[],segments=16,rings=8;
  for(let j=0;j<=rings;j++)for(let i=0;i<=segments;i++){
    const theta=i/segments*TAU,front=Math.max(0,-Math.sin(theta)),back=Math.max(0,Math.sin(theta));
    const phi=j/rings*(1.65-.36*front+.24*back),x=Math.sin(phi)*Math.cos(theta),y=Math.cos(phi),z=Math.sin(phi)*Math.sin(theta);
    positions.push(x,y,z);normals.push(x,y,z);
  }
  for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
    const a=j*(segments+1)+i,b=a+segments+1;if(j!==0)indices.push(a,b,a+1);indices.push(a+1,b,b+1);
  }
  return {positions,normals,indices};
}
const HAIR=hairCap();

export class Avatar {
  constructor(renderer){
    this.renderer=renderer;this.gl=renderer.gl;this.meshes=[];this.parts=[];this.bodyParts=[];this.bikeParts=[];
    this.phase=0;this.pedalPhase=.6;this.wheelPhase=0;this.gait=0;this.yaw=0;this.steer=0;
    this.initialized=false;this.position=[0,0,0];this.height=1.76;this.category='avatar';this.riding=false;
    const palette={
      jacket:[.77,.76,.66,1],trousers:[.045,.105,.088,1],shoes:[.88,.87,.79,1],
      skin:[.61,.39,.26,1],hair:[.035,.025,.020,1],backpack:[.46,.245,.13,1],
      trim:[.16,.205,.17,1],skinDetail:[.39,.195,.13,1],
      bikeFrame:[.16,.38,.32,1],bikeMetal:[.56,.62,.59,1],bikeRubber:[.037,.047,.043,1],
      bikeAccent:[.89,.67,.29,1],bikeLight:[.83,.21,.12,1]
    };
    this.batches=Object.fromEntries(Object.entries(palette).map(([key,color])=>[key,{key,color,positions:[],normals:[],indices:[],parts:[],bike:key.startsWith('bike')} ]));
    const part=(name,material,scale,center,geo=SMALL,group='body')=>{
      const batch=this.batches[material];
      const p={name,scale:scale.slice(),center:center.slice(),geo,batch,start:0,basis:IDENTITY.slice(),group};
      batch.parts.push(p);this.parts.push(p);this[name]=p;
      if(group==='body')this.bodyParts.push(p);if(batch.bike)this.bikeParts.push(p);
      return p;
    };
    const rod=(name,material,a,b,r=.01,group='body',rz=r)=>{const p=part(name,material,[r,1,rz],[0,0,0],TINY,group);this.bone(p,a,b,r,rz,0);return p;};
    // A layered zip-front field jacket: shaped shoulders, ribbed waist, standing
    // collar, inset pockets, actual zipper, chest badge and subtle pocket welts.
    part('torso','jacket',[.212,.245,.128],[0,1.16,0],CLOTH);
    part('hem','trim',[.188,.027,.126],[0,.918,0],CLOTH);
    part('hips','trousers',[.17,.115,.112],[0,.851,.006],CLOTH);
    part('neck','skin',[.057,.071,.058],[0,1.427,-.004]);
    part('collarBack','trim',[.086,.044,.063],[0,1.402,.012],CLOTH);
    part('shirt','shoes',[.064,.078,.009],[0,1.338,-.128],CLOTH);
    rod('zip','trim',[0,.943,-.133],[0,1.355,-.135],.005);
    part('zipPull','backpack',[.007,.017,.004],[.009,1.306,-.145],TINY,'body');
    for(const [name,side] of [['left',-1],['right',1]]){
      const collar=part(name+'Collar','jacket',[.059,.058,.020],[side*.065,1.379,-.099],CLOTH);
      collar.basis=basisX(-.25);
      part(name+'Pocket','jacket',[.057,.067,.010],[side*.12,1.039,-.126],CLOTH);
      rod(name+'PocketWelt','trim',[side*.075,1.09,-.14],[side*.158,1.105,-.125],.004);
      rod(name+'ShoulderSeam','trim',[side*.10,1.376,.011],[side*.208,1.335,-.028],.0035);
    }
    part('chestBadge','trim',[.027,.022,.006],[-.102,1.254,-.132],CLOTH);
    part('badgeInset','shoes',[.015,.003,.003],[-.102,1.258,-.139],TINY);
    // Sculpted jaw, small cheeks, lower lip, white eyes with pupils and catchlights,
    // eyebrows and layered side-swept hair distinguish an original character.
    part('head','skin',[.122,.153,.114],[0,1.56,-.010],HEAD);
    part('haircap','hair',[.128,.159,.123],[0,1.566,-.001],HAIR);
    part('chin','skin',[.071,.046,.071],[0,1.448,-.045],SMALL);
    part('noseBridge','skin',[.019,.036,.026],[0,1.57,-.116],SMALL);
    part('nose','skin',[.026,.021,.030],[0,1.543,-.131],SMALL);
    part('mouth','skinDetail',[.032,.005,.007],[0,1.497,-.116],TINY);
    part('lowerLip','skin',[.026,.006,.006],[0,1.489,-.116],TINY);
    for(const [name,side] of [['left',-1],['right',1]]){
      part(name+'Ear','skin',[.023,.038,.025],[side*.12,1.552,.003],SMALL);
      part(name+'EarInset','skinDetail',[.007,.021,.014],[side*.138,1.551,-.006],TINY);
      part(name+'Cheek','skin',[.039,.034,.027],[side*.065,1.529,-.093],SMALL);
      part(name+'Eye','shoes',[.025,.013,.008],[side*.044,1.578,-.117],SMALL);
      part(name+'Pupil','hair',[.010,.011,.006],[side*.043,1.577,-.124],TINY);
      part(name+'EyeGlint','shoes',[.003,.003,.002],[side*.043-.003,1.581,-.129],TINY);
      rod(name+'Brow','hair',[side*.025,1.602,-.115],[side*.068,1.600,-.106],.006,'body',.006);
      part(name+'Sideburn','hair',[.014,.041,.027],[side*.112,1.595,-.028],SMALL);
    }
    for(let i=0;i<6;i++){
      const x=-.094+i*.036,z=-.057+Math.abs(x)*.25;
      const lock=part('hairLock'+i,'hair',[.035,.034,.083],[x,1.686+(.035-Math.abs(x)*.25),z],SMALL);
      lock.basis=basisX(-.30+i*.055);
    }
    // A proper roll-top daypack: a shaped shell, raised pocket, seams, webbing,
    // bottom panel, shoulder straps, brass buckles and a carry handle.
    part('bag','backpack',[.151,.203,.079],[0,1.164,.168],CLOTH);
    part('bagBase','trim',[.15,.036,.076],[0,.979,.171],CLOTH);
    part('bagPocket','backpack',[.112,.079,.035],[0,1.081,.245],CLOTH);
    part('bagRoll','backpack',[.153,.038,.078],[0,1.363,.168],CLOTH);
    rod('bagPocketZip','trim',[-.092,1.135,.269],[.092,1.135,.269],.004);
    part('bagTab','shoes',[.020,.024,.003],[0,1.079,.281],CLOTH);
    rod('bagCarryLeft','trim',[-.041,1.374,.164],[-.041,1.414,.164],.008);
    rod('bagCarryRight','trim',[.041,1.374,.164],[.041,1.414,.164],.008);
    rod('bagCarryTop','trim',[-.041,1.414,.164],[.041,1.414,.164],.008);
    for(const [name,side] of [['left',-1],['right',1]]){
      rod(name+'Strap','backpack',[side*.144,1.354,-.084],[side*.125,.999,-.119],.020,'body',.012);
      part(name+'StrapBuckle','trim',[.026,.025,.008],[side*.134,1.145,-.132],CLOTH);
      rod(name+'BagWebbing','trim',[side*.093,1.347,.243],[side*.093,1.239,.252],.012,'body',.006);
      part(name+'BagBuckle','shoes',[.018,.016,.005],[side*.093,1.262,.258],CLOTH);
      // Limbs get animated individually; smooth joint caps hide transitions.
      part(name+'UpperArm','jacket',[.073,.16,.075],[0,0,0],CAPSULE,'limb');
      part(name+'Elbow','jacket',[.062,.069,.066],[0,0,0],SMALL,'limb');
      part(name+'Forearm','jacket',[.057,.14,.061],[0,0,0],CAPSULE,'limb');
      part(name+'Cuff','trim',[.055,.030,.057],[0,0,0],CLOTH,'limb');
      part(name+'Hand','skin',[.040,.057,.033],[0,0,0],ROUND,'limb');
      part(name+'Thumb','skin',[.019,.032,.022],[0,0,0],SMALL,'limb');
      part(name+'Thigh','trousers',[.085,.22,.09],[0,0,0],CAPSULE,'limb');
      part(name+'Knee','trousers',[.070,.074,.074],[0,0,0],SMALL,'limb');
      part(name+'Shin','trousers',[.061,.20,.067],[0,0,0],CAPSULE,'limb');
      part(name+'AnkleCuff','trim',[.062,.025,.067],[0,0,0],CLOTH,'limb');
      part(name+'Shoe','shoes',[.078,.047,.138],[0,0,0],SHOE,'foot');
      part(name+'Sole','trim',[.080,.015,.141],[0,0,0],SHOE,'foot');
      part(name+'ShoePanel','jacket',[.057,.018,.077],[0,0,0],CLOTH,'foot');
      part(name+'Heel','backpack',[.042,.028,.014],[0,0,0],CLOTH,'foot');
      for(let i=0;i<3;i++)part(name+'Lace'+i,'shoes',[.045,.003,.004],[0,0,0],TINY,'foot');
      part(name+'TrouserSeam','trim',[.004,.19,.004],[0,0,0],TINY,'limb');
    }
    // Lightweight upright city e-bike: visible frame triangle, electric battery,
    // motor hub, 24 spokes, wheel rims, cranks, platform pedals and warm headlamp.
    const frame=(name,a,b,r=.022,mat='bikeFrame')=>rod(name,mat,a,b,r,'bike');
    const rear=[0,.34,.56],front=[0,.34,-.56],crank=[0,.36,0],seat=[0,.88,.15],head=[0,.81,-.44];
    frame('bikeSeatTube',crank,seat,.026);frame('bikeDownTube',crank,head,.031);
    frame('bikeTopTube',[0,.75,.12],head,.022);frame('bikeSeatPost',seat,[0,.944,.17],.015,'bikeMetal');
    part('bikeSaddle','bikeRubber',[.105,.032,.145],[0,.95,.15],CLOTH,'bike');
    part('bikeSaddleTrim','bikeAccent',[.097,.010,.135],[0,.924,.15],CLOTH,'bike');
    for(const [name,side] of [['left',-1],['right',1]]){
      frame(name+'ChainStay',[side*.045,.36,0],[side*.045,.34,.56],.013);
      frame(name+'SeatStay',[side*.04,.74,.13],[side*.04,.34,.56],.013);
      frame(name+'Fork',[side*.047,.34,-.56],[side*.047,.76,-.46],.016,'bikeMetal').group='frontFork';
      const grip=part(name+'Grip','bikeRubber',[.075,.018,.019],[side*.20,1.065,-.51],SMALL,'handlebar');
      part(name+'BrakeLever','bikeMetal',[.062,.008,.009],[side*.20,1.042,-.54],TINY,'handlebar');
      part(name+'Pedal','bikeRubber',[.062,.014,.041],[side*.13,.36,0],CLOTH,'pedal');
      part(name+'PedalReflector','bikeAccent',[.039,.007,.003],[side*.13,.36,-.043],TINY,'pedal');
      frame(name+'Crank',[side*.09,.36,0],[side*.09,.50,0],.013,'bikeMetal').group='crank';
    }
    frame('bikeStem',[0,.77,-.46],[0,1.055,-.51],.020,'bikeMetal');
    frame('bikeBar',[-.26,1.065,-.51],[.26,1.065,-.51],.015,'bikeMetal').group='handlebar';
    part('bikeHeadlight','bikeRubber',[.037,.037,.042],[0,.94,-.52],SMALL,'bike');
    part('bikeHeadlightLens','bikeAccent',[.028,.028,.010],[0,.94,-.562],SMALL,'bike');
    part('bikeTailLight','bikeLight',[.034,.015,.015],[0,.886,.285],TINY,'bike');
    part('bikeBell','bikeAccent',[.023,.016,.023],[.10,1.09,-.51],SMALL,'handlebar');
    frame('bikeBattery', [0,.405,-.07],[0,.674,-.30],.049,'bikeRubber');
    frame('bikeBatteryStripe',[.049,.42,-.07],[.049,.66,-.28],.005,'bikeAccent');
    part('bikeCrankHub','bikeMetal',[.064,.047,.047],crank,SMALL,'bike');
    part('bikeChainring','bikeRubber',[.008,.097,.097],[.075,.36,0],ROUND,'bike');
    frame('bikeChainTop',[.083,.43,0],[.083,.39,.56],.004,'bikeMetal');
    frame('bikeChainBottom',[.083,.28,0],[.083,.30,.56],.004,'bikeMetal');
    for(const [wheel,center] of [['front',front],['rear',rear]]){
      const group=wheel+'Wheel';
      part(wheel+'Tyre','bikeRubber',[1,1,1],center,torus(.311,.029),group);
      part(wheel+'Rim','bikeMetal',[1,1,1],center,torus(.284,.010),group);
      part(wheel+'Hub','bikeMetal',[.063,wheel==='rear'?.071:.033,wheel==='rear'?.071:.033],center,SMALL,group);
      for(let i=0;i<12;i++){
        const angle=i/12*TAU,edge=[0,center[1]+Math.cos(angle)*.278,center[2]+Math.sin(angle)*.278];
        rod(wheel+'Spoke'+i,'bikeMetal',[i%2?.025:-.025,center[1],center[2]],edge,.0025,group);
      }
      part(wheel+'Reflector','bikeAccent',[.008,.025,.015],[0,center[1]+.20,center[2]],TINY,group);
    }
    for(const p of this.parts){p.rest=p.center.slice();p.restBasis=p.basis.slice();p.restScale=p.scale.slice();}
    for(const batch of Object.values(this.batches)){
      const positions=[],normals=[],indices=[];
      for(const p of batch.parts){p.start=positions.length;const at=positions.length/3;positions.push(...p.geo.positions);normals.push(...p.geo.normals);indices.push(...p.geo.indices.map(i=>i+at));}
      batch.positions=new Float32Array(positions);batch.normals=new Float32Array(normals);batch.indices=new Uint16Array(indices);
      renderer.addMesh(batch.positions,batch.normals,batch.indices,{material:0},null,this.category,{materials:[{name:'Original tour '+batch.key,pbrMetallicRoughness:{baseColorFactor:batch.color}}]},'tour-avatar');
      batch.mesh=renderer.meshes[renderer.meshes.length-1];batch.fullCount=batch.indices.length;this.meshes.push(batch.mesh);
      for(const key of ['positions','normals']){this.gl.bindBuffer(this.gl.ARRAY_BUFFER,batch.mesh[key]);this.gl.bufferData(this.gl.ARRAY_BUFFER,batch[key],this.gl.DYNAMIC_DRAW);}
    }
    this.vertexCount=this.parts.reduce((n,p)=>n+p.geo.positions.length/3,0);
    this.update({position:[0,0,0],yaw:0,walking:false,speed:0,dt:0});this.initialized=false;
  }
  // Orient the local Y axis between joints; overlap makes a smooth capsule joint.
  bone(part,start,end,radiusX,radiusZ,overlap=.024){
    const d=sub(end,start),length=Math.hypot(...d),y=normalize(d);
    const x=normalize(cross(y,Math.abs(y[2])>.96?[1,0,0]:[0,0,1])),z=normalize(cross(x,y));
    part.basis=[...x,...y,...z];part.center=start.map((v,i)=>(v+end[i])/2);part.scale=[radiusX,length*.5+overlap,radiusZ];
  }
  knee(hip,ankle){
    const upper=.395,lower=.385,delta=sub(ankle,hip),distance=clamp(Math.hypot(...delta),.08,upper+lower-.001),direction=normalize(delta);
    const along=(upper*upper-lower*lower+distance*distance)/(2*distance),bend=Math.sqrt(Math.max(0,upper*upper-along*along));
    const forward=[0,0,-1],dot=forward.reduce((sum,v,i)=>sum+v*direction[i],0),bendDir=normalize(forward.map((v,i)=>v-dot*direction[i]));
    return hip.map((v,i)=>v+direction[i]*along+bendDir[i]*bend);
  }
  update({position=this.position,yaw=this.yaw,walking=false,speed=1.5,dt=1/60,riding=false,steer=0}={}){
    dt=clamp(Number.isFinite(dt)?dt:1/60,0,.1);speed=clamp(Math.abs(Number.isFinite(speed)?speed:0),0,14);
    yaw=Number.isFinite(yaw)?yaw:this.yaw;steer=clamp(Number.isFinite(steer)?steer:0,-1,1);
    if(!this.initialized){this.yaw=yaw;this.initialized=true;}
    this.yaw+=Math.atan2(Math.sin(yaw-this.yaw),Math.cos(yaw-this.yaw))*(1-Math.exp(-dt*13));
    this.position=[0,1,2].map(i=>Number.isFinite(position?.[i])?position[i]:0);this.riding=!!riding;
    this.steer=mix(this.steer,steer*.34,1-Math.exp(-dt*10));
    const target=walking&&speed>.025&&!riding?1:0;this.gait=mix(this.gait,target,1-Math.exp(-dt*12));
    if(target)this.phase=(this.phase+dt*TAU*clamp(speed/1.05,.5,2.4))%TAU;
    // Forward is -Z: a pedal at the top travels toward -Z, matching wheel roll.
    if(riding&&speed>.025){this.pedalPhase=(this.pedalPhase-dt*TAU*clamp(speed/4,.35,1.7)+TAU)%TAU;this.wheelPhase=(this.wheelPhase-dt*speed/.34)%TAU;}
    const bob=riding?Math.sin(this.pedalPhase*2)*.003:Math.sin(this.phase*2)*.008*this.gait;
    const sway=riding?0:Math.sin(this.phase)*.009*this.gait;
    const lean=riding?-.30:0,bodyPivot=[0,.85,0],bodyMove=[sway,(riding?.12:0)+bob,riding?.15:0];
    const bodyPoint=p=>{const r=rotateX(sub(p,bodyPivot),lean);return r.map((v,i)=>v+bodyPivot[i]+bodyMove[i]);};
    for(const p of this.bodyParts){p.center=bodyPoint(p.rest);p.basis=[];for(let i=0;i<9;i+=3)p.basis.push(...rotateX(p.restBasis.slice(i,i+3),lean));}
    // Wheel rolling is tied to distance, while front steering and the handlebar
    // use the normalized turn command. The hands follow the same grip transform.
    const handlePoint=p=>{const pivot=[0,1.065,-.51],v=rotateY(sub(p,pivot),this.steer);return v.map((n,i)=>n+pivot[i]);};
    for(const p of this.bikeParts){
      p.center=p.rest.slice();p.basis=p.restBasis.slice();p.scale=p.restScale.slice();
      if(p.group==='frontWheel'||p.group==='rearWheel'){
        const pivot=[0,.34,p.group==='frontWheel'?-.56:.56],local=rotateX(sub(p.rest,pivot),this.wheelPhase);
        const turn=p.group==='frontWheel'?this.steer:0,pv=rotateY(local,turn);p.center=pv.map((v,i)=>v+pivot[i]);
        p.basis=[];for(let i=0;i<9;i+=3)p.basis.push(...rotateY(rotateX(p.restBasis.slice(i,i+3),this.wheelPhase),turn));
      }else if(p.group==='handlebar'){
        p.center=handlePoint(p.rest);p.basis=[];for(let i=0;i<9;i+=3)p.basis.push(...rotateY(p.restBasis.slice(i,i+3),this.steer));
      }else if(p.group==='frontFork'){
        const pivot=[0,.34,-.56],v=rotateY(sub(p.rest,pivot),this.steer);p.center=v.map((n,i)=>n+pivot[i]);p.basis=[];for(let i=0;i<9;i+=3)p.basis.push(...rotateY(p.restBasis.slice(i,i+3),this.steer));
      }
    }
    const stride=clamp(.24+speed*.035,.24,.36)*this.gait;
    for(const [name,side,offset] of [['left',-1,0],['right',1,Math.PI]]){
      const phase=(this.phase+offset)%TAU,t=phase/TAU;
      let footZ,lift;
      if(t<.6){footZ=mix(-stride,stride,t/.6);lift=0;}else{const u=(t-.6)/.4;footZ=mix(stride,-stride,u*u*(3-2*u));lift=Math.sin(u*Math.PI)*.105*this.gait;}
      let foot=[side*.105,.055+lift,footZ-.035],ankle=[foot[0],.115+lift,footZ+.014];
      const hip=bodyPoint([side*.095,.84,0]);
      if(riding){
        const a=this.pedalPhase+offset,pedal=[side*.13,.36+Math.cos(a)*.165,Math.sin(a)*.165];
        this[name+'Pedal'].center=pedal;this[name+'PedalReflector'].center=[pedal[0],pedal[1],pedal[2]-.043];
        this.bone(this[name+'Crank'],[side*.09,.36,0],[side*.09,pedal[1],pedal[2]],.013,.013,0);
        foot=[pedal[0],pedal[1]+.063,pedal[2]-.035];ankle=[pedal[0],pedal[1]+.123,pedal[2]+.014];
      }
      const knee=this.knee(hip,ankle);
      this.bone(this[name+'Thigh'],hip,knee,.085,.09);this[name+'Knee'].center=knee;
      this.bone(this[name+'Shin'],knee,ankle,.061,.067);this[name+'AnkleCuff'].center=ankle;
      this[name+'AnkleCuff'].basis=this[name+'Shin'].basis.slice();
      this.bone(this[name+'TrouserSeam'],[hip[0]+side*.078,hip[1]-.01,hip[2]],[knee[0]+side*.064,knee[1],knee[2]],.003,.003,0);
      const shoe=this[name+'Shoe'];shoe.center=foot;shoe.basis=IDENTITY.slice();
      this[name+'Sole'].center=[foot[0],foot[1]-.04,foot[2]];
      this[name+'ShoePanel'].center=[foot[0],foot[1]+.032,foot[2]-.009];
      this[name+'Heel'].center=[foot[0],foot[1]+.006,foot[2]+.12];
      for(let i=0;i<3;i++)this[name+'Lace'+i].center=[foot[0],foot[1]+.050,foot[2]-.025-i*.020];
      const shoulder=bodyPoint([side*.217,1.33,0]),armSwing=-footZ*.67;
      let elbow=[side*.258+sway,1.095+bob,armSwing*.64-.015],wrist=[side*.27+sway,.876+bob,armSwing-.035];
      if(riding){
        wrist=handlePoint([side*.205,1.084,-.51]);
        elbow=[mix(shoulder[0],wrist[0],.5)+side*.025,mix(shoulder[1],wrist[1],.5)-.055,mix(shoulder[2],wrist[2],.5)+.048];
      }
      this.bone(this[name+'UpperArm'],shoulder,elbow,.071,.073);this[name+'Elbow'].center=elbow;
      this.bone(this[name+'Forearm'],elbow,wrist,.055,.059);
      this[name+'Cuff'].center=wrist;this[name+'Cuff'].basis=this[name+'Forearm'].basis.slice();
      this[name+'Hand'].center=riding?[wrist[0],wrist[1]-.014,wrist[2]-.005]:[wrist[0],wrist[1]-.038,wrist[2]];
      this[name+'Hand'].basis=riding?basisX(-Math.PI/2):this[name+'Forearm'].basis.slice();
      this[name+'Thumb'].center=riding?[wrist[0]-side*.026,wrist[1]-.025,wrist[2]+.012]:[wrist[0]-side*.028,wrist[1]-.016,wrist[2]-.014];
      this[name+'Thumb'].basis=this[name+'Hand'].basis.slice();
    }
    const c=Math.cos(this.yaw),s=Math.sin(this.yaw),[px,py,pz]=this.position;
    for(const part of this.parts){
      if(part.batch.bike&&!riding)continue;
      const {geo,basis:b,scale,center:o,batch,start}=part;
      for(let i=0;i<geo.positions.length;i+=3){
        const x=geo.positions[i]*scale[0],y=geo.positions[i+1]*scale[1],z=geo.positions[i+2]*scale[2];
        const lx=b[0]*x+b[3]*y+b[6]*z+o[0],ly=b[1]*x+b[4]*y+b[7]*z+o[1],lz=b[2]*x+b[5]*y+b[8]*z+o[2];
        batch.positions[start+i]=px+c*lx-s*lz;batch.positions[start+i+1]=py+ly;batch.positions[start+i+2]=pz+s*lx+c*lz;
        const nx=geo.normals[i]/scale[0],ny=geo.normals[i+1]/scale[1],nz=geo.normals[i+2]/scale[2];
        const ax=b[0]*nx+b[3]*ny+b[6]*nz,ay=b[1]*nx+b[4]*ny+b[7]*nz,az=b[2]*nx+b[5]*ny+b[8]*nz,n=Math.hypot(ax,ay,az)||1;
        batch.normals[start+i]=(c*ax-s*az)/n;batch.normals[start+i+1]=ay/n;batch.normals[start+i+2]=(s*ax+c*az)/n;
      }
    }
    for(const batch of Object.values(this.batches)){
      batch.mesh.count=batch.bike&&!riding?0:batch.fullCount;
      if(!batch.bike||riding)for(const key of ['positions','normals']){this.gl.bindBuffer(this.gl.ARRAY_BUFFER,batch.mesh[key]);this.gl.bufferSubData(this.gl.ARRAY_BUFFER,0,batch[key]);}
      batch.mesh.center=[px,py+.87,pz];
    }
    return this.meshes;
  }
  setVisible(visible){if(visible)this.renderer.hiddenLayers.delete('tour-avatar');else this.renderer.hiddenLayers.add('tour-avatar');this.renderer.shadowDirty=true;}
  dispose(){const owned=new Set(this.meshes);this.renderer.meshes=this.renderer.meshes.filter(m=>!owned.has(m));for(const m of this.meshes)for(const key of ['positions','normals','index'])if(m[key])this.gl.deleteBuffer(m[key]);this.meshes=[];this.renderer.shadowDirty=true;}
}
