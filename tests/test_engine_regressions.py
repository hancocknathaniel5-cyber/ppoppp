import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENGINE = (ROOT / "engine.js").read_text(encoding="utf-8")
HOST = (ROOT / "win.py").read_text(encoding="utf-8")


class EngineRegressionChecks(unittest.TestCase):
    def test_unloaded_chunks_have_a_distinct_collision_state(self):
        self.assertIn("const COLLISION_UNLOADED = -1;", ENGINE)
        self.assertRegex(ENGINE, r"if\s*\(!chunk\)\s*return COLLISION_UNLOADED;")
        self.assertIn("if (blockId === COLLISION_UNLOADED) return true;", ENGINE)

    def test_spawn_recovery_is_not_disabled_in_creative(self):
        start = ENGINE.index("function liftPlayerOutOfBlocks()")
        end = ENGINE.index("\n    function toggleCreativeFlight()", start)
        body = ENGINE[start:end]
        self.assertNotIn("mode === 'creative'", body)
        self.assertIn("heightAt(Math.floor(player.x), Math.floor(player.z))", body)
        self.assertIn("verticalVelocity = 0;", body)

    def test_keyboard_and_touch_flight_use_same_transition(self):
        self.assertIn("action === 'fly' && mode === 'creative') toggleCreativeFlight()", ENGINE)
        self.assertIn("key === 'f' && mode === 'creative') toggleCreativeFlight()", ENGINE)

    def test_landing_uses_a_real_top_face(self):
        self.assertIn("function findLandingSurface(", ENGINE)
        self.assertIn("findLandingSurface(player.x, player.z, previousY, candidateY)", ENGINE)
        self.assertIn("function hasGroundSupport(", ENGINE)

    def test_mesh_edits_do_not_discard_in_progress_build_each_time(self):
        start = ENGINE.index("function markChunkMeshDirty(")
        end = ENGINE.index("\n    }", start)
        body = ENGINE[start:end]
        self.assertIn("chunk.meshBuild.stale = true", body)
        self.assertNotIn("chunk.meshBuild = null", body)
        self.assertIn("if (build.stale)", ENGINE)

    def test_non_solid_building_blocks_are_placeable(self):
        expected = [12, 94, 95, 102, 103, 104, 105, 106, 113]
        for block_id in expected:
            match = re.search(rf"\b{block_id}:\s*\{{[^\n}}]*placeable:\s*true", ENGINE)
            self.assertIsNotNone(match, f"Block ID {block_id} should be explicitly placeable")

    def test_vertical_world_bounds_remain_explicit(self):
        self.assertIn("WORLD_MIN_Y = -100", ENGINE)
        self.assertIn("WORLD_MAX_Y = 60", ENGINE)

    def test_host_still_has_expected_world_api(self):
        self.assertIn("/api/status", HOST)
        self.assertIn("WORLD_MIN_Y", HOST)
        self.assertIn("WORLD_MAX_Y", HOST)


if __name__ == "__main__":
    unittest.main()
