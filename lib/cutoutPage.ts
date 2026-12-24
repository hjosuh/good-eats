/**
 * The hidden page that cuts a person out of their photo (see components/CutoutEngine). It runs MediaPipe's face and
 * selfie models inside the page, so the photo never leaves the phone: only the code and models are downloaded.
 *
 * It answers `run` with the pop-out picture (their photo in a disc, with their head rising past its top,
 * transparent around it) and a plain square of the same thing for small avatars and older versions of the app.
 *
 * `live` shows the same thing from the camera, and `snap` answers with the photo behind it, to be cut out properly.
 */
const LIB = 'https://unpkg.com/@mediapipe/tasks-vision@1.5.0';
const MODELS = 'https://storage.googleapis.com/mediapipe-models';
const PERSON = `${MODELS}/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite`;
const FACE = `${MODELS}/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite`;

/** Height of the pop-out picture over its width. The disc fills the bottom square; the head uses the rest. */
export const POP_RATIO = 1.22;

/** Why a photo can't pop out: nobody in it, they're not upright, their head runs off the top, or the page couldn't load or run. */
export type CutoutProblem = 'nobody' | 'sideways' | 'cropped' | 'failed';

/** What the live camera sees. */
export type LiveView = 'good' | 'nobody' | 'sideways' | 'cropped';

export type CutoutReply =
  | { type: 'ready' }
  | { type: 'live'; view: LiveView }
  | { type: 'snap'; photo: string }
  /** The camera didn't open. */
  | { type: 'dark'; detail?: string }
  | { type: 'done'; id: number; pop: string; flat: string }
  | { type: 'problem'; id: number | null; why: CutoutProblem; detail?: string };

export type CutoutJob = { id: number; photo: string };

export type LiveCamera = { facing: 'user' | 'environment' };

export function readCutoutReply(data: unknown): CutoutReply | null {
  if (typeof data !== 'string') return null;
  try {
    const reply = JSON.parse(data) as CutoutReply | null;
    return reply && ['ready', 'live', 'snap', 'dark', 'done', 'problem'].includes(reply.type) ? reply : null;
  } catch {
    return null;
  }
}

export function cutoutPage() {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:transparent;overflow:hidden}canvas{display:block;width:100vw}video{position:fixed;top:0;left:0;width:1px;height:1px;opacity:0}</style></head><body><script type="module">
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
// Where they are, from a mask whose pixels are sx by sy of the photo's. The live camera keeps a square of this size.
function frameUp(alpha,mw,mh,face,sx,sy,side=Infinity){
  const w=mw*sx,h=mh*sy,cx=face.originX+face.width/2;
  // The top of their hair is the first row with some of them in it, straight above the face.
  const from=Math.max(0,Math.round((cx-face.width*0.7)/sx)),to=Math.min(mw,Math.round((cx+face.width*0.7)/sx));
  let left=mw,right=-1,top=-1,bottom=-1;
  for(let y=0;y<mh;y++){let head=0,any=false;
    for(let x=0;x<mw;x++)if(alpha[y*mw+x]>0.5){any=true;if(x>=from&&x<to)head++;if(x<left)left=x;if(x>right)right=x;}
    if(top<0&&head*sx>face.width*0.15)top=y;
    if(any)bottom=y;}
  if(top<0||top*sy>face.originY+face.height)return{why:'nobody'};
  if(top<=mh*0.012)return{why:'cropped'};
  // Head and shoulders of a full-length photo, all of a closer one.
  const tall=Math.min((bottom-top+1)*sy,face.height*3.3,side-Math.min(top*sy,side*HEADROOM));
  // A photo edge that slices through a shoulder has to land outside the disc.
  let zoom=1/tall;
  if(left<=1)zoom=Math.max(zoom,Math.min(0.5/RATIO/Math.max(cx,1),1.3/tall));
  if(right>=mw-2)zoom=Math.max(zoom,Math.min(0.5/RATIO/Math.max(w-cx,1),1.3/tall));
  return{cx,top:top*sy,zoom};
}
// Draws a layer at scale s, with the top of their head at (mid, y).
function draw(c,layer,cx,top,mid,y,s){c.imageSmoothingQuality='high';c.drawImage(layer,mid-cx*s,y-top*s,layer.width*s,layer.height*s);}
// The photo itself, mirrored past its sides in case they stood close to one.
function scene(c,photo,cx,top,mid,y,s){
  for(const edge of [0,photo.width]){c.save();c.translate(2*(mid+(edge-cx)*s),0);c.scale(-1,1);draw(c,photo,cx,top,mid,y,s);c.restore();}
  draw(c,photo,cx,top,mid,y,s);
}
const TALL=Math.round(POP*RATIO),R=POP/2;
function popOut(c,photo,person,cx,top,zoom){
  const s=zoom*TALL*0.99,y=TALL*0.01;
  c.save();c.beginPath();c.arc(R,TALL-R,R,0,7);c.clip();scene(c,photo,cx,top,R,y,s);c.restore();
  c.save();c.beginPath();c.moveTo(0,0);c.lineTo(POP,0);c.lineTo(POP,TALL-R);c.arc(R,TALL-R,R,0,Math.PI);c.closePath();c.clip();
  draw(c,person,cx,top,R,y,s);c.restore();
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
  const g=frameUp(alpha,w,h,face,1,1);
  if(g.why)return g;
  const {top,zoom}=g;
  for(let i=0;i<w*h;i++)data.data[i*4+3]=Math.round(alpha[i]*255);
  const person=canvas(w,h);person.getContext('2d').putImageData(data,0,0);
  const pop=canvas(POP,TALL);
  popOut(pop.getContext('2d'),photo,person,cx,top,zoom);
  // Some room above their head, unless the photo has less than that.
  const flat=canvas(FLAT,FLAT),f=flat.getContext('2d');
  let y=FLAT*0.08,s=zoom*(FLAT-y);
  if(top*s<y){s=zoom*FLAT/(1+zoom*top);y=top*s;}
  scene(f,photo,cx,top,FLAT/2,y,s);
  return{pop:pop.toDataURL('image/png'),flat:flat.toDataURL('image/jpeg',0.88)};
}
// The live camera. Rougher than a finished cutout, so it keeps up: the models get a small copy of each frame.
const LIVE=480,SMALL=0.54,HEADROOM=0.14;
let turn=0,stream=null,video=null,at=null;
function dark(){turn++;if(stream)for(const t of stream.getTracks())t.stop();stream=null;at=null;if(video){video.srcObject=null;video.remove();video=null;}document.querySelector('canvas')?.remove();}
async function live(want){
  dark();
  if(!want)return;
  const mine=turn;
  try{
    const got=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:want.facing,width:{ideal:1280},height:{ideal:960}}});
    if(mine!==turn){for(const t of got.getTracks())t.stop();return;}
    stream=got;video=document.createElement('video');video.muted=true;video.setAttribute('playsinline','');video.srcObject=got;document.body.append(video);
    await video.play();
    if(mine===turn)watch(mine,want.facing==='user');
  }catch(e){if(mine===turn){dark();send({type:'dark',detail:String(e&&e.message||e)});}}
}
function watch(mine,flip){
  const v=video,k=LIVE/Math.max(v.videoWidth,v.videoHeight),w=Math.round(v.videoWidth*k),h=Math.round(v.videoHeight*k);
  const photo=canvas(w,h),pc=photo.getContext('2d',{willReadFrequently:true}),person=canvas(w,h),qc=person.getContext('2d');
  const small=canvas(Math.round(w*SMALL),Math.round(h*SMALL)),sc=small.getContext('2d',{willReadFrequently:true});
  const out=canvas(POP,TALL),c=out.getContext('2d');document.body.append(out);
  let cutout=null,cc,pixels,face=null,g=null,n=0,missing=0,told=null,same=0,last=null;
  function tell(view){same=view===last?same+1:0;last=view;if(view!==told&&(told===null||same>4)){told=view;send({type:'live',view});}}
  function step(){
    if(mine!==turn)return;
    requestAnimationFrame(step);
    if(v.readyState<2)return;
    // Selfies are shown, and kept, the way a mirror would.
    pc.save();if(flip){pc.translate(w,0);pc.scale(-1,1);}pc.drawImage(v,0,0,w,h);pc.restore();
    sc.drawImage(photo,0,0,small.width,small.height);
    // Once a face is found it only needs checking on now and then.
    if(n++%(face&&!missing?8:3)===0){const seen=faces.detect(small).detections.map(d=>({...d.boundingBox,upright:upright(d.keypoints,small.width,small.height)})).sort((a,b)=>b.height-a.height)[0];
      if(seen){face={originX:seen.originX/SMALL,originY:seen.originY/SMALL,width:seen.width/SMALL,height:seen.height/SMALL,upright:seen.upright};if(!seen.upright)g=null;missing=0;}else if(++missing>3){face=null;g=null;}}
    c.clearRect(0,0,POP,TALL);
    let view=face?'sideways':'nobody';
    if(face&&face.upright){
      const res=segmenter.segment(small),m=res.confidenceMasks[res.confidenceMasks.length-1],mw=m.width,mh=m.height,raw=m.getAsFloat32Array();
      if(!cutout){cutout=canvas(mw,mh);cc=cutout.getContext('2d');pixels=cc.createImageData(mw,mh);}
      for(let i=0;i<mw*mh;i++){const a=(raw[i]-0.3)/0.5;pixels.data[i*4+3]=a<=0?0:a>=1?255:a*a*(3-2*a)*255;}
      const next=frameUp(raw,mw,mh,face,w/mw,h/mh,Math.min(w,h));res.close();
      view=next.why||'good';
      // Eased, so the picture glides instead of twitching.
      if(!next.why)g=g?{cx:g.cx+(next.cx-g.cx)*0.25,top:g.top+(next.top-g.top)*0.25,zoom:g.zoom+(next.zoom-g.zoom)*0.12}:next;
      if(g){
        cc.putImageData(pixels,0,0);
        qc.globalCompositeOperation='copy';qc.drawImage(photo,0,0);qc.globalCompositeOperation='destination-in';qc.drawImage(cutout,0,0,w,h);
        popOut(c,photo,person,g.cx,g.top,g.zoom);
      }
    }
    if(!g){const s=POP/Math.min(w,h);c.save();c.beginPath();c.arc(R,TALL-R,R,0,7);c.clip();c.drawImage(photo,R-w*s/2,TALL-R-h*s/2,w*s,h*s);c.restore();}
    at=()=>{
      // A square of the full-size picture, with room above their head.
      const W=v.videoWidth,H=v.videoHeight,side=Math.min(W,H),fit=(n,max)=>Math.max(0,Math.min(max,n));
      let x=fit(g?g.cx/k-side/2:(W-side)/2,W-side),y=fit(view==='cropped'?0:g?g.top/k-side*HEADROOM:(H-side)/2,H-side);
      if(flip)x=W-x-side;
      const shot=canvas(side,side),t=shot.getContext('2d');
      if(flip){t.translate(side,0);t.scale(-1,1);}
      t.drawImage(v,x,y,side,side,0,0,side,side);
      return shot.toDataURL('image/jpeg',0.92);
    };
    tell(view);
  }
  step();
}
window.__live=live;
window.__snap=()=>{if(at)send({type:'snap',photo:at()});};
let queue=Promise.resolve();
window.__cut=function(job){queue=queue.then(async()=>{
  try{const r=await cut(job);send(r.why?{type:'problem',id:job.id,why:r.why}:{type:'done',id:job.id,pop:r.pop,flat:r.flat});}
  catch(e){send({type:'problem',id:job.id,why:'failed',detail:String(e&&e.message||e)});}
});};
window.addEventListener('message',e=>{if(e.source!==parent||!e.data)return;if(e.data.cut)window.__cut(e.data.cut);if('live' in e.data)live(e.data.live);if(e.data.snap)window.__snap();});
// A dropped connection shouldn't cost them the pop out.
load().catch(()=>load()).then(()=>send({type:'ready'}),e=>send({type:'problem',id:null,why:'failed',detail:String(e&&e.message||e)}));
</script></body></html>`;
}
