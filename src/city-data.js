// Faisalabad Drive — real OpenStreetMap city data.
// Parses OSM API XML (https://api.openstreetmap.org/api/0.6/map?bbox=...)
// into roads, buildings and green/water areas. Pure functions, no browser
// dependencies, so they can be unit-tested in Node.

export const ORIGIN = { lat: 31.4187077, lng: 73.0790905 }; // Ghanta Ghar clock tower (OSM node 4987211622)
const METERS_PER_DEG_LAT = 111320;

// Project lat/lng to local metres: x = east, z = south (so north is -z,
// matching Three.js where the car model faces -z at heading 0).
export function project(lat, lng, origin = ORIGIN) {
  return {
    x: (lng - origin.lng) * METERS_PER_DEG_LAT * Math.cos((origin.lat * Math.PI) / 180),
    z: -(lat - origin.lat) * METERS_PER_DEG_LAT,
  };
}

export function unproject(x, z, origin = ORIGIN) {
  return {
    lat: origin.lat - z / METERS_PER_DEG_LAT,
    lng: origin.lng + x / (METERS_PER_DEG_LAT * Math.cos((origin.lat * Math.PI) / 180)),
  };
}

const ROAD_WIDTHS = {
  motorway: 16, trunk: 15, primary: 14, primary_link: 8,
  secondary: 11, secondary_link: 7, tertiary: 9, tertiary_link: 6,
  unclassified: 7.5, residential: 7, living_street: 6, service: 5,
  pedestrian: 5, footway: 2.5, path: 2, cycleway: 2.5, track: 3.5,
};

export function roadWidth(highwayClass) {
  return ROAD_WIDTHS[highwayClass] || 6;
}

export function isDrivableRoad(highwayClass) {
  return !['footway', 'path', 'cycleway', 'steps', 'pedestrian'].includes(highwayClass);
}

// Deterministic pseudo-random from a string, so building heights and
// colours are stable between reloads.
export function hashCode(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export function buildingHeight(tags, id) {
  const h = parseFloat(tags.height);
  if (Number.isFinite(h) && h > 2) return Math.min(h, 70);
  const levels = parseFloat(tags['building:levels']);
  if (Number.isFinite(levels) && levels > 0) return Math.min(levels * 3.2, 70);
  // Estimated height, labelled as such in the UI/docs. Bazaar-area
  // commercial buildings tend to be taller than houses.
  const r = hashCode(String(id));
  if (tags.building === 'commercial' || tags.building === 'retail') return 9 + r * 12;
  if (tags.building === 'apartments' || tags.building === 'hotel') return 12 + r * 16;
  return 6 + r * 9;
}

function parseTags(block) {
  const tags = {};
  const re = /<tag k="([^"]*)" v="([^"]*)"\/>/g;
  let m;
  while ((m = re.exec(block)) !== null) {
    tags[m[1]] = m[2]
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }
  return tags;
}

// Parse OSM XML into { roads, buildings, areas }.
// roads:     { id, class, name, width, drivable, points: [{lat,lng,x,z}] }
// buildings: { id, tags, height, ring: [[lng,lat],...], points: [{x,z}] }
// areas:     { id, kind: 'water'|'park'|'landuse', points: [{x,z}] }
export function parseOSM(xmlText, origin = ORIGIN) {
  const nodes = new Map();
  const nodeRe = /<node id="(\d+)"[^>]*lat="([\d.-]+)" lon="([\d.-]+)"/g;
  let m;
  while ((m = nodeRe.exec(xmlText)) !== null) {
    nodes.set(m[1], { lat: parseFloat(m[2]), lng: parseFloat(m[3]) });
  }

  const roads = [];
  const buildings = [];
  const areas = [];
  const pois = [];
  // Named places (shops, banks, hotels, masjids, landmarks) — the real
  // names that belong on signboards and labels.
  const poiRe = /<node id="(\d+)"[^>]*lat="([\d.-]+)" lon="([\d.-]+)"[^>]*>([\s\S]*?)<\/node>/g;
  while ((m = poiRe.exec(xmlText)) !== null) {
    const tags = parseTags(m[4]);
    const kind = tags.shop || tags.amenity || tags.tourism || tags.historic || tags.office || tags.leisure;
    const name = tags['name:en'] || tags.name;
    if (!kind || !name) continue;
    const lat = parseFloat(m[2]), lng = parseFloat(m[3]);
    pois.push({ id: m[1], name, kind, lat, lng, ...project(lat, lng, origin) });
  }
  const wayRe = /<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g;
  while ((m = wayRe.exec(xmlText)) !== null) {
    const id = m[1];
    const block = m[2];
    const tags = parseTags(block);
    const refs = [];
    const ndRe = /<nd ref="(\d+)"\/>/g;
    let nm;
    while ((nm = ndRe.exec(block)) !== null) refs.push(nm[1]);
    const coords = refs.map((r) => nodes.get(r)).filter(Boolean);
    if (coords.length < 2) continue;
    const points = coords.map((c, i) => ({ id: refs[i], lat: c.lat, lng: c.lng, ...project(c.lat, c.lng, origin) }));

    if (tags.highway) {
      roads.push({
        id,
        class: tags.highway,
        name: tags.name || '',
        width: roadWidth(tags.highway),
        drivable: isDrivableRoad(tags.highway),
        tags,
        points,
      });
    } else if (tags.building && coords.length >= 3) {
      buildings.push({
        id,
        tags,
        height: buildingHeight(tags, id),
        ring: coords.map((c) => [c.lng, c.lat]),
        points,
      });
    } else if (coords.length >= 3) {
      let kind = null;
      if (tags.natural === 'water' || tags.waterway) kind = 'water';
      else if (tags.leisure === 'park' || tags.leisure === 'recreation_ground' || tags.landuse === 'grass') kind = 'park';
      else if (tags.landuse) kind = 'landuse';
      if (kind) areas.push({ id, kind, points });
    }
  }
  return { roads, buildings, areas, pois };
}

export function bboxAround(lat, lng, halfLatDeg = 0.0085, halfLngDeg = 0.010) {
  return {
    minLat: lat - halfLatDeg, maxLat: lat + halfLatDeg,
    minLng: lng - halfLngDeg, maxLng: lng + halfLngDeg,
  };
}

export function osmApiUrl(bbox) {
  return `https://api.openstreetmap.org/api/0.6/map?bbox=${bbox.minLng},${bbox.minLat},${bbox.maxLng},${bbox.maxLat}`;
}

// Nearest point on any drivable road segment to a world position (metres).
// Returns { distance, x, z, heading, name, width } or null.
export function nearestRoad(roads, x, z) {
  let best = null;
  for (const road of roads) {
    if (!road.drivable) continue;
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i].x, az = pts[i].z, bx = pts[i + 1].x, bz = pts[i + 1].z;
      const dx = bx - ax, dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      if (lenSq === 0) continue;
      let t = ((x - ax) * dx + (z - az) * dz) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const px = ax + t * dx, pz = az + t * dz;
      const dist = Math.hypot(x - px, z - pz);
      if (!best || dist < best.distance) {
        // Heading clockwise from north for the segment direction a->b.
        const heading = Math.atan2(dx, -dz);
        best = { distance: dist, x: px, z: pz, heading, name: road.name, width: road.width, class: road.class };
      }
    }
  }
  return best;
}

// Road graph for traffic / pedestrians / signals.
// Map nodeId -> { id, x, z, lat, lng, neighbors: [{ to, road }] }
export function buildRoadGraph(roads) {
  const graph = new Map();
  const ensure = (pt) => {
    if (!graph.has(pt.id)) {
      graph.set(pt.id, { id: pt.id, x: pt.x, z: pt.z, lat: pt.lat, lng: pt.lng, neighbors: [] });
    }
    return graph.get(pt.id);
  };
  for (const road of roads) {
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = ensure(road.points[i]);
      const b = ensure(road.points[i + 1]);
      if (a.id === b.id) continue;
      a.neighbors.push({ to: b.id, road });
      if (!road.tags || road.tags.oneway !== 'yes') b.neighbors.push({ to: a.id, road });
    }
  }
  return graph;
}
