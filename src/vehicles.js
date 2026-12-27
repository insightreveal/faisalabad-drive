// Faisalabad Drive — vehicle models.
// Procedural low-poly models with real-world proportions and signature
// features per named model (Mehran's boxy hatch, Wagon R's tall body,
// Hilux pickup bed, Evo rear wing, bus windows, rickshaw canopy...).
// Traffic uses the whole fleet; the player picks one in the garage.
// NOTE: shapes are inspired by the named models, not licensed replicas.
import * as THREE from 'three';

// style: hatch | sedan | suv | pickup | bus | rickshaw
// profile: physics multipliers (accel, topSpeed, grip)
export const VEHICLE_MODELS = [
  { id: 'mehran', name: 'Suzuki Mehran', style: 'hatch', length: 3.3, width: 1.4, height: 1.41, weight: 10, colors: [0xf0f0f0, 0xc0c6cc, 0x8a2a2a, 0x2a4a7a], profile: { accel: 0.55, topSpeed: 0.72, grip: 0.8 } },
  { id: 'alto', name: 'Suzuki Alto', style: 'hatch', length: 3.4, width: 1.5, height: 1.47, weight: 10, colors: [0xffffff, 0xd8dde2, 0xb02020, 0x3050a0], profile: { accel: 0.62, topSpeed: 0.78, grip: 0.85 } },
  { id: 'cultus', name: 'Suzuki Cultus', style: 'hatch', length: 3.6, width: 1.6, height: 1.54, weight: 9, colors: [0xe8e8e8, 0x9aa2aa, 0x28418c, 0x5a5a5a], profile: { accel: 0.7, topSpeed: 0.85, grip: 0.88 } },
  { id: 'swift', name: 'Suzuki Swift', style: 'hatch', length: 3.85, width: 1.73, height: 1.5, weight: 7, colors: [0xd02020, 0xffffff, 0x22262b, 0x9aa2aa], profile: { accel: 0.92, topSpeed: 1.0, grip: 1.05 }, spoiler: true },
  { id: 'wagonr', name: 'Suzuki Wagon R', style: 'hatch', length: 3.6, width: 1.48, height: 1.67, weight: 9, colors: [0xffffff, 0xd8dde2, 0x7a8a96, 0xb8a888], profile: { accel: 0.66, topSpeed: 0.82, grip: 0.82 }, tall: true },
  { id: 'city', name: 'Honda City', style: 'sedan', length: 4.45, width: 1.7, height: 1.47, weight: 9, colors: [0xffffff, 0x22262b, 0x9aa2aa, 0x6b1a1a], profile: { accel: 0.95, topSpeed: 1.05, grip: 1.0 } },
  { id: 'corolla', name: 'Toyota Corolla Grande', style: 'sedan', length: 4.63, width: 1.78, height: 1.43, weight: 10, colors: [0xffffff, 0x1c1f24, 0xb8bec6, 0x8a6f3c], profile: { accel: 1.0, topSpeed: 1.08, grip: 1.02 } },
  { id: 'mercedes-e', name: 'Mercedes-Benz E-Class', style: 'sedan', length: 4.94, width: 1.86, height: 1.47, weight: 2, colors: [0x14161a, 0xd8dde2, 0x3a4148], profile: { accel: 1.25, topSpeed: 1.3, grip: 1.1 }, grille: 'mercedes' },
  { id: 'bmw5', name: 'BMW 5 Series', style: 'sedan', length: 5.06, width: 1.9, height: 1.48, weight: 2, colors: [0x1a2436, 0xd8dde2, 0x22262b], profile: { accel: 1.3, topSpeed: 1.32, grip: 1.12 }, grille: 'bmw' },
  { id: 'bmw-m5', name: 'BMW M5', style: 'sedan', length: 5.1, width: 1.9, height: 1.47, weight: 1, colors: [0x2050a0, 0x14161a, 0x5a6b2a], profile: { accel: 1.65, topSpeed: 1.5, grip: 1.22 }, grille: 'bmw', spoiler: true },
  { id: 'audi-a6', name: 'Audi A6', style: 'sedan', length: 4.94, width: 1.89, height: 1.46, weight: 2, colors: [0x2c3138, 0xd8dde2, 0x5a1a1a], profile: { accel: 1.28, topSpeed: 1.3, grip: 1.1 }, grille: 'audi' },
  { id: 'range-rover', name: 'Range Rover Sport', style: 'suv', length: 4.95, width: 2.0, height: 1.82, weight: 2, colors: [0x14161a, 0xe8e8e8, 0x3a4a42], profile: { accel: 1.2, topSpeed: 1.22, grip: 1.0 } },
  { id: 'fortuner', name: 'Toyota Fortuner', style: 'suv', length: 4.8, width: 1.86, height: 1.84, weight: 6, colors: [0xffffff, 0x1c1f24, 0x8a8f96], profile: { accel: 0.95, topSpeed: 1.05, grip: 0.92 } },
  { id: 'landcruiser', name: 'Toyota Land Cruiser V8', style: 'suv', length: 5.0, width: 1.98, height: 1.9, weight: 4, colors: [0xffffff, 0x14161a, 0xcac2b0], profile: { accel: 1.05, topSpeed: 1.1, grip: 0.9 }, bullbar: true },
  { id: 'prado', name: 'Toyota Prado', style: 'suv', length: 4.84, width: 1.88, height: 1.89, weight: 4, colors: [0xe8e8e8, 0x22262b, 0x9aa2aa], profile: { accel: 0.92, topSpeed: 1.02, grip: 0.9 }, spareWheel: true },
  { id: 'hilux', name: 'Toyota Hilux Revo', style: 'pickup', length: 5.33, width: 1.86, height: 1.82, weight: 6, colors: [0xffffff, 0x8a2a1a, 0x2c3138, 0x9aa2aa], profile: { accel: 0.95, topSpeed: 1.05, grip: 0.88 }, bullbar: true },
  { id: 'civic-ek', name: 'Honda Civic EK', style: 'sedan', length: 4.45, width: 1.7, height: 1.37, weight: 2, colors: [0xd8b018, 0x2050a0, 0x14161a, 0xd02020], profile: { accel: 1.15, topSpeed: 1.18, grip: 1.15 }, spoiler: true, lowered: true },
  { id: 'evo9', name: 'Mitsubishi Lancer Evolution IX', style: 'sedan', length: 4.49, width: 1.77, height: 1.45, weight: 2, colors: [0xd02020, 0xe8e8e8, 0x28418c], profile: { accel: 1.55, topSpeed: 1.42, grip: 1.25 }, spoiler: true, bigWing: true, hoodScoop: true },
  { id: 'rickshaw', name: 'Rickshaw', style: 'rickshaw', length: 2.6, width: 1.35, height: 1.78, weight: 10, colors: [0x1e7a3c], profile: { accel: 0.45, topSpeed: 0.55, grip: 0.75 } },
  { id: 'bus', name: 'Bus', style: 'bus', length: 10.5, width: 2.55, height: 3.1, weight: 3, colors: [0x2a7a4a, 0xd8d8d8, 0x2050a0, 0xc86a18], profile: { accel: 0.4, topSpeed: 0.8, grip: 0.7 } },
];

export function pickTrafficModel() {
  const total = VEHICLE_MODELS.reduce((a, m) => a + m.weight, 0);
  let r = Math.random() * total;
  for (const m of VEHICLE_MODELS) {
    r -= m.weight;
    if (r <= 0) return m;
  }
  return VEHICLE_MODELS[0];
}

const labelCache = new Map();
export function nameLabel(name) {
  if (!labelCache.has(name)) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(10,18,24,0.72)';
    const w = Math.min(500, 34 + name.length * 24);
    ctx.beginPath();
    ctx.roundRect((512 - w) / 2, 14, w, 64, 16);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px system-ui, Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 256, 48);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    labelCache.set(name, tex);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: labelCache.get(name), transparent: true, depthWrite: false,
  }));
  sprite.scale.set(3.9, 0.73, 1);
  return sprite;
}

// Build a vehicle mesh facing -z. Returns group with userData.wheels
// ([{pivot, tyre, hub, front}]) and userData.radius for collision.

// Hand-designed silhouette per model (PUBG-style custom models):
// nose = bonnet length share, cabinF/cabinR = glasshouse front/rear,
// roofDrop = rear slope, belt = beltline share of height.
const SHAPES = {
  mehran:      { nose: 0.30, cabinF: 0.22, cabinR: -0.46, roofDrop: 0.02, belt: 0.40, boxy: 1 },
  alto:        { nose: 0.26, cabinF: 0.24, cabinR: -0.42, roofDrop: 0.10, belt: 0.44 },
  cultus:      { nose: 0.30, cabinF: 0.24, cabinR: -0.42, roofDrop: 0.12, belt: 0.43 },
  swift:       { nose: 0.32, cabinF: 0.22, cabinR: -0.40, roofDrop: 0.18, belt: 0.42 },
  wagonr:      { nose: 0.24, cabinF: 0.26, cabinR: -0.46, roofDrop: 0.02, belt: 0.46, boxy: 1 },
  city:        { nose: 0.36, cabinF: 0.30, cabinR: -0.30, roofDrop: 0.22, belt: 0.42 },
  corolla:     { nose: 0.38, cabinF: 0.32, cabinR: -0.32, roofDrop: 0.20, belt: 0.42 },
  'mercedes-e':{ nose: 0.40, cabinF: 0.30, cabinR: -0.34, roofDrop: 0.26, belt: 0.40 },
  bmw5:        { nose: 0.40, cabinF: 0.30, cabinR: -0.34, roofDrop: 0.24, belt: 0.40 },
  'bmw-m5':    { nose: 0.40, cabinF: 0.30, cabinR: -0.34, roofDrop: 0.24, belt: 0.39 },
  'audi-a6':   { nose: 0.40, cabinF: 0.30, cabinR: -0.36, roofDrop: 0.30, belt: 0.40 },
  'range-rover':{ nose: 0.36, cabinF: 0.34, cabinR: -0.46, roofDrop: 0.06, belt: 0.48 },
  fortuner:    { nose: 0.38, cabinF: 0.34, cabinR: -0.46, roofDrop: 0.08, belt: 0.48 },
  landcruiser: { nose: 0.38, cabinF: 0.34, cabinR: -0.47, roofDrop: 0.04, belt: 0.48, boxy: 1 },
  prado:       { nose: 0.38, cabinF: 0.34, cabinR: -0.46, roofDrop: 0.06, belt: 0.48 },
  hilux:       { nose: 0.38, cabinF: 0.38, cabinR: -0.02, roofDrop: 0.02, belt: 0.48 },
  'civic-ek':  { nose: 0.38, cabinF: 0.30, cabinR: -0.30, roofDrop: 0.16, belt: 0.38 },
  evo9:        { nose: 0.38, cabinF: 0.30, cabinR: -0.32, roofDrop: 0.14, belt: 0.40 },
};

let _paintRough = null;
function paintRoughTex() {
  if (_paintRough) return _paintRough;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8c8c8c'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 12 + Math.random() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, Math.random() > 0.5 ? 'rgba(60,60,60,0.55)' : 'rgba(190,190,190,0.5)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  _paintRough = new THREE.CanvasTexture(c);
  _paintRough.wrapS = _paintRough.wrapT = THREE.RepeatWrapping;
  return _paintRough;
}

export function buildVehicleMesh(model, colorHex) {
  const g = new THREE.Group();
  const L = model.length, W = model.width, H = model.height;
  const paint = new THREE.MeshPhysicalMaterial({
    color: colorHex ?? model.colors[0], metalness: 0.25, roughness: 0.55,
    roughnessMap: paintRoughTex(), clearcoat: 0.7, clearcoatRoughness: 0.25,
    clearcoatRoughnessMap: paintRoughTex() });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1a2c38, metalness: 0.1,
    roughness: 0.08, clearcoat: 1 });
  const black = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc9d2d8, metalness: 0.85, roughness: 0.25 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffeeb0, emissiveIntensity: 1.3 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xb01818, emissive: 0xd02020, emissiveIntensity: 0.85 });
  const wheels = [];
  const addWheel = (x, z, r, front) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, r, z);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.72, 18), black);
    tyre.rotation.z = Math.PI / 2;
    tyre.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, r * 0.76, 16), chrome);
    hub.rotation.z = Math.PI / 2;
    pivot.add(tyre, hub);
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(r * 0.8, r * 0.16, r * 0.95), black);
      spoke.rotation.x = (s / 5) * Math.PI;
      pivot.add(spoke);
    }
    g.add(pivot);
    wheels.push({ pivot, tyre, hub, front, radius: r });
  };

  if (model.style === 'rickshaw') {
    const green = paint;
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c018, roughness: 0.55 });
    add(new THREE.BoxGeometry(W, 0.72, L * 0.82), green, 0, 0.68, 0.12);
    add(new THREE.BoxGeometry(W * 0.96, 0.8, L * 0.48), yellow, 0, 1.42, L * 0.2);
    add(new THREE.BoxGeometry(W * 0.8, 0.55, 0.08), glass, 0, 1.12, -L * 0.36, -0.18);
    add(new THREE.BoxGeometry(W * 0.7, 0.14, 0.06), headMat, 0, 0.72, -L * 0.42);
    // Decorated canopy edge, mudguards, bench, driver silhouette.
    add(new THREE.BoxGeometry(W * 1.02, 0.09, L * 0.52),
      new THREE.MeshStandardMaterial({ color: 0xd02020, roughness: 0.6 }), 0, 1.86, L * 0.2);
    add(new THREE.BoxGeometry(W * 0.86, 0.12, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x6b2a1a, roughness: 0.9 }), 0, 0.92, L * 0.3);
    add(new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xb87a52, roughness: 0.8 }), 0, 1.32, -L * 0.08);
    add(new THREE.CapsuleGeometry(0.19, 0.34, 3, 10),
      new THREE.MeshStandardMaterial({ color: 0xf2ede0, roughness: 0.95 }), 0, 0.98, -L * 0.06);
    for (const side of [-1, 1]) {
      const guard = add(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 14, 1, false, 0, Math.PI),
        green, side * (W / 2 - 0.08), 0.34, L * 0.36);
      guard.rotation.z = Math.PI / 2;
    }
    addWheel(0, -L * 0.42, 0.3, true);
    addWheel(-W / 2 + 0.08, L * 0.36, 0.32, false);
    addWheel(W / 2 - 0.08, L * 0.36, 0.32, false);
  } else if (model.style === 'bus') {
    add(new THREE.BoxGeometry(W, H * 0.78, L), paint, 0, H * 0.52, 0);
    add(new THREE.BoxGeometry(W * 0.94, H * 0.3, 0.1), glass, 0, H * 0.72, -L / 2 - 0.02);
    // Window band + route board.
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.06, H * 0.26, L * 0.88), glass, side * (W / 2 + 0.01), H * 0.72, 0);
      add(new THREE.BoxGeometry(0.05, H * 0.1, L * 0.9),
        new THREE.MeshStandardMaterial({ color: 0xf2c018, roughness: 0.6 }), side * (W / 2 + 0.01), H * 0.38, 0);
    }
    add(new THREE.BoxGeometry(W * 0.6, 0.42, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), 0, H * 0.94, -L / 2 - 0.03);
    add(new THREE.BoxGeometry(0.5, 0.22, 0.07), headMat, -W * 0.34, H * 0.3, -L / 2 - 0.03);
    add(new THREE.BoxGeometry(0.5, 0.22, 0.07), headMat, W * 0.34, H * 0.3, -L / 2 - 0.03);
    add(new THREE.BoxGeometry(0.5, 0.22, 0.07), tailMat, -W * 0.34, H * 0.3, L / 2 + 0.03);
    add(new THREE.BoxGeometry(0.5, 0.22, 0.07), tailMat, W * 0.34, H * 0.3, L / 2 + 0.03);
    addWheel(-W / 2 + 0.12, -L * 0.36, 0.48, true);
    addWheel(W / 2 - 0.12, -L * 0.36, 0.48, true);
    addWheel(-W / 2 + 0.12, L * 0.36, 0.48, false);
    addWheel(W / 2 - 0.12, L * 0.36, 0.48, false);
  } else {
    // Real car silhouette: side profile extruded across the width, with a
    // separate glass cabin profile — bonnet, windshield slope, roof and
    // trunk/hatch slopes instead of stacked boxes.
    const ride = model.lowered ? 0.26 : model.style === 'suv' || model.style === 'pickup' ? 0.46 : 0.34;
    const shapeDef = SHAPES[model.id] || { nose: 0.36, cabinF: 0.3, cabinR: -0.36, roofDrop: 0.16, belt: 0.42 };
    const belt = ride + H * shapeDef.belt; // beltline height
    const profileMesh = (pts, width, mat) => {
      // Smooth the silhouette through its control points (closed spline).
      const curve = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
      const smooth = curve.getPoints(pts.length * 6);
      const shape = new THREE.Shape(smooth);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: width, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.055, bevelSegments: 3,
      });
      geo.rotateY(Math.PI / 2); // shape +x (front) -> world -z, depth -> width
      geo.translate(-width / 2, 0, 0);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      g.add(mesh);
      return mesh;
    };
    // Lower body profile, u: -L/2 rear .. +L/2 front.
    const noseY = model.style === 'suv' || model.style === 'pickup' ? belt - 0.04 : belt - H * 0.1;
    profileMesh([
      [-L / 2, ride + 0.12], [-L / 2 - 0.02, belt - 0.1], [-L / 2 + L * 0.06, belt],
      [L * 0.18, belt], [L * 0.34, noseY + 0.05], [L / 2 - 0.12, noseY - 0.08],
      [L / 2, ride + 0.22], [L / 2 - 0.08, ride], [-L / 2 + 0.08, ride],
    ], W * 0.94, paint);
    // Glass cabin profile by style.
    const cF = L * shapeDef.cabinF, cR = L * shapeDef.cabinR;
    const roofR = cR + L * (0.04 + shapeDef.roofDrop);
    const roofF = cF - L * 0.14;
    const cabin = [
      [cR, belt - 0.04],
      [cR + L * 0.02, belt + (H - belt) * 0.45],
      [roofR, H - 0.04],
      [(roofR + roofF) / 2, H],
      [roofF, H - 0.03],
      [cF - L * 0.04, belt + (H - belt) * 0.4],
      [cF, belt - 0.04],
    ];
    profileMesh(cabin, W * 0.8, glass);
    // Painted roof panel over the glass.
    const roofRear = cabin[2][0], roofFront = cabin[4][0];
    profileMesh([
      [roofRear - 0.03, H - 0.07], [roofRear, H + 0.015], [roofFront, H + 0.015], [roofFront + 0.05, H - 0.07],
    ], W * 0.84, paint);
    // B-pillars + door shut lines + handles.
    for (const side of [-1, 1]) {
      const sx = side * (W * 0.475);
      add(new THREE.BoxGeometry(0.03, H * 0.34, 0.07), black, sx, (belt + H) / 2, -L * 0.02);
      add(new THREE.BoxGeometry(0.025, belt - ride - 0.1, 0.035), black, sx, (ride + belt) / 2, -L * 0.04);
      add(new THREE.BoxGeometry(0.025, belt - ride - 0.1, 0.035), black, sx, (ride + belt) / 2, L * 0.2);
      add(new THREE.BoxGeometry(0.04, 0.045, 0.3), chrome, sx, belt - 0.14, L * 0.12);
      add(new THREE.BoxGeometry(0.04, 0.045, 0.3), chrome, sx, belt - 0.14, -L * 0.14);
      add(new THREE.BoxGeometry(0.05, 0.16, L * 0.62), black, sx, ride + 0.02, 0); // side skirt
    }
    if (model.style === 'pickup') {
      add(new THREE.BoxGeometry(W * 0.96, 0.44, 0.1), paint, 0, belt + 0.14, L / 2 - 0.06);
      add(new THREE.BoxGeometry(0.1, 0.44, L * 0.42), paint, -W / 2 + 0.05, belt + 0.14, L * 0.27);
      add(new THREE.BoxGeometry(0.1, 0.44, L * 0.42), paint, W / 2 - 0.05, belt + 0.14, L * 0.27);
      add(new THREE.BoxGeometry(W * 0.84, 0.06, L * 0.4), black, 0, belt - 0.04, L * 0.27);
    }
    if (model.style === 'suv') {
      add(new THREE.BoxGeometry(0.07, 0.07, L * 0.52), chrome, -W * 0.36, H + 0.07, -L * 0.14);
      add(new THREE.BoxGeometry(0.07, 0.07, L * 0.52), chrome, W * 0.36, H + 0.07, -L * 0.14);
    }
    // Bumpers, grille, lights.
    add(new THREE.BoxGeometry(W * 0.98, 0.3, 0.34), black, 0, ride + 0.1, -L / 2 - 0.05);
    add(new THREE.BoxGeometry(W * 0.98, 0.3, 0.34), black, 0, ride + 0.1, L / 2 + 0.05);
    if (model.grille === 'bmw') {
      add(new THREE.BoxGeometry(W * 0.2, 0.32, 0.08), black, -W * 0.13, belt - 0.16, -L / 2 - 0.04);
      add(new THREE.BoxGeometry(W * 0.2, 0.32, 0.08), black, W * 0.13, belt - 0.16, -L / 2 - 0.04);
    } else if (model.grille === 'audi') {
      add(new THREE.BoxGeometry(W * 0.54, 0.44, 0.08), black, 0, belt - 0.24, -L / 2 - 0.04);
    } else if (model.grille === 'mercedes') {
      add(new THREE.BoxGeometry(W * 0.58, 0.3, 0.08), chrome, 0, belt - 0.16, -L / 2 - 0.04);
    } else {
      add(new THREE.BoxGeometry(W * 0.46, 0.2, 0.08), black, 0, belt - 0.18, -L / 2 - 0.04);
    }
    for (const side of [-1, 1]) {
      const head = add(new THREE.BoxGeometry(W * 0.3, 0.14, 0.09), headMat,
        side * W * 0.34, belt - 0.12, -L / 2 - 0.04);
      head.rotation.y = -side * 0.22; // swept-back headlights
      const tail = add(new THREE.BoxGeometry(W * 0.32, 0.14, 0.09), tailMat,
        side * W * 0.33, belt - 0.1, L / 2 + 0.04);
      tail.rotation.y = side * 0.18;
      // Chrome window surround along the beltline.
      add(new THREE.BoxGeometry(0.03, 0.05, L * 0.52), chrome,
        side * (W * 0.425), belt + 0.02, -L * 0.05);
    }
    add(new THREE.BoxGeometry(W * 0.36, 0.07, 0.06), tailMat, 0, belt - 0.1, L / 2 + 0.04);
    add(new THREE.BoxGeometry(0.58, 0.17, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.5 }), 0, ride + 0.16, -L / 2 - 0.24);
    // Volumetric headlight beams (additive cones).
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff2c8, transparent: true, opacity: 0.035,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.6, 5.5, 16, 1, true), beamMat);
      beam.position.set(side * W * 0.34, belt - 0.18, -L / 2 - 2.85);
      beam.rotation.x = -Math.PI / 2 - 0.045;
      g.add(beam);
    }
    const exhaust = add(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 10), chrome,
      -W * 0.32, ride - 0.02, L / 2 + 0.12);
    exhaust.rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.58, 0.17, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.5 }), 0, ride + 0.14, L / 2 + 0.23);
    const mirrorZ = model.style === 'pickup' ? -L * 0.3 : -L * 0.2;
    add(new THREE.BoxGeometry(0.1, 0.16, 0.3), paint, -W / 2 - 0.06, belt + H * 0.16, mirrorZ);
    add(new THREE.BoxGeometry(0.1, 0.16, 0.3), paint, W / 2 + 0.06, belt + H * 0.16, mirrorZ);
    if (model.spoiler || model.bigWing) {
      const wingY = model.bigWing ? H + 0.34 : belt + 0.38;
      add(new THREE.BoxGeometry(W * 0.94, 0.07, 0.38), paint, 0, wingY, L / 2 - 0.14);
      add(new THREE.BoxGeometry(0.08, Math.max(0.12, wingY - belt), 0.3), black, -W * 0.34, (wingY + belt) / 2, L / 2 - 0.14);
      add(new THREE.BoxGeometry(0.08, Math.max(0.12, wingY - belt), 0.3), black, W * 0.34, (wingY + belt) / 2, L / 2 - 0.14);
    }
    if (model.hoodScoop) {
      add(new THREE.BoxGeometry(W * 0.36, 0.15, L * 0.16), black, 0, belt + 0.02, -L * 0.3);
    }
    if (model.bullbar) {
      add(new THREE.BoxGeometry(W * 0.82, 0.13, 0.13), chrome, 0, ride + 0.48, -L / 2 - 0.36);
      add(new THREE.BoxGeometry(0.13, 0.68, 0.13), chrome, -W * 0.37, ride + 0.48, -L / 2 - 0.36);
      add(new THREE.BoxGeometry(0.13, 0.68, 0.13), chrome, W * 0.37, ride + 0.48, -L / 2 - 0.36);
    }
    if (model.spareWheel) {
      const spare = add(new THREE.CylinderGeometry(0.44, 0.44, 0.26, 18), black, 0, belt + 0.28, L / 2 + 0.18);
      spare.rotation.x = Math.PI / 2;
    }
    const wr = model.style === 'suv' || model.style === 'pickup' ? 0.43 : model.lowered ? 0.31 : 0.35;
    const wheelBase = L * 0.32;
    // Dark wheel-arch discs behind the wheels.
    for (const side of [-1, 1]) {
      for (const wz of [-wheelBase, wheelBase]) {
        const arch = add(new THREE.CylinderGeometry(wr * 1.22, wr * 1.22, 0.06, 20), black,
          side * (W * 0.47), wr, wz);
        arch.rotation.z = Math.PI / 2;
      }
    }
    addWheel(-W / 2 + 0.04, -wheelBase, wr, true);
    addWheel(W / 2 - 0.04, -wheelBase, wr, true);
    addWheel(-W / 2 + 0.04, wheelBase, wr, false);
    addWheel(W / 2 - 0.04, wheelBase, wr, false);
  }
  g.userData.wheels = wheels;
  g.userData.model = model;
  g.userData.radius = Math.max(model.width, model.length * 0.42);
  return g;
}
