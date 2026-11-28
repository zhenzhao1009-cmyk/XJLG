/* One physical exterior-only surface, rendered on the existing raw WebGL
 * context before the city horizon and campus. No terrain/nav/fit/shadow edits.
 * The exact approved navigation footprint, including gate aprons, is a hole.
 * Generic display-estimated streetscape, never a surveyed Aksu city model. */
const vs=`attribute vec4 aGround;uniform mat4 uVP;varying highp vec3 vWorld;varying mediump float vKind;
void main(){vWorld=aGround.xyz;vKind=aGround.w;gl_Position=uVP*vec4(aGround.xyz,1.0);}`;
const fs=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying highp vec3 vWorld;varying mediump float vKind;uniform vec3 uEye;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
 float d=length(vWorld.xz-uEye.xz);vec2 p=vWorld.xz;
 vec3 color=vec3(.48,.51,.40);
 if(vKind>.5&&vKind<1.5){
  color=vec3(.58,.59,.53);
  // Quiet 2m slab joints only nearby, fading before subpixel aliasing.
  vec2 tile=fract(p*.5);float joint=1.0-smoothstep(.007,.018,min(min(tile.x,tile.y),min(1.0-tile.x,1.0-tile.y)));
  color-=joint*.035*(1.0-smoothstep(18.0,38.0,d));
 }else if(vKind>1.5&&vKind<2.5){color=vec3(.35,.37,.36);}
 else if(vKind>2.5){color=vec3(.40,.47,.33);}
 float broad=noise(p*.008)*.65+noise(p*.029)*.35;
 color+=(broad-.5)*(vKind<.5?.065:.025);
 // Low-frequency ground stays visible nearby; only distance transitions to
 // the unchanged sky/city base. This is not a screen-space cover or stretched
 // city image, and the actual ground geometry writes ordinary scene depth.
 float haze=1.0-exp(-max(0.0,d-110.0)/1100.0);
 color=mix(color,vec3(.73,.79,.84),haze*.70);
 gl_FragColor=vec4(color,1.0);
}`;
const digest=async buffer=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');
function compile(gl,type,source){const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const error=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error('Exterior ground shader: '+error);}return shader;}
export class ExteriorGroundRenderer{
 constructor(raw){this.raw=raw;this.gl=raw.gl;this.loaded=false;this.disposed=false;this.status='idle';this.stats={drawCallsPerFrame:0,triangles:0,gpuBufferBytes:0};}
 async load(url,{expectedSHA256,navigationBoundary,fetchImpl=fetch}={}){
  if(this.loaded||this.disposed)return this.loaded;this.status='loading';
  try{
   const response=await fetchImpl(url);if(!response.ok)throw Error('Exterior ground unavailable ('+response.status+')');const bytes=await response.arrayBuffer();
   if(!/^[a-f0-9]{64}$/.test(expectedSHA256||'')||await digest(bytes)!==expectedSHA256)throw Error('Exterior ground checksum mismatch');
   const data=JSON.parse(new TextDecoder().decode(bytes));
   if(data.schema!=='xjit.exterior-ground.v1'||data.stride!==4||data.surfaceY!==-.025||data.navigationChanges!==false||data.surveyed!==false||data.vertexCount!==data.vertices?.length/4||data.vertexCount%3||data.vertexCount>3000||JSON.stringify(data.navigationBoundary)!==JSON.stringify(navigationBoundary)||data.vertices.some((v,i)=>!Number.isFinite(v)||(i%4===1&&v!==-.025)||(i%4===3&&(!Number.isInteger(v)||v<0||v>3))))throw Error('Exterior ground footprint validation failed');
   if(this.disposed)return false;const gl=this.gl;let a,b;
   try{
    a=compile(gl,gl.VERTEX_SHADER,vs);b=compile(gl,gl.FRAGMENT_SHADER,fs);this.program=gl.createProgram();gl.attachShader(this.program,a);gl.attachShader(this.program,b);gl.bindAttribLocation(this.program,0,'aGround');gl.linkProgram(this.program);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error('Exterior ground program: '+gl.getProgramInfoLog(this.program));
    this.uVP=gl.getUniformLocation(this.program,'uVP');this.uEye=gl.getUniformLocation(this.program,'uEye');this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);const vertices=new Float32Array(data.vertices);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);this.vertexCount=data.vertexCount;
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Exterior ground GPU allocation failed');
    this.stats={drawCallsPerFrame:1,triangles:data.vertexCount/3,gpuBufferBytes:vertices.byteLength,transferBytes:bytes.byteLength,geometrySHA256:expectedSHA256};this.loaded=true;this.status='ready';return true;
   }finally{if(a)gl.deleteShader(a);if(b)gl.deleteShader(b);this.raw.resetRawState();}
  }catch(error){this.error=error instanceof Error?error.message:String(error);this.dispose();this.status='unavailable';return false;}
 }
 render(raw=this.raw){
  const gl=this.gl;if(!this.loaded||this.disposed||gl.isContextLost())return false;
  try{raw.resetRawState();gl.disable(gl.BLEND);gl.useProgram(this.program);gl.uniformMatrix4fv(this.uVP,false,raw.vp);gl.uniform3fv(this.uEye,raw.eye);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);gl.drawArrays(gl.TRIANGLES,0,this.vertexCount);return true;}finally{raw.resetRawState();}
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.loaded=false;this.status='disposed';if(this.buffer)this.gl.deleteBuffer(this.buffer);if(this.program)this.gl.deleteProgram(this.program);this.buffer=this.program=null;}
}
