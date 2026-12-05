'use strict';

const ABI_VERSION = 1;
const MAX_MEMORY_BYTES = 16 * 1024 * 1024;
const MAX_TEXT_BYTES = 4096;
const MAX_BLOCKS = 56;
const MAX_RECIPES = 64;
const MAX_WORLD_FEATURES = 128;

const ALLOWED_IMPORTS = new Set([
  'pico_api_version',
  'pico_log',
  'pico_register_block',
  'pico_register_recipe_json',
  'pico_register_world_feature_json'
]);
const ALLOWED_CAPABILITIES = new Set([
  'logging',
  'content.blocks',
  'content.recipes',
  'worldgen.features'
]);

function readU32(bytes, cursor) {
  let value = 0;
  let shift = 0;
  while (shift <= 28) {
    if (cursor.offset >= bytes.length) throw new Error('Truncated WebAssembly binary.');
    const byte = bytes[cursor.offset++];
    value += (byte & 0x7f) * (2 ** shift);
    if ((byte & 0x80) === 0) return value;
    shift += 7;
  }
  throw new Error('Invalid WebAssembly integer encoding.');
}

function validateMemorySection(bytes) {
  const cursor = { offset: 8 };
  let memories = 0;
  while (cursor.offset < bytes.length) {
    const sectionId = bytes[cursor.offset++];
    const sectionSize = readU32(bytes, cursor);
    const sectionEnd = cursor.offset + sectionSize;
    if (sectionEnd > bytes.length) throw new Error('Truncated WebAssembly section.');
    if (sectionId === 5) {
      const count = readU32(bytes, cursor);
      memories += count;
      if (count !== 1) throw new Error('Rust mod must define exactly one linear memory.');
      const flags = readU32(bytes, cursor);
      // ABI v1 accepts a private, unshared 32-bit memory with an explicit maximum.
      if (flags !== 1) throw new Error('WebAssembly memory must declare a fixed maximum and cannot be shared or memory64.');
      const minimum = readU32(bytes, cursor);
      const maximum = readU32(bytes, cursor);
      if (minimum > 256 || maximum > 256 || maximum < minimum) {
        throw new Error('WebAssembly memory must be limited to 16 MiB.');
      }
      if (cursor.offset !== sectionEnd) throw new Error('Unexpected WebAssembly memory section layout.');
    }
    cursor.offset = sectionEnd;
  }
  if (memories !== 1) throw new Error('Rust mod must define and export one bounded linear memory.');
}

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('Manifest must be a JSON object.');
  if (manifest.format !== 'picocraft-wasm-mod') throw new Error('Unknown mod manifest format.');
  if (Number(manifest.abiVersion) !== ABI_VERSION) throw new Error('This mod requires an unsupported PicoCraft ABI version.');
  if (!/^[a-z0-9][a-z0-9._-]{1,47}$/.test(String(manifest.id || ''))) throw new Error('Invalid mod ID.');
  if (!String(manifest.name || '').trim() || !String(manifest.version || '').trim()) throw new Error('Manifest name and version are required.');
  const capabilities = Array.isArray(manifest.capabilities)
    ? manifest.capabilities.map(String)
    : ['logging', 'content.blocks', 'content.recipes', 'worldgen.features'];
  for (const capability of capabilities) {
    if (!ALLOWED_CAPABILITIES.has(capability)) throw new Error('Unsupported ABI v1 capability: ' + capability);
  }
  return new Set(capabilities);
}

function decode(memory, pointer, length, maxLength = MAX_TEXT_BYTES) {
  const start = Number(pointer) >>> 0;
  const size = Number(length) >>> 0;
  if (!memory || size < 1 || size > maxLength || start + size > memory.buffer.byteLength) {
    throw new Error('Mod passed an invalid or oversized memory range.');
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(memory.buffer, start, size));
}

function parseJson(memory, pointer, length) {
  return JSON.parse(decode(memory, pointer, length));
}

async function loadMod(payload) {
  const manifest = payload && payload.manifest;
  const capabilities = validateManifest(manifest);
  const bytes = payload && payload.bytes;
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 8 || bytes.byteLength > 4 * 1024 * 1024) {
    throw new Error('WASM file must be between 8 bytes and 4 MiB.');
  }
  const header = new Uint8Array(bytes, 0, 4);
  if (header[0] !== 0 || header[1] !== 97 || header[2] !== 115 || header[3] !== 109) {
    throw new Error('The selected file is not a WebAssembly binary.');
  }
  validateMemorySection(new Uint8Array(bytes));

  const module = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(module);
  for (const item of imports) {
    if (item.module !== 'picocraft' || item.kind !== 'function' || !ALLOWED_IMPORTS.has(item.name)) {
      throw new Error('Rejected WASM import: ' + item.module + '.' + item.name + ' (' + item.kind + ').');
    }
  }

  let memory = null;
  const blocks = [];
  const recipes = [];
  const worldFeatures = [];
  const logs = [];
  const clamp = (value, min, max) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : min;
  };
  const host = {
    pico_api_version: () => ABI_VERSION,
    pico_log: (pointer, length) => {
      if (!capabilities.has('logging') || logs.length >= 24) return;
      try { logs.push(decode(memory, pointer, length, 512)); } catch (_) {}
    },
    pico_register_block: (pointer, length, red, green, blue, solid, model) => {
      if (!capabilities.has('content.blocks') || blocks.length >= MAX_BLOCKS) return -1;
      try {
        const name = decode(memory, pointer, length, 64).trim();
        if (!name || name.length > 40) return -1;
        blocks.push({
          name,
          color: [clamp(red, 0, 1), clamp(green, 0, 1), clamp(blue, 0, 1)],
          solid: Number(solid) !== 0,
          model: Number(model) === 1 ? 'plant' : 'cube'
        });
        return blocks.length;
      } catch (_) { return -1; }
    },
    pico_register_recipe_json: (pointer, length) => {
      if (!capabilities.has('content.recipes') || recipes.length >= MAX_RECIPES) return -1;
      try {
        const value = parseJson(memory, pointer, length);
        if (!value || typeof value !== 'object' || Array.isArray(value)) return -1;
        recipes.push(value);
        return recipes.length;
      } catch (_) { return -1; }
    },
    pico_register_world_feature_json: (pointer, length) => {
      if (!capabilities.has('worldgen.features') || worldFeatures.length >= MAX_WORLD_FEATURES) return -1;
      try {
        const value = parseJson(memory, pointer, length);
        if (!value || typeof value !== 'object' || Array.isArray(value)) return -1;
        worldFeatures.push(value);
        return worldFeatures.length;
      } catch (_) { return -1; }
    }
  };

  const result = await WebAssembly.instantiate(module, { picocraft: host });
  const instance = result.instance || result;
  memory = instance.exports.memory;
  if (!(memory instanceof WebAssembly.Memory)) throw new Error('Rust mod must export its linear memory as "memory".');
  if (memory.buffer.byteLength > MAX_MEMORY_BYTES) throw new Error('Rust mod memory exceeds the 16 MiB ABI v1 limit.');
  if (typeof instance.exports.pc_mod_init !== 'function') throw new Error('Rust mod must export pc_mod_init(host_abi).');

  const status = Number(instance.exports.pc_mod_init(ABI_VERSION));
  if (status !== 0) throw new Error('Rust mod initialization returned error code ' + status + '.');
  if (memory.buffer.byteLength > MAX_MEMORY_BYTES) throw new Error('Rust mod grew memory beyond the 16 MiB ABI v1 limit.');
  if (!blocks.length && !recipes.length && !worldFeatures.length) {
    throw new Error('Rust mod registered no content. ABI v1 currently supports blocks, recipes and world features.');
  }

  return {
    id: String(manifest.id),
    logs,
    definition: {
      id: String(manifest.id),
      name: String(manifest.name).slice(0, 60),
      version: String(manifest.version).slice(0, 24),
      apiVersion: 2,
      blocks,
      recipes,
      worldFeatures
    }
  };
}

self.addEventListener('message', async event => {
  try {
    const result = await loadMod(event.data || {});
    self.postMessage({ ok: true, ...result });
  } catch (error) {
    self.postMessage({ ok: false, error: error && error.message ? error.message : String(error) });
  }
});
