// Faisalabad Drive — living city: traffic, pedestrians, traffic signals.
// Vehicles follow the real OSM road graph on the left-hand side (Pakistan
// drives on the left), stop for red lights and for obstacles ahead.
// Pedestrians walk the sidewalks. Signals sit at major intersections.
import * as THREE from 'three';
import { buildRoadGraph, hashCode } from './city-data.js?v=20261228j';
import { pickTrafficModel, buildVehicleMesh, nameLabel } from './vehicles.js?v=20261228j';

const TRAFFIC_COUNT = 36;
const PEDESTRIAN_COUNT = 56;
const CLOTHES = [0xf2ede0, 0xd9cfb8, 0x9db4c8, 0x6b7f8f, 0x8a6f52, 0xe6e6e6, 0xb8c4b0, 0x746a5e,
  0xa8b8d8, 0xcbb59a, 0x7a9e7e, 0xc48a9a, 0x5a7a9e, 0xd8b8d8, 0x9e6b4a, 0x4a6b5a];
const SKIN = [0xb87a52, 0xc89878, 0xa86844, 0xd8a888, 0x9a5f3c];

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
    .slice(0, 18);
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
    const model = pickTrafficModel();
    const color = model.colors[Math.floor(Math.random() * model.colors.length)];
    const mesh = buildVehicleMesh(model, color);
    const label = nameLabel(model.name);
    label.position.y = model.height + 0.85;
    mesh.add(label);
    group.add(mesh);
    const agent = { mesh, label, model, type: model.style, name: model.name,
      radius: mesh.userData.radius, fromId: null, toId: null, road: null,
      t: 0, speed: 0, heading: 0, x: 0, z: 0 };
    const filter = model.style === 'bus'
      ? (r) => ['primary', 'secondary', 'tertiary'].includes(r.class)
      : (r) => r.width >= 6;
    agent.filter = filter;
    const edge = randomEdgeNear(playerPos, 24, 320, filter);
    if (edge) {
      agent.fromId = edge.from.id; agent.toId = edge.to.id; agent.road = edge.road;
      agent.t = Math.random() * 20;
    }
    traffic.push(agent);
  }

  // --- Pedestrians: articulated people (head, torso, swinging arms/legs) ---
  const pedMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const makeInst = (geo, mat) => {
    const m = new THREE.InstancedMesh(geo, mat, PEDESTRIAN_COUNT);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  // Kameez torso (tapered, wider at the hem), smaller head with hair,
  // dupatta drape for some, shalwar legs, hands and shoes.
  const pedTorso = makeInst(new THREE.CylinderGeometry(0.2, 0.31, 0.82, 12), pedMat);
  const pedHead = makeInst(new THREE.SphereGeometry(0.16, 16, 14), skinMat);
  const pedHair = makeInst(new THREE.SphereGeometry(0.168, 16, 10), pedMat);
  const pedCap = makeInst(new THREE.CylinderGeometry(0.17, 0.18, 0.1, 12), pedMat);
  const pedDupatta = makeInst(new THREE.CylinderGeometry(0.2, 0.36, 0.66, 12, 1, true), pedMat);
  const pedArmL = makeInst(new THREE.CapsuleGeometry(0.065, 0.46, 3, 8), pedMat);
  const pedArmR = makeInst(new THREE.CapsuleGeometry(0.065, 0.46, 3, 8), pedMat);
  const pedHandL = makeInst(new THREE.SphereGeometry(0.065, 10, 8), skinMat);
  const pedHandR = makeInst(new THREE.SphereGeometry(0.065, 10, 8), skinMat);
  const pedLegL = makeInst(new THREE.CylinderGeometry(0.1, 0.135, 0.74, 10), pedMat);
  const pedLegR = makeInst(new THREE.CylinderGeometry(0.1, 0.135, 0.74, 10), pedMat);
  const pedShoeL = makeInst(new THREE.BoxGeometry(0.11, 0.07, 0.27), pedMat);
  const pedShoeR = makeInst(new THREE.BoxGeometry(0.11, 0.07, 0.27), pedMat);
  const pedestrians = [];
  const colorObj = new THREE.Color();
  for (let i = 0; i < PEDESTRIAN_COUNT; i++) {
    const variant = i % 10; // 0-5 men, 6-8 dupatta, 9 burqa
    const cloth = variant === 9 ? 0x1c1c20 : CLOTHES[(i * 7) % CLOTHES.length];
    const skin = SKIN[i % SKIN.length];
    pedTorso.setColorAt(i, colorObj.setHex(cloth));
    pedArmL.setColorAt(i, colorObj.setHex(cloth));
    pedArmR.setColorAt(i, colorObj.setHex(cloth));
    pedLegL.setColorAt(i, colorObj.setHex(variant >= 6 ? cloth : (i % 3 ? 0xf0ead8 : cloth)));
    pedLegR.setColorAt(i, colorObj.setHex(variant >= 6 ? cloth : (i % 3 ? 0xf0ead8 : cloth)));
    pedCap.setColorAt(i, colorObj.setHex(i % 4 ? cloth : 0xffffff));
    pedHair.setColorAt(i, colorObj.setHex(variant >= 6 ? cloth : 0x1a1410));
    pedDupatta.setColorAt(i, colorObj.setHex(
      variant === 9 ? 0x1c1c20 : CLOTHES[(i * 3 + 5) % CLOTHES.length]));
    pedHead.setColorAt(i, colorObj.setHex(skin));
    pedHandL.setColorAt(i, colorObj.setHex(skin));
    pedHandR.setColorAt(i, colorObj.setHex(skin));
    pedShoeL.setColorAt(i, colorObj.setHex(i % 2 ? 0x2a2018 : 0x4a3420));
    pedShoeR.setColorAt(i, colorObj.setHex(i % 2 ? 0x2a2018 : 0x4a3420));
    const agent = { fromId: null, toId: null, road: null, t: 0, speed: 1.15 + Math.random() * 0.7,
      heading: 0, side: Math.random() > 0.5 ? 1 : -1, phase: Math.random() * Math.PI * 2,
      x: 0, z: 0, scale: i % 11 === 0 ? 0.72 : 0.9 + Math.random() * 0.15,
      cap: variant < 6 && i % 3 !== 0, dupatta: variant >= 6 };
    const edge = randomEdgeNear(playerPos, 10, 330, null);
    if (edge) {
      agent.fromId = edge.from.id; agent.toId = edge.to.id; agent.road = edge.road;
      agent.t = Math.random() * 15;
    }
    pedestrians.push(agent);
  }
  for (const m of [pedTorso, pedArmL, pedArmR, pedLegL, pedLegR, pedCap, pedHair, pedDupatta, pedHead, pedHandL, pedHandR, pedShoeL, pedShoeR]) {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  const dummy = new THREE.Object3D();
  // Local (lx right, lz back) -> world for a heading.
  const toWorld = (px, pz, heading, lx, lz) => ({
    x: px + lx * Math.cos(heading) - lz * Math.sin(heading),
    z: pz + lx * Math.sin(heading) + lz * Math.cos(heading),
  });
  function setPart(mesh, i, px, pz, heading, lx, y, lz, swing, scale) {
    const w = toWorld(px, pz, heading, lx * scale, lz * scale);
    dummy.position.set(w.x, y * scale, w.z);
    dummy.rotation.set(swing, -heading, 0, 'YXZ');
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }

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
      if (!agent.fromId) { respawn(agent, player, agent.filter, 50, 430); continue; }
      const lane = -Math.min(agent.road.width / 4, 2.3); // left-hand traffic
      let pos = agentPosition(agent, lane);
      if (!pos) { respawn(agent, player, (r) => r.width >= 6); continue; }
      if (Math.hypot(pos.x - player.x, pos.z - player.z) > 620) {
        respawn(agent, player, agent.filter);
        pos = agentPosition(agent, lane);
        if (!pos) continue;
      }
      let target = classSpeed(agent.road.class) * Math.min(1.15, agent.model.profile.topSpeed);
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
        if (!chooseNext(agent)) respawn(agent, player, agent.filter);
      }
      const p2 = agentPosition(agent, lane) || pos;
      agent.x = p2.x; agent.z = p2.z; agent.heading = p2.heading;
      const deckY = agent.road?.tags?.bridge && agent.road.tags.bridge !== 'no' ? 5.5
        : Math.max(0, (parseInt(agent.road?.tags?.layer || '0', 10) || 0)) * 5.5;
      agent.mesh.position.set(p2.x, 0.05 + deckY, p2.z);
      agent.mesh.rotation.y = -p2.heading;
      const labelDist = Math.hypot(p2.x - player.x, p2.z - player.z);
      agent.label.material.opacity = labelDist < 60 ? 1 : labelDist < 120 ? 1 - (labelDist - 60) / 60 : 0;
    }
    // Pedestrians
    pedestrians.forEach((agent, i) => {
      if (!agent.fromId) { respawn(agent, player, null, 20, 480); return; }
      const offset = agent.side * (agent.road.width / 2 + 1.7);
      let pos = agentPosition(agent, offset);
      if (!pos) { respawn(agent, player, null); return; }
      if (Math.hypot(pos.x - player.x, pos.z - player.z) > 480) {
        respawn(agent, player, null, 70, 340);
        pos = agentPosition(agent, offset);
        if (!pos) return;
      }
      agent.t += agent.speed * dt;
      agent.heading = pos.heading;
      if (agent.t >= pos.len && !chooseNext(agent)) respawn(agent, player, null, 40, 460);
      const p2 = agentPosition(agent, offset) || pos;
      agent.x = p2.x; agent.z = p2.z;
      const s = agent.scale;
      const walk = timeSec * 7.5 * agent.speed + agent.phase;
      const bob = Math.abs(Math.sin(walk)) * 0.05;
      const swing = Math.sin(walk) * 0.55;
      setPart(pedTorso, i, p2.x, p2.z, p2.heading, 0, 1.02 + bob, 0, Math.sin(walk) * 0.04, s);
      setPart(pedHead, i, p2.x, p2.z, p2.heading, 0, 1.6 + bob, 0, 0, s);
      setPart(pedHair, i, p2.x, p2.z, p2.heading, 0, 1.66 + bob, 0.035, 0, s);
      setPart(pedCap, i, p2.x, p2.z, p2.heading, 0, agent.cap ? 1.76 + bob : -2, 0, 0, s);
      setPart(pedDupatta, i, p2.x, p2.z, p2.heading, 0, agent.dupatta ? 1.38 + bob : -2, 0.02, 0, s);
      // Arms swing opposite to the same-side leg; hands at the sleeve ends.
      setPart(pedArmL, i, p2.x, p2.z, p2.heading, -0.3, 1.08 + bob, Math.sin(-swing) * 0.3, -swing, s);
      setPart(pedArmR, i, p2.x, p2.z, p2.heading, 0.3, 1.08 + bob, Math.sin(swing) * 0.3, swing, s);
      setPart(pedHandL, i, p2.x, p2.z, p2.heading, -0.3, 0.76 + bob, Math.sin(-swing) * 0.55, 0, s);
      setPart(pedHandR, i, p2.x, p2.z, p2.heading, 0.3, 0.76 + bob, Math.sin(swing) * 0.55, 0, s);
      setPart(pedLegL, i, p2.x, p2.z, p2.heading, -0.13, 0.4 + bob * 0.4, Math.sin(swing) * 0.32, swing, s);
      setPart(pedLegR, i, p2.x, p2.z, p2.heading, 0.13, 0.4 + bob * 0.4, Math.sin(-swing) * 0.32, -swing, s);
      setPart(pedShoeL, i, p2.x, p2.z, p2.heading, -0.13, 0.045, Math.sin(swing) * 0.58 - 0.05, 0, s);
      setPart(pedShoeR, i, p2.x, p2.z, p2.heading, 0.13, 0.045, Math.sin(-swing) * 0.58 - 0.05, 0, s);
    });
    for (const m of [pedTorso, pedHead, pedHair, pedCap, pedDupatta, pedArmL, pedArmR, pedHandL, pedHandR, pedLegL, pedLegR, pedShoeL, pedShoeR]) {
      m.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    group,
    update,
    traffic,
    pedestrians,
    signalObstacles: signals.map((s) => ({ x: s.x + 7.5, z: s.z + 7.5, radius: 0.45 }))
      .concat(signals.map((s) => ({ x: s.x - 7.5, z: s.z - 7.5, radius: 0.45 }))),
    counts: { traffic: traffic.length, pedestrians: pedestrians.length, signals: signals.length },
  };
}
