/*
 * UPDATE ID: 5.0.0-boxcraft-world-reforged — keep aligned with index.html <title> and script cache keys.
 * PicoCraft WebGPU renderer
 * Three.js r187 native NodeMaterials. This renderer is intentionally WebGPU-only.
 * No WebGL fallback is permitted.
 */
import * as THREE from './three/three.webgpu.js';
import * as CORE from './three/three.core.js';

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
    antialias: true,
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
  // Match the stable WebGPU reference pipeline: filmic output keeps the sun
  // bright while retaining detail in textured blocks and cloud highlights.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.setClearColor(0x56aaf5, 1);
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
  if (!device || !device.limits) {
    renderer.dispose();
    throw new Error('Three.js initialized without exposing its WebGPU device limits.');
  }
  const deviceInfo = {
    backend: 'WebGPU',
    maxTextureDimension2D: Number(device.limits.maxTextureDimension2D) || 0,
    maxBufferSize: Number(device.limits.maxBufferSize) || 0,
    maxStorageBufferBindingSize: Number(device.limits.maxStorageBufferBindingSize) || 0,
    features: device.features ? Array.from(device.features) : []
  };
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
  scene.background = new THREE.Color(0x56aaf5);
  const fog = new CORE.Fog(0x56aaf5, 8, 48);
  scene.fog = fog;

  // A lightweight field of smooth, high-altitude cumulus clouds. Each cloud is
  // a small group of overlapping spheres rather than block voxels.
  const cloudRoot = new THREE.Group();
  scene.add(cloudRoot);
  const cloudSphereGeometry = new CORE.SphereGeometry(1, 18, 12);
  const cloudTopMaterial = new THREE.MeshStandardNodeMaterial({
    color: 0xf6f9ff, roughness: 1, metalness: 0, fog: false
  });
  const cloudUnderMaterial = new THREE.MeshStandardNodeMaterial({
    color: 0xc5d4e5, roughness: 1, metalness: 0, fog: false
  });
  let cloudRegionKey = '';
  function cloudNoise(x, z, salt = 0) {
    let n = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 2246822519);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function rebuildCloudField(playerPos) {
    const gx = Math.floor((Number(playerPos.x) || 0) / 112);
    const gz = Math.floor((Number(playerPos.z) || 0) / 112);
    const regionKey = gx + ',' + gz;
    if (regionKey === cloudRegionKey) return;
    cloudRegionKey = regionKey;
    cloudRoot.clear();
    for (let cz = gz - 2; cz <= gz + 2; cz++) {
      for (let cx = gx - 2; cx <= gx + 2; cx++) {
        const roll = cloudNoise(cx, cz, 0x6a11);
        if (roll < 0.24) continue;
        const cloud = new THREE.Group();
        const phase = cloudNoise(cx, cz, 0x6a12) * Math.PI * 2;
        cloud.position.set(
          (cx + 0.5) * 112 + (cloudNoise(cx, cz, 0x6a13) - 0.5) * 48,
          68 + cloudNoise(cx, cz, 0x6a14) * 8,
          (cz + 0.5) * 112 + (cloudNoise(cx, cz, 0x6a15) - 0.5) * 48
        );
        cloud.userData.baseX = cloud.position.x;
        cloud.userData.baseZ = cloud.position.z;
        cloud.userData.phase = phase;
        const puffs = [
          [0,0,0,7.8,2.4,4.9], [-5,-0.25,0.1,5.2,2.1,4.0],
          [4.5,-0.18,0.2,5.7,2.5,4.5], [0.8,1.0,-0.8,4.7,2.7,3.9],
          [-1.4,-0.58,2.5,4.8,1.8,3.2], [6.8,-0.65,-1.7,3.4,1.6,2.8]
        ];
        for (let p = 0; p < puffs.length; p++) {
          const spec = puffs[p];
          const mesh = new THREE.Mesh(cloudSphereGeometry, p === 4 ? cloudUnderMaterial : cloudTopMaterial);
          const scale = 0.78 + cloudNoise(cx + p, cz - p, 0x6a20) * 0.42;
          mesh.position.set(spec[0] * scale, spec[1] * scale, spec[2] * scale);
          mesh.scale.set(spec[3] * scale, spec[4] * scale, spec[5] * scale);
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          cloud.add(mesh);
        }
        cloudRoot.add(cloud);
      }
    }
  }
  const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 420);
  scene.add(camera);

  // Soft sky fill plus a moving directional sun gives blocks proper face
  // lighting while the sun shadow map creates visible cast shadows.
  const skyFill = new THREE.HemisphereLight(0xf2faff, 0x75634d, 1.42);
  scene.add(skyFill);
  const sunLight = new THREE.DirectionalLight(0xfff9ed, 3.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 0.5;
  sunLight.shadow.camera.far = 115;
  // Keep the shadow camera close to the player so its 2048px map has
  // enough texel density for crisp voxel edges.
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 28;
  sunLight.shadow.camera.bottom = -28;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.02;
  sunLight.shadow.radius = 2;
  scene.add(sunLight);
  scene.add(sunLight.target);
  const moonLight = new THREE.DirectionalLight(0x9bb8ef, 0.18);
  moonLight.castShadow = false;
  scene.add(moonLight);
  scene.add(moonLight.target);

  // A fixed pool of nearby point lights gives torches, lanterns and bright
  // utility blocks real local illumination. The strict cap avoids unbounded
  // light/shader cost on phones and integrated GPUs; point lights cast no shadows.
  // A modestly larger nearest-light pool improves torch coverage without unbounded GPU cost.
  const MAX_LOCAL_LIGHTS = 10;
  const localLightPool = [];
  for (let i = 0; i < MAX_LOCAL_LIGHTS; i++) {
    const light = new THREE.PointLight(0xffb45c, 0, 12, 2);
    light.castShadow = false;
    light.visible = false;
    scene.add(light);
    localLightPool.push(light);
  }

  // A small emissive-looking disc gives the daylight source a visible position
  // in the sky. The directional light remains the source of terrain lighting.
  const sunOrb = new THREE.Mesh(
    new CORE.SphereGeometry(9.0, 24, 16),
    new THREE.MeshBasicNodeMaterial({ color: 0xffffff, toneMapped: false, fog: false })
  );
  sunOrb.frustumCulled = false;
  sunOrb.castShadow = false;
  sunOrb.receiveShadow = false;
  scene.add(sunOrb);
  const moonOrb = new THREE.Mesh(
    new CORE.SphereGeometry(5.2, 20, 14),
    new THREE.MeshBasicNodeMaterial({ color: 0xcbdcff, toneMapped: false, fog: false })
  );
  moonOrb.frustumCulled = false;
  moonOrb.castShadow = false;
  moonOrb.receiveShadow = false;
  scene.add(moonOrb);

  const atlas = new CORE.CanvasTexture(atlasCanvas);
  atlas.colorSpace = THREE.SRGBColorSpace;

  // Make a transparent glow-only atlas from the same 16x16 ore pixels. The
  // mineral palette test keeps the surrounding stone dark, so only ore seams
  // receive the additive emissive pass.
  const oreGlowAtlasCanvas = document.createElement('canvas');
  oreGlowAtlasCanvas.width = atlasCanvas.width;
  oreGlowAtlasCanvas.height = atlasCanvas.height;
  const oreGlowContext = oreGlowAtlasCanvas.getContext('2d', { willReadFrequently: true });
  const oreGlowPalettes = {
    8:  { colors:['#20272d','#35414a','#11171d'], glow:[115,143,174] },
    13: { colors:['#a96543','#e4a77b','#75432f'], glow:[255,166,116] },
    14: { colors:['#d99b18','#ffe36b','#9e6810'], glow:[255,218,103] },
    15: { colors:['#19aeb9','#b1fff6','#08717f'], glow:[110,255,248] },
    16: { colors:['#b65b32','#f5a36d','#73391f'], glow:[255,151,98] },
    79: { colors:['#161e28','#283747','#0d131b'], glow:[115,143,174] },
    80: { colors:['#945b43','#d99b79','#673c32'], glow:[255,169,130] },
    81: { colors:['#c28b20','#ffe16a','#805a12'], glow:[255,218,103] },
    82: { colors:['#118eaa','#a6faff','#075c76'], glow:[110,250,255] },
    83: { colors:['#a94e2e','#e98e5d','#6e3327'], glow:[255,151,98] },
    84: { colors:['#4da9d8','#c1f1ff','#28658d'], glow:[143,225,255] },
    85: { colors:['#38b9e8','#c1f6ff','#236c9d'], glow:[116,231,255] },
    86: { colors:['#8050b7','#d4aaff','#38235f'], glow:[205,151,255] }
  };
  const oreHexToRgb = hex => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
  let oreGlowAtlas = null;
  function rebuildOreGlowAtlas() {
    if (!oreGlowContext) return;
    oreGlowContext.clearRect(0,0,oreGlowAtlasCanvas.width,oreGlowAtlasCanvas.height);
    const sourceContext = atlasCanvas.getContext('2d', { willReadFrequently: true });
    if (!sourceContext) return;
    for (const [rawId, info] of Object.entries(oreGlowPalettes)) {
      const id = Number(rawId), col = (id - 1) % 8, row = Math.floor((id - 1) / 8);
      const source = sourceContext.getImageData(col * 32 + 8, row * 32 + 8, 16, 16);
      const target = oreGlowContext.createImageData(32,32);
      const palette = info.colors.map(oreHexToRgb);
      for (let py = 0; py < 32; py++) {
        const sy = Math.max(0, Math.min(15, py - 8));
        for (let px = 0; px < 32; px++) {
          const sx = Math.max(0, Math.min(15, px - 8));
          const src = (sy * 16 + sx) * 4;
          const r=source.data[src],g=source.data[src+1],b=source.data[src+2];
          let nearest=Infinity;
          for (const c of palette) {
            const dr=r-c[0],dg=g-c[1],db=b-c[2];
            nearest=Math.min(nearest,dr*dr+dg*dg+db*db);
          }
          if (nearest > 38 * 38 || source.data[src+3] < 180) continue;
          const dst=(py*32+px)*4;
          target.data[dst]=info.glow[0];
          target.data[dst+1]=info.glow[1];
          target.data[dst+2]=info.glow[2];
          target.data[dst+3]=nearest < 17*17 ? 178 : 130;
        }
      }
      oreGlowContext.putImageData(target,col*32,row*32);
    }
    if (oreGlowAtlas) oreGlowAtlas.needsUpdate = true;
  }
  rebuildOreGlowAtlas();
  oreGlowAtlas = new CORE.CanvasTexture(oreGlowAtlasCanvas);
  oreGlowAtlas.colorSpace = THREE.SRGBColorSpace;
  oreGlowAtlas.magFilter = THREE.NearestFilter;
  oreGlowAtlas.minFilter = THREE.NearestFilter;
  oreGlowAtlas.generateMipmaps = false;
  // Block textures are pixel art: keep texels crisp at every distance.
  // Linear filtering and mipmapped anisotropy made the 16x16 atlas look soft.
  atlas.magFilter = THREE.NearestFilter;
  atlas.minFilter = THREE.NearestFilter;
  atlas.generateMipmaps = false;
  atlas.anisotropy = 1;
  atlas.needsUpdate = true;

  const animalAtlas = new CORE.CanvasTexture(animalAtlasCanvas);
  animalAtlas.colorSpace = THREE.SRGBColorSpace;
  animalAtlas.magFilter = THREE.NearestFilter;
  animalAtlas.minFilter = THREE.NearestFilter;
  animalAtlas.generateMipmaps = false;
  animalAtlas.needsUpdate = true;

  // Terrain uses Three.js' native NodeMaterial texture/vertex-colour path.
  // This avoids a hand-built fragment-colour shader and lets the WebGPU
  // lighting model handle sunlight and shadows exactly once.
  const solidMaterial = new THREE.MeshStandardNodeMaterial({
    map: atlas,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.01,
    alphaTest: 0.18
  });

  // Native Three.js Phong material gives the blue water a real specular
  // highlight from the moving sun without a hand-written fragment shader.
  const waterMaterial = new THREE.MeshPhongNodeMaterial({
    color: 0x2d7eb8,
    specular: 0xbdeaff,
    shininess: 92,
    transparent: true,
    opacity: 0.60,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexColors: true
  });

  const oreGlowMaterial = new THREE.MeshBasicNodeMaterial({
    map: oreGlowAtlas,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    alphaTest: 0.025,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  const glassMaterial = new THREE.MeshStandardNodeMaterial({
    map: atlas,
    color: 0xbcecf5,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.06,
    metalness: 0.02
  });
  const actorMaterial = new THREE.MeshBasicNodeMaterial({ vertexColors: true });
  const itemDropMaterial = new THREE.MeshBasicNodeMaterial({
    map: atlas, vertexColors: true, side: THREE.DoubleSide,
    alphaTest: 0.18, toneMapped: false
  });

  // Camera-attached first-person view model: both arms and both held items are
  // true WebGPU meshes using the same atlas as the world blocks.
  const viewModelRoot = new THREE.Group();
  camera.add(viewModelRoot);
  const heldSkinMaterial = new THREE.MeshStandardNodeMaterial({ color:0xc58d68, roughness:0.92 });
  const heldSleeveMaterial = new THREE.MeshStandardNodeMaterial({ color:0x315477, roughness:0.95 });
  const heldDarkMaterial = new THREE.MeshStandardNodeMaterial({ color:0x493323, roughness:0.88 });
  const heldMaterials = new Map();
  const toolVariantMaterials = new Map();
  let blockbenchToolModels = null;
  let blockbenchPlayerRig = null;
  try {
    const modelResponse = await fetch(new URL('./assets/models/blockbench-tools.json', import.meta.url));
    if (modelResponse.ok) {
      const modelData = await modelResponse.json();
      blockbenchToolModels = modelData && modelData.models ? modelData.models : null;
    }
    const rigResponse = await fetch(new URL('./assets/models/player-rig.json', import.meta.url));
    if (rigResponse.ok) blockbenchPlayerRig = await rigResponse.json();
  } catch (error) {
    console.warn('PicoCraft Blockbench tool models could not be loaded; using fallback view models.', error);
  }
  function blockbenchToolMaterial(id, kind, elementIndex, materialOverride = '') {
    const woodPart = kind === 'sword' ? elementIndex < 2 :
      kind === 'pickaxe' || kind === 'axe' ? elementIndex === 0 :
      kind === 'shovel' ? elementIndex < 4 : false;
    if (woodPart) return heldDarkMaterial;
    let variant = ['wood','stone','iron','gold','diamond','emerald'].includes(String(materialOverride).toLowerCase()) ? String(materialOverride).toLowerCase() : 'wood';
    if ([145,146,147,148,149].includes(id)) variant = 'diamond';
    if (variant === 'wood' && ((id >= 20 && id <= 21) || (id >= 26 && id <= 27) || (id >= 59 && id <= 60) || (id >= 62 && id <= 63))) {
      variant = id === 20 || id === 26 || id === 59 || id === 62 ? 'stone' : 'iron';
    }
    const colors = {
      wood: 0x9a6a37, stone: 0x777d82, iron: 0xc5cbd1,
      gold: 0xf2c230, diamond: 0x42d8c8, emerald: 0x23c87c
    };
    const key = variant;
    if (!toolVariantMaterials.has(key)) {
      toolVariantMaterials.set(key, new THREE.MeshStandardNodeMaterial({
        color: colors[variant], roughness: variant === 'iron' ? 0.34 : 0.78,
        metalness: variant === 'iron' || variant === 'gold' ? 0.42 : 0.04
      }));
    }
    return toolVariantMaterials.get(key);
  }
  function buildBlockbenchTool(kind, id, parent, materialOverride = '') {
    const definition = blockbenchToolModels && blockbenchToolModels[kind];
    if (!definition || !definition.length) return false;
    for (let index = 0; index < definition.length; index++) {
      const part = definition[index];
      const from = part.from, to = part.to, origin = part.origin || [0,0,0];
      const size = [(to[0]-from[0])/16, (to[1]-from[1])/16, (to[2]-from[2])/16];
      const center = [(from[0]+to[0])/32, (from[1]+to[1])/32, (from[2]+to[2])/32];
      const pivot = new THREE.Group();
      pivot.position.set(origin[0]/16, origin[1]/16, origin[2]/16);
      const rotation = part.rotation || [0,0,0];
      pivot.rotation.set(rotation[0]*Math.PI/180, rotation[1]*Math.PI/180, rotation[2]*Math.PI/180);
      const geometry = new THREE.BoxGeometry(Math.max(.012,size[0]), Math.max(.012,size[1]), Math.max(.012,size[2]));
      const mesh = new THREE.Mesh(geometry, blockbenchToolMaterial(id, kind, index, materialOverride));
      mesh.position.set(center[0]-origin[0]/16, center[1]-origin[1]/16, center[2]-origin[2]/16);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      pivot.add(mesh);
      parent.add(pivot);
    }
    parent.position.set(0, kind === 'sword' ? -.12 : -.48, 0);
    parent.userData.blockbenchTool = kind;
    return true;
  }
  function heldTileUV(id) {
    const tile=Math.max(0,Math.min(254,Number(id)-1));
    const col=tile%8,row=Math.floor(tile/8);
    const u0=(col*32+8.5)/256,u1=(col*32+23.5)/256;
    const v0=1-(row*32+23.5)/1024,v1=1-(row*32+8.5)/1024;
    return {u0,u1,v0,v1};
  }
  function heldMaterialFor(id) {
    const key=Math.max(1,Math.min(255,Number(id)||1));
    if(heldMaterials.has(key))return heldMaterials.get(key);
    const material=new THREE.MeshStandardNodeMaterial({map:atlas,roughness:0.82,metalness:0.01});
    heldMaterials.set(key,material);
    return material;
  }
  function makeHeldBox(id,size,position,parent,rotation=[0,0,0],material=null) {
    const geometry=new THREE.BoxGeometry(size[0],size[1],size[2]);
    if(id>0){
      const uv=geometry.getAttribute('uv'),tile=heldTileUV(id);
      for(let n=0;n<uv.count;n++){
        const u=uv.getX(n),v=uv.getY(n);
        uv.setXY(n,tile.u0+(tile.u1-tile.u0)*u,tile.v0+(tile.v1-tile.v0)*v);
      }
      uv.needsUpdate=true;
    }
    const mesh=new THREE.Mesh(geometry,material || (id>0?heldMaterialFor(id):heldDarkMaterial));
    mesh.position.set(position[0],position[1],position[2]);
    mesh.rotation.set(rotation[0],rotation[1],rotation[2]);
    mesh.castShadow=false;mesh.receiveShadow=false;
    parent.add(mesh);return mesh;
  }
  function makeHeldHand(side) {
    const arm=new THREE.Group(),sign=side==='left'?-1:1;
    viewModelRoot.add(arm);
    makeHeldBox(0,[.19,.42,.20],[sign*.39,-.43,-.32],arm,[0,0,sign*-.10],heldSleeveMaterial);
    makeHeldBox(0,[.18,.16,.18],[sign*.39,-.20,-.43],arm,[0,0,0],heldSkinMaterial);
    return arm;
  }
  const playerSkinTexture = new THREE.TextureLoader().load(new URL('./assets/models/player-skin.svg', import.meta.url).href);
  playerSkinTexture.magFilter = THREE.NearestFilter;
  playerSkinTexture.minFilter = THREE.NearestFilter;
  playerSkinTexture.colorSpace = THREE.SRGBColorSpace;
  const playerActorLayers = new Map();
  function makePlayerPart(parent, bounds, pivotUnits, material, faceUV = null) {
    const pivot = new THREE.Group();
    pivot.position.set(pivotUnits[0]/19, pivotUnits[1]/19, pivotUnits[2]/19);
    const size = [(bounds[3]-bounds[0])/19,(bounds[4]-bounds[1])/19,(bounds[5]-bounds[2])/19];
    const center = [(bounds[0]+bounds[3])/38,(bounds[1]+bounds[4])/38,(bounds[2]+bounds[5])/38];
    const geometry = new THREE.BoxGeometry(...size);
    if (faceUV) {
      const uv = geometry.getAttribute('uv');
      const faceOrder = ['east','west','up','down','south','north'];
      for (let faceIndex=0; faceIndex<6; faceIndex++) {
        const rect = faceUV[faceOrder[faceIndex]];
        if (!rect) continue;
        const [u0,v0,u1,v1] = rect;
        for (let vertex=0; vertex<6; vertex++) {
          const index=faceIndex*6+vertex, u=uv.getX(index), v=uv.getY(index);
          uv.setXY(index,(u0+u*(u1-u0))/64,1-(v0+(1-v)*(v1-v0))/64);
        }
      }
      uv.needsUpdate=true;
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(center[0]-pivotUnits[0]/19,center[1]-pivotUnits[1]/19,center[2]-pivotUnits[2]/19);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    parent.add(pivot);
    return pivot;
  }

  // Attach small details to an existing animated pivot in Blockbench units.
  function addPlayerBoxToPivot(parent, bounds, parentPivotUnits, material) {
    const size = [(bounds[3]-bounds[0])/19,(bounds[4]-bounds[1])/19,(bounds[5]-bounds[2])/19];
    const center = [(bounds[0]+bounds[3])/38,(bounds[1]+bounds[4])/38,(bounds[2]+bounds[5])/38];
    const mesh = new THREE.Mesh(new CORE.BoxGeometry(...size), material);
    mesh.position.set(center[0]-parentPivotUnits[0]/19,center[1]-parentPivotUnits[1]/19,center[2]-parentPivotUnits[2]/19);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function createBlockbenchPlayerActor(actor) {
    const group = new THREE.Group();
    const materialColor = (value, fallback) => Array.isArray(value)
      ? new THREE.Color(Number(value[0])||0, Number(value[1])||0, Number(value[2])||0)
      : (value || fallback);
    const palette = {
      classic:{skin:0xd19a73,shirt:0x3479b7,pants:0x303d57,hair:0x34251b},
      forest:{skin:0xb0805a,shirt:0x3b7040,pants:0x2e402f,hair:0x2a2119},
      ember:{skin:0xd7a17c,shirt:0xa93b30,pants:0x4d302a,hair:0x382016},
      ocean:{skin:0xc39c7c,shirt:0x3165a2,pants:0x293d63,hair:0x202c42},
      violet:{skin:0xc4a8c8,shirt:0x6b469b,pants:0x3d3157,hair:0x2e2039},
      monochrome:{skin:0xb8b8b8,shirt:0x55595e,pants:0x35383c,hair:0x202124}
    };
    const selected = palette[String(actor.skin||'classic')] || palette.classic;
    const skin = new THREE.MeshStandardNodeMaterial({map:playerSkinTexture,color:materialColor(actor.skinColor,selected.skin),roughness:.98,metalness:0,emissive:0x000000,emissiveIntensity:0});
    const shirt = new THREE.MeshStandardNodeMaterial({map:playerSkinTexture,color:materialColor(actor.shirtColor,selected.shirt),roughness:.98,metalness:0,emissive:0x000000,emissiveIntensity:0});
    const pants = new THREE.MeshStandardNodeMaterial({map:playerSkinTexture,color:materialColor(actor.pantsColor,selected.pants),roughness:.98,metalness:0,emissive:0x000000,emissiveIntensity:0});
    const hair = new THREE.MeshStandardNodeMaterial({color:selected.hair,roughness:.98});
    const detail = new THREE.MeshStandardNodeMaterial({color:0x25201d,roughness:.9});
    const parts = blockbenchPlayerRig && Array.isArray(blockbenchPlayerRig.parts) ? blockbenchPlayerRig.parts : [];
    const getPart = name => parts.find(part=>part.name===name);
    const addPart = (name, fallbackBounds, fallbackPivot, material) => {
      const part=getPart(name);
      return part
        ? makePlayerPart(group,[...part.from,...part.to],part.pivot,material,part.faces)
        : makePlayerPart(group,fallbackBounds,fallbackPivot,material);
    };
    const rig = {
      leftLeg:addPart('right_leg',[-2,0,-5,3,14,0],[0,14,-4],pants),
      rightLeg:addPart('left_leg',[-2,0,0,3,14,5],[0,14,2],pants),
      torso:addPart('torso',[-2,14,-5,3,28,5],[0,14,-4],shirt),
      leftArm:addPart('right_arm',[-2,14,-10,3,28,-5],[0,28,-9],shirt),
      rightArm:addPart('left_arm',[-2,14,5,3,28,10],[0,28,6],shirt),
      head:addPart('head',[-5,28,-5,6,38,5],[0,28,-4],skin)
    };
    addPlayerBoxToPivot(rig.head,[-5,37,-5,6,39,5],[0,28,-4],hair);
    const attachHeldItem = (arm, itemId, materialName, isBlock) => {
      const id=Number(itemId)||0;
      if (!id) return;
      const heldRoot=new THREE.Group();
      const itemModel=buildHeldItem(id,heldRoot,materialName,!!isBlock);
      if (itemModel) {
        const isTool = (id>=19&&id<=21)||(id>=25&&id<=27)||(id>=58&&id<=63)||(id>=146&&id<=149);
        // Match the Blockbench grip offset for tools, and anchor other
        // inventory models lower in the palm instead of near the shoulder.
        if (isTool) itemModel.position.set(0,0,0);
        heldRoot.position.set(0,(isTool?-.10:-.62)-14/19,.08);
        heldRoot.scale.setScalar(19/16);
        heldRoot.rotation.set(.18,0,-.18);
        arm.add(heldRoot);
      }
    };
    attachHeldItem(rig.rightArm,actor.held,actor.mainMaterial,actor.mainIsBlock);
    attachHeldItem(rig.leftArm,actor.offhand,actor.offhandMaterial,actor.offhandIsBlock);
    const bootMaterial = new THREE.MeshStandardNodeMaterial({color:0x28231f,roughness:.98});
    addPlayerBoxToPivot(rig.leftLeg,[-2,0,-5,3,3,0],[0,14,-4],bootMaterial);
    addPlayerBoxToPivot(rig.rightLeg,[-2,0,0,3,3,5],[0,14,2],bootMaterial);
    group.userData.rig=rig;
    group.userData.materials=[skin,shirt,pants,hair,detail,bootMaterial];
    group.userData.skinKey=String(actor.skin||'classic');
    return group;
  }
  function setPlayerActorLayer(layerName, actors = []) {
    const current = playerActorLayers.get(layerName) || new Map();
    const active = new Set();
    for (const actor of actors) {
      const key = String(actor.id);
      active.add(key);
      let group = current.get(key);
      const skinKey = String(actor.skin||'classic');
      const modelKey = [skinKey,JSON.stringify(actor.skinColor||null),JSON.stringify(actor.shirtColor||null),actor.held||0,actor.offhand||0,actor.mainMaterial||'',actor.offhandMaterial||''].join('|');
      if (!group || group.userData.modelKey !== modelKey) {
        if (group) {
          scene.remove(group);
          group.traverse(object=>{if(object.geometry)object.geometry.dispose();});
          for (const material of group.userData.materials||[]) material.dispose();
        }
        group = createBlockbenchPlayerActor(actor);
        group.userData.modelKey=modelKey;
        current.set(key,group);
        scene.add(group);
      }
      const crouch=Math.max(0,Math.min(1,Number(actor.crouch)||0));
      const jump=Math.max(-1,Math.min(1,Number(actor.jump)||0));
      group.position.set(Number(actor.x)||0,(Number(actor.y)||0)+(Number(actor.bob)||0),Number(actor.z)||0);
      group.rotation.y=(Number(actor.yaw)||0)+Math.PI/2;
      group.scale.set(1,1-crouch*.10,1);
      const rig=group.userData.rig;
      const stride=Number(actor.stride)||0, armSwing=Number(actor.armSwing)||0;
      const bodyLean=Number(actor.bodyLean)||0;
      const actionSwing=Number(actor.actionSwing)||0;
      // The Blockbench rig faces local +X; arms and legs are separated along
      // local Z. Forward/backward limb swing is therefore a rotation around Z.
      // Hips and shoulders are the pivots, not the feet and hands.
      const animNow=performance.now();
      const lastAnim=Number(group.userData.lastAnimUpdate)||0;
      const animDt=lastAnim?Math.max(0,Math.min(.05,(animNow-lastAnim)*.001)):1;
      const animBlend=lastAnim?1-Math.exp(-animDt*18):1;
      const setPivotRotation=(limb,target)=>{
        limb.rotation.z += (target-limb.rotation.z)*animBlend;
        limb.rotation.x *= 1-animBlend;
        limb.rotation.y *= 1-animBlend;
      };
      // Opposing legs and arms form a compact, natural walk cycle. The torso
      // and head counter-rotate slightly to keep the upper body composed.
      setPivotRotation(rig.leftLeg, stride + jump*.06);
      setPivotRotation(rig.rightLeg, -stride + jump*.06);
      setPivotRotation(rig.leftArm, armSwing + actionSwing*.12);
      setPivotRotation(rig.rightArm, -armSwing + actionSwing*.48);
      setPivotRotation(rig.torso, bodyLean + jump*.018);
      setPivotRotation(rig.head, -bodyLean*.24 - jump*.025);
      // A tiny idle breath keeps a stationary avatar from looking frozen.
      rig.torso.scale.y=1 + Math.sin(animNow*.0022)*.006;
      group.userData.lastAnimUpdate=animNow;
    }
    for (const [key,group] of current) if (!active.has(key)) {
      scene.remove(group);
      group.traverse(object=>{if(object.geometry)object.geometry.dispose();});
      for (const material of group.userData.materials||[]) material.dispose();
      current.delete(key);
    }
    playerActorLayers.set(layerName,current);
  }
  const mainHand=makeHeldHand('right');
  const offHand=makeHeldHand('left');
  let mainHeldGroup=null,offHeldGroup=null;
  function clearHeldGroup(group) {
    if(!group)return;
    group.traverse(object=>{if(object.geometry)object.geometry.dispose();});
    if(group.parent)group.parent.remove(group);
  }
  function buildHeldItem(id,parent,materialOverride = '',isBlock = false) {
    if(!id)return null;
    const group=new THREE.Group();parent.add(group);
    const tool=(id>=19&&id<=21)||(id>=25&&id<=27)||(id>=58&&id<=63)||(id>=146&&id<=149);
    const sword=(id>=25&&id<=27)||id===147,pick=(id>=19&&id<=21)||id===146,axe=(id>=58&&id<=60)||id===148,shovel=(id>=61&&id<=63)||id===149;
    const bucket=id===134||id===135,food=[22,23,24,38,39,40].includes(id);
    if(bucket){
      makeHeldBox(103,[.20,.025,.13],[0,-.06,0],group);
      makeHeldBox(103,[.025,.22,.025],[-.085,-.16,0],group);
      makeHeldBox(103,[.025,.22,.025],[.085,-.16,0],group);
      makeHeldBox(id===135?64:103,[.15,.16,.035],[0,-.15,-.012],group);
      makeHeldBox(103,[.20,.025,.13],[0,-.27,0],group);
      return group;
    }
    if(tool){
      const kind = sword ? 'sword' : pick ? 'pickaxe' : axe ? 'axe' : 'shovel';
      if (!buildBlockbenchTool(kind, id, group, materialOverride)) {
        makeHeldBox(18,[.045,.43,.045],[0,-.13,0],group,[0,0,-.62]);
        if(sword) {
          makeHeldBox(id,[.085,.34,.055],[0,.17,-.015],group,[0,0,-.18]);
          makeHeldBox(18,[.22,.045,.07],[0,-.015,0],group);
          makeHeldBox(18,[.07,.08,.07],[0,-.20,0],group);
        } else if(pick) {
          makeHeldBox(id,[.34,.075,.09],[0,.20,0],group,[0,0,-.05]);
          makeHeldBox(id,[.07,.11,.08],[-.12,.18,0],group);
          makeHeldBox(id,[.07,.11,.08],[.12,.18,0],group);
        } else if(axe) {
          makeHeldBox(id,[.16,.22,.10],[.10,.13,0],group,[0,0,-.14]);
          makeHeldBox(id,[.13,.14,.10],[.045,.19,0],group);
        } else if(shovel) {
          makeHeldBox(id,[.15,.19,.085],[0,.20,0],group);
        }
      }
      return group;
    }
    if(food){
      // Food is a small shaped cut rather than a full cube.
      makeHeldBox(id,[.24,.15,.10],[0,.03,0],group,[0,0,-.22]);
      makeHeldBox(id,[.08,.035,.035],[.04,.08,.045],group,[0,0,-.18]);
      return group;
    }
    if(id===18){
      // A slim bark-textured shaft with two tiny natural knots; this reads as
      // a crafting stick instead of a featureless brown rectangular block.
      makeHeldBox(18,[.032,.36,.032],[0,-.015,0],group,[0,0,-.34]);
      makeHeldBox(18,[.046,.045,.038],[.012,.075,0],group,[0,0,-.34]);
      makeHeldBox(18,[.042,.035,.036],[-.010,-.105,0],group,[0,0,-.34]);
      return group;
    }
    if(id===35||id===36||id===37){
      // Ingots have a low, bevelled bar silhouette with a raised centre.
      makeHeldBox(id,[.28,.075,.16],[0,-.035,0],group,[0,0,-.12]);
      makeHeldBox(id,[.22,.045,.125],[0,.018,0],group,[0,0,-.12]);
      return group;
    }
    if(id===145||id===69){
      const gemGeometry=new CORE.OctahedronGeometry(id===145?.15:.145,0);
      const gemMaterial=blockbenchToolMaterial(id,'gem',0,id===145?'diamond':'emerald');
      const gem=new THREE.Mesh(gemGeometry,gemMaterial);
      gem.rotation.set(.18,.28,Math.PI/4);
      gem.position.y=-.015;
      gem.castShadow=false;gem.receiveShadow=false;
      group.add(gem);
      return group;
    }
    if(id===41){
      makeHeldBox(id,[.22,.12,.19],[0,.015,0],group);
      makeHeldBox(id,[.16,.09,.16],[0,.105,0],group);
      return group;
    }
    if(id===42){
      makeHeldBox(id,[.23,.25,.11],[0,0,0],group);
      makeHeldBox(id,[.09,.12,.12],[0,.04,-.015],group);
      return group;
    }
    if(id===43||id===44){
      makeHeldBox(id,[.10,.23,.11],[-.07,0,0],group);
      makeHeldBox(id,[.10,.23,.11],[.07,0,0],group);
      if(id===44) makeHeldBox(id,[.22,.07,.15],[0,-.105,-.02],group);
      return group;
    }
    if(id===12){
      // Compact angled torch held low on the right, clear of the crosshair.
      // Its flame is intentionally tiny because the atlas torch tile is busy.
      makeHeldBox(18,[.035,.235,.035],[0,-.105,0],group,[0,0,-.16]);
      makeHeldBox(12,[.043,.065,.043],[.008,.035,-.006],group,[0,0,.10]);
      group.scale.setScalar(0.78);
      return group;
    }
    if(id===102||id===124){
      makeHeldBox(18,[.045,.30,.045],[0,-.12,0],group);
      makeHeldBox(id,[id===102?.16:.11,id===102?.16:.12,id===102?.16:.11],[0,.07,0],group);
      return group;
    }
    if(isBlock){
      // Solid placeable blocks are held as textured cubes.
      makeHeldBox(id,[.26,.26,.26],[0,0,0],group,[.30,.55,0]);
    } else {
      // Inventory-only items are thin textured models, not generic cubes.
      makeHeldBox(id,[.19,.25,.045],[0,0,0],group,[.22,.48,0]);
      makeHeldBox(id,[.12,.045,.018],[0,-.105,.016],group,[.22,.48,0]);
    }
    return group;
  }
  function updateViewModel(frame) {
    const held=frame.heldItems||{};
    viewModelRoot.visible=held.firstPerson!==false;
    if(!viewModelRoot.visible)return;
    const mainId=Number(held.mainId)||0,offId=Number(held.offhandId)||0;
    // The left arm is part of the offhand and should not appear when empty.
    offHand.visible = offId > 0;
        const mainMaterial=String(held.mainMaterial||'').toLowerCase();
    const offMaterial=String(held.offhandMaterial||'').toLowerCase();
    if(mainHeldGroup && (mainHeldGroup.userData.itemId!==mainId || mainHeldGroup.userData.materialKey!==mainMaterial)){clearHeldGroup(mainHeldGroup);mainHeldGroup=null;}
    if(offHeldGroup && (offHeldGroup.userData.itemId!==offId || offHeldGroup.userData.materialKey!==offMaterial)){clearHeldGroup(offHeldGroup);offHeldGroup=null;}
    if(mainId&&!mainHeldGroup){mainHeldGroup=buildHeldItem(mainId,mainHand,mainMaterial,!!held.mainIsBlock);mainHeldGroup.userData.itemId=mainId;mainHeldGroup.userData.materialKey=mainMaterial;}
    if(offId&&!offHeldGroup){offHeldGroup=buildHeldItem(offId,offHand,offMaterial,!!held.offhandIsBlock);offHeldGroup.userData.itemId=offId;offHeldGroup.userData.materialKey=offMaterial;}
    if(!mainId&&mainHeldGroup){clearHeldGroup(mainHeldGroup);mainHeldGroup=null;}
    if(!offId&&offHeldGroup){clearHeldGroup(offHeldGroup);offHeldGroup=null;}
    const action=String(held.action||'idle'),progress=Math.max(0,Math.min(1,Number(held.actionProgress)||0));
    const t=Number(frame.shaderTime)||0,idle=Math.sin(t*2.5)*.012;
    const walkBlend=Math.max(0,Math.min(1,Number(held.walkBlend)||0));
    const walkPhase=Number(held.walkPhase)||0;
    const sprint=Math.max(0,Math.min(1,Number(held.sprint)||0));
    const jump=Math.max(-1,Math.min(1,Number(held.jump)||0));
    const crouch=Math.max(0,Math.min(1,Number(held.crouch)||0));
    const gaitSide=Math.sin(walkPhase)*walkBlend;
    const gaitBounce=Math.abs(Math.sin(walkPhase*2))*walkBlend;
    // Small camera-relative movement keeps first-person arms connected to the
    // player's footsteps without making the view wobble excessively.
    viewModelRoot.position.set(gaitSide*.012,idle+gaitBounce*(.012+sprint*.008)+Math.max(0,jump)*.012-crouch*.012,0);
    viewModelRoot.rotation.set(-jump*.018,0,-gaitSide*.018);
    const eat=action==='eat'?progress:0;
    const swing=action==='mine'?Math.sin(t*18)*.34:action==='place'?Math.sin(t*15)*.27:action==='attack'?Math.sin(progress*Math.PI)*.72:0;
    mainHand.position.set(0,0,0);
    mainHand.rotation.set(-eat*.45-swing-jump*.025,0,-eat*.25+swing*.55+gaitSide*.025);
    offHand.rotation.set(-eat*.08-jump*.018,0,-gaitSide*.018);
    if(mainHeldGroup){
      mainHeldGroup.position.set(.44,-.23+idle-eat*.13-swing*.13,-.48+eat*.18);
      mainHeldGroup.rotation.set(.16+eat*.55,0,-.35+eat*.65+swing);
    }
    if(offHeldGroup){
      offHeldGroup.position.set(-.39,-.18+idle,-.52);
      offHeldGroup.rotation.set(.12,0,.28);
    }
  }

  const animalMaterial = new THREE.MeshBasicNodeMaterial({
    map: animalAtlas,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    alphaTest: 0.02
  });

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
    // Native materials are the baseline. Optional stylising starts disabled.
    colorGrading: options.colorGrading === true,
    warmLighting: options.warmLighting === true,
    terrainDither: options.terrainDither === true,
    waterTint: options.waterTint !== false
  };
  const baseShaderEffects = { ...effects };

  function removeChunk(cx, cz) {
    const key = cx + ',' + cz;
    const entry = chunks.get(key);
    if (!entry) return;
    if (entry.solid) {
      chunkGroup.remove(entry.solid);
      entry.solid.geometry.dispose();
    }
    if (entry.oreGlow) {
      chunkGroup.remove(entry.oreGlow);
      entry.oreGlow.geometry.dispose();
    }
    if (entry.water) {
      chunkGroup.remove(entry.water);
      entry.water.geometry.dispose();
    }
    if (entry.glass) {
      chunkGroup.remove(entry.glass);
      entry.glass.geometry.dispose();
    }
    chunks.delete(key);
  }

  function syncChunkMesh(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs,
    glassPositions = [], glassColors = [], glassUVs = [], oreGlowPositions = [], oreGlowUVs = []) {
    if (disposed || deviceLost) return;
    removeChunk(chunk.cx, chunk.cz);
    const solidGeometry = makeGeometry(positions, colors, uvs);
    // Each voxel face has independent vertices, so computed normals stay flat.
    if (solidGeometry) solidGeometry.computeVertexNormals();
    const oreGlowGeometry = makeGeometry(oreGlowPositions, [], oreGlowUVs);
    if (oreGlowGeometry) oreGlowGeometry.computeVertexNormals();
    const waterGeometry = makeGeometry(waterPositions, waterColors, waterUVs);
    const glassGeometry = makeGeometry(glassPositions, glassColors, glassUVs);
    if (glassGeometry) glassGeometry.computeVertexNormals();
    // Phong water needs valid face normals for specular sunlight reflections.
    if (waterGeometry) waterGeometry.computeVertexNormals();
    if (!solidGeometry && !waterGeometry && !glassGeometry && !oreGlowGeometry) return;
    const entry = { solid: null, oreGlow: null, water: null, glass: null };
    if (solidGeometry) {
      entry.solid = new THREE.Mesh(solidGeometry, solidMaterial);
      entry.solid.castShadow = true;
      entry.solid.receiveShadow = true;
      chunkGroup.add(entry.solid);
    }
    if (oreGlowGeometry) {
      entry.oreGlow = new THREE.Mesh(oreGlowGeometry, oreGlowMaterial);
      entry.oreGlow.castShadow = false;
      entry.oreGlow.receiveShadow = false;
      entry.oreGlow.renderOrder = 4;
      chunkGroup.add(entry.oreGlow);
    }
    if (glassGeometry) {
      entry.glass = new THREE.Mesh(glassGeometry, glassMaterial);
      entry.glass.castShadow = false;
      entry.glass.receiveShadow = false;
      entry.glass.renderOrder = 8;
      chunkGroup.add(entry.glass);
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

  const animalActors = new Map(), animalMaterials = new Map(), villagerMaterials = new Map();
  function villagerMaterial(hex) {
    const key = Number(hex).toString(16);
    if (!villagerMaterials.has(key)) villagerMaterials.set(key, new THREE.MeshStandardNodeMaterial({ color:Number(hex), roughness:.96, metalness:0 }));
    return villagerMaterials.get(key);
  }
  function animalMaterialFor(type, color = null) {
    let customColor = null;
    if(Array.isArray(color)&&color.length>=3) {
      customColor = new THREE.Color(
        Math.max(0,Math.min(1,Number(color[0])||0)),
        Math.max(0,Math.min(1,Number(color[1])||0)),
        Math.max(0,Math.min(1,Number(color[2])||0))
      );
    }
    const key=String(type)+'|'+(customColor?customColor.getHexString():'default');
    if(animalMaterials.has(key))return animalMaterials.get(key);
    const palette={pig:[0xd98591,0xf0a5ad],cow:[0xe8e3d8,0x59483f],sheep:[0xe8e3d4,0xb9a99b],dog:[0xb98a5b,0x49352a],cat:[0xb9a18b,0x51483e],villager:[0xb88a63,0x493b32]};
    const base=customColor||new THREE.Color((palette[type]||palette.pig)[0]);
    const accent=customColor?base.clone().multiplyScalar(0.52):new THREE.Color((palette[type]||palette.pig)[1]);
    const mats=[base,accent].map(value=>new THREE.MeshStandardNodeMaterial({color:value,roughness:.96,metalness:0}));
    animalMaterials.set(key,mats);return mats;
  }
  function enableAnimalActorShadows(group) {
    group.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
    });
    return group;
  }
  function makeAnimalActor(type, appearance = {}) {
    const group=new THREE.Group();
    if(type==='mod_entity') {
      const [coat,detail]=animalMaterialFor(type,appearance.color);
      const model=['orb','quadruped','humanoid'].includes(appearance.model)?appearance.model:'quadruped';
      const addBox=(size,position,material=coat)=>{
        const mesh=new THREE.Mesh(new THREE.BoxGeometry(size[0],size[1],size[2]),material);
        mesh.position.set(position[0],position[1],position[2]);group.add(mesh);return mesh;
      };
      if(model==='orb') {
        const orb=new THREE.Mesh(new CORE.SphereGeometry(0.34,12,10),coat);
        orb.position.y=0.38;group.add(orb);
        const glow=new THREE.Mesh(new CORE.SphereGeometry(0.39,12,10),detail);
        glow.scale.set(1.02,1.02,1.02);glow.position.y=0.38;glow.material.transparent=true;glow.material.opacity=0.20;group.add(glow);
      } else {
        const humanoid=model==='humanoid';
        addBox(humanoid?[0.42,0.72,0.30]:[0.66,0.48,0.42],humanoid?[0,0.78,0]:[0,0.48,0]);
        addBox(humanoid?[0.32,0.32,0.32]:[0.34,0.34,0.34],humanoid?[0,1.34,0.08]:[0,0.78,0.27]);
        const legs=[];
        const legHeight=humanoid?0.42:0.34;
        for(const x of [-0.20,0.20]) for(const z of [-0.13,0.16]) {
          const leg=addBox([0.15,legHeight,0.15],[x,legHeight*0.5,z],detail);legs.push(leg);
        }
        group.userData.legs=legs;
        if(humanoid) {
          addBox([0.14,0.48,0.14],[-0.29,0.80,0],detail);
          addBox([0.14,0.48,0.14],[0.29,0.80,0],detail);
        }
      }
      return enableAnimalActorShadows(group);
    }
    if(type==='villager') {
      const job=String(appearance.profession||'farmer');
      const jobs={
        farmer:{coat:0x68884a,trim:0x405c35,apron:0x8a6742,hat:0xc9a34d,accent:0xe6c66d},
        librarian:{coat:0x85546a,trim:0x553749,apron:0x5c3c4b,hat:0x68465f,accent:0xd9c8a4},
        toolsmith:{coat:0x667783,trim:0x3e4d59,apron:0x4a4540,hat:0x343b42,accent:0xb8c3c9},
        builder:{coat:0xb47c3d,trim:0x754c2b,apron:0x566879,hat:0xe0b83e,accent:0xffe08a}
      };
      const palette=jobs[job]||jobs.farmer;
      const coat=villagerMaterial(palette.coat),trim=villagerMaterial(palette.trim);
      const skin=villagerMaterial(0xc58c68),skinShade=villagerMaterial(0x986346);
      const apron=villagerMaterial(palette.apron),hat=villagerMaterial(palette.hat);
      const accent=villagerMaterial(palette.accent),eye=villagerMaterial(0x30251e);
      const addBox=(size,position,material=coat,parent=group)=>{
        const mesh=new THREE.Mesh(new THREE.BoxGeometry(size[0],size[1],size[2]),material);
        mesh.position.set(position[0],position[1],position[2]);parent.add(mesh);return mesh;
      };
      // Tunic and lower robe are separate so the silhouette reads at a distance.
      addBox([.50,.70,.38],[0,.94,0],coat);
      addBox([.53,.25,.40],[0,.52,0],trim);
      addBox([.24,.08,.025],[0,.88,.205],accent);
      addBox([.035,.035,.025],[0,.72,.216],accent);
      // A profession-specific apron marks the job without a nameplate.
      addBox([.31,.43,.035],[0,.82,.215],apron);
      addBox([.17,.045,.02],[0,.62,.24],accent);
      // Head, ears, broad nose and dark eyes give the villagers a clear face.
      addBox([.39,.42,.38],[0,1.48,.025],skin);
      addBox([.065,.11,.08],[0,1.41,.25],skinShade);
      addBox([.055,.10,.045],[-.215,1.48,.025],skin);
      addBox([.055,.10,.045],[.215,1.48,.025],skin);
      addBox([.047,.055,.025],[-.095,1.55,.222],eye);
      addBox([.047,.055,.025],[.095,1.55,.222],eye);
      addBox([.075,.025,.025],[-.095,1.62,.224],skinShade);
      addBox([.075,.025,.025],[.095,1.62,.224],skinShade);
      // Arms pivot at the shoulders, allowing walking and a friendly wave.
      const arms=[];
      for(const side of [-1,1]) {
        const pivot=new THREE.Group();
        pivot.position.set(side*.31,1.20,.005);
        group.add(pivot);
        addBox([.16,.47,.17],[0,-.23,0],coat,pivot);
        addBox([.16,.13,.17],[0,-.47,.015],skin,pivot);
        arms.push(pivot);
      }
      const legs=[];
      for(const side of [-1,1]) {
        const leg=addBox([.19,.39,.20],[side*.14,.195,0],trim);
        addBox([.20,.09,.26],[side*.14,.045,.035],skinShade);
        legs.push(leg);
      }
      group.userData.legs=legs;
      group.userData.arms=arms;
      // Job headwear: farmer straw hat, librarian cap, toolsmith hood or builder helmet.
      if(job==='farmer') {
        addBox([.62,.075,.52],[0,1.72,.02],hat);
        addBox([.39,.15,.38],[0,1.81,.02],accent);
        addBox([.41,.035,.40],[0,1.76,.02],hat);
      } else if(job==='librarian') {
        addBox([.43,.10,.42],[0,1.73,.02],hat);
        addBox([.34,.09,.34],[0,1.81,.02],accent);
        addBox([.42,.035,.42],[0,1.76,.02],trim);
        // Small square spectacles above the nose.
        const glass=villagerMaterial(0x3a3330);
        addBox([.12,.025,.025],[-.095,1.55,.245],glass);
        addBox([.12,.025,.025],[.095,1.55,.245],glass);
        addBox([.04,.025,.025],[0,1.55,.245],glass);
      } else if(job==='toolsmith') {
        addBox([.43,.12,.43],[0,1.75,.02],hat);
        addBox([.34,.07,.35],[0,1.83,.02],trim);
        addBox([.22,.035,.035],[0,1.69,.235],accent);
      } else {
        addBox([.58,.075,.48],[0,1.72,.02],hat);
        addBox([.39,.16,.38],[0,1.81,.02],accent);
        addBox([.43,.04,.41],[0,1.76,.02],hat);
      }
      return enableAnimalActorShadows(group);
    }
    const [coat,detail]=animalMaterialFor(type),cow=type==='cow';
    const torso=new THREE.Mesh(new THREE.BoxGeometry(...(cow?[.82,.62,.48]:[.66,.48,.42])),coat);torso.position.y=.48;group.add(torso);
    const head=new THREE.Mesh(new THREE.BoxGeometry(...(cow?[.42,.42,.42]:[.34,.34,.34])),coat);head.position.set(0,.77,.27);group.add(head);
    if(cow||type==='pig'){const muzzle=new THREE.Mesh(new THREE.BoxGeometry(cow?.28:.23,cow?.18:.19,.10),detail);muzzle.position.set(0,cow?.69:.72,cow?.49:.46);group.add(muzzle);}
    const legs=[];for(const x of [-.22,.22])for(const z of [-.13,.16]){const leg=new THREE.Mesh(new THREE.BoxGeometry(.16,.34,.16),detail);leg.position.set(x,.18,z);group.add(leg);legs.push(leg);}group.userData.legs=legs;return enableAnimalActorShadows(group);
  }
  function setAnimalModels(actors){
    const active=new Set();
    for(let index=0;index<actors.length;index++){
      const actor=actors[index],key=String(actor.uid||index);
      const appearanceKey=[actor.type,actor.model||'',actor.profession||'',Array.isArray(actor.color)?actor.color.join(','):''].join('|');
      active.add(key);
      let group=animalActors.get(key);
      if(!group||group.userData.appearanceKey!==appearanceKey){
        if(group){scene.remove(group);group.traverse(o=>{if(o.geometry)o.geometry.dispose();});}
        group=makeAnimalActor(actor.type,actor);
        group.userData.appearanceKey=appearanceKey;
        animalActors.set(key,group);scene.add(group);
      }
      group.position.set(actor.x,actor.y,actor.z);
      group.rotation.y=Number(actor.yaw)||0;
      const scale=Math.max(0.35,Math.min(1.5,Number(actor.scale)||1));
      group.scale.setScalar(scale);
      const swing=Math.sin(Number(actor.walk)||0)*.55,legs=group.userData.legs||[];
      for(let leg=0;leg<legs.length;leg++)legs[leg].rotation.x=(leg===0||leg===3)?swing:-swing;
      const arms=group.userData.arms||[];
      if(arms.length) {
        const wave=Number(actor.animTime)||0;
        arms[0].rotation.x=actor.greet?-1.05+Math.sin(wave*7)*.42:swing*.72;
        arms[0].rotation.z=actor.greet?-.20:0;
        arms[1].rotation.x=actor.greet ? 0.08 : -swing*.72;
        arms[1].rotation.z=0;
      }
    }
    for(const [key,group]of animalActors)if(!active.has(key)){
      scene.remove(group);group.traverse(o=>{if(o.geometry)o.geometry.dispose();});animalActors.delete(key);
    }
  }

  function setTextureFilter(_mode) {
    // PicoCraft's block atlas is authored as pixel art; do not blur it.
    atlas.magFilter = THREE.NearestFilter;
    atlas.minFilter = THREE.NearestFilter;
    atlas.generateMipmaps = false;
    atlas.anisotropy = 1;
    atlas.needsUpdate = true;
  }

  function refreshAtlas() {
    atlas.needsUpdate = true;
    rebuildOreGlowAtlas();
  }

  function setEffects(next = {}) {
    for (const key of Object.keys(baseShaderEffects)) {
      if (typeof next[key] === 'boolean') baseShaderEffects[key] = next[key];
    }
    applyRegisteredShaderEffects();
    return { ...effects };
  }

  function updateShaderState(frame) {
    const time = Number(frame.shaderTime) || 0;
    waterMaterial.color.setHex(effects.waterTint ? 0x2d7eb8 : 0x32627e);
    waterMaterial.opacity = effects.waterTint ? 0.60 : 0.48;
    waterMaterial.shininess = effects.waterShimmer
      ? 92 + (effects.waterWaves ? Math.sin(time * 1.35) * 12 : 0)
      : 22;
    waterMaterial.specular.setHex(effects.waterShimmer ? 0x91cfff : 0x416781);
    solidMaterial.color.setHex(effects.colorGrading ? 0xfffbf3 : 0xffffff);
    solidMaterial.dithering = effects.terrainDither;
  }


  // 4.22 bounded client shader extension API.
  const shaderMaterials = new Map();
  const shaderMaterialBindings = new Map();
  const shaderEffectProfiles = new Map();
  const shaderEffectOrder = [];
  const SHADER_ID = /^[a-z0-9][a-z0-9._-]{1,47}$/;
  const SHADER_EFFECTS = new Set(['waterWaves','waterShimmer','colorGrading','warmLighting','terrainDither','waterTint']);
  function registerShaderMaterial(id, descriptor = {}) {
    id = String(id || '').toLowerCase();
    if (!SHADER_ID.test(id)) throw new Error('Shader material ID must be 2-48 lowercase characters.');
    if (shaderMaterials.has(id)) throw new Error('Shader material already registered: ' + id);
    if (!descriptor || typeof descriptor !== 'object') throw new Error('Shader material descriptor must be an object.');
    const hex = value => {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n > 0xffffff) throw new Error('Material colours must be 24-bit integers.');
      return n;
    };
    const colorHex = hex(descriptor.color === undefined ? 0xffffff : descriptor.color);
    const material = new THREE.MeshStandardNodeMaterial({
      color: colorHex,
      emissive: hex(descriptor.emissive === undefined ? 0x000000 : descriptor.emissive),
      emissiveIntensity: Math.max(0, Math.min(4, Number(descriptor.emissiveIntensity) || 0)),
      roughness: Math.max(0.04, Math.min(1, Number(descriptor.roughness) || 0.8)),
      metalness: Math.max(0, Math.min(1, Number(descriptor.metalness) || 0))
    });
    if (typeof THREE.color === 'function') material.colorNode = THREE.color(colorHex);
    shaderMaterials.set(id, material);
    return { id, type: 'MeshStandardNodeMaterial', backend: 'WebGPU' };
  }
  function attachShaderMaterial(mesh, id) {
    const material = shaderMaterials.get(String(id || '').toLowerCase());
    if (!material || !mesh || mesh.isMesh !== true) return false;
    let root = mesh;
    while (root.parent) root = root.parent;
    if (root !== scene) return false;
    if (!shaderMaterialBindings.has(mesh)) shaderMaterialBindings.set(mesh, mesh.material);
    mesh.material = material;
    return true;
  }
  function removeShaderMaterial(id) {
    id = String(id || '').toLowerCase();
    const material = shaderMaterials.get(id);
    if (!material) return false;
    for (const [mesh, original] of shaderMaterialBindings) {
      if (mesh.material === material) mesh.material = original;
      if (mesh.material === original) shaderMaterialBindings.delete(mesh);
    }
    shaderMaterials.delete(id);
    material.dispose();
    return true;
  }
  function applyRegisteredShaderEffects() {
    Object.assign(effects, baseShaderEffects);
    for (const id of shaderEffectOrder) {
      const entry = shaderEffectProfiles.get(id);
      if (entry) effects[entry.effect] = entry.enabled;
    }
  }
  function registerShaderEffect(id, descriptor = {}) {
    id = String(id || '').toLowerCase();
    if (!SHADER_ID.test(id) || shaderEffectProfiles.has(id)) throw new Error('Invalid or duplicate shader effect ID.');
    const effect = String(descriptor.effect || '');
    if (!SHADER_EFFECTS.has(effect)) throw new Error('Unsupported effect. Allowed: ' + Array.from(SHADER_EFFECTS).join(', '));
    const entry = { id, effect, enabled: descriptor.enabled !== false, order: Math.max(-100, Math.min(100, Number(descriptor.order) || 0)) };
    shaderEffectProfiles.set(id, entry);
    shaderEffectOrder.push(id);
    shaderEffectOrder.sort((a,b) => shaderEffectProfiles.get(a).order - shaderEffectProfiles.get(b).order || a.localeCompare(b));
    applyRegisteredShaderEffects();
    return { id, effect, enabled: entry.enabled, order: entry.order };
  }
  function setShaderEffectEnabled(id, enabled) {
    const entry = shaderEffectProfiles.get(String(id || '').toLowerCase());
    if (!entry) return false;
    entry.enabled = !!enabled;
    applyRegisteredShaderEffects();
    return true;
  }
  function removeShaderEffect(id) {
    id = String(id || '').toLowerCase();
    if (!shaderEffectProfiles.delete(id)) return false;
    const index = shaderEffectOrder.indexOf(id);
    if (index >= 0) shaderEffectOrder.splice(index, 1);
    applyRegisteredShaderEffects();
    return true;
  }
  async function validateWGSL(source) {
    const code = String(source || '');
    if (!code.trim() || code.length > 32768) throw new Error('WGSL source must be 1-32768 characters.');
    if (!device || typeof device.createShaderModule !== 'function') throw new Error('WebGPU shader compilation is unavailable.');
    const module = device.createShaderModule({ code, label: 'PicoCraft mod WGSL validation' });
    if (typeof module.getCompilationInfo !== 'function') return { valid: true, diagnostics: [], executed: false };
    const info = await module.getCompilationInfo();
    const diagnostics = (info.messages || []).slice(0, 32).map(item => ({
      type: String(item.type || 'info'), message: String(item.message || '').slice(0, 500),
      lineNum: Number(item.lineNum) || 0, linePos: Number(item.linePos) || 0
    }));
    return { valid: !diagnostics.some(item => item.type === 'error'), diagnostics, executed: false };
  }
  function getShaderModStats() {
    return { materials: shaderMaterials.size, effects: shaderEffectProfiles.size,
      effectOrder: shaderEffectOrder.slice(), wgsl: 'compile-only', maxWGSLBytes: 32768 };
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
    updateViewModel(frame);
    rebuildCloudField(playerPos);
    const cloudTime = Number(frame.shaderTime) || 0;
    for (const cloud of cloudRoot.children) {
      const drift = cloudTime * 0.008 + cloud.userData.phase;
      cloud.position.x = cloud.userData.baseX + Math.sin(drift) * 1.8;
      cloud.position.z = cloud.userData.baseZ + Math.cos(drift * 0.7) * 1.1;
    }
    const chunkSize = Math.max(1, Number(frame.chunkSize) || 16);
    const pcx = Math.floor(playerPos.x / chunkSize);
    const pcz = Math.floor(playerPos.z / chunkSize);
    const maxChunkDistance = Math.max(1, Number(frame.renderDistance) || 16);
    for (const entry of chunks.values()) {
      // Chunk coordinates are stored on their key to avoid retaining world objects.
      for (const mesh of [entry.solid, entry.oreGlow, entry.glass, entry.water]) {
        if (!mesh) continue;
        const key = mesh.userData.picocraftChunkKey || '';
        const parts = key.split(',');
        const dx = Number(parts[0]) - pcx;
        const dz = Number(parts[1]) - pcz;
        mesh.visible = dx * dx + dz * dz <= maxChunkDistance * maxChunkDistance + 2;
      }
    }

    const caveMode = frame.underground === true;
  const sky = caveMode ? [0.22, 0.25, 0.30] : (frame.fogColor || frame.skyMix || [0.56, 0.78, 0.96]);
    // Values are display/sRGB colours. Convert explicitly for WebGPU output.
    scene.background.setRGB(sky[0], sky[1], sky[2], THREE.SRGBColorSpace);
    fog.color.setRGB(sky[0], sky[1], sky[2], THREE.SRGBColorSpace);

    const time = ((Number(frame.worldTime) || 0) % 1 + 1) % 1;
    const daylight = Math.max(0, Math.min(1, Number(frame.daylight) || 0));
    const smoothstep = (a, b, x) => {
      const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const sunAngle = time * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunZ = -Math.sin(sunAngle * 0.72);
    const sunDistance = 78;
    sunLight.position.set(
      cam.x + sunX * 30,
      cam.y + Math.max(4, sunHeight * 11),
      cam.z + sunZ * 34
    );
    sunLight.target.position.set(cam.x, Math.max(0, cam.y - 3), cam.z);
    // Keep the larger, unlit sun disc easy to see and slightly higher in the sky.
    const sunOrbDistance = 95;
    sunOrb.position.set(
      cam.x + sunX * sunOrbDistance,
      cam.y + sunHeight * 0.22 * sunOrbDistance,
      cam.z + sunZ * sunOrbDistance * 0.72
    );
    sunOrb.visible = sunHeight > -0.035;
    moonOrb.position.set(
      cam.x - sunX * sunOrbDistance,
      cam.y - sunHeight * 0.22 * sunOrbDistance,
      cam.z - sunZ * sunOrbDistance * 0.72
    );
    moonOrb.visible = sunHeight < 0.035;
    moonLight.position.set(cam.x - sunX * 28, cam.y - Math.max(4, sunHeight * 10), cam.z - sunZ * 30);
    moonLight.target.position.set(cam.x, Math.max(0, cam.y - 3), cam.z);
    const brightnessScale = frame.brightnessMode === 'darker' ? 0.92 :
      frame.brightnessMode === 'balanced' ? 1.08 : 1.16;
    // Daylight remains broad and bright, but the night baseline is intentionally
    // lower so torches create a visible pool of warm light in caves and at night.
    const daylightFactor = smoothstep(0.015, 0.98, daylight);
    const twilightFactor = 1 - Math.min(1, Math.abs(sunHeight) / 0.34);
    const twilightBlend = smoothstep(0, 1, twilightFactor);
    sunLight.intensity = caveMode ? 0.045 : (0.006 + daylightFactor * 3.05) * brightnessScale;
    moonLight.intensity = caveMode ? 0.035 : (1 - daylightFactor) * 0.085 * brightnessScale;
    skyFill.intensity = caveMode ? 0.58 : (0.035 + Math.pow(daylightFactor, 0.82) * 1.28) * brightnessScale;
    skyFill.color.setRGB(
      caveMode ? 0.48 : 0.30 + daylightFactor * 0.62 + twilightBlend * 0.08,
      caveMode ? 0.53 : 0.39 + daylightFactor * 0.55 + twilightBlend * 0.025,
      caveMode ? 0.62 : 0.62 + daylightFactor * 0.36 - twilightBlend * 0.10
    );
    skyFill.groundColor.setRGB(
      caveMode ? 0.16 : 0.045 + daylightFactor * 0.36,
      caveMode ? 0.18 : 0.055 + daylightFactor * 0.29,
      caveMode ? 0.24 : 0.10 + daylightFactor * 0.18
    );
    sunLight.color.setRGB(
      caveMode ? 0.28 : 0.56 + daylightFactor * 0.44 + twilightBlend * 0.08 + (effects.warmLighting ? 0.05 : 0),
      0.64 + daylightFactor * 0.34 - twilightBlend * 0.10 - (effects.warmLighting ? 0.025 : 0),
      0.82 + daylightFactor * 0.16 - twilightBlend * 0.22 - (effects.warmLighting ? 0.06 : 0)
    );

    const activeLights = Array.isArray(frame.localLights) ? frame.localLights : [];
    for (let i = 0; i < localLightPool.length; i++) {
      const light = localLightPool[i];
      const source = activeLights[i];
      if (!source) {
        light.visible = false;
        light.intensity = 0;
        continue;
      }
      light.visible = true;
      light.position.set(source.x, source.y, source.z);
      light.color.setHex(Number(source.color) || 0xffb45c);
      light.distance = Math.max(4, Number(source.range) || 10);
      light.decay = 2;
      const isFlame = source.id === 12 || source.id === 102 || source.id === 114;
      const flicker = isFlame
        ? 0.96 + Math.sin(time * 17 + source.x * 2.3 + source.z * 1.7) * 0.035
        : 1;
      light.intensity = Math.max(0, Number(source.intensity) || 24) * flicker;
    }
    sunLight.shadow.camera.updateProjectionMatrix();
    fog.near = caveMode ? 7 : Math.max(0, Number(frame.fogStart) || 0);
    fog.far = caveMode
      ? Math.max(72, Number(frame.fogEnd) || 72)
      : Math.max(fog.near + 1, Number(frame.fogEnd) || 48);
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
    playerSkinTexture.dispose();
    oreGlowAtlas.dispose();
    oreGlowMaterial.dispose();
    animalAtlas.dispose();
    cloudSphereGeometry.dispose();
    cloudTopMaterial.dispose();
    cloudUnderMaterial.dispose();
    heldSkinMaterial.dispose();
    heldSleeveMaterial.dispose();
    heldDarkMaterial.dispose();
    for (const material of heldMaterials.values()) material.dispose();
    for (const material of toolVariantMaterials.values()) material.dispose();
    viewModelRoot.traverse(object => { if (object.geometry) object.geometry.dispose(); });
    for (const layer of playerActorLayers.values()) for (const group of layer.values()) {
      group.traverse(object=>{if(object.geometry)object.geometry.dispose();});
      for (const material of group.userData.materials||[]) material.dispose();
    }
    playerActorLayers.clear();
    camera.remove(viewModelRoot);
    scene.remove(cloudRoot);
    solidMaterial.dispose();
    glassMaterial.dispose();
    sunOrb.geometry.dispose();
    sunOrb.material.dispose();
    moonOrb.geometry.dispose();
    moonOrb.material.dispose();
    scene.remove(moonLight);
    scene.remove(moonLight.target);
    for (const light of localLightPool) {
      scene.remove(light);
      light.visible = false;
    }
    waterMaterial.dispose();
    actorMaterial.dispose();
    itemDropMaterial.dispose();
    animalMaterial.dispose();
    crackMaterial.dispose();
    for (const material of shaderMaterials.values()) material.dispose();
    shaderMaterials.clear();
    shaderMaterialBindings.clear();
    shaderEffectProfiles.clear();
    shaderEffectOrder.length = 0;
    renderer.dispose();
  }

  // Store coordinates on each chunk mesh for a cheap visibility pass.
  const originalSyncChunkMesh = syncChunkMesh;
  function syncChunkMeshWithKeys(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs,
    glassPositions, glassColors, glassUVs, oreGlowPositions, oreGlowUVs) {
    originalSyncChunkMesh(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs,
      glassPositions, glassColors, glassUVs, oreGlowPositions, oreGlowUVs);
    const entry = chunks.get(chunk.cx + ',' + chunk.cz);
    if (entry) {
      if (entry.solid) entry.solid.userData.picocraftChunkKey = chunk.cx + ',' + chunk.cz;
      if (entry.oreGlow) entry.oreGlow.userData.picocraftChunkKey = chunk.cx + ',' + chunk.cz;
      if (entry.water) entry.water.userData.picocraftChunkKey = chunk.cx + ',' + chunk.cz;
      if (entry.glass) entry.glass.userData.picocraftChunkKey = chunk.cx + ',' + chunk.cz;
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
    setItemDropLayer: (positions, colors, uvs) => setDynamicLayer('itemDrops', positions, colors, uvs, itemDropMaterial, 18),
    setAnimalLayer,
    setAnimalModels,
    setPlayerActorLayer,
    setLineLayer,
    setTextureFilter,
    refreshAtlas,
    setEffects,
    registerShaderMaterial, attachShaderMaterial, removeShaderMaterial,
    registerShaderEffect, setShaderEffectEnabled, removeShaderEffect,
    validateWGSL, getShaderModStats,
    getDeviceInfo: () => ({ ...deviceInfo, deviceLost }),
    renderFrame,
    dispose
  };
}
