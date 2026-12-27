// Run with: node tests/vehicles.test.mjs
// NOTE: importing vehicles.js pulls in three.js, so this test only checks
// the model catalogue data by reading the module source list via a stub.
// The catalogue itself is validated in the browser; here we assert the
// requested names exist in the source file.
import assert from 'node:assert';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/vehicles.js', import.meta.url), 'utf8');
const requested = [
  'Suzuki Mehran', 'Suzuki Alto', 'Suzuki Cultus', 'Suzuki Swift',
  'Suzuki Wagon R', 'Honda City', 'Toyota Corolla Grande',
  'Mercedes-Benz E-Class', 'BMW 5 Series', 'BMW M5', 'Audi A6',
  'Range Rover Sport', 'Toyota Fortuner', 'Toyota Land Cruiser V8',
  'Toyota Prado', 'Toyota Hilux Revo', 'Honda Civic EK',
  'Mitsubishi Lancer Evolution IX', 'Rickshaw', 'Bus',
];
for (const name of requested) {
  assert.ok(src.includes(`name: '${name}'`), `missing vehicle: ${name}`);
}
console.log(`All ${requested.length} requested vehicles present`);
