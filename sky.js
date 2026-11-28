/* One-draw WebGL1 panoramic sky. CC0 source: https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky
 * Display asset: approved 2048×1024 JPEG derivative, used without resizing/re-encoding.
 * This is a static distant panorama, not volumetric clouds or local weather.
 * Integration: after the raw renderer's color/depth clear, before opaque geometry.
 * render() restores CampusRenderer's raw baseline, not arbitrary third-party GL state.
 */
export const SKY_METADATA=Object.freeze({
 source:'https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky',
 license:'CC0-1.0',authors:'Greg Zaal; Jarod Guest',
 width:2048,height:1024,transferBytes:268258,
 sunPixel:Object.freeze([1218.8734916958988,239.55793240474395]),
 sunElevationDegrees:47.890207194478606,
 sunDirection:Object.freeze([0.5542389538343678,0.7418612430338102,0.3774401649757421]),
 sunMeasurement:'Original Radiance HDR, luminance-weighted centroid of 13 upper-hemisphere pixels at >=25% of peak luminance; pixel-center coordinates.',
 mapping:'u=atan2(world.z,world.x)/(2*pi)+0.5; v=acos(world.y)/pi; JPEG top row at v=0.',
 cloudModel:'Static 2D equirectangular panorama; no cloud raymarch or added solar disk.'
});

// Reuse this exact mapping for water's sky-environment reflection. The panorama
// has no yaw rotation: its axes and sunDirection are already in world space.
export const SKY_DIRECTION_GLSL=`
vec2 skyDirectionToUV(vec3 direction){
 vec3 d=normalize(direction);
 return vec2(atan(d.z,d.x)/6.283185307179586+0.5,acos(clamp(d.y,-1.0,1.0))/3.141592653589793);
}`;

const vertex=`
attribute vec2 aPosition;
uniform mat3 uRayFromClip;
varying mediump vec3 vRay;
void main(){
 vRay=uRayFromClip*vec3(aPosition,1.0);
 gl_Position=vec4(aPosition,1.0,1.0);
}`;
const frag=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying mediump vec3 vRay;
uniform sampler2D uSky;
uniform float uReady;
const float PI=3.141592653589793;
void main(){
 vec3 ray=normalize(vRay);
 float elevation=clamp(ray.y,0.0,1.0);
 vec3 horizon=vec3(0.73,0.79,0.84);
 vec3 sky=mix(horizon,vec3(0.27,0.46,0.72),pow(elevation,0.55));
 if(uReady>0.5){
  float u=atan(ray.z,ray.x)/(2.0*PI)+0.5;
  float v=acos(clamp(ray.y,-1.0,1.0))/PI;
  // The original's lower half is an artificial blurred extension. Keep it
  // below the horizon and replace the exposed underside with quiet haze.
  vec3 photo=texture2D(uSky,vec2(u,min(v,0.495))).rgb;
  sky=mix(horizon,photo,smoothstep(-0.08,0.025,ray.y));
 }
 gl_FragColor=vec4(sky,1.0);
}`;

function compile(gl,type,source){
 const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
 if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){const error=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw new Error('Sky shader: '+error);}
 return shader;
}

/* Invert only VP's x/y/w direction rows. For a perspective camera this maps
 * [clip.x,clip.y,1] directly to a world ray. Translation and near/far are never
 * used, avoiding subtraction of large camera coordinates and horizon swimming.
 * Output is column-major for GLSL mat3. */
export function skyRayMatrix(vp,out=new Float32Array(9)){
 const a=vp[0],b=vp[4],c=vp[8],d=vp[1],e=vp[5],f=vp[9],g=vp[3],h=vp[7],i=vp[11];
 const A=e*i-f*h,B=c*h-b*i,C=b*f-c*e,D=f*g-d*i,E=a*i-c*g,F=c*d-a*f,G=d*h-e*g,H=b*g-a*h,I=a*e-b*d;
 const det=a*A+b*D+c*G;
 if(!Number.isFinite(det)||Math.abs(det)<1e-12)return null;
 const q=1/det;
 out[0]=A*q;out[1]=D*q;out[2]=G*q;out[3]=B*q;out[4]=E*q;out[5]=H*q;out[6]=C*q;out[7]=F*q;out[8]=I*q;
 return out;
}

export class SkyRenderer{
 constructor(raw){
  this.gl=raw.gl;this.raw=raw;this.status='fallback';this.error=null;this.disposed=false;this.generation=0;this.texture=null;this.image=null;this.loaded=false;this.rotationRadians=0;this.cancelLoad=null;
  this.sunDirection=Array.from(SKY_METADATA.sunDirection);this.metadata=SKY_METADATA;this.rays=new Float32Array(9);
  this.stats={drawCallsPerFrame:1,verticesPerFrame:3,textureWidth:0,textureHeight:0,transferBytes:SKY_METADATA.transferBytes,textureBytesRGBA8WithMips:0};
  const gl=this.gl,vs=compile(gl,gl.VERTEX_SHADER,vertex);let fs;
  try{fs=compile(gl,gl.FRAGMENT_SHADER,frag);this.program=gl.createProgram();gl.attachShader(this.program,vs);gl.attachShader(this.program,fs);gl.bindAttribLocation(this.program,0,'aPosition');gl.linkProgram(this.program);
   if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw new Error('Sky program: '+gl.getProgramInfoLog(this.program));
  }catch(error){if(this.program)gl.deleteProgram(this.program);throw error;}
  finally{gl.deleteShader(vs);if(fs)gl.deleteShader(fs);}
  this.uRay=gl.getUniformLocation(this.program,'uRayFromClip');this.uSky=gl.getUniformLocation(this.program,'uSky');this.uReady=gl.getUniformLocation(this.program,'uReady');
  const oldBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.bindBuffer(gl.ARRAY_BUFFER,oldBuffer);
  const oldTexture=gl.getParameter(gl.TEXTURE_BINDING_2D);this.texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([186,201,214,255]));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.bindTexture(gl.TEXTURE_2D,oldTexture);
  this.vaoExtension=raw.vaoExtension&&typeof raw.vaoExtension.createVertexArrayOES==='function'?raw.vaoExtension:gl.getExtension('OES_vertex_array_object');
  if(this.vaoExtension){const ext=this.vaoExtension,old=gl.getParameter(ext.VERTEX_ARRAY_BINDING_OES);this.vao=ext.createVertexArrayOES();ext.bindVertexArrayOES(this.vao);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);ext.bindVertexArrayOES(old);gl.bindBuffer(gl.ARRAY_BUFFER,oldBuffer);}
 }
 async load(url){
  if(this.disposed)return false;
  if(this.cancelLoad)this.cancelLoad();
  const generation=++this.generation;this.status='loading';this.error=null;
  // Call without awaiting in the campus critical path. Failure leaves the
  // procedural gradient usable and never rejects the campus startup promise.
  try{
   const image=new Image();image.crossOrigin='anonymous';image.decoding='async';this.image=image;
   const fetched=await new Promise((resolve,reject)=>{
    this.cancelLoad=()=>{image.onload=image.onerror=null;image.src='';resolve(false);};
    image.onload=()=>resolve(true);image.onerror=()=>reject(new Error('Sky panorama could not be loaded.'));image.src=url;
   });
   if(!fetched||this.disposed||generation!==this.generation)return false;
   this.cancelLoad=null;image.onload=image.onerror=null;
   const gl=this.gl,w=image.naturalWidth,h=image.naturalHeight;
   if(w!==SKY_METADATA.width||h!==SKY_METADATA.height)throw new Error('Sky panorama must preserve its approved 2048×1024 resolution.');
   if(gl.isContextLost()||gl.getParameter(gl.MAX_TEXTURE_SIZE)<Math.max(w,h))throw new Error('Sky texture unavailable on this graphics context.');
   const oldTexture=gl.getParameter(gl.TEXTURE_BINDING_2D),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),premultiply=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL),colorspace=gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL);
   const texture=gl.createTexture();
   try{
    gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);
    const error=gl.getError();if(error!==gl.NO_ERROR)throw new Error('Sky texture upload failed (GL '+error+').');
   }catch(error){gl.deleteTexture(texture);throw error;}
   finally{gl.bindTexture(gl.TEXTURE_2D,oldTexture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,premultiply);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,colorspace);}
   if(this.texture)gl.deleteTexture(this.texture);this.texture=texture;this.loaded=true;this.status='ready';this.stats.textureWidth=w;this.stats.textureHeight=h;
   let bytes=0;for(let x=w,y=h;;x=Math.max(1,x>>1),y=Math.max(1,y>>1)){bytes+=x*y*4;if(x===1&&y===1)break;}this.stats.textureBytesRGBA8WithMips=bytes;
   image.onload=image.onerror=null;this.image=null;return true;
  }catch(error){if(!this.disposed&&generation===this.generation){this.status=this.loaded?'ready':'fallback';this.error=error instanceof Error?error.message:String(error);if(this.image)this.image.onload=this.image.onerror=null;this.image=null;this.cancelLoad=null;}return false;}
 }
 render(raw=this.raw){
  const gl=this.gl;if(this.disposed||gl.isContextLost()||!skyRayMatrix(raw.vp,this.rays))return false;
  // The pass never clears, binds a framebuffer, changes the viewport or writes
  // depth. Campus picking and shadows therefore keep their existing buffers.
  gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);gl.colorMask(true,true,true,true);
  gl.useProgram(this.program);gl.uniformMatrix3fv(this.uRay,false,this.rays);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.uniform1i(this.uSky,0);gl.uniform1f(this.uReady,this.loaded?1:0);
  if(this.vaoExtension)this.vaoExtension.bindVertexArrayOES(this.vao);
  else{for(let i=1;i<(raw.maxVertexAttributes||8);i++)gl.disableVertexAttribArray(i);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);}
  gl.drawArrays(gl.TRIANGLES,0,3);
  if(this.vaoExtension)this.vaoExtension.bindVertexArrayOES(null);
  if(typeof raw.resetRawState==='function')raw.resetRawState();
  else{gl.disableVertexAttribArray(0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);}
  // Restore the raw program and sampler unit; raw drawMesh owns its attributes.
  if(raw.main?.p)gl.useProgram(raw.main.p);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,raw.shadowTarget?.texture||null);
  return true;
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.generation++;this.status='disposed';this.loaded=false;if(this.cancelLoad){this.cancelLoad();this.cancelLoad=null;}
  if(this.image){this.image.onload=this.image.onerror=null;this.image.src='';this.image=null;}
  const gl=this.gl;if(this.texture)gl.deleteTexture(this.texture);if(this.buffer)gl.deleteBuffer(this.buffer);if(this.program)gl.deleteProgram(this.program);if(this.vao&&this.vaoExtension)this.vaoExtension.deleteVertexArrayOES(this.vao);
  this.texture=this.buffer=this.program=this.vao=null;
 }
}
