// Run with: node tests/city-data.test.mjs
import assert from 'node:assert';
import { parseOSM, nearestRoad, project, unproject, roadWidth } from '../src/city-data.js';

const xml = `<?xml version="1.0"?>
<osm version="0.6">
 <node id="1" lat="31.4180" lon="73.0790"/>
 <node id="2" lat="31.4190" lon="73.0790"/>
 <node id="3" lat="31.4190" lon="73.0800"/>
 <node id="4" lat="31.4180" lon="73.0800"/>
 <node id="5" lat="31.4200" lon="73.0790"/>
 <way id="10"><nd ref="1"/><nd ref="5"/><tag k="highway" v="primary"/><tag k="name" v="Test Road"/></way>
 <way id="11"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/><tag k="building" v="commercial"/><tag k="building:levels" v="4"/></way>
 <way id="12"><nd ref="2"/><nd ref="3"/><tag k="highway" v="footway"/></way>
</osm>`;

const data = parseOSM(xml);
assert.strictEqual(data.roads.length, 2);
assert.strictEqual(data.buildings.length, 1);
assert.strictEqual(data.roads[0].name, 'Test Road');
assert.strictEqual(data.roads[0].width, roadWidth('primary'));
assert.ok(data.roads[0].drivable && !data.roads[1].drivable);
assert.ok(Math.abs(data.buildings[0].height - 12.8) < 0.01, 'levels -> height');

// Projection round-trips and north is -z.
const p = project(31.4190, 73.0790);
assert.ok(p.z < -100 && Math.abs(p.x) < 1, `north point ${JSON.stringify(p)}`);
const back = unproject(p.x, p.z);
assert.ok(Math.abs(back.lat - 31.4190) < 1e-9 && Math.abs(back.lng - 73.0790) < 1e-9);

// Nearest road finds the primary road and its heading (north = 0).
const near = nearestRoad(data.roads, 5, -50);
assert.ok(near && near.name === 'Test Road' && near.distance < 6);
assert.ok(Math.abs(near.heading) < 0.01, `heading ${near.heading}`);

console.log('All city-data tests passed');
