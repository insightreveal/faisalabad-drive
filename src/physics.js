// Faisalabad Drive — vehicle physics and building collision.
// Pure functions with no browser dependencies, so they can be unit-tested
// in Node (see tests/physics.test.mjs) and reused by any renderer.

export const VEHICLE = {
  maxSpeed: 33, // m/s (~119 km/h)
  maxReverse: 8, // m/s (~29 km/h)
  engineAccel: 9.5, // m/s^2 at standstill, tapering with speed
  reverseAccel: 5.5, // m/s^2
  brakeDecel: 16, // m/s^2
  handbrakeDecel: 11, // m/s^2
  dragCoeff: 0.0045, // quadratic air drag
  rollingResistance: 0.35, // m/s^2
  wheelbase: 2.7, // m
  maxSteerLowSpeed: 0.55, // rad of front-wheel angle at parking speed
  maxSteerHighSpeed: 0.035, // rad at top speed (stability, wide turning radius)
  maxYawRate: 1.25, // rad/s cap
  halfWidth: 0.78, // m, collision footprint
  halfLength: 1.95, // m, collision footprint
};

export function createVehicleState() {
  return { speed: 0, steer: 0, heading: 0, drift: 0,
    y: 0, vy: 0, pitch: 0, roll: 0, accel: 0, airborne: false };
}

export const GRAVITY = 9.81;

// Vertical physics: gravity, suspension spring/damper over the ground
// height (bridges, ramps, landing after a jump off a flyover edge).
export function stepVertical(state, groundY, dt) {
  state.vy -= GRAVITY * dt;
  state.y += state.vy * dt;
  if (state.y <= groundY) {
    // Landing: suspension absorbs most of it, small rebound, then settle.
    if (state.vy < -2.2) state.vy = -state.vy * 0.16;
    else state.vy = 0;
    state.y = groundY;
    state.airborne = false;
  } else {
    state.airborne = state.y > groundY + 0.15;
  }
  return state;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// input: { throttle, brake, left, right, handbrake } booleans.
// Mutates and returns state. speed is m/s (negative = reverse),
// heading is radians clockwise from north.
export function stepVehicle(state, input, dt, profile = {}) {
  const accelMul = profile.accel ?? 1;
  const topSpeed = VEHICLE.maxSpeed * (profile.topSpeed ?? 1);
  const gripMul = profile.grip ?? 1;
  const v = VEHICLE;
  if (dt <= 0) return state;

  // --- Longitudinal forces ---
  let accel = 0;
  if (input.throttle) {
    // Engine force tapers as speed approaches top speed.
    const taper = clamp(1 - Math.max(0, state.speed) / topSpeed, 0, 1);
    accel += v.engineAccel * accelMul * (0.25 + 0.75 * taper);
    if (state.speed < 0) accel += v.brakeDecel * 0.6; // throttle brakes reverse
  }
  if (input.brake) {
    if (state.speed > 0.4) {
      accel -= v.brakeDecel; // braking
    } else {
      const taper = clamp(1 - Math.abs(Math.min(0, state.speed)) / v.maxReverse, 0, 1);
      accel -= v.reverseAccel * (0.3 + 0.7 * taper); // reversing
    }
  }
  if (input.handbrake && Math.abs(state.speed) > 0.1) {
    accel -= Math.sign(state.speed) * v.handbrakeDecel;
  }
  // Air drag (quadratic) and rolling resistance.
  accel -= v.dragCoeff * state.speed * Math.abs(state.speed);
  if (!input.throttle && !input.brake && Math.abs(state.speed) > 0.05) {
    accel -= Math.sign(state.speed) * v.rollingResistance;
  }

  state.accel = accel;
  state.speed = clamp(state.speed + accel * dt, -v.maxReverse, topSpeed);
  // Come to a clean stop instead of creeping forever.
  if (!input.throttle && !input.brake && Math.abs(state.speed) < 0.08) state.speed = 0;

  // --- Steering (bicycle model, speed-sensitive) ---
  const target = (input.right ? 1 : 0) - (input.left ? 1 : 0); // +steer = right, heading grows clockwise (N->E)
  const steerRate = target === 0 ? 8 : 4.5; // wheel returns faster than it turns in
  state.steer += (target - state.steer) * Math.min(1, dt * steerRate);
  if (Math.abs(state.steer) < 0.001) state.steer = 0;

  const speedRatio = clamp(Math.abs(state.speed) / topSpeed, 0, 1);
  const maxSteerAngle =
    v.maxSteerLowSpeed + (v.maxSteerHighSpeed - v.maxSteerLowSpeed) * speedRatio;
  const steerAngle = state.steer * maxSteerAngle * (input.handbrake ? 1.5 : 1);
  let yawRate = (state.speed / v.wheelbase) * Math.tan(steerAngle) * gripMul;
  // Tyre grip limit: lateral acceleration cannot exceed mu * g.
  const mu = (input.handbrake ? 0.55 : 0.95) * gripMul;
  const maxYawByGrip = Math.abs(state.speed) > 0.5 ? (mu * GRAVITY) / Math.abs(state.speed) : v.maxYawRate;
  yawRate = clamp(yawRate, -Math.min(v.maxYawRate, maxYawByGrip), Math.min(v.maxYawRate, maxYawByGrip));
  state.yawRate = yawRate;
  state.heading += yawRate * dt;
  // Parking turn: at a standstill the wheel still turns the car slowly,
  // so nose-to-wall never leaves the player permanently stuck.
  if (Math.abs(state.speed) < 1.2 && target !== 0) {
    state.heading += target * 0.55 * dt;
  }

  // --- Drift (visual body slip, stronger with handbrake) ---
  const driftTarget =
    state.steer * clamp(Math.abs(state.speed) / 18, 0, 1) * (input.handbrake ? 0.38 : 0.1);
  state.drift += (driftTarget - state.drift) * Math.min(1, dt * 5);

  // Weight transfer: nose dives under braking, squats under power,
  // body rolls outward in corners (suspension, not rigid).
  const pitchTarget = clamp(-state.accel * 0.006, -0.05, 0.07);
  const rollTarget = clamp((state.yawRate || 0) * state.speed * 0.004, -0.09, 0.09);
  state.pitch += (pitchTarget - state.pitch) * Math.min(1, dt * 6);
  state.roll += (rollTarget - state.roll) * Math.min(1, dt * 5);

  return state;
}

// --- Collision against real building footprints ---

const METERS_PER_DEG_LAT = 111320;
const metersPerDegLng = (lat) => METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);

// Ray-casting point-in-polygon. point and ring are [lng, lat] pairs.
export function pointInPolygon(point, ring) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

// Spatial grid over building footprint rings ([lng, lat] arrays) so a
// collision check only tests buildings near the car.
export class BuildingIndex {
  constructor(cellMeters = 60) {
    this.cell = cellMeters;
    this.buildings = [];
    this.grid = new Map();
  }

  get size() {
    return this.buildings.length;
  }

  #key(xMeters, yMeters) {
    return `${Math.floor(xMeters / this.cell)},${Math.floor(yMeters / this.cell)}`;
  }

  addBuilding(ring) {
    if (!ring || ring.length < 3) return;
    const id = this.buildings.length;
    this.buildings.push(ring);
    let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const [lng, lat] of ring) {
      minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    }
    const midLat = (minLat + maxLat) / 2;
    const x0 = minLng * metersPerDegLng(midLat), x1 = maxLng * metersPerDegLng(midLat);
    const y0 = minLat * METERS_PER_DEG_LAT, y1 = maxLat * METERS_PER_DEG_LAT;
    for (let x = x0; x <= x1 + this.cell; x += this.cell) {
      for (let y = y0; y <= y1 + this.cell; y += this.cell) {
        const key = this.#key(x, y);
        if (!this.grid.has(key)) this.grid.set(key, []);
        this.grid.get(key).push(id);
      }
    }
  }

  // Car footprint corners for a centre position and heading.
  #corners(lng, lat, heading) {
    const fwd = [Math.sin(heading), Math.cos(heading)]; // east, north
    const right = [Math.cos(heading), -Math.sin(heading)];
    const pts = [[lng, lat]];
    for (const f of [-VEHICLE.halfLength, 0, VEHICLE.halfLength]) {
      for (const r of [-VEHICLE.halfWidth, 0, VEHICLE.halfWidth]) {
        const east = fwd[0] * f + right[0] * r;
        const north = fwd[1] * f + right[1] * r;
        pts.push([lng + east / metersPerDegLng(lat), lat + north / METERS_PER_DEG_LAT]);
      }
    }
    return pts;
  }

  collides(lng, lat, heading) {
    if (this.buildings.length === 0) return false;
    const corners = this.#corners(lng, lat, heading);
    const candidates = new Set();
    for (const [clng, clat] of corners) {
      const key = this.#key(clng * metersPerDegLng(clat), clat * METERS_PER_DEG_LAT);
      for (const id of this.grid.get(key) || []) candidates.add(id);
    }
    for (const id of candidates) {
      const ring = this.buildings[id];
      for (const corner of corners) {
        if (pointInPolygon(corner, ring)) return true;
      }
    }
    return false;
  }
}

// Try to move from -> to; on building contact, slide along one axis if
// possible so the car scrapes along a wall instead of sticking to it.
export function resolveMove(index, from, to, heading) {
  if (!index || index.size === 0 || !index.collides(to.lng, to.lat, heading)) {
    return { lng: to.lng, lat: to.lat, collided: false, slid: false };
  }
  if (!index.collides(to.lng, from.lat, heading)) {
    return { lng: to.lng, lat: from.lat, collided: true, slid: true };
  }
  if (!index.collides(from.lng, to.lat, heading)) {
    return { lng: from.lng, lat: to.lat, collided: true, slid: true };
  }
  return { lng: from.lng, lat: from.lat, collided: true, slid: false };
}

// Circle obstacle collision (trees, signals, tower, other vehicles):
// push the car out along the contact normal so it can never pass through.
// Returns { x, z, hit, nx, nz } in world metres.
export function resolveCircleObstacle(x, z, carRadius, obstacle) {
  const dx = x - obstacle.x, dz = z - obstacle.z;
  const minDist = carRadius + obstacle.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return { x, z, hit: false, nx: 0, nz: 0 };
  const dist = Math.sqrt(distSq) || 0.001;
  const nx = dx / dist, nz = dz / dist;
  return { x: obstacle.x + nx * minDist, z: obstacle.z + nz * minDist, hit: true, nx, nz };
}
