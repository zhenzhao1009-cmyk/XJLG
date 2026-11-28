import {CombatSequenceState,isLockedSceneAttack,isButtonTap} from './combat-sequence.js?v=20261015-r37-combat';

/** Installs controls only. Call update(timestamp) from the app's existing RAF.
 * getDriver returns the authored-animation adapter, normally realAvatar.combat.
 * No mesh, joint, animation mixer, camera or world position is modified here. */
export function installCampusCombatInput({app,canvas,getState,getDriver,requestRender=()=>{},onError=error=>console.warn('Combat input unavailable',error)}={}){
 const document=app.ownerDocument,window=document.defaultView,listeners=[];
 const on=(target,type,fn,options)=>{target.addEventListener(type,fn,options);listeners.push(()=>target.removeEventListener(type,fn,options));};
 const machine=new CombatSequenceState({onError});
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./combat-controls.css?v=20261015-r37-combat',import.meta.url).href;document.head.append(css);
 const button=document.createElement('button');button.id='combat-attack';button.type='button';button.className='combat-action';button.hidden=true;
 button.setAttribute('aria-label','出拳，连续点按连招');button.title='出拳';
 // Original single-color fist icon. It carries no combo counter or progress UI.
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 48 48');svg.setAttribute('aria-hidden','true');
 const outline=document.createElementNS(svg.namespaceURI,'path');outline.setAttribute('d','M13 24V13a3 3 0 0 1 6 0v7-11a3 3 0 0 1 6 0v11-10a3 3 0 0 1 6 0v11-7a3 3 0 0 1 6 0v13c0 4-2 7-5 10v5H18v-6c-3-2-6-5-8-8l-3-5a3 3 0 0 1 5-3l5 6h9');
 const folds=document.createElementNS(svg.namespaceURI,'path');folds.setAttribute('d','M19 20v5m6-5v5m6-4v5M18 36h14');svg.append(outline,folds);button.append(svg);
 (app.querySelector('.walk-hud')||app).append(button);
 let destroyed=false,buttonPress=null,lastEnabled=false,lastReady=false;
 function context(){const state=getState?.()||{};return {...state,enabled:!!state.loaded&&state.mode==='walk'&&!state.riding&&!document.hidden&&!document.querySelector('dialog[open]')};}
 function syncDriver(){machine.setDriver(getDriver?.()||null);}
 function canAttack(){return context().enabled&&machine.ready();}
 function press(){syncDriver();const result=machine.press(window.performance.now(),{enabled:context().enabled});if(result.accepted)requestRender();return result;}
 function clearPress(){buttonPress=null;button.classList.remove('is-pressed');}
 function cancel(reason='cancelled'){clearPress();machine.cancel(reason);requestRender();}
 function update(at=window.performance.now()){
  if(destroyed)return;
  syncDriver();const state=context(),ready=machine.ready(),enabled=state.enabled&&ready;
  machine.update(at,{enabled:state.enabled});
  const coarse=app.classList.contains('game-touch');
  button.hidden=!enabled||!coarse;button.disabled=!enabled;
  if(lastReady!==ready){app.classList.toggle('combat-control-ready',ready);lastReady=ready;}
  if(lastEnabled!==enabled){if(!enabled)clearPress();lastEnabled=enabled;}
 }
 // The HUD's canvas capture handler stops propagation. Document capture sees
 // an already-locked click first, while an initial capture click is ignored.
 on(document,'pointerdown',event=>{
  syncDriver();
  if(!isLockedSceneAttack(event,{canvas,pointerLockElement:document.pointerLockElement,enabled:canAttack()}))return;
  event.preventDefault();event.stopPropagation();press();
 },true);
 on(button,'pointerdown',event=>{
  if(buttonPress||event.button!==0||!canAttack())return;
  event.preventDefault();event.stopPropagation();
  // Do not require isPrimary: the other thumb can be holding the joystick.
  buttonPress={id:event.pointerId,x:event.clientX,y:event.clientY,at:window.performance.now(),dragged:false};
  button.classList.add('is-pressed');button.setPointerCapture?.(event.pointerId);
 });
 on(button,'pointermove',event=>{if(buttonPress?.id===event.pointerId&&Math.hypot(event.clientX-buttonPress.x,event.clientY-buttonPress.y)>14)buttonPress.dragged=true;});
 const finish=event=>{
  if(buttonPress?.id!==event.pointerId)return;
  event.preventDefault();event.stopPropagation();const tap=isButtonTap(buttonPress,event,window.performance.now());clearPress();
  if(tap)press();
 };
 for(const event of ['pointerup','pointercancel','lostpointercapture'])on(button,event,finish);
 // Pointer interactions already resolve once on pointerup. Only keyboard/AT
 // activation has detail=0; prevent the subsequent native click duplicating it.
 on(button,'click',event=>{event.preventDefault();event.stopPropagation();if(event.detail===0&&canAttack())press();});
 on(button,'contextmenu',event=>event.preventDefault());
 on(document,'pointerlockchange',()=>{if(document.pointerLockElement!==canvas)cancel('pointer-unlocked');});
 on(window,'blur',()=>cancel('window-blur'));
 on(document,'visibilitychange',()=>{if(document.hidden)cancel('document-hidden');});
 update();
 function movementBlocked(){try{return machine.ready()&&machine.status().active===true;}catch(error){machine.fail(error);return false;}}
 return {update,cancel,press,button,machine,movementBlocked,destroy(){if(destroyed)return;destroyed=true;cancel('destroyed');for(const off of listeners)off();button.remove();css.remove();app.classList.remove('combat-control-ready');}};
}
