// Faisalabad Drive — 3D open-world engine.
// Real OpenStreetMap roads/buildings (OSM API) rendered in Three.js with a
// chase camera: the car drives on the road, buildings stand on both sides,
// steering turns the car (the world does not rotate around a map sprite).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { createVehicleState, stepVehicle, stepVertical, BuildingIndex, resolveMove, resolveCircleObstacle } from './physics.js?v=20261228q';
import { ORIGIN, project, unproject, parseOSM, bboxAround, osmApiUrl, nearestRoad, hashCode, buildRoadGraph } from './city-data.js?v=20261228q';
import { createLife } from './life.js?v=20261228q';
import { VEHICLE_MODELS, buildVehicleMesh, pickTrafficModel, nameLabel } from './vehicles.js?v=20261228q';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);

// ---------- Renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap; // soft blurred shadows
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
$('#game').appendChild(renderer.domElement);

const scene = new THREE.Scene();

// Ambient occlusion (SSAO): contact shading in corners, under cars,
// trees and building bases so the city gains real depth.
let composer = null;
let motionBlurPass = null;
try {
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  composer.addPass(new RenderPass(scene, camera));
  const ssao = new SSAOPass(scene, camera, innerWidth, innerHeight);
  ssao.kernelRadius = 14;
  ssao.minDistance = 0.004;
  ssao.maxDistance = 0.09;
  composer.addPass(ssao);
  // Volumetric glow (bloom on sun/lights) + speed motion blur.
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.65, 0.85);
  composer.addPass(bloom);
  motionBlurPass = new AfterimagePass(0.0);
  composer.addPass(motionBlurPass);
  composer.addPass(new OutputPass());
} catch { composer = null; }
// HDRI sky: equirectangular sky (gradient, sun, clouds, haze) used as
// background AND image-based lighting, so paint/glass reflect the sky.
{
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, '#1f5fa8');
  grad.addColorStop(0.42, '#5ea9d6');
  grad.addColorStop(0.52, '#cfe6f2');
  grad.addColorStop(0.56, '#e8e0cc');
  grad.addColorStop(1, '#8a7f63');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 2048, 1024);
  // Sun disc + glow (matches directional light direction roughly).
  const sunX = 2048 * 0.32, sunY = 1024 * 0.3;
  const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 340);
  glow.addColorStop(0, 'rgba(255,250,225,1)');
  glow.addColorStop(0.08, 'rgba(255,240,200,0.95)');
  glow.addColorStop(0.35, 'rgba(255,230,180,0.35)');
  glow.addColorStop(1, 'rgba(255,230,180,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 2048, 1024);
  // Soft clouds.
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 2048, y = 90 + Math.random() * 330;
    const w = 90 + Math.random() * 260, h = 16 + Math.random() * 34;
    const cg = ctx.createRadialGradient(x, y, 0, x, y, w / 2);
    cg.addColorStop(0, 'rgba(255,255,255,0.5)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save(); ctx.translate(x, y); ctx.scale(1, h / w); ctx.translate(-x, -y);
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.arc(x, y, w / 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const skyTex = new THREE.CanvasTexture(c);
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(skyTex).texture;
}
scene.fog = new THREE.Fog(0xa8c8d8, 220, 1400);

const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 4000);
camera.position.set(0, 8, 18);
scene.add(new THREE.HemisphereLight(0xd8ecff, 0x8a7f63, 0.5)); // HDRI does most ambient
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 9;
sun.shadow.blurSamples = 18;
sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
sun.shadow.camera.near = 10; sun.shadow.camera.far = 600;
sun.shadow.bias = -0.0004;
scene.add(sun);
scene.add(sun.target);



// Dust motes drifting in the sunlight around the car (volumetric air).
let dustPoints = null;
{
  const N = 420;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 90;
    pos[i * 3 + 1] = Math.random() * 14;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dc = document.createElement('canvas');
  dc.width = dc.height = 64;
  const dctx = dc.getContext('2d');
  const dg = dctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  dg.addColorStop(0, 'rgba(255,242,216,1)');
  dg.addColorStop(1, 'rgba(255,242,216,0)');
  dctx.fillStyle = dg; dctx.fillRect(0, 0, 64, 64);
  dustPoints = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xfff2d8, size: 0.22, map: new THREE.CanvasTexture(dc),
    transparent: true, opacity: 0.35,
    depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dustPoints);
}

// ---------- Procedural textures ----------
function canvasTexture(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  return tex;
}
const noise = (ctx, w, h, n, colors, size = 2) => {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
    ctx.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
};
const asphaltTex = canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#33373b'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 700, ['#363b40', '#31363b', '#3a3f44']);
});
const roadTex = canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#34383d'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 700, ['#373c42', '#32373d']);
  ctx.fillStyle = 'rgba(240,240,235,0.85)';
  ctx.fillRect(7, 0, 5, h); ctx.fillRect(w - 12, 0, 5, h); // edge lines
  ctx.fillStyle = 'rgba(245,220,120,0.95)';
  ctx.fillRect(w / 2 - 3, 12, 6, 104); // centre dash (v repeats every ~7 m)
});
const sidewalkTex = canvasTexture(128, 128, (ctx, w, h) => {
  ctx.fillStyle = '#a49c8d'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 260, ['#a8a28f', '#a29c8a']);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, w, h);
});
const groundTex = canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#96917f'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 800, ['#99947f', '#918c78', '#9e9987'], 3);
});
groundTex.repeat.set(220, 220);

// PBR roughness maps: grayscale value-noise (dark = smoother/shinier,
// bright = rough/matte) so light breaks up naturally on every surface.
function roughnessTexture(base, patch, blobs = 90) {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < blobs; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      const r = 14 + Math.random() * 52;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, patch);
      g.addColorStop(1, 'rgba(128,128,128,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    noise(ctx, w, h, 900, ['rgba(255,255,255,0.16)', 'rgba(0,0,0,0.16)'], 2);
  });
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
const roadRough = roughnessTexture('#d9d9d9', 'rgba(70,70,70,0.75)', 70); // damp shiny patches
const facadeRough = roughnessTexture('#e8e8e8', 'rgba(150,150,150,0.6)', 60);
const groundRough = roughnessTexture('#f2f2f2', 'rgba(170,170,170,0.55)', 80);

const facadeTex = canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#f7f3ea'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 320, ['#f2ecdf', '#ece4d2'], 4);
  // Weather stains running down the plaster.
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(120,105,80,${0.04 + Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * w, Math.random() * h * 0.5, 3 + Math.random() * 9, 40 + Math.random() * 130);
  }
  // One tile = ~12 m wide, ~12 m tall (4 floors).
  for (let floor = 0; floor < 4; floor++) {
    ctx.fillStyle = 'rgba(90,75,55,0.28)';
    ctx.fillRect(0, floor * 64 + 60, w, 4); // floor band / cornice shadow
    for (let col = 0; col < 4; col++) {
      const x = 17 + col * 61, y = 13 + floor * 64;
      ctx.fillStyle = '#8a7a5f';
      ctx.fillRect(x - 3, y - 3, 40, 48); // frame
      const lit = Math.random() < 0.15;
      ctx.fillStyle = lit ? '#ffe9b0' : '#2c3a46';
      ctx.fillRect(x, y, 34, 42);
      ctx.fillStyle = 'rgba(190,220,240,0.4)';
      ctx.fillRect(x + 3, y + 3, 12, 36); // glass reflection
      ctx.strokeStyle = 'rgba(20,26,32,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 17, y); ctx.lineTo(x + 17, y + 42);
      ctx.moveTo(x, y + 21); ctx.lineTo(x + 34, y + 21);
      ctx.stroke();
      if (Math.random() < 0.4) { // AC outdoor unit under the window
        ctx.fillStyle = '#cfd4d6';
        ctx.fillRect(x + 4, y + 45, 26, 13);
        ctx.strokeStyle = 'rgba(90,100,105,0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 4, y + 45, 26, 13);
        ctx.beginPath(); ctx.arc(x + 17, y + 51, 5, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
});


// Three more facade styles so buildings stop looking identical:
// exposed brick, bazaar shopfront, concrete with balconies.
const brickTex = canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#a86850'; ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 12) {
    for (let x = -20; x < w; x += 42) {
      ctx.fillStyle = ['#b2745a', '#9c5f46', '#aa6c52'][(x + y) % 3 === 0 ? 0 : (x + y) % 3 === 1 ? 1 : 2];
      ctx.fillRect(x + (y % 24 ? 21 : 0), y + 1, 40, 10);
    }
  }
  for (let floor = 0; floor < 4; floor++) for (let col = 0; col < 4; col++) {
    const x = 17 + col * 61, y = 13 + floor * 64;
    ctx.fillStyle = '#e8e2d2'; ctx.fillRect(x - 3, y - 3, 40, 48);
    ctx.fillStyle = '#26333e'; ctx.fillRect(x, y, 34, 42);
    ctx.fillStyle = 'rgba(190,220,240,0.35)'; ctx.fillRect(x + 3, y + 3, 12, 36);
  }
});
const shopfrontTex = canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#f3ede0'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 220, ['#eee6d4', '#e6dcc6'], 4);
  for (let floor = 0; floor < 3; floor++) for (let col = 0; col < 4; col++) {
    const x = 17 + col * 61, y = 10 + floor * 58;
    ctx.fillStyle = '#7a6a52'; ctx.fillRect(x - 3, y - 3, 40, 44);
    ctx.fillStyle = '#2c3a46'; ctx.fillRect(x, y, 34, 38);
    ctx.fillStyle = 'rgba(190,220,240,0.4)'; ctx.fillRect(x + 3, y + 3, 12, 32);
  }
  // Ground floor: open shopfronts with shutters and glass.
  ctx.fillStyle = '#5a4a38'; ctx.fillRect(0, 196, w, 8);
  for (let col = 0; col < 3; col++) {
    const x = 8 + col * 84;
    ctx.fillStyle = '#1e2a32'; ctx.fillRect(x, 204, 76, 52);
    ctx.fillStyle = 'rgba(200,230,245,0.5)'; ctx.fillRect(x + 4, 208, 26, 44);
    ctx.fillStyle = '#8a9096';
    for (let s = 0; s < 5; s++) ctx.fillRect(x + 40, 206 + s * 10, 32, 3);
  }
});
const balconyTex = canvasTexture(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#e9e4d8'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 260, ['#e2dac8', '#d8cfba'], 4);
  for (let floor = 0; floor < 4; floor++) {
    ctx.fillStyle = 'rgba(80,70,55,0.35)';
    ctx.fillRect(0, floor * 64 + 58, w, 6);
    for (let col = 0; col < 3; col++) {
      const x = 14 + col * 84, y = 12 + floor * 64;
      ctx.fillStyle = '#26333e'; ctx.fillRect(x, y, 62, 40);
      ctx.fillStyle = 'rgba(190,220,240,0.4)'; ctx.fillRect(x + 4, y + 4, 20, 32);
      ctx.strokeStyle = 'rgba(40,45,50,0.8)'; ctx.lineWidth = 2;
      for (let r = 0; r < 7; r++) {
        ctx.beginPath(); ctx.moveTo(x + r * 10, y + 34); ctx.lineTo(x + r * 10, y + 52); ctx.stroke();
      }
      ctx.fillStyle = '#cfd4d6'; ctx.fillRect(x + 38, y + 42, 22, 11); // AC unit
    }
  }
});
const FACADE_TEXTURES = [facadeTex, brickTex, shopfrontTex, balconyTex];
for (const tex of FACADE_TEXTURES) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }

// ---------- Ground ----------
{
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, roughnessMap: groundRough })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.08;
  ground.receiveShadow = true;
  scene.add(ground);
}


// ---------- Satellite ground (Esri World Imagery) ----------
// Real satellite photo of Faisalabad under the 3D roads/buildings, so every
// street and block sits where it really is. Tiles are stitched on a canvas.
let satelliteMesh = null;
let life = null;
function tileXY(lat, lng, z) {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor((1 - Math.log(Math.tan((lat * Math.PI) / 180) +
    1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2 * n);
  return { x, y };
}
function tileBounds(x, y, z) {
  const n = 2 ** z;
  const lngW = (x / n) * 360 - 180;
  const lngE = ((x + 1) / n) * 360 - 180;
  const latN = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const latS = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return { lngW, lngE, latN, latS };
}
async function loadSatellite(centerLat, centerLng) {
  const z = 18, span = 3; // 7x7 tiles, ~0.9 km, ~0.5 m per pixel (sharp)
  const center = tileXY(centerLat, centerLng, z);
  const size = (span * 2 + 1) * 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8d8875';
  ctx.filter = 'saturate(0.45) contrast(0.92) brightness(1.12)';
  ctx.fillRect(0, 0, size, size);
  const jobs = [];
  for (let dy = -span; dy <= span; dy++) {
    for (let dx = -span; dx <= span; dx++) {
      const tx = center.x + dx, ty = center.y + dy;
      const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${tx}`;
      jobs.push(new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => { ctx.drawImage(img, (dx + span) * 256, (dy + span) * 256); resolve(true); };
        img.onerror = () => resolve(false);
        img.src = url;
      }));
    }
  }
  const results = await Promise.race([
    Promise.all(jobs),
    new Promise((r) => setTimeout(() => r(null), 14000)),
  ]);
  if (!results || results.filter(Boolean).length < 12) return false;
  const nw = tileBounds(center.x - span, center.y - span, z);
  const se = tileBounds(center.x + span, center.y + span, z);
  const nwPos = project(nw.latN, nw.lngW);
  const sePos = project(se.latS, se.lngE);
  const width = sePos.x - nwPos.x;
  const depth = sePos.z - nwPos.z;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  if (satelliteMesh) {
    scene.remove(satelliteMesh);
    satelliteMesh.geometry.dispose();
    satelliteMesh.material.map.dispose();
    satelliteMesh.material.dispose();
  }
  satelliteMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 1, toneMapped: false }));
  satelliteMesh.rotation.x = -Math.PI / 2;
  satelliteMesh.position.set((nwPos.x + sePos.x) / 2, -0.02, (nwPos.z + sePos.z) / 2);
  satelliteMesh.receiveShadow = true;
  scene.add(satelliteMesh);
  satelliteSample = { canvas, nwPos, sePos };
  applySatelliteRoofColors();
  return true;
}


// Colour every roof from the satellite photo at that building's real
// position, so each building wears its actual roof colour.
function applySatelliteRoofColors() {
  if (!satelliteSample || !roofColorRanges.length) return;
  const { canvas, nwPos, sePos } = satelliteSample;
  const ctx = canvas.getContext('2d');
  let img;
  try { img = ctx.getImageData(0, 0, canvas.width, canvas.height); } catch { return; }
  const touched = new Set();
  for (const range of roofColorRanges) {
    const u = (range.cx - nwPos.x) / (sePos.x - nwPos.x);
    const v = (range.cz - nwPos.z) / (sePos.z - nwPos.z);
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    const px = Math.min(canvas.width - 1, Math.floor(u * canvas.width));
    const py = Math.min(canvas.height - 1, Math.floor(v * canvas.height));
    const idx = (py * canvas.width + px) * 4;
    const r = img.data[idx] / 255, g = img.data[idx + 1] / 255, b = img.data[idx + 2] / 255;
    if (r + g + b < 0.12) continue; // unloaded tile pixel
    const attr = range.mesh.geometry.attributes.color;
    for (let i = range.start; i < range.start + range.count; i++) {
      attr.array[i * 3] = Math.min(1, r * 1.12);
      attr.array[i * 3 + 1] = Math.min(1, g * 1.12);
      attr.array[i * 3 + 2] = Math.min(1, b * 1.12);
    }
    touched.add(attr);
  }
  for (const attr of touched) attr.needsUpdate = true;
}

// ---------- City geometry ----------
const BUILDING_COLORS = [0xd8c6a5, 0xcbb693, 0xe2d7c0, 0xc4a882, 0xb8b2a4, 0xd3b48f, 0xe8e0cc,
  0xbf9d7a, 0xcac0aa, 0xdcc9ae, 0xd8b8a8, 0xb8c8b8, 0xa8b8c8, 0xe0c8d8, 0xc8d8c0, 0xf0e6d2];
const cityGroup = new THREE.Group();
scene.add(cityGroup);
let cityData = { roads: [], buildings: [], areas: [] };
let buildingIndex = new BuildingIndex();
let cityCenter = { lat: ORIGIN.lat, lng: ORIGIN.lng };
let cityLoading = false;
let obstacleCircles = [];
let roofColorRanges = [];
let satelliteSample = null;

// Flat ribbon along a polyline (road surface / sidewalk).
function ribbonGeometry(points, width, y, vScale = 7) {
  const pos = [], uv = [], idx = [];
  let dist = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next.x - prev.x, dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    if (i > 0) dist += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
    const nx = -dz * (width / 2), nz = dx * (width / 2);
    pos.push(p.x - nx, y, p.z - nz, p.x + nx, y, p.z + nz);
    uv.push(0, dist / vScale, 1, dist / vScale);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function flatPolygonGeometry(points, y) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, points[0].z);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i].x, points[i].z);
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(Math.PI / 2); // shape (x, z) -> world (x, 0, z), facing down
  geo.translate(0, y, 0);
  return geo;
}

function buildingGeometry(building) {
  const pts = building.points;
  if (pts.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].z);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].z);
  shape.closePath();
  let geo;
  try {
    geo = new THREE.ExtrudeGeometry(shape, { depth: building.height, bevelEnabled: false });
  } catch { return null; }
  geo.rotateX(Math.PI / 2);
  geo.translate(0, building.height, 0);
  // Scale UVs so the facade texture reads as ~12 m tiles. ExtrudeGeometry
  // UVs are in shape coordinates (metres), so divide by tile size.
  const uvAttr = geo.getAttribute('uv');
  for (let i = 0; i < uvAttr.count; i++) {
    uvAttr.setXY(i, uvAttr.getX(i) / 12, uvAttr.getY(i) / 12);
  }
  return geo;
}


// ExtrudeGeometry has 2 groups (lid, side). mergeGeometries(useGroups=true)
// would create one group per building, breaking a 2-material array — so
// split each building into lid and side geometries and merge those sets.
function splitByGroup(geo) {
  const parts = [];
  for (const group of geo.groups) {
    const part = new THREE.BufferGeometry();
    for (const name of Object.keys(geo.attributes)) {
      const attr = geo.attributes[name];
      const itemSize = attr.itemSize;
      const slice = attr.array.slice(group.start * itemSize, (group.start + group.count) * itemSize);
      part.setAttribute(name, new THREE.BufferAttribute(slice, itemSize));
    }
    parts[group.materialIndex] = part;
  }
  return parts; // [lid, side]
}

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material && obj.material._own) obj.material.dispose();
  });
  group.clear();
}


// OSM building coverage in the old city is patchy; the satellite photo
// shows continuous shop rows. Fill gaps along named/major roads with
// aligned shop buildings (varied size/height) so streets read built-up.
function addInfillBuildings(data) {
  if (data._infilled) return;
  data._infilled = true;
  const centroids = data.buildings.map((b) => ({
    x: b.points.reduce((a, q) => a + q.x, 0) / b.points.length,
    z: b.points.reduce((a, q) => a + q.z, 0) / b.points.length,
  }));
  let added = 0;
  for (const road of data.roads) {
    if (added >= 300) break;
    if (!road.drivable || !(road.name || ['primary', 'secondary', 'tertiary'].includes(road.class))) continue;
    for (let i = 0; i < road.points.length - 1 && added < 300; i++) {
      const a = road.points[i], b = road.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 8) continue;
      const dx = (b.x - a.x) / segLen, dz = (b.z - a.z) / segLen;
      for (let d = 7; d < segLen; d += 13.5) {
        for (const side of [-1, 1]) {
          const off = road.width / 2 + 7.5;
          const cx = a.x + dx * d - dz * off * side;
          const cz = a.z + dz * d + dx * off * side;
          if (Math.hypot(cx, cz) < 32 || Math.hypot(cx, cz) > 780) continue;
          const seed = road.id + ':' + i + ':' + Math.round(d) + ':' + side;
          if (hashCode(seed) > 0.8) continue;
          if (centroids.some((c) => Math.hypot(c.x - cx, c.z - cz) < 17)) continue;
          const nearAny = nearestRoad(data.roads, cx, cz);
          if (!nearAny || nearAny.distance < nearAny.width / 2 + 4.5) continue;
          const wHalf = 5.4 + hashCode(seed + 'w') * 1.6;
          const dHalf = 4.6 + hashCode(seed + 'd') * 1.8;
          const height = 6 + Math.floor(hashCode(seed + 'h') * 4) * 3.1;
          const corners = [[-wHalf, -dHalf], [wHalf, -dHalf], [wHalf, dHalf], [-wHalf, dHalf]]
            .map(([lx, lz]) => ({
              x: cx + dx * lx - dz * lz * side,
              z: cz + dz * lx + dx * lz * side,
            }));
          const ring = corners.map((q) => { const ll = unproject(q.x, q.z); return [ll.lng, ll.lat]; });
          data.buildings.push({
            id: 'infill-' + seed, tags: { building: 'retail' }, height,
            points: corners, ring, infill: true,
          });
          centroids.push({ x: cx, z: cz });
          added++;
        }
      }
    }
  }
}


// Bridges / flyovers from real OSM tags (bridge=yes, layer).
let bridgeSegments = [];
function bridgeDeckHeight(road) {
  const layer = parseInt(road.tags?.layer || '0', 10) || 0;
  if (road.tags?.bridge && road.tags.bridge !== 'no') return Math.max(5.5, layer * 5.5);
  if (layer > 0) return layer * 5.5;
  return 0;
}
function groundHeightAt(x, z) {
  let best = 0;
  for (const seg of bridgeSegments) {
    const dx = seg.bx - seg.ax, dz = seg.bz - seg.az;
    const len2 = dx * dx + dz * dz || 1;
    const tt = Math.max(0, Math.min(1, ((x - seg.ax) * dx + (z - seg.az) * dz) / len2));
    const px = seg.ax + dx * tt, pz = seg.az + dz * tt;
    if (Math.hypot(x - px, z - pz) > seg.width / 2 + 0.6) continue;
    // Ramp up/down over the first/last 28 m of the bridge way.
    const along = tt * Math.sqrt(len2);
    const fromEnd = Math.min(along, Math.sqrt(len2) - along);
    const ramp = Math.max(0, Math.min(1, fromEnd / 28));
    const smooth = ramp * ramp * (3 - 2 * ramp);
    best = Math.max(best, seg.deck * smooth);
  }
  return best;
}
function addBridges(data) {
  bridgeSegments = [];
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.9 });
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.85 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf2c018, roughness: 0.7 });
  for (const road of data.roads) {
    const deck = bridgeDeckHeight(road);
    if (!deck || road.points.length < 2) continue;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i], b = road.points[i + 1];
      bridgeSegments.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, width: road.width, deck });
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 2) continue;
      const heading = Math.atan2(b.x - a.x, -(b.z - a.z));
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      // Side barriers with yellow stripe.
      for (const side of [-1, 1]) {
        const off = road.width / 2 + 0.25;
        const bx = mx + Math.cos(heading) * off * side;
        const bz = mz + Math.sin(heading) * off * side;
        const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, len), barrierMat);
        barrier.position.set(bx, deck + 0.48, bz);
        barrier.rotation.y = -heading;
        barrier.castShadow = true;
        cityGroup.add(barrier);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, len), stripeMat);
        stripe.position.set(bx, deck + 0.88, bz);
        stripe.rotation.y = -heading;
        cityGroup.add(stripe);
      }
      // Pillars every ~22 m.
      const pillars = Math.max(1, Math.floor(len / 22));
      for (let k = 0; k <= pillars; k++) {
        const tt = pillars === 0 ? 0.5 : k / pillars;
        const px = a.x + (b.x - a.x) * tt, pz = a.z + (b.z - a.z) * tt;
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 1.05, deck, 12), pillarMat);
        pillar.position.set(px, deck / 2, pz);
        pillar.castShadow = true;
        cityGroup.add(pillar);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(road.width * 0.8, 0.7, 1.6), pillarMat);
        cap.position.set(px, deck - 0.35, pz);
        cap.rotation.y = -heading;
        cityGroup.add(cap);
      }
    }
  }
}

function buildCity(data) {
  disposeGroup(cityGroup);
  obstacleCircles = [{ x: 0, z: 0, radius: 6.8, kind: 'Ghanta Ghar' }];
  cityData = data;
  addInfillBuildings(data);
  buildingIndex = new BuildingIndex();
  for (const b of data.buildings) buildingIndex.addBuilding(b.ring);

  // Areas (water / parks / landuse) under everything else.
  const areaMats = {
    water: new THREE.MeshStandardMaterial({ color: 0x3d7ea6, roughness: 0.35, side: THREE.DoubleSide }),
    park: new THREE.MeshStandardMaterial({ color: 0x6f9e57, roughness: 1, side: THREE.DoubleSide }),
    landuse: new THREE.MeshStandardMaterial({ color: 0xa8a28c, roughness: 1, side: THREE.DoubleSide }),
  };
  for (const kind of Object.keys(areaMats)) {
    const geos = data.areas.filter((a) => a.kind === kind)
      .map((a) => flatPolygonGeometry(a.points, 0.0)).filter(Boolean);
    if (geos.length) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), areaMats[kind]);
      mesh.receiveShadow = true;
      cityGroup.add(mesh);
    }
  }

  // Sidewalks first (wider, lighter), then asphalt with lane markings.
  const sidewalkGeos = [], roadGeos = [], pathGeos = [];
  for (const road of data.roads) {
    if (road.points.length < 2) continue;
    if (road.drivable) {
      const deck = bridgeDeckHeight(road);
      if (!deck) sidewalkGeos.push(ribbonGeometry(road.points, road.width + 3.2, 0.015, 4));
      roadGeos.push(ribbonGeometry(road.points, road.width, deck + 0.045, 7));
    } else {
      pathGeos.push(ribbonGeometry(road.points, road.width, 0.03, 4));
    }
  }
  const addMerged = (geos, mat, shadow = true) => {
    if (!geos.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
    mesh.receiveShadow = shadow;
    cityGroup.add(mesh);
    return mesh;
  };
  addMerged(sidewalkGeos, new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 1, roughnessMap: groundRough, side: THREE.DoubleSide }));
  addMerged(roadGeos, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 1, roughnessMap: roadRough, side: THREE.DoubleSide }));
  addMerged(pathGeos, new THREE.MeshStandardMaterial({ color: 0xb5ab96, roughness: 1, side: THREE.DoubleSide }));

  // Buildings merged by colour (facade texture tinted per colour).
  const byColor = new Map();
  for (const b of data.buildings) {
    const geo = buildingGeometry(b);
    if (!geo) continue;
    const color = BUILDING_COLORS[Math.floor(hashCode(b.id) * BUILDING_COLORS.length)];
    const style = b.infill ? 2 : Math.floor(hashCode(b.id + 'facade') * FACADE_TEXTURES.length);
    const key = color + '|' + style;
    if (!byColor.has(key)) byColor.set(key, { color, style, entries: [] });
    byColor.get(key).entries.push({ geo, building: b });
  }
  const roofMat = new THREE.MeshStandardMaterial({ roughness: 1, roughnessMap: groundRough, side: THREE.DoubleSide, vertexColors: true });
  roofColorRanges = [];
  for (const { color, style, entries } of byColor.values()) {
    const lids = [], sides = [], lidOwners = [];
    for (const { geo, building } of entries) {
      const [lid, side] = splitByGroup(geo);
      if (lid) { lids.push(lid); lidOwners.push(building); }
      if (side) sides.push(side);
    }
    const facadeMat = new THREE.MeshStandardMaterial({ map: FACADE_TEXTURES[style], color, roughness: 1, roughnessMap: facadeRough, side: THREE.DoubleSide });
    facadeMat._own = true;
    if (sides.length) {
      const walls = new THREE.Mesh(mergeGeometries(sides), facadeMat);
      walls.castShadow = true;
      walls.receiveShadow = true;
      cityGroup.add(walls);
    }
    if (lids.length) {
      const mergedRoofs = mergeGeometries(lids);
      const count = mergedRoofs.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) { colors[i * 3] = 0.55; colors[i * 3 + 1] = 0.51; colors[i * 3 + 2] = 0.45; }
      mergedRoofs.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const roofs = new THREE.Mesh(mergedRoofs, roofMat);
      roofs.castShadow = true;
      roofs.receiveShadow = true;
      cityGroup.add(roofs);
      let start = 0;
      lids.forEach((lid, i) => {
        const n = lid.attributes.position.count;
        const pts = lidOwners[i].points;
        roofColorRanges.push({
          mesh: roofs, start, count: n,
          cx: pts.reduce((a, q) => a + q.x, 0) / pts.length,
          cz: pts.reduce((a, q) => a + q.z, 0) / pts.length,
        });
        start += n;
      });
    }
  }

  for (const step of [addBridges, addTreesAndLights, addBuildingDetails,
    addStreetLife, addPlaceLabels, addGhantaGhar]) {
    try { step(data); } catch (e) { console.warn('city step failed', e); }
  }
  if (life) {
    scene.remove(life.group);
    life.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  life = createLife(data, buildingIndex, project(carLat, carLng));
  scene.add(life.group);
}

// Trees + streetlights along roads, kept off the carriageway and out of
// buildings. Instanced for performance.

// Bazaar details: shop signboards + awnings facing the nearest road, and
// black water tanks on roofs (very Faisalabad).
const SHOP_NAMES = ['CHINIOT BAZAR', 'RAIL BAZAR', 'JHANG BAZAR', 'GOL BAZAR', 'AMINPUR BAZAR',
  'BHOWANA BAZAR', 'KARKHANA BAZAR', 'MONTGOMERY BAZAR', 'TEA STALL', 'MOBILE SHOP',
  'GARMENTS', 'SWEETS', 'ELECTRONICS', 'GENERAL STORE'];
const SHOP_COLORS = ['#b02020', '#2050a0', '#1e7a3c', '#c86a18', '#6b2a7a', '#0f6b7a'];
function signTexture(name, bg) {
  // Pakistani flex banner: bold gradient, big name, bottom strip.
  return canvasTexture(1024, 192, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, bg);
    grad.addColorStop(1, '#101418');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 74px system-ui, Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const label = name.length > 26 ? name.slice(0, 26) : name;
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 4;
    ctx.fillText(label, w / 2, h / 2 - 18);
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = '#d02020'; ctx.fillRect(14, h - 52, w - 28, 38);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 30px system-ui, Arial';
    ctx.fillText('FAISALABAD', w / 2, h - 32);
  }, false);
}
function addBuildingDetails(data) {
  const signMatCache = new Map();
  const signMatFor = (name) => {
    const clean = String(name).slice(0, 34);
    if (!signMatCache.has(clean)) {
      const bg = SHOP_COLORS[Math.floor(hashCode(clean) * SHOP_COLORS.length)];
      signMatCache.set(clean, new THREE.MeshStandardMaterial({
        map: signTexture(clean.toUpperCase(), bg), roughness: 0.7 }));
    }
    return signMatCache.get(clean);
  };
  const awningMats = SHOP_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, side: THREE.DoubleSide }));
  const tankGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.25, 14);
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.85 });
  const tanks = [];
  let signs = 0;
  for (const building of data.buildings) {
    const pts = building.points;
    if (!pts.length) continue;
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const cz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
    if (hashCode(building.id + 'tank') < 0.45 && building.height > 5) {
      tanks.push({ x: cx, z: cz, y: building.height + 0.65 });
    }
    if (signs >= 320) continue;
    const near = nearestRoad(data.roads, cx, cz);
    if (!near || near.distance > 26 || near.distance < 4) continue;
    if (!building.infill && hashCode(building.id + 'shop') > 0.55) continue;
    const dirx = near.x - cx, dirz = near.z - cz;
    const dl = Math.hypot(dirx, dirz) || 1;
    // Signboard on the road-facing wall, ~3.4 m up.
    // Real name first: nearest mapped shop/bank/hotel to this building.
    let poiName = null, poiDist = 42;
    for (const poi of data.pois || []) {
      const d = Math.hypot(poi.x - cx, poi.z - cz);
      if (d < poiDist) { poiDist = d; poiName = poi.name; }
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(10.6, 2.0, 0.16),
      signMatFor(poiName || SHOP_NAMES[Math.floor(hashCode(building.id) * SHOP_NAMES.length)]));
    const wallDist = Math.max(2.2, near.distance - near.width / 2 - 0.6);
    sign.position.set(cx + (dirx / dl) * wallDist, 4.4, cz + (dirz / dl) * wallDist);
    sign.lookAt(near.x, 4.4, near.z);
    cityGroup.add(sign);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.08, 1.7),
      awningMats[Math.floor(hashCode(building.id + 'aw') * awningMats.length)]);
    awning.position.set(cx + (dirx / dl) * (wallDist + 0.8), 2.85, cz + (dirz / dl) * (wallDist + 0.8));
    awning.lookAt(near.x, 2.35, near.z);
    cityGroup.add(awning);
    signs++;
  }
  if (tanks.length) {
    const inst = new THREE.InstancedMesh(tankGeo, tankMat, tanks.length);
    const dummy = new THREE.Object3D();
    tanks.forEach((tank, i) => {
      dummy.position.set(tank.x, tank.y, tank.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.castShadow = true;
    cityGroup.add(inst);
  }
}

function addTreesAndLights(data) {
  const treeSpots = [], lightSpots = [];
  for (const road of data.roads) {
    if (!road.drivable) continue;
    const major = ['primary', 'secondary', 'tertiary', 'trunk'].includes(road.class);
    let acc = hashCode(road.id) * 30;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i], b = road.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      acc += segLen;
      const spacing = major ? 42 : 55;
      if (acc < spacing) continue;
      acc = 0;
      const dx = (b.x - a.x) / (segLen || 1), dz = (b.z - a.z) / (segLen || 1);
      const side = hashCode(road.id + i) > 0.5 ? 1 : -1;
      const off = road.width / 2 + 2.8;
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
      const tx = mx + (-dz) * off * side, tz = mz + dx * off * side;
      if (Math.hypot(tx, tz) < 24) continue; // keep the Ghanta Ghar plaza clear
      const ll = unproject(tx, tz);
      if (buildingIndex.collides(ll.lng, ll.lat, 0)) continue;
      // Never on any road: check against every road, not just this one
      // (intersections used to drop trees into the crossing street).
      const nearAny = nearestRoad(data.roads, tx, tz);
      if (nearAny && nearAny.distance < nearAny.width / 2 + 1.5) continue;
      if (major && lightSpots.length < 260) { lightSpots.push({ x: tx, z: tz }); obstacleCircles.push({ x: tx, z: tz, radius: 0.32, kind: 'streetlight' }); }
      else if (treeSpots.length < 420) { treeSpots.push({ x: tx, z: tz, s: 0.8 + hashCode(road.id + 't' + i) * 0.7 }); obstacleCircles.push({ x: tx, z: tz, radius: 0.42, kind: 'tree' }); }
    }
  }
  const dummy = new THREE.Object3D();
  if (treeSpots.length) {
    // Natural trees: tapered trunk, angled branches, clustered foliage
    // blobs in varied greens — three variants, instanced.
    const colored = (geo, hex) => {
      const c = new THREE.Color(hex);
      const n = geo.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const j = 0.92 + ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 0.16;
        arr[i * 3] = c.r * j; arr[i * 3 + 1] = c.g * j; arr[i * 3 + 2] = c.b * j;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return geo;
    };
    const GREENS = [0x3f7031, 0x4e7d3a, 0x5c8a42, 0x35652c, 0x6b9a4a];
    const makeTree = (seed) => {
      const parts = [];
      const trunk = new THREE.CylinderGeometry(0.13, 0.24, 2.6, 7);
      trunk.translate(0, 1.3, 0);
      parts.push(colored(trunk, 0x5d4128));
      for (let b = 0; b < 4; b++) {
        const ang = seed + b * 1.7;
        const branch = new THREE.CylinderGeometry(0.05, 0.09, 1.5, 5);
        branch.translate(0, 0.75, 0);
        branch.rotateZ(0.65);
        branch.rotateY(ang);
        branch.translate(0, 2.3, 0);
        parts.push(colored(branch, 0x5d4128));
      }
      const blobs = [[0, 4.3, 0, 1.75], [1.15, 3.7, 0.4, 1.25], [-1.1, 3.8, -0.3, 1.3],
        [0.4, 3.5, 1.05, 1.15], [-0.45, 3.6, -1.0, 1.2], [0.15, 5.0, -0.2, 1.25]];
      blobs.forEach(([x, y, z, r], i) => {
        const blob = new THREE.IcosahedronGeometry(r, 1);
        blob.scale(1, 0.82, 1);
        blob.translate(x, y, z);
        parts.push(colored(blob, GREENS[(i + seed) % GREENS.length]));
      });
      return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
    };
    const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, roughnessMap: groundRough, flatShading: true });
    const variants = [makeTree(0), makeTree(2), makeTree(4)];
    variants.forEach((geo, v) => {
      const spots = treeSpots.filter((_, i) => i % 3 === v);
      if (!spots.length) return;
      const inst = new THREE.InstancedMesh(geo, treeMat, spots.length);
      spots.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z);
        dummy.scale.set(t.s, t.s * (0.9 + (i % 5) * 0.07), t.s);
        dummy.rotation.set(0, i * 2.4, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.castShadow = true;
      cityGroup.add(inst);
    });
  }
  if (lightSpots.length) {
    const pole = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.09, 0.12, 6.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.6, metalness: 0.5 }), lightSpots.length);
    const lamp = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.28, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffdf8a, emissiveIntensity: 0.7 }), lightSpots.length);
    lightSpots.forEach((t, i) => {
      dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0);
      dummy.position.set(t.x, 3.25, t.z); dummy.updateMatrix(); pole.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 6.6; dummy.updateMatrix(); lamp.setMatrixAt(i, dummy.matrix);
    });
    pole.castShadow = true;
    cityGroup.add(pole, lamp);
  }
}

// Ghanta Ghar clock tower landmark at the origin (visual anchor, not a
// surveyed model).

// Parked cars along road edges + bazaar stalls on sidewalks: the street
// furniture that makes it feel like Faisalabad, not an empty model city.

// Floating labels for real named places + green road-name signs at
// major intersections, so the city reads like Faisalabad.
let poiLabels = [];
function addPlaceLabels(data) {
  poiLabels = [];
  // No floating popup labels: place names live on flex banners
  // fixed to the buildings themselves (see addBuildingDetails).
  // Road signs where named major roads meet.
  const graph = buildRoadGraph(data.roads.filter((r) => r.drivable));
  let signs = 0;
  for (const node of graph.values()) {
    if (signs >= 40 || node.neighbors.length < 3) continue;
    const names = [...new Set(node.neighbors.map((e) => e.road.name).filter(Boolean))];
    const major = node.neighbors.some((e) => ['primary', 'secondary', 'tertiary'].includes(e.road.class));
    if (!names.length || !major || Math.hypot(node.x, node.z) < 30) continue;
    if (hashCode(node.id + 'sign') > 0.75) continue;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x4a5058, metalness: 0.5, roughness: 0.5 }));
    pole.position.set(node.x + 7, 1.8, node.z + 7);
    cityGroup.add(pole);
    const board = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.85, 0.12),
      new THREE.MeshStandardMaterial({ map: signTexture(names[0].toUpperCase(), '#14532d'), roughness: 0.6 }));
    board.position.set(node.x + 7, 3.7, node.z + 7);
    board.lookAt(node.x, 3.7, node.z);
    cityGroup.add(board);
    signs++;
  }
}

function addStreetLife(data) {
  let parked = 0, stalls = 0;
  const stallMats = SHOP_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 1 });
  for (const road of data.roads) {
    if (!road.drivable || road.width < 7) continue;
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i], b = road.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 10) continue;
      const dx = (b.x - a.x) / segLen, dz = (b.z - a.z) / segLen;
      const heading = Math.atan2(dx, -dz);
      const roll = hashCode(road.id + 'park' + i);
      if (parked < 70 && roll < 0.5) {
        const side = roll < 0.25 ? 1 : -1;
        const off = road.width / 2 - 1.25;
        const px = (a.x + b.x) / 2 + (-dz) * off * side;
        const pz = (a.z + b.z) / 2 + dx * off * side;
        if (Math.hypot(px, pz) > 26) {
          const model = pickTrafficModel();
          if (model.style !== 'bus') {
            const mesh = buildVehicleMesh(model, model.colors[Math.floor(hashCode(road.id + i) * model.colors.length)]);
            mesh.position.set(px, 0.05, pz);
            mesh.rotation.y = -heading + (side > 0 ? 0 : Math.PI);
            cityGroup.add(mesh);
            obstacleCircles.push({ x: px, z: pz, radius: model.length * 0.36, kind: 'parked ' + model.name });
            parked++;
          }
        }
      } else if (stalls < 80 && roll > 0.78 && road.name) {
        const side = roll > 0.91 ? 1 : -1;
        const off = road.width / 2 + 1.9;
        const px = (a.x + b.x) / 2 + (-dz) * off * side;
        const pz = (a.z + b.z) / 2 + dx * off * side;
        const ll = unproject(px, pz);
        if (Math.hypot(px, pz) < 26 || buildingIndex.collides(ll.lng, ll.lat, 0)) continue;
        const nearAny = nearestRoad(data.roads, px, pz);
        if (nearAny && nearAny.distance < nearAny.width / 2 + 0.8) continue;
        const stall = new THREE.Group();
        const counter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.05, 1.3), woodMat);
        counter.position.y = 0.55; counter.castShadow = true;
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.09, 1.9),
          stallMats[Math.floor(hashCode(road.id + 'stall' + i) * stallMats.length)]);
        canopy.position.y = 2.25; canopy.rotation.x = 0.16; canopy.castShadow = true;
        stall.add(counter, canopy);
        for (const [ox, oz] of [[-1.25, -0.8], [1.25, -0.8], [-1.25, 0.8], [1.25, 0.8]]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.25, 6), woodMat);
          post.position.set(ox, 1.12, oz);
          stall.add(post);
        }
        stall.position.set(px, 0, pz);
        stall.rotation.y = -heading;
        cityGroup.add(stall);
        obstacleCircles.push({ x: px, z: pz, radius: 1.35, kind: 'stall' });
        stalls++;
      }
    }
  }
}

function addGhantaGhar() {
  // Ghanta Ghar (1903-1905): red sandstone Indo-Saracenic clock tower,
  // ~95 ft (29 m), four tiers, arched louvered windows, gallery balcony,
  // four clock faces, corner chhatris and a central dome — standing on
  // its circular plaza where the eight bazaars meet. ORIGIN is the
  // tower's real OSM coordinates, so (0,0) is the circle centre.
  const g = new THREE.Group();
  const sandstoneTex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9c4a34'; ctx.fillRect(0, 0, w, h);
    noise(ctx, w, h, 500, ['#a04e36', '#96462f'], 5);
    ctx.strokeStyle = 'rgba(70,32,22,0.55)'; ctx.lineWidth = 2;
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let row = 0; row < 8; row++) {
      for (let x = (row % 2) * 32; x <= w; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, row * 32); ctx.lineTo(x, row * 32 + 32); ctx.stroke();
      }
    }
  });
  sandstoneTex.wrapS = sandstoneTex.wrapT = THREE.RepeatWrapping;
  const stone = new THREE.MeshStandardMaterial({ map: sandstoneTex, roughness: 0.92 });
  const stoneLight = new THREE.MeshStandardMaterial({ color: 0xc7a184, roughness: 0.9 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x7e3b2a, roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x241a16, roughness: 1 });
  const add = (geo, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  // Circular plaza island with curb, paving rings and grass.
  const plaza = add(new THREE.CylinderGeometry(17, 17.6, 0.35, 48),
    new THREE.MeshStandardMaterial({ color: 0xb8a88e, roughness: 1 }), 0, 0.17, 0);
  plaza.castShadow = false;
  add(new THREE.CylinderGeometry(12.5, 12.5, 0.42, 48),
    new THREE.MeshStandardMaterial({ color: 0x6f8f4e, roughness: 1 }), 0, 0.2, 0).castShadow = false;
  add(new THREE.TorusGeometry(17, 0.22, 8, 64), stoneLight, 0, 0.36, 0).rotation.x = Math.PI / 2;
  // Stepped square plinth.
  add(new THREE.BoxGeometry(13.5, 0.8, 13.5), stoneDark, 0, 0.75, 0);
  add(new THREE.BoxGeometry(11.5, 0.8, 11.5), stone, 0, 1.5, 0);
  // Four tapering tiers with string courses between them.
  const tiers = [
    { w: 8.6, y0: 1.9, y1: 8.5 }, { w: 7.6, y0: 8.5, y1: 14.5 },
    { w: 6.8, y0: 14.5, y1: 20 }, { w: 6.2, y0: 20, y1: 24.2 },
  ];
  for (const tier of tiers) {
    const h = tier.y1 - tier.y0;
    add(new THREE.CylinderGeometry(tier.w * 0.66, tier.w * 0.72, h, 4), stone,
      0, tier.y0 + h / 2, 0, Math.PI / 4);
    add(new THREE.BoxGeometry(tier.w + 0.7, 0.45, tier.w + 0.7), stoneLight, 0, tier.y1, 0);
  }
  // Arched doorway + stacked arched louvered windows on each face.
  const archShape = new THREE.Shape();
  archShape.moveTo(-0.75, 0); archShape.lineTo(-0.75, 2.1);
  archShape.absarc(0, 2.1, 0.75, Math.PI, 0, true);
  archShape.lineTo(0.75, 0); archShape.closePath();
  const archGeo = new THREE.ShapeGeometry(archShape);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const fx = Math.sin(angle), fz = Math.cos(angle);
    const door = add(archGeo, dark, fx * 4.42, 1.95, fz * 4.42, angle);
    door.scale.setScalar(1.5);
    for (const [wy, wr] of [[11.2, 3.82], [17, 3.42], [21.6, 3.14]]) {
      const win = add(archGeo, dark, fx * wr, wy, fz * wr, angle);
      win.scale.set(0.72, 0.95, 1);
      add(new THREE.BoxGeometry(1.5, 0.22, 0.24), stoneLight, fx * (wr + 0.05), wy - 0.12, fz * (wr + 0.05), angle);
    }
  }
  // Gallery balcony with balustrade below the clock chamber.
  add(new THREE.BoxGeometry(8.4, 0.5, 8.4), stoneLight, 0, 24.45, 0);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const fx = Math.sin(angle), fz = Math.cos(angle);
    add(new THREE.BoxGeometry(8.4, 0.16, 0.16), stoneLight, fx * 4.1, 25.55, fz * 4.1, angle);
    for (let b = -3.6; b <= 3.6; b += 0.72) {
      add(new THREE.CylinderGeometry(0.07, 0.09, 0.85, 6), stoneLight,
        fx * 4.1 + fz * b, 25.1, fz * 4.1 - fx * b);
    }
  }
  // Clock chamber + four white clock faces with hands.
  add(new THREE.BoxGeometry(6.6, 3.4, 6.6), stone, 0, 26.4, 0);
  const clockMat = new THREE.MeshStandardMaterial({ color: 0xf7f3e6, roughness: 0.45 });
  const handMat = new THREE.MeshBasicMaterial({ color: 0x1c1c1c });
  const nowDate = new Date();
  const hourAngle = ((nowDate.getHours() % 12) + nowDate.getMinutes() / 60) / 12 * Math.PI * 2;
  const minAngle = nowDate.getMinutes() / 60 * Math.PI * 2;
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const fx = Math.sin(angle), fz = Math.cos(angle);
    add(new THREE.CylinderGeometry(1.75, 1.75, 0.22, 28), stoneDark, fx * 3.32, 26.6, fz * 3.32, angle)
      .rotation.x = Math.PI / 2;
    const face = add(new THREE.CircleGeometry(1.55, 28), clockMat, fx * 3.46, 26.6, fz * 3.46, angle);
    face.castShadow = false;
    for (const [len, ang, wid] of [[0.95, hourAngle, 0.16], [1.35, minAngle, 0.11]]) {
      const hand = add(new THREE.BoxGeometry(wid, len, 0.05), handMat,
        fx * 3.52 - Math.cos(angle) * Math.sin(ang) * len * 0.32,
        26.6 + Math.cos(ang) * len * 0.32,
        fz * 3.52 + Math.sin(angle) * Math.sin(ang) * len * 0.32, angle);
      hand.rotation.z = -ang;
      hand.castShadow = false;
    }
  }
  // Corner chhatris (small domed pavilions).
  for (const [cx, cz] of [[-3.9, -3.9], [3.9, -3.9], [-3.9, 3.9], [3.9, 3.9]]) {
    add(new THREE.BoxGeometry(1.7, 0.35, 1.7), stoneLight, cx, 24.85, cz);
    for (const [px, pz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
      add(new THREE.CylinderGeometry(0.1, 0.12, 1.7, 6), stone, cx + px, 25.85, cz + pz);
    }
    const dome = add(new THREE.SphereGeometry(1.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      stoneDark, cx, 26.7, cz);
    dome.scale.y = 1.25;
    add(new THREE.SphereGeometry(0.17, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xd9b45c, metalness: 0.7, roughness: 0.35 }), cx, 28.35, cz);
  }
  // Central dome on a drum + finial. Total height ~29 m (95 ft).
  add(new THREE.CylinderGeometry(2.9, 3.2, 1.1, 8), stone, 0, 28.65, 0);
  const mainDome = add(new THREE.SphereGeometry(2.95, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    stoneDark, 0, 29.15, 0);
  mainDome.scale.y = 1.18;
  add(new THREE.CylinderGeometry(0.09, 0.14, 1.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xd9b45c, metalness: 0.7, roughness: 0.35 }), 0, 33.1, 0);
  add(new THREE.SphereGeometry(0.3, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xd9b45c, metalness: 0.7, roughness: 0.35 }), 0, 33.95, 0);
  cityGroup.add(g);
}

// ---------- Player car (garage selection) ----------
let playerModel = VEHICLE_MODELS.find((m) => m.id === 'corolla') || VEHICLE_MODELS[0];
let carMesh = null;
function setPlayerCar(modelId) {
  const model = VEHICLE_MODELS.find((m) => m.id === modelId) || VEHICLE_MODELS[0];
  playerModel = model;
  if (carMesh) {
    scene.remove(carMesh);
    carMesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  carMesh = buildVehicleMesh(model, model.colors[0]);
  scene.add(carMesh);
  const sel = document.querySelector('#carselect');
  if (sel) sel.value = model.id;
}
setPlayerCar(params.get('car') || 'corolla');
{
  const sel = document.querySelector('#carselect');
  if (sel) {
    for (const model of VEHICLE_MODELS) {
      const opt = document.createElement('option');
      opt.value = model.id;
      opt.textContent = model.name;
      sel.appendChild(opt);
    }
    sel.value = playerModel.id;
    sel.addEventListener('change', () => setPlayerCar(sel.value));
  }
}

// ---------- Game state ----------
const vehicle = createVehicleState();
let carLat = ORIGIN.lat, carLng = ORIGIN.lng;
let started = false, paused = false, cityReady = false;
let cameraMode = 0; // 0 chase, 1 close chase, 2 hood
let camYawOffset = 0, dragging = false, lastPointerX = 0;
let shakeTime = 0, lastImpactToast = 0, wheelSpin = 0;
const keys = {};
const camPos = new THREE.Vector3(0, 7, 16);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.style.opacity = 1;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.style.opacity = 0; }, 2200);
}

function spawnOnRoad() {
  // Spawn ~125 m south of Ghanta Ghar on Montgomery Bazar so the tower is ahead in view and the
  // chase camera is not buried inside the landmark.
  const near = nearestRoad(cityData.roads, 0, 125) || nearestRoad(cityData.roads, 0, 85) || nearestRoad(cityData.roads, 0, 0);
  if (near) {
    const ll = unproject(near.x, near.z);
    carLat = ll.lat; carLng = ll.lng;
    vehicle.heading = near.heading;
    const toTower = { x: -near.x, z: -near.z };
    const fwd = { x: Math.sin(vehicle.heading), z: -Math.cos(vehicle.heading) };
    if (fwd.x * toTower.x + fwd.z * toTower.z < 0) vehicle.heading += Math.PI;
  } else {
    carLat = ORIGIN.lat; carLng = ORIGIN.lng; vehicle.heading = 0;
  }
  vehicle.speed = 0; vehicle.steer = 0; vehicle.drift = 0;
  snapCamera();
}

function snapCamera() {
  const p = project(carLat, carLng);
  const fwd = forwardVector();
  camPos.set(p.x - fwd.x * 11, 4.6, p.z - fwd.z * 11);
  camera.position.copy(camPos);
}

function forwardVector() {
  return { x: Math.sin(vehicle.heading), z: -Math.cos(vehicle.heading) };
}

async function loadCity(centerLat, centerLng, firstLoad = false) {
  if (cityLoading) return;
  cityLoading = true;
  const setLoad = (pct, msg) => {
    if (firstLoad) {
      $('#loadbar').style.width = pct + '%';
      $('#loadstatus').textContent = msg;
    } else {
      $('#citystatus').textContent = msg;
    }
  };
  try {
    setLoad(25, 'Downloading real Faisalabad map data…');
    const url = osmApiUrl(bboxAround(centerLat, centerLng));
    let xml = null, lastErr = null;
    for (let attempt = 0; attempt < 2 && !xml; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error('OSM API ' + res.status);
        xml = await res.text();
      } catch (e) { lastErr = e; }
    }
    if (!xml) throw lastErr || new Error('Map download failed');
    setLoad(65, 'Building roads and buildings…');
    await new Promise((r) => setTimeout(r, 30)); // let the bar paint
    const data = parseOSM(xml);
    if (data.roads.length < 10) throw new Error('Map data looks empty');
    buildCity(data);
    applySatelliteRoofColors();
    // Satellite loads in the background so the game starts fast; the
    // photo ground fades in under the city when its tiles arrive.
    loadSatellite(centerLat, centerLng).catch(() => false);
    cityCenter = { lat: centerLat, lng: centerLng };
    cityReady = true;
    setLoad(100, `City ready · ${data.roads.length} roads · ${data.buildings.length} buildings`);
    $('#citystatus').textContent = `${data.roads.length} roads · ${data.buildings.length} buildings · ${life ? life.counts.traffic : 0} traffic · ${life ? life.counts.pedestrians : 0} people · ${life ? life.counts.signals : 0} signals`;
    if (firstLoad) {
      spawnOnRoad();
      const btn = $('#startbtn');
      btn.disabled = false;
      btn.textContent = 'START DRIVING';
      if (params.has('autostart')) startGame();
    }
  } catch (e) {
    console.error(e);
    if (firstLoad) {
      $('#loadstatus').textContent = 'City data could not load. Check internet and reload the page.';
      $('#startbtn').textContent = 'RELOAD';
      $('#startbtn').disabled = false;
      $('#startbtn').onclick = () => location.reload();
    } else {
      $('#citystatus').textContent = 'City streaming paused (network) — current area still drivable';
    }
  } finally {
    cityLoading = false;
  }
}

// ---------- Input ----------
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!started) return;
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (e.code === 'KeyR') { spawnOnRoad(); toast('Back at Ghanta Ghar'); }
  if (e.code === 'KeyG') {
    const idx = VEHICLE_MODELS.findIndex((m) => m.id === playerModel.id);
    const next = VEHICLE_MODELS[(idx + 1) % VEHICLE_MODELS.length];
    setPlayerCar(next.id);
    toast(next.name);
  }
  if (e.code === 'KeyC') {
    cameraMode = (cameraMode + 1) % 3;
    toast(['Chase camera', 'Close camera', 'Hood camera'][cameraMode]);
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
renderer.domElement.addEventListener('pointerdown', (e) => { dragging = true; lastPointerX = e.clientX; });
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => {
  if (!dragging) return;
  camYawOffset -= (e.clientX - lastPointerX) * 0.005;
  camYawOffset = Math.max(-1.4, Math.min(1.4, camYawOffset));
  lastPointerX = e.clientX;
});
function bindTouch(id, code) {
  const b = document.getElementById(id);
  if (!b) return;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); keys[code] = true; });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
    b.addEventListener(ev, () => { keys[code] = false; }));
}
bindTouch('t-gas', 'ArrowUp');
bindTouch('t-brake', 'ArrowDown');
bindTouch('t-left', 'ArrowLeft');
bindTouch('t-right', 'ArrowRight');

function togglePause() {
  if (!started) return;
  paused = !paused;
  $('#pausebtn').textContent = paused ? 'RESUME' : 'PAUSE';
  toast(paused ? 'Paused' : 'Back to driving');
}
$('#pausebtn').onclick = togglePause;

function startGame() {
  if (!cityReady || started) return;
  started = true;
  paused = false;
  $('#start').style.display = 'none';
  $('#hud').classList.remove('hidden');
  snapCamera();
  toast('Ghanta Ghar — drive!');
}
$('#startbtn').onclick = startGame;
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (composer) composer.setSize(innerWidth, innerHeight);
});

// ---------- Minimap (heading-up, roads around the car) ----------
function drawMinimap(carX, carZ) {
  const canvas = $('#minimap');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, scale = W / 520; // ~520 m across
  ctx.fillStyle = '#16232b';
  ctx.fillRect(0, 0, W, H);
  const cosH = Math.cos(-vehicle.heading), sinH = Math.sin(-vehicle.heading);
  const toMap = (x, z) => {
    const dx = x - carX, dz = z - carZ;
    // Rotate so car heading points up.
    const rx = dx * cosH - dz * sinH;
    const rz = dx * sinH + dz * cosH;
    return [W / 2 + rx * scale, H / 2 + rz * scale];
  };
  ctx.lineCap = 'round';
  for (const road of cityData.roads) {
    if (!road.drivable) continue;
    ctx.strokeStyle = ['primary', 'secondary', 'trunk'].includes(road.class) ? '#e8c96a' : '#7d8b94';
    ctx.lineWidth = Math.max(1, road.width * scale * 0.8);
    ctx.beginPath();
    road.points.forEach((p, i) => {
      const [mx, my] = toMap(p.x, p.z);
      if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    });
    ctx.stroke();
  }
  // Ghanta Ghar marker.
  const [gx, gy] = toMap(0, 0);
  ctx.fillStyle = '#63e0ad';
  ctx.beginPath(); ctx.arc(gx, gy, 4, 0, Math.PI * 2); ctx.fill();
  // Car arrow (always pointing up).
  ctx.fillStyle = '#4db2ff';
  ctx.beginPath();
  ctx.moveTo(W / 2, H / 2 - 9);
  ctx.lineTo(W / 2 - 6, H / 2 + 7);
  ctx.lineTo(W / 2 + 6, H / 2 + 7);
  ctx.closePath(); ctx.fill();
}

// ---------- Main loop ----------
let lastTime = performance.now();
let hudTick = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
  lastTime = now;

  const carPos = project(carLat, carLng);

  if (started && !paused && cityReady) {
    const input = {
      throttle: !!(keys.KeyW || keys.ArrowUp),
      brake: !!(keys.KeyS || keys.ArrowDown),
      left: !!(keys.KeyA || keys.ArrowLeft),
      right: !!(keys.KeyD || keys.ArrowRight),
      handbrake: !!keys.Space,
    };
    stepVehicle(vehicle, input, dt, playerModel.profile);

    // Off-road resistance: grass/dirt is slower than asphalt.
    const near = nearestRoad(cityData.roads, carPos.x, carPos.z);
    const onRoad = near && near.distance <= near.width / 2 + 1.5;
    if (!onRoad && Math.abs(vehicle.speed) > 9) {
      vehicle.speed -= Math.sign(vehicle.speed) * Math.min(Math.abs(vehicle.speed) - 9, 14 * dt);
    }
    $('#surface').textContent = onRoad ? 'Road' : 'Off-road';
    if (near && near.name && near.distance < 30) $('#roadname').textContent = near.name;
    else if (Math.hypot(carPos.x, carPos.z) < 350) $('#roadname').textContent = 'Ghanta Ghar';
    else $('#roadname').textContent = 'Faisalabad';

    // Move with building collision (substeps prevent tunnelling).
    const distance = vehicle.speed * dt;
    const steps = Math.max(1, Math.ceil(Math.abs(distance) / 0.55));
    let impact = null;
    for (let i = 0; i < steps; i++) {
      const stepM = distance / steps;
      const to = {
        lat: carLat + (Math.cos(vehicle.heading) * stepM) / 111320,
        lng: carLng + (Math.sin(vehicle.heading) * stepM) / (111320 * Math.cos((carLat * Math.PI) / 180)),
      };
      const result = resolveMove(buildingIndex, { lat: carLat, lng: carLng }, to, vehicle.heading);
      carLat = result.lat; carLng = result.lng;
      if (result.collided) { impact = result; break; }
    }
    if (impact) {
      const kmh = Math.abs(vehicle.speed) * 3.6;
      vehicle.speed *= impact.slid ? 0.55 : 0.12;
      if (Math.abs(vehicle.speed) < 0.4) vehicle.speed = 0;
      if (kmh > 14) {
        shakeTime = 0.35;
        if (now - lastImpactToast > 1600) { lastImpactToast = now; toast('Building collision!'); }
      }
    }

    for (const item of poiLabels) {
      const d = Math.hypot(item.x - carPos.x, item.z - carPos.z);
      item.label.material.opacity = d < 130 ? 0.92 : d < 260 ? 0.92 * (1 - (d - 130) / 130) : 0;
    }
    // Living city: traffic, pedestrians, signals.
    if (life) life.update(dt, carPos, now / 1000);

    // Solid world: nothing can be driven through — buildings (above),
    // traffic, trees, streetlights, signals and the Ghanta Ghar tower.
    {
      let px = project(carLat, carLng).x;
      let pz = project(carLat, carLng).z;
      const carRadius = Math.max(playerModel.width * 0.52, playerModel.length * 0.34);
      const solids = [...obstacleCircles, ...(life ? life.signalObstacles : [])];
      for (const ob of solids) {
        if (Math.abs(ob.x - px) > 14 || Math.abs(ob.z - pz) > 14) continue;
        const res = resolveCircleObstacle(px, pz, carRadius, ob);
        if (res.hit) {
          px = res.x; pz = res.z;
          if (Math.abs(vehicle.speed) > 3 && now - lastImpactToast > 1600) {
            lastImpactToast = now;
            toast(`Hit a ${ob.kind || 'signal'}!`);
          }
          vehicle.speed *= 0.3;
          shakeTime = Math.max(shakeTime, 0.3);
        }
      }
      if (life) {
        for (const agent of life.traffic) {
          const ob = { x: agent.x, z: agent.z, radius: agent.model.length * 0.36 };
          if (Math.abs(ob.x - px) > 16 || Math.abs(ob.z - pz) > 16) continue;
          const res = resolveCircleObstacle(px, pz, carRadius, ob);
          if (res.hit) {
            px = res.x; pz = res.z;
            agent.speed *= 0.35;
            if (Math.abs(vehicle.speed) > 2 && now - lastImpactToast > 1600) {
              lastImpactToast = now;
              toast(`Hit a ${agent.name}!`);
            }
            vehicle.speed *= 0.32;
            shakeTime = Math.max(shakeTime, 0.35);
          }
        }
        for (const ped of life.pedestrians) {
          const d = Math.hypot(ped.x - px, ped.z - pz);
          if (d < 2.4 && Math.abs(vehicle.speed) > 3) {
            ped.side *= -1; // pedestrian jumps aside
            ped.t += 2.5;
            vehicle.speed *= 0.82;
            if (now - lastImpactToast > 2000) {
              lastImpactToast = now;
              toast('Pedestrian dodged!');
            }
          }
        }
      }
      const ll = unproject(px, pz);
      carLat = ll.lat; carLng = ll.lng;
    }

    // Stream the next city chunk before reaching the edge.
    const centerPos = project(cityCenter.lat, cityCenter.lng);
    if (!cityLoading && Math.hypot(carPos.x - centerPos.x, carPos.z - centerPos.z) > 650) {
      loadCity(carLat, carLng);
    }
  }

  // Place car in the world. Steering turns the car itself.
  const p = project(carLat, carLng);
  if (started && !paused) stepVertical(vehicle, groundHeightAt(p.x, p.z), dt);
  const bounce = started && !paused && Math.abs(vehicle.speed) > 2 && !vehicle.airborne
    ? Math.abs(Math.sin(now * 0.02)) * 0.015 * Math.min(1, Math.abs(vehicle.speed) / 18) : 0;
  carMesh.position.set(p.x, 0.05 + vehicle.y + bounce, p.z);
  carMesh.rotation.order = 'YXZ';
  carMesh.rotation.y = -vehicle.heading - vehicle.drift * 0.6;
  carMesh.rotation.x = vehicle.pitch || 0; // weight transfer
  carMesh.rotation.z = vehicle.roll || 0; // cornering body roll
  wheelSpin -= (vehicle.speed * dt) / 0.36;
  for (const w of carMesh.userData.wheels) {
    w.tyre.rotation.x = wheelSpin;
    w.hub.rotation.x = wheelSpin;
    if (w.front) w.pivot.rotation.y = -vehicle.steer * 0.42; // +steer (right) turns wheels right
  }

  // Camera: behind the car, looking down the road. Drag orbits briefly.
  if (!dragging) camYawOffset *= Math.pow(0.25, dt);
  const fwd = forwardVector();
  const camAngle = vehicle.heading + camYawOffset;
  const camFwd = { x: Math.sin(camAngle), z: -Math.cos(camAngle) };
  shakeTime = Math.max(0, shakeTime - dt);
  const shake = shakeTime > 0 ? (Math.random() - 0.5) * shakeTime * 0.9 : 0;
  if (cameraMode === 2 && started) {
    camera.position.set(p.x + fwd.x * 0.4, 1.35 + vehicle.y, p.z + fwd.z * 0.4);
    camera.lookAt(p.x + fwd.x * 30, 1.1 + vehicle.y, p.z + fwd.z * 30);
  } else {
    const dist = cameraMode === 1 ? 7.5 : 11.5;
    const height = cameraMode === 1 ? 3.1 : 4.6;
    const desired = new THREE.Vector3(
      p.x - camFwd.x * dist, height + shake + vehicle.y, p.z - camFwd.z * dist);
    camPos.lerp(desired, started ? Math.min(1, dt * 4.5) : 1);
    camera.position.copy(camPos);
    camera.lookAt(p.x + fwd.x * 9, 1.4 + vehicle.y, p.z + fwd.z * 9);
  }
  const targetFov = 62 + Math.min(11, Math.abs(vehicle.speed) * 0.34);
  if (Math.abs(camera.fov - targetFov) > 0.1) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }

  if (dustPoints) {
    dustPoints.position.set(p.x, vehicle.y, p.z);
    dustPoints.rotation.y = now * 0.000012;
  }
  if (motionBlurPass) {
    const sp = Math.abs(vehicle.speed);
    motionBlurPass.uniforms.damp.value = sp > 14 ? Math.min(0.72, (sp - 14) / 26) : 0.0;
  }
  // Sun + shadows follow the car.
  sun.position.set(p.x - 180, 260, p.z + 120);
  sun.target.position.set(p.x, 0, p.z);

  // HUD (throttled).
  hudTick += dt;
  if (started && hudTick > 0.08) {
    hudTick = 0;
    $('#speed').textContent = Math.round(Math.abs(vehicle.speed) * 3.6);
    const kmh = Math.abs(vehicle.speed) * 3.6;
    $('#gear').textContent = vehicle.speed < -0.2 ? 'R'
      : vehicle.speed <= 0.2 ? 'N'
      : 'D' + (kmh < 22 ? 1 : kmh < 42 ? 2 : kmh < 68 ? 3 : kmh < 98 ? 4 : 5);
    drawMinimap(p.x, p.z);
  }

  if (composer) composer.render(); else renderer.render(scene, camera);
}

// Debug/testing hook (also lets automated checks confirm the world loaded).
window.__faisalabadDrive = {
  get state() {
    return {
      cityReady, started, paused,
      roads: cityData.roads.length,
      buildings: cityData.buildings.length,
      traffic: life ? life.counts.traffic : 0,
      pedestrians: life ? life.counts.pedestrians : 0,
      signals: life ? life.counts.signals : 0,
      satellite: !!satelliteMesh,
      playerCar: playerModel.name,
      speedKmh: Math.round(Math.abs(vehicle.speed) * 3.6),
      headingDeg: Math.round(((vehicle.heading * 180) / Math.PI + 360) % 360),
      lat: carLat, lng: carLng,
    };
  },
};

loadCity(ORIGIN.lat, ORIGIN.lng, true);
requestAnimationFrame(animate);
