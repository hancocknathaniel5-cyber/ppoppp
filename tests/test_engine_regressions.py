import pathlib
import json
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENGINE = (ROOT / "engine.js").read_text(encoding="utf-8")
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
APP = (ROOT / "app.js").read_text(encoding="utf-8")
HOST = (ROOT / "win.py").read_text(encoding="utf-8")
RENDERER = (ROOT / "renderer-webgpu.js").read_text(encoding="utf-8")
WEBGPU_BUNDLE = (ROOT / "three" / "three.webgpu.js").read_text(encoding="utf-8")
TSL_BUNDLE = (ROOT / "three" / "three.tsl.js").read_text(encoding="utf-8")
FOREST_MOD = (ROOT / "mods" / "forest-life.js").read_text(encoding="utf-8")


class EngineRegressionChecks(unittest.TestCase):
    def test_unloaded_chunks_have_a_distinct_collision_state(self):
        self.assertIn("const COLLISION_UNLOADED = -1;", ENGINE)
        self.assertRegex(ENGINE, r"if\s*\(!chunk\s*\|\|\s*!chunk\.generationComplete\)\s*return COLLISION_UNLOADED;")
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

    def test_block_edits_cancel_stale_mesh_and_prioritise_rebuild(self):
        start = ENGINE.index("function markChunkMeshDirty(")
        end = ENGINE.index("\n    }", start)
        body = ENGINE[start:end]
        self.assertIn("chunk.meshBuild = null", body)
        self.assertIn("if (urgent) chunk.meshUrgent = true", body)
        self.assertIn("let urgentChunk = null", ENGINE)
        self.assertIn("const target = urgentChunk || nearestChunk;", ENGINE)
        self.assertIn("if (target) rebuildChunkMesh(target);", ENGINE)

    def test_non_solid_building_blocks_are_placeable(self):
        expected = [12, 94, 95, 102, 103, 104, 105, 106, 113]
        for block_id in expected:
            match = re.search(rf"\b{block_id}:\s*\{{[^\n}}]*placeable:\s*true", ENGINE)
            self.assertIsNotNone(match, f"Block ID {block_id} should be explicitly placeable")

    def test_vertical_world_bounds_remain_explicit(self):
        self.assertIn("WORLD_MIN_Y = -100", ENGINE)
        self.assertIn("WORLD_MAX_Y = 60", ENGINE)

    def test_chunk_work_uses_cached_candidates_and_a_small_adaptive_budget(self):
        self.assertIn("let chunkWorkScale = 1;", ENGINE)
        self.assertIn("chunkWorkScale = rawFrameMs > 34 ? 0.35 : rawFrameMs > 24 ? 0.60 : rawFrameMs > 18 ? 0.85 : 1;", ENGINE)
        self.assertIn("function getChunkCandidateOffsets(radius)", ENGINE)
        self.assertIn("cachedChunkOffsetRadius === radius", ENGINE)
        self.assertIn("let generationBudget = chunkWorkScale >= 0.60 && chunkGenerationQueue.length < 3 ? 1 : 0;", ENGINE)
        self.assertIn("chunkPrepareTimer >= 0.11", ENGINE)
        self.assertNotIn("candidates.sort((a, b) => a.priority", ENGINE)

    def test_chunk_terrain_is_generated_incrementally_with_bounded_frame_work(self):
        self.assertIn("function* generateChunkContent(chunk)", ENGINE)
        self.assertIn("chunkGenerationQueue.push({ chunk, iterator: generateChunkContent(chunk) })", ENGINE)
        self.assertIn("function processChunkGeneration()", ENGINE)
        self.assertIn("const timeBudgetMs = scale >= 0.85 ? 4.0", ENGINE)
        self.assertIn("processChunkGeneration();", ENGINE)
        self.assertIn("Generation queue: '", ENGINE)
        self.assertIn("pendingGeneration: chunkGenerationQueue.length,", ENGINE)
        self.assertIn("if (!chunk.generationComplete) return 0;", ENGINE)
        self.assertIn("if (!chunk || !chunk.generationComplete) return COLLISION_UNLOADED;", ENGINE)
        self.assertIn("if (!chunk.needsMesh || !chunk.generationComplete) continue;", ENGINE)
        generator_start = ENGINE.index("function* generateChunkContent(chunk)")
        generator_end = ENGINE.index("function putLocalGenerated(", generator_start)
        self.assertGreaterEqual(ENGINE[generator_start:generator_end].count("yield;"), 7)

    def test_cave_entrance_and_cave_decoration_checks_are_limited(self):
        self.assertIn("y >= top - 16 && isCaveEntrance(x, y, z, top)", ENGINE)
        self.assertIn("sampleY += 4", ENGINE)

    def test_mesh_rebuild_is_limited_and_sliced_under_load(self):
        self.assertIn("const MESH_Y_LAYERS_PER_FRAME = 24;", ENGINE)
        self.assertIn("function prepareChunkMeshes()", ENGINE)
        self.assertIn("prepareChunkMeshes();", ENGINE)
        self.assertIn("const target = urgentChunk || nearestChunk;", ENGINE)
        self.assertIn("Math.floor(MESH_Y_LAYERS_PER_FRAME * 1.5)", ENGINE)

    def test_engine_version_reflects_chunk_performance_release(self):
        self.assertIn("5.0.0-boxcraft-world-reforged", ENGINE)

    def test_renderer_is_strict_webgpu_and_integrated_into_engine(self):
        self.assertIn("import(WEBGPU_RENDERER_URL)", ENGINE)
        self.assertIn("new URL('./renderer-webgpu.js?v=5.0.0-boxcraft-world-reforged', ENGINE_SCRIPT_URL).href", ENGINE)
        self.assertIn("createPicoCraftWebGPURenderer(", ENGINE)
        self.assertIn("threeRenderer.syncChunkMesh(", ENGINE)
        self.assertIn("threeRenderer.renderFrame(", ENGINE)
        self.assertIn("threeRenderer.setTextureFilter(nextFilter)", ENGINE)
        self.assertIn("threeRenderer.setGeometryLayer('remotePlayers'", ENGINE)
        self.assertIn("threeRenderer.setAnimalModels(", ENGINE)
        self.assertIn("threeRenderer.setLineLayer('breakingCracks'", ENGINE)
        self.assertIn("await renderer.init()", RENDERER)
        self.assertIn("renderer._getFallback = null", RENDERER)
        self.assertIn("renderer.backend.isWebGPUBackend !== true", RENDERER)
        self.assertIn("THREE.REVISION !== '187'", RENDERER)
        self.assertNotIn("WebGLRenderer", ENGINE)
        self.assertNotRegex(ENGINE, r"getContext\s*\(\s*['\"]webgl")
        self.assertNotIn("threeBridge", ENGINE)
        self.assertIn("isWebGPUBackend = true", WEBGPU_BUNDLE)
        self.assertIn("three/three.webgpu.js", RENDERER)
        self.assertIn("three/three.core.js", RENDERER)
        self.assertTrue((ROOT / "three" / "three.tsl.js").is_file())


    def test_webgpu_device_loss_stops_frame_submission_and_notifies_game(self):
        self.assertIn("device.lost.then(", RENDERER)
        self.assertIn("deviceLost = true", RENDERER)
        self.assertIn("if (disposed || deviceLost) return;", RENDERER)
        self.assertIn("onDeviceLost: error =>", ENGINE)
        self.assertIn("webgpu-device-lost", ENGINE)
        self.assertIn("Reload PicoCraft to continue.", ENGINE)

    def test_webgpu_startup_requires_secure_context_and_navigator_gpu(self):
        self.assertIn("global.isSecureContext", ENGINE)
        self.assertIn("global.navigator.gpu", ENGINE)
        self.assertIn("Trusted HTTPS", ENGINE)
        self.assertIn("WebGPU is unavailable", ENGINE)
        self.assertIn("await picoGame.ready;", APP)
        self.assertIn("WebGPU ready", APP)
        self.assertIn("no WebGL fallback", APP)

    def test_engine_contains_no_webgl_context_or_gl_commands(self):
        self.assertNotRegex(ENGINE, r"getContext\s*\(\s*['\"](?:webgl2?|experimental-webgl)")
        self.assertNotRegex(ENGINE, r"\bgl\s*\.")
        self.assertNotIn("WebGLRenderer", ENGINE)
        self.assertNotIn("gpuTimerExtension", ENGINE)

    def test_local_three_webgpu_and_tsl_builds_are_pinned_to_r187(self):
        self.assertIn("REVISION = '187'", (ROOT / "three" / "three.core.js").read_text(encoding="utf-8"))
        self.assertIn("REVISION", WEBGPU_BUNDLE)
        self.assertIn("from './three.core.js'", WEBGPU_BUNDLE)
        self.assertIn("from './three.core.js'", TSL_BUNDLE)
        self.assertIn("import * as CORE from './three/three.core.js';", RENDERER)
        for symbol in ["BufferGeometry", "Float32BufferAttribute", "CanvasTexture", "Fog", "LineSegments"]:
            self.assertIn("CORE." + symbol, RENDERER)
        self.assertIn("MeshStandardNodeMaterial", RENDERER)
        self.assertIn("MeshPhongNodeMaterial", RENDERER)
        self.assertIn("from './three.core.js'", TSL_BUNDLE)

    def test_separate_bridge_script_is_removed_from_page(self):
        page = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("three-bridge.js", page)
        self.assertNotIn("PicoCraftThreeReady", page)
        self.assertIn('<script src="engine.js?v=5.0.0-boxcraft-world-reforged"></script>', page)


    def test_block_raycast_uses_face_normal_for_placement(self):
        self.assertIn("function rayAabbHit(", ENGINE)
        self.assertIn("px: x + hitNormal.x, py: y + hitNormal.y, pz: z + hitNormal.z", ENGINE)
        self.assertIn("const startCell = (value, direction)", ENGINE)
        self.assertIn("const crossX = Math.abs(maxX - nextDistance) <= epsilon;", ENGINE)
        self.assertIn("const crossY = Math.abs(maxY - nextDistance) <= epsilon;", ENGINE)
        self.assertIn("const crossZ = Math.abs(maxZ - nextDistance) <= epsilon;", ENGINE)

    def test_touch_action_release_survives_pointer_leaving_button(self):
        self.assertIn("button.addEventListener('lostpointercapture', up)", ENGINE)
        self.assertNotIn("button.addEventListener('pointerleave', up)", ENGINE)
        self.assertIn("listen(global, 'pointerup'", ENGINE)
        self.assertIn("listen(canvas, 'touchcancel', onTouchLookEnd", ENGINE)
        self.assertIn("listen(document, 'visibilitychange'", ENGINE)

    def test_three_shader_effects_are_independently_configurable(self):
        for key in ["waterWaves", "waterShimmer", "colorGrading", "warmLighting", "terrainDither", "waterTint"]:
            self.assertIn(key, ENGINE)
            self.assertIn(key, RENDERER)
        self.assertIn("function setEffects(", RENDERER)
        self.assertIn("shaderEffects: { ...shaderEffectsState }", ENGINE)
        page = (ROOT / "index.html").read_text(encoding="utf-8")
        for control in ["shaderWaterWaves", "shaderWaterShimmer", "shaderColorGrading", "shaderWarmLighting", "shaderTerrainDither", "shaderWaterTint"]:
            self.assertIn(f'id="{control}"', page)


    def test_placement_rechecks_current_target_without_sync_chunk_generation(self):
        self.assertIn("let placeRequestHit = null;", ENGINE)
        self.assertIn("placeRequestHit = raycast(MAX_RAY_DISTANCE);", ENGINE)
        self.assertIn("placeBlockNow();", ENGINE)
        self.assertIn("const hit = raycast(MAX_RAY_DISTANCE);", ENGINE)
        self.assertIn("if (!targetChunk) { showMessage('That area is still loading'); return; }", ENGINE)
        self.assertNotIn("targetChunk = getChunk(", ENGINE)

    def test_both_modes_start_empty_and_saved_hotbars_are_cleared(self):
        self.assertIn("Both modes start with an empty inventory and hotbar.", ENGINE)
        self.assertIn("function clearPlayerInventory()", ENGINE)
        self.assertIn("clearPlayerInventory();", ENGINE)
        self.assertNotIn("const startInventory =", ENGINE)
        self.assertNotIn("data.inventory.slice(0, 36)", ENGINE)

    def test_creative_empty_hand_cannot_place_catalogue_fallback(self):
        self.assertIn("const selected = inventory[selectedSlot];", ENGINE)
        self.assertIn("const blockId = selected && selected.id > 0 && selected.count > 0 ? selected.id : 0;", ENGINE)
        self.assertNotIn("itemSlots[selectedSlot]", ENGINE)

    def test_touch_hold_actions_survive_until_last_pointer_release(self):
        self.assertIn("const activeActionCounts = new Map();", ENGINE)
        self.assertIn("activeActionCounts.set(action, remaining - 1);", ENGINE)
        self.assertIn("activeActionCounts.clear();", ENGINE)

    def test_extra_shader_effects_are_available_and_disableable(self):
        self.assertIn("function setEffects(", RENDERER)
        self.assertIn("solidMaterial.dithering = effects.terrainDither;", RENDERER)
        self.assertIn("waterMaterial.color.setHex(effects.waterTint ? 0x2d7eb8 : 0x32627e);", RENDERER)
        self.assertIn("waterMaterial.shininess", RENDERER)
        self.assertIn("scene.fog = fog;", RENDERER)
        self.assertIn("fog.color.setRGB", RENDERER)
        self.assertIn("renderer._getFallback = null", RENDERER)
        for control in ["shaderTerrainDither", "shaderWaterTint"]:
            self.assertIn(f'id="{control}"', PAGE)


    def test_webgpu_chunk_visibility_is_bounded_by_render_distance(self):
        self.assertIn("picocraftChunkKey", RENDERER)
        self.assertIn("mesh.visible = dx * dx + dz * dz <= maxChunkDistance * maxChunkDistance + 2;", RENDERER)
        self.assertIn("const maxChunkDistance = Math.max(1, Number(frame.renderDistance) || 16);", RENDERER)
        self.assertIn("if (!threeRendererActive || !threeRenderer) return false;", ENGINE)

    def test_pause_and_visibility_cancel_queued_touch_actions(self):
        self.assertIn("placeRequestHit = null;", ENGINE)
        self.assertIn("activeActionPointers.clear(); activeActionCounts.clear();", ENGINE)
        self.assertIn("listen(document, 'visibilitychange'", ENGINE)
        self.assertIn("placeQueued = false;", ENGINE)


    def test_torches_can_be_targeted_for_mining(self):
        self.assertIn("if (id && (includeWater || !isWaterBlock(id)))", ENGINE)
        self.assertNotIn("id !== 12 &&", ENGINE)

    def test_host_still_has_expected_world_api(self):
        self.assertIn("/api/status", HOST)
        self.assertIn('"min_world_y": -100', HOST)
        self.assertIn('"max_world_y": 60', HOST)

    def test_host_queues_websocket_writes_instead_of_sending_in_room_lock(self):
        self.assertIn("MAX_OUTBOUND_MESSAGES = 16 if LOW_RESOURCE_PROFILE else 64", HOST)
        self.assertIn("queue.Queue(maxsize=MAX_OUTBOUND_MESSAGES)", HOST)
        self.assertIn("send_queue.put_nowait(packet)", HOST)
        self.assertIn("def websocket_sender(", HOST)
        self.assertIn("sender.start()", HOST)
        self.assertIn("except queue.Full:", HOST)

    def test_slow_client_queue_is_bounded_and_disconnectable(self):
        self.assertIn('queue.Queue(maxsize=MAX_OUTBOUND_MESSAGES)', HOST)
        self.assertIn("if not info or not ws_send(info[\"sock\"]", HOST)
        self.assertIn("dead.append(pid)", HOST)

    def test_newer_block_ids_can_be_shown_in_held_and_offhand_slots(self):
        self.assertEqual(HOST.count('min(149, int(p.get("held", 0)))'), 2)
        self.assertEqual(HOST.count('min(149, int(p.get("offhand", 0)))'), 2)


    def test_animation_loop_recovers_from_update_and_render_errors(self):
        start = ENGINE.index("function frame(time)")
        end = ENGINE.index("\n    function tradeWithNearbyVillager()", start)
        body = ENGINE[start:end]
        self.assertIn("try { update(dt); } catch (error) { reportEngineError('update', error); }", body)
        self.assertIn("try { render(); } catch (error) { reportEngineError('render', error); }", body)
        self.assertIn("finally {", body)
        self.assertIn("global.requestAnimationFrame(frame)", body)

    def test_water_biome_height_limits_match_their_water_surfaces(self):
        self.assertIn("const WATER_BIOME_LEVELS = Object.freeze({ ocean: 13, river: 10, lake: 10, mangrove_swamp: 10 });", ENGINE)
        self.assertIn("waterLevel: waterAgreement ? waterAgreement.waterLevel : null", ENGINE)
        self.assertIn("height < proposal.waterLevel - 1", ENGINE)
        self.assertIn("waterY < waterSurfaceY", ENGINE)

    def test_water_frontier_prioritises_nearby_cells_and_rescans_loaded_chunks(self):
        self.assertIn("function queueWaterCell(", ENGINE)
        self.assertIn("farthestDistance", ENGINE)
        self.assertIn("function updateNearbyWaterSeedScan(", ENGINE)
        self.assertIn("updateNearbyWaterSeedScan();", ENGINE)
        self.assertIn(".sort((a, b) => waterQueueDistance(a) - waterQueueDistance(b))", ENGINE)
        self.assertNotIn("if (waterFrontier.size < MAX_WATER_FRONTIER) waterFrontier.add(key3(x, waterLevel, z));", ENGINE)

    def test_camera_toggle_has_in_game_controls_and_non_reserved_shortcut(self):
        self.assertIn("function cycleCameraView()", ENGINE)
        self.assertIn("key === 'f5' || key === 'c')) cycleCameraView()", ENGINE)
        self.assertIn('id="cameraButton"', PAGE)
        self.assertIn('$("cameraButton").addEventListener("click"', APP)

    def test_f3_diagnostics_and_water_queue_stress_check_are_available(self):
        self.assertIn('id="pc-debug-overlay"', ENGINE)
        self.assertIn("function runLocalDiagnostics()", ENGINE)
        self.assertIn("Water queue prioritises nearby sources under load", ENGINE)
        self.assertIn("function reportEngineError(", ENGINE)
        self.assertIn('id="debugButton"', PAGE)
        self.assertIn('$("debugButton").addEventListener("click"', APP)

    def test_host_uses_local_http_origin_behind_cloudflare_tunnel(self):
        self.assertIn("BoxCraft HTTP Origin v5.0.0", HOST)
        self.assertIn('"game": "BoxCraft", "version": "5.0.0-world-reforged"', HOST)
        self.assertIn('PICOCRAFT_HOST', HOST)
        self.assertIn('PORT', HOST)
        self.assertIn('Cache-Control', HOST)
        self.assertIn('Cloudflare Tunnel service should point to', HOST)
        self.assertNotIn("import ssl", HOST)
        self.assertNotIn("HTTPS is mandatory.", HOST)

    def test_stability_build_packages_current_mod_preview(self):
        workflow = (ROOT / ".github" / "workflows" / "picocraft-ci.yml").read_text(encoding="utf-8")
        self.assertIn("BoxCraft-5.0.0-world-reforged.zip", workflow)
        for required_file in ["index.html", "app.js", "engine.js", "mod-runtime.js", "mod-worker.js", "qa-bot.js", "mods", "docs/modding-roadmap.md"]:
            self.assertIn(required_file, workflow)

    def test_torches_and_lanterns_have_non_cube_models(self):
        self.assertIn("if (id === 12)", ENGINE)
        self.assertIn("Floor torches stand upright; wall torches lean away from support", ENGINE)
        self.assertIn("function appendTorchBox(", ENGINE)
        self.assertIn("if (id === 102)", ENGINE)
        self.assertIn("Hanging lantern: compact metal cage around a warm glass core", ENGINE)
        self.assertIn("renderWorldLightDecorations(localLights)", ENGINE)
        self.assertIn("setGeometryLayer('worldLights'", ENGINE)

    def test_local_light_sources_are_indexed_and_bounded(self):
        self.assertIn("const lightSourcesByChunk = new Map();", ENGINE)
        self.assertIn("const MAX_LOCAL_LIGHTS = 8;", ENGINE)
        self.assertIn("function trackLocalLight(", ENGINE)
        self.assertIn("function getNearbyLocalLights()", ENGINE)
        self.assertIn("lightSourcesByChunk.delete(key)", ENGINE)
        self.assertIn("localLights,", ENGINE)

    def test_webgpu_renderer_uses_ten_real_point_lights_without_shadow_maps(self):
        self.assertIn("const MAX_LOCAL_LIGHTS = 10;", RENDERER)
        self.assertIn("new THREE.PointLight(0xffb45c, 0, 12, 2)", RENDERER)
        self.assertIn("light.castShadow = false;", RENDERER)
        self.assertIn("const activeLights = Array.isArray(frame.localLights) ? frame.localLights : [];", RENDERER)
        self.assertIn("light.position.set(source.x, source.y, source.z);", RENDERER)
        self.assertIn("light.intensity = Math.max(0, Number(source.intensity) || 24) * flicker;", RENDERER)

    def test_night_ambient_is_lowered_so_local_torches_are_visible(self):
        self.assertIn("const daylightFactor = smoothstep(0.015, 0.98, daylight);", RENDERER)
        self.assertIn("skyFill.intensity = caveMode ? 0.58 : (0.035 + Math.pow(daylightFactor, 0.82) * 1.28) * brightnessScale;", RENDERER)
        self.assertIn("cam.y + sunHeight * 0.22 * sunOrbDistance", RENDERER)
        self.assertIn("sunOrb.visible = sunHeight > -0.035;", RENDERER)


    def test_player_style_updates_local_and_remote_avatar_palettes(self):
        self.assertIn("playerSkin", ENGINE)
        self.assertIn("options.playerSkin || 'classic'", ENGINE)
        self.assertIn("const palette = {", RENDERER)
        self.assertIn("setPlayerActorLayer('local'", ENGINE)
        self.assertIn("setPlayerActorLayer('remote'", ENGINE)

    def test_blockbench_tools_are_loaded_as_real_cube_models(self):
        model_data = json.loads((ROOT / "assets" / "models" / "blockbench-tools.json").read_text(encoding="utf-8"))
        self.assertEqual(set(model_data["models"]), {"sword", "pickaxe", "axe", "shovel"})
        self.assertEqual(len(model_data["models"]["pickaxe"]), 6)
        self.assertEqual(len(model_data["models"]["shovel"]), 8)
        self.assertIn("buildBlockbenchTool(kind, id, group, materialOverride)", RENDERER)
        self.assertIn("blockbench-tools.json", RENDERER)

    def test_blockbench_player_rig_is_used_for_local_and_remote_players(self):
        rig = json.loads((ROOT / "assets" / "models" / "player-rig.json").read_text(encoding="utf-8"))
        self.assertEqual(len(rig["parts"]), 6)
        self.assertIn("function setPlayerActorLayer(", RENDERER)
        self.assertIn("setPlayerActorLayer('local'", ENGINE)
        self.assertIn("setPlayerActorLayer('remote'", ENGINE)
        self.assertIn("new THREE.TextureLoader().load", RENDERER)
        self.assertIn("attachHeldItem(rig.rightArm", RENDERER)
        self.assertIn("held:mainHeldId", ENGINE)

    def test_model_assets_are_included_in_companion_and_preview_packages(self):
        builder = (ROOT / "tools" / "build_companion.py").read_text(encoding="utf-8")
        workflow = (ROOT / ".github" / "workflows" / "picocraft-ci.yml").read_text(encoding="utf-8")
        self.assertIn('shutil.copytree(assets_source, OUT / "assets")', builder)
        self.assertIn("assets/models", workflow)

    def test_lush_caves_scan_real_cave_floor_and_ceiling_cells(self):
        self.assertIn("const minCaveY = WORLD_MIN_Y + 10;", ENGINE)
        self.assertIn("const maxCaveY = Math.min(top - 5, WORLD_MAX_Y - 2);", ENGINE)
        self.assertIn("lushDecorations >= 2", ENGINE)
        self.assertIn("trackLocalLight(x, sampleY, z, 124)", ENGINE)

    def test_client_multiplayer_requires_secure_websocket(self):
        self.assertIn('const protocol = "wss://";', APP)
        self.assertIn('location.protocol !== "chrome-extension:" && location.protocol !== "https:"', APP)

    def test_block_actions_use_short_input_delay_and_urgent_mesh_updates(self):
        self.assertIn("const PLACE_DELAY = 0;", ENGINE)
        self.assertIn("const PLACE_REPEAT_DELAY = 0.14;", ENGINE)
        self.assertIn("markChunkMeshDirty(chunk, true)", ENGINE)

    def test_current_minigame_roster_contains_the_preserved_core_modes(self):
        for game in ["parkour", "bedwars", "skyblock", "oneblock", "pvp", "spleef", "hide_seek"]:
            self.assertIn(f'data-minigame="{game}"', PAGE)

    def test_leaf_alpha_cutouts_do_not_remove_opaque_neighbour_faces(self):
        self.assertIn("function isLeafBlock(id)", ENGINE)
        self.assertIn("isWaterBlock(id) || isLeafBlock(id)", ENGINE)
        self.assertIn("(isLeafBlock(id) && isLeafBlock(neighbor))", ENGINE)

    def test_player_walk_animation_uses_model_facing_axis_and_joint_pivots(self):
        self.assertIn("group.rotation.y=(Number(actor.yaw)||0)+Math.PI/2;", RENDERER)
        self.assertIn("The Blockbench rig faces local +X", RENDERER)
        self.assertIn("limb.rotation.z += (target-limb.rotation.z)*animBlend;", RENDERER)
        self.assertIn("addPlayerBoxToPivot(rig.head", RENDERER)
        self.assertIn("addPlayerBoxToPivot(rig.leftLeg", RENDERER)
        self.assertIn("addPlayerBoxToPivot(rig.rightLeg", RENDERER)
        self.assertIn("setPivotRotation(rig.leftLeg, stride + jump*.06);", RENDERER)
        self.assertIn("setPivotRotation(rig.rightLeg, -stride + jump*.06);", RENDERER)
        self.assertIn("setPivotRotation(rig.leftArm, armSwing + actionSwing*.12);", RENDERER)
        self.assertIn("setPivotRotation(rig.rightArm, -armSwing + actionSwing*.48);", RENDERER)
        rig = json.loads((ROOT / "assets" / "models" / "player-rig.json").read_text(encoding="utf-8"))
        pivots = {part["name"]: part["pivot"] for part in rig["parts"]}
        self.assertEqual(pivots["right_leg"], [0, 14, -4])
        self.assertEqual(pivots["left_leg"], [0, 14, 2])
        self.assertEqual(pivots["right_arm"], [0, 28, -9])
        self.assertEqual(pivots["left_arm"], [0, 28, 6])
        self.assertIn("group.userData.lastAnimUpdate=animNow", RENDERER)

    def test_dropped_items_use_atlas_uvs_and_their_own_render_layer(self):
        self.assertIn("function itemTileUV(id)", ENGINE)
        self.assertIn("function appendDropBlockBox", ENGINE)
        self.assertIn("function appendDropSprite", ENGINE)
        self.assertIn("threeRenderer.setItemDropLayer(itemPositions,itemColors,itemUVs)", ENGINE)
        self.assertIn("setItemDropLayer: (positions, colors, uvs) => setDynamicLayer('itemDrops'", RENDERER)
        self.assertIn("const itemIconIds=", ENGINE)
        self.assertIn("drawItemTile(id)", ENGINE)

    def test_crystal_caves_have_seeded_biome_and_floor_clusters(self):
        self.assertIn("return 'crystal_caves';", ENGINE)
        self.assertIn("crystal_caves: 'Crystal Caverns'", ENGINE)
        self.assertIn("const crystalGrid = 48;", ENGINE)
        self.assertIn("isCaveVoxel(anchorX, candidateY, anchorZ, surfaceTop)", ENGINE)
        self.assertIn("putLocalGenerated(chunk,wx,floorY+h,wz,crystalId)", ENGINE)

    def test_diamond_tools_are_craftable_and_have_tier_four_support(self):
        for block_id in [145,146,147,148,149]:
            self.assertIn(str(block_id) + ": { name: 'Diamond", ENGINE)
        for tool_id in [146,147,148,149]:
            self.assertIn("output: { id: " + str(tool_id) + ", count: 1 }", ENGINE)
        self.assertIn("tier: 4, name: 'Diamond Pickaxe'", ENGINE)
        self.assertIn("tier: 4, name: 'Diamond Axe'", ENGINE)
        self.assertIn("tier: 4, name: 'Diamond Shovel'", ENGINE)
        self.assertIn("id === 145", ENGINE)
        self.assertIn("id===147", RENDERER)

    def test_items_can_be_dropped_and_recollected_in_both_modes(self):
        self.assertIn("function dropSelectedItem(dropStack = false)", ENGINE)
        self.assertIn("key === 'x' && !inventoryOpen", ENGINE)
        self.assertIn("dropSelectedItem(!!event.shiftKey)", ENGINE)
        self.assertIn('data-action="drop"', ENGINE)
        self.assertIn("function addDroppedItems(id, amount)", ENGINE)
        self.assertIn("1 <= item_id <= 149", HOST)

    def test_held_inventory_items_use_item_specific_models(self):
        self.assertIn("if(id===35||id===36||id===37)", RENDERER)
        self.assertIn("new CORE.OctahedronGeometry", RENDERER)
        self.assertIn("buildHeldItem(id,heldRoot,materialName,!!isBlock)", RENDERER)
        self.assertIn("mainIsBlock", ENGINE)


    def test_sticks_are_inventory_items_not_placeable_blocks(self):
        stick = re.search(r"18: \{ name: 'Stick'[^\n]*\}", ENGINE)
        self.assertIsNotNone(stick)
        self.assertIn("!selectedDefinition.solid && !selectedDefinition.placeable", ENGINE)
        self.assertIn("harvestBlockId === 18", ENGINE)
        self.assertIn("function dropSelectedItem", ENGINE)

    def test_cherry_petals_are_surface_decorations_above_grass(self):
        self.assertNotIn("biome === 'cherry' && hash2(x,z,seed ^ 0x81d0)", ENGINE)
        self.assertIn("plant=roll>0.975?143:129", ENGINE)
        self.assertIn("const petalUV=blockUV(id),py=y+0.018", ENGINE)
        self.assertIn("id !== 129", ENGINE)

    def test_tree_generation_has_deterministic_species_and_shape_variants(self):
        self.assertIn("const variant = Math.floor(hash2(x,z,seed ^ 0x5ca7)*3)", ENGINE)
        self.assertIn("if(conifer)", ENGINE)
        self.assertIn("else if(biome==='cherry')", ENGINE)
        self.assertIn("else if(biome==='jungle')", ENGINE)
        self.assertIn("else if(biome==='savanna')", ENGINE)

    def test_local_avatar_walk_cycle_uses_filtered_speed_and_time(self):
        self.assertIn("let localAvatarWalkPhase = 0", ENGINE)
        self.assertIn("let localAvatarSpeed = 0", ENGINE)
        self.assertIn("const plausibleTravel = movedDistance <= Math.max(0.85, animDt * 10);", ENGINE)
        self.assertIn("localAvatarSpeed += (measuredSpeed - localAvatarSpeed) * (1 - Math.exp(-animDt * 9));", ENGINE)
        self.assertIn("localAvatarWalkPhase += localAvatarSpeed * animDt * 1.45;", ENGINE)
        self.assertIn("localAvatarMovementBlend", ENGINE)
        self.assertIn("(.23 + .05 * localAvatarSprintBlend) * localAvatarMovementBlend", ENGINE)
        self.assertNotIn("movedDistance * 10.5", ENGINE)
        self.assertNotIn("const moving = keys.has('w') || keys.has('a')", ENGINE)

    def test_world_temperature_bands_control_biomes_and_exclude_cold_beaches(self):
        self.assertIn("function temperatureAt(", ENGINE)
        self.assertIn("function temperatureBandAt(", ENGINE)
        self.assertIn("return temperature < 0.42 ? 'cold' : temperature > 0.68 ? 'hot' : 'warm';", ENGINE)
        self.assertIn("temperatureBand === 'hot'", ENGINE)
        self.assertIn("temperatureBand !== 'cold' && shorelineWaterLevelAt", ENGINE)

    def test_beaches_are_real_shorelines_at_the_adjacent_water_level(self):
        self.assertIn("function naturalWaterLevelAt(", ENGINE)
        self.assertIn("function shorelineWaterLevelAt(", ENGINE)
        self.assertIn("function heightAt(x, z) {\n      return rawHeightAt(x, z);\n    }", ENGINE)
        self.assertIn("const top = naturalTop;", ENGINE)
        self.assertIn("const isShore = biome === 'beach';", ENGINE)
        self.assertNotIn("shorelineLevel !== null ? shorelineLevel : naturalTop", ENGINE)
        self.assertIn("const isShore = biome === 'beach';", ENGINE)
        self.assertNotIn("const isShore = biome === 'beach' || top <= 10;", ENGINE)

    def test_kelp_and_seagrass_use_dedicated_aquatic_models(self):
        self.assertIn("if (id === 94)", ENGINE)
        self.assertIn("if (id === 95)", ENGINE)
        self.assertIn("const waterDepth = waterSurfaceY - top - 1;", ENGINE)
        self.assertIn("const kelpHeight = Math.min(", ENGINE)
        self.assertIn("Math.max(1, waterDepth - 1)", ENGINE)
        self.assertIn("if (isWaterBlock(chunk.blocks[kelpIndex]))", ENGINE)
        self.assertIn("const ribbonA = [", ENGINE)
        self.assertIn("const fronds = [", ENGINE)

    def test_rendered_chunks_do_not_seed_natural_surface_water_into_simulation(self):
        self.assertIn("waterSimulationSeeded: false", ENGINE)
        self.assertIn("function seedRenderedChunkWater(", ENGINE)
        self.assertIn("function seedNearbyRenderedChunkWater(", ENGINE)
        self.assertIn("seedRenderedChunkWater(chunk);", ENGINE)
        self.assertIn("seedNearbyRenderedChunkWater();", ENGINE)
        self.assertIn("chunk.threeSynced && !chunk.waterSimulationSeeded", ENGINE)
        self.assertIn("Generated oceans, rivers and lakes are static terrain", ENGINE)
        self.assertNotIn("queueWaterCell(wx, y, wz);", ENGINE)

    def test_grass_top_uses_a_smooth_local_climate_gradient(self):
        start = ENGINE.index("function faceColor(")
        end = ENGINE.index("function voxelCornerAO(", start)
        body = ENGINE[start:end]
        self.assertIn("id === 1 && faceIndex === 2", body)
        self.assertIn("const moisture = valueNoise(", body)
        self.assertIn("const dry = smooth(", body)
        self.assertIn("const lush = smooth(", body)
        self.assertIn("const cold = smooth(", body)
        self.assertIn("const warm = smooth(", body)
        self.assertNotIn("biomeAt(x, z)", body)

    def test_oak_door_atlas_uses_a_detailed_framed_pixel_texture(self):
        start = ENGINE.index("} else if ([110,131,132,133].includes(id))")
        end = ENGINE.index("} else if (id === 18)", start)
        body = ENGINE[start:end]
        for feature in ["Upper four-pane window", "Middle and lower recessed panels", "Hinges", "#d5a842"]:
            self.assertIn(feature, body)

    def test_frontier_journal_has_six_scaling_contracts(self):
        for key in ["wood:", "stone:", "ore:", "explore:", "cave:", "village:"]:
            self.assertIn(key, ENGINE)
        self.assertIn("return definition.base + track.tier * definition.step;", ENGINE)
        self.assertIn("function advanceJourneyTrack(", ENGINE)
        self.assertIn("if (!addItem(definition.reward, rewardAmount))", ENGINE)
        self.assertIn("spawnItemDrop(definition.reward, rewardAmount, player.x, player.y + 0.6, player.z);", ENGINE)
        self.assertIn("id=\"pc-journey\"", ENGINE)
        self.assertIn("FRONTIER JOURNAL", ENGINE)
        self.assertIn("Press R or Use near a villager to trade.", ENGINE)

    def test_journey_contract_progress_and_biome_discoveries_are_saved(self):
        self.assertIn("journey: { tracks:", ENGINE)
        self.assertIn("if (data.journey && typeof data.journey === 'object')", ENGINE)
        self.assertIn("journey.visitedBiomes = Array.isArray(data.journey.visitedBiomes)", ENGINE)
        self.assertIn("function recordJourneyBiome()", ENGINE)
        self.assertIn("function updateJourneyDiscovery(dt)", ENGINE)
        self.assertIn("function recordJourneyMining(blockId, hit)", ENGINE)
        self.assertIn("advanceJourneyTrack('village');", ENGINE)
        self.assertIn("return tradeWithNearbyVillager();", ENGINE)
        self.assertIn("if (!hit) return tradeWithNearbyVillager();", ENGINE)
        self.assertIn("if (!addItem(definition.reward, rewardAmount))", ENGINE)
        self.assertIn("updateJourneyDiscovery(dt);", ENGINE)

    def test_villagers_have_profession_outfits_and_greet_nearby_players(self):
        self.assertIn("animal.greet = playerDistance < 5.2", ENGINE)
        self.assertIn("const desiredYaw = Math.atan2(toPlayerX, toPlayerZ);", ENGINE)
        self.assertIn("profession: animal.profession || 'farmer', greet: !!animal.greet", ENGINE)
        self.assertIn("function villagerMaterial(hex)", RENDERER)
        for job in ["farmer:", "librarian:", "toolsmith:", "builder:"]:
            self.assertIn(job, RENDERER)
        self.assertIn("const arms=group.userData.arms||[];", RENDERER)
        self.assertIn("arms[0].rotation.x=actor.greet?", RENDERER)
        self.assertIn("const appearanceKey=[actor.type,actor.model||'',actor.profession||''", RENDERER)

    def test_remote_walk_speed_and_limb_angles_are_smoothed(self):
        self.assertIn("entry.animSpeed", ENGINE)
        self.assertIn("entry.walkBlend", ENGINE)
        self.assertIn("Math.min(7,entry.animSpeed)*animDt*1.7", ENGINE)
        self.assertIn("Math.exp(-animDt * 8)", ENGINE)
        self.assertIn("const animBlend=lastAnim?1-Math.exp(-animDt*18):1", RENDERER)
        self.assertIn("limb.rotation.z += (target-limb.rotation.z)*animBlend;", RENDERER)
        self.assertIn("setPivotRotation(rig.leftLeg, stride + jump*.06);", RENDERER)
        self.assertNotIn("limb.rotation.x += (target-limb.rotation.x)*animBlend;", RENDERER)
        self.assertIn("const stride = Math.sin(localAvatarWalkPhase) * (.29 + .05 * localAvatarSprintBlend)", ENGINE)
        self.assertIn("const armSwing = Math.sin(localAvatarWalkPhase + Math.PI) * (.23 + .05 * localAvatarSprintBlend)", ENGINE)



    def test_animal_navigation_is_staggered_to_protect_chunk_generation(self):
        self.assertIn("let pathBudget = 2;", ENGINE)
        self.assertIn("animal.pathTimer <= 0 && pathBudget > 0", ENGINE)
        self.assertIn("animal.pathTimer = 0.32 + Math.random() * 0.12;", ENGINE)
        self.assertIn("pathTimer: Math.random() * 0.32", ENGINE)

    def test_oceans_are_supported_basins_with_deep_floors_and_island_lifts(self):
        self.assertIn("function islandStrengthAt(", ENGINE)
        self.assertIn("function oceanPotentialAt(", ENGINE)
        self.assertIn("function oceanSupportAt(", ENGINE)
        self.assertIn("return supportingNeighbors >= 3;", ENGINE)
        self.assertIn("x * 0.0058", ENGINE)
        self.assertIn("x * 0.012", ENGINE)
        self.assertIn("islandField - 0.57", ENGINE)
        self.assertIn("const oceanBed = Math.max(WORLD_MIN_Y + 10, -18 - Math.floor(", ENGINE)
        self.assertIn("function oceanShelfBlendAt(", ENGINE)
        self.assertIn("const islandShoreFade = 1 - smooth(", ENGINE)
        self.assertIn("const islandLift = Math.round(smooth(islandStrength) * (12 + islandVariation * 7))", ENGINE)
        self.assertIn("oceanBlend = oceanShelfBlendAt(x, z, islandStrength) * offshoreFade", ENGINE)
        self.assertIn("const oceanExclusion = 1 - smooth(", ENGINE)
        self.assertIn("const riverExclusion = 1 - smooth(", ENGINE)
        self.assertIn("const riverWaterLevel = oceanBlend > 0.08", ENGINE)
        self.assertIn("function oceanPotentialAt(x, z)", ENGINE)
        self.assertNotIn("Math.hypot(x, z) <= 42", ENGINE)

    def test_mega_caves_use_two_fields_for_large_connected_chambers(self):
        start = ENGINE.index("function isCaveVoxel(")
        end = ENGINE.index("function isCaveEntrance(", start)
        body = ENGINE[start:end]
        self.assertEqual(body.count("valueNoise3("), 2)
        self.assertIn("megaField > 0.68 && tunnelField > 0.38", body)
        self.assertIn("megaField > 0.53 && tunnelField > 0.72", body)

    def test_rivers_use_wider_continuous_channels_and_deep_beds(self):
        self.assertIn("const width = 0.062 + widthNoise * 0.032;", ENGINE)
        self.assertIn("const riverBed = 6 + Math.floor(", ENGINE)
        self.assertIn("const riverStrength = riverStrengthAt(x, z);", ENGINE)
        self.assertIn("(riverStrength - 0.10) / 0.78", ENGINE)
        self.assertIn("const riverDistanceFade = smooth(", ENGINE)
        self.assertIn("const riverClimateFade =", ENGINE)
        self.assertNotIn("distanceFromSpawn > 35", ENGINE)
        self.assertNotIn("distanceFromSpawn > 32", ENGINE)

    def test_water_bodies_have_exclusive_ownership_at_ocean_and_river_overlaps(self):
        self.assertIn("const oceanExclusion = 1 - smooth(", ENGINE)
        self.assertIn("const riverExclusion = 1 - smooth(", ENGINE)
        self.assertIn("riverWaterLevel = oceanBlend > 0.08", ENGINE)
        self.assertIn("// LAKES are independent inland basins", ENGINE)

    def test_natural_water_does_not_enter_dynamic_water_simulation(self):
        start = ENGINE.index("function seedRenderedChunkWater(")
        end = ENGINE.index("function seedNearbyRenderedChunkWater(", start)
        body = ENGINE[start:end]
        self.assertIn("Generated oceans, rivers and lakes are static terrain", body)
        self.assertIn("chunk.waterSimulationSeeded = true;", body)
        self.assertNotIn("queueWaterCell(", body)
        self.assertIn("Only player-placed water in edits", body)

    def test_lake_and_mangrove_edges_use_gradual_banks(self):
        self.assertIn("(lakeStrength - 0.12) / 0.78", ENGINE)
        self.assertIn("const lakeDistanceFade = smooth(", ENGINE)
        self.assertIn("const lakeClimateFade =", ENGINE)
        self.assertIn("const mangroveBlend =", ENGINE)
        self.assertNotIn("temperature > 0.68 && moisture > 0.52 && landSurface < 24", ENGINE)

    def test_dry_low_columns_are_filled_and_beaches_have_a_real_width(self):
        self.assertIn(": Math.max(14, landSurface);", ENGINE)
        self.assertIn("for (let dz = -2; dz <= 2; dz++)", ENGINE)
        self.assertIn("if (distanceSquared > 5) continue;", ENGINE)
        self.assertIn("elevation > shorelineLevel + 5", ENGINE)


    def test_terrain_fields_use_bounded_seed_local_caches(self):
        self.assertIn("const TERRAIN_CACHE_LIMIT = 4096;", ENGINE)
        self.assertIn("const rawHeightCache = new Map();", ENGINE)
        self.assertIn("const waterLevelCache = new Map();", ENGINE)
        self.assertIn("const shorelineCache = new Map();", ENGINE)
        self.assertIn("const biomeCache = new Map();", ENGINE)
        self.assertIn("function rememberTerrainValue(cache, key, value)", ENGINE)
        self.assertIn("cache.delete(oldestKey);", ENGINE)
        self.assertIn("function rawHeightAtUncached(", ENGINE)
        self.assertIn("function naturalWaterLevelAtUncached(", ENGINE)
        self.assertIn("function shorelineWaterLevelAtUncached(", ENGINE)
        self.assertIn("function biomeAtUncached(", ENGINE)

    def test_urgent_chunk_mesh_rebuilds_are_sliced_to_avoid_frame_spikes(self):
        self.assertIn("Math.floor(MESH_Y_LAYERS_PER_FRAME * 1.5)", ENGINE)
        self.assertNotIn("? WORLD_HEIGHT\n        :", ENGINE)


    def test_savanna_trees_use_distinct_acacia_leaf_blocks(self):
        self.assertIn("150: { name: 'Acacia Leaves'", ENGINE)
        self.assertIn("[5,33,66,128,130,150].includes(id)", ENGINE)
        self.assertIn("150: ['#4b642b','#687d35','#899746','#b6bd63']", ENGINE)
        self.assertIn("biome === 'savanna' ? 150", ENGINE)
        self.assertIn("id === 150", ENGINE)

    def test_underground_caves_report_their_own_biome(self):
        self.assertIn("function biomeAtPlayer(x, y, z)", ENGINE)
        self.assertIn("lush_caves: 'Lush Caves'", ENGINE)
        self.assertIn("dripstone_caves: 'Dripstone Caves'", ENGINE)
        self.assertIn("biomeLabel(biomeAtPlayer(player.x, player.y, player.z))", ENGINE)
        self.assertIn("isCaveVoxel(bx, feetY, bz, surfaceTop)", ENGINE)

    def test_natural_caves_keep_a_thicker_surface_roof(self):
        self.assertIn("y > surfaceTop - 8", ENGINE)
        self.assertIn("y >= top - 16 && isCaveEntrance(x, y, z, top)", ENGINE)

    def test_surface_lava_springs_are_limited_to_rocky_biomes(self):
        self.assertIn("const volcanicSurfaceBiome = biome === 'volcanic' || biome === 'badlands' || biome === 'mountains' || biome === 'desert';", ENGINE)
        self.assertIn("surfaceLava && volcanicSurfaceBiome", ENGINE)

    def test_sprint_can_be_toggled_or_held_and_persists_as_a_setting(self):
        self.assertIn("let sprintMode = ['hold', 'toggle'].includes(options.sprintMode) ? options.sprintMode : 'toggle';", ENGINE)
        self.assertIn("function isSprinting()", ENGINE)
        self.assertIn("if (sprintMode === 'toggle') sprintToggled = !sprintToggled;", ENGINE)
        self.assertIn("const sprinting = isSprinting() && !sneaking;", ENGINE)
        self.assertIn('id="sprintMode"', PAGE)
        self.assertIn('sprintMode: $("sprintMode").value', APP)
        self.assertIn('sprintMode: ["hold", "toggle"].includes(savedGameSettings.sprintMode)', APP)

    def test_default_loadout_keeps_optional_cave_flora_off(self):
        self.assertIn('const enabled=Array.isArray(saved.enabledMods)?saved.enabledMods:["wild-garden","stoneworks"];', APP)
        self.assertIn('biomes:["lush_caves"], chance:0.035, type:"cave"', FOREST_MOD)


    def test_status_hud_position_is_persistent_and_live_configurable(self):
        positions = ["top-left", "top-center", "top-right", "center-left", "center-right", "bottom-left", "bottom-center", "bottom-right"]
        for position in positions:
            self.assertIn('value="' + position + '"', PAGE)
        self.assertIn("const HUD_POSITIONS = [", ENGINE)
        self.assertIn("function applyHudPosition(nextPosition, resetCustom = false)", ENGINE)
        self.assertIn("statusElement.style.setProperty(property, value, 'important')", ENGINE)
        self.assertIn('hudPosition: ["top-left", "top-center", "top-right", "center-left", "center-right", "bottom-left", "bottom-center", "bottom-right"].includes(savedGameSettings.hudPosition)', APP)
        self.assertIn('hudPosition: $("hudPosition").value', APP)
        self.assertIn("hudPosition,", ENGINE)

    def test_status_hud_wraps_and_respects_mobile_viewport_width(self):
        self.assertIn("max-width:calc(100vw - 24px)", ENGINE)
        self.assertIn("flex-wrap:wrap", ENGINE)
        self.assertIn("env(safe-area-inset-left)", ENGINE)
        self.assertIn("env(safe-area-inset-right)", ENGINE)
        self.assertIn("journeyPanelElement.style.setProperty('top'", ENGINE)

    def test_crosshair_is_a_symmetric_four_point_reticle(self):
        self.assertIn('class="pc-crosshair" aria-hidden="true"><span class="pc-crosshair-arm pc-crosshair-top"', ENGINE)
        self.assertIn("pc-crosshair-dot", ENGINE)
        self.assertIn("#pc-engine-ui #pc-crosshair .pc-crosshair-arm", ENGINE)
        self.assertIn(".pc-crosshair-top{left:50%;top:0;width:2px;height:5px;", ENGINE)
        self.assertIn(".pc-crosshair-right{right:0;top:50%;width:5px;height:2px;", ENGINE)
        self.assertIn(".pc-crosshair-bottom{left:50%;bottom:0;width:2px;height:5px;", ENGINE)
        self.assertIn(".pc-crosshair-left{left:0;top:50%;width:5px;height:2px;", ENGINE)
        self.assertIn("background:#c9f49d", ENGINE)

    def test_status_hud_supports_free_drag_and_saved_position_reset(self):
        self.assertIn("const HUD_DRAG_STORAGE_KEY = 'picocraft_hud_drag_position_v1';", ENGINE)
        self.assertIn("function saveHudDragPosition()", ENGINE)
        self.assertIn("listen(statusElement, 'pointerdown'", ENGINE)
        self.assertIn("listen(statusElement, 'pointermove'", ENGINE)
        self.assertIn("pc-hud-dragging", ENGINE)
        self.assertIn("resetHudPosition === true", ENGINE)
        self.assertIn("resetHudPosition:true", APP)
        self.assertIn("drag the status HUD anywhere on screen", PAGE)

    def test_world_landmarks_are_scattered_and_partly_buried(self):
        self.assertIn("const ruinGrid = 96;", ENGINE)
        self.assertIn("Buried, irregular stone fragments", ENGINE)
        self.assertIn("if (roll < 0.92) continue;", ENGINE)
        self.assertNotIn("Small broken stone rings act as low-cost landmarks", ENGINE)
        self.assertNotIn("Math.abs(dx) === 2 || Math.abs(dz) === 2", ENGINE)

    def test_water_terrain_has_no_hard_spawn_or_climate_height_rims(self):
        start = ENGINE.index("function terrainPlanAt(")
        end = ENGINE.index("function rawHeightAtUncached", start)
        terrain = ENGINE[start:end]
        for gate in ["distanceFromSpawn > 42", "distanceFromSpawn > 35", "distanceFromSpawn > 32",
                     "temperature < 0.42 && moisture > 0.48",
                     "temperature < 0.78 && moisture > 0.18",
                     "temperature < 0.80 && moisture > 0.22"]:
            self.assertNotIn(gate, terrain)
        for fade in ["offshoreFade", "riverDistanceFade", "riverClimateFade",
                     "lakeDistanceFade", "lakeClimateFade", "mangroveBlend"]:
            self.assertIn(fade, terrain)
        self.assertIn("waterCandidates = proposals.filter(proposal => height < proposal.waterLevel - 1)", terrain)
        # Keep generation scheduling untouched: all changes above are in height sampling.
        self.assertIn("function* generateChunkContent(chunk)", ENGINE)

    def test_player_and_mob_hitboxes_use_simple_world_aabbs(self):
        self.assertIn("const PLAYER_HITBOX = Object.freeze({ radius:0.30, height:1.75, eyeHeight:1.62 });", ENGINE)
        self.assertIn("function getAnimalHitbox(animal)", ENGINE)
        self.assertIn("function animalAabbOverlapsPlayer(", ENGINE)
        self.assertIn("const hit = rayAabbHit(origin, dir,", ENGINE)
        self.assertIn("const hitbox = getAnimalHitbox(animal);", ENGINE)
        self.assertIn("player.radius + hitbox.radius", ENGINE)
        self.assertIn("entry.x-PLAYER_HITBOX.radius", ENGINE)
        self.assertIn("entry.y+1.95", ENGINE)
        self.assertIn("animalCanOccupy(nx, nz, animal.y, animal)", ENGINE)

    def test_mobs_and_players_receive_night_lighting_and_cast_shadows(self):
        self.assertIn("new THREE.MeshStandardNodeMaterial({color:value,roughness:.96,metalness:0})", RENDERER)
        self.assertIn("new THREE.MeshStandardNodeMaterial({ color:Number(hex), roughness:.96, metalness:0 })", RENDERER)
        self.assertIn("function enableAnimalActorShadows(group)", RENDERER)
        self.assertIn("object.castShadow = true;", RENDERER)
        self.assertIn("object.receiveShadow = true;", RENDERER)
        self.assertIn("emissive:0x000000,emissiveIntensity:0", RENDERER)
        self.assertIn("(1 - daylightFactor) * 0.085 * brightnessScale", RENDERER)

    def test_water_uses_one_coordinator_surface_plane_without_overfill(self):
        self.assertIn("waterSurfaceY = Number.isFinite(terrainPlan.waterLevel)", ENGINE)
        self.assertIn("waterY < waterSurfaceY", ENGINE)
        self.assertIn("proposal => height < proposal.waterLevel - 1", ENGINE)
        self.assertIn("ocean: 13, river: 10, lake: 10, mangrove_swamp: 10", ENGINE)

    def test_biome_generation_shapes_terrain_and_adds_distinct_features(self):
        for marker in ["dunes", "mesas", "alpineRelief", "tropicalHills", "wetlandRelief",
                       "redwood_forest", "volcanic", "spireHeight", "hoodooHeight"]:
            self.assertIn(marker, ENGINE)

    def test_mobile_seed_controls_are_present(self):
        for marker in ['id="worldSeedRandom"', 'id="worldSeedCopy"',
                       'id="worldRoomSeedRandom"', 'id="worldRoomSeedCopy"']:
            self.assertIn(marker, PAGE)
        self.assertIn("makeRandomWorldSeed()", APP)
        self.assertIn('id="gameWorldSeed"', PAGE)
        self.assertIn("seed: seedDisplay", ENGINE)
        self.assertIn("5.0.0-boxcraft-world-reforged", PAGE)


if __name__ == "__main__":
    unittest.main()
