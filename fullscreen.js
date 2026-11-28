// Never promise a native fullscreen mode that the current browser does not expose.
export function createFullscreenController({app,button,status,notify,onResize=()=>{},documentRef=document,screenRef=screen,timeoutMs=1800}){
 let immersive=false,hadNative=false,pending=false;
 const nativeElement=()=>documentRef.fullscreenElement||documentRef.webkitFullscreenElement;
 function paint(value){immersive=value;app.classList.toggle('immersive',value);button.setAttribute('aria-pressed',String(value));button.setAttribute('aria-label',value?'退出沉浸模式':'进入沉浸模式或全屏');button.title=value?'退出沉浸':'沉浸 / 全屏';button.textContent=value?'↙':'⛶';status.hidden=!value;onResize();}
 function explain(message){status.textContent=message;notify(message);}
 async function bounded(action){let timer;try{return await Promise.race([Promise.resolve().then(action),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('fullscreen-timeout')),timeoutMs);})]);}finally{clearTimeout(timer);}}
 async function toggle(){if(pending)return;if(immersive||nativeElement()){paint(false);if(nativeElement()){const exit=documentRef.exitFullscreen||documentRef.webkitExitFullscreen;if(exit){pending=true;try{await bounded(()=>exit.call(documentRef));}catch{}finally{pending=false;}}}return;}
  paint(true);explain('已进入沉浸布局，右上角可退出。');
  const request=app.requestFullscreen||app.webkitRequestFullscreen;
  if(!request||documentRef.fullscreenEnabled===false){explain('已进入沉浸布局。此浏览器不支持网页全屏；iPhone 可通过“分享 → 添加到主屏幕”打开独立窗口。');return;}
  pending=true;try{await bounded(()=>request.call(app));if(nativeElement()){hadNative=true;explain('已进入浏览器全屏。');try{Promise.resolve(screenRef.orientation?.lock?.('landscape')).catch(()=>{});}catch{}}else explain('沉浸布局已开启。浏览器未进入原生全屏，请手动横屏。');}catch{explain('沉浸布局已开启；浏览器不允许原生全屏。iPhone 可添加到主屏幕后打开。');}finally{pending=false;onResize();}
 }
 function change(){if(nativeElement()){hadNative=true;paint(true);status.textContent='浏览器全屏 · 右上角退出';}else if(hadNative){hadNative=false;paint(false);}}
 documentRef.addEventListener?.('fullscreenchange',change);documentRef.addEventListener?.('webkitfullscreenchange',change);
 return {toggle,get immersive(){return immersive;}};
}
