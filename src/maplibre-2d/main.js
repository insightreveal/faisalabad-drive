import {
  createVehicleState,
  stepVehicle,
  BuildingIndex,
  resolveMove,
} from '../physics.js';

const start = { lng: 73.0790, lat: 31.4180 }; // Ghanta Ghar
const map = new maplibregl.Map({
  container: 'map',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  center: [start.lng, start.lat],
  zoom: 15.7,
  pitch: 62,
  bearing: 0,
  antialias: true,
  interactive: true,
  attributionControl: true,
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');

const vehicle = createVehicleState();
let lng = start.lng;
let lat = start.lat;
let paused = true;
let started = false;
let lastTime = performance.now();
let lastImpactToast = 0;
const keys = {};

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') togglePause();
  if (e.code === 'KeyR' && started) resetCar();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

function toast(s) {
  const t = document.querySelector('#toast');
  t.textContent = s;
  t.style.opacity = 1;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.style.opacity = 0; }, 2200);
}

function setCollisionStatus(s) {
  const el = document.querySelector('#collisionstatus');
  if (el) el.textContent = s;
}

let buildingSource = null;
let buildingSourceLayer = null;

// --- 3D buildings layer (visual) ---
function add3DBuildings() {
  if (!map.getStyle()) return;
  const layers = map.getStyle().layers || [];
  const buildingLayer = layers.find((l) => /building/i.test(l['source-layer'] || '') && l.source);
  if (!buildingLayer) {
    document.querySelector('#mapstatus').textContent = 'Map loaded · building layer not exposed by current style';
    return;
  }
  buildingSource = buildingLayer.source;
  buildingSourceLayer = buildingLayer['source-layer'];
  if (map.getLayer('faisalabad-3d-buildings')) return;
  const before = layers.find((l) => l.type === 'symbol' && l.layout && l.layout['text-field']);
  map.addLayer({
    id: 'faisalabad-3d-buildings',
    source: buildingLayer.source,
    'source-layer': buildingLayer['source-layer'],
    type: 'fill-extrusion',
    minzoom: 14,
    filter: ['!=', ['get', 'hide_3d'], 'true'],
    paint: {
      'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], ['get', 'height'], 8], 0, '#c7c0ad', 20, '#b7b3a5', 60, '#999d98'],
      'fill-extrusion-height': ['coalesce', ['to-number', ['get', 'render_height']], ['to-number', ['get', 'height']], 8],
      'fill-extrusion-base': ['coalesce', ['to-number', ['get', 'render_min_height']], 0],
      'fill-extrusion-opacity': 0.88,
    },
  }, before ? before.id : undefined);
  document.querySelector('#mapstatus').textContent = 'Real map loaded · 3D buildings where mapped';
}
map.on('load', () => {
  add3DBuildings();
  map.on('styledata', () => { if (!map.getLayer('faisalabad-3d-buildings')) add3DBuildings(); });
});
map.on('error', (e) => { if (e.error) console.warn('Map:', e.error); });
map.on('idle', () => { if (started) rebuildCollisionFromTiles(); });

// --- Building collision data (real OSM footprints from loaded map tiles) ---
// The OpenFreeMap vector tiles already carry building footprint geometry, so
// collision reuses them instead of waiting on a separate Overpass request.
let buildingIndex = new BuildingIndex();
let collisionCenter = null;
let lastCollisionBuild = 0;

function rebuildCollisionFromTiles(force = false) {
  if (!buildingSource || !buildingSourceLayer) return;
  const now = performance.now();
  if (!force && now - lastCollisionBuild < 2000) return;
  if (!force && collisionCenter &&
      distanceMeters(lat, lng, collisionCenter.lat, collisionCenter.lng) < 120) return;
  let features;
  try {
    features = map.querySourceFeatures(buildingSource, { sourceLayer: buildingSourceLayer });
  } catch (e) {
    console.warn('Collision tiles:', e);
    return;
  }
  if (!features || features.length === 0) return;
  const index = new BuildingIndex();
  const seen = new Set();
  for (const feature of features) {
    const geom = feature.geometry;
    if (!geom) continue;
    const polygons = geom.type === 'Polygon' ? [geom.coordinates]
      : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    for (const polygon of polygons) {
      const ring = polygon && polygon[0];
      if (!ring || ring.length < 3) continue;
      // Tiles clip footprints at their edges; keep distinct clipped pieces.
      const key = `${feature.id ?? ''}|${ring[0][0].toFixed(6)},${ring[0][1].toFixed(6)}|${ring.length}`;
      if (seen.has(key)) continue;
      seen.add(key);
      index.addBuilding(ring);
    }
  }
  if (index.size === 0) return;
  buildingIndex = index;
  collisionCenter = { lat, lng };
  lastCollisionBuild = now;
  setCollisionStatus(`Building collision active · ${index.size.toLocaleString()} mapped buildings nearby`);
  ensureNotInsideBuilding();
}

function distanceMeters(aLat, aLng, bLat, bLng) {
  const dx = (aLng - bLng) * 111320 * Math.cos((aLat * Math.PI) / 180);
  const dy = (aLat - bLat) * 111320;
  return Math.hypot(dx, dy);
}

// If the car ends up inside a footprint (e.g. spawn point inside the clock
// tower outline), nudge it to the nearest free spot so it is never stuck.
function ensureNotInsideBuilding() {
  if (!buildingIndex.collides(lng, lat, vehicle.heading)) return;
  for (let radius = 4; radius <= 90; radius += 4) {
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2;
      const testLat = lat + (Math.cos(angle) * radius) / 111320;
      const testLng = lng + (Math.sin(angle) * radius) / (111320 * Math.cos((lat * Math.PI) / 180));
      if (!buildingIndex.collides(testLng, testLat, vehicle.heading)) {
        lat = testLat;
        lng = testLng;
        return;
      }
    }
  }
}

function resetCar() {
  lng = start.lng;
  lat = start.lat;
  vehicle.speed = 0;
  vehicle.steer = 0;
  vehicle.heading = 0;
  vehicle.drift = 0;
  ensureNotInsideBuilding();
  toast('Back at Ghanta Ghar');
}

function togglePause() {
  if (!started) return;
  paused = !paused;
  document.querySelector('#pausebtn').textContent = paused ? 'RESUME' : 'PAUSE';
  toast(paused ? 'Game paused' : 'Back to driving');
}

function tick(now) {
  requestAnimationFrame(tick);
  if (paused || !started) { lastTime = now; return; }
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
  lastTime = now;

  const input = {
    throttle: !!(keys.KeyW || keys.ArrowUp),
    brake: !!(keys.KeyS || keys.ArrowDown),
    left: !!(keys.KeyA || keys.ArrowLeft),
    right: !!(keys.KeyD || keys.ArrowRight),
    handbrake: !!keys.Space,
  };
  stepVehicle(vehicle, input, dt);

  // Move in small substeps so a fast car cannot tunnel through a building.
  const distance = vehicle.speed * dt;
  const steps = Math.max(1, Math.ceil(Math.abs(distance) / 1.2));
  let impact = null;
  for (let i = 0; i < steps; i++) {
    const stepMeters = distance / steps;
    const to = {
      lng: lng + (Math.sin(vehicle.heading) * stepMeters) / (111320 * Math.cos((lat * Math.PI) / 180)),
      lat: lat + (Math.cos(vehicle.heading) * stepMeters) / 111320,
    };
    const result = resolveMove(buildingIndex, { lng, lat }, to, vehicle.heading);
    lng = result.lng;
    lat = result.lat;
    if (result.collided) { impact = result; break; }
  }
  if (impact) {
    const impactSpeedKmh = Math.abs(vehicle.speed) * 3.6;
    vehicle.speed *= impact.slid ? 0.55 : 0.15;
    if (Math.abs(vehicle.speed) < 0.4) vehicle.speed = 0;
    if (impactSpeedKmh > 12 && now - lastImpactToast > 1500) {
      lastImpactToast = now;
      toast('Building collision!');
      const car = document.querySelector('#car');
      car.classList.remove('shake');
      void car.offsetWidth; // restart animation
      car.classList.add('shake');
    }
  }

  // Refresh collision footprints from newly loaded tiles as the car explores.
  rebuildCollisionFromTiles();

  // Chase camera: zoom out a little at speed for a sense of pace.
  const zoom = 16.1 - Math.min(0.7, Math.abs(vehicle.speed) / 45);
  map.jumpTo({ center: [lng, lat], bearing: (vehicle.heading * 180) / Math.PI, pitch: 62, zoom });

  document.querySelector('#speed').textContent = Math.round(Math.abs(vehicle.speed) * 3.6);
  document.querySelector('#gear').textContent = vehicle.speed < -0.2 ? 'R' : vehicle.speed > 0.2 ? 'D' : 'N';
  document.querySelector('#coords').textContent = lat.toFixed(5) + ', ' + lng.toFixed(5);
  const dLng = lng - start.lng;
  const dLat = lat - start.lat;
  document.querySelector('#area').textContent =
    Math.hypot(dLng * 95000, dLat * 111000) < 350 ? 'Ghanta Ghar district'
    : Math.abs(dLng) > 0.018 ? 'Canal / east-west city roads'
    : Math.abs(dLat) > 0.018 ? 'Outer Faisalabad streets'
    : 'Central Faisalabad';
  const visualTilt = -vehicle.steer * 9 - vehicle.drift * 28;
  document.querySelector('#car').style.transform = `translate(-50%,-50%) rotate(${visualTilt}deg)`;
}

document.querySelector('#startbtn').onclick = () => {
  started = true;
  paused = false;
  document.querySelector('#start').style.display = 'none';
  map.resize();
  lastTime = performance.now();
  requestAnimationFrame(tick);
  rebuildCollisionFromTiles(true);
  toast('Engine started · Ghanta Ghar');
};
document.querySelector('#pausebtn').onclick = togglePause;

function bindTouch(id, code) {
  const b = document.getElementById(id);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); keys[code] = true; });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
    b.addEventListener(ev, () => { keys[code] = false; }));
}
bindTouch('gas', 'ArrowUp');
bindTouch('brake', 'ArrowDown');
bindTouch('left', 'ArrowLeft');
bindTouch('right', 'ArrowRight');
