// Faisalabad Drive — living city: traffic, pedestrians, traffic signals.
// Vehicles follow the real OSM road graph on the left-hand side (Pakistan
// drives on the left), stop for red lights and for obstacles ahead.
// Pedestrians walk the sidewalks. Signals sit at major intersections.
import * as THREE from 'three';
import { buildRoadGraph, hashCode } from './city-data.js';

const TRAFFIC_COUNT = 26;
const PEDESTRIAN_COUNT = 42;
const CAR_COLORS = [0xd8d8d8, 0x22262b, 0x8a8f96, 0xb02020, 0x2050a0, 0xe8e4da, 0x3a6b4f, 0xc0c6cc, 0x704214, 0x28418c];
const CLOTHES = [0xf2ede0, 0xd9cfb8, 0x9db4c8, 0x6b7f8f, 0x8a6f52, 0xe6e6e6, 0xb8c4b0, 0x746a5e, 0xa8b8d8, 0xcbb59a];

function headingOf(a, b) {
  return Math.atan2(b.x - a.x, -(b.z - a.z));
}
function classSpeed(cls) {
  return { motorway: 16, trunk: 14, primary: 11, secondary: 10, tertiary: 8.5,
    unclassified: 7, residential: 6.5, living_street: 4, service: 4 }[cls] || 6;
}

// Signal phase: 24 s cycle, north-south and east-west take turns.
export function signalState(heading, timeSec, offset = 0) {
  const phase = ((timeSec + offset) % 24 + 24) % 24;
  const nsAxis = Math.abs(Math.cos(heading)) >= Math.abs(Math.sin(heading));
  if (nsAxis) return phase < 10 ? 'green' : phase < 12 ? 'yellow' : 'red';
  return phase >= 12 && phase < 22 ? 'green' : phase >= 22 ? 'yellow' : 'red';
}

function simpleCar(color, type) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2830, roughness: 0.25 });
  const black = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.9 });
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (type === 'rickshaw') {
    const green = new THREE.MeshStandardMaterial({ color: 0x1e7a3c, roughness: 0.6 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf2c018, roughness: 0.6 });
    add(new THREE.BoxGeometry(1.35, 0.75, 2.5), green, 0, 0.72, 0.15);
    add(new THREE.BoxGeometry(1.3, 0.75, 1.25), yellow, 0, 1.42, 0.55); // canopy cabin
    add(new THREE.BoxGeometry(1.05, 0.5, 0.7), glass, 0, 1.05, -0.95); // driver screen
    add(new THREE.CylinderGeometry(0.3, 0.3, 0.18, 12), black, 0, 0.3, -1.25).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12), black, -0.62, 0.32, 0.95).rotation.z = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12), black, 0.62, 0.32, 0.95).rotation.z = Math.PI / 2;
  } else if (type === 'van') {
    add(new THREE.BoxGeometry(1.95, 1.55, 4.6), paint, 0, 1.12, 0);
    add(new THREE.BoxGeometry(1.8, 0.62, 0.9), glass, 0, 1.28, -2.05);
    for (const [x, z] of [[-0.88, -1.55], [0.88, -1.55], [-0.88, 1.55], [0.88, 1.55]]) {
      add(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 14), black, x, 0.38, z).rotation.z = Math.PI / 2;
    }
  } else {
    add(new THREE.BoxGeometry(1.82, 0.55, 4.3), paint, 0, 0.6, 0);
    add(new THREE.BoxGeometry(1.62, 0.58, 2.0), glass, 0, 1.12, 0.15);
    add(new THREE.BoxGeometry(1.68, 0.09, 2.05), paint, 0, 1.45, 0.15);
    const head = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffeeb0, emissiveIntensity: 1.1 });
    const tail = new THREE.MeshStandardMaterial({ color: 0xb01818, emissive: 0xd02020, emissiveIntensity: 0.8 });
    add(new THREE.BoxGeometry(0.4, 0.15, 0.06), head, -0.6, 0.72, -2.16);
    add(new THREE.BoxGeometry(0.4, 0.15, 0.06), head, 0.6, 0.72, -2.16);
    add(new THREE.BoxGeometry(0.44, 0.14, 0.06), tail, -0.58, 0.74, 2.16);
    add(new THREE.BoxGeometry(0.44, 0.14, 0.06), tail, 0.58, 0.74, 2.16);
    for (const [x, z] of [[-0.84, -1.4], [0.84, -1.4], [-0.84, 1.4], [0.84, 1.4]]) {
      add(new THREE.CylinderGeometry(0.35, 0.35, 0.26, 14), black, x, 0.35, z).rotation.z = Math.PI / 2;
    }
  }
  return g;
}

export function createLife(data, buildingIndex, playerPos) {
  const group = new THREE.Group();
  const graph = buildRoadGraph(data.roads.filter((r) => r.drivable));
  const nodes = [...graph.values()].filter((n) => n.neighbors.length > 0);
  const majorNodes = new Set();
  const signals = [];

  // --- Traffic signals at major intersections ---
  const signalCandidates = nodes
    .map((n) => ({
      node: n,
      major: n.neighbors.filter((e) => ['primary', 'secondary', 'tertiary', 'trunk'].includes(e.road.class)).length,
      dist: Math.hypot(n.x - playerPos.x, n.z - playerPos.z),
    }))
    .filter((c) => c.node.neighbors.length >= 3 && c.major >= 2 && c.dist < 950)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 14);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3c4248, metalness: 0.5, roughness: 0.5 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.7 });
  for (const { node } of signalCandidates) {
    majorNodes.add(node.id);
    const offset = hashCode(node.id) * 24;
    const lamps = [];
    for (const [ox, oz, axisHeading] of [[7.5, 7.5, 0], [-7.5, -7.5, Math.PI / 2]]) {
      const px = node.x + ox, pz = node.z + oz;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.4, 8), poleMat);
      pole.position.set(px, 2.7, pz);
      pole.castShadow = true;
      group.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.25, 0.4), headMat);
      head.position.set(px, 5.2, pz);
      head.lookAt(node.x, 5.2, node.z);
      group.add(head);
      const mats = {};
      ['red', 'yellow', 'green'].forEach((color, i) => {
        const mat = new THREE.MeshStandardMaterial({
          color: 0x222222,
          emissive: color === 'red' ? 0xff2020 : color === 'yellow' ? 0xffc018 : 0x20e060,
          emissiveIntensity: 0.06,
        });
        mats[color] = mat;
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), mat);
        const dirx = node.x - px, dirz = node.z - pz;
        const dl = Math.hypot(dirx, dirz) || 1;
        lamp.position.set(px + (dirx / dl) * 0.24, 5.62 - i * 0.42, pz + (dirz / dl) * 0.24);
        group.add(lamp);
      });
      lamps.push({ mats, axisHeading });
    }
    signals.push({ nodeId: node.id, x: node.x, z: node.z, offset, lamps });
  }
  const signalByNode = new Map(signals.map((s) => [s.nodeId, s]));

  // --- Agent helpers (shared by traffic and pedestrians) ---
  function randomEdgeNear(center, minDist, maxDist, filter) {
    for (let tries = 0; tries < 60; tries++) {
      const node = nodes[Math.floor(Math.random() * nodes.length)];
      const dist = Math.hypot(node.x - center.x, node.z - center.z);
      if (dist < minDist || dist > maxDist) continue;
      const options = node.neighbors.filter((e) => !filter || filter(e.road));
      if (!options.length) continue;
      const edge = options[Math.floor(Math.random() * options.length)];
      return { from: node, to: graph.get(edge.to), road: edge.road };
    }
    return null;
  }
  function chooseNext(agent) {
    const node = graph.get(agent.toId);
    if (!node || !node.neighbors.length) return false;
    const options = node.neighbors.filter((e) => e.to !== agent.fromId);
    const pool = options.length ? options : node.neighbors;
    const curHeading = agent.heading;
    let best = null, bestScore = -Infinity;
    for (const e of pool) {
      const target = graph.get(e.to);
      if (!target) continue;
      const h = headingOf(node, target);
      const continuity = Math.cos(h - curHeading); // prefer going straight
      const majorBonus = ['primary', 'secondary', 'tertiary'].includes(e.road.class) ? 0.35 : 0;
      const score = continuity + majorBonus + Math.random() * 0.9;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    if (!best) return false;
    agent.fromId = agent.toId;
    agent.toId = best.to;
    agent.road = best.road;
    agent.t = 0;
    return true;
  }
  function agentPosition(agent, laneOffset) {
    const a = graph.get(agent.fromId), b = graph.get(agent.toId);
    if (!a || !b) return null;
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const t = Math.min(1, agent.t / len);
    const heading = headingOf(a, b);
    const rightX = Math.cos(heading), rightZ = Math.sin(heading);
    return {
      x: a.x + (b.x - a.x) * t + rightX * laneOffset,
      z: a.z + (b.z - a.z) * t + rightZ * laneOffset,
      heading, len, remaining: len - agent.t,
    };
  }

  // --- Traffic ---
  const traffic = [];
  for (let i = 0; i < TRAFFIC_COUNT; i++) {
    const type = i % 5 === 3 ? 'rickshaw' : i % 7 === 5 ? 'van' : 'car';
    const mesh = simpleCar(CAR_COLORS[i % CAR_COLORS.length], type);
    group.add(mesh);
    const agent = { mesh, type, fromId: null, toId: null, road: null, t: 0, speed: 0, heading: 0, x: 0, z: 0 };
    const edge = randomEdgeNear(playerPos, 35, 620, (r) => r.width >= 6);
    if (edge) {
      agent.fromId = edge.from.id; agent.toId = edge.to.id; agent.road = edge.road;
      agent.t = Math.random() * 20;
    }
    traffic.push(agent);
  }

  // --- Pedestrians (instanced bodies + heads) ---
  const pedBody = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.23, 0.78, 3, 10),
    new THREE.MeshStandardMaterial({ roughness: 0.95 }), PEDESTRIAN_COUNT);
  const pedHead = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.21, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xc89878, roughness: 0.8 }), PEDESTRIAN_COUNT);
  pedBody.castShadow = true;
  const pedestrians = [];
  const colorObj = new THREE.Color();
  for (let i = 0; i < PEDESTRIAN_COUNT; i++) {
    pedBody.setColorAt(i, colorObj.setHex(CLOTHES[i % CLOTHES.length]));
    const agent = { fromId: null, toId: null, road: null, t: 0, speed: 1.15 + Math.random() * 0.7,
      heading: 0, side: Math.random() > 0.5 ? 1 : -1, phase: Math.random() * Math.PI * 2, x: 0, z: 0 };
    const edge = randomEdgeNear(playerPos, 12, 480, null);
    if (edge) {
      agent.fromId = edge.from.id; agent.toId = edge.to.id; agent.road = edge.road;
      agent.t = Math.random() * 15;
    }
    pedestrians.push(agent);
  }
  if (pedBody.instanceColor) pedBody.instanceColor.needsUpdate = true;
  group.add(pedBody, pedHead);
  const dummy = new THREE.Object3D();

  function respawn(agent, center, filter, minDist = 240, maxDist = 580) {
    const edge = randomEdgeNear(center, minDist, maxDist, filter);
    if (!edge) return;
    agent.fromId = edge.from.id; agent.toId = edge.to.id; agent.road = edge.road;
    agent.t = 0; agent.speed = Math.min(agent.speed || 0, 3);
  }

  function update(dt, player, timeSec) {
    // Signals
    for (const signal of signals) {
      for (const lampSet of signal.lamps) {
        const state = signalState(lampSet.axisHeading, timeSec, signal.offset);
        for (const color of ['red', 'yellow', 'green']) {
          lampSet.mats[color].emissiveIntensity = state === color ? 2.2 : 0.06;
        }
      }
    }
    // Traffic
    for (const agent of traffic) {
      if (!agent.fromId) { respawn(agent, player, (r) => r.width >= 6, 60, 620); continue; }
      const lane = -Math.min(agent.road.width / 4, 2.3); // left-hand traffic
      let pos = agentPosition(agent, lane);
      if (!pos) { respawn(agent, player, (r) => r.width >= 6); continue; }
      if (Math.hypot(pos.x - player.x, pos.z - player.z) > 780) {
        respawn(agent, player, (r) => r.width >= 6);
        pos = agentPosition(agent, lane);
        if (!pos) continue;
      }
      let target = classSpeed(agent.road.class) * (agent.type === 'rickshaw' ? 0.72 : 1);
      // Stop for red/yellow at a signalised junction ahead.
      const signal = signalByNode.get(agent.toId);
      if (signal && pos.remaining < 13 && pos.remaining > 2.5) {
        const state = signalState(pos.heading, timeSec, signal.offset);
        if (state !== 'green') target = Math.min(target, Math.max(0, (pos.remaining - 6.5) * 0.9));
      }
      // Brake for the player or another vehicle ahead in the lane.
      const fwdX = Math.sin(pos.heading), fwdZ = -Math.cos(pos.heading);
      const obstacles = [player, ...traffic.filter((o) => o !== agent)];
      for (const ob of obstacles) {
        const dx = ob.x - pos.x, dz = ob.z - pos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        const lateral = Math.abs(dx * Math.cos(pos.heading) + dz * Math.sin(pos.heading));
        if (ahead > 0 && ahead < 12 && lateral < 2.4) {
          target = Math.min(target, Math.max(0, (ahead - 5.5) * 0.8));
        }
      }
      const accel = target > agent.speed ? 2.6 : 7.5;
      agent.speed += Math.max(-accel * dt, Math.min(accel * dt, target - agent.speed));
      agent.t += agent.speed * dt;
      agent.heading = pos.heading;
      if (agent.t >= pos.len) {
        if (!chooseNext(agent)) respawn(agent, player, (r) => r.width >= 6);
      }
      const p2 = agentPosition(agent, lane) || pos;
      agent.x = p2.x; agent.z = p2.z; agent.heading = p2.heading;
      agent.mesh.position.set(p2.x, 0.05, p2.z);
      agent.mesh.rotation.y = -p2.heading;
    }
    // Pedestrians
    pedestrians.forEach((agent, i) => {
      if (!agent.fromId) { respawn(agent, player, null, 20, 480); return; }
      const offset = agent.side * (agent.road.width / 2 + 1.7);
      let pos = agentPosition(agent, offset);
      if (!pos) { respawn(agent, player, null); return; }
      if (Math.hypot(pos.x - player.x, pos.z - player.z) > 620) {
        respawn(agent, player, null, 90, 460);
        pos = agentPosition(agent, offset);
        if (!pos) return;
      }
      agent.t += agent.speed * dt;
      agent.heading = pos.heading;
      if (agent.t >= pos.len && !chooseNext(agent)) respawn(agent, player, null, 40, 460);
      const p2 = agentPosition(agent, offset) || pos;
      agent.x = p2.x; agent.z = p2.z;
      const bob = Math.abs(Math.sin(timeSec * 7 + agent.phase)) * 0.07;
      dummy.rotation.set(0, -p2.heading, Math.sin(timeSec * 7 + agent.phase) * 0.05);
      dummy.scale.setScalar(1);
      dummy.position.set(p2.x, 0.92 + bob, p2.z);
      dummy.updateMatrix();
      pedBody.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 1.68 + bob;
      dummy.updateMatrix();
      pedHead.setMatrixAt(i, dummy.matrix);
    });
    pedBody.instanceMatrix.needsUpdate = true;
    pedHead.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    update,
    traffic,
    counts: { traffic: traffic.length, pedestrians: pedestrians.length, signals: signals.length },
  };
}
