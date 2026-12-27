import * as THREE from 'https://unpkg.com/three@0.160.0/build/three.module.js';

const mount=document.querySelector('#game');
const scene=new THREE.Scene();scene.background=new THREE.Color(0x9bb7c4);scene.fog=new THREE.Fog(0x9bb7c4,450,2600);
const camera=new THREE.PerspectiveCamera(60,innerWidth/innerHeight,.1,12000);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;mount.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xe5f5ff,0x68735e,1.9));
const sun=new THREE.DirectionalLight(0xffedcf,2.1);sun.position.set(-500,900,450);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);scene.add(sun);
const mat=(c,r=.88)=>new THREE.MeshStandardMaterial({color:c,roughness:r});
const ground=new THREE.Mesh(new THREE.PlaneGeometry(20000,20000),mat(0x9caa8c));ground.rotation.x=-Math.PI/2;ground.position.y=-.25;ground.receiveShadow=true;scene.add(ground);
const city=new THREE.Group();scene.add(city);
const roadMat=mat(0x353b3e),buildingMats=[0xc9b99d,0xd4c9b2,0xb7b9b1,0xc3a88d,0xd9d0bd,0x9eaaa5].map(c=>mat(c));
const origin={lat:31.4180,lon:73.0790}; // Ghanta Ghar vicinity
const METERS_PER_DEG_LAT=111320;
function project(lat,lon){const x=(lon-origin.lon)*METERS_PER_DEG_LAT*Math.cos(origin.lat*Math.PI/180);const z=-(lat-origin.lat)*METERS_PER_DEG_LAT;return new THREE.Vector2(x,z)}
function unproject(x,z){return {lat:origin.lat-z/METERS_PER_DEG_LAT,lon:origin.lon+x/(METERS_PER_DEG_LAT*Math.cos(origin.lat*Math.PI/180))}}
const overpass=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
async function queryOverpass(q){let last;for(const url of overpass){try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'data='+encodeURIComponent(q)});if(!r.ok)throw Error('Overpass '+r.status);return await r.json()}catch(e){last=e}}throw last||Error('Map service unavailable')}
function getTags(e){return e.tags||{}}
function coordsForWay(e,nodes){return (e.geometry||[]).map(p=>project(p.lat,p.lon))}
function addRoadLine(points,width=6){if(points.length<2)return;const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p.x,.03,p.y)));const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,Math.max(8,points.length*2),width/2,5,false),roadMat);mesh.receiveShadow=true;city.add(mesh)}
function addBuilding(points,tags){if(points.length<3)return;const shape=new THREE.Shape();shape.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)shape.lineTo(points[i].x,points[i].y);shape.closePath();const rawH=parseFloat(tags['height']);const levels=parseFloat(tags['building:levels']);const h=Number.isFinite(rawH)?Math.max(3,Math.min(rawH,65)):Number.isFinite(levels)?Math.max(3,Math.min(levels*3.1,55)):5.5+Math.random()*5;
const geo=new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false});geo.rotateX(Math.PI/2);geo.translate(0,h,0);const mesh=new THREE.Mesh(geo,buildingMats[Math.floor(Math.random()*buildingMats.length)]);mesh.castShadow=true;mesh.receiveShadow=true;city.add(mesh)}
let loadedBounds=null,roadCount=0,buildingCount=0,landmarkCount=0;
function clearCity(){while(city.children.length){const o=city.children.pop();o.geometry?.dispose();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material?.dispose()}roadCount=buildingCount=0}
async function loadRealMap(){
 document.querySelector('#mapstate').textContent='Loading…';document.querySelector('#coverage').textContent='Requesting OSM features around the city centre…';
 clearCity();
 // Find a tagged administrative boundary first; do not silently substitute district data.
 const boundaryQ=`[out:json][timeout:35];(relation["boundary"="administrative"]["name"~"Faisalabad",i];way["boundary"="administrative"]["name"~"Faisalabad",i];);out tags geom;`;
 let boundary=null;
 try{
   const b=await queryOverpass(boundaryQ);
   const candidates=(b.elements||[]).filter(e=>{const t=getTags(e);const nm=(t.name||'').toLowerCase();return nm.includes('faisalabad')&&(t.admin_level||'')!==''});
   candidates.sort((a,b)=>{const la=Number(a.tags.admin_level),lb=Number(b.tags.admin_level);return lb-la});
   boundary=candidates[0]||null;
 }catch(e){console.warn('Boundary lookup:',e)}
 // If a municipality-level boundary is not confirmed, use a transparent 5.5km starter radius around Ghanta Ghar.
 // The UI labels this as a starter area, not the complete municipal boundary.
 let south=origin.lat-.055,north=origin.lat+.055,west=origin.lon-.058,east=origin.lon+.058;
 let boundaryLabel='Boundary not verified in OSM; showing a 5.5 km starter area around Ghanta Ghar.';
 if(boundary){
   const pts=boundary.geometry||[];
   if(pts.length>10){const lats=pts.map(p=>p.lat),lons=pts.map(p=>p.lon);south=Math.min(...lats);north=Math.max(...lats);west=Math.min(...lons);east=Math.max(...lons);
   const lev=Number(boundary.tags.admin_level);boundaryLabel=`OSM boundary candidate: ${boundary.tags.name} (admin_level ${boundary.tags.admin_level}). This is a candidate, not independently verified as the legal Municipal Corporation boundary.`}
 }
 loadedBounds={south,north,west,east};
 const q=`[out:json][timeout:90];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road)$"](${south},${west},${north},${east});way["building"](${south},${west},${north},${east}););out geom;`;
 try{
  const data=await queryOverpass(q);
  for(const e of data.elements||[]){if(e.type!=='way'||!e.geometry)continue;const tags=getTags(e);const pts=coordsForWay(e,null);
    if(tags.highway){const width=tags.highway==='primary'?9:tags.highway==='secondary'?7:tags.highway==='tertiary'?5:3.2;addRoadLine(pts,width);roadCount++}
    else if(tags.building){addBuilding(pts,tags);buildingCount++}
  }
  document.querySelector('#mapstate').textContent='OSM loaded';
  document.querySelector('#coverage').textContent=`${boundaryLabel}\n\nMapped features: ${roadCount.toLocaleString()} road segments and ${buildingCount.toLocaleString()} building footprints. Extent: ${(north-south)*111.32|0} × ${(east-west)*95|0} km (bounding rectangle).`;
  document.querySelector('#location').textContent='Ghanta Ghar district · Faisalabad';
 }catch(e){document.querySelector('#mapstate').textContent='Map error';document.querySelector('#coverage').textContent='Could not load live OSM data: '+e.message+'. Try again later.';throw e}
}

// Clock tower landmark as a visual anchor, not a surveyed photogrammetry model.
const landmark=new THREE.Group();const towerBody=new THREE.Mesh(new THREE.BoxGeometry(10,18,10),mat(0xc9a978));towerBody.position.y=9;landmark.add(towerBody);const roof=new THREE.Mesh(new THREE.ConeGeometry(7,7,4),mat(0x7d4d38));roof.position.y=21;landmark.add(roof);landmark.position.set(0,0,0);scene.add(landmark);
const car=new THREE.Group();scene.add(car);const bodyMat=mat(0x176fbd,.35),glass=mat(0x203b49,.25),rubber=mat(0x17191b);
const body=new THREE.Mesh(new THREE.BoxGeometry(2.2,.72,4.35),bodyMat);body.position.y=.95;body.castShadow=true;car.add(body);const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.7,.86,2.1),glass);cabin.position.set(0,1.68,-.25);car.add(cabin);
let wheels=[];for(const x of [-1.12,1.12])for(const z of [-1.4,1.4]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.43,.43,.28,18),rubber);w.rotation.z=Math.PI/2;w.position.set(x,.48,z);car.add(w);wheels.push(w)}
car.position.set(0,0,12);
const keys={};addEventListener('keydown',e=>{keys[e.code]=true;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault()});addEventListener('keyup',e=>keys[e.code]=false);
let speed=0,steer=0,heading=0,camYaw=0,camPitch=.22,drag=false,lx=0,ly=0;
renderer.domElement.addEventListener('pointerdown',e=>{drag=true;lx=e.clientX;ly=e.clientY;renderer.domElement.setPointerCapture(e.pointerId)});renderer.domElement.addEventListener('pointerup',()=>drag=false);
renderer.domElement.addEventListener('pointermove',e=>{if(!drag)return;camYaw-=(e.clientX-lx)*.006;camPitch=Math.max(.08,Math.min(.65,camPitch+(e.clientY-ly)*.003));lx=e.clientX;ly=e.clientY});
renderer.domElement.addEventListener('wheel',e=>camera.userData.dist=Math.max(8,Math.min(40,(camera.userData.dist||15)+e.deltaY*.015)));
const mini=document.querySelector('#minimap'),ctx=mini.getContext('2d');
function drawMini(){ctx.fillStyle='#182a30';ctx.fillRect(0,0,220,160);ctx.strokeStyle='#88948f';ctx.lineWidth=1;for(let v=8;v<220;v+=22){ctx.beginPath();ctx.moveTo(v,0);ctx.lineTo(v,160);ctx.stroke()}ctx.fillStyle='#6be0ac';ctx.beginPath();ctx.arc(110+car.position.x*.045,80+car.position.z*.045,4,0,Math.PI*2);ctx.fill();ctx.fillStyle='white';ctx.font='10px sans-serif';ctx.fillText('GHANTA GHAR',8,13)}
function animate(){requestAnimationFrame(animate);const a=keys.KeyW||keys.ArrowUp,b=keys.KeyS||keys.ArrowDown,l=keys.KeyA||keys.ArrowLeft,r=keys.KeyD||keys.ArrowRight;if(a)speed=Math.min(45,speed+.19);else speed*=.988;if(b)speed=Math.max(-11,speed-.32);if(keys.Space)speed*=.91;steer+=(((l?1:0)-(r?1:0))-steer)*.1;heading+=steer*speed*.0017;car.rotation.y=heading;car.position.x+=Math.sin(heading)*speed*.075;car.position.z+=Math.cos(heading)*speed*.075;wheels.forEach(w=>w.rotation.x-=speed*.07);
const d=camera.userData.dist||15,ang=heading+camYaw;const desired=new THREE.Vector3(car.position.x-Math.sin(ang)*d,car.position.y+4+d*camPitch,car.position.z-Math.cos(ang)*d);camera.position.lerp(desired,.12);camera.lookAt(car.position.x,1,car.position.z);
document.querySelector('#speed').textContent=Math.round(Math.abs(speed)*3.2);document.querySelector('#gear').textContent=speed<-.5?'R':speed>.5?'D':'N';const ll=unproject(car.position.x,car.position.z);document.querySelector('#coords').textContent=`${ll.lat.toFixed(5)}, ${ll.lon.toFixed(5)}`;drawMini();renderer.render(scene,camera)}
document.querySelector('#start').onclick=()=>{document.querySelector('#loading').style.display='none';animate();loadRealMap().catch(console.error)};
document.querySelector('#reload').onclick=()=>loadRealMap().catch(console.error);
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});
