/**
 * The hidden page that cuts a person out of their photo (see components/CutoutEngine). It runs MediaPipe's face and
 * selfie models inside the page, so the photo never leaves the phone: only the code and models are downloaded.
 *
 * It answers `run` with the pop-out picture (their photo in a disc, with their head rising past its top,
 * transparent around it) and a plain square of the same thing for small avatars and older versions of the app.
 */
const LIB = 'https://unpkg.com/@mediapipe/tasks-vision@1.5.0';
const MODELS = 'https://storage.googleapis.com/mediapipe-models';
const PERSON = `${MODELS}/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite`;
const FACE = `${MODELS}/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`;

/** Height of the pop-out picture over its width. The disc fills the bottom square; the head uses the rest. */
export const POP_RATIO = 1.22;

/** Why a photo can't pop out: nobody in it, they're not upright, their head runs off the top, or the page couldn't load or run. */
export type CutoutProblem = 'nobody' | 'sideways' | 'cropped' | 'failed';

export type CutoutReply =
  | { type: 'ready' }
  | { type: 'done'; id: number; pop: string; flat: string }
  | { type: 'problem'; id: number | null; why: CutoutProblem; detail?: string };

export type CutoutJob = { id: number; photo: string };

export function readCutoutReply(data: unknown): CutoutReply | null {
  if (typeof data !== 'string') return null;
  try {
    const reply = JSON.parse(data) as CutoutReply | null;
    return reply && ['ready', 'done', 'problem'].includes(reply.type) ? reply : null;
  } catch {
    return null;
  }
}

export function cutoutPage() {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body><script type="module">
const RATIO=${POP_RATIO},WORK=720,POP=480,FLAT=512;
function send(m){const s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else parent.postMessage(s,'*');}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
let segmenter=null,faces=null;
async function load(){
  const v=await import('${LIB}/vision_bundle.mjs');
  const files=await v.FilesetResolver.forVisionTasks('${LIB}/wasm');
  [segmenter,faces]=await Promise.all([
    v.ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetPath:'${PERSON}',delegate:'CPU'},runningMode:'IMAGE',outputConfidenceMasks:true,outputCategoryMask:false}),
    v.FaceDetector.createFromOptions(files,{baseOptions:{modelAssetPath:'${FACE}',delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:0.5}),
  ]);
}
// Average over a (2r+1) square, in two passes.
function blur(src,w,h,r){
  const mid=new Float32Array(src.length),out=new Float32Array(src.length);
  for(let y=0;y<h;y++){let sum=0,n=0;const o=y*w;
    for(let x=-r;x<w;x++){if(x+r<w){sum+=src[o+x+r];n++;}if(x-r-1>=0){sum-=src[o+x-r-1];n--;}if(x>=0)mid[o+x]=sum/n;}}
  for(let x=0;x<w;x++){let sum=0,n=0;
    for(let y=-r;y<h;y++){if(y+r<h){sum+=mid[(y+r)*w+x];n++;}if(y-r-1>=0){sum-=mid[(y-r-1)*w+x];n--;}if(y>=0)out[y*w+x]=sum/n;}}
  return out;
}
// The model's mask is only 256px, so pull its edge onto the photo's own edges (a guided filter).
function sharpen(mask,px,w,h){
  const n=w*h,g=new Float32Array(n),gg=new Float32Array(n),gm=new Float32Array(n),r=Math.round(w/90);
  for(let i=0;i<n;i++){g[i]=(px[i*4]*0.3+px[i*4+1]*0.59+px[i*4+2]*0.11)/255;gg[i]=g[i]*g[i];gm[i]=g[i]*mask[i];}
  const mg=blur(g,w,h,r),mm=blur(mask,w,h,r),mgg=blur(gg,w,h,r),mgm=blur(gm,w,h,r),a=new Float32Array(n),b=new Float32Array(n);
  for(let i=0;i<n;i++){a[i]=(mgm[i]-mg[i]*mm[i])/(mgg[i]-mg[i]*mg[i]+0.0008);b[i]=mm[i]-a[i]*mg[i];}
  const ma=blur(a,w,h,r),mb=blur(b,w,h,r),out=new Float32Array(n);
  for(let i=0;i<n;i++){const v=(ma[i]*g[i]+mb[i]-0.38)/0.46;out[i]=v<0?0:v>1?1:v*v*(3-2*v);}
  return out;
}
// Upright means the mouth (3) is below the eyes (0 and 1).
function upright(k,w,h){const x=(k[3].x-(k[0].x+k[1].x)/2)*w,y=(k[3].y-(k[0].y+k[1].y)/2)*h;return y>Math.abs(x);}
// The model only sees 128px, so someone standing further back needs a closer look at each part of the photo.
function findFaces(photo){
  const look=(c,x,y)=>faces.detect(c).detections.map(d=>({upright:upright(d.keypoints,c.width,c.height),originX:d.boundingBox.originX+x,originY:d.boundingBox.originY+y,width:d.boundingBox.width,height:d.boundingBox.height}));
  let found=look(photo,0,0);
  if(!found.length){const w=Math.round(photo.width*0.55),h=Math.round(photo.height*0.55);
    for(const fy of [0,0.5,1])for(const fx of [0.5,0,1]){const x=Math.round((photo.width-w)*fx),y=Math.round((photo.height-h)*fy),part=canvas(w,h);
      part.getContext('2d').drawImage(photo,-x,-y);found=found.concat(look(part,x,y));}}
  return found.sort((a,b)=>b.height-a.height);
}
async function cut(job){
  // Not img.decode(): it can wait for a frame to be drawn, and Android doesn't draw a page nobody can see.
  const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(new Error('photo did not open'));img.src=job.photo;});
  const k=Math.min(1,WORK/Math.max(img.naturalWidth,img.naturalHeight));
  const w=Math.round(img.naturalWidth*k),h=Math.round(img.naturalHeight*k);
  const photo=canvas(w,h),pc=photo.getContext('2d',{willReadFrequently:true});pc.drawImage(img,0,0,w,h);
  // The selfie model will happily outline a steak, so there has to be a face. The biggest one is the subject.
  const found=findFaces(photo);
  if(!found.length)return{why:'nobody'};
  if(!found[0].upright)return{why:'sideways'};
  const face=found[0],cx=face.originX+face.width/2;
  const res=segmenter.segment(photo);
  const m=res.confidenceMasks[res.confidenceMasks.length-1],mw=m.width,mh=m.height,raw=m.getAsFloat32Array().slice();res.close();
  // Up to the photo's size, smoothly.
  const mask=new Float32Array(w*h);
  for(let y=0;y<h;y++){const fy=Math.min(mh-1,Math.max(0,(y+0.5)*mh/h-0.5)),y0=fy|0,y1=Math.min(mh-1,y0+1),ty=fy-y0;
    for(let x=0;x<w;x++){const fx=Math.min(mw-1,Math.max(0,(x+0.5)*mw/w-0.5)),x0=fx|0,x1=Math.min(mw-1,x0+1),tx=fx-x0;
      mask[y*w+x]=(raw[y0*mw+x0]*(1-tx)+raw[y0*mw+x1]*tx)*(1-ty)+(raw[y1*mw+x0]*(1-tx)+raw[y1*mw+x1]*tx)*ty;}}
  const data=pc.getImageData(0,0,w,h),alpha=sharpen(mask,data.data,w,h);
  // The top of their hair is the first row with some of them in it, straight above the face.
  const from=Math.max(0,Math.round(cx-face.width*0.7)),to=Math.min(w,Math.round(cx+face.width*0.7));
  let left=w,right=-1,top=-1,bottom=-1;
  for(let y=0;y<h;y++){let head=0,any=false;
    for(let x=0;x<w;x++)if(alpha[y*w+x]>0.5){any=true;if(x>=from&&x<to)head++;if(x<left)left=x;if(x>right)right=x;}
    if(top<0&&head>face.width*0.15)top=y;
    if(any)bottom=y;}
  if(top<0||top>face.originY+face.height)return{why:'nobody'};
  if(top<=h*0.012)return{why:'cropped'};
  for(let i=0;i<w*h;i++)data.data[i*4+3]=Math.round(alpha[i]*255);
  const person=canvas(w,h);person.getContext('2d').putImageData(data,0,0);
  // Head and shoulders of a full-length photo, all of a closer one.
  const tall=Math.min(bottom-top+1,face.height*3.3);
  // A photo edge that slices through a shoulder has to land outside the disc.
  let zoom=1/tall;
  if(left<=1)zoom=Math.max(zoom,Math.min(0.5/RATIO/Math.max(cx,1),1.3/tall));
  if(right>=w-2)zoom=Math.max(zoom,Math.min(0.5/RATIO/Math.max(w-cx,1),1.3/tall));
  // Draws a layer at scale s, with the top of their head at y.
  function draw(c,layer,mid,y,s){c.imageSmoothingQuality='high';c.drawImage(layer,mid-cx*s,y-top*s,w*s,h*s);}
  // The photo itself, mirrored past its sides in case they stood close to one.
  function scene(c,mid,y,s){for(const edge of [0,w]){c.save();c.translate(2*(mid+(edge-cx)*s),0);c.scale(-1,1);draw(c,photo,mid,y,s);c.restore();}draw(c,photo,mid,y,s);}
  const H=Math.round(POP*RATIO),R=POP/2,pop=canvas(POP,H),c=pop.getContext('2d'),S=zoom*H*0.99;
  c.save();c.beginPath();c.arc(R,H-R,R,0,7);c.clip();scene(c,R,H*0.01,S);c.restore();
  c.save();c.beginPath();c.moveTo(0,0);c.lineTo(POP,0);c.lineTo(POP,H-R);c.arc(R,H-R,R,0,Math.PI);c.closePath();c.clip();
  draw(c,person,R,H*0.01,S);c.restore();
  // Some room above their head, unless the photo has less than that.
  const flat=canvas(FLAT,FLAT),f=flat.getContext('2d');
  let y=FLAT*0.08,s=zoom*(FLAT-y);
  if(top*s<y){s=zoom*FLAT/(1+zoom*top);y=top*s;}
  scene(f,FLAT/2,y,s);
  return{pop:pop.toDataURL('image/png'),flat:flat.toDataURL('image/jpeg',0.88)};
}
let queue=Promise.resolve();
window.__cut=function(job){queue=queue.then(async()=>{
  try{const r=await cut(job);send(r.why?{type:'problem',id:job.id,why:r.why}:{type:'done',id:job.id,pop:r.pop,flat:r.flat});}
  catch(e){send({type:'problem',id:job.id,why:'failed',detail:String(e&&e.message||e)});}
});};
window.addEventListener('message',e=>{if(e.source===parent&&e.data&&e.data.cut)window.__cut(e.data.cut);});
// A dropped connection shouldn't cost them the pop out.
load().catch(()=>load()).then(()=>send({type:'ready'}),e=>send({type:'problem',id:null,why:'failed',detail:String(e&&e.message||e)}));
</script></body></html>`;
}
