import { EARTH } from '@/lib/globe/earth';
import { stopMs, TOUR, type JourneyStop } from '@/lib/journey';

export type GlobeConfig = {
  stops: JourneyStop[];
  /** Indexes into `stops` that the camera visits. */
  tour: number[];
  /** Where the middle of the globe sits, and its radius seen whole, in points. */
  middle: { x: number; y: number };
  radius: number;
  /** Go straight to the end, for people who turn motion down. */
  still: boolean;
  colors: { sky: string; rim: string; pin: string; pinDot: string; route: string };
};

/** What the page is told. */
export type GlobeCommand =
  | { type: 'go'; stop: number }
  | { type: 'spin'; dx: number; dy: number }
  | { type: 'fling'; vx: number; vy: number }
  /** Closer or further by `by` times, around the spot under the fingers, in points from the page's top left. */
  | { type: 'zoom'; by: number; x: number; y: number }
  /** Stop where the whole trip can be seen and send a picture of it. */
  | { type: 'picture' };

/** What the page tells the app. */
export type GlobeEvent =
  | { type: 'ready' }
  /** The camera has got to a stop. */
  | { type: 'stop'; stop: number }
  | { type: 'leave' }
  /** A pin landed, by its stop. */
  | { type: 'land'; stop: number }
  | { type: 'done' }
  | { type: 'picture'; uri: string }
  | { type: 'error'; message: string };

/**
 * The earth at night, turning from city to city while pins drop. One shader draws the globe and a plain canvas over it
 * draws the pins and routes. Everything is in the page, so it needs no connection.
 */
export function globePage(config: GlobeConfig) {
  const timing = { intro: TOUR.intro, stop: stopMs(config.tour.length), outro: TOUR.outro };
  // A city's name can't close the script it's written in.
  const data = JSON.stringify({ ...config, timing }).replace(/</g, '\\u003c');
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;height:100%;overflow:hidden;background:${config.colors.sky};-webkit-user-select:none;user-select:none;touch-action:none}canvas{position:fixed;left:0;top:0;width:100%;height:100%}</style>
</head><body><canvas id="earth"></canvas><canvas id="pins"></canvas><script>
(function(){
var C=${data};
function send(m){var s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else parent.postMessage(s,'*');}
window.onerror=function(m){send({type:'error',message:String(m)});};
var earth=document.getElementById('earth'),over=document.getElementById('pins'),pen=over.getContext('2d');
var gl=earth.getContext('webgl2',{antialias:false,alpha:false});
if(!gl){send({type:'error',message:'no webgl2'});return;}
var RAD=Math.PI/180,W=0,H=0,GD=1,PD=1;

// The globe: every pixel works out which bit of the earth it's looking at.
function shader(type,src){var s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)||'shader');return s;}
var prog=gl.createProgram();
gl.attachShader(prog,shader(gl.VERTEX_SHADER,'#version 300 es\\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,[
'#version 300 es','precision highp float;','uniform sampler2D t;uniform vec2 mid;uniform float r,px,shown;uniform vec2 at;uniform vec3 sky,rim;out vec4 o;',
'float hash(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}',
'void main(){',
' vec2 q=(gl_FragCoord.xy-mid)/r;float d=length(q);',
' vec3 col=sky;',
' vec2 cell=floor(gl_FragCoord.xy/(px*26.));vec2 in_=gl_FragCoord.xy/(px*26.)-cell;',
' float h=hash(cell);if(h>.86){vec2 c=vec2(hash(cell+3.),hash(cell+7.))*.8+.1;col+=vec3(.75,.85,.82)*smoothstep(.034,.0,length(in_-c))*(h-.8)*3.2;}',
' float out_=max(d-1.,0.)*r/px;',
' col+=rim*(exp(-out_/9.)*.55+exp(-out_/38.)*.3);',
' if(d<1.){',
'  float z=sqrt(1.-d*d),s=sin(at.x),c=cos(at.x);',
'  float y=q.y*c+z*s,w=z*c-q.y*s;',
'  vec2 uv=vec2((at.y+atan(q.x,w))/6.2831853+.5,.5-asin(clamp(y,-1.,1.))/3.1415927);',
'  vec2 dx=dFdx(uv),dy=dFdy(uv);dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);',
'  vec3 g=textureGrad(t,uv,dx*.8,dy*.8).rgb;',
'  float light=dot(vec3(q,z),normalize(vec3(-.45,.55,.8)));',
'  g*=.42+.9*max(light,0.);',
'  g+=rim*pow(1.-z,3.2)*(.55+.5*max(light,0.));',
'  col=mix(col,g,smoothstep(0.,1.6*px/r,1.-d));',
' }',
' o=vec4(mix(sky,col,shown),1.);',
'}'].join('\\n')));
gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(prog)||'link');
gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
var corner=gl.getAttribLocation(prog,'p');gl.enableVertexAttribArray(corner);gl.vertexAttribPointer(corner,2,gl.FLOAT,false,0,0);
var U={};['mid','r','px','shown','at','sky','rim'].forEach(function(n){U[n]=gl.getUniformLocation(prog,n);});
function rgb(h){return[1,3,5].map(function(i){return parseInt(h.slice(i,i+2),16)/255;});}
gl.uniform3fv(U.sky,rgb(C.colors.sky));gl.uniform3fv(U.rim,rgb(C.colors.rim));

function size(){
  var dpr=window.devicePixelRatio||1;W=innerWidth;H=innerHeight;GD=Math.min(dpr,2);PD=Math.min(dpr,3);
  earth.width=Math.round(W*GD);earth.height=Math.round(H*GD);over.width=Math.round(W*PD);over.height=Math.round(H*PD);
  gl.viewport(0,0,earth.width,earth.height);
}
size();addEventListener('resize',function(){size();wake();});

// Places on the globe are unit vectors: x to the right of 0°, y north, z out through 0°, 0°.
function vec(lat,lng){var a=lat*RAD,b=lng*RAD,c=Math.cos(a);return[c*Math.sin(b),Math.sin(a),c*Math.cos(b)];}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function unit(a){var l=Math.hypot(a[0],a[1],a[2])||1;return[a[0]/l,a[1]/l,a[2]/l];}
function between(a,b){return Math.acos(Math.max(-1,Math.min(1,dot(a,b))));}
function slerp(a,b,t){var w=between(a,b);if(w<1e-4)return a;if(w>3.13)b=unit([b[0]+.02,b[1]+.02,b[2]]);w=between(a,b);var s=Math.sin(w),p=Math.sin((1-t)*w)/s,q=Math.sin(t*w)/s;return[a[0]*p+b[0]*q,a[1]*p+b[1]*q,a[2]*p+b[2]*q];}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function ease(t){return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;}
function settle(t){return 1-Math.pow(1-t,3);}

var stops=C.stops.map(function(s){return{at:vec(s.lat,s.lng),pins:s.pins.map(function(p){return{at:vec(p.lat,p.lng),big:1+Math.min(.45,Math.log2(p.count)*.11),drop:-1,told:false};})};});
var CLOSE=stops.length>1?4:4.6,NEAREST=9,FURTHEST=.85;
// Where the whole trip fits: over the middle of the stops, as close as the furthest one allows.
var whole=(function(){
  if(stops.length===1)return{at:stops[0].at,zoom:CLOSE};
  var sum=[0,0,0];stops.forEach(function(s){sum=[sum[0]+s.at[0],sum[1]+s.at[1],sum[2]+s.at[2]];});
  var mid=Math.hypot(sum[0],sum[1],sum[2])<.05*stops.length?stops[0].at:unit(sum);
  var lat=clamp(Math.asin(mid[1])/RAD,-50,50),lng=Math.atan2(mid[0],mid[2])/RAD;mid=vec(lat,lng);
  var far=0;stops.forEach(function(s){far=Math.max(far,between(mid,s.at));});
  if(far<=1.1)return{at:mid,zoom:clamp(.72/Math.sin(Math.max(far,.02)),1,CLOSE)};
  // No one side of the earth has them all, so it's the side with the most, and it keeps turning to show the rest.
  var best=mid,most=-1;
  stops.forEach(function(a,i){stops.slice(i).forEach(function(b){
    if(between(a.at,b.at)>2.4)return;
    var m=unit([a.at[0]+b.at[0],a.at[1]+b.at[1],a.at[2]+b.at[2]]),n=0;m=vec(clamp(Math.asin(m[1])/RAD,-35,35),Math.atan2(m[0],m[2])/RAD);
    stops.forEach(function(s){n+=clamp((dot(m,s.at)-.12)*2.2,0,1);});
    if(n>most){most=n;best=m;}
  });});
  return{at:best,zoom:1,wide:true};
})();
var first=stops[C.tour[0]].at;
var cam={at:vec(clamp(Math.asin(first[1])/RAD*.4,-30,30),Math.atan2(first[0],first[2])/RAD-150),zoom:.62},shown=0;
var flight=null,routes=[],begun=0,spin={x:0,y:0},idle=false,finished=false,loaded=false,frame=0,last=0,touched=false;
var queue=[];

function look(){return{lat:Math.asin(clamp(cam.at[1],-1,1)),lng:Math.atan2(cam.at[0],cam.at[2])};}
function fly(to,zoom,ms,done,now){
  var far=between(cam.at,to);
  // Longer trips pull further back on the way, like going up before coming down.
  var out=Math.max(0,Math.log(Math.sqrt(cam.zoom*zoom))-Math.log(clamp(1.5/Math.max(far,.25),.95,CLOSE)));
  flight={from:cam.at,to:to,z0:Math.log(cam.zoom),z1:Math.log(zoom),out:out,start:now,ms:ms,done:done};spin.x=spin.y=0;idle=false;
}
function later(at,run){queue.push({at:at,run:run});queue.sort(function(a,b){return a.at-b.at;});}
function drop(stop,now,over_){
  var pins=stops[stop].pins,gap=Math.min(110,over_/pins.length);
  pins.forEach(function(p,i){if(p.drop<0)p.drop=now+i*gap;});
}
function tour(now){
  var n=C.tour.length,flyMs=Math.min(1250,C.timing.stop*.52),t=now+C.timing.intro*.35;
  C.tour.forEach(function(stop,i){
    var lead=i?flyMs:flyMs+C.timing.intro*.65,at=i?now+C.timing.intro+i*C.timing.stop:t;
    later(at,function(n0){
      if(i){send({type:'leave'});routes.push({a:stops[C.tour[i-1]].at,b:stops[stop].at,start:n0,ms:lead});}
      fly(stops[stop].at,CLOSE,lead,null,n0);
    });
    later(at+lead*.8,function(n0){send({type:'stop',stop:stop});drop(stop,n0,700);});
  });
  later(now+C.timing.intro+n*C.timing.stop,function(n0){
    if(stops.length===1){finish(n0);return;}
    send({type:'leave'});
    fly(whole.at,whole.zoom,1500,null,n0);
    // The cities it didn't have time for.
    stops.forEach(function(s,i){if(s.pins[0].drop<0)drop(i,n0+500+(i%12)*60,300);});
    later(n0+C.timing.outro,finish);
  });
}
function finish(){if(finished)return;finished=true;idle=true;send({type:'done'});}
/** Everything where it ends up, at once. */
function skip(){
  queue=[];flight=null;shown=1;
  stops.forEach(function(s,i){s.pins.forEach(function(p){if(!p.told){p.told=true;send({type:'land',stop:i});}p.drop=0;});});
  routes=[];C.tour.forEach(function(stop,i){if(i)routes.push({a:stops[C.tour[i-1]].at,b:stops[stop].at,start:-1e9,ms:1});});
  if(!finished){send({type:'leave'});finish();}
}

function project(p,lift){
  var l=look(),s=Math.sin(l.lat),c=Math.cos(l.lat),sl=Math.sin(l.lng),cl=Math.cos(l.lng);
  var x=p[0]*cl-p[2]*sl,w=p[0]*sl+p[2]*cl,y=p[1]*c-w*s,z=p[1]*s+w*c,r=C.radius*cam.zoom*(lift||1);
  return{x:C.middle.x+x*r,y:C.middle.y-y*r,z:z,nx:x,ny:-y,seen:z>0||Math.hypot(x,y)*(lift||1)>1};
}
function drawRoute(rt,now){
  var t=ease(clamp((now-rt.start)/rt.ms,0,1)),far=between(rt.a,rt.b),steps=Math.max(16,Math.ceil(far*40)),high=clamp(far*.16,.004,.24);
  pen.lineWidth=1.6;pen.lineCap='round';pen.strokeStyle=C.colors.route;
  var prev=null;
  for(var i=0;i<=steps*t;i++){
    var k=i/steps,p=project(slerp(rt.a,rt.b,k),1+Math.sin(Math.PI*k)*high);
    if(prev&&p.seen&&prev.seen){pen.globalAlpha=t<1?.35+.65*Math.pow(k/t,3):.42;pen.beginPath();pen.moveTo(prev.x,prev.y);pen.lineTo(p.x,p.y);pen.stroke();}
    prev=p;
  }
  if(t<1&&prev&&prev.seen){pen.globalAlpha=1;pen.fillStyle='#fff';pen.shadowColor=C.colors.route;pen.shadowBlur=12*PD;pen.beginPath();pen.arc(prev.x,prev.y,2.6,0,7);pen.fill();pen.shadowBlur=0;}
  pen.globalAlpha=1;
}
var FALL=430;
function drawPins(now){
  var list=[];
  stops.forEach(function(s,i){s.pins.forEach(function(p){if(p.drop>=0&&now>=p.drop){var q=project(p.at);if(q.z>.04){q.pin=p;q.stop=i;list.push(q);}else if(now-p.drop>=FALL&&!p.told){p.told=true;send({type:'land',stop:i});}}});});
  list.sort(function(a,b){return a.y-b.y;});
  var scale=.62+.38*clamp((cam.zoom-1)/2.4,0,1);
  list.forEach(function(q){
    var age=now-q.pin.drop,t=clamp(age/FALL,0,1),after=age-FALL;
    if(t<1)return;
    if(!q.pin.told){q.pin.told=true;send({type:'land',stop:q.stop});}
    if(after<760){
      var k=after/760;pen.globalAlpha=(1-k)*.8;pen.strokeStyle=C.colors.route;pen.lineWidth=1.8*(1-k)+.3;
      pen.beginPath();pen.ellipse(q.x,q.y,4+30*settle(k),(4+30*settle(k))*.62,0,0,7);pen.stroke();pen.globalAlpha=1;
    }
  });
  list.forEach(function(q){
    var age=now-q.pin.drop,t=clamp(age/FALL,0,1),after=age-FALL,s=scale*q.pin.big*clamp(q.z*4,.4,1);
    var y=q.y-(1-t*t)*Math.min(320,q.y+40);
    // It lands a little squashed and stands back up.
    var give=after>0&&after<420?Math.sin(after/420*Math.PI*2.2)*Math.exp(-after/130)*.34:0;
    if(t<1){
      var trail=pen.createLinearGradient(0,y-150*t-20,0,y);trail.addColorStop(0,'rgba(255,255,255,0)');trail.addColorStop(1,'rgba(255,236,190,.55)');
      pen.fillStyle=trail;pen.fillRect(q.x-1.1,y-150*t-20,2.2,150*t+4);
    }else{
      pen.fillStyle='rgba(0,0,0,.35)';pen.beginPath();pen.ellipse(q.x+2*s,q.y,5*s,2.2*s,0,0,7);pen.fill();
    }
    pen.save();pen.translate(q.x,y);pen.rotate(q.nx*.5);pen.scale(s*(1+give),s*(1-give));pen.globalAlpha=clamp(age/90,0,1);
    pen.beginPath();pen.moveTo(0,0);pen.bezierCurveTo(-3,-7,-9,-11,-9,-18);pen.arc(0,-18,9,Math.PI,0);pen.bezierCurveTo(9,-11,3,-7,0,0);
    pen.fillStyle=C.colors.pin;pen.fill();pen.lineWidth=1;pen.strokeStyle='rgba(20,8,4,.45)';pen.stroke();
    pen.beginPath();pen.arc(0,-18,3.6,0,7);pen.fillStyle=C.colors.pinDot;pen.fill();
    pen.restore();
  });
}
function draw(now){
  var l=look();
  gl.uniform2f(U.mid,C.middle.x*GD,earth.height-C.middle.y*GD);gl.uniform1f(U.r,C.radius*cam.zoom*GD);gl.uniform1f(U.px,GD);
  gl.uniform1f(U.shown,shown);gl.uniform2f(U.at,l.lat,l.lng);gl.drawArrays(gl.TRIANGLES,0,3);
  pen.setTransform(PD,0,0,PD,0,0);pen.clearRect(0,0,W,H);
  routes.forEach(function(r){drawRoute(r,now);});drawPins(now);
}
function turn(dx,dy){var l=look(),r=C.radius*cam.zoom;cam.at=vec(clamp(l.lat/RAD+dy/r/RAD,-80,80),(l.lng-dx/r/Math.max(.35,Math.cos(l.lat)))/RAD);}
function wake(){if(!frame&&loaded)frame=requestAnimationFrame(step);}
function step(real){
  frame=0;
  // A stall slows the trip down instead of skipping part of it.
  var dt=last?Math.min(100,real-last):16;last=real;clock+=dt;var now=clock;
  while(queue.length&&queue[0].at<=now)queue.shift().run(now);
  if(shown<1)shown=Math.min(1,shown+dt/700);
  if(flight){
    var f=flight,t=clamp((now-f.start)/f.ms,0,1),k=ease(t);
    cam.at=unit(slerp(f.from,f.to,k));cam.zoom=Math.exp(f.z0+(f.z1-f.z0)*k-f.out*Math.pow(Math.sin(Math.PI*k),1.4));
    if(t>=1){flight=null;if(f.done)f.done(now);}
  }else if(Math.abs(spin.x)+Math.abs(spin.y)>4){
    turn(spin.x*dt/1000,spin.y*dt/1000);var drag=Math.exp(-dt/420);spin.x*=drag;spin.y*=drag;
  }else if(idle&&!touched&&whole.wide&&!C.still)turn(-dt*.012,0);
  draw(now);wake();
}
var clock=0;
window.__globe=function(m){
  if(!loaded&&m.type!=='picture')return;
  if(m.type==='spin'){if(!finished)skip();flight=null;touched=true;spin.x=spin.y=0;turn(m.dx,m.dy);}
  else if(m.type==='zoom'){
    if(!finished)skip();flight=null;touched=true;spin.x=spin.y=0;
    var to=clamp(cam.zoom*m.by,FURTHEST,NEAREST),by=to/cam.zoom,fx=m.x-C.middle.x,fy=m.y-C.middle.y,reach=C.radius*cam.zoom*.9,off=Math.hypot(fx,fy);
    // Fingers out past the edge of the globe zoom around the edge.
    if(off>reach){fx*=reach/off;fy*=reach/off;}
    cam.zoom=to;turn(fx*(1-by),fy*(1-by));
  }
  else if(m.type==='fling'){spin.x=clamp(m.vx,-2600,2600);spin.y=clamp(m.vy,-2600,2600);}
  else if(m.type==='go'){if(!finished)skip();touched=true;var s=stops[m.stop];if(s){if(C.still){cam.at=s.at;cam.zoom=CLOSE;spin.x=spin.y=0;}else fly(s.at,CLOSE,1100,null,clock);}}
  else if(m.type==='picture'){
    if(!loaded){wanted=true;return;}
    skip();cam.at=whole.at;cam.zoom=whole.zoom;spin.x=spin.y=0;touched=true;draw(clock+5000);
    var c=document.createElement('canvas');c.width=over.width;c.height=over.height;var p=c.getContext('2d');
    p.drawImage(earth,0,0,c.width,c.height);p.drawImage(over,0,0);
    send({type:'picture',uri:c.toDataURL('image/jpeg',.92)});
  }
  wake();
};
var wanted=false;
addEventListener('message',function(e){if(e.source===parent&&typeof e.data==='string'){try{window.__globe(JSON.parse(e.data));}catch(err){}}});
var img=new Image();
img.onerror=function(){send({type:'error',message:'the earth did not load'});};
img.onload=function(){
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  loaded=true;send({type:'ready'});
  if(C.still){skip();cam.at=whole.at;cam.zoom=whole.zoom;}else tour(0);
  if(wanted)window.__globe({type:'picture'});
  wake();
};
img.src=${JSON.stringify(EARTH)};
})();
</script></body></html>`;
}
