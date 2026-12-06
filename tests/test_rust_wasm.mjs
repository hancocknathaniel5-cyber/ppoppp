import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const wasmPath = 'mods/rust-template/target/wasm32-unknown-unknown/release/picocraft_rust_starter.wasm';
const bytes = await readFile(wasmPath);
assert.ok(bytes.byteLength >= 8 && bytes.byteLength <= 4 * 1024 * 1024, 'Rust starter WASM is within the ABI binary size limit');

function readU32(data, cursor) {
  let value = 0;
  let shift = 0;
  while (shift <= 28) {
    assert.ok(cursor.offset < data.length, 'WASM section varint is in bounds');
    const byte = data[cursor.offset++];
    value += (byte & 0x7f) * (2 ** shift);
    if ((byte & 0x80) === 0) return value;
    shift += 7;
  }
  throw new Error('Invalid WebAssembly varint');
}

const data = new Uint8Array(bytes);
assert.deepEqual(Array.from(data.slice(0, 8)), [0, 97, 115, 109, 1, 0, 0, 0], 'WASM magic and version are valid');
const cursor = { offset: 8 };
let memoryCount = 0;
let memoryMaximum = null;
while (cursor.offset < data.length) {
  const sectionId = data[cursor.offset++];
  const sectionSize = readU32(data, cursor);
  const end = cursor.offset + sectionSize;
  assert.ok(end <= data.length, 'WASM section stays within the file');
  if (sectionId === 5) {
    const count = readU32(data, cursor);
    memoryCount += count;
    assert.equal(count, 1, 'Starter defines exactly one linear memory');
    const flags = readU32(data, cursor);
    assert.equal(flags, 1, 'Memory declares an explicit, private 32-bit maximum');
    const minimum = readU32(data, cursor);
    const maximum = readU32(data, cursor);
    assert.ok(minimum <= 256 && maximum <= 256 && maximum >= minimum, 'Memory maximum is at most 16 MiB');
    memoryMaximum = maximum;
    assert.equal(cursor.offset, end, 'Memory section has no unexpected trailing data');
  }
  cursor.offset = end;
}
assert.equal(memoryCount, 1, 'Starter contains one bounded memory section');

const module = await WebAssembly.compile(bytes);
const allowedImports = new Set([
  'pico_api_version',
  'pico_log',
  'pico_register_block',
  'pico_register_recipe_json',
  'pico_register_world_feature_json',
  'pico_register_entity_json',
  'pico_register_structure_json',
  'pico_register_biome_json',
  'pico_register_terrain_modifier_json'
]);
const imports = WebAssembly.Module.imports(module);
for (const item of imports) {
  assert.equal(item.module, 'picocraft', 'All imports use the PicoCraft host namespace');
  assert.equal(item.kind, 'function', 'Only host functions may be imported');
  assert.ok(allowedImports.has(item.name), 'Host import is in the ABI allowlist');
}
const exports = WebAssembly.Module.exports(module);
assert.ok(exports.some(item => item.name === 'memory' && item.kind === 'memory'), 'Module exports linear memory');
assert.ok(exports.some(item => item.name === 'pc_mod_init' && item.kind === 'function'), 'Module exports pc_mod_init');

let memory = null;
const registeredBlocks = [];
const registeredEntities = [];
const registeredStructures = [];
const registeredBiomes = [];
const registeredTerrainModifiers = [];
const logMessages = [];
const decode = (pointer, length) => new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(memory.buffer, pointer, length));
const host = {
  pico_api_version: () => 3,
  pico_log: (pointer, length) => logMessages.push(decode(pointer, length)),
  pico_register_block: (pointer, length, red, green, blue, solid, model) => {
    registeredBlocks.push({ name:decode(pointer,length), color:[red,green,blue], solid:solid!==0, model });
    return registeredBlocks.length;
  },
  pico_register_recipe_json: () => -1,
  pico_register_world_feature_json: () => -1,
  pico_register_entity_json: (pointer,length) => {
    registeredEntities.push(JSON.parse(decode(pointer,length)));
    return registeredEntities.length;
  },
  pico_register_structure_json: (pointer,length) => {
    registeredStructures.push(JSON.parse(decode(pointer,length)));
    return registeredStructures.length;
  },
  pico_register_biome_json: (pointer,length) => {
    registeredBiomes.push(JSON.parse(decode(pointer,length)));
    return registeredBiomes.length;
  },
  pico_register_terrain_modifier_json: (pointer,length) => {
    registeredTerrainModifiers.push(JSON.parse(decode(pointer,length)));
    return registeredTerrainModifiers.length;
  }
};
const instance = await WebAssembly.instantiate(module, { picocraft: host });
memory = instance.exports.memory;
assert.ok(memory instanceof WebAssembly.Memory, 'Exported memory is a WebAssembly.Memory');
assert.ok(memory.buffer.byteLength <= 16 * 1024 * 1024, 'Runtime memory starts within ABI limit');
assert.equal(instance.exports.pc_mod_init(3), 0, 'Rust mod initialization succeeds');
assert.equal(registeredBlocks.length, 1, 'Starter registers exactly one block');
assert.equal(registeredEntities.length, 1, 'Starter registers one custom entity');
assert.equal(registeredEntities[0].id, 'glow_wisp');
assert.equal(registeredEntities[0].model, 'orb');
assert.equal(registeredEntities[0].behaviour, 'wander');
assert.equal(registeredStructures.length, 1, 'Starter registers one deterministic structure');
assert.equal(registeredStructures[0].id, 'mossy_shrine');
assert.equal(registeredStructures[0].blocks.length, 7);
assert.equal(registeredBiomes.length, 1, 'Starter registers one custom biome');
assert.equal(registeredBiomes[0].id, 'crystal_highlands');
assert.equal(registeredBiomes[0].terrainProfile, 'ridges');
assert.equal(registeredTerrainModifiers.length, 1, 'Starter registers one terrain profile modifier');
assert.equal(registeredTerrainModifiers[0].profile, 'ridges');
assert.equal(registeredBlocks[0].name, 'Rust Crystal');
for (const [index, expected] of [0.25, 0.72, 0.88].entries()) {
  assert.ok(Math.abs(registeredBlocks[0].color[index] - expected) < 1e-6, 'Registered RGB component matches the Rust source');
}
assert.equal(registeredBlocks[0].solid, true);
assert.equal(registeredBlocks[0].model, 0);
assert.deepEqual(logMessages, ['Rust Crystal, Glow Wisp, Mossy Shrine and Crystal Highlands registered.']);
assert.ok(memory.buffer.byteLength <= 16 * 1024 * 1024, 'Runtime memory remains within ABI limit after initialization');

console.log('Rust/WASM ABI v2 integration test passed (memory maximum: ' + memoryMaximum + ' pages).');
