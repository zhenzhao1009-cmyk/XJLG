import {SKY_DIRECTION_GLSL} from './sky.js?v=20261015-g24-r8-scene';
/* CampusView · dependency-free WebGL renderer for uncompressed GLB 2.0.
 * Supports static indexed/non-indexed triangle meshes, node transforms, linear
 * base colors, alpha, normals, GLTF extras, directional shadows and ID picking.
 * Unsupported extensions fail visibly rather than silently changing geometry.
 */
const EPS = 1e-8;
export const V = {
 add:(a,b)=>a.map((v,i)=>v+b[i]), sub:(a,b)=>a.map((v,i)=>v-b[i]),
 mul:(a,k)=>a.map(v=>v*k), dot:(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),
 cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
 norm:a=>{const d=Math.hypot(...a)||1;return a.map(v=>v/d);}
};
export const M = {
 identity:()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
 mul:(a,b)=>{const r=new Array(16).fill(0);for(let c=0;c<4;c++)for(let i=0;i<4;i++)for(let k=0;k<4;k++)r[c*4+i]+=a[k*4+i]*b[c*4+k];return r;},
 point:(m,p)=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]],
 perspective:(f,a,n,z)=>{const s=1/Math.tan(f/2);return [s/a,0,0,0,0,s,0,0,0,0,(z+n)/(n-z),-1,0,0,2*z*n/(n-z),0];},
 ortho:(l,r,b,t,n,f)=>[2/(r-l),0,0,0,0,2/(t-b),0,0,0,0,-2/(f-n),0,-(r+l)/(r-l),-(t+b)/(t-b),-(f+n)/(f-n),1],
 lookAt:(eye,target,up=[0,1,0])=>{const z=V.norm(V.sub(eye,target)),x=V.norm(V.cross(up,z)),y=V.cross(z,x);return [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-V.dot(x,eye),-V.dot(y,eye),-V.dot(z,eye),1];},
 trs:(t=[0,0,0],q=[0,0,0,1],s=[1,1,1])=>{const [x,y,z,w]=q;return [(1-2*y*y-2*z*z)*s[0],(2*x*y+2*z*w)*s[0],(2*x*z-2*y*w)*s[0],0,(2*x*y-2*z*w)*s[1],(1-2*x*x-2*z*z)*s[1],(2*y*z+2*x*w)*s[1],0,(2*x*z+2*y*w)*s[2],(2*y*z-2*x*w)*s[2],(1-2*x*x-2*y*y)*s[2],0,...t,1];},
 normal:m=>{const a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10];const det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);if(Math.abs(det)<EPS)return [1,0,0,0,1,0,0,0,1];return [(e*i-f*h)/det,(c*h-b*i)/det,(b*f-c*e)/det,(f*g-d*i)/det,(a*i-c*g)/det,(c*d-a*f)/det,(d*h-e*g)/det,(b*g-a*h)/det,(a*e-b*d)/det];}
};
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
function program(gl,vs,fs){const p=gl.createProgram();gl.attachShader(p,shader(gl,gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p;}
const ROAD_SURFACE = {asphalt:1, paving:2, aggregate:3};
const PERIMETER_PAVING = new Set([
 'xjit-perimeter-dorm-access-602',
 'xjit-perimeter-dorm-access-641',
 'xjit-perimeter-dorm-access-674',
 'xjit-perimeter-dorm-access-709',
 'xjit-perimeter-gate-apron-south-main',
 'xjit-perimeter-gate-apron-east-main'
]);

function roadSurfaceFor({layer,featureId,name}){
 if(layer==='ground24-texture-fallback-asphalt'&&name==='Road')return 'asphalt';
 if(layer==='perimeter-connected-surfaces'){
  if(featureId==='xjit-perimeter-northeast-main-access')return 'asphalt';
  if(PERIMETER_PAVING.has(featureId))return 'paving';
 }
 if(layer==='east-sports-ground'&&
    (featureId==='east-sports-ground-approach'||featureId==='east-sports-ground-approach-shoulders'))return 'aggregate';
 return null;
}

const vertex=`attribute vec3 aPosition; attribute vec3 aNormal; uniform mat4 uVP; uniform mat4 uLightVP; uniform vec3 uEye; varying float vDistance; varying vec3 vPosition; varying vec3 vNormal; varying vec4 vShadow; void main(){vPosition=aPosition;vDistance=distance(aPosition,uEye);vNormal=aNormal;vShadow=uLightVP*vec4(aPosition,1.0);gl_Position=uVP*vec4(aPosition,1.0);}`;
const frag=`precision highp float;
varying float vDistance; varying vec3 vPosition; varying vec3 vNormal; varying vec4 vShadow;
uniform sampler2D uSky;uniform float uSkyReady;
uniform float uFog;uniform vec4 uColor;uniform vec3 uLight;uniform vec3 uEye;uniform float uSelected;uniform float uShadows;uniform sampler2D uShadow;uniform float uShadowTexel;uniform float uShadowBias;uniform float uGloss;uniform vec2 uSurfaceDetail;uniform float uWater;uniform float uTime;uniform vec4 uActor;uniform float uContact;
${SKY_DIRECTION_GLSL}
float unpackDepth(vec4 c){return dot(c,vec4(1.0/(256.0*256.0*256.0),1.0/(256.0*256.0),1.0/256.0,1.0));}
// Smooth analytic slope of a small advected height field. No texture fetches,
// derivatives extension, vertex displacement or frame-to-frame random sparkle.
float rippleHash(vec2 p){vec3 q=fract(vec3(p.x,p.y,p.x)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 rippleSlope(vec2 p){
 vec2 cell=floor(p),f=fract(p),u=f*f*(3.0-2.0*f),du=6.0*f*(1.0-f);
 float a=rippleHash(cell),b=rippleHash(cell+vec2(1.0,0.0)),c=rippleHash(cell+vec2(0.0,1.0)),d=rippleHash(cell+vec2(1.0,1.0));
 return du*vec2(mix(b-a,d-c,u.y),mix(c-a,d-b,u.x));
}
float surfaceNoise(vec2 p){
 vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.0-2.0*f);
 return mix(mix(rippleHash(i),rippleHash(i+vec2(1.0,0.0)),u.x),
            mix(rippleHash(i+vec2(0.0,1.0)),rippleHash(i+vec2(1.0,1.0)),u.x),u.y);
}
float roadSurfaceShade(vec2 world, float surface, float footprint){
 float broad=(surfaceNoise(world*.36)-.5)*.15;
 if(surface==${ROAD_SURFACE.paving}.0){
  float close=1.0-smoothstep(14.0,45.0,footprint);
  if(close<=0.0)return 1.0+broad;
  // Follow the east-west campus grid. Alternate paving rows by half a block.
  vec2 grid=vec2(dot(world,vec2(.96919,.24631)),dot(world,vec2(.24631,-.96919)));
  vec2 size=vec2(.32,.18),tile=grid/size;
  tile.x+=.5*mod(floor(tile.y),2.0);
  vec2 face=fract(tile),edge=min(face,1.0-face)*size;
  float distanceToJoint=min(edge.x,edge.y);
  float joint=1.0-smoothstep(.003,.013,distanceToJoint);
  float bevel=smoothstep(.003,.012,distanceToJoint)*(1.0-smoothstep(.012,.021,distanceToJoint));
  float stoneTone=(rippleHash(floor(tile))-.5)*.17;
  return 1.0+broad*.50+close*(stoneTone-joint*.26+bevel*.06);
 }
 float close=1.0-smoothstep(10.0,36.0,footprint);
 float grain=0.0;
 if(close>0.0){
  float grainScale=surface==${ROAD_SURFACE.asphalt}.0?26.0:14.0;
  grain=(surfaceNoise(world*grainScale)-.5)*close*.33;
 }
 return 1.0+broad+grain;
}
void main(){
 vec3 viewDir=normalize(uEye-vPosition);vec3 n=normalize(vNormal);
 float roadSurface=uSurfaceDetail.y;
 // Some perimeter slabs have inverted top normals. Light their visible upper face.
 if(roadSurface>.5&&n.y<-.55&&dot(n,viewDir)<0.0)n=-n;
 if(uWater>.5){
  // Analytic normal-only ripples in world metres. Distance / grazing fades keep
  // the smallest waves quiet on mobile; geometry and waterline never move.
  vec2 p=vPosition.xz;float footprint=length(uEye-vPosition)/max(.12,abs(viewDir.y));
  float broad=1.0-smoothstep(800.0,1600.0,footprint);
  float medium=1.0-smoothstep(180.0,650.0,footprint);
  float fine=1.0-smoothstep(45.0,220.0,footprint);
  float micro=1.0-smoothstep(12.0,65.0,footprint);
  vec2 wind=vec2(dot(p,vec2(.88,.47)),dot(p,vec2(-.47,.88)));
  vec2 drift=vec2(-uTime*.24,uTime*.12);
  vec2 r=rippleSlope(wind*vec2(.85,2.3)+drift);
  vec2 small=rippleSlope(vec2(wind.y,-wind.x)*3.7+vec2(uTime*.18,-uTime*.11)+17.3);
  vec2 local=r*vec2(.014,.023)*fine+vec2(-small.y,small.x)*.012*micro;
  vec2 slope=vec2(.88*local.x-.47*local.y,.47*local.x+.88*local.y);
  slope+=vec2(.83,.55)*(.010*cos(dot(p,vec2(.52,.35))-uTime*.63))*broad;
  slope+=vec2(.952,.306)*(.012*cos(dot(p,vec2(1.9,.61))-uTime*1.25+sin(dot(p,vec2(.37,-.29))+uTime*.18)*1.8))*medium;
  n=normalize(n+vec3(-slope.x,0.0,-slope.y));
 }
 float diffuse=max(dot(n,uLight),0.0);vec3 pos=vShadow.xyz/vShadow.w*.5+.5;float shade=1.0;
 if(uShadows>.5&&pos.x>0.0&&pos.x<1.0&&pos.y>0.0&&pos.y<1.0&&pos.z>0.0&&pos.z<1.0){shade=0.0;float bias=uShadowBias*(1.0+2.0*(1.0-diffuse));for(int x=-1;x<=1;x++){for(int y=-1;y<=1;y++){float z=unpackDepth(texture2D(uShadow,pos.xy+vec2(float(x),float(y))*uShadowTexel));shade+=pos.z-bias<=z?1.0:.12;}}shade/=9.0;}
 float hemisphere=.26+.13*max(n.y,0.0);vec3 ambient=vec3(.79,.87,1.0)*hemisphere;vec3 sun=vec3(1.09,1.025,.86)*(.88*diffuse*shade);
 vec3 base=mix(uColor.rgb,vec3(.08,.48,.43),uSelected*.58);
 if(n.y>.55){
  vec2 p=vPosition.xz;
  if(roadSurface>.5){
   float footprint=vDistance/max(.18,abs(dot(n,viewDir)));
   base*=roadSurfaceShade(p,roadSurface,footprint);
  }else if(uSurfaceDetail.x>0.0){
   float mottling=(surfaceNoise(p*.14)-.5)*.19;
   float grainWeight=1.0-smoothstep(12.0,42.0,vDistance);
   float grain=grainWeight>0.0?(surfaceNoise(p*9.0)-.5)*grainWeight*.18:0.0;
   base*=1.0+(mottling+grain)*uSurfaceDetail.x;
  }
 }
 vec3 color=base*(ambient+sun);
 vec3 halfDir=normalize(uLight+viewDir);
 if(uWater>.5){
  // The same distant panorama as the visible sky, not a scene-object reflection.
  // No invented lakebed/depth or shoreline tint; source water colours remain distinct.
  float facing=clamp(dot(n,viewDir),0.0,1.0);
  float fresnel=.02+.98*pow(1.0-facing,5.0);
  vec3 reflected=reflect(-viewDir,n);
  vec3 sky=mix(vec3(.64,.73,.72),vec3(.24,.43,.60),smoothstep(0.0,1.0,max(reflected.y,0.0)));
  if(uSkyReady>.5){vec2 uv=skyDirectionToUV(reflected);vec3 photo=texture2D(uSky,vec2(uv.x,min(uv.y,.495))).rgb;sky=pow(mix(vec3(.73,.79,.84),photo,smoothstep(-.08,.025,reflected.y)),vec3(2.2));}
  vec3 transmitted=base*(vec3(.74,.86,.82)+vec3(.22,.20,.16)*diffuse*shade);
  color=mix(transmitted,sky,fresnel);
  float alignment=max(dot(n,halfDir),0.0);
  float glint=(.12*pow(alignment,64.0)+.46*pow(alignment,320.0))*shade;
  color+=vec3(1.0,.94,.82)*glint;
 }else{
  float spec=pow(max(dot(n,halfDir),0.0),mix(26.0,88.0,uGloss))*uGloss*.3*shade;color+=vec3(1.0,.94,.80)*spec;
 }
 if(uContact>.5&&n.y>.65&&abs(vPosition.y-uActor.z)<.95){vec2 d=vPosition.xz-uActor.xy;vec2 sd=normalize(-uLight.xz);float along=dot(d,sd),across=dot(d,vec2(sd.y,-sd.x));float q=pow((along-.43)/(1.1+uActor.w*.4),2.0)+pow(across/(.46+uActor.w*.28),2.0);color*=1.0-.34*(1.0-smoothstep(.05,1.0,q));}
 vec3 srgb=pow(max(color,vec3(0.0)),vec3(1.0/2.2));srgb=mix(srgb,vec3(.73,.79,.84),smoothstep(420.0,1650.0,vDistance)*uFog*.55);gl_FragColor=vec4(srgb,uColor.a);
}`;
const simpleVertex=`attribute vec3 aPosition;uniform mat4 uVP;void main(){gl_Position=uVP*vec4(aPosition,1.0);}`;
const pickFrag=`precision highp float;uniform vec4 uColor;void main(){gl_FragColor=uColor;}`;
const shadowFrag=`precision highp float;vec4 packDepth(float depth){vec4 c=fract(depth*vec4(256.0*256.0*256.0,256.0*256.0,256.0,1.0));c-=c.xxyz*vec4(0.0,1.0/256.0,1.0/256.0,1.0/256.0);return c;}void main(){gl_FragColor=packDepth(gl_FragCoord.z);}`;
function locations(gl,p){return {p,sky:gl.getUniformLocation(p,'uSky'),skyReady:gl.getUniformLocation(p,'uSkyReady'),pos:gl.getAttribLocation(p,'aPosition'),normal:gl.getAttribLocation(p,'aNormal'),vp:gl.getUniformLocation(p,'uVP'),lightVP:gl.getUniformLocation(p,'uLightVP'),color:gl.getUniformLocation(p,'uColor'),light:gl.getUniformLocation(p,'uLight'),selected:gl.getUniformLocation(p,'uSelected'),shadows:gl.getUniformLocation(p,'uShadows'),shadow:gl.getUniformLocation(p,'uShadow'),eye:gl.getUniformLocation(p,'uEye'),fog:gl.getUniformLocation(p,'uFog'),shadowTexel:gl.getUniformLocation(p,'uShadowTexel'),shadowBias:gl.getUniformLocation(p,'uShadowBias'),gloss:gl.getUniformLocation(p,'uGloss'),surfaceDetail:gl.getUniformLocation(p,'uSurfaceDetail'),water:gl.getUniformLocation(p,'uWater'),time:gl.getUniformLocation(p,'uTime'),actor:gl.getUniformLocation(p,'uActor'),contact:gl.getUniformLocation(p,'uContact')};}
function createTarget(gl,w,h){const fb=gl.createFramebuffer(),texture=gl.createTexture(),depth=gl.createRenderbuffer();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('渲染缓冲区不可用');gl.bindFramebuffer(gl.FRAMEBUFFER,null);return {fb,texture,depth,w,h};}
function destroyTarget(gl,t){if(!t)return;gl.deleteFramebuffer(t.fb);gl.deleteTexture(t.texture);gl.deleteRenderbuffer(t.depth);}
export class CampusRenderer {
 constructor(canvas){this.canvas=canvas;const gl=canvas.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:false})||canvas.getContext('experimental-webgl',{antialias:true,alpha:false,preserveDrawingBuffer:false});if(!gl)throw new Error('此浏览器未启用 WebGL，请使用支持 WebGL 的浏览器。');this.gl=gl;this.uint=gl.getExtension('OES_element_index_uint');this.vaoExtension=gl.getExtension('OES_vertex_array_object');this.maxVertexAttributes=gl.getParameter(gl.MAX_VERTEX_ATTRIBS)||8;this.main=locations(gl,program(gl,vertex,frag));this.pickProgram=locations(gl,program(gl,simpleVertex,pickFrag));this.shadowProgram=locations(gl,program(gl,simpleVertex,shadowFrag));this.shadowTarget=createTarget(gl,1024,1024);this.meshes=[];this.ids=[''];this.idIndex=new Map();this.buildingBounds=new Map();this.hidden=new Set();this.hiddenLayers=new Set();this.selected=null;this.bounds={min:[-100,0,-100],max:[100,30,100]};this.span=200;this.light=V.norm([-.58,.82,.46]);this.background=[.936,.927,.891,1];this.shadowDirty=true;this.camera={azimuth:.64,elevation:.8,distance:1200,target:[0,0,0]};this.vp=M.identity();gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.disable(gl.DITHER);this.resize();}
 resize(){const r=this.canvas.getBoundingClientRect();const dpr=Math.min(window.devicePixelRatio||1,this.pixelRatioCap||1.3);const w=Math.max(1,Math.round(r.width*dpr)),h=Math.max(1,Math.round(r.height*dpr));if(this.canvas.width!==w||this.canvas.height!==h||!this.pickTarget){this.canvas.width=w;this.canvas.height=h;destroyTarget(this.gl,this.pickTarget);this.pickTarget=createTarget(this.gl,w,h);}this.width=r.width;this.height=r.height;
  if(this.width>=1&&this.height>=1&&this.deferredCameraFit!==undefined)this.reset(this.deferredCameraFit);
 }
 async load(url){const response=await fetch(url);if(!response.ok)throw new Error(`模型加载失败（HTTP ${response.status}）`);return this.parse(await response.arrayBuffer());}
 parse(buffer,{append=false}={}){const previousBounds=append?this.bounds:null,previousTriangles=append?(this.triangles||0):0;const dv=new DataView(buffer);if(dv.getUint32(0,true)!==0x46546c67||dv.getUint32(4,true)!==2)throw new Error('文件不是有效的 GLB 2.0 模型');if(dv.getUint32(8,true)!==buffer.byteLength)throw new Error('GLB 文件长度不完整');let json,bin;for(let o=12;o<buffer.byteLength;){const n=dv.getUint32(o,true),type=dv.getUint32(o+4,true);o+=8;if(type===0x4e4f534a)json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,o,n)).trim());else if(type===0x004e4942)bin=buffer.slice(o,o+n);o+=n;}if(!json||!bin)throw new Error('GLB 缺少场景或几何数据');const supported=new Set(['KHR_materials_unlit']);for(const ext of json.extensionsRequired||[])if(!supported.has(ext))throw new Error(`模型包含未支持的扩展：${ext}`);if((json.skins||[]).length)throw new Error('静态预览不支持骨骼蒙皮');
 const types={5120:[Int8Array,1],5121:[Uint8Array,1],5122:[Int16Array,2],5123:[Uint16Array,2],5125:[Uint32Array,4],5126:[Float32Array,4]},sizes={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
 const accessor=i=>{const a=json.accessors[i];if(a.sparse)throw new Error('暂不支持稀疏 accessor');const view=json.bufferViews[a.bufferView],[Type,bytes]=types[a.componentType],size=sizes[a.type],stride=view.byteStride||size*bytes,offset=(view.byteOffset||0)+(a.byteOffset||0);const out=new Type(a.count*size),d=new DataView(bin);const getters={5120:'getInt8',5121:'getUint8',5122:'getInt16',5123:'getUint16',5125:'getUint32',5126:'getFloat32'};for(let k=0;k<a.count;k++)for(let c=0;c<size;c++)out[k*size+c]=d[getters[a.componentType]](offset+k*stride+c*bytes,true);return out;};
 const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};let triangles=0;
 const visit=(index,parent,props={})=>{const node=json.nodes[index],world=M.mul(parent,node.matrix||M.trs(node.translation,node.rotation,node.scale)),extra={...props,...node.extras};if(!extra.layer&&/indicative trees/i.test(node.name||''))extra.layer='illustrative-landscaping';if(extra.layer&&extra.defaultVisible===false)this.hiddenLayers.add(extra.layer);if(node.mesh!==undefined){const mesh=json.meshes[node.mesh];for(const primitive of mesh.primitives){if((primitive.mode??4)!==4)continue;const p=accessor(primitive.attributes.POSITION),rawN=primitive.attributes.NORMAL!==undefined?accessor(primitive.attributes.NORMAL):null;let indices=primitive.indices!==undefined?accessor(primitive.indices):null;const positions=new Float32Array(p.length),normals=new Float32Array(p.length),nm=M.normal(world);let buildingId=extra.buildingId||extra.poiId||mesh.extras?.buildingId||mesh.extras?.poiId||null;const featureId=extra.featureId??mesh.extras?.featureId??null;const category=extra.category||mesh.extras?.category||'other';let bb=buildingId?this.buildingBounds.get(String(buildingId)):null;if(buildingId){buildingId=String(buildingId);if(!bb){bb={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};this.buildingBounds.set(buildingId,bb);}if(!this.idIndex.has(buildingId)){this.idIndex.set(buildingId,this.ids.length);this.ids.push(buildingId);}}
 for(let k=0;k<p.length;k+=3){const v=M.point(world,[p[k],p[k+1],p[k+2]]);positions.set(v,k);for(let c=0;c<3;c++){bounds.min[c]=Math.min(bounds.min[c],v[c]);bounds.max[c]=Math.max(bounds.max[c],v[c]);if(bb){bb.min[c]=Math.min(bb.min[c],v[c]);bb.max[c]=Math.max(bb.max[c],v[c]);}}if(rawN){const x=rawN[k],y=rawN[k+1],z=rawN[k+2];normals.set(V.norm([nm[0]*x+nm[3]*y+nm[6]*z,nm[1]*x+nm[4]*y+nm[7]*z,nm[2]*x+nm[5]*y+nm[8]*z]),k);}}
 if(!rawN){const count=indices?indices.length:p.length/3;for(let i=0;i<count;i+=3){const a=(indices?indices[i]:i)*3,b=(indices?indices[i+1]:i+1)*3,c=(indices?indices[i+2]:i+2)*3;const n=V.norm(V.cross(V.sub(positions.slice(b,b+3),positions.slice(a,a+3)),V.sub(positions.slice(c,c+3),positions.slice(a,a+3))));for(const k of [a,b,c])for(let j=0;j<3;j++)normals[k+j]+=n[j];}}
 if(indices instanceof Uint32Array&&!this.uint){const pp=new Float32Array(indices.length*3),nn=new Float32Array(indices.length*3);for(let i=0;i<indices.length;i++){pp.set(positions.slice(indices[i]*3,indices[i]*3+3),i*3);nn.set(normals.slice(indices[i]*3,indices[i]*3+3),i*3);}this.addMesh(pp,nn,null,primitive,buildingId,category,json,extra.layer||null,featureId);triangles+=indices.length/3;}else{this.addMesh(positions,normals,indices,primitive,buildingId,category,json,extra.layer||null,featureId);triangles+=(indices?indices.length:p.length/3)/3;}}}for(const child of node.children||[])visit(child,world,extra);};
 const roots=json.scenes?.[json.scene||0]?.nodes||json.nodes.map((_,i)=>i).filter(i=>!json.nodes.some(n=>(n.children||[]).includes(i)));for(const i of roots)visit(i,M.identity());if(!this.meshes.length)throw new Error('模型中没有可显示的三角形');if(previousBounds)for(let i=0;i<3;i++){bounds.min[i]=Math.min(bounds.min[i],previousBounds.min[i]);bounds.max[i]=Math.max(bounds.max[i],previousBounds.max[i]);}triangles+=previousTriangles;this.bounds=bounds;this.triangles=triangles;this.reset();this.setupLight();this.shadowDirty=true;return {bounds,triangles,meshes:this.meshes.length,buildingCount:this.ids.length-1};}
 addMesh(positions,normals,indices,p,id,category,json,layer=null,featureId=null){const gl=this.gl;const buffer=data=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);return b;};const material=json.materials?.[p.material]||{};if(material.pbrMetallicRoughness?.baseColorTexture)throw new Error('当前离线预览需要纯材质色 GLB，请去除贴图。');const m={positions:buffer(positions),normals:buffer(normals),count:indices?indices.length:positions.length/3,id,category,layer,featureId,extras:{featureId},color:material.pbrMetallicRoughness?.baseColorFactor||[.7,.7,.7,1],transparent:material.alphaMode==='BLEND',name:material.name||''};if(indices){m.index=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);m.type=indices instanceof Uint32Array?gl.UNSIGNED_INT:indices instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_BYTE;}const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let k=0;k<positions.length;k+=3)for(let c=0;c<3;c++){lo[c]=Math.min(lo[c],positions[k+c]);hi[c]=Math.max(hi[c],positions[k+c]);}m.center=V.mul(V.add(lo,hi),.5);m.radius=Math.hypot(...V.sub(hi,lo))*.5;m.bounds={min:lo,max:hi};m.gloss=/water|lake|glass|window|metal|chrome|rim/i.test(m.name)?(/water|lake/i.test(m.name)?.75:.32):.015;/* The water category also groups stone coping, posts and chains. */m.water=/water|(?:^|[ _-])lake(?:[ _-]surface|$)/i.test(m.name)||(!m.name&&category==='water');m.surfaceDetail=/^(unclassified ground - neutral|track|track-edging|approach|approach-shoulders)$/i.test(m.name)?1:
 /^(turf|mowing|lawn|pitch|running track|source low planted ground d+)$/i.test(m.name)?.65:0;
 m.roadSurface=roadSurfaceFor(m);
 m.fitPositions=positions;m.indexData=indices;this.meshes.push(m);}
 setupLight(){this.shadowAnchor=null;this.updateShadowView(true);}
 setShadowSize(size){if(this.shadowTarget.w===size)return;destroyTarget(this.gl,this.shadowTarget);this.shadowTarget=createTarget(this.gl,size,size);this.shadowDirty=true;}
 updateShadowView(force=false){const near=!!this.walkCamera,c=this.walkCamera?.target||this.camera.target;const center=near?[Math.round(c[0]/12)*12,12,Math.round(c[2]/12)*12]:V.mul(V.add(this.bounds.min,this.bounds.max),.5);const anchor=[near,...center].join(':');if(!force&&anchor===this.shadowAnchor)return;this.shadowAnchor=anchor;const span=near?145:Math.max(...V.sub(this.bounds.max,this.bounds.min))*.58,offset=near?400:span*2;this.shadowCenter=center;this.shadowRange=near?230:Infinity;this.lightVP=M.mul(M.ortho(-span,span,-span,span,.1,offset*2.7),M.lookAt(V.add(center,V.mul(this.light,offset)),center));this.shadowDirty=true;}
 updateFrustum(){const m=this.vp;this.frustum=[];for(const axis of [0,1,2])for(const sign of [-1,1]){const p=[m[3]+sign*m[axis],m[7]+sign*m[4+axis],m[11]+sign*m[8+axis],m[15]+sign*m[12+axis]],n=Math.hypot(p[0],p[1],p[2])||1;this.frustum.push(p.map(v=>v/n));}}
 meshVisible(m){if(m.category==='avatar'||!this.frustum)return true;const c=m.center,r=m.radius||0;return !this.frustum.some(p=>p[0]*c[0]+p[1]*c[1]+p[2]*c[2]+p[3]<-r);}
 materialUniforms(m,l){
  const gl=this.gl;
  gl.uniform4fv(l.color,m.color);
  gl.uniform1f(l.selected,m.id&&m.id===this.selected?1:0);
  gl.uniform1f(l.gloss,m.gloss||0);
  gl.uniform2f(l.surfaceDetail,m.surfaceDetail||0,ROAD_SURFACE[m.roadSurface]??0);
  gl.uniform1f(l.water,m.water?1:0);
  gl.uniform1f(l.contact,this.walkCamera&&m.category!=='avatar'&&m.category!=='contact-shadow'?1:0);
 }

 reset(top=false){
  const hasViewport=this.width>=1&&this.height>=1;
  this.deferredCameraFit=hasViewport?undefined:top;
  const s=V.sub(this.bounds.max,this.bounds.min);this.span=Math.max(s[0],s[2],1);const azimuth=.52,elevation=top?Math.PI/2-.001:.84,target=V.mul(V.add(this.bounds.min,this.bounds.max),.5),forward=[Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.cos(azimuth)*Math.cos(elevation)],right=[Math.cos(azimuth),0,-Math.sin(azimuth)],up=V.cross(forward,right),tan=Math.tan(Math.PI/8),aspect=hasViewport?this.width/this.height:1;let distance=this.span;for(const mesh of this.meshes){const p=mesh.fitPositions;for(let i=0;i<p.length;i+=3){const x=p[i]-target[0],y=p[i+1]-target[1],z=p[i+2]-target[2],d=x*forward[0]+y*forward[1]+z*forward[2],horizontal=x*right[0]+y*right[1]+z*right[2],vertical=x*up[0]+y*up[1]+z*up[2];distance=Math.max(distance,Math.abs(horizontal)/(tan*aspect)+d,Math.abs(vertical)/tan+d);}}this.camera={azimuth,elevation,distance:distance*1.10,target};}
 focus(id){const b=this.buildingBounds.get(id);if(!b)return;const s=V.sub(b.max,b.min);this.camera.target=[(b.min[0]+b.max[0])/2,(b.min[1]+b.max[1])/2,(b.min[2]+b.max[2])/2];this.camera.distance=Math.max(Math.max(s[0],s[2],s[1])*3.5,this.span*.15);}
 orbit(dx,dy){this.camera.azimuth-=dx*.006;this.camera.elevation=Math.max(.13,Math.min(Math.PI/2-.001,this.camera.elevation+dy*.006));}
 zoom(f){this.camera.distance=Math.max(this.span*.04,Math.min(this.span*5,this.camera.distance*f));}
 pan(dx,dy){const c=this.camera,k=c.distance*2*Math.tan(Math.PI/8)/Math.max(this.height,1),right=[Math.cos(c.azimuth),0,-Math.sin(c.azimuth)],forward=[Math.sin(c.azimuth),0,Math.cos(c.azimuth)];c.target=V.add(c.target,V.add(V.mul(right,-dx*k),V.mul(forward,-dy*k/Math.max(.3,Math.sin(c.elevation)))));}
 get fogStrength(){return this.mapCaptureBounds?0:this.walkCamera?1:.35;}
 cameraMatrix(){
  if(this.mapCaptureBounds){
   const {minX,maxX,minZ,maxZ}=this.mapCaptureBounds;
   const x=(minX+maxX)*.5,z=(minZ+maxZ)*.5;
   const halfWidth=(maxX-minX)*.5,halfHeight=(maxZ-minZ)*.5;
   const altitude=this.bounds.max[1]+200;
   this.eye=[x,altitude,z];
   this.vp=M.mul(M.ortho(-halfWidth,halfWidth,-halfHeight,halfHeight,.1,altitude-this.bounds.min[1]+32),M.lookAt(this.eye,[x,this.bounds.min[1],z],[0,0,-1]));
   return;
  }
  const aspect=this.width>=1&&this.height>=1?this.width/this.height:1;
  if(this.walkCamera){const c=this.walkCamera;this.eye=c.position;const dir=[Math.sin(c.yaw)*Math.cos(c.pitch),Math.sin(c.pitch),-Math.cos(c.yaw)*Math.cos(c.pitch)];this.vp=M.mul(M.perspective(c.fov||1.1868,aspect,.15,4500),M.lookAt(c.position,c.target||V.add(c.position,dir)));return;}const c=this.camera,eye=V.add(c.target,[Math.sin(c.azimuth)*Math.cos(c.elevation)*c.distance,Math.sin(c.elevation)*c.distance,Math.cos(c.azimuth)*Math.cos(c.elevation)*c.distance]);this.eye=eye;const view=M.lookAt(eye,c.target);let closest=Infinity,farthest=-Infinity;for(const x of [this.bounds.min[0],this.bounds.max[0]])for(const y of [this.bounds.min[1],this.bounds.max[1]])for(const z of [this.bounds.min[2],this.bounds.max[2]]){const depth=-(view[2]*x+view[6]*y+view[10]*z+view[14]);closest=Math.min(closest,depth);farthest=Math.max(farthest,depth);}const near=Math.max(.1,closest>0?closest*.7:Math.min(c.distance*.02,this.span*.01)),far=Math.max(near+10,farthest*1.3,this.span);this.vp=M.mul(M.perspective(Math.PI/4,aspect,near,far),view);}
 drawMesh(m,l){const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,m.positions);gl.enableVertexAttribArray(l.pos);gl.vertexAttribPointer(l.pos,3,gl.FLOAT,false,0,0);if(l.normal>=0){gl.bindBuffer(gl.ARRAY_BUFFER,m.normals);gl.enableVertexAttribArray(l.normal);gl.vertexAttribPointer(l.normal,3,gl.FLOAT,false,0,0);}if(m.index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.index);gl.drawElements(gl.TRIANGLES,m.count,m.type,0);}else gl.drawArrays(gl.TRIANGLES,0,m.count);}
 resetRawState(){const gl=this.gl;if(this.vaoExtension?.bindVertexArrayOES)this.vaoExtension.bindVertexArrayOES(null);if(gl.bindVertexArray)gl.bindVertexArray(null);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.colorMask(true,true,true,true);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);gl.disable(gl.STENCIL_TEST);for(let i=0;i<this.maxVertexAttributes;i++)gl.disableVertexAttribArray(i);}
 renderShadow(){const gl=this.gl,l=this.shadowProgram;gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowTarget.fb);gl.viewport(0,0,this.shadowTarget.w,this.shadowTarget.h);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.BLEND);gl.useProgram(l.p);gl.uniformMatrix4fv(l.vp,false,this.lightVP);for(const m of this.meshes)if(!this.hidden.has(m.category)&&!this.hiddenLayers.has(m.layer)&&!m.transparent&&m.category!=='avatar'&&m.category!=='road-marking'&&Math.hypot(m.center[0]-this.shadowCenter[0],m.center[2]-this.shadowCenter[2])-(m.radius||0)<this.shadowRange)this.drawMesh(m,l);gl.bindFramebuffer(gl.FRAMEBUFFER,null);this.shadowDirty=false;}
 render(){const gl=this.gl;this.resetRawState();this.resize();this.cameraMatrix();this.updateFrustum();this.updateShadowView();if(this.meshes.length&&this.shadowDirty&&this.shadowsEnabled!==false)this.renderShadow();gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.clearColor(...this.background);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);this.skyRenderer?.render(this);try{this.exteriorGroundRenderer?.render(this);}catch(error){console.warn('Optional exterior ground render failed; sky retained',error);try{this.exteriorGroundRenderer?.dispose();}catch{}this.exteriorGroundRenderer=null;this.resetRawState();}try{this.cityHorizonRenderer?.render(this);}catch(error){console.warn('Optional city horizon render failed; sky retained',error);try{this.cityHorizonRenderer?.dispose();}catch{}this.cityHorizonRenderer=null;this.resetRawState();}const l=this.main;gl.useProgram(l.p);gl.uniformMatrix4fv(l.vp,false,this.vp);gl.uniformMatrix4fv(l.lightVP,false,this.lightVP||M.identity());gl.uniform3fv(l.light,this.light);gl.uniform3fv(l.eye,this.eye);gl.uniform1f(l.fog,this.fogStrength);gl.uniform1f(l.shadowTexel,1/this.shadowTarget.w);gl.uniform1f(l.shadowBias,this.walkCamera ? .000075 : .00012);gl.uniform1f(l.time,(typeof performance!=='undefined'?performance.now():0)*.001);gl.uniform4fv(l.actor,this.actor||[0,0,-100,0]);gl.uniform1f(l.shadows,this.meshes.length&&this.shadowsEnabled!==false?1:0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.shadowTarget.texture);gl.uniform1i(l.shadow,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.skyRenderer?.texture||this.shadowTarget.texture);gl.uniform1i(l.sky,1);gl.uniform1f(l.skyReady,this.skyRenderer?.loaded?1:0);gl.activeTexture(gl.TEXTURE0);gl.disable(gl.BLEND);gl.depthMask(true);for(const m of this.meshes){if(m.transparent||this.hidden.has(m.category)||this.hiddenLayers.has(m.layer)||!this.meshVisible(m))continue;this.materialUniforms(m,l);this.drawMesh(m,l);}gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);const transparent=this.meshes.filter(m=>m.transparent&&!this.hidden.has(m.category)&&!this.hiddenLayers.has(m.layer)&&this.meshVisible(m)).sort((a,b)=>Math.hypot(...V.sub(b.center,this.eye))-Math.hypot(...V.sub(a.center,this.eye)));for(const m of transparent){this.materialUniforms(m,l);this.drawMesh(m,l);}gl.depthMask(true);gl.disable(gl.BLEND);}
 project(p){const m=this.vp,x=p[0],y=p[1],z=p[2],w=m[3]*x+m[7]*y+m[11]*z+m[15];if(w<=0)return null;const px=(m[0]*x+m[4]*y+m[8]*z+m[12])/w,py=(m[1]*x+m[5]*y+m[9]*z+m[13])/w,pz=(m[2]*x+m[6]*y+m[10]*z+m[14])/w;return {x:(px+1)*this.width/2,y:(1-py)*this.height/2,depth:pz,visible:px>=-1&&px<=1&&py>=-1&&py<=1&&pz>=-1&&pz<=1};}
 anchor(id,fallback){const b=this.buildingBounds.get(id);return b?[(b.min[0]+b.max[0])/2,b.max[1]+Math.max(1,this.span*.002),(b.min[2]+b.max[2])/2]:fallback;}
 pick(x,y){if(!this.meshes.length)return null;this.resetRawState();const gl=this.gl,l=this.pickProgram;gl.bindFramebuffer(gl.FRAMEBUFFER,this.pickTarget.fb);gl.viewport(0,0,this.pickTarget.w,this.pickTarget.h);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.disable(gl.BLEND);gl.useProgram(l.p);gl.uniformMatrix4fv(l.vp,false,this.vp);for(const m of this.meshes){if(this.hidden.has(m.category)||this.hiddenLayers.has(m.layer)||m.category==='road-marking')continue;const id=this.idIndex.get(m.id)||0;gl.uniform4f(l.color,(id&255)/255,((id>>8)&255)/255,((id>>16)&255)/255,1);this.drawMesh(m,l);}const px=new Uint8Array(4);const xx=Math.max(0,Math.min(this.pickTarget.w-1,Math.floor(x/this.width*this.pickTarget.w))),yy=Math.max(0,Math.min(this.pickTarget.h-1,Math.floor((1-y/this.height)*this.pickTarget.h)));gl.readPixels(xx,yy,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.bindFramebuffer(gl.FRAMEBUFFER,null);return this.ids[px[0]+(px[1]<<8)+(px[2]<<16)]||null;}
 setHidden(category,hidden){hidden?this.hidden.add(category):this.hidden.delete(category);this.shadowDirty=true;}
 setLayerHidden(layer,hidden){hidden?this.hiddenLayers.add(layer):this.hiddenLayers.delete(layer);this.shadowDirty=true;}
}
