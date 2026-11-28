import {blocked, inPolygon} from './navigation.js?v=20261015-g22-r4';

// All map coordinates are GLB world X/Z metres. North is -Z; no second
// site-to-world rotation, approximate road centre-lines, or external imagery.
const PALETTE = {outside:'#162622', ground:'#46594a', lawn:'#3d5943', road:'#c3c8ba', paving:'#a9b0a1', sport:'#78806a', water:'#294e5c', building:'#263530', edge:'#8b9b87', boundary:'#b7c5ac'};
const finitePair = p => p && Number.isFinite(p[0]) && Number.isFinite(p[1]);
function normalizedNav(nav = {}) {
  return {...nav, boundary:nav.navigationBoundary || nav.boundary || [], obstacles:nav.obstacles || nav.buildingPolygons || [], water:nav.water || nav.waterCollisionPolygons || nav.waterPolygons || []};
}
export function isSafeMapPosition(x,z,nav,radius=.9) {
  if (!nav || !Number.isFinite(x) || !Number.isFinite(z)) return false;
  const n=normalizedNav(nav);
  if (!n.boundary.length || blocked(x,z,n,radius)) return false;
  // blocked() tests the centre at the boundary. Keep the entire body inside it.
  for(let i=0;i<12;i++) {
    const angle=i*Math.PI/6, px=x+Math.cos(angle)*radius, pz=z+Math.sin(angle)*radius;
    if (!n.boundary.some(p=>inPolygon(px,pz,p))) return false;
  }
  return true;
}
export function getMapBounds(nav,renderer) {
  const n=normalizedNav(nav), b={minX:Infinity,minZ:Infinity,maxX:-Infinity,maxZ:-Infinity};
  const add=(x,z)=>{if(Number.isFinite(x)&&Number.isFinite(z)){b.minX=Math.min(b.minX,x);b.minZ=Math.min(b.minZ,z);b.maxX=Math.max(b.maxX,x);b.maxZ=Math.max(b.maxZ,z);}};
  for(const polygon of n.boundary) for(const ring of polygon) for(const p of ring) if(finitePair(p)) add(p[0],p[1]);
  for(const obstacle of n.obstacles) for(const polygon of obstacle.polygons||[]) for(const ring of polygon) for(const p of ring) if(finitePair(p)) add(p[0],p[1]);
  if(!Number.isFinite(b.minX)) {
    add(renderer?.bounds?.min?.[0],renderer?.bounds?.min?.[2]);
    add(renderer?.bounds?.max?.[0],renderer?.bounds?.max?.[2]);
  }
  if(!Number.isFinite(b.minX)) return null;
  const padding=24;
  return {minX:b.minX-padding,minZ:b.minZ-padding,maxX:b.maxX+padding,maxZ:b.maxZ+padding};
}
export function makeMapTransform(bounds,width,height,padding=0) {
  const scale=Math.min((width-2*padding)/Math.max(1,bounds.maxX-bounds.minX),(height-2*padding)/Math.max(1,bounds.maxZ-bounds.minZ));
  const x0=(width-(bounds.maxX-bounds.minX)*scale)/2-bounds.minX*scale;
  const z0=(height-(bounds.maxZ-bounds.minZ)*scale)/2-bounds.minZ*scale;
  return {scale,x0,z0,worldToMap:(x,z)=>[x0+x*scale,z0+z*scale],mapToWorld:(x,y)=>[(x-x0)/scale,(y-z0)/scale]};
}
function polygonPath(ctx,polygon,t) {
  for(const ring of polygon) {
    if(!ring.length)continue;
    const start=t.worldToMap(ring[0][0],ring[0][1]);ctx.moveTo(...start);
    for(let i=1;i<ring.length;i++)ctx.lineTo(...t.worldToMap(ring[i][0],ring[i][1]));
    ctx.closePath();
  }
}
function fillPolygons(ctx,polygons,t,fill,stroke=null,width=1) {
  ctx.fillStyle=fill;ctx.strokeStyle=stroke||fill;ctx.lineWidth=width;
  for(const polygon of polygons||[]) {ctx.beginPath();polygonPath(ctx,polygon,t);ctx.fill('evenodd');if(stroke)ctx.stroke();}
}
function meshMapColor(mesh) {
  // Use the renderer's road classification for the same world footprints.
  const name=(mesh.name||'').toLowerCase();
  if(mesh.roadSurface==='asphalt'||name==='road')return PALETTE.road;
  if(mesh.roadSurface==='paving'||mesh.roadSurface==='aggregate'||name==='paving'||name==='approach')return PALETTE.paving;
  if(name==='lawn'||name==='turf')return PALETTE.lawn;
  if(name==='track'||name==='track-edging')return PALETTE.sport;
  if(/^(running track|pitch|badminton display surface|basketball display surface|volleyball display surface|court lines)$/.test(name))return PALETTE.sport;
  return null;
}
function createBaseMap(nav,renderer,bounds) {
  const width=1536, height=Math.max(1,Math.round(width*(bounds.maxZ-bounds.minZ)/(bounds.maxX-bounds.minX)));
  const image=document.createElement('canvas');image.width=width;image.height=height;
  const ctx=image.getContext('2d'),t=makeMapTransform(bounds,width,height),n=normalizedNav(nav);
  ctx.fillStyle=PALETTE.outside;ctx.fillRect(0,0,width,height);
  fillPolygons(ctx,n.boundary,t,PALETTE.ground);
  ctx.save();ctx.beginPath();for(const polygon of n.boundary)polygonPath(ctx,polygon,t);ctx.clip('evenodd');
  for(const mesh of renderer?.meshes||[]) {
    const color=meshMapColor(mesh),p=mesh.fitPositions,indices=mesh.indexData;
    // The PBR replacement hides these raw meshes but uses the same footprint.
    const asphaltFallback=mesh.layer==='ground24-texture-fallback-asphalt';
    if(!color||!p||mesh.count===0||renderer.hidden?.has(mesh.category)||
       (!asphaltFallback&&renderer.hiddenLayers?.has(mesh.layer)))continue;
    const count=indices?indices.length:p.length/3;ctx.fillStyle=color;ctx.beginPath();
    for(let i=0;i+2<count;i+=3) {
      const a=(indices?indices[i]:i)*3,b=(indices?indices[i+1]:i+1)*3,c=(indices?indices[i+2]:i+2)*3;
      // Drop vertical side faces. Preserve only actual projected triangles.
      const area=(p[b]-p[a])*(p[c+2]-p[a+2])-(p[b+2]-p[a+2])*(p[c]-p[a]);
      if(Math.abs(area)<.001)continue;
      // Consistent winding keeps the top and bottom of a slab from cancelling.
      const first=area>0?b:c,last=area>0?c:b;
      ctx.moveTo(...t.worldToMap(p[a],p[a+2]));ctx.lineTo(...t.worldToMap(p[first],p[first+2]));ctx.lineTo(...t.worldToMap(p[last],p[last+2]));ctx.closePath();
    }
    ctx.fill();
  }
  fillPolygons(ctx,n.water,t,PALETTE.water);
  for(const crossing of nav.walkableCrossings||[])fillPolygons(ctx,crossing.polygons,t,PALETTE.paving);
  for(const obstacle of n.obstacles)fillPolygons(ctx,obstacle.polygons,t,obstacle.category==='restricted-landscape-enclosure'?'rgba(0,0,0,0)':PALETTE.building,PALETTE.edge,.85);
  ctx.restore();
  ctx.strokeStyle=PALETTE.boundary;ctx.lineWidth=1.3;ctx.setLineDash([5,5]);ctx.beginPath();for(const p of n.boundary)polygonPath(ctx,p,t);ctx.stroke();
  return {image,bounds};
}

function createElement(tag,className,text) {const el=document.createElement(tag);if(className)el.className=className;if(text)el.textContent=text;return el;}
function editableTarget(target) {return target instanceof Element&&!!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');}

/**
 * createGameHUD({app,canvas,getRenderer,getNav,getState,teleport,look,
 *                clearInput,requestRender,notify,captureMap})
 * getState(): {loaded,mode,position:[x,y,z],yaw,riding}
 * captureMap(bounds): resolves to a rendered image and its actual X/Z extent.
 * teleport(position,target,label): apply ground height and reset camera; false
 * means rejected. This module never mutates scene/camera/actor coordinates.
 * Call update() from the render loop, or rely on the 10 Hz fallback.
 */
export function createGameHUD({app,canvas,getRenderer=()=>null,getNav=()=>null,getState=()=>({}),teleport,look,clearInput=()=>{},requestRender=()=>{},notify=()=>{},resolvePosition=null,captureMap=null}) {
  if(!app||!canvas||typeof teleport!=='function')throw new TypeError('createGameHUD needs app, canvas and teleport().');
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./game-hud.css?v=20261128-unbranded',import.meta.url).href;css.dataset.gameHud='true';document.head.append(css);
  app.classList.add('game-ui');
  const listeners=[],moved=[],mutations=[];
  const on=(target,type,fn,options)=>{target.addEventListener(type,fn,options);listeners.push(()=>target.removeEventListener(type,fn,options));};
  const saveText=(el,text)=>{if(!el)return;mutations.push(()=>el.textContent=text);};
  const hud=createElement('div','game-hud');hud.setAttribute('aria-label','校园游览控制');
  const tools=createElement('div','game-tools');tools.setAttribute('role','group');tools.setAttribute('aria-label','画质、全屏与帮助');
  for(const id of ['quality','fullscreen','help']) {
    const el=document.getElementById(id);if(!el)continue;
    moved.push({el,parent:el.parentNode,next:el.nextSibling});tools.append(el);
    if(id==='help'){saveText(el,el.textContent);el.textContent='?';el.title='操作指南';el.setAttribute('aria-label','操作指南');}
  }
  const miniButton=createElement('button','game-minimap');miniButton.type='button';miniButton.setAttribute('aria-label','展开校园地图，可点击空地传送');miniButton.setAttribute('aria-haspopup','dialog');miniButton.setAttribute('aria-expanded','false');
  const mini=createElement('canvas','game-minimap-canvas');mini.setAttribute('aria-hidden','true');
  const miniNorth=createElement('span','game-map-north','N');miniNorth.setAttribute('aria-hidden','true');
  const miniHint=createElement('span','game-minimap-caption','校园地图');
  const miniKey=createElement('span','game-map-key','TAB');miniKey.setAttribute('aria-hidden','true');
  miniButton.append(mini,miniNorth,miniHint,miniKey);
  const hint=createElement('div','game-controls-hint');hint.setAttribute('aria-live','polite');
  hud.append(tools,miniButton,hint);app.append(hud);
  const dialog=createElement('dialog','game-map-dialog');dialog.id='game-map-dialog';dialog.setAttribute('aria-labelledby','game-map-title');
  const panel=createElement('div','game-map-panel'),heading=createElement('div','game-map-heading');
  const title=createElement('h2',null,'校园地图');title.id='game-map-title';
  const closeButton=createElement('button','game-map-close','×');closeButton.type='button';closeButton.setAttribute('aria-label','关闭地图，返回游览');
  heading.append(title,closeButton);
  const map=createElement('canvas','game-overview-canvas');map.setAttribute('aria-label','北向上的校园鸟瞰地图，点击室外空地传送');map.setAttribute('role','img');
  const status=createElement('p','game-map-status','点击道路或室外空地传送');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const foot=createElement('div','game-map-footer');foot.append(status,createElement('span','game-map-exit','Tab / Esc 返回'));
  panel.append(heading,map,foot);dialog.append(panel);app.append(dialog);
  // Keep instructions accurate without rewriting the base HTML.
  const helpParagraph=document.querySelector('#info-dialog .note-grid section:first-child p');
  if(helpParagraph){const old=helpParagraph.innerHTML;mutations.push(()=>helpParagraph.innerHTML=old);helpParagraph.textContent='电脑：点击场景后鼠标控制视角，WASD / 方向键移动，E 上下车、按住 Shift 加速，Esc 释放鼠标，Tab 展开校园地图。地图内点击道路或空地可安全传送。手机：左下摇杆移动，在场景空白处拖动环视，点右上小地图展开后点选传送。右下可切换骑行与加速。';}
  const coarse=window.matchMedia('(pointer: coarse)');
  const syncPointerType=()=>{app.classList.toggle('game-touch',coarse.matches);miniKey.textContent=coarse.matches?'↗':'TAB';};syncPointerType();
  if(coarse.addEventListener)on(coarse,'change',syncPointerType);
  let destroyed=false,base=null,baseNav=null,baseRenderer=null,lastUpdate=-Infinity,largeTransform=null,invalidPoint=null,previousFocus=null,lockPending=false,lockUnsupported=false,lockNotified=false,lastHint='',lastMode=null;
  const state=()=>getState()||{};
  const isLoaded=()=>!!state().loaded;
  let aerialMap,mapRequest,mapRevision=0,captureRevision=-1;
  const largeLabelHits=[];
  function requestAerialMap(){
    if(!captureMap||mapRequest||captureRevision===mapRevision)return;
    const revision=mapRevision;
    captureRevision=revision;
    mapRequest=captureMap(base.bounds).then(next=>{
      if(!destroyed&&next&&revision===mapRevision){aerialMap=next;update(true);}
    }).catch(error=>console.warn('Rendered campus map unavailable',error)).finally(()=>{mapRequest=null;});
  }
  const anotherDialog=()=>Array.from(document.querySelectorAll('dialog[open]')).some(d=>d!==dialog);
  function releasePointer(){if(document.pointerLockElement===canvas)document.exitPointerLock?.();}
  function setHint(text){if(lastHint!==text){hint.textContent=text;lastHint=text;}}
  function requestPointer() {
    if(lockPending||document.pointerLockElement===canvas||!isLoaded()||state().mode!=='walk'||dialog.open||anotherDialog())return;
    if(typeof canvas.requestPointerLock!=='function'){lockUnsupported=true;update(true);return;}
    lockPending=true;
    const failed=()=>{lockPending=false;lockUnsupported=true;clearInput();if(!lockNotified){notify('浏览器未进入鼠标控制，可按住鼠标拖动环视。');lockNotified=true;}update(true);};
    try {const promise=canvas.requestPointerLock();if(promise?.then)promise.then(()=>{lockPending=false;},failed);else lockPending=false;}catch{failed();}
  }
  function buildMapIfNeeded() {
    const nav=getNav(),renderer=getRenderer();if(!isLoaded()||!nav)return false;
    if(!base||baseNav!==nav||baseRenderer!==renderer){const bounds=getMapBounds(nav,renderer);if(!bounds)return false;base=createBaseMap(nav,renderer,bounds);baseNav=nav;baseRenderer=renderer;}
    return true;
  }
  function sizedContext(target) {
    const {width:w,height:h}=target.getBoundingClientRect();if(w<1||h<1)return null;
    const dpr=Math.min(2,window.devicePixelRatio||1),pw=Math.round(w*dpr),ph=Math.round(h*dpr);
    if(target.width!==pw||target.height!==ph){target.width=pw;target.height=ph;}
    const ctx=target.getContext('2d');ctx.setTransform(pw/w,0,0,ph/h,0,0);ctx.clearRect(0,0,w,h);return {ctx,w,h};
  }
  function drawPlayer(ctx,t,current,large) {
    if(!current.position)return;
    const [x,y]=t.worldToMap(current.position[0],current.position[2]),r=large?7:6;
    ctx.save();ctx.translate(x,y);ctx.rotate(current.yaw||0);
    ctx.fillStyle='#ffffff18';ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,large?27:36,-Math.PI/2-.46,-Math.PI/2+.46);ctx.closePath();ctx.fill();
    ctx.shadowColor='#0008';ctx.shadowBlur=4;ctx.fillStyle='#fff';ctx.strokeStyle='#183228';ctx.lineWidth=1.8;
    ctx.beginPath();ctx.moveTo(0,-r-3);ctx.lineTo(r,r);ctx.lineTo(0,r*.42);ctx.lineTo(-r,r);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
  function draw(target,large=false) {
    const view=sizedContext(target);
    if(!view||!base){if(large)largeTransform=null;return;}
    const {ctx,w,h}=view,current=state();
    let bounds=base.bounds;
    if(!large&&current.mode==='walk'&&current.position){const halfX=235,halfZ=halfX*h/w;bounds={minX:current.position[0]-halfX,minZ:current.position[2]-halfZ,maxX:current.position[0]+halfX,maxZ:current.position[2]+halfZ};}
    const t=makeMapTransform(bounds,w,h,large?16:0);if(large){largeTransform=t;largeLabelHits.length=0;target.dataset.source=aerialMap?'3d':'schematic';}
    ctx.fillStyle=PALETTE.outside;ctx.fillRect(0,0,w,h);
    const background=(large&&aerialMap)||base;
    const {minX,minZ,maxX,maxZ}=background.bounds;
    const [x0,y0]=t.worldToMap(minX,minZ),[x1,y1]=t.worldToMap(maxX,maxZ);
    ctx.drawImage(background.image,x0,y0,x1-x0,y1-y0);
    const landmarks=getNav()?.landmarks||[],occupied=[];
    for(const place of landmarks) {
      const p=place.position;if(!p)continue;const [x,y]=t.worldToMap(p[0],p[2]);if(x<6||y<6||x>w-6||y>h-6)continue;
      ctx.beginPath();ctx.arc(x,y,large?3.3:2,0,Math.PI*2);ctx.fillStyle='#efd59a';ctx.fill();
      if(large){const text=place.name.replace('南门出发','南门').replace('图书馆南侧荷花池','荷花池');ctx.font='11px system-ui, sans-serif';const tw=ctx.measureText(text).width;const tx=Math.min(w-tw-8,x+8),ty=y-7;const box=[tx,ty-12,tw+8,17];if(occupied.some(b=>box[0]<b[0]+b[2]&&box[0]+box[2]>b[0]&&box[1]<b[1]+b[3]&&box[1]+box[3]>b[1]))continue;occupied.push(box);largeLabelHits.push({place,box:[box[0]-3,box[1],box[2],box[3]]});ctx.fillStyle='#162622db';ctx.fillRect(box[0]-3,box[1],box[2],box[3]);ctx.fillStyle='#e9edde';ctx.fillText(text,tx,ty);}
    }
    drawPlayer(ctx,t,current,large);
    if(large){ctx.fillStyle='#e4eadf';ctx.font='600 12px system-ui, sans-serif';ctx.fillText('N ↑',18,25);const metres=100,bar=metres*t.scale;ctx.strokeStyle='#e4eadf';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(20,h-24);ctx.lineTo(20+bar,h-24);ctx.stroke();ctx.font='10px system-ui, sans-serif';ctx.fillText('100 m',20,h-32);if(invalidPoint){const [x,y]=t.worldToMap(...invalidPoint);ctx.strokeStyle='#f0a790';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,9,0,Math.PI*2);ctx.moveTo(x-6,y-6);ctx.lineTo(x+6,y+6);ctx.stroke();}}
  }
  function update(force=false) {
    if(destroyed)return;const now=performance.now();if(!force&&now-lastUpdate<50)return;lastUpdate=now;
    const current=state();hud.hidden=!current.loaded;
    if(current.mode!==lastMode){if(current.mode!=='walk')releasePointer();lastMode=current.mode;}
    const locked=document.pointerLockElement===canvas;app.classList.toggle('game-pointer-locked',locked);
    if(current.mode==='walk')setHint(coarse.matches?'拖动场景环视 · 点小地图传送':locked?'WASD 移动 · E 上下车 · Shift 加速 · Tab 地图 · Esc 释放':lockUnsupported?'WASD 移动 · E 上下车 · Shift 加速 · 拖动环视 · Tab 地图':'点击场景控制视角 · WASD 移动 · E 上下车 · Shift 加速 · Tab 地图');
    else setHint(coarse.matches?'拖动旋转 · 双指缩放 · 点地图传送':'拖动旋转 · 滚轮缩放 · Tab 地图');
    if(!document.hidden&&buildMapIfNeeded()){
      draw(mini);
      if(dialog.open){requestAerialMap();draw(map,true);}
    }
    if(!current.loaded&&dialog.open)closeMap();
  }
  function openMap() {
    if(destroyed||!isLoaded()||dialog.open||anotherDialog())return;
    clearInput();releasePointer();previousFocus=document.activeElement;invalidPoint=null;
    status.textContent='点击道路或室外空地传送';status.classList.remove('is-invalid');
    dialog.showModal();app.classList.add('game-map-open');miniButton.setAttribute('aria-expanded','true');
    update(true);
  }
  function closeMap() {
    if(!dialog.open)return;dialog.close();app.classList.remove('game-map-open');miniButton.setAttribute('aria-expanded','false');clearInput();invalidPoint=null;
    (previousFocus instanceof HTMLElement&&previousFocus.isConnected?previousFocus:canvas).focus({preventScroll:true});requestRender();update(true);
  }
  on(miniButton,'click',openMap);on(closeButton,'click',closeMap);
  on(dialog,'cancel',e=>{e.preventDefault();closeMap();});
  on(dialog,'click',e=>{if(e.target===dialog){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeMap();}});
  on(map,'click',e=>{
    if(!isLoaded()||!dialog.open||!buildMapIfNeeded())return;
    // Use the current layout when a click follows a resize or a nav update.
    draw(map,true);
    if(!largeTransform)return;
    const rect=map.getBoundingClientRect(),mx=e.clientX-rect.left,my=e.clientY-rect.top;
    let [x,z]=largeTransform.mapToWorld(mx,my);
    let place=largeLabelHits.find(({box:[left,top,width,height]})=>mx>=left&&mx<=left+width&&my>=top&&my<=top+height)?.place;
    let nearest=12;
    if(!place)for(const p of getNav()?.landmarks||[]){
      if(!p.position)continue;
      const [px,py]=largeTransform.worldToMap(p.position[0],p.position[2]),distance=Math.hypot(mx-px,my-py);
      if(distance<nearest){nearest=distance;place=p;}
    }
    if(place){x=place.position[0];z=place.position[2];}
    const current=state(),radius=current.riding?1.3:.9,resolved=resolvePosition?.([x,1.75,z],radius);
    const redirected=resolved?.redirected===true;
    if(redirected){x=resolved.position[0];z=resolved.position[2];place=null;}
    if(!isSafeMapPosition(x,z,getNav(),radius)){invalidPoint=[x,z];status.textContent='这里不能落脚，请点道路或室外空地';status.classList.add('is-invalid');draw(map,true);return;}
    const yaw=current.yaw||0,position=[x,1.75,z],target=place?.target||[x+Math.sin(yaw)*20,1.75,z-Math.cos(yaw)*20];
    clearInput();const accepted=teleport(position,target,place?.name||'地图传送',place);
    if(accepted===false){status.textContent='这里暂时不能落脚，请换一个位置';status.classList.add('is-invalid');return;}
    closeMap();notify(redirected?'荷花池与草坪为禁入区，已移到最近的安全道路观景点。':place?`已到达${place.name}附近`:'已传送到室外空地');
  });
  // Capture only the scene's mouse gesture. UI taps and touch dragging never
  // request pointer lock; existing mobile canvas + joystick handlers survive.
  on(canvas,'pointerdown',e=>{
    if(e.pointerType!=='mouse'||e.button!==0||!isLoaded()||state().mode!=='walk'||dialog.open||anotherDialog()||lockUnsupported)return;
    e.preventDefault();e.stopImmediatePropagation();canvas.focus({preventScroll:true});requestPointer();
  },true);
  on(document,'mousemove',e=>{if(document.pointerLockElement===canvas&&state().mode==='walk'&&!dialog.open&&!anotherDialog()){e.preventDefault();e.stopImmediatePropagation();look?.(e.movementX||0,e.movementY||0);}},true);
  on(document,'pointerlockchange',()=>{lockPending=false;clearInput();update(true);});
  on(document,'pointerlockerror',()=>{lockPending=false;lockUnsupported=true;clearInput();if(!lockNotified){notify('浏览器未进入鼠标控制，可按住鼠标拖动环视。');lockNotified=true;}update(true);});
  on(document,'keydown',e=>{
    if(editableTarget(e.target)||anotherDialog())return;
    if(dialog.open&&['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift','r'].includes(e.key.toLowerCase())){e.preventDefault();e.stopImmediatePropagation();return;}
    if(e.key==='Tab'&&isLoaded()){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat){if(dialog.open)closeMap();else openMap();}}
    else if(e.key==='Escape'&&dialog.open){e.preventDefault();e.stopImmediatePropagation();closeMap();}
    else if(e.key==='Escape'){releasePointer();clearInput();}
  },true);
  on(window,'blur',()=>{clearInput();releasePointer();});
  on(document,'visibilitychange',()=>{if(document.hidden){clearInput();releasePointer();}else update(true);});
  on(window,'resize',()=>update(true));
  // Help and other native dialogs must also release mouse control and movement.
  const observer=new MutationObserver(()=>{if(anotherDialog()){clearInput();releasePointer();}});
  observer.observe(app,{subtree:true,attributes:true,attributeFilter:['open']});
  const timer=setInterval(()=>update(),100);on(css,'load',()=>update(true));update(true);
  return {update,openMap,closeMap,releasePointer,invalidateMap(){base=null;mapRevision++;},destroy(){if(destroyed)return;closeMap();releasePointer();destroyed=true;clearInterval(timer);observer.disconnect();for(const off of listeners)off();for(const {el,parent,next} of moved)parent.insertBefore(el,next?.parentNode===parent?next:null);for(const restore of mutations)restore();hud.remove();dialog.remove();css.remove();app.classList.remove('game-ui','game-touch','game-pointer-locked','game-map-open');}};
}
