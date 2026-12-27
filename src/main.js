const start={lng:73.0790,lat:31.4180};
const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:[start.lng,start.lat],zoom:15.7,pitch:62,bearing:0,antialias:true,interactive:true,attributionControl:true});
map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),'bottom-left');
let speed=0,heading=0,steer=0,paused=true,started=false;
const keys={};
addEventListener('keydown',e=>{keys[e.code]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();if(e.code==='Escape')togglePause()});
addEventListener('keyup',e=>keys[e.code]=false);
function toast(s){const t=document.querySelector('#toast');t.textContent=s;t.style.opacity=1;clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.style.opacity=0,2200)}
function add3DBuildings(){
 if(!map.getStyle())return;
 const layers=map.getStyle().layers||[];
 const buildingLayer=layers.find(l=>/building/i.test(l['source-layer']||'')&&l.source);
 if(!buildingLayer){document.querySelector('#mapstatus').textContent='Map loaded · building layer not exposed by current style';return}
 if(map.getLayer('faisalabad-3d-buildings'))return;
 const before=layers.find(l=>l.type==='symbol'&&l.layout&&l.layout['text-field']);
 map.addLayer({id:'faisalabad-3d-buildings',source:buildingLayer.source,'source-layer':buildingLayer['source-layer'],type:'fill-extrusion',minzoom:14,filter:['!=',['get','hide_3d'],'true'],paint:{
 'fill-extrusion-color':['interpolate',['linear'],['coalesce',['get','render_height'],['get','height'],8],0,'#c7c0ad',20,'#b7b3a5',60,'#999d98'],
 'fill-extrusion-height':['coalesce',['to-number',['get','render_height']],['to-number',['get','height']],8],
 'fill-extrusion-base':['coalesce',['to-number',['get','render_min_height']],0],
 'fill-extrusion-opacity':0.88
 }},before?before.id:undefined);
 document.querySelector('#mapstatus').textContent='Real map loaded · 3D building layer enabled where mapped';
}
map.on('load',()=>{add3DBuildings();map.on('styledata',()=>{if(!map.getLayer('faisalabad-3d-buildings'))add3DBuildings()})});
map.on('error',e=>{if(e.error)console.warn('Map:',e.error)});
let lng=start.lng,lat=start.lat,lastTime=performance.now(),frameId;
function togglePause(){if(!started)return;paused=!paused;document.querySelector('#pausebtn').textContent=paused?'RESUME':'PAUSE';toast(paused?'Game paused':'Back to driving')}
function tick(now){
 frameId=requestAnimationFrame(tick);if(paused||!started){lastTime=now;return}
 const dt=Math.min(.05,(now-lastTime)/1000||.016);lastTime=now;
 const accel=keys.KeyW||keys.ArrowUp,brake=keys.KeyS||keys.ArrowDown,left=keys.KeyA||keys.ArrowLeft,right=keys.KeyD||keys.ArrowRight;
 if(accel)speed=Math.min(28,speed+8.5*dt);else speed*=Math.pow(.985,dt*60);
 if(brake)speed=Math.max(-7,speed-15*dt);if(keys.Space)speed*=Math.pow(.90,dt*60);
 const target=(left?1:0)-(right?1:0);steer+=(target-steer)*Math.min(1,dt*7);
 heading+=(steer*speed*.052*dt);
 const metersPerSec=speed;const dx=Math.sin(heading)*metersPerSec*dt,dz=Math.cos(heading)*metersPerSec*dt;
 lat+=dz/111320;lng+=dx/(111320*Math.cos(lat*Math.PI/180));
 // Keep map in a following chase-camera composition. Bearing rotates the city around the car.
 map.jumpTo({center:[lng,lat],bearing:heading*180/Math.PI,pitch:62,zoom:16.1});
 document.querySelector('#speed').textContent=Math.round(Math.abs(speed)*3.6);
 document.querySelector('#gear').textContent=speed<-.2?'R':speed>.2?'D':'N';
 document.querySelector('#coords').textContent=lat.toFixed(5)+', '+lng.toFixed(5);
 const dLng=lng-start.lng,dLat=lat-start.lat;
 document.querySelector('#area').textContent=Math.hypot(dLng*95000,dLat*111000)<350?'Ghanta Ghar district':Math.abs(dLng)>.018?'Canal / east-west city roads':Math.abs(dLat)>.018?'Outer Faisalabad streets':'Central Faisalabad';
 document.querySelector('#car').style.transform='translate(-50%,-50%) rotate('+(-steer*13)+'deg)';
}
document.querySelector('#startbtn').onclick=()=>{started=true;paused=false;document.querySelector('#start').style.display='none';map.resize();lastTime=performance.now();requestAnimationFrame(tick);toast('Engine started · Ghanta Ghar')};
document.querySelector('#pausebtn').onclick=togglePause;
function bindTouch(id,code){const b=document.getElementById(id);b.addEventListener('pointerdown',e=>{e.preventDefault();keys[code]=true});['pointerup','pointerleave','pointercancel'].forEach(ev=>b.addEventListener(ev,()=>keys[code]=false))}
bindTouch('gas','ArrowUp');bindTouch('brake','ArrowDown');bindTouch('left','ArrowLeft');bindTouch('right','ArrowRight');
map.on('idle',()=>{if(map.getZoom()>14.5)document.querySelector('#mapstatus').textContent='Live OpenStreetMap city tiles active · zoom for buildings'});
