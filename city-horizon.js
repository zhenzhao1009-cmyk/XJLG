/* Optional, one-draw distant city artwork. Draw AFTER sky, BEFORE campus meshes.
 * Original generic illustration, not surveyed Aksu buildings or campus adjacency.
 * Same WebGL context and host RAF; never writes depth or changes campus geometry.
 */
import {skyRayMatrix} from './sky.js?v=20261015-g24-r8-scene';
export const CITY_HORIZON_METADATA=Object.freeze({
 id:'city-horizon-v1',kind:'original-generated-generic-horizon',surveyed:false,
 width:2048,height:512,transferBytes:95952,
 description:'原创城市远景示意，仅作氛围背景；不代表阿克苏实测街区或校园周边建筑。',
 source:'assets/CITY-HORIZON-SOURCE.json',drawCallsPerFrame:1,verticesPerFrame:3,
 textureBytesRGBA8WithMips:5592412
});
const vs=`attribute vec2 aPosition;uniform mat3 uRayFromClip;varying mediump vec3 vRay;
void main(){vRay=uRayFromClip*vec3(aPosition,1.0);gl_Position=vec4(aPosition,1.0,1.0);}`;
const fs=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying mediump vec3 vRay;uniform sampler2D uCity;uniform vec4 uLayout;
// uLayout: yaw turns, image repeats, vertical angular span, opacity.
vec4 samplePremult(vec2 uv){return texture2D(uCity,uv);}
void main(){
 vec3 ray=normalize(vRay);float angle=asin(clamp(ray.y,-1.0,1.0));
 // The image's tree-base lies at v~.69. Its highest roof is v~.42.
 // A slight below-horizon base hides the underside without affecting sky/clouds.
 float v=.68-(angle+.006)/uLayout.z;
 if(v<.36||v>.74)discard;
 float t=fract((atan(ray.z,ray.x)/6.28318530718+.5+uLayout.x)*uLayout.y)*.90;
 vec4 city=samplePremult(vec2(t,v));
 // Overlap adjacent ends in premultiplied space: continuous through 0/360
 // degrees, no color fringe at transparent roofs, no moving/noisy fog edge.
 if(t<.10){vec4 tail=samplePremult(vec2(t+.90,v));city=mix(tail,city,smoothstep(0.0,.10,t));}
 float fade=(1.0-smoothstep(.68,.74,v))*smoothstep(.36,.40,v);
 city.rgb=mix(city.rgb,vec3(.73,.79,.84)*city.a,.24);
 city*=uLayout.w*fade;
 if(city.a<.002)discard;
 gl_FragColor=city;
}`;
function compile(gl,type,source){const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const error=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error('City horizon shader: '+error);}return shader;}
export class CityHorizonRenderer{
 constructor(raw,{yaw=0,repeats=4,verticalSpan=.24,opacity=.80}={}){
  this.raw=raw;this.gl=raw.gl;this.status='idle';this.error=null;this.loaded=false;this.disposed=false;this.generation=0;this.rays=new Float32Array(9);this.layout=new Float32Array([yaw/(Math.PI*2),repeats,verticalSpan,opacity]);this.metadata=CITY_HORIZON_METADATA;
  this.stats={drawCallsPerFrame:0,verticesPerFrame:0,textureWidth:0,textureHeight:0,textureBytesRGBA8WithMips:0};
  const gl=this.gl,a=compile(gl,gl.VERTEX_SHADER,vs);let b;
  try{b=compile(gl,gl.FRAGMENT_SHADER,fs);this.program=gl.createProgram();gl.attachShader(this.program,a);gl.attachShader(this.program,b);gl.bindAttribLocation(this.program,0,'aPosition');gl.linkProgram(this.program);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error('City horizon program: '+gl.getProgramInfoLog(this.program));}catch(e){if(this.program)gl.deleteProgram(this.program);throw e;}finally{gl.deleteShader(a);if(b)gl.deleteShader(b);}
  this.uRay=gl.getUniformLocation(this.program,'uRayFromClip');this.uCity=gl.getUniformLocation(this.program,'uCity');this.uLayout=gl.getUniformLocation(this.program,'uLayout');
  const oldBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,oldBuffer);
  this.vaoExtension=raw.vaoExtension&&typeof raw.vaoExtension.createVertexArrayOES==='function'?raw.vaoExtension:gl.getExtension('OES_vertex_array_object');
  if(this.vaoExtension){const ext=this.vaoExtension,old=gl.getParameter(ext.VERTEX_ARRAY_BINDING_OES);this.vao=ext.createVertexArrayOES();ext.bindVertexArrayOES(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);ext.bindVertexArrayOES(old);gl.bindBuffer(gl.ARRAY_BUFFER,oldBuffer);}
 }
 async load(url){
  if(this.disposed)return false;if(this.cancelLoad)this.cancelLoad();const generation=++this.generation;this.status='loading';this.error=null;
  try{
   const image=new Image();image.crossOrigin='anonymous';image.decoding='async';this.image=image;
   const loaded=await new Promise((resolve,reject)=>{this.cancelLoad=()=>{image.onload=image.onerror=null;image.src='';resolve(false);};image.onload=()=>resolve(true);image.onerror=()=>reject(Error('City horizon texture could not be loaded.'));image.src=url;});
   if(!loaded||this.disposed||generation!==this.generation)return false;
   this.cancelLoad=null;image.onload=image.onerror=null;
   const gl=this.gl,w=image.naturalWidth,h=image.naturalHeight;
   if(w!==2048||h!==512)throw Error('City horizon must be the approved 2048×512 texture.');
   if(gl.isContextLost()||gl.getParameter(gl.MAX_TEXTURE_SIZE)<w)throw Error('City horizon texture unavailable on this graphics context.');
   const old=gl.getParameter(gl.TEXTURE_BINDING_2D),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),premult=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL),space=gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL),texture=gl.createTexture();
   try{gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.generateMipmap(gl.TEXTURE_2D);const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('City horizon texture upload failed (GL '+error+').');}catch(error){gl.deleteTexture(texture);throw error;}finally{gl.bindTexture(gl.TEXTURE_2D,old);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,premult);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,space);}
   if(this.texture)gl.deleteTexture(this.texture);this.texture=texture;this.loaded=true;this.status='ready';this.image=null;Object.assign(this.stats,{drawCallsPerFrame:1,verticesPerFrame:3,textureWidth:w,textureHeight:h,textureBytesRGBA8WithMips:5592412});return true;
  }catch(error){if(!this.disposed&&generation===this.generation){this.status=this.loaded?'ready':'unavailable';this.error=error instanceof Error?error.message:String(error);if(this.image)this.image.onload=this.image.onerror=null;this.image=null;this.cancelLoad=null;}return false;}
 }
 render(raw=this.raw){
  const gl=this.gl;if(this.disposed||!this.loaded||gl.isContextLost()||!skyRayMatrix(raw.vp,this.rays))return false;
  gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.colorMask(true,true,true,true);
  gl.useProgram(this.program);gl.uniformMatrix3fv(this.uRay,false,this.rays);gl.uniform4fv(this.uLayout,this.layout);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.uniform1i(this.uCity,0);
  if(this.vaoExtension)this.vaoExtension.bindVertexArrayOES(this.vao);else{for(let i=1;i<(raw.maxVertexAttributes||8);i++)gl.disableVertexAttribArray(i);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);}
  gl.drawArrays(gl.TRIANGLES,0,3);
  if(this.vaoExtension)this.vaoExtension.bindVertexArrayOES(null);
  gl.disable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  if(typeof raw.resetRawState==='function')raw.resetRawState();else{gl.disableVertexAttribArray(0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);}
  if(raw.main?.p)gl.useProgram(raw.main.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,raw.shadowTarget?.texture||null);return true;
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.generation++;this.loaded=false;this.status='disposed';if(this.cancelLoad){this.cancelLoad();this.cancelLoad=null;}if(this.image){this.image.onload=this.image.onerror=null;this.image.src='';this.image=null;}const gl=this.gl;if(this.texture)gl.deleteTexture(this.texture);if(this.buffer)gl.deleteBuffer(this.buffer);if(this.program)gl.deleteProgram(this.program);if(this.vao&&this.vaoExtension)this.vaoExtension.deleteVertexArrayOES(this.vao);this.texture=this.buffer=this.program=this.vao=null;}
}
