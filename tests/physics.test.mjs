// Run with: node tests/physics.test.mjs
import assert from 'node:assert';
import { stepVertical, GRAVITY,
  VEHICLE,
  createVehicleState,
  stepVehicle,
  pointInPolygon,
  BuildingIndex,
  resolveMove,
  resolveCircleObstacle,
} from '../src/physics.js';

const dt = 1 / 60;
const run = (state, input, seconds, profile) => {
  for (let t = 0; t < seconds; t += dt) stepVehicle(state, input, dt, profile);
  return state;
};

// Acceleration: reaches a strong speed but never exceeds top speed.
let s = run(createVehicleState(), { throttle: true }, 20);
assert.ok(s.speed > 25 && s.speed <= VEHICLE.maxSpeed, `top speed ${s.speed}`);

// Coasting: drag + rolling resistance bring the car to a full stop.
s = run(s, {}, 60);
assert.strictEqual(s.speed, 0, 'coasts to stop');

// Brake stops the car, then holding brake reverses (capped).
s = run(createVehicleState(), { throttle: true }, 3);
const fast = s.speed;
s = run(s, { brake: true }, 0.5);
assert.ok(s.speed < fast - 5, 'braking is strong');
s = run(s, { brake: true }, 10);
assert.ok(s.speed < -4 && s.speed >= -VEHICLE.maxReverse, `reverse ${s.speed}`);

// Steering is speed-sensitive: same input yaws less at high speed.
const yawAt = (speed) => {
  const st = createVehicleState();
  st.speed = speed;
  st.steer = 1;
  const before = st.heading;
  stepVehicle(st, { left: true, throttle: true }, dt);
  return Math.abs(st.heading - before) / dt;
};
assert.ok(yawAt(5) > yawAt(30), 'low-speed steering turns sharper');

// Handbrake slows the car and builds drift while steering.
s = createVehicleState();
s.speed = 20;
s = run(s, { handbrake: true, left: true }, 1);
assert.ok(s.speed < 12, `handbrake slows: ${s.speed}`);
assert.ok(Math.abs(s.drift) > 0.05, `drift builds: ${s.drift}`);

// Point in polygon.
const square = [[73.078, 31.417], [73.080, 31.417], [73.080, 31.419], [73.078, 31.419]];
assert.ok(pointInPolygon([73.079, 31.418], square));
assert.ok(!pointInPolygon([73.085, 31.418], square));

// Building collision: inside collides, outside does not, move slides/stops.
const index = new BuildingIndex();
index.addBuilding(square);
assert.strictEqual(index.size, 1);
assert.ok(index.collides(73.079, 31.418, 0), 'inside building collides');
assert.ok(!index.collides(73.085, 31.418, 0), 'outside is free');

const blocked = resolveMove(index, { lng: 73.0795, lat: 31.4165 }, { lng: 73.0795, lat: 31.418 }, 0);
assert.ok(blocked.collided, 'driving into building is blocked');
assert.ok(blocked.lat < 31.418, 'car does not enter the building');

const free = resolveMove(index, { lng: 73.085, lat: 31.418 }, { lng: 73.0851, lat: 31.4181 }, 0);
assert.ok(!free.collided && free.lng === 73.0851, 'free move passes through');


// Vehicle profiles: a Mehran-profile car is slower than an M5-profile car.
const mehran = run(createVehicleState(), { throttle: true }, 15, { accel: 0.55, topSpeed: 0.72, grip: 0.8 });
const m5 = run(createVehicleState(), { throttle: true }, 15, { accel: 1.65, topSpeed: 1.5, grip: 1.22 });
assert.ok(mehran.speed < 26 && m5.speed > mehran.speed + 12, `profiles ${mehran.speed} vs ${m5.speed}`);

// Circle obstacles push the car out instead of letting it pass through.
const pushed = resolveCircleObstacle(1, 0, 1.2, { x: 0, z: 0, radius: 2 });
assert.ok(pushed.hit && Math.hypot(pushed.x, pushed.z) >= 3.19, 'pushed out of obstacle');
const clear = resolveCircleObstacle(10, 0, 1.2, { x: 0, z: 0, radius: 2 });
assert.ok(!clear.hit, 'far obstacle does not collide');



// Steering direction: right key must turn right (heading N -> E, increases),
// left key must turn left (heading decreases). Regression test.
const rightTurn = createVehicleState(); rightTurn.speed = 12;
for (let i = 0; i < 60; i++) stepVehicle(rightTurn, { throttle: true, right: true }, dt);
assert.ok(rightTurn.heading > 0.15, `right key heading ${rightTurn.heading}`);
const leftTurn = createVehicleState(); leftTurn.speed = 12;
for (let i = 0; i < 60; i++) stepVehicle(leftTurn, { throttle: true, left: true }, dt);
assert.ok(leftTurn.heading < -0.15, `left key heading ${leftTurn.heading}`);

console.log('All physics + collision tests passed');

// Vertical physics: falls under gravity, lands, settles on ground.
{
  const st = createVehicleState();
  st.y = 6; st.vy = 0;
  for (let i = 0; i < 240; i++) stepVertical(st, 0, 1 / 60);
  assert(Math.abs(st.y) < 0.05 && Math.abs(st.vy) < 0.2, 'lands and settles');
  const st2 = createVehicleState();
  st2.y = 0; st2.vy = 0;
  for (let i = 0; i < 120; i++) stepVertical(st2, 5.5, 1 / 60);
  assert(st2.y > 5.3, 'suspension lifts onto bridge deck height');
  assert(GRAVITY === 9.81, 'gravity constant');
}
console.log('vertical physics ok');
