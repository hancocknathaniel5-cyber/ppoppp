import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
WORKER = (ROOT / "mod-worker.js").read_text(encoding="utf-8")
RUNTIME = (ROOT / "mod-runtime.js").read_text(encoding="utf-8")
ENGINE = (ROOT / "engine.js").read_text(encoding="utf-8")
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
SCHEMA = json.loads((ROOT / "mods" / "abi" / "manifest.schema.json").read_text(encoding="utf-8"))


class ModdingAbiChecks(unittest.TestCase):
    def test_manifest_schema_is_versioned(self):
        self.assertEqual(SCHEMA["properties"]["format"]["const"], "picocraft-wasm-mod")
        self.assertEqual(SCHEMA["properties"]["abiVersion"]["enum"], [1, 2, 3])

    def test_wasm_worker_uses_a_narrow_import_allowlist(self):
        self.assertIn("item.module !== 'picocraft'", WORKER)
        self.assertIn("item.kind !== 'function'", WORKER)
        self.assertIn("ABI_V1_IMPORTS", WORKER)
        self.assertIn("ABI_V2_IMPORTS", WORKER)
        self.assertIn("ABI_V3_IMPORTS", WORKER)
        self.assertIn("ABI_V3_CAPABILITIES", WORKER)
        self.assertIn("SUPPORTED_ABI_VERSIONS", WORKER)
        self.assertNotIn("wasi_snapshot_preview1", WORKER)

    def test_worker_has_initialization_and_memory_limits(self):
        self.assertIn("MAX_MEMORY_BYTES = 16 * 1024 * 1024", WORKER)
        self.assertIn("validateMemorySection", WORKER)
        self.assertIn("pc_mod_init", WORKER)
        self.assertIn("WebAssembly.Module.imports(module)", WORKER)
        self.assertIn("WORKER_TIMEOUT_MS = 5000", RUNTIME)

    def test_mod_manager_persists_installs_and_loads_only_enabled_mods(self):
        self.assertIn("indexedDB.open(DB_NAME, 1)", RUNTIME)
        self.assertIn("record.enabled !== false", RUNTIME)
        self.assertIn("function loadEnabled()", RUNTIME)
        self.assertIn('id="rustModInstall"', PAGE)

    def test_engine_exposes_world_scoped_mod_events(self):
        self.assertIn("events: Object.freeze({ on: subscribeModEvent", ENGINE)
        self.assertIn("emitModEvent('world.ready'", ENGINE)
        self.assertIn("emitModEvent('block.changed'", ENGINE)
        self.assertIn("emitModEvent('entity.spawned'", ENGINE)
        self.assertIn("emitModEvent('entity.damaged'", ENGINE)
        self.assertIn("emitModEvent('entity.despawned'", ENGINE)
        self.assertIn("modEventListeners.clear()", ENGINE)

    def test_abi_v2_adds_bounded_entity_and_structure_registration(self):
        self.assertIn("pico_register_entity_json", WORKER)
        self.assertIn("pico_register_structure_json", WORKER)
        self.assertIn("MAX_ENTITIES = 12", WORKER)
        self.assertIn("MAX_STRUCTURES = 12", WORKER)
        self.assertIn("entities.register", WORKER)
        self.assertIn("worldgen.structures", WORKER)
        self.assertIn("activeModStructures", ENGINE)
        self.assertIn("spawnModEntitiesNearby", ENGINE)
        self.assertIn("getModContentSummary", ENGINE)
        self.assertIn("MOD_ENTITY_BEHAVIOURS", ENGINE)

    def test_rust_template_uses_the_sdk_and_exports_init(self):
        source = (ROOT / "mods" / "rust-template" / "src" / "lib.rs").read_text(encoding="utf-8")
        sdk = (ROOT / "mods" / "rust-sdk" / "src" / "lib.rs").read_text(encoding="utf-8")
        cargo = (ROOT / "mods" / "rust-template" / "Cargo.toml").read_text(encoding="utf-8")
        self.assertIn("pc_mod_init", source)
        self.assertIn("register_block(", source)
        self.assertIn("pico_register_block", sdk)
        self.assertIn('picocraft-mod-sdk = { path = "../rust-sdk" }', cargo)
        self.assertTrue((ROOT / "mods" / "rust-template" / "Cargo.toml").is_file())


    def test_abi_v3_registers_bounded_biomes_and_terrain_profiles(self):
        self.assertIn("pico_register_biome_json", WORKER)
        self.assertIn("pico_register_terrain_modifier_json", WORKER)
        self.assertIn("MAX_BIOMES = 8", WORKER)
        self.assertIn("MAX_TERRAIN_MODIFIERS = 8", WORKER)
        self.assertIn("biomes.register", WORKER)
        self.assertIn("worldgen.terrain_profiles", WORKER)
        self.assertIn("activeModBiomes", ENGINE)
        self.assertIn("activeModTerrainModifiers", ENGINE)
        self.assertIn("terrainPlan.customBiome", ENGINE)
        sdk = (ROOT / "mods" / "rust-sdk" / "src" / "lib.rs").read_text(encoding="utf-8")
        self.assertIn("pub const ABI_VERSION: u32 = 3;", sdk)


if __name__ == "__main__":
    unittest.main()
