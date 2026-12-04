/*
 * PicoCraft WebGPU renderer
 * Three.js r187 + TSL. This renderer is intentionally WebGPU-only.
 * No WebGL fallback is permitted.
 */
import * as THREE from './three/three.webgpu.js';
import * as CORE from './three/three.core.js';
import * as TSL from './three/three.tsl.js';

function makeGeometry(positions, colors, uvs, dynamic = false) {
  if (!positions || positions.length < 9) return null;
  const geometry = new CORE.BufferGeometry();
  const usage = dynamic ? THREE.DynamicDrawUsage : CORE.StaticDrawUsage;
  const positionAttribute = new CORE.Float32BufferAttribute(positions, 3);
  positionAttribute.setUsage(usage);
  geometry.setAttribute('position', positionAttribute);
  if (colors && colors.length === positions.length) {
    const colorAttribute = new CORE.Float32BufferAttribute(colors, 3);
    colorAttribute.setUsage(usage);
    geometry.setAttribute('color', colorAttribute);
  }
  if (uvs && uvs.length === positions.length / 3 * 2) {
    const uvAttribute = new CORE.Float32BufferAttribute(uvs, 2);
    uvAttribute.setUsage(usage);
    geometry.setAttribute('uv', uvAttribute);
  }
  // Face lighting and ambient-occlusion tint are baked into voxel vertex colours.
  geometry.computeBoundingSphere();
  return geometry;
}

function updateAttribute(geometry, name, values, itemSize) {
  if (!values || !values.length) {
    geometry.deleteAttribute(name);
    return;
  }
  const current = geometry.getAttribute(name);
  if (current && current.array.length === values.length) {
    current.array.set(values);
    current.needsUpdate = true;
  } else {
    const attribute = new CORE.Float32BufferAttribute(values, itemSize);
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
  }
}

function updateDynamicGeometry(geometry, positions, colors, uvs) {
  updateAttribute(geometry, 'position', positions, 3);
  updateAttribute(geometry, 'color', colors, 3);
  updateAttribute(geometry, 'uv', uvs, 2);
  geometry.computeBoundingSphere();
}

export async function createPicoCraftWebGPURenderer(options = {}) {
  const { canvas, atlasCanvas, animalAtlasCanvas } = options;
  if (!canvas) throw new Error('PicoCraft WebGPU renderer requires a canvas.');
  if (typeof globalThis.isSecureContext === 'boolean' && !globalThis.isSecureContext) {
    throw new Error('WebGPU requires a secure context. Open PicoCraft over trusted HTTPS on this device.');
  }
  if (!globalThis.navigator || !globalThis.navigator.gpu) {
    throw new Error('This browser does not expose WebGPU. Use a current browser/device with WebGPU support.');
  }
  if (!atlasCanvas || !animalAtlasCanvas) {
    throw new Error('PicoCraft texture atlases were not created.');
  }
  if (THREE.REVISION !== '187') {
    throw new Error('PicoCraft expects Three.js r187; found r' + THREE.REVISION + '.');
  }

  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: false,
    alpha: false,
    depth: true,
    powerPreference: 'high-performance'
  });

  // Three.js r187 can install an alternate compatibility backend. Disable
  // that internal fallback before initialization and verify WebGPU afterwards.
  renderer._getFallback = null;
  renderer.setPixelRatio(1);
  renderer.autoClear = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x78bce9, 1);
  // Real shadow maps are enabled on the WebGPU renderer. Keep the map modest
  // so the feature remains practical on integrated GPUs and low-power devices.
  if (renderer.shadowMap) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  try {
    await renderer.init();
    if (!renderer.backend || renderer.backend.isWebGPUBackend !== true) {
      throw new Error('Three.js did not initialize its WebGPU backend. WebGL fallback is disabled.');
    }
  } catch (error) {
    try { renderer.dispose(); } catch (_) {}
    throw new Error('PicoCraft could not initialize WebGPU: ' + (error && error.message ? error.message : String(error)));
  }

  const device = renderer.backend.device;
  if (device && device.lost && typeof device.lost.then === 'function') {
    device.lost.then(info => {
      if (disposed) return;
      deviceLost = true;
      const message = info && info.message
        ? info.message
        : 'The WebGPU device was lost.';
      const error = new Error(message + ' Reload PicoCraft to create a new WebGPU device.');
      if (typeof options.onDeviceLost === 'function') options.onDeviceLost(error);
    }).catch(error => {
      if (disposed) return;
      deviceLost = true;
      if (typeof options.onDeviceLost === 'function') options.onDeviceLost(error);
    });
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x78bce9);
  const fog = new CORE.Fog(0x78bce9, 8, 48);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 190);

  // Soft sky fill plus a moving directional sun gives blocks proper face
  // lighting while the sun shadow map creates visible cast shadows.
  const skyFill = new THREE.HemisphereLight(0xd9efff, 0x806d55, 0.95);
  scene.add(skyFill);
  const sunLight = new THREE.DirectionalLight(0xfff7e8, 1.65);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 100;
  sunLight.shadow.camera.left = -34;
  sunLight.shadow.camera.right = 34;
  sunLight.shadow.camera.top = 34;
  sunLight.shadow.camera.bottom = -34;
  sunLight.shadow.bias = -0.00012;
  sunLight.shadow.normalBias = 0.012;
  sunLight.shadow.radius = 2;
  scene.add(sunLight);
  scene.add(sunLight.target);


  const atlas = new CORE.CanvasTexture(atlasCanvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.needsUpdate = true;

  const animalAtlas = new CORE.CanvasTexture(animalAtlasCanvas);
  animalAtlas.colorSpace = THREE.SRGBColorSpace;
  animalAtlas.magFilter = THREE.NearestFilter;
  animalAtlas.minFilter = THREE.NearestFilter;
  animalAtlas.generateMipmaps = false;
  animalAtlas.needsUpdate = true;

  // TSL replaces the old GLSL onBeforeCompile hooks. Terrain colour is
  // sampled from the atlas, multiplied by baked face/AO colours, then graded.
  const saturation = TSL.uniform(0.94);
  const contrast = TSL.uniform(1.035);
  const warmth = TSL.uniform(0);
  const dither = TSL.uniform(0);
  const exposure = TSL.uniform(1);
  const waterTime = TSL.uniform(0);
  const waveStrength = TSL.uniform(0.022);
  const shimmer = TSL.uniform(1);
  const waterTint = TSL.uniform(1);

  const terrainSample = TSL.texture(atlas, TSL.uv());
  const terrainTint = TSL.attribute('color', 'vec3');
  const terrainBase = terrainSample.rgb.mul(terrainTint);
  const terrainLuma = TSL.dot(terrainBase, TSL.vec3(0.2126, 0.7152, 0.0722));
  let terrainGraded = TSL.mix(TSL.vec3(terrainLuma), terrainBase, saturation);
  terrainGraded = terrainGraded.sub(TSL.vec3(0.5)).mul(contrast).add(0.5);
  terrainGraded = terrainGraded.add(TSL.vec3(
    warmth.mul(0.55), warmth.mul(0.12), warmth.mul(-0.45)
  ));
  const screenCoord = TSL.screenUV;
  const ditherNoise = TSL.fract(
    TSL.sin(TSL.dot(screenCoord, TSL.vec2(12.9898, 78.233))).mul(43758.5453)
  ).sub(0.5).mul(dither);
  terrainGraded = terrainGraded.add(ditherNoise).mul(exposure);

  // Keep terrain in the stable unlit WebGPU path: voxel face shading and
  // ambient occlusion are already baked into vertex colours by engine.js.
  // Applying a second physical-light pass was multiplying those values again,
  // making the entire world unnecessarily dark.
  const solidMaterial = new THREE.MeshLambertNodeMaterial({
    side: THREE.DoubleSide,
    vertexColors: false
  });
  solidMaterial.colorNode = terrainGraded;

  // Water is deliberately not sampled from the block atlas. A smooth procedural
  // blue-green surface avoids the old pixelated water-block tile entirely.
  const waterMaterial = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const waterVertexTint = TSL.attribute('color', 'vec3');
  const waterWaveA = TSL.sin(
    TSL.positionLocal.x.mul(1.7).add(TSL.positionLocal.z.mul(1.15)).add(waterTime.mul(1.25))
  );
  const waterWaveB = TSL.sin(
    TSL.positionLocal.x.mul(-0.85).add(TSL.positionLocal.z.mul(2.05)).sub(waterTime.mul(0.82))
  );
  // Keep the body of the water a rich, readable blue. Narrow moving
  // highlights add a restrained reflective shimmer without turning the
  // whole surface pale or giving it a metallic/plastic appearance.
  const waterPattern = waterWaveA.mul(0.018).add(waterWaveB.mul(0.012)).add(1);
  const waterBaseColor = TSL.mix(
    TSL.vec3(0.012, 0.16, 0.34),
    TSL.vec3(0.025, 0.31, 0.53),
    waterWaveA.mul(0.5).add(0.5).mul(0.42)
  );
  const waterHighlightA = waterWaveA.mul(0.5).add(0.5).pow(10);
  const waterHighlightB = waterWaveB.mul(0.5).add(0.5).pow(14);
  const waterReflection = waterHighlightA.mul(0.11).add(waterHighlightB.mul(0.075))
    .mul(shimmer).mul(waterTint);
  const waterReflectedColor = TSL.mix(
    waterBaseColor,
    TSL.vec3(0.52, 0.78, 0.96),
    waterReflection
  );
  waterMaterial.colorNode = waterReflectedColor.mul(waterVertexTint).mul(waterPattern);
  waterMaterial.positionNode = TSL.positionLocal.add(TSL.vec3(
    0,
    waterWaveA.mul(0.018).add(waterWaveB.mul(0.012)).mul(waveStrength.div(0.022)),
    0
  ));

  const actorMaterial = new THREE.MeshBasicNodeMaterial();
  actorMaterial.colorNode = TSL.attribute('color', 'vec3');

  const animalTextureNode = TSL.texture(animalAtlas, TSL.uv());
  const animalMaterial = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    alphaTest: 0.02
  });
  animalMaterial.colorNode = animalTextureNode.rgb;
  animalMaterial.opacityNode = animalTextureNode.a;

  const crackMaterial = new THREE.LineBasicNodeMaterial({ color: 0x171717 });
  const chunkGroup = new THREE.Group();
  scene.add(chunkGroup);
  const chunks = new Map();
  const dynamicLayers = new Map();
  let disposed = false;
  let deviceLost = false;
  let lastWidth = 0;
  let lastHeight = 0;
  const effects = {
    waterWaves: options.waterWaves !== false,
    waterShimmer: options.waterShimmer !== false,
    // Keep the default look close to clean vanilla voxel graphics.
    // These stylised post-colour effects remain opt-in.
    colorGrading: options.colorGrading === true,
    warmLighting: options.warmLighting === true,
    terrainDither: options.terrainDither === true,
    waterTint: options.waterTint !== false
  };

  function removeChunk(cx, cz) {
    const key = cx + ',' + cz;
    const entry = chunks.get(key);
    if (!entry) return;
    if (entry.solid) {
      chunkGroup.remove(entry.solid);
      entry.solid.geometry.dispose();
    }
    if (entry.water) {
      chunkGroup.remove(entry.water);
      entry.water.geometry.dispose();
    }
    chunks.delete(key);
  }

  function syncChunkMesh(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs) {
    if (disposed || deviceLost) return;
    removeChunk(chunk.cx, chunk.cz);
    const solidGeometry = makeGeometry(positions, colors, uvs);
    // Each voxel face has independent vertices, so computed normals stay flat.
    if (solidGeometry) solidGeometry.computeVertexNormals();
    const waterGeometry = makeGeometry(waterPositions, waterColors, waterUVs);
    if (!solidGeometry && !waterGeometry) return;
    const entry = { solid: null, water: null };
    if (solidGeometry) {
      entry.solid = new THREE.Mesh(solidGeometry, solidMaterial);
      entry.solid.castShadow = true;
      entry.solid.receiveShadow = true;
      chunkGroup.add(entry.solid);
    }
    if (waterGeometry) {
      entry.water = new THREE.Mesh(waterGeometry, waterMaterial);
      entry.water.castShadow = false;
      entry.water.receiveShadow = false;
      entry.water.renderOrder = 10;
      chunkGroup.add(entry.water);
    }
    chunks.set(chunk.cx + ',' + chunk.cz, entry);
  }

  function setDynamicLayer(name, positions, colors = [], uvs = [], material = actorMaterial, renderOrder = 20) {
    if (disposed || deviceLost) return;
    let entry = dynamicLayers.get(name);
    if (!positions || positions.length < 9) {
      if (entry) {
        scene.remove(entry.object);
        entry.object.geometry.dispose();
        dynamicLayers.delete(name);
      }
      return;
    }
    if (!entry) {
      const geometry = makeGeometry(positions, colors, uvs, true);
      const object = new THREE.Mesh(geometry, material);
      object.renderOrder = renderOrder;
      scene.add(object);
      dynamicLayers.set(name, { object, material });
      return;
    }
    if (entry.material !== material) {
      scene.remove(entry.object);
      entry.object.geometry.dispose();
      const geometry = makeGeometry(positions, colors, uvs, true);
      const object = new THREE.Mesh(geometry, material);
      object.renderOrder = renderOrder;
      scene.add(object);
      dynamicLayers.set(name, { object, material });
      return;
    }
    updateDynamicGeometry(entry.object.geometry, positions, colors, uvs);
  }

  function setLineLayer(name, positions) {
    if (disposed || deviceLost) return;
    let entry = dynamicLayers.get(name);
    if (!positions || positions.length < 6) {
      if (entry) {
        scene.remove(entry.object);
        entry.object.geometry.dispose();
        dynamicLayers.delete(name);
      }
      return;
    }
    if (!entry) {
      const geometry = new CORE.BufferGeometry();
      geometry.setAttribute('position', new CORE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
      const object = new CORE.LineSegments(geometry, crackMaterial);
      object.renderOrder = 30;
      scene.add(object);
      dynamicLayers.set(name, { object, material: crackMaterial });
      return;
    }
    updateAttribute(entry.object.geometry, 'position', positions, 3);
    entry.object.geometry.computeBoundingSphere();
  }

  function setAnimalLayer(positions, uvs) {
    setDynamicLayer('animals', positions, [], uvs, animalMaterial, 15);
  }

  function setTextureFilter(mode) {
    atlas.magFilter = mode === 'pixel' ? THREE.NearestFilter : THREE.LinearFilter;
    atlas.minFilter = mode === 'pixel' ? THREE.NearestFilter :
      mode === 'smooth' ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
    atlas.generateMipmaps = mode === 'enhanced';
    atlas.needsUpdate = true;
  }

  function setEffects(next = {}) {
    for (const key of Object.keys(effects)) {
      if (typeof next[key] === 'boolean') effects[key] = next[key];
    }
    return { ...effects };
  }

  function updateShaderState(frame) {
    const profile = frame.colorProfile || 'natural';
    const profileSaturation = profile === 'muted' ? 0.90 : profile === 'vibrant' ? 1.08 : 1;
    const brightness = frame.brightnessMode === 'darker' ? 1.0 :
      frame.brightnessMode === 'balanced' ? 1.16 : 1.12 + (Number(frame.daylight) || 0) * 0.06;
    saturation.value = effects.colorGrading ? profileSaturation : 1;
    contrast.value = effects.colorGrading ? 1.0 : 1;
    warmth.value = effects.warmLighting ? Math.max(0, Math.min(1, Number(frame.daylight) || 0)) * 0.025 : 0;
    dither.value = effects.terrainDither ? 0.25 / 255 : 0;
    waterTime.value = Number(frame.shaderTime) || 0;
    waveStrength.value = effects.waterWaves ? 0.022 : 0;
    shimmer.value = effects.waterShimmer ? 1 : 0;
    waterTint.value = effects.waterTint ? 1 : 0;
    exposure.value = brightness;
  }

  function renderFrame(frame = {}) {
    if (disposed || deviceLost) return;
    const width = Math.max(1, Math.floor(frame.width || canvas.width || 1));
    const height = Math.max(1, Math.floor(frame.height || canvas.height || 1));
    if (width !== lastWidth || height !== lastHeight) {
      renderer.setSize(width, height, false);
      lastWidth = width;
      lastHeight = height;
    }
    camera.aspect = width / height;
    camera.fov = Number(frame.fov) || 70;
    camera.updateProjectionMatrix();
    const cam = frame.camPos || { x: 0, y: 0, z: 0 };
    const target = frame.targetPos || [cam.x, cam.y, cam.z - 1];
    camera.position.set(cam.x, cam.y, cam.z);
    camera.lookAt(target[0], target[1], target[2]);

    const playerPos = frame.playerPos || cam;
    const chunkSize = Math.max(1, Number(frame.chunkSize) || 16);
    const pcx = Math.floor(playerPos.x / chunkSize);
    const pcz = Math.floor(playerPos.z / chunkSize);
    const maxChunkDistance = Math.max(1, Number(frame.renderDistance) || 3);
    for (const entry of chunks.values()) {
      // Chunk coordinates are stored on their key to avoid retaining world objects.
      for (const mesh of [entry.solid, entry.water]) {
        if (!mesh) continue;
        const key = mesh.userData.picocraftChunkKey || '';
        const parts = key.split(',');
        const dx = Number(parts[0]) - pcx;
        const dz = Number(parts[1]) - pcz;
        mesh.visible = dx * dx + dz * dz <= maxChunkDistance * maxChunkDistance + 2;
      }
    }

    const sky = frame.fogColor || frame.skyMix || [0.34, 0.52, 0.66];
    // Sky values are authored as display/sRGB values; explicit conversion
    // prevents the blue sky from looking pale and washed out.
    scene.background.setRGB(sky[0], sky[1], sky[2], THREE.SRGBColorSpace);
    fog.color.setRGB(sky[0], sky[1], sky[2], THREE.SRGBColorSpace);

    const time = ((Number(frame.worldTime) || 0) % 1 + 1) % 1;
    const daylight = Math.max(0, Math.min(1, Number(frame.daylight) || 0));
    const sunAngle = time * Math.PI * 2;
    sunLight.position.set(
      Math.cos(sunAngle) * 42,
      Math.max(5, Math.sin(sunAngle) * 42),
      Math.sin(sunAngle * 0.72) * 30
    );
    sunLight.target.position.set(cam.x, Math.max(0, cam.y - 5), cam.z);
    // Brighter indirect fill lifts shaded faces without flattening cast shadows.
    sunLight.intensity = 0.12 + daylight * 1.55;
    skyFill.intensity = 0.88 + daylight * 0.52;
    sunLight.shadow.camera.updateProjectionMatrix();
    fog.near = Math.max(0, Number(frame.fogStart) || 0);
    fog.far = Math.max(fog.near + 1, Number(frame.fogEnd) || 48);
    scene.fog = frame.fogEnabled === false ? null : fog;
    updateShaderState(frame);
    renderer.render(scene, camera);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const key of Array.from(chunks.keys())) {
      const parts = key.split(',');
      removeChunk(Number(parts[0]), Number(parts[1]));
    }
    for (const [name, entry] of dynamicLayers) {
      scene.remove(entry.object);
      entry.object.geometry.dispose();
      dynamicLayers.delete(name);
    }
    atlas.dispose();
    animalAtlas.dispose();
    solidMaterial.dispose();
    waterMaterial.dispose();
    actorMaterial.dispose();
    animalMaterial.dispose();
    crackMaterial.dispose();
    renderer.dispose();
  }

  // Store coordinates on each chunk mesh for a cheap visibility pass.
  const originalSyncChunkMesh = syncChunkMesh;
  function syncChunkMeshWithKeys(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs) {
    originalSyncChunkMesh(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs);
    const entry = chunks.get(chunk.cx + ',' + chunk.cz);
    if (entry) {
      if (entry.solid) entry.solid.userData.picocraftChunkKey = chunk.cx + ',' + chunk.cz;
      if (entry.water) entry.water.userData.picocraftChunkKey = chunk.cx + ',' + chunk.cz;
    }
  }

  return {
    backend: 'WebGPU',
    renderer,
    scene,
    camera,
    syncChunkMesh: syncChunkMeshWithKeys,
    removeChunk,
    setGeometryLayer: (name, positions, colors, uvs) => setDynamicLayer(name, positions, colors, uvs, actorMaterial, 20),
    setAnimalLayer,
    setLineLayer,
    setTextureFilter,
    setEffects,
    renderFrame,
    dispose
  };
}
