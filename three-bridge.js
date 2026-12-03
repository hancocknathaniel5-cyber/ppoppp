/**
 * PicoCraft 4.6.0 Three.js renderer bridge
 * Three.js r187 (MIT) is vendored in ./three/.
 *
 * The bridge deliberately reuses PicoCraft's existing WebGL2 context.
 * World simulation, chunk generation, collision, saves and networking stay
 * inside engine.js. This module only owns chunk rendering and camera lighting.
 */
import * as THREE from './three/three.module.js';

export function createThreeBridge(options = {}) {
  const { canvas, context, atlasCanvas } = options;
  if (!canvas || !context || !atlasCanvas) {
    throw new Error('Three.js bridge requires the game canvas, WebGL2 context and block atlas.');
  }
  const version = THREE.REVISION;
  if (!String(context.getParameter(context.VERSION)).includes('WebGL 2')) {
    throw new Error('Three.js renderer requires WebGL2.');
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance'
  });
  renderer.autoClear = false;
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  renderer.sortObjects = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 190);

  const atlas = new THREE.CanvasTexture(atlasCanvas);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = options.textureFilter === 'pixel'
    ? THREE.NearestFilter
    : options.textureFilter === 'smooth'
      ? THREE.LinearFilter
      : THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = options.textureFilter === 'enhanced';
  atlas.needsUpdate = true;

  const blockMaterial = new THREE.MeshStandardMaterial({
    map: atlas,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    alphaTest: 0.1
  });
  const waterMaterial = new THREE.MeshStandardMaterial({
    map: atlas,
    vertexColors: true,
    transparent: true,
    opacity: 0.66,
    roughness: 0.18,
    metalness: 0.02,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const hemisphere = new THREE.HemisphereLight(0x9ec8ff, 0x3b3328, 0.9);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.2);
  scene.add(sun);
  scene.add(sun.target);

  const chunks = new Map();
  let disposed = false;
  let lastWidth = 0;
  let lastHeight = 0;

  function makeGeometry(positions, colors, uvs) {
    if (!positions || positions.length < 9) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  function removeChunk(cx, cz) {
    const key = cx + ',' + cz;
    const entry = chunks.get(key);
    if (!entry) return;
    if (entry.solid) {
      scene.remove(entry.solid);
      entry.solid.geometry.dispose();
    }
    if (entry.water) {
      scene.remove(entry.water);
      entry.water.geometry.dispose();
    }
    chunks.delete(key);
  }

  function syncChunkMesh(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs) {
    if (disposed) return;
    const key = chunk.cx + ',' + chunk.cz;
    removeChunk(chunk.cx, chunk.cz);
    const solidGeometry = makeGeometry(positions, colors, uvs);
    const waterGeometry = makeGeometry(waterPositions, waterColors, waterUVs);
    if (!solidGeometry && !waterGeometry) return;

    const entry = { cx: chunk.cx, cz: chunk.cz, solid: null, water: null };
    if (solidGeometry) {
      entry.solid = new THREE.Mesh(solidGeometry, blockMaterial);
      entry.solid.frustumCulled = true;
      scene.add(entry.solid);
    }
    if (waterGeometry) {
      entry.water = new THREE.Mesh(waterGeometry, waterMaterial);
      entry.water.renderOrder = 10;
      entry.water.frustumCulled = true;
      scene.add(entry.water);
    }
    chunks.set(key, entry);
  }

  function setTextureFilter(mode) {
    atlas.magFilter = mode === 'pixel' ? THREE.NearestFilter : THREE.LinearFilter;
    atlas.minFilter = mode === 'pixel'
      ? THREE.NearestFilter
      : mode === 'smooth'
        ? THREE.LinearFilter
        : THREE.LinearMipmapLinearFilter;
    atlas.generateMipmaps = mode === 'enhanced';
    atlas.needsUpdate = true;
  }

  function renderFrame(frame = {}) {
    if (disposed) return;
    const width = Math.max(1, Math.floor(frame.width || canvas.width || 1));
    const height = Math.max(1, Math.floor(frame.height || canvas.height || 1));
    if (width !== lastWidth || height !== lastHeight) {
      renderer.setSize(width, height, false);
      lastWidth = width;
      lastHeight = height;
    } else {
      renderer.setViewport(0, 0, width, height);
    }
    camera.aspect = width / height;
    camera.fov = Number(frame.fov) || 70;
    camera.updateProjectionMatrix();

    const cam = frame.camPos || { x: 0, y: 0, z: 0 };
    const target = frame.targetPos || [cam.x, cam.y, cam.z - 1];
    camera.position.set(cam.x, cam.y, cam.z);
    camera.lookAt(target[0], target[1], target[2]);

    const fog = frame.fogColor || frame.skyMix || [0.34, 0.52, 0.66];
    if (!scene.fog) scene.fog = new THREE.Fog(0x5785a8, 8, 48);
    scene.fog.color.setRGB(fog[0], fog[1], fog[2]);
    scene.fog.near = Math.max(0, Number(frame.fogStart) || 0);
    scene.fog.far = Math.max(scene.fog.near + 1, Number(frame.fogEnd) || 48);

    const player = frame.playerPos || { x: 0, y: 0, z: 0 };
    const daylight = Math.max(0, Math.min(1, Number(frame.daylight) || 0));
    hemisphere.intensity = 0.48 + daylight * 0.55;
    sun.intensity = 0.08 + daylight * 1.35;
    const angle = (Number(frame.worldTime) || 0) * Math.PI * 2;
    sun.position.set(
      player.x + Math.cos(angle) * 70,
      player.y + Math.max(12, Math.sin(angle) * 85),
      player.z + 35
    );
    sun.target.position.set(player.x, player.y, player.z);

    const chunkSize = Math.max(1, Number(frame.chunkSize) || 16);
    const distance = Math.max(1, Number(frame.renderDistance) || 3);
    const maxDistance = (distance + 1.25) * chunkSize;
    for (const entry of chunks.values()) {
      const dx = (entry.cx + 0.5) * chunkSize - player.x;
      const dz = (entry.cz + 0.5) * chunkSize - player.z;
      if (dx * dx + dz * dz > maxDistance * maxDistance) {
        removeChunk(entry.cx, entry.cz);
      }
    }

    // The engine clears the shared canvas first. Reset Three.js's state cache
    // because PicoCraft's raw WebGL entity passes also use this same context.
    renderer.resetState();
    renderer.render(scene, camera);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const entry of Array.from(chunks.values())) removeChunk(entry.cx, entry.cz);
    atlas.dispose();
    blockMaterial.dispose();
    waterMaterial.dispose();
    renderer.dispose();
  }

  return {
    revision: version,
    syncChunkMesh,
    setTextureFilter,
    renderFrame,
    removeChunk,
    dispose
  };
}
