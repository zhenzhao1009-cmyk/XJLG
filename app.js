import {CampusMultiplayerClient} from './multiplayer-client.js?v=20261016-r38-multiplayer';
import {RemotePlayers} from './remote-players.js?v=20261016-r38-multiplayer';
import {LocalMultiplayerState} from './multiplayer-local-state.js?v=20261016-r38-multiplayer';
import {loadRocketboxCombat} from './combat-driver.js?v=20261015-r37-combat';
import {installCampusCombatInput} from './combat-input.js?v=20261015-r37-combat';
let campusCombatInput=null;
import {loadWoodenBridgeOnce} from './wooden-bridge.js?v=20261015-r36e-wooden-bridge';
import {ExteriorGroundRenderer} from './exterior-ground.js?v=20261015-r34-city-ground';
import {CityHorizonRenderer} from './city-horizon.js?v=20261015-r31b-city-horizon';
import {loadLakesideWalkwayOnce} from './lakeside-walkway.js?v=20261015-r32-lakeside-walkway';
import {loadPerimeterOnce} from './perimeter-fence.js?v=20261015-r31-perimeter';
import {loadNationalFlagOnce} from './national-flag.js?v=20261015-r30-national-flag';
import {loadLotusFenceOnce,finalizeLotusFenceDraw} from './lotus-enclosure.js?v=20261015-r29-parcel-fences';
import {createGameHUD,getMapBounds,makeMapTransform} from './game-hud.js?v=20261128-south-gate';
import {addEastSportsGround} from './east-sports-ground.js';
import {loadRoadMarkingsOnce,PERIMETER_MARKINGS_LAYER} from './road-markings.js?v=20261128-road-edges';
import {installSouthGate} from './south-gate.js?v=20261128-screening';
import {installLotusEnclosure,inLotusEnclosure,isLegalLotusRoadPosition,resolveLotusDestination,relocateLotusLandmarks} from './lotus-enclosure-navigation.js?v=20261015-r28-path-recovery';
import {SkyRenderer,SKY_METADATA} from './sky.js?v=20261015-g24-r8-scene';
import {FullViewGrassOverlay as LandscapeOverlay} from './fullview-grass-layer.js?v=20261015-r26-grassblend';
import {VOLUME_GRASS_RESOURCE,VOLUME_GRASS_OPTIONS,VOLUME_GRASS_FAMILIES} from './volume-grass-layer.js?v=20261015-r26-grassblend';
import {installLeafGroundPrefilter} from './groundcover-sampling.js?v=20261015-g38-r21-neargrass';
import {SCENE_ASSETS,CORE_DECODED_BYTES,GOAL_GEOMETRY_SHA256,SPORTS_FENCE_GEOMETRY_SHA256,LOTUS_FENCE_GEOMETRY_SHA256,PERIMETER_GEOMETRY_SHA256,PERIMETER_NAVIGATION_SHA256} from './scene-config.js?v=20261015-r37-combat';
import {captureCoreSportsSurfaces,loadSportsFencesOnce} from './sports-fences.js?v=20261015-g35-r15-courts';
import {captureCoreStadiumSurfaces,loadGoalsOnce} from './goals.js?v=20261015-g36-r16-stadium';
import {CampusRenderer} from './engine.js?v=20261128-road-markings';
import {Avatar} from './avatar.js?v=20261015-g22-r7-motion';
import {TexturedAvatar} from './textured-avatar.js?v=20261015-r37-combat';
import {addLandscape,updateNearLandscape,setLandscapeTreeIndicesHidden} from './landscaping.js?v=20261015-r23b-alltrees';
import {createGroundSampler} from './ground.js?v=20261015-g36-r16-stadium';
import {createFullscreenController} from './fullscreen.js?v=20261015-g22-r4';
import {advanceRider} from './motion.js?v=20261015-g22-r4';
import {blocked,moveWithCollision,inPolygon} from './navigation.js?v=20261015-g22-r4';
const $=id=>document.getElementById(id),canvas=$('scene'),app=$('app');
let groundSampler=null,skyRenderer=null,sceneDetails=null,gameHUD=null,nationalFlag=null,campusPerimeter=null,lakesideWalkway=null,woodenBridge=null;
let startDetailedVegetation,pendingMapCapture,southGateDesign;
let campusMultiplayer=null,campusRemotePlayers=null,multiplayerStatus=null;const multiplayerLocalState=new LocalMultiplayerState();
let avatar,realAvatar,avatarYaw=0,followEye=null,landscapeMeshes=[],riding=false,vehicleSpeed=0,actualSpeed=0,steer=0;
let renderer,info,nav,landmarks=[],loaded=false,mode='aerial',activePlace=null,chosen=null,quality='light',fast=false,dirty=true,lastFrame=0,frameCount=0,frameTime=0,slowTime=0,raf=0,renderAgain=false;
let walk={position:[0,1.75,0],yaw:0,pitch:0,fov:68*Math.PI/180};
const keys=new Set(),move={x:0,y:0},pointerMap=new Map();let stickPointer=null,lastGesture=null,lastLook=null,dragDistance=0,tapStart=null;
const tags={'lotus-lawn-view':'OUTSIDE THE FENCE','south-gate':'START HERE',library:'KNOWLEDGE','lotus-ponds':'LOTUS GARDENS', 'lake-bridge':'BY THE WATER', administration:'CAMPUS HEART','student-center':'CAMPUS LIFE','innovation-tower':'NEW IDEAS',gymnasium:'MOVE & PLAY','west-stadium':'OPEN FIELD','northeast-track':'东区体育设施',teaching:'LEARN & GROW',dining:'DAILY LIFE',taoyuan:'TAOYUAN',dormitories:'YOUR NEIGHBOURHOOD'};
const notes={'lotus-lawn-view':'在原有道路观看草坪；三座荷花池和草坪各自禁入，池间与池草之间的小路可通行。近远草按相机视野连续显示。','lotus-ponds':'图书馆南侧中轴的三座独立荷花池。池形依据源轮廓、官方资料及影像核对；夏季荷花为可关闭的季节示意。','south-gate':'从南门内侧空地出发，沿校园中轴慢慢向前。门楼是照片比例估模，尺寸含假设。',library:'走近图书馆南侧，看看图书馆与周边庭院。当前站位为模型中的室外观景点。','lake-bridge':'看看涌泉湖与湖上折桥。湖岸路线和高程是阶段表达，不作为真实通行依据。','northeast-track':'从桃源餐厅西侧步道进入东区操场。跑道分道、内场标线及入口为示意设计。',taoyuan:'当前保留 A 段完整源轮廓，B 段现状轮廓仍待核实。'};
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,3500);}
function requestRender(){dirty=true;if(raf===-1){renderAgain=true;return;}if(!raf&&!document.hidden)raf=requestAnimationFrame(frame);}
function setQuality(next,notify=true){
 quality=next;
 const low=next==='low';
 document.body.classList.toggle('low-power',low);
 if(renderer){
  renderer.pixelRatioCap=next==='high' ? 1.6 : low ? .85 : 1.4;
  renderer.shadowsEnabled=!low;
  renderer.setShadowSize(low?512:2048);
  renderer.shadowDirty=true;
  gameHUD?.invalidateMap();
  sceneDetails?.setLayerDistance('flowers',next==='high'?75:45);
  for(const id of ['flowers','groundcover','neargrass','volumegrass','fullviewgrass','maples'])sceneDetails?.setLayerEnabled(id,!low);
  if(landscapeMeshes.length){
   renderer.setLayerHidden('enhanced-landscaping',low);
   renderer.setLayerHidden('illustrative-landscaping',!low);
  }
  if(!low)startDetailedVegetation?.();
 }
 const names={high:'精细光影',light:'均衡光影',low:'省电画质'};
 $('quality-status').textContent=names[next];$('quality').title=names[next]+' · 点击切换';
 if(notify)toast(names[next]);
 requestRender();
}
function clearInput(){campusCombatInput?.cancel('clear-input');vehicleSpeed=0;keys.clear();move.x=move.y=0;stickPointer=null;pointerMap.clear();lastGesture=null;lastLook=null;$('stick').style.transform='';}
function showAerial(reset=false){clearInput();if(mode==='walk'){renderer.walkCamera=null;renderer.camera=savedAerial||renderer.camera;renderer.hiddenLayers.add('tour-avatar');}mode='aerial';if(landscapeMeshes.length)updateNearLandscape(renderer,landscapeMeshes,[0,0,0],false);app.dataset.mode=mode;$('aerial-mode').classList.add('active');$('walk-mode').classList.remove('active');$('aerial-mode').setAttribute('aria-pressed','true');$('walk-mode').setAttribute('aria-pressed','false');renderer.background=[.936,.947,.907,1];if(reset){renderer.reset();renderer.camera.distance*=.94;activePlace=null;renderer.selected=null;$('place-card').hidden=true;app.classList.remove('compact');document.querySelectorAll('.landmark-button').forEach(b=>b.classList.remove('active'));}requestRender();}
let savedAerial;
function showWalk(place=null){
 if(!loaded)return false;clearInput();
 const p=place||activePlace||landmarks[0];
 if(place||mode!=='walk'){
  const gateApproach=p.id==='south-gate'&&app.dataset.perimeterFence==='ready'?southGateDesign?.approach:null;
  const original=gateApproach?.position||p.position||landmarks[0].position;
  const target=gateApproach?.target||p.target||landmarks[0].target;
  const resolved=resolveLotusDestination(original,nav,riding?.96:.6);
  if(!resolved){toast('这个点暂时无法安全落脚，请换一个地标。');return false;}
  if(mode==='aerial')savedAerial=JSON.parse(JSON.stringify(renderer.camera));
  const pos=resolved.position;walk.position=[pos[0],groundEye(pos[0],pos[2]),pos[2]];campusMultiplayer?.markTeleport();walk.yaw=Math.atan2(target[0]-pos[0],-(target[2]-pos[2]));walk.pitch=-.03;avatarYaw=walk.yaw;followEye=null;activePlace=p;$('walk-location').textContent=resolved.redirected?'荷花池与草坪间道路':p.name;
  if(resolved.redirected)toast('池内与草坪不可进入，已移到最近的安全道路；池间小路保持开放。');
 }
 mode='walk';app.dataset.mode=mode;$('aerial-mode').classList.remove('active');$('walk-mode').classList.add('active');$('aerial-mode').setAttribute('aria-pressed','false');$('walk-mode').setAttribute('aria-pressed','true');renderer.hiddenLayers.delete('tour-avatar');updateFollowCamera(1,true);renderer.background=[.86,.90,.85,1];$('place-card').hidden=true;requestRender();return true;
}
function keepPlayerOutsideLotusEnclosure(){
 if(mode!=='walk'||!inLotusEnclosure(walk.position[0],walk.position[2],nav,riding?.94:.5))return;
 const safe=resolveLotusDestination(walk.position,nav,riding?.96:.6);clearInput();
 if(!safe){showAerial();toast('池内与草坪不能落脚，暂时切回鸟瞰，请选择道路。');return;}
 walk.position=[safe.position[0],groundEye(safe.position[0],safe.position[2]),safe.position[2]];campusMultiplayer?.markTeleport();actualSpeed=0;followEye=null;updateFollowCamera(1,true);$('walk-location').textContent='荷花池与草坪间道路';toast('已将原围栏内站位移到最近的安全道路。');
}

function choosePlace(p,enter=false){
 if(!loaded)return;
 activePlace=p;chosen=p;
 document.querySelectorAll('.landmark-button').forEach(b=>b.classList.toggle('active',b.dataset.id===p.id));
 if(mode==='walk'||enter){showWalk(p);return;}
 app.classList.add('compact');renderer.selected=p.entityId||null;
 const gate=p.id==='south-gate'?southGateDesign:null;
 if(gate){
  const aspect=canvas.clientWidth/Math.max(canvas.clientHeight,1);
  Object.assign(renderer.camera,{target:[...gate.target],azimuth:gate.azimuth,elevation:.29,distance:Math.max(142,178/Math.max(.65,aspect))});
 }else{
  if(p.entityId&&renderer.buildingBounds.has(p.entityId)){
   renderer.focus(p.entityId);renderer.camera.distance=Math.max(renderer.camera.distance,240);
  }else{
   const point=p.id==='northeast-track'?p.target:p.position;
   renderer.camera.target=[point[0],8,point[2]];renderer.camera.distance=p.id==='northeast-track'?355:420;
  }
  renderer.camera.elevation=.65;
 }
 $('place-kind').textContent=tags[p.id]||'CAMPUS LANDMARK';
 $('place-title').textContent=p.name;
 $('place-note').textContent=gate?'行人走两座门楼前的安检通道，车辆沿校名景石两侧的车道通过道闸。':notes[p.id]||'切换到步行视角，从附近空地观察建筑。楼高与真实入口仍有未核实部分。';
 $('place-card').hidden=false;requestRender();
}
function addLotusExteriorViewpoint(contract){
 const preview=contract.previewCamera,foot=preview?.footXYZ,eye=preview?.cameraXYZ;
 if(!foot||!eye)return;
 const position=[foot[0],groundEye(foot[0],foot[2]),foot[2]],safe=resolveLotusDestination(position,nav,1.3);
 if(!safe||safe.redirected||!isLegalLotusRoadPosition(foot[0],foot[2],nav,1.3))return;
 nav.landmarks.push({id:'lotus-lawn-view',name:'围栏外看草坪',tag:'外侧道路观景',position,target:[foot[0]+(foot[0]-eye[0])*4,position[1],foot[2]+(foot[2]-eye[2])*4],selectionNote:'Source-road camera; the lawn and three ponds are separately restricted, and intervening paths remain open.'});
}
function buildUI(){const primary=['south-gate','library','lotus-ponds','lake-bridge','innovation-tower','northeast-track'];for(const [i,p] of landmarks.entries()){const create=()=>{const b=document.createElement('button');b.className='landmark-button';b.dataset.id=p.id;b.innerHTML=`<span class="landmark-number">${String(i+1).padStart(2,'0')}</span><span><span class="landmark-name"></span><span class="landmark-tag"></span></span>`;b.querySelector('.landmark-name').textContent=p.name;b.querySelector('.landmark-tag').textContent=tags[p.id]||'CAMPUS';b.onclick=()=>{choosePlace(p);$('places-dialog').close();};return b;};if(primary.includes(p.id))$('landmarks').append(create());$('all-places').append(create());if(['library','lake-bridge','innovation-tower','gymnasium','teaching','northeast-track'].includes(p.id)){const label=document.createElement('div');label.className='label';label.textContent=p.id==='lake-bridge'?'涌泉湖':p.name;label.dataset.id=p.id;$('labels').append(label);}}for(const s of info.sources.filter(s=>/^https?:\/\//.test(s.url||''))){const li=document.createElement('li'),a=document.createElement('a');a.href=s.url;a.textContent=s.title;a.target='_blank';a.rel='noopener noreferrer';li.append(a);$('source-list')?.append(li);}}
function updateLabels(){if(mode!=='aerial')return;const occupied=[];for(const label of $('labels').children){const p=landmarks.find(p=>p.id===label.dataset.id);let anchor=p.entityId?renderer.anchor(p.entityId,p.target):p.target;if(p.id==='lake-bridge')anchor=[255,3,95];const v=renderer.project(anchor);let visible=v?.visible&&v.y>90&&v.y<renderer.height-135&&v.x>200&&v.x<renderer.width-70;if(visible&&occupied.some(q=>Math.abs(q.x-v.x)<95&&Math.abs(q.y-v.y)<28))visible=false;label.hidden=!visible;if(visible){label.style.left=v.x+'px';label.style.top=v.y+'px';occupied.push(v);}}}
function groundEye(x,z){let h=groundSampler?groundSampler(x,z,0)+.012:(nav.defaultWalkingFootHeight??.25);for(const s of nav.walkableCrossings||[])if(!s.heightFromGeometry&&s.polygons.some(p=>inPolygon(x,z,p)))h=Math.max(h,s.height);return h+1.65;}
function updateFollowCamera(dt,snap=false){
 const pos=walk.position,target=[pos[0],pos[1]-.42,pos[2]],pitch=Math.max(-.12,Math.min(.8,walk.pitch)),distance=riding?6.8:5.0;
 let desired=[target[0]-Math.sin(walk.yaw)*Math.cos(pitch)*distance,target[1]+Math.sin(pitch)*distance+.8,target[2]+Math.cos(walk.yaw)*Math.cos(pitch)*distance];
 // A short camera boom avoids most walls; lake collision applies to the walker only.
 for(let f=.12;f<=1;f+=.04){const x=target[0]+(desired[0]-target[0])*f,y=target[1]+(desired[1]-target[1])*f,z=target[2]+(desired[2]-target[2])*f;if(nav.obstacles.some(o=>y<(o.height||30)+.3&&o.polygons.some(p=>inPolygon(x,z,p)))){const q=Math.max(.12,f-.09);desired=target.map((v,i)=>v+(desired[i]-v)*q);break;}}
 if(!followEye||snap)followEye=desired;else followEye=followEye.map((v,i)=>v+(desired[i]-v)*Math.min(1,dt*13));
 followEye[1]=Math.max(groundEye(followEye[0],followEye[2])-1.65+.25,followEye[1]);
 renderer.walkCamera={position:followEye,target,fov:walk.fov};
}
function frame(t){raf=-1;renderAgain=false;if(!loaded||document.hidden){raf=0;return;}const dt=lastFrame?Math.min((t-lastFrame)/1000,.05):0;lastFrame=t;let moving=false;
 keepPlayerOutsideLotusEnclosure();
 campusCombatInput?.update(t);
 if(mode==='walk'){
  let xx=move.x+(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0),yy=-move.y+(keys.has('w')||keys.has('arrowup')?1:0)-(keys.has('s')||keys.has('arrowdown')?1:0);const len=Math.hypot(xx,yy);xx/=Math.max(1,len);yy/=Math.max(1,len);
  const desiredX=Math.sin(walk.yaw)*yy+Math.cos(walk.yaw)*xx,desiredZ=-Math.cos(walk.yaw)*yy+Math.sin(walk.yaw)*xx;let dx=0,dz=0;steer=0;
  if(riding){const result=advanceRider({position:walk.position,yaw:avatarYaw,speed:vehicleSpeed,inputX:desiredX,inputZ:desiredZ,throttle:Math.min(1,len),boost:fast||keys.has('shift'),dt,nav});walk.position=result.position;avatarYaw=result.yaw;vehicleSpeed=result.speed;actualSpeed=result.actualSpeed;steer=result.steer;moving=actualSpeed>.04;dirty=true;}
  else if(len>.01&&!campusCombatInput?.movementBlocked()){const speed=(fast||keys.has('shift')?5.8394865195:2.4106251675)*dt;dx=desiredX*speed;dz=desiredZ*speed;const previous=walk.position;walk.position=moveWithCollision(walk.position,dx,dz,nav,.5);const actualDx=walk.position[0]-previous[0],actualDz=walk.position[2]-previous[2];actualSpeed=Math.hypot(actualDx,actualDz)/Math.max(dt,.001);moving=actualSpeed>.04;if(moving)avatarYaw=Math.atan2(actualDx,-actualDz);dirty=true;}else actualSpeed=0;
  walk.position[1]+=(groundEye(walk.position[0],walk.position[2])-walk.position[1])*Math.min(1,(dt||.016)*10);updateFollowCamera(dt||.016);
  if(avatar){const state={position:[walk.position[0],walk.position[1]-1.65,walk.position[2]],yaw:avatarYaw,walking:moving,speed:actualSpeed,dt:dt||.016,riding,steer};avatar.update(state);for(const batch of Object.values(avatar.batches))if(!batch.bike)batch.mesh.count=0;realAvatar?.update({...state,yaw:avatar.yaw,exactYaw:true,steer:avatar.steer/.34,pedalPhase:avatar.pedalPhase});dirty=true;}
  if(landscapeMeshes.length)updateNearLandscape(renderer,landscapeMeshes,walk.position,quality!=='low');
  renderer.actor=[walk.position[0],walk.position[2],walk.position[1]-1.65,riding?1:0];
  const gaitNames={Idle:'站立',Walk:'步行',Jog:'慢跑',Run:'快跑'};const gaitText=gaitNames[realAvatar?.actionName]||(actualSpeed<.06?'站立':actualSpeed<1.5?'步行':actualSpeed<2.4?'快走':actualSpeed<4.3?'慢跑':'快跑');const speedText=riding?`${Math.round(actualSpeed*3.6)} km/h`:gaitText;if($('speedometer').textContent!==speedText)$('speedometer').textContent=speedText;
 }
 updateCampusMultiplayer(t,dt||.016);
 // The flag shares this existing RAF. No animation timer or second loop.
 try{if(nationalFlag?.update(t,quality))dirty=true;}catch(error){nationalFlag?.fail(error);}
 if(dirty||pendingMapCapture){
  dirty=false;
  const start=performance.now();
  if(pendingMapCapture){
   const {bounds,resolve}=pendingMapCapture;
   pendingMapCapture=null;
   try{resolve(captureMapImage(bounds));}
   catch(error){console.warn('Campus map render unavailable',error);resolve(null);}
  }
  try{
   drawScenery();
   app.dataset.campusRender='ready';
  }catch(error){
   campusPerimeter?.rollback(error);
   if(app.dataset.campusRender!=='retrying')console.warn('Campus render retry; original perimeter retained',error);
   app.dataset.campusRender='retrying';
   queueMicrotask(requestRender);
  }
  try{realAvatar?.setVisible(mode==='walk');renderCampusAvatar();}
  catch(error){
   console.error('Avatar rendering failed:',error);loaded=false;clearInput();$('loading').hidden=false;
   $('loading-title').textContent='人物暂时没能显示';$('loading-detail').textContent=error.message||'角色图形初始化失败';
   $('progress-text').textContent='请重新加载；若仍失败，请反馈此提示。';$('retry').hidden=false;$('fallback').hidden=false;
   raf=0;return;
  }
  updateLabels();gameHUD?.update();
  const angle=mode==='walk'?walk.yaw:renderer.camera.azimuth+Math.PI;
  $('needle').setAttribute('transform','rotate('+angle*180/Math.PI+' 22 22)');
  frameCount++;frameTime+=performance.now()-start;
  if(moving){
   slowTime=dt>.043?slowTime+dt:Math.max(0,slowTime-dt*.3);
   if(slowTime>5&&quality!=='low'){setQuality('low',false);toast('已切换省电画质；仍保留人物接触阴影。');slowTime=0;}
  }
 }
 if(mode==='walk'||renderAgain||nationalFlag?.wantsAnimation())raf=requestAnimationFrame(frame);else{raf=0;lastFrame=0;}
}
function drawScenery(){
 lakesideWalkway?.beforeFrame();woodenBridge?.beforeFrame();sceneDetails?.update(renderer);
 renderer.render();
 if(finalizeLotusFenceDraw(renderer)){
  groundSampler=createGroundSampler(renderer);
  app.dataset.lotusFence='ready';
  gameHUD?.invalidateMap();
  requestRender();
 }
 sceneDetails?.render(renderer);
 lakesideWalkway?.afterFrame();woodenBridge?.afterFrame();
 try{nationalFlag?.render();}catch(error){nationalFlag?.fail(error);}
}

function requestMapCapture(bounds){
 if(!loaded||!bounds||pendingMapCapture)return Promise.resolve(null);
 return new Promise(resolve=>{
  pendingMapCapture={bounds,resolve};
  requestRender();
 });
}

function captureMapImage(bounds){
 renderer.resize();
 const {width,height}=canvas;
 const coordinates=makeMapTransform(bounds,width,height);
 const [minX,minZ]=coordinates.mapToWorld(0,0);
 const [maxX,maxZ]=coordinates.mapToWorld(width,height);
 const framedBounds={minX,minZ,maxX,maxZ};
 const {walkCamera,selected,background}=renderer;
 const avatarHidden=renderer.hiddenLayers.has('tour-avatar');
 renderer.hiddenLayers.add('tour-avatar');
 renderer.walkCamera=null;
 renderer.background=[.936,.947,.907,1];
 renderer.selected=null;
 renderer.mapCaptureBounds=framedBounds;
 try{
  drawScenery();
  const image=document.createElement('canvas');
  image.width=width;image.height=height;
  // Copy before the default WebGL drawing buffer is presented to the page.
  image.getContext('2d').drawImage(canvas,0,0);
  return {image,bounds:framedBounds};
 }finally{
  renderer.mapCaptureBounds=null;
  renderer.walkCamera=walkCamera;
  renderer.selected=selected;
  renderer.background=background;
  if(!avatarHidden)renderer.hiddenLayers.delete('tour-avatar');
 }
}
function reset(){if(loaded)showAerial(true);}
$('aerial-mode').onclick=()=>loaded&&showAerial();$('walk-mode').onclick=()=>showWalk();$('reset').onclick=reset;$('zoom-in').onclick=()=>{if(loaded){renderer.zoom(.82);requestRender();}};$('zoom-out').onclick=()=>{if(loaded){renderer.zoom(1.2);requestRender();}};$('quality').onclick=()=>setQuality(quality==='light'?'low':quality==='low'?'high':'light');$('speed').onclick=()=>{fast=!fast;$('speed').textContent=riding?(fast?'加速中':'加速'):(fast?'快速跑中':'快速跑');$('speed').setAttribute('aria-pressed',String(fast));};$('close-place').onclick=()=>{$('place-card').hidden=true;};$('visit-place').onclick=()=>showWalk(chosen);
for(const id of ['about','help'])$(id).onclick=()=>{clearInput();$('info-dialog').showModal();};$('more-places').onclick=()=>{clearInput();$('places-dialog').showModal();};document.querySelectorAll('.dialog-close').forEach(b=>b.onclick=()=>b.closest('dialog').close());$('info-dialog').querySelector('.dialog-close-action').onclick=()=>$('info-dialog').close();document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));$('portrait-continue').onclick=()=>$('rotate').classList.add('dismissed');const fullscreenController=createFullscreenController({app,button:$('fullscreen'),status:$('immersive-status'),notify:toast,onResize:requestRender});$('fullscreen').onclick=()=>fullscreenController.toggle();
$('lotus-season')?.addEventListener?.('change',()=>{const el=$('lotus-season');if(renderer&&el){renderer.setLayerHidden('illustrative-lotus-season',!el.checked);renderer.setLayerHidden('illustrative-flowerground',!el.checked);renderer.setLayerHidden('illustrative-grass-flower-season',!el.checked);requestRender();}});
$('ride').onclick=()=>{if(!loaded)return;if(mode!=='walk'&&!showWalk())return;keepPlayerOutsideLotusEnclosure();if(mode!=='walk')return;if(!riding&&blocked(walk.position[0],walk.position[2],nav,.96)){toast('这里太窄，请到开阔处再上车。');return;}campusCombatInput?.cancel('vehicle-change');riding=!riding;vehicleSpeed=0;fast=false;app.dataset.riding=String(riding);$('ride').setAttribute('aria-pressed',String(riding));$('ride').textContent=riding?'下车漫游':'骑上电助力车';$('speed').textContent=riding?'加速':'快速跑';$('speed').setAttribute('aria-pressed','false');toast(riding?'已上车：左摇杆行驶转向，松开减速，点“加速”提速。':'已下车：轻推摇杆步行，推满慢跑；点“快速跑”提速。');requestRender();};

function updateStick(e){const r=$('joystick').getBoundingClientRect(),max=r.width*.30,dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,len=Math.hypot(dx,dy),scale=Math.min(1,max/(len||1));move.x=dx*scale/max;move.y=dy*scale/max;$('stick').style.transform=`translate(${dx*scale}px,${dy*scale}px)`;requestRender();}
$('joystick').addEventListener('pointerdown',e=>{if(mode!=='walk'||stickPointer!==null)return;e.preventDefault();stickPointer=e.pointerId;$('joystick').setPointerCapture(e.pointerId);updateStick(e);});$('joystick').addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)updateStick(e);});function stopStick(e){if(e.pointerId===stickPointer){stickPointer=null;move.x=move.y=0;$('stick').style.transform='';}}for(const event of ['pointerup','pointercancel','lostpointercapture'])$('joystick').addEventListener(event,stopStick);
function look(dx,dy){walk.yaw+=dx*.0045;walk.pitch=Math.max(-.12,Math.min(.8,walk.pitch+dy*.004));requestRender();}
$('look-pad').addEventListener('pointerdown',e=>{if(mode!=='walk')return;e.preventDefault();$('look-pad').setPointerCapture(e.pointerId);lastLook={id:e.pointerId,x:e.clientX,y:e.clientY};});$('look-pad').addEventListener('pointermove',e=>{if(lastLook?.id!==e.pointerId)return;look(e.clientX-lastLook.x,e.clientY-lastLook.y);lastLook={id:e.pointerId,x:e.clientX,y:e.clientY};});for(const event of ['pointerup','pointercancel','lostpointercapture'])$('look-pad').addEventListener(event,()=>lastLook=null);
function gesture(){const p=[...pointerMap.values()];if(p.length<2)return null;return {x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)};}
canvas.addEventListener('pointerdown',e=>{if(document.pointerLockElement===canvas||!loaded)return;e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);pointerMap.set(e.pointerId,{x:e.clientX,y:e.clientY});tapStart={x:e.clientX,y:e.clientY,time:performance.now()};dragDistance=0;if(pointerMap.size>=2){lastGesture=gesture();dragDistance=99;}});canvas.addEventListener('pointermove',e=>{if(document.pointerLockElement===canvas)return;const prev=pointerMap.get(e.pointerId);if(!prev||!loaded)return;const dx=e.clientX-prev.x,dy=e.clientY-prev.y;pointerMap.set(e.pointerId,{x:e.clientX,y:e.clientY});dragDistance+=Math.abs(dx)+Math.abs(dy);if(pointerMap.size>=2){const g=gesture();if(lastGesture&&mode==='aerial'){renderer.zoom(lastGesture.d/Math.max(1,g.d));renderer.pan(g.x-lastGesture.x,g.y-lastGesture.y);}lastGesture=g;}else if(mode==='walk')look(dx,dy);else if(e.shiftKey||e.buttons===2)renderer.pan(dx,dy);else renderer.orbit(dx,dy);requestRender();});function endPointer(e){if(!pointerMap.has(e.pointerId))return;pointerMap.delete(e.pointerId);lastGesture=null;if(e.type==='pointerup'&&pointerMap.size===0&&dragDistance<7&&tapStart&&performance.now()-tapStart.time<400&&mode==='aerial'){const r=canvas.getBoundingClientRect(),id=renderer.pick(e.clientX-r.left,e.clientY-r.top);if(id)selectBuilding(id);}tapStart=null;}for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,endPointer);canvas.addEventListener('contextmenu',e=>e.preventDefault());canvas.addEventListener('wheel',e=>{e.preventDefault();if(loaded&&mode==='aerial'){renderer.zoom(Math.exp(e.deltaY*.001));requestRender();}},{passive:false});
function selectBuilding(id){const p=landmarks.find(p=>p.entityId===id||p.id==='south-gate'&&southGateDesign?.buildingIds.has(id));if(p){choosePlace(p);return;}const b=info.buildings.find(b=>b.id===id);if(!b)return;const bb=renderer.buildingBounds.get(id);if(!bb)return;const center=[(bb.min[0]+bb.max[0])/2,1.75,(bb.min[2]+bb.max[2])/2];let pos=null;for(let radius=Math.max(bb.max[0]-bb.min[0],bb.max[2]-bb.min[2])*.65+8;radius<180&&!pos;radius+=10)for(let i=0;i<24;i++){const a=i*Math.PI/12,q=[center[0]+Math.sin(a)*radius,1.75,center[2]+Math.cos(a)*radius];if(!blocked(q[0],q[2],nav,1.3)){pos=q;break;}}if(pos)choosePlace({id,entityId:id,name:b.label,position:pos,target:center});else toast('周围暂无合适落脚点，可从全部地标选择附近视角。');}
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]')||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;const k=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(k)){if(mode==='walk'){e.preventDefault();keys.add(k);requestRender();}}else if(k==='e'){e.preventDefault();if(loaded&&!e.repeat)$('ride').click();}else if(k==='r')reset();});document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',clearInput);document.addEventListener('visibilitychange',()=>{clearInput();if(!document.hidden)requestRender();});window.addEventListener('resize',requestRender);window.addEventListener('orientationchange',()=>{if(innerWidth>innerHeight)$('rotate').classList.remove('dismissed');requestRender();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();nationalFlag?.fail(Error('National flag WebGL context lost; static fallback restored.'));loaded=false;clearInput();$('loading').hidden=false;$('loading-title').textContent='图形画面已暂停';$('loading-detail').textContent='设备释放了图形内存。重新加载可恢复游览。';$('retry').hidden=false;$('fallback').hidden=false;});$('retry').onclick=()=>location.reload();
async function loadModel(){try{renderer=new CampusRenderer(canvas);try{skyRenderer=new SkyRenderer(renderer);renderer.skyRenderer=skyRenderer;renderer.light=[...SKY_METADATA.sunDirection];skyRenderer.load(SCENE_ASSETS.sky).then(()=>requestRender());}catch(error){console.warn('Optional sky unavailable',error);}try{renderer.cityHorizonRenderer=new CityHorizonRenderer(renderer);renderer.cityHorizonRenderer.load(SCENE_ASSETS.cityHorizon).then(ok=>{app.dataset.cityHorizon=ok?'ready':'unavailable';requestRender();});}catch(error){console.warn('Optional city horizon unavailable; sky retained',error);app.dataset.cityHorizon='unavailable';}setQuality('light',false);const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),90000);const data=await Promise.all([fetch('./assets/campus-info.json?v=20261015-g38-r20-fullshore').then(r=>{if(!r.ok)throw Error('资料加载失败');return r.json();}),fetch('./assets/navigation.json?v=20261015-g38-r20-fullshore').then(r=>{if(!r.ok)throw Error('游览路径加载失败');return r.json();}),fetch(SCENE_ASSETS.core,{signal:controller.signal}).then(async r=>{if(!r.ok)throw Error(`模型加载失败（${r.status}）`);const total=CORE_DECODED_BYTES;if(!r.body)return r.arrayBuffer();const reader=r.body.getReader();let parts=[],read=0;while(true){const v=await reader.read();if(v.done)break;parts.push(v.value);read+=v.value.length;const percent=Math.min(90,read/total*90);$('progress').style.width=percent+'%';$('progress-text').textContent=`已读取 ${(read/1048576).toFixed(1)} MB / ${(total/1048576).toFixed(1)} MB`;}const bytes=new Uint8Array(read);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}return bytes.buffer;}),fetch(SCENE_ASSETS.lotusEnclosureNavigation).then(r=>{if(!r.ok)throw Error('荷花池与草坪禁入边界暂未载入');return r.json();})]);clearTimeout(timeout);[info,nav]=data;nav.obstacles=nav.obstacles||nav.buildingPolygons;nav.water=nav.water||nav.waterCollisionPolygons;nav.boundary=nav.navigationBoundary||nav.boundary;installLotusEnclosure(nav,data[3]);relocateLotusLandmarks(nav);addLotusExteriorViewpoint(data[3]);app.dataset.lotusEnclosureNavigation='ready';landmarks=nav.landmarks;$('progress').style.width='95%';$('loading-title').textContent='把建筑放回校园';$('progress-text').textContent='准备三维画面，马上就好';await new Promise(r=>setTimeout(r,50));let stats=renderer.parse(data[2]);const coreSportsSurfaces=captureCoreSportsSurfaces(renderer),coreStadiumSurfaces=captureCoreStadiumSurfaces(renderer);groundSampler=createGroundSampler(renderer);
 try{
  const eastSports=addEastSportsGround(renderer,nav,groundSampler);
  if(eastSports){
   nav.landmarks.push(eastSports);
   groundSampler=createGroundSampler(renderer);
  }
  app.dataset.eastSportsGround=eastSports?'ready':'retained-core-only';
 }catch(error){
  app.dataset.eastSportsGround='retained-core-only';
  console.warn('East sports ground unavailable; original track retained',error);
 }
 try{
  southGateDesign=installSouthGate(renderer,nav);
  groundSampler=createGroundSampler(renderer);
  app.dataset.southGate='ready';
 }catch(error){
  app.dataset.southGate='retained-core-only';
  console.warn('South gate design unavailable; core gate retained',error);
 }
 try{const treeResponse=await fetch('./assets/trees.json?v=20261015-g38-r20-fullshore');if(treeResponse.ok){landscapeMeshes=addLandscape(renderer,await treeResponse.json(),{quality:'high',contactShadows:true,baseHeightOffsets:nav.landscapeTreeBaseOffsets});renderer.setLayerHidden('illustrative-landscaping',true);}}catch(e){console.warn('Enhanced trees unavailable; source trees retained',e);}for(const b of info.buildings)if(b.defaultVisible===false){/* GLB layer defaults own visibility; retained here as provenance. */}renderer.camera.distance*=.94;avatar=new Avatar(renderer);for(const batch of Object.values(avatar.batches))if(!batch.bike)batch.mesh.count=0;realAvatar=new TexturedAvatar(renderer);realAvatar.setSunDirection(renderer.light);$('loading-title').textContent='准备便装人物与动作';$('progress-text').textContent='载入完整人物贴图与骨骼，约 29.1 MiB';await realAvatar.load(SCENE_ASSETS.avatar,{onProgress:({loaded,total,phase})=>{$('progress').style.width=(95+Math.min(1,loaded/total)*4)+'%';$('progress-text').textContent=phase==='parse'?'人物已读完，正在准备贴图与动作':`人物已读取 ${(loaded/1048576).toFixed(1)} MiB / ${(total/1048576).toFixed(1)} MiB`;}});renderer.hiddenLayers.add('tour-avatar');loaded=true;buildUI();showAerial();$('loading').hidden=true;app.dataset.loaded='true';window.__campusRenderer=renderer;window.__campusReset=reset;app.dataset.meshes=String(stats.meshes);app.dataset.triangles=String(stats.triangles);requestRender();/* 单人预览：不启动多人联机 */app.dataset.multiplayer='offline';loadOptionalScenery();loadCampusCombat();loadCampusNationalFlag();loadCampusPerimeter();loadCampusLakesideWalkway();loadCampusRoadMarkings();loadSportsFencesOnce(renderer,SCENE_ASSETS.sportsFences,{nav,collisionURL:SCENE_ASSETS.sportsFenceCollision,expectedGeometrySHA:SPORTS_FENCE_GEOMETRY_SHA256,coreSurfaces:coreSportsSurfaces}).then(sportsStats=>{app.dataset.sportsFences='ready';app.dataset.sportsFenceObstacles=String(sportsStats.sportsFenceObstacles);app.dataset.sportsEquipmentObstacles=String(sportsStats.sportsEquipmentObstacles);app.dataset.sportsCollisionObstacles=String(sportsStats.sportsCollisionObstacles);gameHUD?.invalidateMap();requestRender();}).catch(error=>{app.dataset.sportsFences='unavailable';console.warn('Optional sports fences unavailable; original parcel surfaces retained',error);});loadGoalsOnce(renderer,SCENE_ASSETS.goals,{nav,collisionURL:SCENE_ASSETS.goalsCollision,expectedGeometrySHA:GOAL_GEOMETRY_SHA256,coreSurfaces:coreStadiumSurfaces}).then(goalStats=>{groundSampler=createGroundSampler(renderer);app.dataset.goals='ready';app.dataset.goalCollisionObstacles=String(goalStats.goalCollisionObstacles);gameHUD?.invalidateMap();requestRender();}).catch(error=>{app.dataset.goals='unavailable';console.warn('Optional stadium replacement unavailable; original field retained',error);});}catch(e){console.error('Campus tour failed:',e);$('loading-title').textContent='暂时没能打开校园';$('loading-detail').textContent=e.name==='AbortError'?'网络等待时间过长。请检查连接后重试。':e.message;$('progress-text').textContent='请使用支持 WebGL 的较新浏览器，并保留足够内存。';$('retry').hidden=false;$('fallback').hidden=false;}}
function loadOptionalScenery(){
 // The core navigation already protects all four parcels.
 app.dataset.lotusFence='loading';
 fetch(SCENE_ASSETS.lotusEnclosureContract).then(response=>{
  if(!response.ok)throw Error('Lotus fence contract unavailable ('+response.status+')');
  return response.json();
 }).then(contract=>loadLotusFenceOnce(renderer,SCENE_ASSETS.lotusFence,{
  contract,expectedGeometrySHA:LOTUS_FENCE_GEOMETRY_SHA256,
  requiredDrawFeatureIds:['xjit-ground43-35fb-posts','xjit-ground43-35fb-chains']
 })).then(stats=>{
  groundSampler=createGroundSampler(renderer);
  app.dataset.lotusFence='awaiting-color-draw';
  app.dataset.lotusFencePrimitives=String(stats.addedFencePrimitives);
  requestRender();
 }).catch(error=>{
  app.dataset.lotusFence='retained-core-only';
  console.warn('Optional lotus fences unavailable; original pond protection retained',error);
  requestRender();
 });

 let legacyGrass,nearGrass,flowers;
 const applyQuality=layer=>{
  sceneDetails.setLayerEnabled(layer.id,quality!=='low');
  requestRender();
  return layer;
 };
 const progress=id=>({phase})=>{app.dataset[id+'Phase']=phase;};
 const loadFlowers=()=>flowers??=sceneDetails.loadLayer({
  id:'flowers',url:SCENE_ASSETS.flowers,nearOnly:true,maxDistance:quality==='high'?75:45
 }).then(applyQuality).catch(()=>{});
 const loadLegacyGroundcover=()=>legacyGrass??=sceneDetails.loadGrassLayer({
  id:'groundcover',url:SCENE_ASSETS.groundcoverPrototypes,placementsURL:SCENE_ASSETS.groundcoverPlacements,
  replaceLayerId:'flowers',expectedGLBBytes:7706728,
  expectedGLBSHA256:'70fff29b78fe15440705e7dcf55a04ab2c096b398d6075a8f22b589075f4582a',
  expectedPlacementsBytes:2567990,
  expectedPlacementsSHA256:'f3ec9df96b2cde64680da2906e8e737b46e8dae53673b48360674507ce96e905',
  onProgress:progress('groundcover')
 }).then(applyQuality).catch(loadFlowers).then(()=>{
  nearGrass??=sceneDetails.loadBermudaLayer({
   id:'neargrass',url:SCENE_ASSETS.nearGrass,sourceLayerId:'groundcover',expectedBytes:5693260,
   expectedSHA256:'bc7f5d260341fadce1512965a84512e7e4495bd9dbb95e6c3ffe0550a90fca07',onProgress:progress('neargrass')
  }).then(applyQuality).catch(()=>{});
  return nearGrass;
 });

 try{
  sceneDetails=new LandscapeOverlay(renderer,{
   onReady:({id})=>{
    if(id==='lakeside-walkway')app.dataset.lakesideWalkway='pbr-ready';
    if(id==='wooden-bridge')app.dataset.woodenBridge='pbr-ready';
    setDetailStatus(id,'ready');
    if(['ground','maples','fullviewgrass','lakeside-walkway','wooden-bridge','shrubs'].includes(id))gameHUD?.invalidateMap();
    requestRender();
   },
   onError:({id,error})=>{
    setDetailStatus(id,'unavailable');
    console.warn('Optional scenery unavailable',id,error);
    if(id==='volumegrass')loadLegacyGroundcover();
    if(id==='groundcover')loadFlowers();
    requestRender();
   }
  });
  sceneDetails.setSunDirection(renderer.light);
 }catch(error){
  sceneDetails=null;
  console.warn('Landscape materials unavailable; core retained',error);
  return;
 }

 const ground=sceneDetails.loadLayer({
  id:'ground',url:SCENE_ASSETS.landscape,
  fallbackLayers:['ground24-texture-fallback-asphalt','ground24-texture-fallback-grass','ground38-bank-fallback-grass']
 }).then(layer=>{
  for(const material of layer.prepared.materialSet)installLeafGroundPrefilter(material);
 }).catch(error=>{
  setDetailStatus('ground','unavailable');
  console.warn('Ground textures unavailable; core retained',error);
 }).finally(requestRender);

 // Shrub geometry and collision use the same layer on every preset.
 sceneDetails.loadShrubLayer({
  url:SCENE_ASSETS.localShrubs,collisionURL:SCENE_ASSETS.shrubCollision,
  expectedGeometrySHA:'abc75c2cd49c24ff59ff422e8c32607c524f02fe5dfbb2652bc885199821e881',nav
 }).then(()=>{
  gameHUD?.invalidateMap();
  requestRender();
 }).catch(error=>{
  setDetailStatus('shrubs','unavailable');
  console.warn('Optional shrubs unavailable; original shrubs retained',error);
 });

 const readGrassContract=async url=>{
  const response=await fetch(url);
  if(!response.ok)throw Error('Grass contract unavailable ('+response.status+')');
  return response.json();
 };
 const getViewState=()=>({quality,lowPower:quality==='low',eye:renderer.eye,viewProjection:renderer.vp,viewport:[renderer.width,renderer.height]});
 let vegetation;
 startDetailedVegetation=()=>vegetation??=ground.then(()=>{
  if(quality==='low'){vegetation=null;return;}
  const trees=sceneDetails.loadMapleLayer({
   url:SCENE_ASSETS.mapleTrees,landscapeMeshes,nav,setTreeIndicesHidden:setLandscapeTreeIndicesHidden,
   expectedBytes:9535168,expectedSHA256:'529c0427b53ebffaabe9bae489f8b2b29f8128ebd783b782487524702902203e',
   onProgress:progress('maple')
  }).then(applyQuality).catch(error=>{
   setDetailStatus('maples','unavailable');
   console.warn('Optional maple trees unavailable; original trees retained',error);
  });
  const boundary=readGrassContract('./assets/volume-grass-boundary.json');
  const near=boundary.then(contract=>sceneDetails.loadVolumeGrassLayer({
   id:'volumegrass',url:SCENE_ASSETS.volumeGrass,expectedBytes:VOLUME_GRASS_RESOURCE.bytes,
   expectedSHA256:VOLUME_GRASS_RESOURCE.sha256,contract,families:VOLUME_GRASS_FAMILIES,
   replaceLayerIds:['groundcover','neargrass','flowers'],onProgress:progress('volumegrass'),
   options:{...VOLUME_GRASS_OPTIONS,getViewState:()=>({...getViewState(),foot:[walk.position[0],walk.position[1]-1.65,walk.position[2]]})}
  })).then(applyQuality).catch(error=>{
   app.dataset.volumegrassPhase='fallback';
   console.warn('Optional near grass unavailable; using compatible groundcover',error);
   return loadLegacyGroundcover();
  });
  const far=Promise.all([boundary,readGrassContract('./assets/fullview-grass-contract.json')])
   .then(([contract,proxyContract])=>sceneDetails.loadFullViewGrassLayer({
    id:'fullviewgrass',url:SCENE_ASSETS.fullViewGrass,expectedBytes:proxyContract.asset.bytes,
    expectedSHA256:proxyContract.asset.sha256,contract,proxyContract,options:{getViewState},onProgress:progress('fullviewgrass')
   })).then(applyQuality).catch(error=>{
    app.dataset.fullviewgrassPhase='unavailable';
    setDetailStatus('fullviewgrass','unavailable');
    console.warn('Optional distant grass unavailable; landscape ground retained',error);
   });
  return Promise.all([trees,near,far]);
 });
 if(quality!=='low')startDetailedVegetation();
}
function loadCampusNationalFlag(){/*精简*/return;/* 精简版：仅保留校园/地图/人物/自行车 */
 app.dataset.nationalFlag='loading';
 loadNationalFlagOnce(renderer,sceneDetails,{contractURL:SCENE_ASSETS.nationalFlagContract,baseURL:SCENE_ASSETS.nationalFlagBase,nav,requestRender,onBaseReady:stats=>{app.dataset.nationalFlag='static-ready';app.dataset.nationalFlagPrimitives=String(stats.addedPrimitives);},onReady:stats=>{app.dataset.nationalFlag='animated-ready';app.dataset.nationalFlagVertices=String(stats.vertices);app.dataset.nationalFlagMotion=stats.motionVersion;},onError:error=>{app.dataset.nationalFlag='static-fallback';console.warn('Optional flag motion unavailable; exact static flag retained',error);requestRender();}}).then(flag=>{nationalFlag=flag;requestRender();}).catch(error=>{app.dataset.nationalFlag=app.dataset.nationalFlag==='loading'?'unavailable':'static-fallback';console.warn('Optional national flag unavailable; existing campus retained',error);requestRender();});
}
gameHUD=createGameHUD({app,canvas,getRenderer:()=>renderer,getNav:()=>nav,getState:()=>({loaded,mode,position:walk.position,yaw:walk.yaw,riding}),captureMap:requestMapCapture,look,clearInput,requestRender,notify:toast,resolvePosition:(position,radius)=>resolveLotusDestination(position,nav,radius),teleport:(position,target,label,place)=>{
 if(!loaded)return false;
 if(place?.id==='south-gate')return showWalk(place);
 return showWalk({id:'map-point',name:label||'地图传送',position,target});
}});
campusCombatInput=installCampusCombatInput({app,canvas,getState:()=>({loaded,mode,riding}),getDriver:()=>realAvatar?.combat,requestRender});
if(new URLSearchParams(location.search).get('capture')==='campus-map'){
 window.captureCampusMap=async()=>{
  if(!loaded)throw Error('Campus map is not ready to capture');
  const result=await requestMapCapture(getMapBounds(nav,renderer));
  if(!result)throw Error('Campus map render unavailable');
  return {bounds:result.bounds,png:result.image.toDataURL('image/png')};
 };
}
loadModel();

// Optional exterior replacement. Until both verified assets and decoded terrain
// are ready, the previous boundary and complete original geometry stay active.
async function loadCampusPerimeter(){
 app.dataset.perimeterFence='loading';
 renderer.setLayerHidden(PERIMETER_MARKINGS_LAYER,true);
 let fallbackPosition;
 try{
  const response=await fetch(SCENE_ASSETS.perimeterContract);if(!response.ok)throw Error(`Perimeter contract unavailable (${response.status})`);const contract=await response.json();
  const result=await loadPerimeterOnce(renderer,SCENE_ASSETS.perimeterFence,{nav,contract,navigationURL:SCENE_ASSETS.perimeterNavigation,expectedGeometrySHA:PERIMETER_GEOMETRY_SHA256,expectedNavigationSHA:PERIMETER_NAVIGATION_SHA256,onRollback:(error,sampler)=>{
   groundSampler=sampler;app.dataset.perimeterFence='retained-core-only';
   renderer.setLayerHidden(PERIMETER_MARKINGS_LAYER,true);
   renderer.exteriorGroundRenderer?.dispose();renderer.exteriorGroundRenderer=null;app.dataset.exteriorGround='unavailable';
   if(mode==='walk'&&blocked(walk.position[0],walk.position[2],nav,riding?.94:.5)&&fallbackPosition){walk.position=[...fallbackPosition];walk.position[1]=groundEye(walk.position[0],walk.position[2]);campusMultiplayer?.markTeleport();vehicleSpeed=0;followEye=null;}
   console.warn('Optional perimeter draw unavailable; original boundary restored',error);gameHUD?.invalidateMap();requestRender();
  }});
  fallbackPosition=[...walk.position];campusPerimeter=result;groundSampler=result.groundSampler;
  renderer.setLayerHidden(PERIMETER_MARKINGS_LAYER,false);
  app.dataset.perimeterFence='ready';app.dataset.perimeterObstacles=String(result.perimeterObstacles);gameHUD?.invalidateMap();requestRender();
  loadCampusExteriorGround();
 }catch(error){app.dataset.perimeterFence='retained-core-only';console.warn('Optional perimeter unavailable; original boundary and ground retained',error);requestRender();}
}

async function loadCampusRoadMarkings(){
 app.dataset.roadMarkings='loading';
 const result=await loadRoadMarkingsOnce(renderer,'./assets/road-markings.json?v=20261128-road-edges');
 app.dataset.roadMarkings=result?'ready':'unavailable';
 if(result){
  app.dataset.roadMarkingsVertices=String(result.stats.vertices);
  gameHUD?.invalidateMap();requestRender();
 }
}

function loadCampusLakesideWalkway(){
 app.dataset.lakesideWalkway='loading';
 loadLakesideWalkwayOnce(renderer,sceneDetails,{contractURL:SCENE_ASSETS.lakesideWalkwayContract,rawURL:SCENE_ASSETS.lakesideWalkwayRaw,pbrURL:SCENE_ASSETS.lakesideWalkwayPBR,nav,landscapeMeshes,onGeometryChange:()=>{groundSampler=createGroundSampler(renderer);gameHUD?.invalidateMap();},requestRender,onReady:stats=>{app.dataset.lakesideWalkway=stats.phase==='raw'?'raw-ready':'awaiting-pbr-color';if(stats.phase==='raw')app.dataset.lakesideWalkwayPrimitives=String(stats.addedPrimitives);},onError:error=>{app.dataset.lakesideWalkway='raw-fallback';console.warn('Optional lakeside brick texture unavailable; physical path retained',error);}}).then(controller=>{lakesideWalkway=controller;requestRender();Promise.resolve(controller.pbrPromise).then(loadCampusWoodenBridge);}).catch(error=>{app.dataset.lakesideWalkway='retained-core-only';console.warn('Optional lakeside walkway unavailable; original campus retained',error);requestRender();});
}

// The optional exterior never enters renderer.meshes or the ground sampler.
async function loadCampusExteriorGround(){
 if(renderer.exteriorGroundRenderer)return;
 app.dataset.exteriorGround='loading';
 try{
  const layer=new ExteriorGroundRenderer(renderer);renderer.exteriorGroundRenderer=layer;
  const ok=await layer.load(SCENE_ASSETS.exteriorGround,{expectedSHA256:'973ebad314bb7a61c2fa30dcff3a1d5e44a3e5e6df87ef6c82146c44f2b1075b',navigationBoundary:nav.navigationBoundary});
  app.dataset.exteriorGround=ok?'ready':'unavailable';if(ok)gameHUD?.invalidateMap();if(!ok)console.warn('Optional exterior ground unavailable; current sky retained',layer.error);requestRender();
 }catch(error){app.dataset.exteriorGround='unavailable';console.warn('Optional exterior ground unavailable; current sky retained',error);requestRender();}
}

function setDetailStatus(id,status){
 const key='detail'+id.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());
 app.dataset[key]=status;
}

// Start after the existing shoreline transaction and optional PBR setup. Its
// failure wrapper must be settled before the bridge wrapper is installed. The
// exact approach meshes
// are part of the bridge contract. Failure leaves the complete old connection.
function loadCampusWoodenBridge(){
 app.dataset.woodenBridge='loading';
 const fallbackPosition=[...walk.position];
 const retainOldBridge=error=>{
  app.dataset.woodenBridge='retained-core-only';
  if(mode==='walk'&&blocked(walk.position[0],walk.position[2],nav,riding?.94:.5)){
   const safe=resolveLotusDestination(walk.position,nav,riding?.96:.6)||resolveLotusDestination(fallbackPosition,nav,riding?.96:.6);
   clearInput();if(safe){walk.position=[safe.position[0],groundEye(safe.position[0],safe.position[2]),safe.position[2]];campusMultiplayer?.markTeleport();actualSpeed=0;followEye=null;}else showAerial();
  }
  console.warn('Optional wooden bridge unavailable; original bridge and shoreline retained',error);requestRender();
 };
 loadWoodenBridgeOnce(renderer,sceneDetails,{contractURL:SCENE_ASSETS.woodenBridgeContract,rawURL:SCENE_ASSETS.woodenBridgeRaw,pbrURL:SCENE_ASSETS.woodenBridgePBR,nav,onGeometryChange:()=>{groundSampler=createGroundSampler(renderer);gameHUD?.invalidateMap();},requestRender,onReady:stats=>{app.dataset.woodenBridge='awaiting-pbr-color';app.dataset.woodenBridgePrimitives=String(stats.addedPrimitives);},onError:retainOldBridge}).then(controller=>{woodenBridge=controller;requestRender();}).catch(error=>{if(app.dataset.woodenBridge!=='retained-core-only')retainOldBridge(error);});
}

async function loadCampusCombat(){/*精简*/return;/* 精简版：仅保留校园/地图/人物/自行车 */
 const target=realAvatar;if(!target?.ready||target.combat?.ready)return;
 app.dataset.combat='loading';
 try{
  await loadRocketboxCombat(target,SCENE_ASSETS.combatAnimations,{expectedSHA256:'f68955e5394ce78e66cbd1526d0ed90ea1681a601b5b0e978608546cbcad4f28',expectedBytes:2076221});
  if(target!==realAvatar)return;
  app.dataset.combat='ready';requestRender();
 }catch(error){if(target===realAvatar){app.dataset.combat='unavailable';console.warn('Optional combat animation unavailable; walking and riding retained',error);requestRender();}}
}


// Realtime presence is an optional layer. The complete single-player tour,
// navigation, rendering loop and resources remain independent of its service.
function localCampusMultiplayerState(){
 return multiplayerLocalState.sample({position:[walk.position[0],walk.position[1]-1.65,walk.position[2]],yaw:avatar?.yaw??avatarYaw,speed:actualSpeed,riding,steer:avatar?avatar.steer/.34:steer,pedal:avatar?.pedalPhase||0,active:mode==='walk'&&!document.hidden&&!app.classList.contains('game-map-open'),driver:realAvatar?.combat});
}
function updateMultiplayerStatus(status){
 multiplayerStatus=status;const label=$('multiplayer-status');if(!label)return;
 const state=status?.state||'offline';label.hidden=false;label.dataset.state=state;
 if(state==='online')label.textContent=`${status.nick||'游客'} · ${(status.room||'campus-1').replace('campus-','校园 ')} · ${status.count||1}/${status.capacity||24} 在线`;
 else if(state==='connecting')label.textContent='正在加入多人校园…';
 else if(state==='reconnecting')label.textContent='多人连接恢复中 · 可继续漫游';
 else if(status?.code==='room_full')label.textContent='此房间已满 · 可继续单人漫游';
 else if(status?.code==='server_full')label.textContent='多人校园暂满 · 可继续单人漫游';
 else label.textContent='多人暂时离线 · 可继续单人漫游';
 app.dataset.multiplayer=state;requestRender();
}
function failCampusMultiplayer(error){
 console.warn('Optional multiplayer unavailable; single-player tour retained',error);
 try{campusMultiplayer?.stop();}catch(_){}try{campusRemotePlayers?.dispose();}catch(_){}
 campusMultiplayer=null;campusRemotePlayers=null;updateMultiplayerStatus({state:'unavailable'});
}
function startCampusMultiplayer(){
 if(campusMultiplayer||!realAvatar?.ready)return;
 try{
  campusRemotePlayers=new RemotePlayers({localAvatar:realAvatar,rawRenderer:renderer,container:$('multiplayer-labels'),onError:(error)=>console.warn('Remote player skipped; local tour retained',error)});
  campusMultiplayer=new CampusMultiplayerClient({onStatus:updateMultiplayerStatus,onPlayers:entries=>{try{campusRemotePlayers?.sync(entries);if(mode==='walk'&&entries.length)dirty=true;}catch(error){failCampusMultiplayer(error);}}});
  campusMultiplayer.start();
 }catch(error){failCampusMultiplayer(error);}
}
function updateCampusMultiplayer(time,dt){
 if(!campusMultiplayer||!campusRemotePlayers)return;
 try{
  const state=localCampusMultiplayerState();campusMultiplayer.tick(time,state);
  campusRemotePlayers.setEnabled(mode==='walk'&&!document.hidden);
  campusRemotePlayers.setSelf(multiplayerStatus?.state==='online'?{nick:multiplayerStatus.nick,p:state.p,riding}:null);
  campusRemotePlayers.update(dt,time/1000);
 }catch(error){failCampusMultiplayer(error);}
}
function renderCampusAvatar(){
 try{realAvatar?.render(renderer);}catch(error){
  if(!campusRemotePlayers)throw error;
  // Remove only optional peer roots and retry once. A genuine local renderer
  // error still propagates through the existing avatar failure path.
  failCampusMultiplayer(error);realAvatar?.render(renderer);
 }
}
