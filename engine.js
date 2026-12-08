/*
 * PicoCraft voxel gameplay engine backed by Three.js r187 WebGPU.
 * World simulation stays here; the Three.js scene and GPU pipeline live in renderer-webgpu.js.
 * Public API: window.PicoCraft.create({ canvas, seed, mode })
 */
(function (global) {
  'use strict';

  // UPDATE ID: 5.0.0-boxcraft-world-reforged.

  // Resolve sibling modules against this script's real URL. Dynamic import() in a
  // classic script loaded cross-origin can otherwise inherit an about:blank base.
  const ENGINE_SCRIPT_URL = (global.document && global.document.currentScript && global.document.currentScript.src)
    ? global.document.currentScript.src
    : (global.document ? global.document.baseURI : global.location.href);
  const WEBGPU_RENDERER_URL = new URL('./renderer-webgpu.js?v=5.0.0-boxcraft-world-reforged', ENGINE_SCRIPT_URL).href;

  const VERSION = '5.0.0-boxcraft-world-reforged';
  const CHUNK_SIZE = 16;
  const WORLD_MIN_Y = -100;
  const WORLD_MAX_Y = 60;
  const WORLD_HEIGHT = WORLD_MAX_Y - WORLD_MIN_Y + 1;
  const MAX_RAY_DISTANCE = 6;
  const AIR = 0;

  const BLOCKS = {
    0: { name: 'Air', solid: false, color: [0, 0, 0] },
    1: { name: 'Grass', solid: true, color: [0.36, 0.68, 0.29] },
    2: { name: 'Dirt', solid: true, color: [0.48, 0.32, 0.20] },
    3: { name: 'Stone', solid: true, color: [0.48, 0.50, 0.52] },
    4: { name: 'Oak Log', solid: true, color: [0.48, 0.34, 0.19] },
    5: { name: 'Leaves', solid: true, color: [0.20, 0.48, 0.19] },
    6: { name: 'Sand', solid: true, color: [0.78, 0.70, 0.48] },
    7: { name: 'Bedrock', solid: true, color: [0.20, 0.21, 0.22] },
    8: { name: 'Coal Ore', solid: true, color: [0.28, 0.29, 0.30] },
    9: { name: 'Planks', solid: true, color: [0.67, 0.48, 0.27] },
    10: { name: 'Cobblestone', solid: true, color: [0.40, 0.42, 0.43] },
    11: { name: 'Glass', solid: true, transparent: true, color: [0.58, 0.78, 0.82] },
    12: { name: 'Torch', solid: false, placeable: true, color: [0.95, 0.72, 0.30] },
    13: { name: 'Iron Ore', solid: true, color: [0.66, 0.52, 0.43] },
    14: { name: 'Gold Ore', solid: true, color: [0.91, 0.72, 0.22] },
    15: { name: 'Diamond Ore', solid: true, color: [0.25, 0.84, 0.83] },
    16: { name: 'Copper Ore', solid: true, color: [0.75, 0.42, 0.25] },
    17: { name: 'Crafting Table', solid: true, color: [0.58, 0.36, 0.19] },
    18: { name: 'Stick', solid: false, color: [0.66, 0.45, 0.25] },
    19: { name: 'Wooden Pickaxe', solid: false, color: [0.66, 0.45, 0.25] },
    20: { name: 'Stone Pickaxe', solid: false, color: [0.55, 0.57, 0.58] },
    21: { name: 'Iron Pickaxe', solid: false, color: [0.78, 0.79, 0.82] },
    22: { name: 'Raw Porkchop', solid: false, color: [0.86, 0.42, 0.43] },
    23: { name: 'Raw Beef', solid: false, color: [0.62, 0.27, 0.25] },
    24: { name: 'Raw Mutton', solid: false, color: [0.76, 0.43, 0.42] },
    25: { name: 'Wooden Sword', solid: false, color: [0.65, 0.44, 0.24] },
    26: { name: 'Stone Sword', solid: false, color: [0.55, 0.57, 0.59] },
    27: { name: 'Iron Sword', solid: false, color: [0.80, 0.83, 0.86] },
    28: { name: 'Snow Block', solid: true, color: [0.88, 0.94, 1.00] },
    29: { name: 'Sandstone', solid: true, color: [0.78, 0.67, 0.43] },
    30: { name: 'Cactus', solid: true, color: [0.20, 0.48, 0.27] },
    31: { name: 'Ice', solid: true, color: [0.66, 0.86, 0.96] },
    32: { name: 'Mossy Stone', solid: true, color: [0.37, 0.48, 0.36] },
    33: { name: 'Spruce Leaves', solid: true, color: [0.15, 0.34, 0.25] },
    34: { name: 'Furnace', solid: true, color: [0.40, 0.42, 0.44] },
    35: { name: 'Iron Ingot', solid: false, color: [0.78, 0.81, 0.84] },
    36: { name: 'Gold Ingot', solid: false, color: [0.95, 0.76, 0.24] },
    37: { name: 'Copper Ingot', solid: false, color: [0.82, 0.49, 0.30] },
    38: { name: 'Cooked Porkchop', solid: false, color: [0.72, 0.35, 0.27] },
    39: { name: 'Cooked Beef', solid: false, color: [0.53, 0.24, 0.18] },
    40: { name: 'Cooked Mutton', solid: false, color: [0.70, 0.36, 0.29] },
    41: { name: 'Iron Helmet', solid: false, color: [0.72, 0.76, 0.80] },
    42: { name: 'Iron Chestplate', solid: false, color: [0.72, 0.76, 0.80] },
    43: { name: 'Iron Leggings', solid: false, color: [0.72, 0.76, 0.80] },
    44: { name: 'Iron Boots', solid: false, color: [0.72, 0.76, 0.80] },
    45: { name: 'Red Wool', solid: true, color: [0.82, 0.20, 0.20] },
    46: { name: 'Orange Wool', solid: true, color: [0.95, 0.43, 0.14] },
    47: { name: 'Yellow Wool', solid: true, color: [0.95, 0.82, 0.20] },
    48: { name: 'Lime Wool', solid: true, color: [0.58, 0.82, 0.20] },
    49: { name: 'Green Wool', solid: true, color: [0.20, 0.58, 0.28] },
    50: { name: 'Cyan Wool', solid: true, color: [0.20, 0.72, 0.72] },
    51: { name: 'Light Blue Wool', solid: true, color: [0.35, 0.66, 0.92] },
    52: { name: 'Blue Wool', solid: true, color: [0.20, 0.32, 0.82] },
    53: { name: 'Purple Wool', solid: true, color: [0.52, 0.28, 0.78] },
    54: { name: 'Magenta Wool', solid: true, color: [0.82, 0.28, 0.66] },
    55: { name: 'Pink Wool', solid: true, color: [0.94, 0.55, 0.68] },
    56: { name: 'Black Wool', solid: true, color: [0.16, 0.17, 0.19] },
    57: { name: 'Bed', solid: true, color: [0.82, 0.22, 0.24] },
    58: { name: 'Wooden Axe', solid: false, color: [0.66, 0.45, 0.25] },
    59: { name: 'Stone Axe', solid: false, color: [0.55, 0.57, 0.58] },
    60: { name: 'Iron Axe', solid: false, color: [0.80, 0.83, 0.86] },
    61: { name: 'Wooden Shovel', solid: false, color: [0.66, 0.45, 0.25] },
    62: { name: 'Stone Shovel', solid: false, color: [0.55, 0.57, 0.58] },
    63: { name: 'Iron Shovel', solid: false, color: [0.80, 0.83, 0.86] },
    64: { name: 'Water Source', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    65: { name: 'Birch Log', solid: true, color: [0.78, 0.75, 0.61] },
    66: { name: 'Birch Leaves', solid: true, color: [0.38, 0.66, 0.36] },
    67: { name: 'Mud', solid: true, color: [0.36, 0.30, 0.23] },
    68: { name: 'Gravel', solid: true, color: [0.53, 0.53, 0.50] },
    69: { name: 'Emerald', solid: false, color: [0.20, 0.82, 0.48] },
    70: { name: 'White Wool', solid: true, color: [0.91, 0.91, 0.88] },
    71: { name: 'Light Grey Wool', solid: true, color: [0.69, 0.70, 0.70] },
    72: { name: 'Grey Wool', solid: true, color: [0.39, 0.40, 0.42] },
    73: { name: 'Brown Wool', solid: true, color: [0.48, 0.32, 0.20] },
    74: { name: 'Deepslate', solid: true, color: [0.25, 0.27, 0.29] },
    75: { name: 'Cobbled Deepslate', solid: true, color: [0.30, 0.32, 0.34] },
    76: { name: 'Polished Deepslate', solid: true, color: [0.29, 0.31, 0.33] },
    77: { name: 'Deepslate Bricks', solid: true, color: [0.27, 0.29, 0.31] },
    78: { name: 'Deepslate Tiles', solid: true, color: [0.24, 0.26, 0.28] },
    79: { name: 'Deepslate Coal Ore', solid: true, color: [0.22, 0.23, 0.24] },
    80: { name: 'Deepslate Iron Ore', solid: true, color: [0.45, 0.37, 0.34] },
    81: { name: 'Deepslate Gold Ore', solid: true, color: [0.67, 0.53, 0.22] },
    82: { name: 'Deepslate Diamond Ore', solid: true, color: [0.18, 0.58, 0.59] },
    83: { name: 'Deepslate Copper Ore', solid: true, color: [0.53, 0.31, 0.23] },
    84: { name: 'Mythril Ore', solid: true, color: [0.35, 0.58, 0.72] },
    85: { name: 'Azure Crystal Ore', solid: true, color: [0.30, 0.62, 0.78] },
    86: { name: 'Void Shard Ore', solid: true, color: [0.38, 0.28, 0.48] },
    87: { name: 'Cloud', solid: false, color: [0.82, 0.86, 0.88] },
    88: { name: 'Red Coral Block', solid: true, color: [0.72, 0.31, 0.34] },
    89: { name: 'Orange Coral Block', solid: true, color: [0.82, 0.48, 0.25] },
    90: { name: 'Blue Coral Block', solid: true, color: [0.30, 0.52, 0.72] },
    91: { name: 'Purple Coral Block', solid: true, color: [0.58, 0.39, 0.69] },
    92: { name: 'Prismarine', solid: true, color: [0.36, 0.61, 0.56] },
    93: { name: 'Sea Lantern', solid: true, color: [0.62, 0.75, 0.65] },
    94: { name: 'Seagrass', solid: false, placeable: true, color: [0.22, 0.48, 0.34] },
    95: { name: 'Kelp', solid: false, placeable: true, color: [0.18, 0.39, 0.28] },
    96: { name: 'Sponge', solid: true, color: [0.78, 0.69, 0.31] },
    97: { name: 'Shell', solid: false, color: [0.87, 0.77, 0.65] },
    98: { name: 'Bookshelf', solid: true, color: [0.55, 0.34, 0.19] },
    99: { name: 'Barrel', solid: true, color: [0.58, 0.39, 0.22] },
    100: { name: 'Composter', solid: true, color: [0.48, 0.34, 0.20] },
    101: { name: 'Bell', solid: true, color: [0.85, 0.65, 0.22] },
    102: { name: 'Lantern', solid: false, placeable: true, color: [0.92, 0.70, 0.34] },
    103: { name: 'Chain', solid: false, placeable: true, color: [0.48, 0.50, 0.53] },
    104: { name: 'Lever', solid: false, placeable: true, color: [0.52, 0.43, 0.31] },
    105: { name: 'Stone Button', solid: false, placeable: true, color: [0.55, 0.57, 0.59] },
    106: { name: 'Pressure Plate', solid: false, placeable: true, color: [0.62, 0.52, 0.38] },
    107: { name: 'Piston', solid: true, color: [0.58, 0.48, 0.34] },
    108: { name: 'Sticky Piston', solid: true, color: [0.32, 0.55, 0.34] },
    109: { name: 'Copper Lamp', solid: true, color: [0.72, 0.43, 0.28] },
    110: { name: 'Oak Door', solid: true, color: [0.57, 0.38, 0.22] },
    131: { name: 'Oak Door (upper)', solid: true, internal: true, color: [0.57, 0.38, 0.22] },
    132: { name: 'Oak Door (open)', solid: false, internal: true, color: [0.57, 0.38, 0.22] },
    133: { name: 'Oak Door (open upper)', solid: false, internal: true, color: [0.57, 0.38, 0.22] },
    111: { name: 'Oak Stairs', solid: true, color: [0.62, 0.43, 0.25] },
    112: { name: 'Oak Slab', solid: true, color: [0.66, 0.47, 0.28] },
    113: { name: 'Powered Lever', solid: false, placeable: true, color: [0.78, 0.57, 0.30] },
    114: { name: 'Lit Copper Lamp', solid: true, color: [0.95, 0.69, 0.30] },
    115: { name: 'Extended Piston', solid: true, color: [0.67, 0.57, 0.41] },
    116: { name: 'Flowing Water 1', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    117: { name: 'Flowing Water 2', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    118: { name: 'Flowing Water 3', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    119: { name: 'Flowing Water 4', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    120: { name: 'Flowing Water 5', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    121: { name: 'Flowing Water 6', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    122: { name: 'Puddle', solid: false, transparent: true, liquid: true, color: [0.18, 0.48, 0.78] },
    123: { name: 'Moss Block', solid: true, color: [0.25, 0.48, 0.25] },
    124: { name: 'Glow Berries', solid: false, placeable: true, color: [0.95, 0.62, 0.24] },
    125: { name: 'Dripstone', solid: true, color: [0.55, 0.39, 0.27] },
    126: { name: 'Pointed Dripstone', solid: false, placeable: true, color: [0.62, 0.46, 0.33] },
    127: { name: 'Cherry Log', solid: true, color: [0.55, 0.32, 0.29] },
    128: { name: 'Cherry Leaves', solid: true, color: [0.82, 0.48, 0.65] },
    129: { name: 'Pink Petals', solid: false, placeable: true, color: [0.91, 0.61, 0.75] },
    130: { name: 'Autumn Leaves', solid: true, color: [0.72, 0.37, 0.18] },
    134: { name: 'Bucket', solid: false, color: [0.70, 0.76, 0.81] },
    135: { name: 'Water Bucket', solid: false, color: [0.34, 0.67, 0.88] },
    136: { name: 'Tall Grass', solid: false, placeable: true, model: 'plant', color: [0.32, 0.62, 0.25] },
    137: { name: 'Fern', solid: false, placeable: true, model: 'plant', color: [0.22, 0.52, 0.28] },
    138: { name: 'Poppy', solid: false, placeable: true, model: 'plant', color: [0.86, 0.22, 0.20] },
    139: { name: 'Daisy', solid: false, placeable: true, model: 'plant', color: [0.92, 0.89, 0.75] },
    140: { name: 'Blue Orchid', solid: false, placeable: true, model: 'plant', color: [0.38, 0.62, 0.85] },
    141: { name: 'Dead Bush', solid: false, placeable: true, model: 'plant', color: [0.56, 0.39, 0.22] },
    142: { name: 'Lily Pad', solid: false, placeable: true, model: 'plant', color: [0.22, 0.51, 0.27] },
    143: { name: 'Small Flower Mix', solid: false, placeable: true, model: 'plant', color: [0.88, 0.58, 0.72] },
    144: { name: 'Lava', solid: false, placeable: true, liquid: true, color: [1.00, 0.28, 0.055] },
    145: { name: 'Diamond', solid: false, color: [0.30, 0.91, 0.88], material: 'diamond' },
    146: { name: 'Diamond Pickaxe', solid: false, color: [0.30, 0.91, 0.88], material: 'diamond' },
    147: { name: 'Diamond Sword', solid: false, color: [0.30, 0.91, 0.88], material: 'diamond' },
    148: { name: 'Diamond Axe', solid: false, color: [0.30, 0.91, 0.88], material: 'diamond' },
    149: { name: 'Diamond Shovel', solid: false, color: [0.30, 0.91, 0.88], material: 'diamond' },
    150: { name: 'Acacia Leaves', solid: true, color: [0.40, 0.53, 0.25] }
  };

  const registeredMods = new Map();
  let nextModBlockId = 200;
  let modRegistryLocked = false;
  function normalizeModColor(value) {
    if (Array.isArray(value) && value.length >= 3) return value.slice(0,3).map(v => { const n=Number(v); return Number.isFinite(n) ? clamp(n > 1 ? n/255 : n,0,1) : 0.62; });
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return [1,3,5].map(i => parseInt(value.slice(i,i+2),16)/255);
    return [0.62,0.62,0.66];
  }
  function modTextSeed(value) {
    let hash = 2166136261;
    const text = String(value || '');
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash | 0;
  }
  const MOD_ENTITY_BEHAVIOURS = new Set(['wander','follow_player','avoid_player','guard','stationary']);
  const MOD_ENTITY_MODELS = new Set(['orb','quadruped','humanoid']);
  function registerMod(definition) {
    if (modRegistryLocked) throw new Error('Stop the current world before changing its mod set.');
    if (!definition || typeof definition !== 'object') throw new TypeError('A mod must export a definition object.');
    const id=String(definition.id||'').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{1,47}$/.test(id)) throw new Error('Invalid mod id.');
    if (registeredMods.has(id)) throw new Error('Mod already registered: '+id);
    if (definition.apiVersion != null && ![1,2,3].includes(Number(definition.apiVersion))) throw new Error('Unsupported BoxCraft Mod API version.');
    const allocated=[], idsByName=new Map();
    for (const source of (Array.isArray(definition.blocks)?definition.blocks:[])) {
      if (!source || typeof source!=='object' || !String(source.name||'').trim()) continue;
      while(nextModBlockId<=255 && BLOCKS[nextModBlockId]) nextModBlockId++;
      if(nextModBlockId>255) throw new Error('PicoCraft mod block limit reached (56 custom blocks).');
      const blockId=nextModBlockId++, name=String(source.name).slice(0,40);
      BLOCKS[blockId]={
        name, solid:source.solid!==false, transparent:source.transparent===true,
        placeable:source.placeable!==false, model:source.model==='plant'?'plant':'cube',
        color:normalizeModColor(source.color), modId:id
      };
      allocated.push({id:blockId,name});
      idsByName.set(name.toLowerCase(),blockId);
    }
    const resolveItem=value=>{
      if (Number.isInteger(Number(value)) && Number(value)>0 && BLOCKS[Number(value)]) return Number(value);
      return idsByName.get(String(value||'').toLowerCase()) || 0;
    };
    const resolveBlock=value=>{
      const custom=resolveItem(value);
      if(custom)return custom;
      const name=String(value||'').trim().toLowerCase();
      for(const [blockId,block] of Object.entries(BLOCKS)) {
        if(blockId!=='0' && block && String(block.name||'').toLowerCase()===name) return Number(blockId);
      }
      return 0;
    };
    const recipes=[];
    for (const recipe of (Array.isArray(definition.recipes)?definition.recipes:[])) {
      if (!recipe || !Array.isArray(recipe.pattern) || !recipe.pattern.length || !recipe.output) continue;
      const pattern=recipe.pattern.map(row=>Array.isArray(row)?row.map(cell=>cell===0||cell==null?0:resolveItem(cell)):[]);
      const outputId=resolveItem(recipe.output.item ?? recipe.output.id);
      if (!outputId || pattern.some(row=>!row.length)) continue;
      recipes.push({
        name:String(recipe.name||'Mod Recipe').slice(0,48),
        pattern,
        output:{id:outputId,count:clamp(Math.floor(Number(recipe.output.count)||1),1,64)}
      });
    }
    const worldFeatures=[];
    for (const feature of (Array.isArray(definition.worldFeatures)?definition.worldFeatures:[])) {
      if (!feature || typeof feature!=='object') continue;
      const blockId=resolveItem(feature.block);
      if (!blockId || BLOCKS[blockId].model!=='plant') continue;
      worldFeatures.push({
        blockId,
        biomes:Array.isArray(feature.biomes)?feature.biomes.map(String).slice(0,12):[],
        chance:clamp(Number(feature.chance)||0,0,0.35),
        type:feature.type==='cave'?'cave':'surface',
        minY:Number.isFinite(Number(feature.minY))?clamp(Number(feature.minY),WORLD_MIN_Y,WORLD_MAX_Y):WORLD_MIN_Y+1,
        maxY:Number.isFinite(Number(feature.maxY))?clamp(Number(feature.maxY),WORLD_MIN_Y,WORLD_MAX_Y):WORLD_MAX_Y
      });
    }

    // ABI v2 entities use a small built-in behaviour set. Mods describe their
    // entities; the engine owns collision, navigation, scheduling and rendering.
    const entities=[];
    for(const source of (Array.isArray(definition.entities)?definition.entities:[]).slice(0,12)) {
      if(!source || typeof source!=='object') continue;
      const entityTypeId=String(source.id||'').trim().toLowerCase();
      if(!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(entityTypeId)) continue;
      const spawn=source.spawn && typeof source.spawn==='object' ? source.spawn : {};
      const model=MOD_ENTITY_MODELS.has(String(source.model||'')) ? String(source.model) : 'quadruped';
      const behaviour=MOD_ENTITY_BEHAVIOURS.has(String(source.behaviour||source.behavior||'')) ? String(source.behaviour||source.behavior) : 'wander';
      const minY=Number.isFinite(Number(spawn.minY))?clamp(Number(spawn.minY),WORLD_MIN_Y+1,WORLD_MAX_Y):WORLD_MIN_Y+1;
      const maxY=Number.isFinite(Number(spawn.maxY))?clamp(Number(spawn.maxY),minY,WORLD_MAX_Y):WORLD_MAX_Y;
      const groupMin=clamp(Math.floor(Number(spawn.groupMin)||1),1,2);
      const groupMax=clamp(Math.floor(Number(spawn.groupMax)||groupMin),groupMin,3);
      entities.push({
        id:id+':'+entityTypeId, typeId:entityTypeId,
        name:String(source.name||entityTypeId).slice(0,48),
        model, behaviour, color:normalizeModColor(source.color),
        scale:clamp(Number(source.scale)||1,0.35,1.5),
        radius:clamp(Number(source.radius)||0.23,0.12,0.55),
        height:clamp(Number(source.height)||0.9,0.45,1.8),
        health:clamp(Math.floor(Number(source.health)||6),1,40),
        speed:clamp(Number(source.speed)||0.48,0.12,1.2),
        seedSalt:modTextSeed(id+':'+entityTypeId),
        spawn:{
          biomes:Array.isArray(spawn.biomes)?spawn.biomes.map(String).slice(0,12):[],
          chance:clamp(Number(spawn.chance)||0,0,0.12),
          minY,maxY,groupMin,groupMax
        }
      });
    }

    // Structures are immutable block-offset templates. A seeded region grid
    // chooses anchors; every chunk independently places only its own slice.
    const structures=[];
    for(const source of (Array.isArray(definition.structures)?definition.structures:[]).slice(0,12)) {
      if(!source || typeof source!=='object' || !Array.isArray(source.blocks) || !source.blocks.length) continue;
      const structureId=String(source.id||'').trim().toLowerCase();
      if(!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(structureId)) continue;
      const blocks=[];
      for(const item of source.blocks.slice(0,64)) {
        if(!item || typeof item!=='object') continue;
        const blockId=resolveBlock(item.block);
        const x=Math.floor(Number(item.x)||0), y=Math.floor(Number(item.y)||0), z=Math.floor(Number(item.z)||0);
        if(!blockId || !BLOCKS[blockId] || Math.abs(x)>8 || Math.abs(y)>8 || Math.abs(z)>8) continue;
        blocks.push({x,y,z,blockId});
      }
      if(!blocks.length) continue;
      const radius=blocks.reduce((value,item)=>Math.max(value,Math.abs(item.x),Math.abs(item.z)),0);
      structures.push({
        id:id+':'+structureId,
        seedSalt:modTextSeed(id+':'+structureId),
        gridSize:clamp(Math.floor(Number(source.gridSize)||64),32,128),
        chance:clamp(Number(source.chance)||0,0,0.25),
        biomes:Array.isArray(source.biomes)?source.biomes.map(String).slice(0,12):[],
        blocks,radius
      });
    }

    // ABI v3 custom biomes are declarative and bounded. Terrain sampling, chunk
    // scheduling and block writes remain owned by the engine (no JS callbacks).
    const biomes=[];
    const validClimateRange=(value,fallback)=>{
      if(!Array.isArray(value)||value.length!==2)return fallback;
      const min=Number(value[0]),max=Number(value[1]);
      if(!Number.isFinite(min)||!Number.isFinite(max)||min<0||max>1||min>max)return fallback;
      return [min,max];
    };
    const profileNames=new Set(['rolling','dunes','ridges','mesa','flat']);
    for(const source of (Array.isArray(definition.biomes)?definition.biomes:[]).slice(0,8)) {
      if(!source||typeof source!=='object')continue;
      const biomeTypeId=String(source.id||'').trim().toLowerCase();
      if(!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(biomeTypeId))continue;
      const topBlock=resolveBlock(source.topBlock??'Grass');
      const fillerBlock=resolveBlock(source.fillerBlock??'Dirt');
      if(!topBlock||!fillerBlock||!BLOCKS[topBlock]||!BLOCKS[fillerBlock])continue;
      const profile=profileNames.has(String(source.terrainProfile||'rolling'))?String(source.terrainProfile||'rolling'):'rolling';
      const minY=Number.isFinite(Number(source.minY))?clamp(Number(source.minY),WORLD_MIN_Y,WORLD_MAX_Y):WORLD_MIN_Y+1;
      const maxY=Number.isFinite(Number(source.maxY))?clamp(Number(source.maxY),minY,WORLD_MAX_Y):WORLD_MAX_Y;
      biomes.push({
        id:id+':'+biomeTypeId,typeId:biomeTypeId,name:String(source.name||biomeTypeId).slice(0,48),
        temperatureRange:validClimateRange(source.temperature,[0.25,0.65]),
        moistureRange:validClimateRange(source.moisture,[0.35,0.75]),
        minY,maxY,topBlock,fillerBlock,terrainProfile:profile,
        terrainStrength:clamp(Number(source.terrainStrength)||0,0,8),
        terrainScale:clamp(Number(source.terrainScale)||0.012,0.002,0.05),
        priority:clamp(Math.floor(Number(source.priority)||0),0,100),
        seedSalt:modTextSeed(id+':biome:'+biomeTypeId)
      });
    }

    const terrainModifiers=[];
    for(const source of (Array.isArray(definition.terrainModifiers)?definition.terrainModifiers:[]).slice(0,8)) {
      if(!source||typeof source!=='object')continue;
      const modifierId=String(source.id||'').trim().toLowerCase();
      if(!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(modifierId))continue;
      const profile=profileNames.has(String(source.profile||''))?String(source.profile):'rolling';
      const minTemperature=clamp(Number(source.minTemperature)||0,0,1);
      const maxTemperature=clamp(Number(source.maxTemperature??1),0,1);
      const minMoisture=clamp(Number(source.minMoisture)||0,0,1);
      const maxMoisture=clamp(Number(source.maxMoisture??1),0,1);
      if(minTemperature>maxTemperature||minMoisture>maxMoisture)continue;
      const minY=Number.isFinite(Number(source.minY))?clamp(Number(source.minY),WORLD_MIN_Y,WORLD_MAX_Y):WORLD_MIN_Y;
      const maxY=Number.isFinite(Number(source.maxY))?clamp(Number(source.maxY),minY,WORLD_MAX_Y):WORLD_MAX_Y;
      terrainModifiers.push({
        id:id+':'+modifierId,profile,minTemperature,maxTemperature,minMoisture,maxMoisture,minY,maxY,
        strength:clamp(Number(source.strength)||0,0,8),
        scale:clamp(Number(source.scale)||0.012,0.002,0.05),
        seedSalt:modTextSeed(id+':terrain:'+modifierId)
      });
    }

    const record=Object.freeze({
      id, name:String(definition.name||id).slice(0,60),
      version:String(definition.version||'1.0.0').slice(0,24),
      blocks:allocated, recipes, worldFeatures, entities, structures, biomes, terrainModifiers,
      onWorldReady:typeof definition.onWorldReady==='function'?definition.onWorldReady:null
    });
    registeredMods.set(id,record);
    return {
      id:record.id,name:record.name,version:record.version,
      blocks:allocated.map(block=>({...block})),
      recipes:recipes.length,worldFeatures:worldFeatures.length,
      entities:entities.length,structures:structures.length,biomes:biomes.length,terrainModifiers:terrainModifiers.length
    };
  }
  async function loadMod(url) {
    if(typeof url!=='string'||!url.trim()) throw new TypeError('loadMod requires a module URL.');
    const resolved=new URL(url,ENGINE_SCRIPT_URL);
    if(resolved.origin!==global.location.origin && resolved.protocol!=='chrome-extension:') throw new Error('Mods must be loaded from the same origin or installed extension.');
    const module=await import(resolved.href);
    const definition=module.default||module.mod;
    if(!definition) throw new Error('Mod module must export a default definition or named mod export.');
    return registerMod(definition);
  }

  const FACE_DATA = [
    // direction, corners, shade
    { d: [ 1, 0, 0], v: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]], s: 0.82 },
    { d: [-1, 0, 0], v: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]], s: 0.72 },
    { d: [ 0, 1, 0], v: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], s: 1.00 },
    { d: [ 0,-1, 0], v: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], s: 0.52 },
    { d: [ 0, 0, 1], v: [[1,0,1],[1,1,1],[0,1,1],[0,0,1]], s: 0.88 },
    { d: [ 0, 0,-1], v: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]], s: 0.76 }
  ];

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function floorDiv(value, divisor) { return Math.floor(value / divisor); }
  function mod(value, divisor) { return ((value % divisor) + divisor) % divisor; }
  function isWaterBlock(id) { return id === 64 || (id >= 116 && id <= 122); }
  function isOreBlock(id) { return [8,13,14,15,16,79,80,81,82,83,84,85,86].includes(id); }
  function waterLevelOf(id) { return id === 64 ? 0 : (id >= 116 && id <= 121 ? id - 115 : id === 122 ? 7 : 99); }
  function waterBlockForLevel(level) { return level <= 0 ? 64 : level <= 6 ? 115 + level : 122; }
  function waterSurfaceHeight(id) {
    // Eight visibly distinct fluid stages, with a smoother taper toward the
    // shallow edge instead of the old evenly stepped block profile.
    const heights = [1.0, 0.86, 0.72, 0.58, 0.44, 0.30, 0.17, 0.06];
    return heights[waterLevelOf(id)] || 1.0;
  }
  function key2(x, z) { return x + ',' + z; }
  function key3(x, y, z) { return x + ',' + y + ',' + z; }

  function hash2(x, z, seed) {
    let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed | 0, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function hash3(x, y, z, seed) {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2246822519) ^ Math.imul(seed | 0, 3266489917);
    n = Math.imul(n ^ (n >>> 15), 2246822519);
    return ((n ^ (n >>> 13)) >>> 0) / 4294967295;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function valueNoise(x, z, seed) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = smooth(x - ix), fz = smooth(z - iz);
    const a = hash2(ix, iz, seed);
    const b = hash2(ix + 1, iz, seed);
    const c = hash2(ix, iz + 1, seed);
    const d = hash2(ix + 1, iz + 1, seed);
    const ab = a + (b - a) * fx;
    const cd = c + (d - c) * fx;
    return ab + (cd - ab) * fz;
  }

  // Smooth deterministic 3D value noise. World-space coordinates keep caves
  // continuous across chunk boundaries instead of creating separate cave chunks.
  function valueNoise3(x, y, z, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const fz = smooth(z - iz);

    const c000 = hash3(ix,     iy,     iz,     seed);
    const c100 = hash3(ix + 1, iy,     iz,     seed);
    const c010 = hash3(ix,     iy + 1, iz,     seed);
    const c110 = hash3(ix + 1, iy + 1, iz,     seed);
    const c001 = hash3(ix,     iy,     iz + 1, seed);
    const c101 = hash3(ix + 1, iy,     iz + 1, seed);
    const c011 = hash3(ix,     iy + 1, iz + 1, seed);
    const c111 = hash3(ix + 1, iy + 1, iz + 1, seed);

    const x00 = c000 + (c100 - c000) * fx;
    const x10 = c010 + (c110 - c010) * fx;
    const x01 = c001 + (c101 - c001) * fx;
    const x11 = c011 + (c111 - c011) * fx;
    const y0 = x00 + (x10 - x00) * fy;
    const y1 = x01 + (x11 - x01) * fy;

    return y0 + (y1 - y0) * fz;
  }

  function mat4Identity() {
    return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
  }

  function mat4Multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function mat4Perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    const out = new Float32Array(16);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = (2 * far * near) * nf;
    return out;
  }

  function mat4LookAt(eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    const out = mat4Identity();
    out[0] = xx; out[1] = yx; out[2] = zx;
    out[4] = xy; out[5] = yy; out[6] = zy;
    out[8] = xz; out[9] = yz; out[10] = zz;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    return out;
  }

  function applyBuiltinTexturePreset(canvas, preset) {
    if (!canvas || preset === 'classic') return;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
    const image=ctx.getImageData(0,0,canvas.width,canvas.height),data=image.data;
    const presets={
      lush:{r:1.015,g:1.075,b:0.965,s:1.045},
      sunlit:{r:1.075,g:1.025,b:0.945,s:1.035},
      deepstone:{r:0.945,g:0.965,b:1.055,s:0.96}
    };
    const p=presets[preset];if(!p)return;
    for(let id=1;id<=255;id++){
      if(id===11||id===31||id===64||id===87||(id>=116&&id<=122))continue;
      const col=(id-1)%8,row=Math.floor((id-1)/8);
      for(let y=row*32+8;y<row*32+24;y++)for(let x=col*32+8;x<col*32+24;x++){
        const at=(y*canvas.width+x)*4,r=data[at],g=data[at+1],b=data[at+2],grey=(r+g+b)/3;
        data[at]=clamp((grey+(r-grey)*p.s)*p.r,0,255);
        data[at+1]=clamp((grey+(g-grey)*p.s)*p.g,0,255);
        data[at+2]=clamp((grey+(b-grey)*p.s)*p.b,0,255);
      }
    }
    ctx.putImageData(image,0,0);
  }

  // Every block uses a native 16x16 pixel tile inside a guttered 8x32 atlas.
  function createBlockAtlas() {
    const cols = 8;
    const rows = 32;
    const tile = 16;
    const slot = 32;
    const gutter = 8;
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = cols * tile;
    sourceCanvas.height = rows * tile;
    const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not create the PicoCraft block texture atlas.');
    ctx.imageSmoothingEnabled = false;

    const base = {
      1: '#579447', 2: '#795238', 3: '#777a7d', 4: '#79512e',
      5: '#39783b', 6: '#c7b77d', 7: '#383a3d', 8: '#777a7d',
      9: '#ae814b', 10: '#696d70', 11: '#a7d5df', 12: '#a36e2b',
      13: '#777a7d', 14: '#777a7d', 15: '#777a7d', 16: '#777a7d',
      17: '#80542e', 18: '#a47745', 19: '#a47745', 20: '#777a7d',
      21: '#b6bbc0', 22: '#bd6d73', 23: '#8f4c43', 24: '#b87970',
      25: '#a47745', 26: '#777a7d', 27: '#b6bbc0', 28: '#e8f2f7',
      29: '#c7ad78', 30: '#397447', 31: '#9bcfe3', 32: '#64785a', 33: '#28583e',
      34: '#777a7d', 35: '#bfc5cc', 36: '#e7ba39', 37: '#bd7245',
      98: '#8a603c', 99: '#946a3e', 100: '#80603b', 101: '#d8a83d', 102: '#e8b85b',
      134: '#9aa5ae', 135: '#3e83b5',
      145: '#35d5d0', 146: '#35d5d0', 147: '#35d5d0', 148: '#35d5d0', 149: '#35d5d0',
      136: '#4d8c3d', 137: '#397b46', 138: '#d83c36', 139: '#e8e4cf',
      140: '#5d91d1', 141: '#8b6940', 142: '#40864e', 143: '#d98bb5',
      103: '#777d83', 104: '#8b7659', 105: '#8b8e91', 106: '#a18a64', 107: '#9a805c',
      108: '#5e9560', 109: '#b66d45', 110: '#986b40', 111: '#a47a4b', 112: '#b18a59',
      113: '#c99549', 114: '#ffd27a', 115: '#b39a70',
      88: '#b85a61', 89: '#cf8044', 90: '#527fa7', 91: '#8964a0', 92: '#5d9689',
      93: '#a7c7b2', 94: '#397b51', 95: '#2d6847', 96: '#b5a34c', 97: '#d9c6a9',
      38: '#a64f35', 39: '#78402c', 40: '#a85d45',
      41: '#aeb6c0', 42: '#aeb6c0', 43: '#aeb6c0', 44: '#aeb6c0',
      45: '#d94a4a', 46: '#e98235', 47: '#e6cc45', 48: '#91c94a',
      49: '#3e984c', 50: '#37b8b8', 51: '#64a9e3', 52: '#3e55c4',
      53: '#8651bd', 54: '#c34aab', 55: '#e98ba8', 56: '#282a2d',
      57: '#b84b4e', 58: '#a47745', 59: '#777a7d', 60: '#b6bbc0',
      61: '#a47745', 62: '#777a7d', 63: '#b6bbc0', 64: '#2879bd',
      65: '#d9d0ad', 66: '#579b54', 67: '#594635', 68: '#85847e', 69: '#19a86a',
      70: '#e8e7df', 71: '#b2b3b4', 72: '#64676a', 73: '#805437',
      74: '#41464b', 75: '#50565c', 76: '#4b5157', 77: '#42484e', 78: '#393f45',
      79: '#41464b', 80: '#41464b', 81: '#41464b', 82: '#41464b', 83: '#41464b',
      84: '#41464b', 85: '#41464b', 86: '#41464b', 87: '#dce2e3',
      116: '#2879bd', 117: '#2879bd', 118: '#2879bd', 119: '#2879bd',
      120: '#2879bd', 121: '#2879bd', 122: '#2879bd',
      123: '#426d3a', 124: '#d6a53c', 125: '#8b6650', 126: '#a47a5e',
      144: '#79200a',
      127: '#8e544c', 128: '#d98bb5', 129: '#e8a7c7', 130: '#bd622d',
      131: '#986b40', 132: '#986b40', 133: '#986b40'
    };

    for (const [rawId, block] of Object.entries(BLOCKS)) {
      const id = Number(rawId);
      if (id >= 200 && block && Array.isArray(block.color)) base[id] = '#' + block.color.map(channel => Math.round(clamp(channel,0,1)*255).toString(16).padStart(2,'0')).join('');
    }
    const oreFlecks = {
      8: ['#20272d', '#35414a', '#11171d'],
      13: ['#a96543', '#e4a77b', '#75432f'],
      14: ['#d99b18', '#ffe36b', '#9e6810'],
      15: ['#19aeb9', '#b1fff6', '#08717f'],
      16: ['#b65b32', '#f5a36d', '#73391f'],
      79: ['#161e28', '#283747', '#0d131b'],
      80: ['#945b43', '#d99b79', '#673c32'],
      81: ['#c28b20', '#ffe16a', '#805a12'],
      82: ['#118eaa', '#a6faff', '#075c76'],
      83: ['#a94e2e', '#e98e5d', '#6e3327'],
      84: ['#4da9d8', '#c1f1ff', '#28658d'],
      85: ['#38b9e8', '#c1f6ff', '#236c9d'],
      86: ['#8050b7', '#d4aaff', '#38235f']
    };

    function rect(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }

    function rnd(x, y, id) {
      return hash2(x + id * 17, y - id * 31, 0x4f31 + id * 113);
    }

    for (let id = 1; id <= 255; id++) {
      const col = (id - 1) % cols;
      const row = Math.floor((id - 1) / cols);
      const ox = col * tile;
      const oy = row * tile;
      rect(ox, oy, tile, tile, base[id] || '#777a7d');

      if ((id >= 45 && id <= 56) || (id >= 70 && id <= 73)) {
        // Even, restrained woven bands keep wool clean and readable.
        for (let y = 2; y < 16; y += 4) {
          rect(ox + 1, oy + y, 14, 1, '#00000012');
          rect(ox + 2, oy + y + 1, 12, 1, '#ffffff18');
        }
        rect(ox + 1, oy + 1, 14, 1, '#ffffff20');
        rect(ox + 1, oy + 14, 14, 1, '#00000018');
      } else if (id === 57) {
        // Bed tile: timber base, bright blanket and a pale pillow strip.
        rect(ox + 1, oy + 9, 14, 5, '#684a37');
        rect(ox + 1, oy + 5, 14, 5, '#d84b52');
        rect(ox + 2, oy + 3, 5, 4, '#f2eee0');
        rect(ox + 8, oy + 5, 6, 2, '#f46b70');
        rect(ox + 1, oy + 14, 2, 1, '#3f2a22');
        rect(ox + 13, oy + 14, 2, 1, '#3f2a22');
      } else if (oreFlecks[id]) {
        // Mineral seams are irregular connected pixel clusters, with a bright
        // crystal edge, a darker underside and host-rock cracks around each vein.
        const deepslateOre = id >= 79;
        const rock = deepslateOre ? ['#343a42','#4b535c','#242a32'] : ['#555b5e','#777d80','#969b9d'];
        for (let py = 0; py < 16; py++) {
          for (let px = 0; px < 16; px++) {
            const noise = rnd(px, py, id + 0x31);
            if (noise > 0.88) rect(ox + px, oy + py, 1, 1, rock[2]);
            else if (noise < 0.10) rect(ox + px, oy + py, 1, 1, rock[1]);
          }
        }
        const colors = oreFlecks[id];
        const crystalCount = id === 15 || id === 82 || id >= 84 ? 4 : 5;
        for (let k = 0; k < crystalCount; k++) {
          const cx = 2 + Math.floor(rnd(k, id, 0x401) * 12);
          const cy = 2 + Math.floor(rnd(id, k, 0x702) * 12);
          const horizontal = rnd(k + 4, id, 0x721) > 0.48;
          const length = 2 + Math.floor(rnd(id + 7, k, 0x922) * 3);
          const tint = colors[k % colors.length];
          const shade = colors[(k + 2) % colors.length];
          // A connected, slightly jagged mineral vein rather than isolated squares.
          for (let n = -Math.floor(length / 2); n <= Math.ceil(length / 2); n++) {
            const px = cx + (horizontal ? n : (n % 2));
            const py = cy + (horizontal ? (n % 2) : n);
            if (px < 1 || px > 14 || py < 1 || py > 14) continue;
            rect(ox + px, oy + py, 2, 2, tint);
            if (n % 2 === 0) rect(ox + px + (horizontal ? 0 : 1), oy + py + (horizontal ? 1 : 0), 1, 1, shade);
          }
          // Mineral highlight pixel and a dark rim make each deposit read clearly.
          const hx = Math.max(1, Math.min(14, cx - 1));
          const hy = Math.max(1, Math.min(14, cy - 1));
          rect(ox + hx, oy + hy, 1, 1, colors[(k + 1) % colors.length]);
          if (cx + 2 < 15 && cy + 2 < 15) rect(ox + cx + 2, oy + cy + 2, 1, 1, deepslateOre ? '#1d242b' : '#454a4d');
        }
      } else if (id === 144) {
        // Hot lava tile: dark cooled crust, orange molten channels and yellow cores.
        rect(ox, oy, 16, 16, '#6d1b08');
        for (let py = 0; py < 16; py += 4) rect(ox, oy + py, 16, 1, '#9b2e0b');
        rect(ox + 1, oy + 2, 5, 2, '#c94a0b');
        rect(ox + 3, oy + 3, 5, 2, '#ff7a12');
        rect(ox + 7, oy + 1, 3, 3, '#ff9d1c');
        rect(ox + 9, oy + 6, 6, 2, '#d84b0a');
        rect(ox + 10, oy + 7, 4, 2, '#ff8b12');
        rect(ox + 1, oy + 9, 6, 2, '#d74708');
        rect(ox + 2, oy + 10, 4, 2, '#ff9415');
        rect(ox + 7, oy + 12, 7, 2, '#c23a08');
        rect(ox + 8, oy + 12, 4, 2, '#ff7410');
        rect(ox + 5, oy + 6, 2, 2, '#ffd34a');
        rect(ox + 12, oy + 3, 2, 2, '#ffd34a');
        rect(ox + 4, oy + 13, 2, 1, '#ffbd32');
      } else if (id === 1) {
        // Grass top: broad, tidy colour patches instead of noisy speckles.
        rect(ox + 2, oy + 2, 5, 3, '#4d873d');
        rect(ox + 9, oy + 4, 5, 4, '#4d873d');
        rect(ox + 4, oy + 10, 4, 3, '#4d873d');
        rect(ox + 10, oy + 11, 3, 2, '#85b95a');
        rect(ox + 1, oy + 1, 3, 1, '#85b95a');
      } else if (id === 2 || id === 3 || id === 6 || id === 7 || id === 10) {
        const stoneLike = id === 3 || id === 10 || id === 7;
        const lightPatch = stoneLike ? '#96999b' : '#a17a54';
        const darkPatch = stoneLike ? '#55595c' : '#65452f';
        rect(ox + 2, oy + 3, 3, 2, lightPatch);
        rect(ox + 10, oy + 2, 2, 3, darkPatch);
        rect(ox + 7, oy + 9, 4, 2, lightPatch);
        rect(ox + 2, oy + 12, 2, 2, darkPatch);
        rect(ox + 12, oy + 12, 2, 1, lightPatch);
        if (id === 10) {
          for (let y = 0; y < 16; y += 5) rect(ox, oy + y, 16, 1, '#4e5255');
          for (let x = 0; x < 16; x += 6) rect(ox + x, oy, 1, 16, '#4e5255');
        }
      } else if (id === 4) {
        for (let x = 2; x < 16; x += 4) rect(ox + x, oy, 1, 16, '#55391f');
        rect(ox + 1, oy + 2, 1, 5, '#a67849');
        rect(ox + 10, oy + 9, 1, 5, '#a67849');
      } else if ([5,33,66,128,130,150].includes(id)) {
        // Leaf blocks use individual pixel clusters with transparent gaps,
        // layered highlights and darker edges instead of a few flat blobs.
        ctx.clearRect(ox, oy, tile, tile);
        const leafPalettes = {
          5:   ['#285532','#3f793d','#68a34b','#a1c96a'],
          33:  ['#173e32','#285c43','#477d52','#83a96a'],
          66:  ['#496d35','#709848','#9dbd60','#c7dc83'],
          128: ['#843e5c','#b7577b','#df8baa','#f5c2d4'],
          130: ['#793b20','#a95025','#d77b32','#f2b34e'],
          150: ['#4b642b','#687d35','#899746','#b6bd63']
        };
        const palette = leafPalettes[id] || leafPalettes[5];
        const clusters = [[1,1],[7,1],[13,1],[4,7],[10,7],[1,13],[7,13],[13,13]];
        for (const [cx, cy] of clusters) {
          for (let dy = -3; dy <= 3; dy++) {
            for (let dx = -3; dx <= 3; dx++) {
              const x = cx + dx, y = cy + dy;
              if (x < 0 || x >= 16 || y < 0 || y >= 16) continue;
              const distance = Math.abs(dx) + Math.abs(dy);
              if (distance > 3) continue;
              const detail = rnd(x + cx * 3, y + cy * 5, id + 0x51);
              if (distance === 3 && detail < 0.42) continue;
              if (distance === 2 && detail < 0.08) continue;
              let shade = distance === 0 ? 3 : distance === 1 ? 2 : distance === 2 ? 1 : 0;
              if (detail > 0.94 && shade > 0) shade--;
              rect(ox + x, oy + y, 1, 1, palette[shade]);
            }
          }
        }
        // Tiny dark branch pixels make the foliage read as layered leaves.
        for (const [vx, vy] of [[3,4],[9,4],[6,10],[12,10],[3,14],[10,14]]) {
          rect(ox + vx, oy + vy, 1, 1, palette[0]);
        }
      } else if (id === 9) {
        for (let y = 3; y < 16; y += 5) rect(ox, oy + y, 16, 1, '#79552f');
        rect(ox + 4, oy + 1, 1, 2, '#d0a46b');
        rect(ox + 12, oy + 7, 1, 2, '#d0a46b');
      } else if (id === 11) {
        rect(ox + 2, oy + 2, 2, 12, '#d3f1f2');
        rect(ox + 3, oy + 2, 1, 12, '#efffff');
        rect(ox + 11, oy + 5, 2, 1, '#8abcc8');
      } else if (id === 17) {
        rect(ox, oy, 16, 3, '#5a3921');
        rect(ox + 3, oy + 4, 10, 8, '#a87941');
        rect(ox + 4, oy + 5, 8, 6, '#d0a05b');
        rect(ox + 6, oy + 6, 4, 4, '#80512d');
      } else if ([19,20,21,25,26,27,58,59,60,61,62,63,146,147,148,149].includes(id)) {
        // Clear, classic pixel-art tool silhouettes: dark wooden handle,
        // shaped head/blade, and restrained highlights (no rounded blobs).
        const tier = ([19,25,58,61].includes(id) ? 1 : [20,26,59,62].includes(id) ? 2 : [146,147,148,149].includes(id) ? 4 : 3);
        const wood = '#80512e';
        const woodLight = '#b27b45';
        const woodDark = '#51331f';
        const head = tier === 1 ? '#c28a4b' : tier === 2 ? '#858d94' : tier === 4 ? '#35d5d0' : '#cbd3da';
        const headLight = tier === 1 ? '#e0b36b' : tier === 2 ? '#c0c6ca' : tier === 4 ? '#bafff7' : '#ffffff';
        const headDark = tier === 1 ? '#80552e' : tier === 2 ? '#555d64' : tier === 4 ? '#137d88' : '#78838d';
        const isSword = (id >= 25 && id <= 27) || id === 147;
        const isPick = (id >= 19 && id <= 21) || id === 146;
        const isAxe = (id >= 58 && id <= 60) || id === 148;
        const isShovel = (id >= 61 && id <= 63) || id === 149;
        if (isSword) {
          // Diagonal blade with a distinct guard, grip and pommel.
          for (let k = 0; k < 8; k++) rect(ox + 3 + k, oy + 2 + k, 2, 2, head);
          for (let k = 0; k < 7; k++) rect(ox + 3 + k, oy + 2 + k, 1, 1, headLight);
          rect(ox + 8, oy + 8, 5, 1, woodDark);
          rect(ox + 7, oy + 9, 5, 1, headDark);
          rect(ox + 8, oy + 10, 2, 4, wood);
          rect(ox + 9, oy + 10, 1, 3, woodLight);
          rect(ox + 7, oy + 14, 3, 1, woodDark);
        } else {
          // Handle is a clean diagonal, with a visible highlight edge.
          for (let k = 0; k < 10; k++) {
            rect(ox + 4 + k, oy + 5 + k, 2, 2, wood);
            rect(ox + 4 + k, oy + 5 + k, 1, 2, woodLight);
          }
          if (isPick) {
            // Wide curved-looking but square-stepped pick head.
            rect(ox + 2, oy + 2, 12, 2, head);
            rect(ox + 1, oy + 3, 3, 2, head);
            rect(ox + 5, oy + 3, 7, 2, head);
            rect(ox + 3, oy + 2, 9, 1, headLight);
            rect(ox + 1, oy + 4, 2, 1, headDark);
            rect(ox + 12, oy + 3, 2, 1, headDark);
          } else if (isAxe) {
            rect(ox + 3, oy + 2, 7, 2, head);
            rect(ox + 2, oy + 3, 8, 3, head);
            rect(ox + 4, oy + 2, 5, 1, headLight);
            rect(ox + 2, oy + 4, 2, 2, headDark);
            rect(ox + 9, oy + 3, 2, 2, headDark);
          } else if (isShovel) {
            rect(ox + 5, oy + 1, 5, 2, head);
            rect(ox + 4, oy + 3, 7, 4, head);
            rect(ox + 5, oy + 2, 4, 1, headLight);
            rect(ox + 5, oy + 6, 5, 1, headDark);
          }
        }
      } else if (id === 28) {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const r = rnd(x, y, id);
          if (r > 0.82) rect(ox + x, oy + y, 1, 1, '#c8dce8');
          else if (r < 0.08) rect(ox + x, oy + y, 1, 1, '#ffffff');
        }
      } else if (id === 29) {
        for (let y = 3; y < 16; y += 5) rect(ox, oy + y, 16, 1, '#a88c5b');
        for (let x = 2; x < 16; x += 6) rect(ox + x, oy + 5, 1, 3, '#d8c18c');
        rect(ox + 3, oy + 11, 2, 1, '#b79d6b');
        rect(ox + 11, oy + 1, 2, 1, '#dfc995');
      } else if (id === 30) {
        rect(ox + 3, oy, 1, 16, '#285b37');
        rect(ox + 12, oy, 1, 16, '#285b37');
        rect(ox + 4, oy + 3, 8, 1, '#4e9650');
        rect(ox + 4, oy + 10, 8, 1, '#4e9650');
        rect(ox + 1, oy + 5, 2, 1, '#d9e2b0');
        rect(ox + 13, oy + 12, 2, 1, '#d9e2b0');
      } else if (id === 31) {
        rect(ox + 2, oy + 1, 2, 12, '#d8f3fa');
        rect(ox + 3, oy + 1, 1, 12, '#ffffff');
        rect(ox + 10, oy + 6, 4, 1, '#79b8d2');
        rect(ox + 12, oy + 3, 1, 8, '#bfe8f3');
      } else if (id === 32) {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const r = rnd(x, y, id);
          if (r > 0.78) rect(ox + x, oy + y, 1, 1, '#87916a');
          else if (r < 0.10) rect(ox + x, oy + y, 1, 1, '#465342');
        }
        rect(ox + 3, oy + 4, 3, 2, '#557b49');
        rect(ox + 10, oy + 11, 3, 2, '#557b49');
      } else if (id === 34) {
        // Furnace front: dark stone casing with a warm firebox.
        rect(ox + 2, oy + 2, 12, 12, '#44484b');
        rect(ox + 4, oy + 4, 8, 8, '#202326');
        rect(ox + 5, oy + 8, 6, 3, '#e18431');
        rect(ox + 6, oy + 6, 4, 4, '#ffd35b');
        rect(ox + 1, oy + 1, 14, 1, '#969b9e');
        rect(ox + 1, oy + 14, 14, 1, '#292d30');
      } else if ([110,131,132,133].includes(id)) {
        // Oak door: four vertical boards, framed inset panels, a small glazed
        // upper window, brass handle and dark iron hinges.
        rect(ox,oy,16,16,'#674329');
        rect(ox+1,oy,14,16,'#93643b');
        rect(ox+3,oy,3,16,'#a87949');
        rect(ox+7,oy,3,16,'#79502f');
        rect(ox+11,oy,3,16,'#a06f40');
        rect(ox+1,oy,1,16,'#4e321f');
        rect(ox+14,oy,1,16,'#4e321f');
        rect(ox+2,oy+1,12,1,'#c08c55');
        rect(ox+2,oy+14,12,1,'#4c301e');
        // Upper four-pane window with a thick wooden surround.
        rect(ox+4,oy+2,8,4,'#4d3827');
        rect(ox+5,oy+3,2,2,'#83b9c9');
        rect(ox+9,oy+3,2,2,'#a8d7df');
        rect(ox+7,oy+3,1,3,'#493522');
        rect(ox+5,oy+5,6,1,'#d0a06a');
        // Middle and lower recessed panels.
        rect(ox+3,oy+7,10,3,'#573820');
        rect(ox+4,oy+8,8,1,'#b17b46');
        rect(ox+3,oy+11,10,3,'#573820');
        rect(ox+4,oy+12,8,1,'#a87542');
        rect(ox+2,oy+6,12,1,'#c18a51');
        rect(ox+2,oy+10,12,1,'#59391f');
        // Hinges and a bright handle on the latch side.
        rect(ox+2,oy+3,1,2,'#343638');
        rect(ox+2,oy+12,1,2,'#343638');
        rect(ox+12,oy+8,2,2,'#d5a842');
        rect(ox+12,oy+8,1,1,'#fff0a0');
      } else if (id === 18) {
        // Detailed bark tile: an irregular grain base with a tapered, split-cut
        // twig, alternating bark bands, a knot and a bright wood edge.
        rect(ox,oy,16,16,'#654329');
        for (let py=1;py<16;py+=3) {
          rect(ox+1,oy+py,14,1,'#79502f');
          if (py%2) rect(ox+3,oy+py+1,2,1,'#8e6038');
          else rect(ox+10,oy+py+1,3,1,'#4b321f');
        }
        const twig=[[6,1],[6,2],[5,3],[6,4],[7,5],[7,6],[8,7],[8,8],[9,9],[9,10],[10,11],[10,12],[11,13],[11,14]];
        for(const [tx,ty] of twig){
          rect(ox+tx-1,oy+ty,4,2,'#432b1a');
          rect(ox+tx,oy+ty,2,2,'#a97845');
          rect(ox+tx,oy+ty,1,1,'#d1a16a');
        }
        rect(ox+4,oy+2,2,1,'#e0bc88'); rect(ox+5,oy+3,1,1,'#f0d09a');
        rect(ox+9,oy+8,2,2,'#5b3922'); rect(ox+10,oy+8,1,1,'#c18a51');
        rect(ox+11,oy+14,3,1,'#d6b17c'); rect(ox+12,oy+15,2,1,'#3f291a');
      } else if (id === 35 || id === 36 || id === 37) {
        const metal = id === 35 ? '#d7dde2' : id === 36 ? '#ffe06a' : '#e2925c';
        const shade = id === 35 ? '#7e8992' : id === 36 ? '#a8791e' : '#884a32';
        const deep = id === 35 ? '#59636c' : id === 36 ? '#805718' : '#633624';
        rect(ox+2,oy+6,12,5,deep); rect(ox+3,oy+5,10,6,shade);
        rect(ox+4,oy+4,8,6,metal); rect(ox+5,oy+3,6,7,metal);
        rect(ox+5,oy+4,5,1,'#ffffff'); rect(ox+4,oy+10,8,1,shade);
        rect(ox+3,oy+7,1,2,deep); rect(ox+12,oy+7,1,2,deep);
        rect(ox+7,oy+5,2,1,id===35?'#f7fbff':id===36?'#fff3a7':'#ffc092');
        rect(ox+6,oy+11,4,1,deep);
      } else if (id >= 22 && id <= 24) {
        // Raw meat cuts have pale fat edges and distinct marbling pixels.
        const meat = id===22?'#e98b91':id===23?'#a94e49':'#d7837d';
        rect(ox+3,oy+5,10,7,'#f1d8d0'); rect(ox+4,oy+4,8,8,meat);
        rect(ox+5,oy+3,6,2,'#f5c5bd'); rect(ox+4,oy+10,8,2,'#8e4544');
        rect(ox+6,oy+5,2,2,'#f5b0aa'); rect(ox+10,oy+8,2,2,'#f5b0aa');
        rect(ox+3,oy+7,2,3,'#f7e7dc'); rect(ox+11,oy+4,2,2,'#f7e7dc');
      } else if (id >= 38 && id <= 40) {
        const cooked = id === 38 ? '#b65a37' : id === 39 ? '#743b2d' : '#a85d46';
        rect(ox + 3, oy + 5, 10, 6, '#5c3028');
        rect(ox + 4, oy + 4, 8, 7, cooked);
        rect(ox + 6, oy + 3, 4, 2, '#d88a55');
        rect(ox + 6, oy + 8, 4, 1, '#e0a06b');
        rect(ox+4,oy+5,2,1,'#f0b37b'); rect(ox+9,oy+9,3,1,'#71392b');
        rect(ox+7,oy+3,2,1,'#f7c18b');
      } else if (id >= 41 && id <= 44) {
        const metal = '#c5cbd1';
        const shade = '#69737e';
        if (id === 41) {
          rect(ox + 3, oy + 5, 10, 7, metal); rect(ox + 4, oy + 3, 8, 3, metal);
          rect(ox + 5, oy + 8, 6, 2, shade); rect(ox + 2, oy + 10, 12, 2, shade);
        } else if (id === 42) {
          rect(ox + 4, oy + 3, 8, 10, metal); rect(ox + 2, oy + 4, 3, 5, metal);
          rect(ox + 11, oy + 4, 3, 5, metal); rect(ox + 7, oy + 4, 2, 7, shade);
        } else if (id === 43) {
          rect(ox + 3, oy + 3, 10, 5, metal); rect(ox + 4, oy + 7, 3, 7, metal);
          rect(ox + 9, oy + 7, 3, 7, metal); rect(ox + 7, oy + 7, 2, 5, shade);
        } else {
          rect(ox + 3, oy + 7, 4, 5, metal); rect(ox + 9, oy + 7, 4, 5, metal);
          rect(ox + 2, oy + 11, 6, 2, shade); rect(ox + 8, oy + 11, 6, 2, shade);
        }
        rect(ox+4,oy+4,2,1,'#f7fbff'); rect(ox+10,oy+4,2,1,'#f7fbff');
        rect(ox+7,oy+7,2,2,'#7f8b96'); rect(ox+3,oy+13,2,1,'#4f5b66');
      } else if (id === 64 || (id >= 116 && id <= 122)) {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const r = rnd(x, y, id);
          if (r > 0.78) rect(ox + x, oy + y, 1, 1, '#66b6e4');
          else if (r < 0.12) rect(ox + x, oy + y, 1, 1, '#15528e');
        }
        rect(ox + 2, oy + 3, 5, 1, '#b8e9ff'); rect(ox + 9, oy + 10, 5, 1, '#b8e9ff');
      } else if (id === 65) {
        rect(ox + 1, oy, 14, 16, '#ded5ba');
        for (let x = 3; x < 16; x += 5) rect(ox + x, oy, 1, 16, '#a99d7d');
        rect(ox + 2, oy + 3, 3, 2, '#867a62'); rect(ox + 10, oy + 11, 3, 2, '#867a62');
      } else if (id === 66) {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const r = rnd(x, y, id);
          if (r > 0.78) rect(ox + x, oy + y, 1, 1, '#8bc56b');
          else if (r < 0.12) rect(ox + x, oy + y, 1, 1, '#28653b');
        }
      } else if (id === 67 || id === 68) {
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const r = rnd(x, y, id);
          if (r > 0.83) rect(ox + x, oy + y, 1, 1, id === 67 ? '#80674d' : '#b0aea5');
          else if (r < 0.12) rect(ox + x, oy + y, 1, 1, id === 67 ? '#30271f' : '#5d5c57');
        }
      } else if (id === 145) {
        // A faceted cyan diamond item, distinct from diamond ore seams.
        rect(ox+5,oy+1,6,2,'#d7fffb');
        rect(ox+3,oy+3,10,3,'#8ef4ec');
        rect(ox+2,oy+6,12,4,'#39c9ca');
        rect(ox+4,oy+10,8,3,'#168f9c');
        rect(ox+6,oy+13,4,2,'#0e6475');
        rect(ox+5,oy+3,2,6,'#efffff');
        rect(ox+9,oy+5,2,5,'#b4fff7');
      } else if (id === 69) {
        // Emerald shard: crisp green facets for the Bedwars currency icon.
        rect(ox + 5, oy + 2, 6, 2, '#b8ffcf');
        rect(ox + 3, oy + 4, 10, 5, '#35d68a');
        rect(ox + 4, oy + 9, 8, 3, '#14975c');
        rect(ox + 6, oy + 12, 4, 2, '#087346');
        rect(ox + 5, oy + 4, 2, 4, '#e1ffeb');
        rect(ox + 8, oy + 5, 3, 5, '#20b976');
      }
      else if (id >= 74 && id <= 78) {
        // Restrained layered deepslate patterns; each variant remains readable at 4x4 scale.
        for (let y = 1; y < 16; y += 4) rect(ox + 1, oy + y, 14, 1, id === 77 ? '#30363b' : '#596067');
        for (let x = 2; x < 16; x += 5) rect(ox + x, oy + 2, 1, 12, '#343a40');
        if (id === 77 || id === 78) {
          for (let y = 0; y < 16; y += 8) for (let x = 0; x < 16; x += 8) rect(ox + x, oy + y, 7, 1, '#666d73');
        }
      } else if (id === 134 || id === 135) {
        // Small metal bucket icon; the filled version has a visible water band.
        rect(ox + 3, oy + 4, 10, 2, '#cbd3da');
        rect(ox + 4, oy + 6, 8, 7, '#89949d');
        rect(ox + 5, oy + 7, 6, 5, id === 135 ? '#3289c6' : '#58636d');
        rect(ox + 4, oy + 13, 8, 1, '#59636c');
        rect(ox + 2, oy + 3, 1, 2, '#dce4e9');
        rect(ox + 13, oy + 3, 1, 2, '#dce4e9');
        rect(ox + 3, oy + 2, 10, 1, '#8e9ba5');
        rect(ox + 5, oy + 1, 1, 2, '#bdc8d0');
        rect(ox + 10, oy + 1, 1, 2, '#bdc8d0');
      } else if ((id >= 136 && id <= 143) || (BLOCKS[id] && BLOCKS[id].model === 'plant')) {
        // Alpha-cut plant tiles: stems and petals float over the world instead
        // of displaying a solid square card behind each tuft.
        ctx.clearRect(ox,oy,tile,tile);
        if(id===142){
          rect(ox+3,oy+4,10,8,'#438b50');
          rect(ox+5,oy+5,6,6,'#68aa60');
          rect(ox+7,oy+6,2,3,'#2d6d3c');
          rect(ox+11,oy+4,2,2,'#8dc878');
        }else{
          const modPlant = id >= 200;
          const customPlantColor = BLOCKS[id] && Array.isArray(BLOCKS[id].color)
            ? '#' + BLOCKS[id].color.map(channel=>Math.round(clamp(channel,0,1)*255).toString(16).padStart(2,'0')).join('')
            : '#65a64d';
          const stem=id===141?'#87633c':'#397c3e';
          for(let k=0;k<4;k++){
            const x=3+k*3,top=4+(k%2)*2;
            rect(ox+x,oy+top,1,16-top,stem);
            rect(ox+x-2,oy+top+2,3,2,modPlant?customPlantColor:id===138?'#d83c36':id===139?'#eee9d6':id===140?'#6c9fe2':id===143?'#df8ab9':id===141?'#a4814e':'#6aa64c');
            rect(ox+x-1,oy+15,3,1,stem);
          }
          if(modPlant||id===138||id===139||id===140||id===143){
            const bloom=modPlant?customPlantColor:id===138?'#de3b32':id===139?'#f4f0dc':id===140?'#79b8ed':'#edabd0';
            rect(ox+5,oy+2,5,4,bloom);
            rect(ox+7,oy+3,2,2,'#e8c65c');
          }
        }
      } else if (id === 87) {
        // Layered cloud tile: bright crowns, soft midtones and a deeper blue underside.
        rect(ox + 1, oy + 8, 14, 6, '#a9c8df');
        rect(ox + 2, oy + 6, 12, 6, '#d5e8f5');
        rect(ox + 4, oy + 4, 9, 6, '#f4faff');
        rect(ox + 6, oy + 2, 6, 6, '#ffffff');
        rect(ox + 3, oy + 9, 10, 2, '#b6d2e6');
        rect(ox + 5, oy + 5, 5, 1, '#ffffff');
      } else if (id >= 88 && id <= 91) {
        const coral = ['#b85a61','#cf8044','#527fa7','#8964a0'][id-88];
        const shadow = ['#713b45','#87512f','#34556f','#5b426f'][id-88];
        for (let y=0;y<16;y++) for (let x=0;x<16;x++) {
          const r=rnd(x,y,id); if(r>.76) rect(ox+x,oy+y,1,1,coral); else if(r<.12) rect(ox+x,oy+y,1,1,shadow);
        }
        rect(ox+3,oy+3,4,3,coral); rect(ox+9,oy+8,4,4,shadow); rect(ox+5,oy+12,3,2,coral);
      } else if (id === 92) {
        rect(ox+1,oy+2,14,12,'#4c8078'); rect(ox+3,oy+4,4,3,'#83b6a4');
        rect(ox+9,oy+7,4,4,'#396c68'); rect(ox+5,oy+11,5,2,'#6aa090');
      } else if (id === 93) {
        rect(ox+2,oy+2,12,12,'#8eae9c'); rect(ox+4,oy+4,8,8,'#c1d5bd');
        rect(ox+6,oy+5,4,6,'#d7e3c9'); rect(ox+1,oy+7,2,2,'#6e988c');
      } else if (id === 94 || id === 95) {
        const green=id===94?'#438b59':'#286b49';
        for(let k=0;k<5;k++){ const x=3+k*2; rect(ox+x,oy+13-k%2,1,2+k%3,green); rect(ox+x+1,oy+8-k%3,1,4, id===94?'#6da66b':'#4a8a5d'); }
        rect(ox+2,oy+14,12,1,'#315d42');
      } else if (id === 96) {
        for(let y=1;y<16;y+=3) for(let x=1;x<16;x+=4) if(rnd(x,y,id)>.25) rect(ox+x,oy+y,2,2,'#d0bd5e');
        rect(ox+3,oy+4,3,2,'#e1d17a'); rect(ox+10,oy+10,3,3,'#8c813d');
      } else if (id === 97) {
        rect(ox+3,oy+5,10,7,'#d7c2a1'); rect(ox+4,oy+4,8,2,'#f0e2c7');
        rect(ox+5,oy+7,6,3,'#b99f7b'); rect(ox+7,oy+8,2,2,'#e9d8b8');
      } else if (id >= 123 && id <= 130) {
        if (id === 123) {
          rect(ox+2,oy+2,6,4,'#59864a'); rect(ox+9,oy+5,5,4,'#315a30');
          rect(ox+4,oy+11,8,3,'#6b9850'); rect(ox+1,oy+8,3,3,'#416c35');
        } else if (id === 124) {
          rect(ox+7,oy+1,2,11,'#537844'); rect(ox+4,oy+4,3,4,'#e9b64d');
          rect(ox+9,oy+8,4,4,'#f3c65e'); rect(ox+5,oy+11,3,3,'#cc7a2c');
        } else if (id === 125 || id === 126) {
          rect(ox+3,oy+1,10,14,'#987456'); rect(ox+5,oy+2,6,12,'#b58a67');
          rect(ox+2,oy+7,12,2,'#76543e'); rect(ox+6,oy+4,3,5,'#c29a73');
          if (id === 126) { rect(ox+6,oy+1,4,12,'#8a654c'); rect(ox+7,oy+11,2,4,'#6b4d3a'); }
        } else if (id === 127) {
          rect(ox+1,oy,14,16,'#925b50'); rect(ox+5,oy,1,16,'#613c39');
          rect(ox+10,oy,1,16,'#b77a70'); rect(ox+2,oy+4,12,1,'#774641');
        } else if (id === 128) {
          for (let py=0;py<16;py++) for(let px=0;px<16;px++) {
            const r=rnd(px,py,id); if(r>0.67) rect(ox+px,oy+py,1,1,'#f2b5d3');
            else if(r<0.18) rect(ox+px,oy+py,1,1,'#b95d91');
          }
        } else if (id === 110 || id === 131 || id === 132 || id === 133) {
        // Oak door planks, inset panels, cross rails and a small bright handle.
        for (let x = 2; x < 16; x += 4) rect(ox + x, oy + 1, 1, 14, '#6d482b');
        rect(ox + 2, oy + 2, 12, 1, '#c3945b');
        rect(ox + 2, oy + 5, 12, 1, '#6d482b');
        rect(ox + 3, oy + 6, 10, 3, '#b88750');
        rect(ox + 2, oy + 10, 12, 1, '#6d482b');
        rect(ox + 3, oy + 11, 10, 3, '#b88750');
        rect(ox + 11, oy + 7, 2, 2, '#e5c46b');
      } else if (id === 129) {
          // Petal tile has transparent gaps so only the blossom shapes remain.
          ctx.clearRect(ox,oy,tile,tile);
          rect(ox+2,oy+6,4,3,'#f5c2d8'); rect(ox+5,oy+4,3,3,'#e98ab8');
          rect(ox+9,oy+5,5,3,'#f7d0e0'); rect(ox+7,oy+9,4,3,'#d66e9f');
          rect(ox+3,oy+11,3,2,'#d978a5'); rect(ox+11,oy+10,3,3,'#f2b4d1');
        } else if (id === 130) {
          for (let py=0;py<16;py++) for(let px=0;px<16;px++) {
            const r=rnd(px,py,id); if(r>0.72) rect(ox+px,oy+py,1,1,'#e7a14a');
            else if(r<0.15) rect(ox+px,oy+py,1,1,'#9b4524');
          }
        }
      }

      // Fine deterministic pixel grain adds material variation without
      // external downloads, extra dependencies or runtime texture generation.
      if (id <= 17 || (id >= 28 && id <= 34) || (id >= 65 && id <= 68) ||
          (id >= 74 && id <= 86) || (id >= 92 && id <= 96) || ((id >= 123 && id <= 130) && id !== 129) || id === 144) {
        for (let py = 0; py < 16; py++) {
          for (let px = 0; px < 16; px++) {
            const grain = rnd(px + 19, py + 37, id + 211);
            if (grain > 0.965) rect(ox + px, oy + py, 1, 1, '#ffffff20');
            else if (grain < 0.035) rect(ox + px, oy + py, 1, 1, '#17171724');
          }
        }
      }
    }

    // Give every material its own fine pixel grain instead of leaving large
    // areas as a single flat colour. The deterministic pattern stays identical
    // across clients and world reloads.
    for (let id = 1; id <= 255; id++) {
      if (id === 11 || id === 31 || id === 64 || (id >= 116 && id <= 122) || id === 87 || id === 129) continue;
      const col = (id - 1) % cols, row = Math.floor((id - 1) / cols);
      const ox = col * tile, oy = row * tile;
      const count = (id === 1 || id === 3 || id === 74 || id === 2 || id === 5 || id === 33) ? 34 : 20;
      for (let p = 0; p < count; p++) {
        const x = Math.floor(rnd(p * 7 + id, p * 13 + 3, id) * 16);
        const y = Math.floor(rnd(p * 11 + 5, p * 3 + id, id + 9) * 16);
        const tone = rnd(x + p, y - p, id + 19);
        ctx.fillStyle = tone > 0.52
          ? 'rgba(255,255,255,' + (0.035 + tone * 0.055).toFixed(3) + ')'
          : 'rgba(0,0,0,' + (0.035 + (1 - tone) * 0.055).toFixed(3) + ')';
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
      if ([2,3,4,9,10,29,67,74,75,76,77,78].includes(id)) {
        for (let line = 0; line < 2; line++) {
          const y = 2 + Math.floor(rnd(id, line, 0x721) * 12);
          const x = 1 + Math.floor(rnd(line, id, 0x722) * 8);
          ctx.fillStyle = 'rgba(255,255,255,0.075)';
          ctx.fillRect(ox + x, oy + y, 3 + Math.floor(rnd(id + line, y, 0x723) * 5), 1);
        }
      }
    }

    // Transparent pixel-art inventory tiles: shaped icons for tools, food and equipment.
    const drawItemTile = id => {
      const col=(id-1)%cols,row=Math.floor((id-1)/cols),ox=col*tile,oy=row*tile;
      ctx.clearRect(ox,oy,tile,tile);
      const p=(x,y,w,h,color)=>rect(ox+x,oy+y,w,h,color);
      const line=(x0,y0,x1,y1,color,width=1)=>{
        const steps=Math.max(Math.abs(x1-x0),Math.abs(y1-y0));
        for(let i=0;i<=steps;i++){const t=steps?i/steps:0;p(Math.round(x0+(x1-x0)*t),Math.round(y0+(y1-y0)*t),width,width,color);}
      };
      const woodHi='#c99a5c',woodDark='#52351f';
      const metals={wood:['#b17b42','#e2bd78','#714724'],stone:['#777d83','#c2c7ca','#42484f'],iron:['#aeb9c4','#f3f6f7','#64717c'],diamond:['#33bec7','#b8fff6','#176f86']};
      const materialFor=id=>[19,25,58,61].includes(id)?'wood':[20,26,59,62].includes(id)?'stone':[21,27,60,63].includes(id)?'iron':'diamond';
      if(id===18){line(4,13,11,3,woodDark,3);line(5,12,12,2,woodHi,1);p(4,11,2,2,'#986438');p(10,3,2,2,woodDark);}
      else if([19,20,21,25,26,27,58,59,60,61,62,63,146,147,148,149].includes(id)){
        const kind=(id===25||id===26||id===27||id===147)?'sword':(id===19||id===20||id===21||id===146)?'pickaxe':(id===58||id===59||id===60||id===148)?'axe':'shovel',m=metals[materialFor(id)];
        line(4,14,12,4,woodDark,3);line(5,13,11,5,woodHi,1);
        if(kind==='pickaxe'){line(3,4,13,3,m[2],3);line(4,3,13,2,m[0],2);p(11,3,3,2,m[1]);}
        else if(kind==='sword'){line(5,11,12,3,m[2],3);line(7,9,13,2,m[1],1);line(3,11,8,6,m[0],2);p(3,12,2,2,woodDark);}
        else if(kind==='axe'){p(8,3,5,6,m[2]);p(7,4,6,4,m[0]);p(8,3,3,2,m[1]);p(11,8,2,2,m[2]);}
        else{p(8,3,6,5,m[2]);p(9,3,5,3,m[0]);p(10,3,3,1,m[1]);}
      }else if([22,23,24,38,39,40].includes(id)){
        const cooked=id>=38,meat=id===22?'#c86d79':id===23?'#9c4b42':id===24?'#c27b70':id===38?'#a95338':id===39?'#783d2c':'#a65b43';
        p(3,6,9,6,meat);p(5,4,7,3,meat);p(2,8,2,3,meat);p(11,7,3,4,meat);
        p(4,11,7,2,cooked?'#603423':'#873d45');p(5,5,3,2,cooked?'#e7b17a':'#f2c5bd');p(9,7,2,2,cooked?'#d18a53':'#f0aaa3');p(4,7,2,2,'#432d29');
      }else if(id===35||id===36||id===37){
        const m=id===35?['#84939e','#f2f5f5','#53616c']:id===36?['#bd8b20','#ffdf61','#78510b']:['#a75e3b','#f4ac76','#663d2c'];
        p(2,7,12,5,m[2]);p(3,5,10,6,m[0]);p(5,4,6,2,m[1]);p(4,10,8,1,m[1]);p(3,11,10,1,m[2]);
      }else if(id===69||id===145){
        const g=id===69?['#087a50','#47e7a0','#b6ffce']:['#087f98','#35d4df','#c1fff8'];
        p(5,2,6,2,g[1]);p(3,4,10,5,g[0]);p(4,9,8,3,g[0]);p(6,12,4,2,g[0]);p(6,4,3,3,g[2]);p(9,7,2,2,g[1]);
      }else if(id>=41&&id<=44){
        const m=['#788792','#dce5eb','#4b5864'];
        if(id===41){p(3,6,10,5,m[0]);p(4,4,8,3,m[1]);p(4,9,8,2,m[2]);p(3,4,2,4,m[0]);p(11,4,2,4,m[0]);}
        if(id===42){p(3,3,10,10,m[0]);p(5,2,6,3,m[1]);p(6,6,4,4,m[1]);p(4,12,8,2,m[2]);}
        if(id===43){p(3,2,10,5,m[0]);p(4,6,4,8,m[1]);p(9,6,4,8,m[1]);p(4,13,3,1,m[2]);p(9,13,3,1,m[2]);}
        if(id===44){p(3,7,4,7,m[0]);p(9,7,4,7,m[0]);p(2,12,6,2,m[2]);p(8,12,6,2,m[2]);p(4,8,2,3,m[1]);p(10,8,2,3,m[1]);}
      }else if(id===134||id===135){
        p(2,3,12,2,'#65727a');p(3,5,2,7,'#87949d');p(11,5,2,7,'#87949d');p(4,11,8,2,'#65727a');
        p(4,6,8,5,id===135?'#3589bf':'#aebbc3');p(5,7,6,1,id===135?'#85d5f1':'#e7edf0');p(5,13,6,1,'#3b454d');
      }else if(id===12){line(6,14,9,5,woodDark,2);line(7,13,10,4,woodHi,1);p(7,2,4,4,'#ffb32f');p(8,1,2,3,'#fff09a');p(6,4,1,2,'#f46b24');}
      else if(id===102||id===124){p(5,3,6,3,id===102?'#e3ac43':'#e9b33f');p(6,6,4,7,id===102?'#a4c8b3':'#e49c2b');p(4,5,2,7,'#76532f');p(10,5,2,7,'#76532f');p(5,13,6,1,'#65452a');}
    };
    const itemIconIds=[12,18,19,20,21,22,23,24,25,26,27,35,36,37,38,39,40,41,42,43,44,58,59,60,61,62,63,69,102,124,134,135,145,146,147,148,149];
    for(const id of itemIconIds)drawItemTile(id);

    // 8-pixel extruded gutters keep neighbouring block tiles from bleeding into
    // one another when atlas filtering is applied by the WebGPU sampler.
    const canvas = document.createElement('canvas');
    canvas.width = cols * slot;       // 256 (power of two)
    canvas.height = 32 * slot;        // 1024 (power of two)
    const atlasCtx = canvas.getContext('2d');
    const paddedTile = document.createElement('canvas');
    paddedTile.width = slot;
    paddedTile.height = slot;
    const padCtx = paddedTile.getContext('2d');
    if (!atlasCtx || !padCtx) throw new Error('Could not create the filtered block atlas.');
    atlasCtx.imageSmoothingEnabled = false;
    padCtx.imageSmoothingEnabled = false;
    for (let id = 1; id <= 255; id++) {
      const col = (id - 1) % cols;
      const row = Math.floor((id - 1) / cols);
      const sx = col * tile;
      const sy = row * tile;
      const sourcePixels = ctx.getImageData(sx, sy, tile, tile).data;
      const paddedPixels = padCtx.createImageData(slot, slot);
      // Clamp every padding pixel to the nearest source edge pixel. Using raw
      // ImageData avoids canvas self-copy quirks and guarantees clean gutters.
      for (let py = 0; py < slot; py++) {
        const sourceY = Math.max(0, Math.min(tile - 1, py - gutter));
        for (let px = 0; px < slot; px++) {
          const sourceX = Math.max(0, Math.min(tile - 1, px - gutter));
          const sourceIndex = (sourceY * tile + sourceX) * 4;
          const targetIndex = (py * slot + px) * 4;
          paddedPixels.data[targetIndex] = sourcePixels[sourceIndex];
          paddedPixels.data[targetIndex + 1] = sourcePixels[sourceIndex + 1];
          paddedPixels.data[targetIndex + 2] = sourcePixels[sourceIndex + 2];
          paddedPixels.data[targetIndex + 3] = sourcePixels[sourceIndex + 3];
        }
      }
      padCtx.putImageData(paddedPixels, 0, 0);
      atlasCtx.drawImage(paddedTile, col * slot, row * slot);
    }

    return { canvas };
  }

  // Make a tiny pixel-art atlas in memory.  // Make a tiny pixel-art atlas in memory. These are PNG-style transparent
  // sprites, but no external image files are needed.
  function createAnimalAtlas() {
    const atlas = document.createElement('canvas');
    atlas.width = 384;
    atlas.height = 64;
    const ctx = atlas.getContext('2d');
    if (!ctx) throw new Error('Could not create the PicoCraft animal sprite canvas.');
    ctx.imageSmoothingEnabled = false;

    function rect(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    }

    function outline(x, y, w, h, color) {
      rect(x, y, w, h, color);
    }

    // Pig sprite, atlas region 0..63.
    ctx.save();
    ctx.translate(0, 0);
    rect(11, 39, 9, 17, '#7f4148');
    rect(23, 40, 9, 16, '#7f4148');
    rect(39, 40, 9, 16, '#7f4148');
    rect(50, 39, 8, 17, '#7f4148');
    rect(9, 20, 46, 27, '#ad5963');
    rect(12, 17, 40, 27, '#e58b97');
    rect(39, 12, 20, 25, '#e58b97');
    rect(42, 8, 7, 9, '#bd6872');
    rect(53, 9, 6, 9, '#bd6872');
    rect(51, 27, 12, 11, '#f4a6ad');
    rect(54, 30, 3, 4, '#7d4650');
    rect(59, 30, 3, 4, '#7d4650');
    rect(45, 20, 3, 4, '#262329');
    rect(57, 20, 3, 4, '#262329');
    rect(9, 29, 6, 11, '#f3a0a7');
    ctx.restore();

    // Cow sprite, atlas region 64..127.
    ctx.save();
    ctx.translate(64, 0);
    rect(12, 39, 9, 17, '#383331');
    rect(24, 40, 9, 16, '#383331');
    rect(40, 40, 9, 16, '#383331');
    rect(51, 39, 8, 17, '#383331');
    rect(8, 20, 48, 27, '#d9d4c6');
    rect(12, 17, 42, 27, '#f0eadc');
    rect(17, 20, 13, 12, '#5a4339');
    rect(38, 31, 13, 11, '#5a4339');
    rect(40, 12, 19, 25, '#eee7d7');
    rect(43, 7, 6, 8, '#8c8171');
    rect(54, 7, 6, 8, '#8c8171');
    rect(49, 28, 14, 10, '#d49c8f');
    rect(52, 31, 3, 3, '#44332e');
    rect(59, 31, 3, 3, '#44332e');
    rect(45, 20, 3, 4, '#252326');
    rect(57, 20, 3, 4, '#252326');
    ctx.restore();

    // Sheep sprite, atlas region 128..191.
    ctx.save();
    ctx.translate(128, 0);
    rect(12, 40, 9, 16, '#49403b');
    rect(24, 40, 9, 16, '#49403b');
    rect(40, 40, 9, 16, '#49403b');
    rect(51, 40, 8, 16, '#49403b');
    rect(8, 21, 49, 27, '#bdbdb5');
    rect(11, 15, 43, 33, '#f0eee4');
    rect(15, 11, 12, 11, '#e4e2d9');
    rect(30, 9, 13, 13, '#f4f1e8');
    rect(45, 14, 10, 11, '#e6e3da');
    rect(42, 17, 18, 23, '#4a403d');
    rect(48, 29, 15, 10, '#af867d');
    rect(52, 32, 3, 3, '#342b2a');
    rect(59, 32, 3, 3, '#342b2a');
    rect(46, 23, 3, 4, '#111');
    rect(57, 23, 3, 4, '#111');
    ctx.restore();

    // Dog sprite, atlas region 192..255.
    ctx.save(); ctx.translate(192, 0);
    rect(12,40,8,16,'#65432e'); rect(25,40,8,16,'#65432e');
    rect(40,40,8,16,'#65432e'); rect(52,40,8,16,'#65432e');
    rect(8,22,47,25,'#b98555'); rect(13,17,39,26,'#d7ad7d');
    rect(42,10,18,25,'#c49360'); rect(43,7,7,9,'#694633'); rect(55,7,7,9,'#694633');
    rect(49,26,13,10,'#4e3429'); rect(52,29,3,3,'#151515'); rect(59,29,3,3,'#151515');
    rect(45,19,3,4,'#161616'); rect(57,19,3,4,'#161616'); rect(7,25,5,17,'#7a4f34');
    ctx.restore();

    // Cat sprite, atlas region 256..319.
    ctx.save(); ctx.translate(256, 0);
    rect(12,40,8,16,'#4a4543'); rect(25,40,8,16,'#4a4543');
    rect(40,40,8,16,'#4a4543'); rect(52,40,8,16,'#4a4543');
    rect(8,22,48,25,'#77716d'); rect(13,18,39,25,'#aaa29a');
    rect(40,10,20,25,'#aaa29a'); rect(42,5,8,13,'#4e4845'); rect(54,5,8,13,'#4e4845');
    rect(44,8,4,7,'#d79b9a'); rect(56,8,4,7,'#d79b9a');
    rect(49,27,13,9,'#bd9990'); rect(53,29,2,2,'#262222'); rect(60,29,2,2,'#262222');
    rect(46,19,3,4,'#111'); rect(58,19,3,4,'#111');
    ctx.restore();

    // Villager sprite, atlas region 320..383.
    ctx.save(); ctx.translate(320, 0);
    rect(13,40,10,16,'#55483b'); rect(27,40,10,16,'#55483b');
    rect(8,21,49,28,'#6e5942'); rect(14,17,39,27,'#856c52');
    rect(40,8,20,29,'#c69a72'); rect(42,5,8,9,'#5a4437'); rect(55,5,7,9,'#5a4437');
    rect(44,19,4,4,'#25201c'); rect(57,19,4,4,'#25201c');
    rect(49,27,13,5,'#71503a'); rect(48,32,14,4,'#4d372a');
    rect(47,11,14,5,'#6b4d38'); rect(45,24,16,2,'#d4ae8b');
    ctx.restore();

    return atlas;
  }

  function create(config) {
    const options = config && typeof config === 'object' && !('getContext' in config)
      ? config
      : { canvas: config };
    const canvas = typeof options.canvas === 'string'
      ? document.querySelector(options.canvas)
      : options.canvas;

    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new Error('PicoCraft.create needs a valid canvas element in { canvas }.');
    }

    if (typeof global.isSecureContext === 'boolean' && !global.isSecureContext) {
      throw new Error('PicoCraft requires a secure context for WebGPU. Open it using trusted HTTPS on this device.');
    }
    if (!global.navigator || !global.navigator.gpu) {
      throw new Error('WebGPU is unavailable in this browser. Use a current browser and device with WebGPU support.');
    }
    const renderingBackend = 'Three.js r187 WebGPU (strict, no fallback)';
    const extensionInfo = { webgpu: true, noFallback: true, renderer: 'Three.js r187' };

    const seedInput = options.seed == null || options.seed === '' ? Date.now() : options.seed;
    let seedNumber = Number(seedInput);
    if (!Number.isFinite(seedNumber) || seedNumber === 0) {
      const seedText = String(seedInput);
      seedNumber = 2166136261;
      for (let i = 0; i < seedText.length; i++) {
        seedNumber ^= seedText.charCodeAt(i);
        seedNumber = Math.imul(seedNumber, 16777619);
      }
    }
    const seed = seedNumber | 0;
    const seedDisplay = String(seedInput).slice(0,40);
    const voidWorld = options.worldType === 'void';
    const activeModIds = new Set(Array.isArray(options.enabledMods) ? options.enabledMods.map(String) : Array.from(registeredMods.keys()));
    const activeModRecords = Array.from(registeredMods.values()).filter(mod => activeModIds.has(mod.id));
    const activeModEntities = activeModRecords.flatMap(mod => mod.entities || []);
    const activeModStructures = activeModRecords.flatMap(mod => mod.structures || []);
    const activeModBiomes = activeModRecords.flatMap(mod => mod.biomes || []).slice(0,32);
    const activeModTerrainModifiers = activeModRecords.flatMap(mod => mod.terrainModifiers || []).slice(0,32);
    const MOD_EVENT_NAMES = Object.freeze(['world.ready', 'block.changed', 'block.placed', 'block.broken', 'entity.spawned', 'entity.damaged', 'entity.despawned']);
    const modEventListeners = new Map();
    function emitModEvent(name, detail = {}) {
      if (!MOD_EVENT_NAMES.includes(name)) return;
      const listeners = modEventListeners.get(name);
      if (!listeners || !listeners.size) return;
      const event = Object.freeze({ ...detail, type: name, worldSeed: seed });
      for (const listener of Array.from(listeners)) {
        try { listener(event); }
        catch (error) { console.warn('[PicoCraft mod event:' + name + '] Listener failed:', error); }
      }
    }
    function subscribeModEvent(name, callback) {
      if (!MOD_EVENT_NAMES.includes(name)) throw new Error('Unsupported PicoCraft mod event: ' + name);
      if (typeof callback !== 'function') throw new TypeError('Mod event listener must be a function.');
      let listeners = modEventListeners.get(name);
      if (!listeners) { listeners = new Set(); modEventListeners.set(name, listeners); }
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
        if (!listeners.size) modEventListeners.delete(name);
      };
    }
    const texturePackPreset = ['classic','lush','sunlit','deepstone'].includes(options.texturePackPreset) ? options.texturePackPreset : 'classic';
    let renderDistance = clamp(Number(options.renderDistance) || 16, 1, 16);
    let lookSensitivity = clamp(Number(options.lookSensitivity) || 4, 1, 12) / 1000;
    let fieldOfView = clamp(Number(options.fieldOfView) || 70, 60, 100);
    let fogMode = ['off', 'light', 'balanced', 'dense'].includes(options.fogMode) ? options.fogMode : 'balanced';
    let textureFilter = 'pixel';
    let brightnessMode = ['adaptive', 'balanced', 'darker'].includes(options.brightnessMode) ? options.brightnessMode : 'adaptive';
    let colorProfile = ['natural', 'muted', 'vibrant'].includes(options.colorProfile) ? options.colorProfile : 'natural';
    let renderScale = clamp(Number(options.renderScale) || 100, 65, 115) / 100;
    let shaderEffectsState = {
      waterWaves: options.waterWaves !== false,
      waterShimmer: options.waterShimmer !== false,
      colorGrading: options.colorGrading === true,
      warmLighting: options.warmLighting === true,
      terrainDither: options.terrainDither === true,
      waterTint: options.waterTint !== false
    };
    let activeFogStart = 0;
    let activeFogEnd = 1;
    let activeFogColor = [0.40, 0.66, 0.88];
    let gpuTimeMs = null;
    const canBreakBlock = typeof options.canBreakBlock === 'function' ? options.canBreakBlock : null;
    const canPlaceBlock = typeof options.canPlaceBlock === 'function' ? options.canPlaceBlock : null;
    let mode = options.mode === 'creative' ? 'creative' : 'survival';
    let running = true;
    let paused = false;
    let inventoryOpen = false;
    let craftingTableOpen = false;
    let furnaceOpen = false;
    let inventoryTab = mode === 'creative' ? 'creative' : 'inventory';
    let creativeCategory = 'all';
    let creativeSearch = '';
    let creativeGrid = null;
    let furnacePanel = null;
    let furnaceState = { input: { id: 0, count: 0 }, fuel: { id: 0, count: 0 }, output: { id: 0, count: 0 }, burnTime: 0, burnMax: 0, progress: 0 };
    const furnaceStates = new Map();
    let activeFurnaceKey = 'default';
    let furnaceRefreshTimer = 0;
    let dead = false;
    let animationFrame = 0;
    let lastFrame = 0;
    let frameCounter = 0;
    // Scale background chunk work down when the previous frame was expensive.
    let chunkWorkScale = 1;
    let fps = 0;
    let fpsFrames = 0;
    let fpsTime = 0;
    let selectedSlot = 0;
    let offhandSlot = { id: 0, count: 0 };
    let itemDrops = [];
    let dropSequence = 0;
    let breakTarget = null;
    let breakProgress = 0;
    let breakHeld = false;
    let currentBreakDuration = 0.75;
    let footstepTimer = 0;
    let audioContext = null;
    let audioMaster = null;
    let soundEnabled = true;
    let inventoryPanel = null;
    let recipeElement = null;
    let inventoryGrid = null;
    const animals = [];
    const villagerVillageKeys = new Set();
    const JOURNEY_TRACK_DEFS = {
      wood:    { label:'Woodcutter', task:'Gather logs', unit:'logs', base:10, step:5, reward:9, rewardBase:12, rewardStep:4 },
      stone:   { label:'Stoneworker', task:'Mine stone', unit:'blocks', base:20, step:10, reward:35, rewardBase:1, rewardStep:1 },
      ore:     { label:'Prospector', task:'Mine ore', unit:'ores', base:3, step:2, reward:69, rewardBase:1, rewardStep:1 },
      explore: { label:'Naturalist', task:'Discover biomes', unit:'biomes', base:3, step:2, reward:12, rewardBase:4, rewardStep:2 },
      cave:    { label:'Cave delver', task:'Mine underground', unit:'blocks', base:8, step:4, reward:145, rewardBase:1, rewardStep:1 },
      village: { label:'Neighbour', task:'Trade with villagers', unit:'trades', base:2, step:1, reward:36, rewardBase:1, rewardStep:1 }
    };
    const journey = {
      tracks: Object.fromEntries(Object.keys(JOURNEY_TRACK_DEFS).map(key => [key, { tier:0, progress:0 }])),
      visitedBiomes: []
    };
    let journeyBiomeScanTimer = 0;
    let animalClock = 0;
    let lastAnimalAttack = 0;
    let lastPlayerAttack = 0;
    let playerAttackStartedAt = 0;
    let placeHeld = false;
    let placeQueued = false;
    let placeRequestHit = null;
    let placeDelayRemaining = 0;
    let placeRepeatTimer = 0;
    let chunkPrepareTimer = 0;
    // Remember the last real travel direction so terrain ahead of the player is prepared first.
    let chunkTravelX = 0;
    let chunkTravelZ = -1;
    const PLACE_DELAY = 0;
    const PLACE_REPEAT_DELAY = 0.14;
    let pointerLocked = false;
    const activeActionPointers = new Map();
    const activeActionCounts = new Map();
    const deviceHasTouch = () => ('ontouchstart' in global) || Number(navigator.maxTouchPoints || 0) > 0;
    let inputMode = ['auto', 'pc', 'touchscreen'].includes(options.inputMode) ? options.inputMode : 'auto';
    let touchMode = inputMode === 'touchscreen' || (inputMode === 'auto' && deviceHasTouch());
    let sprintMode = ['hold', 'toggle'].includes(options.sprintMode) ? options.sprintMode : 'toggle';
    let sprintToggled = false;
    const HUD_POSITIONS = ['top-left', 'top-center', 'top-right', 'center-left', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'];
    let hudPosition = HUD_POSITIONS.includes(options.hudPosition) ? options.hudPosition : 'top-right';
    const HUD_DRAG_STORAGE_KEY = 'picocraft_hud_drag_position_v1';
    let hudDragPosition = null;
    let hudDragPointer = null;
    try {
      const savedHudPosition = global.localStorage && global.localStorage.getItem(HUD_DRAG_STORAGE_KEY);
      const parsedHudPosition = savedHudPosition ? JSON.parse(savedHudPosition) : null;
      if (parsedHudPosition && Number.isFinite(Number(parsedHudPosition.x)) && Number.isFinite(Number(parsedHudPosition.y))) {
        hudDragPosition = {
          x: clamp(Number(parsedHudPosition.x), 0, 1),
          y: clamp(Number(parsedHudPosition.y), 0, 1)
        };
      }
    } catch (_) {}

    function isSprinting() {
      return sprintMode === 'toggle' ? sprintToggled : keys.has('q');
    }

    function updateSprintButton() {
      if (!touchControls) return;
      const button = touchControls.querySelector('[data-action="sprint"]');
      if (!button) return;
      const active = isSprinting();
      button.textContent = sprintMode === 'toggle' ? (active ? 'Sprint ON' : 'Sprint') : 'Run';
      button.setAttribute('aria-pressed', String(active));
      button.classList.toggle('pc-sprinting', active);
    }

    function pressSprint() {
      if (sprintMode === 'toggle') sprintToggled = !sprintToggled;
      else keys.add('q');
      updateSprintButton();
    }

    function releaseSprint() {
      if (sprintMode === 'hold') keys.delete('q');
      updateSprintButton();
    }
    let worldDirty = false;
    let saveTimer = 0;
    const remotePlayers = new Map();
    let applyingRemoteBlock = false;
    const onBlockChange = typeof options.onBlockChange === 'function' ? options.onBlockChange : null;
    const nameTagLayer = document.createElement('div');
    const heldItemOverlay = document.createElement('canvas');
    heldItemOverlay.width = 220; heldItemOverlay.height = 180;
    heldItemOverlay.style.cssText = 'display:none;position:absolute;right:2%;bottom:3%;width:min(25vw,220px);height:auto;aspect-ratio:11/9;pointer-events:none;z-index:7;';
    const heldItemCtx = heldItemOverlay.getContext('2d');
    nameTagLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:8;';
    const canvasParent = canvas.parentElement || document.body;
    if (getComputedStyle(canvasParent).position === 'static') canvasParent.style.position = 'relative';
    canvasParent.appendChild(nameTagLayer);
    canvasParent.appendChild(heldItemOverlay);
    const chunks = new Map();
    const chunkGenerationQueue = [];
    const edits = new Map();
    // Client-side light index is bucketed by chunk so only nearby sources are
    // considered each frame. It never creates extra world entities or Pico work.
    const lightSourcesByChunk = new Map();
    const MAX_LOCAL_LIGHTS = 8;
    let localLightCache = [];
    let localLightCacheDirty = true;
    let localLightCacheFrame = -100;
    let lastLightScanX = NaN;
    let lastLightScanZ = NaN;
    function isLocalLightBlock(id) {
      return id === 12 || id === 93 || id === 102 || id === 114 || id === 124 || id === 144;
    }
    function trackLocalLight(x, y, z, id) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      const chunkKey = key2(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
      const cellKey = key3(x, y, z);
      let bucket = lightSourcesByChunk.get(chunkKey);
      if (isLocalLightBlock(id)) {
        if (!bucket) {
          bucket = new Map();
          lightSourcesByChunk.set(chunkKey, bucket);
        }
        bucket.set(cellKey, { x, y, z, id });
        localLightCacheDirty = true;
      } else if (bucket) {
        bucket.delete(cellKey);
        localLightCacheDirty = true;
        if (!bucket.size) lightSourcesByChunk.delete(chunkKey);
      }
    }
    const keys = new Set();
    const waterFrontier = new Set();
    let waterTickTimer = 0;
    const MAX_WATER_FRONTIER = 1600;
    // Per-tick limits keep simulation work predictable without permanently
    // disabling water after a fixed number of blocks have flowed.
    const MAX_WATER_CHECKS_PER_TICK = 64;
    const MAX_WATER_CHANGES_PER_TICK = 8;
    const WATER_ACTIVE_DISTANCE = 36;
    const WATER_BIOME_LEVELS = Object.freeze({ ocean: 13, river: 10, lake: 10, mangrove_swamp: 10 });
    const WATER_SEED_COLUMNS_PER_TICK = 32;
    let waterSeedChunks = [];
    let waterSeedChunkIndex = 0;
    let waterSeedColumnIndex = 0;
    let waterSeedLastX = NaN;
    let waterSeedLastZ = NaN;

    function waterQueueDistance(key) {
      const p = key.split(',').map(Number);
      return Math.max(Math.abs(p[0] - player.x), Math.abs(p[2] - player.z));
    }

    function queueWaterCell(x, y, z) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (y < WORLD_MIN_Y || y > WORLD_MAX_Y ||
          Math.abs(x - player.x) > WATER_ACTIVE_DISTANCE ||
          Math.abs(z - player.z) > WATER_ACTIVE_DISTANCE) return false;
      const key = key3(x, y, z);
      if (waterFrontier.has(key)) return true;
      if (waterFrontier.size >= MAX_WATER_FRONTIER) {
        let farthestKey = null;
        let farthestDistance = Math.max(Math.abs(x - player.x), Math.abs(z - player.z));
        for (const queuedKey of waterFrontier) {
          const distance = waterQueueDistance(queuedKey);
          if (distance > farthestDistance) {
            farthestDistance = distance;
            farthestKey = queuedKey;
          }
        }
        if (!farthestKey) return false;
        waterFrontier.delete(farthestKey);
      }
      waterFrontier.add(key);
      return true;
    }

    function refreshNearbyWaterSeedScan() {
      const moved = !Number.isFinite(waterSeedLastX) ||
        Math.hypot(player.x - waterSeedLastX, player.z - waterSeedLastZ) >= 8;
      if (!moved) return;
      waterSeedLastX = player.x;
      waterSeedLastZ = player.z;
      waterSeedChunks = [];
      const maxChunkX = floorDiv(Math.floor(player.x), CHUNK_SIZE);
      const maxChunkZ = floorDiv(Math.floor(player.z), CHUNK_SIZE);
      // Saved/player-placed water is stored in edits. World-generation water is
      // deliberately excluded so oceans and lakes do not slowly flood nearby land.
      for (const [key, id] of edits) {
        if (!isWaterBlock(id)) continue;
        const p = key.split(',').map(Number);
        if (Math.abs(floorDiv(p[0], CHUNK_SIZE) - maxChunkX) > 3 ||
            Math.abs(floorDiv(p[2], CHUNK_SIZE) - maxChunkZ) > 3) continue;
        waterSeedChunks.push({ x: p[0], y: p[1], z: p[2] });
      }
      waterSeedChunkIndex = 0;
      waterSeedColumnIndex = 0;
    }

    function updateNearbyWaterSeedScan(budget = WATER_SEED_COLUMNS_PER_TICK) {
      refreshNearbyWaterSeedScan();
      while (budget > 0 && waterSeedChunkIndex < waterSeedChunks.length) {
        const water = waterSeedChunks[waterSeedChunkIndex++];
        queueWaterCell(water.x, water.y, water.z);
        budget--;
      }
      if (waterSeedChunkIndex >= waterSeedChunks.length) {
        waterSeedChunks = [];
        waterSeedChunkIndex = 0;
        waterSeedColumnIndex = 0;
      }
    }
    const inventory = Array.from({ length: 36 }, () => ({ id: 0, count: 0 }));
    const craftingGrid = Array.from({ length: 9 }, () => ({ id: 0, count: 0 }));
    let selectedCraftSlot = 0;
    let activeCraftMatch = null;
    const itemSlots = Object.keys(BLOCKS).map(Number).filter(id => id > 0 && !BLOCKS[id].liquid && !BLOCKS[id].internal && (!BLOCKS[id].modId || activeModIds.has(BLOCKS[id].modId)));
    // Both modes start with an empty inventory and hotbar.
    // Creative items are deliberately added from the Creative Items catalogue.
    const ARMOR_SLOT_FOR_ITEM = { 41: 'head', 42: 'chest', 43: 'legs', 44: 'feet' };
    const equippedArmor = {
      head: { id: 0, count: 0 }, chest: { id: 0, count: 0 },
      legs: { id: 0, count: 0 }, feet: { id: 0, count: 0 }
    };

    function clearInventory() {
      for (let i = 0; i < inventory.length; i++) inventory[i] = { id: 0, count: 0 };
      for (let i = 0; i < craftingGrid.length; i++) craftingGrid[i] = { id: 0, count: 0 };
      for (const key of Object.keys(equippedArmor)) equippedArmor[key] = { id: 0, count: 0 };
      updateUI();
      scheduleSave();
      return true;
    }
    const ITEM_CATEGORIES = {
      blocks: new Set([1,2,3,4,5,6,7,9,10,11,17,28,29,30,31,32,33,34,45,46,47,48,49,50,51,52,53,54,55,56,57,65,66,67,68,70,71,72,73,144]),
      nature: new Set([1,4,5,6,28,30,31,33,45,46,47,48,49,50,51,52,53,54,55,56,57,64,65,66,67,68,70,71,72,73]),
      ores: new Set([8,13,14,15,16,35,36,37,79,80,81,82,83,84,85,86,145]),
      tools: new Set([18,19,20,21,25,26,27,58,59,60,61,62,63,134,135,146,147,148,149]),
      food: new Set([22,23,24,38,39,40]),
      gear: new Set([41,42,43,44])
    };
    function isUnstackable(id) {
      return (id >= 19 && id <= 21) || (id >= 25 && id <= 27) || (id >= 41 && id <= 44) || (id >= 58 && id <= 63) || (id >= 146 && id <= 149);
    }
    function armorPoints() {
      return (equippedArmor.head.id ? 1 : 0) + (equippedArmor.chest.id ? 3 : 0) +
        (equippedArmor.legs.id ? 2 : 0) + (equippedArmor.feet.id ? 1 : 0);
    }
    function armorSlotForItem(id) { return ARMOR_SLOT_FOR_ITEM[id] || null; }

    function clearPlayerInventory() {
      for (let i = 0; i < inventory.length; i++) inventory[i] = { id: 0, count: 0 };
      for (let i = 0; i < craftingGrid.length; i++) craftingGrid[i] = { id: 0, count: 0 };
      offhandSlot = { id: 0, count: 0 };
    }
    clearPlayerInventory();

    let health = 20;
    let hunger = 20;
    let air = 10;
    let worldTime = 0.25;
    let lastHungerTick = 0;
    let cactusDamageTimer = 0;
    let jumpVelocity = 0;
    let onGround = false;
    let fly = mode === 'creative';
    let verticalVelocity = 0;
    let yaw = 0;
    let pitch = -0.12;
    let moveSpeed = mode === 'creative' ? 7.5 : 5.0;
    let playerStepAccumulator = 0;
    // Terrain fields are pure functions of world coordinates and seed.
    // A small bounded LRU avoids recalculating multi-octave noise for columns
    // queried repeatedly by neighbouring chunks, coast checks and structures.
    const TERRAIN_CACHE_LIMIT = 4096;
    const rawHeightCache = new Map();
    const waterLevelCache = new Map();
    const shorelineCache = new Map();
    const biomeCache = new Map();
    const terrainPlanCache = new Map();

    const PLAYER_HITBOX = Object.freeze({ radius:0.30, height:1.75, eyeHeight:1.62 });
    const player = {
      x:0.5, y:voidWorld ? 24 : heightAt(0,0)+2, z:0.5,
      radius:PLAYER_HITBOX.radius, height:PLAYER_HITBOX.height
    };
    const camera = { x: player.x, y: player.y + 1.62, z: player.z };
    const renderCamera = { x: camera.x, y: camera.y, z: camera.z };
    let activeRenderCamera = renderCamera;
    let cameraViewMode = 0; // 0 first-person, 1 third-person rear, 2 third-person front

    modRegistryLocked = true;
    const blockAtlasAssets = createBlockAtlas();
    const blockAtlasCanvas = blockAtlasAssets.canvas;
    applyBuiltinTexturePreset(blockAtlasCanvas, texturePackPreset);
    const animalAtlasCanvas = createAnimalAtlas();
    let threeRenderer = null;
    async function applyResourcePack(files) {
      await ready;
      if (!files || !files.length) throw new Error('Choose a resource-pack folder first.');
      const fileList = Array.from(files);
      const manifestFile = fileList.find(file => /(^|\/)manifest\.json$/i.test(file.webkitRelativePath || file.name));
      if (!manifestFile) throw new Error('Resource pack needs a manifest.json file.');
      if (manifestFile.size > 256 * 1024) throw new Error('Resource-pack manifest is too large.');
      const manifest = JSON.parse(await manifestFile.text());
      if (manifest.format !== 'picocraft-resource-pack' || Number(manifest.version) !== 1) {
        throw new Error('Unsupported resource-pack format. Expected PicoCraft pack version 1.');
      }
      const textureMap = manifest.textures && typeof manifest.textures === 'object' ? manifest.textures : {};
      const entries = Object.entries(textureMap);
      if (!entries.length || entries.length > 255) throw new Error('Resource pack must define between 1 and 255 block textures.');
      const byPath = new Map();
      for (const file of fileList) {
        const path = String(file.webkitRelativePath || file.name).replace(/\\/g, '/');
        byPath.set(path, file);
        const pathParts = path.split('/');
        if (pathParts.length > 1) byPath.set(pathParts.slice(1).join('/'), file);
        byPath.set(pathParts.pop(), file);
      }
      const ctx = blockAtlasCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Could not access the block texture atlas.');
      ctx.imageSmoothingEnabled = false;
      let loaded = 0;
      for (const [rawId, relativePath] of entries) {
        const id = Number(rawId);
        if (!Number.isInteger(id) || id < 1 || id > 255 || typeof relativePath !== 'string') continue;
        const path = relativePath.replace(/\\/g, '/').replace(/^\.\//, '');
        const file = byPath.get(path) || byPath.get(path.split('/').pop());
        const encodedPNG = /\.png\.b64$/i.test(file && file.name || '');
        if (!file || file.size > 2 * 1024 * 1024 || (!encodedPNG && !/^image\/(png|webp|svg\+xml)$/i.test(file.type) && !/\.(png|webp|svg)$/i.test(file.name))) continue;
        let bitmap;
        if (encodedPNG) {
          const binary = atob((await file.text()).trim());
          const bytes = new Uint8Array(binary.length);
          for (let n=0;n<binary.length;n++) bytes[n]=binary.charCodeAt(n);
          bitmap = await createImageBitmap(new Blob([bytes], {type:'image/png'}));
        } else bitmap = await createImageBitmap(file);
        const tileCanvas = document.createElement('canvas');
        tileCanvas.width = 16; tileCanvas.height = 16;
        const tileContext = tileCanvas.getContext('2d', { willReadFrequently: true });
        tileContext.imageSmoothingEnabled = false;
        tileContext.drawImage(bitmap, 0, 0, 16, 16);
        if (bitmap.close) bitmap.close();
        const pixels = tileContext.getImageData(0, 0, 16, 16).data;
        const padded = ctx.createImageData(32, 32);
        for (let py = 0; py < 32; py++) {
          const sy = clamp(py - 8, 0, 15);
          for (let px = 0; px < 32; px++) {
            const sx = clamp(px - 8, 0, 15);
            const si = (sy * 16 + sx) * 4;
            const di = (py * 32 + px) * 4;
            padded.data[di] = pixels[si];
            padded.data[di + 1] = pixels[si + 1];
            padded.data[di + 2] = pixels[si + 2];
            padded.data[di + 3] = pixels[si + 3];
          }
        }
        const col = (id - 1) % 8, row = Math.floor((id - 1) / 8);
        ctx.putImageData(padded, col * 32, row * 32);
        loaded++;
      }
      if (!loaded) throw new Error('No valid 16x16 PNG or WebP block textures were found.');
      if (threeRenderer) threeRenderer.refreshAtlas();
      itemIconCache.clear();
      showMessage('Resource pack applied: ' + String(manifest.name || 'Custom pack') + ' - ' + loaded + ' textures');
      return { name: String(manifest.name || 'Custom pack'), textures: loaded };
    }

    let threeRendererActive = false;
    let threeRendererDisposed = false;
    let shaderModRuntime = null;
    const rendererReady = import(WEBGPU_RENDERER_URL).then(module =>
      module.createPicoCraftWebGPURenderer({
        canvas,
        atlasCanvas: blockAtlasCanvas,
        animalAtlasCanvas,
        textureFilter,
        ...shaderEffectsState,
        onDeviceLost: error => {
          threeRendererActive = false;
          reportEngineError('webgpu-device-lost', error);
          showMessage('WebGPU device lost. Reload PicoCraft to continue.');
        }
      })
    ).then(async renderer => {
      if (threeRendererDisposed) {
        renderer.dispose();
        return false;
      }
      threeRenderer = renderer;
      threeRendererActive = true;
      threeRenderer.setTextureFilter(textureFilter);
      try {
        const shaderRuntimeModule = await import(new URL('./shader-mod-runtime.js', ENGINE_SCRIPT_URL).href);
        shaderModRuntime = shaderRuntimeModule.createShaderModRuntime(threeRenderer);
      } catch (shaderError) {
        reportEngineError('shader-mod-runtime-init', shaderError);
        shaderModRuntime = null;
      }
      for (const chunk of chunks.values()) {
        chunk.meshBuild = null;
        chunk.needsMesh = true;
        chunk.threeSynced = false;
      }
      prepareVisibleChunks();
      return true;
    }).catch(error => {
      threeRendererActive = false;
      try { console.error('[PicoCraft] Strict WebGPU initialization failed:', error); } catch (_) {}
      throw error;
    });

    function applyBlockTextureFilter(nextFilter) {
      if (threeRenderer) threeRenderer.setTextureFilter(nextFilter);
    }
    const itemIconCache = new Map();
    function itemIconURL(id) {
      if (!id || !BLOCKS[id]) return '';
      if (itemIconCache.has(id)) return itemIconCache.get(id);
      const tile = id - 1;
      const col = tile % 8, row = Math.floor(tile / 8);
      const iconCanvas = document.createElement('canvas');
      iconCanvas.width = 32; iconCanvas.height = 32;
      const iconContext = iconCanvas.getContext('2d');
      iconContext.imageSmoothingEnabled = false;
      iconContext.drawImage(blockAtlasCanvas, col * 32 + 8, row * 32 + 8, 16, 16, 0, 0, 32, 32);
      const url = iconCanvas.toDataURL('image/png');
      itemIconCache.set(id, url);
      return url;
    }
    function itemIconMarkup(id, sizeClass) {
      if (!id || !BLOCKS[id]) return '';
      const name = escapeHTML(BLOCKS[id].name);
      return `<span class="pc-item-icon ${sizeClass || ''}" title="${name}" aria-label="${name}" style="background-image:url('${itemIconURL(id)}')"></span>`;
    }
    let uiRoot = null;
    let debugOverlayElement = null;
    let journeyPanelElement = null;
    let diagnosticsVisible = false;
    let lastDebugRefresh = 0;
    let engineErrorCount = 0;
    let lastEngineError = null;
    let lastErrorLogAt = 0;
    let lastFrameMs = 0;
    let hotbarElement = null;
    let inventoryElement = null;
    let statusElement = null;
    let biomeElement = null;
    let messageElement = null;
    let deadOverlayElement = null;
    let crosshairElement = null;
    let touchControls = null;
    let joystick = null;
    let joystickPointer = null;
    let joystickVector = { x: 0, y: 0 };
    let currentMVP = mat4Identity();
    const eventHandlers = [];

    function listen(target, type, handler, opts) {
      target.addEventListener(type, handler, opts);
      eventHandlers.push(() => target.removeEventListener(type, handler, opts));
    }

    // Position the status panel within the visible game viewport, respecting
    // device cutouts and the narrow widths of mobile browser windows.
    function saveHudDragPosition() {
      try {
        if (hudDragPosition) global.localStorage.setItem(HUD_DRAG_STORAGE_KEY, JSON.stringify(hudDragPosition));
        else global.localStorage.removeItem(HUD_DRAG_STORAGE_KEY);
      } catch (_) {}
    }

    // Presets establish a starting point. The panel can then be dragged to
    // any safe point in the game viewport and that exact placement is saved.
    function applyHudPosition(nextPosition, resetCustom = false) {
      const presetChanged = HUD_POSITIONS.includes(nextPosition) && nextPosition !== hudPosition;
      if (HUD_POSITIONS.includes(nextPosition)) hudPosition = nextPosition;
      if (resetCustom || presetChanged) {
        hudDragPosition = null;
        try { global.localStorage.removeItem(HUD_DRAG_STORAGE_KEY); } catch (_) {}
      }
      if (!statusElement) return false;

      if (hudDragPosition && uiRoot) {
        const bounds = uiRoot.getBoundingClientRect();
        const panelWidth = statusElement.offsetWidth || 0;
        const panelHeight = statusElement.offsetHeight || 0;
        const maxLeft = Math.max(8, bounds.width - panelWidth - 8);
        const maxTop = Math.max(8, bounds.height - panelHeight - 92);
        const left = 8 + (maxLeft - 8) * clamp(hudDragPosition.x, 0, 1);
        const top = 8 + (maxTop - 8) * clamp(hudDragPosition.y, 0, 1);
        statusElement.style.setProperty('top', top + 'px', 'important');
        statusElement.style.setProperty('left', left + 'px', 'important');
        statusElement.style.setProperty('right', 'auto', 'important');
        statusElement.style.setProperty('bottom', 'auto', 'important');
        statusElement.style.setProperty('transform', 'none', 'important');
      } else {
        const safeTop = 'max(12px, env(safe-area-inset-top))';
        const safeLeft = 'max(12px, env(safe-area-inset-left))';
        const safeRight = 'max(12px, env(safe-area-inset-right))';
        const safeBottom = 'max(12px, env(safe-area-inset-bottom))';
        const anchors = {
          'top-left': { top:safeTop, right:'auto', bottom:'auto', left:safeLeft, transform:'none' },
          'top-center': { top:safeTop, right:'auto', bottom:'auto', left:'50%', transform:'translateX(-50%)' },
          'top-right': { top:safeTop, right:safeRight, bottom:'auto', left:'auto', transform:'none' },
          'center-left': { top:'50%', right:'auto', bottom:'auto', left:safeLeft, transform:'translateY(-50%)' },
          'center-right': { top:'50%', right:safeRight, bottom:'auto', left:'auto', transform:'translateY(-50%)' },
          'bottom-left': { top:'auto', right:'auto', bottom:safeBottom, left:safeLeft, transform:'none' },
          'bottom-center': { top:'auto', right:'auto', bottom:'78px', left:'50%', transform:'translateX(-50%)' },
          'bottom-right': { top:'auto', right:safeRight, bottom:safeBottom, left:'auto', transform:'none' }
        };
        const anchor = anchors[hudPosition] || anchors['top-right'];
        for (const [property, value] of Object.entries(anchor)) {
          statusElement.style.setProperty(property, value, 'important');
        }
      }
      statusElement.dataset.position = hudPosition;
      if (journeyPanelElement) {
        if (!hudDragPosition && hudPosition === 'top-left') {
          journeyPanelElement.style.setProperty('top', 'max(72px, calc(env(safe-area-inset-top) + 60px))', 'important');
        } else {
          journeyPanelElement.style.removeProperty('top');
        }
      }
      return true;
    }
    // Broad ocean basins are generated from a low-frequency field. The
    // separate archipelago field raises coherent groups of islands inside those
    // basins; it never creates one-block "islands" from height noise.
    function oceanFieldAt(x, z) {
      return valueNoise(x * 0.0032, z * 0.0032, seed ^ 0x6a91);
    }

    function islandStrengthAt(x, z) {
      const basin = oceanFieldAt(x, z);
      // Broad low-frequency masses form connected island groups. A lighter
      // secondary field roughens the coasts without breaking each island apart.
      const archipelago = valueNoise(x * 0.0058, z * 0.0058, seed ^ 0x6a94);
      const islandDetail = valueNoise(x * 0.012, z * 0.012, seed ^ 0x6a95);
      const islandField = archipelago * 0.90 + islandDetail * 0.10;
      const offshoreZone = smooth(clamp((0.395 - basin) / 0.18, 0, 1));
      // A wide ramp prevents small noise peaks becoming narrow, tower-like islands.
      return smooth(clamp((islandField - 0.57) / 0.30, 0, 1)) * offshoreZone;
    }

    function oceanPotentialAt(x, z) {
      // Radial fade is supplied by the coordinator, not a binary spawn-radius cut.
      return oceanFieldAt(x, z) < 0.41 && islandStrengthAt(x, z) < 0.95;
    }

    // Deep ocean starts as a broad shelf, then gradually rises toward islands.
    // The blend is continuous in both the basin and island fields, so no single
    // boolean ocean-column test can create a sheer underwater wall.
    function oceanShelfBlendAt(x, z, knownIslandStrength) {
      const basinBlend = smooth(clamp((0.41 - oceanFieldAt(x, z)) / 0.18, 0, 1));
      const islandStrength = Number.isFinite(knownIslandStrength)
        ? knownIslandStrength
        : islandStrengthAt(x, z);
      const islandShoreFade = 1 - smooth(clamp((islandStrength - 0.03) / 0.98, 0, 1));
      return clamp(basinBlend * islandShoreFade, 0, 1);
    }

    // Reject isolated low columns. A true ocean cell belongs to a broad,
    // connected basin and has several ocean neighbours around its sides.
    function oceanSupportAt(x, z) {
      if (!oceanPotentialAt(x, z)) return false;
      let supportingNeighbors = 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          if (oceanPotentialAt(x + dx, z + dz)) supportingNeighbors++;
        }
      }
      return supportingNeighbors >= 3;
    }

    function riverStrengthAt(x, z) {
      // A low-frequency contour makes broad, meandering channels. Width noise
      // changes the banks gradually instead of making narrow vertical cuts.
      const riverField = valueNoise(x * 0.0082, z * 0.0082, seed ^ 0x4ab1);
      const widthNoise = valueNoise(x * 0.018, z * 0.018, seed ^ 0x4ab2);
      const width = 0.062 + widthNoise * 0.032;
      return clamp((width - Math.abs(riverField - 0.5)) / width, 0, 1);
    }

    function lakeStrengthAt(x, z) {
      const basin = valueNoise(x * 0.0052, z * 0.0052, seed ^ 0x6a92);
      const edge = valueNoise(x * 0.021, z * 0.021, seed ^ 0x6a93);
      return clamp((0.245 - basin) / 0.065, 0, 1) * (0.72 + edge * 0.28);
    }

    function rememberTerrainValue(cache, key, value) {
      if (cache.size >= TERRAIN_CACHE_LIMIT) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
      }
      cache.set(key, value);
      return value;
    }

    // Terrain participants submit deterministic proposals for each world column.
    // The coordinator combines overlapping proposals before chunks are written.
    // Land supplies the baseline; islands and ridges shape it; rivers, lakes,
    // mangroves and oceans negotiate how much space they need. All consumers
    // use this same result, independent of which chunk loads first.
    function terrainPlanAt(x, z) {
      const key = key2(x, z);
      if (terrainPlanCache.has(key)) return terrainPlanCache.get(key);

      // LAND PARTICIPANT: continents, hills, local detail and mountain ridges.
      const continent = (valueNoise(x * 0.0085, z * 0.0085, seed) - 0.5) * 15;
      const hills = (valueNoise(x * 0.026, z * 0.026, seed ^ 0x51f2) - 0.5) * 13;
      const detail = (valueNoise(x * 0.092, z * 0.092, seed ^ 0x61a7) - 0.5) * 3.2;
      const ridgeNoise = valueNoise(x * 0.014, z * 0.014, seed ^ 0x33b1);
      const ridge = 1 - Math.abs(ridgeNoise * 2 - 1);
      const mountainLift = smooth(clamp((ridge - 0.58) / 0.36, 0, 1)) * 10;
      const baseSurface = Math.floor(15 + continent + hills + detail + mountainLift);

      // ISLAND PARTICIPANT: raises coherent island groups in the land baseline.
      const islandStrength = islandStrengthAt(x, z);
      const islandVariation = valueNoise(x * 0.016, z * 0.016, seed ^ 0x6a96);
      const islandLift = Math.round(smooth(islandStrength) * (12 + islandVariation * 7));
      const provisionalSurface = baseSurface + islandLift;
      const distanceFromSpawn = Math.hypot(x, z);
      const temperature = temperatureAt(x, z, provisionalSurface);
      const moisture = valueNoise((x + 173) * 0.0040, (z - 91) * 0.0040, seed ^ 0x7ab3);
      const localClimate = valueNoise(x * 0.012, z * 0.012, seed ^ 0x79c4);

      const hotDry = smooth(clamp((temperature - 0.58) / 0.20, 0, 1)) *
        (1 - smooth(clamp((moisture - 0.34) / 0.24, 0, 1)));
      const duneField = valueNoise(x * 0.009, z * 0.009, seed ^ 0x71d2);
      const duneRidge = 1 - Math.abs(duneField * 2 - 1);
      const dunes = hotDry * (duneRidge - 0.34) * 7.5;
      const mesaField = valueNoise(x * 0.0055, z * 0.0055, seed ^ 0x71d3);
      const mesas = hotDry * smooth(clamp((temperature - 0.68) / 0.16, 0, 1)) *
        Math.round((mesaField - 0.5) * 3) * 2;
      const alpineMask = smooth(clamp((provisionalSurface - 22) / 13, 0, 1)) *
        (1 - smooth(clamp((temperature - 0.48) / 0.20, 0, 1)));
      const alpineField = valueNoise(x * 0.021, z * 0.021, seed ^ 0x71d4);
      const alpineRidge = 1 - Math.abs(alpineField * 2 - 1);
      const alpineRelief = alpineMask * Math.max(0, alpineRidge - 0.30) * 8;
      const tropicalMask = smooth(clamp((temperature - 0.58) / 0.18, 0, 1)) *
        smooth(clamp((moisture - 0.62) / 0.20, 0, 1));
      const tropicalHills = tropicalMask *
        (valueNoise(x * 0.012, z * 0.012, seed ^ 0x71d5) - 0.5) * 7;
      const wetlandMask = smooth(clamp((moisture - 0.74) / 0.18, 0, 1)) *
        (1 - smooth(clamp((temperature - 0.74) / 0.16, 0, 1)));
      const wetlandRelief = -wetlandMask * Math.max(0, provisionalSurface - 17) * 0.24;
      const matchingModBiomes = activeModBiomes.filter(biome =>
        temperature >= biome.temperatureRange[0] && temperature <= biome.temperatureRange[1] &&
        moisture >= biome.moistureRange[0] && moisture <= biome.moistureRange[1] &&
        provisionalSurface >= biome.minY && provisionalSurface <= biome.maxY
      );
      matchingModBiomes.sort((a,b)=>b.priority-a.priority || a.id.localeCompare(b.id));
      const customBiome = distanceFromSpawn > 28 ? (matchingModBiomes[0] || null) : null;
      const profileOffset = (profile,scale,strength,salt) => {
        if(strength<=0)return 0;
        const n=valueNoise(x*scale,z*scale,seed^salt);
        const ridge=1-Math.abs(n*2-1);
        if(profile==='dunes')return (ridge-0.34)*strength*1.65;
        if(profile==='ridges')return Math.max(0,ridge-0.30)*strength*1.8;
        if(profile==='mesa')return Math.round((n-0.5)*strength/3)*3;
        if(profile==='flat')return (0.5-n)*strength*0.55;
        return (n-0.5)*strength*2;
      };
      const customBiomeRelief = customBiome
        ? profileOffset(customBiome.terrainProfile,customBiome.terrainScale,customBiome.terrainStrength,customBiome.seedSalt)
        : 0;
      let modTerrainRelief=0;
      for(const modifier of activeModTerrainModifiers) {
        if(temperature<modifier.minTemperature||temperature>modifier.maxTemperature||
           moisture<modifier.minMoisture||moisture>modifier.maxMoisture||
           provisionalSurface<modifier.minY||provisionalSurface>modifier.maxY)continue;
        modTerrainRelief+=profileOffset(modifier.profile,modifier.scale,modifier.strength,modifier.seedSalt);
      }
      const landSurface = provisionalSurface + Math.round(
        dunes + mesas + alpineRelief + tropicalHills + wetlandRelief +
        customBiomeRelief + clamp(modTerrainRelief,-12,12)
      );
      const proposals = [];

      function propose(participant, biome, targetHeight, influence, waterLevel, priority) {
        const strength = clamp(influence, 0, 1);
        if (strength > 0.005) proposals.push({
          participant, biome, targetHeight, influence:strength, waterLevel, priority
        });
      }

      // OCEAN: broad shelves can continue under cold-climate biomes.
      const offshoreFade = smooth(clamp((distanceFromSpawn - 34) / 30, 0, 1));
      const oceanBlend = oceanShelfBlendAt(x, z, islandStrength) * offshoreFade;
      if (oceanBlend > 0.005) {
        const depthNoise = valueNoise(x * 0.012, z * 0.012, seed ^ 0x6a97);
        const oceanBed = Math.max(WORLD_MIN_Y + 10, -18 - Math.floor(depthNoise * 18));
        propose('ocean', 'ocean', oceanBed, oceanBlend, WATER_BIOME_LEVELS.ocean, 4);
      }

      // RIVER: proposes a meandering channel with climate- and distance-aware banks.
      const riverStrength = riverStrengthAt(x, z);
      const riverDistanceFade = smooth(clamp((distanceFromSpawn - 30) / 20, 0, 1));
      const riverClimateFade =
        (1 - smooth(clamp((temperature - 0.72) / 0.12, 0, 1))) *
        smooth(clamp((moisture - 0.12) / 0.12, 0, 1));
      // WATER-BODY OWNERSHIP: ocean is the terminal water body. Rivers may
      // approach and join its shoreline, but their channel proposal fades out
      // inside the ocean basin. At the mouth, the river adopts sea level so the
      // join never creates a second, lower water surface.
      const oceanExclusion = 1 - smooth(clamp((oceanBlend - 0.08) / 0.32, 0, 1));
      const riverBlend = smooth(clamp((riverStrength - 0.10) / 0.78, 0, 1)) *
        riverDistanceFade * riverClimateFade * oceanExclusion;
      if (riverBlend > 0.005) {
        const riverBed = 6 + Math.floor(valueNoise(x * 0.031, z * 0.031, seed ^ 0x4ab3) * 3);
        const riverWaterLevel = oceanBlend > 0.08
          ? WATER_BIOME_LEVELS.ocean
          : WATER_BIOME_LEVELS.river;
        propose('river', 'river', riverBed, riverBlend, riverWaterLevel, 3);
      }

      // LAKES are independent inland basins, never overlays on an ocean or
      // river channel. Soft exclusion bands avoid hard circular cut-offs.
      const lakeStrength = lakeStrengthAt(x, z);
      const lakeDistanceFade = smooth(clamp((distanceFromSpawn - 27) / 18, 0, 1));
      const lakeClimateFade =
        (1 - smooth(clamp((temperature - 0.74) / 0.12, 0, 1))) *
        smooth(clamp((moisture - 0.16) / 0.14, 0, 1)) *
        (1 - smooth(clamp((landSurface - 24) / 8, 0, 1)));
      const riverExclusion = 1 - smooth(clamp((riverStrength - 0.06) / 0.28, 0, 1));
      const lakeBlend = smooth(clamp((lakeStrength - 0.12) / 0.78, 0, 1)) *
        lakeDistanceFade * lakeClimateFade * oceanExclusion * riverExclusion;
      if (lakeBlend > 0.005) {
        const lakeBed = 6 + Math.floor(valueNoise(x * 0.026, z * 0.026, seed ^ 0x6a98) * 3);
        propose('lake', 'lake', lakeBed, lakeBlend, WATER_BIOME_LEVELS.lake, 2);
      }

      // MANGROVE: requests warm, wet lowland rather than an isolated biome wall.
      const mangroveBlend =
        smooth(clamp((temperature - 0.64) / 0.12, 0, 1)) *
        smooth(clamp((moisture - 0.46) / 0.12, 0, 1)) *
        (1 - smooth(clamp((landSurface - 20) / 8, 0, 1)));
      if (mangroveBlend > 0.005) {
        const mangroveBed = 6 + Math.floor(valueNoise(x * 0.024, z * 0.024, seed ^ 0x6a99) * 3);
        propose('mangrove_swamp', 'mangrove_swamp', mangroveBed, mangroveBlend,
          WATER_BIOME_LEVELS.mangrove_swamp, 1);
      }

      // NEGOTIATION: overlapping features share influence. No one feature
      // overwrites a whole column; combined targets create gentler transitions.
      let totalInfluence = 0;
      let weightedTarget = 0;
      for (const proposal of proposals) {
        totalInfluence += proposal.influence;
        weightedTarget += proposal.targetHeight * proposal.influence;
      }
      const agreedInfluence = clamp(totalInfluence, 0, 1);
      const negotiatedTarget = totalInfluence > 0 ? weightedTarget / totalInfluence : landSurface;
      const height = totalInfluence > 0
        ? Math.floor(landSurface + (negotiatedTarget - landSurface) * agreedInfluence)
        : Math.max(14, landSurface);

      // Water exists only where a terrain participant won a real lowland
      // proposal. Distance and climate were already blended smoothly into each
      // proposal, so no second binary gate can draw a circular rim on the map.
      const waterCandidates = proposals.filter(proposal => height < proposal.waterLevel - 1);
      waterCandidates.sort((a, b) => b.influence - a.influence || b.priority - a.priority);
      const waterAgreement = waterCandidates[0] || null;
      const plan = {
        height,
        landSurface,
        islandStrength,
        dominantFeature: proposals.slice().sort((a, b) =>
          b.influence - a.influence || b.priority - a.priority
        )[0]?.participant || 'land',
        waterLevel: waterAgreement ? waterAgreement.waterLevel : null,
        waterBiome: waterAgreement ? waterAgreement.biome : null,
        customBiome: customBiome ? customBiome.id : null
      };
      if (terrainPlanCache.size >= TERRAIN_CACHE_LIMIT) {
        terrainPlanCache.delete(terrainPlanCache.keys().next().value);
      }
      terrainPlanCache.set(key, plan);
      return plan;
    }

    function rawHeightAtUncached(x, z) {
      return terrainPlanAt(x, z).height;
    }

    // Temperature is a world climate field, cooled by elevation. These three
    // bands are shared by biome selection and shoreline rules.
    function temperatureAt(x, z, knownElevation) {
      const elevation = Number.isFinite(knownElevation) ? knownElevation : heightAt(x, z);
      const base = valueNoise(x * 0.0040, z * 0.0040, seed ^ 0x2f11);
      const altitudeCooling = clamp(Math.max(0, elevation - 22) * 0.0045, 0, 0.18);
      return clamp(base - altitudeCooling, 0, 1);
    }

    function temperatureBandAt(x, z, knownElevation) {
      const temperature = temperatureAt(x, z, knownElevation);
      return temperature < 0.42 ? 'cold' : temperature > 0.68 ? 'hot' : 'warm';
    }

    // Return the actual water level produced by natural terrain generation.
    // Kept independent of biomeAt() so coast detection cannot recurse.
    function rawHeightAt(x, z) {
      const key = key2(x, z);
      if (rawHeightCache.has(key)) return rawHeightCache.get(key);
      return rememberTerrainValue(rawHeightCache, key, rawHeightAtUncached(x, z));
    }

    function naturalWaterLevelAtUncached(x, z) {
      // Water comes from the same agreement that set this column's elevation.
      return terrainPlanAt(x, z).waterLevel;
    }

    // Beaches only exist beside generated water. The shoreline is flattened to
    // that water's surface level, rather than appearing as a sunken sand strip.
    function naturalWaterLevelAt(x, z) {
      const key = key2(x, z);
      if (waterLevelCache.has(key)) return waterLevelCache.get(key);
      return rememberTerrainValue(waterLevelCache, key, naturalWaterLevelAtUncached(x, z));
    }

    function shorelineWaterLevelAtUncached(x, z, knownElevation) {
      const elevation = rawHeightAt(x, z);
      const ownWaterLevel = naturalWaterLevelAt(x, z);
      if (ownWaterLevel !== null && elevation < ownWaterLevel) return null;

      // A two-block coast band lets an island have an actual sandy shoreline
      // instead of a single pixel-thin ring. Use the nearest water cells so
      // different water levels do not get averaged into a strange shoreline.
      const nearbyWater = [];
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dz === 0) continue;
          const distanceSquared = dx * dx + dz * dz;
          if (distanceSquared > 5) continue;
          const nx = x + dx, nz = z + dz;
          const level = naturalWaterLevelAt(nx, nz);
          if (level === null || rawHeightAt(nx, nz) >= level) continue;
          nearbyWater.push({ level, distanceSquared });
        }
      }
      if (!nearbyWater.length) return null;

      nearbyWater.sort((a, b) => a.distanceSquared - b.distanceSquared || a.level - b.level);
      const nearestDistance = nearbyWater[0].distanceSquared;
      const nearestLevels = nearbyWater
        .filter(entry => entry.distanceSquared === nearestDistance)
        .map(entry => entry.level)
        .sort((a, b) => a - b);
      const shorelineLevel = nearestLevels[Math.floor(nearestLevels.length / 2)];
      if (elevation < shorelineLevel - 3 || elevation > shorelineLevel + 5) return null;
      return shorelineLevel;
    }

    function shorelineWaterLevelAt(x, z, knownElevation) {
      const key = key2(x, z);
      if (shorelineCache.has(key)) return shorelineCache.get(key);
      return rememberTerrainValue(shorelineCache, key, shorelineWaterLevelAtUncached(x, z, knownElevation));
    }

    // Shared surface-height query. Gradual water-edge slopes are already part
    // of raw terrain; the shoreline scan only selects sand/beach materials.
    function heightAt(x, z) {
      return rawHeightAt(x, z);
    }

    // Broad climate fields use deterministic cold, warm and hot temperature bands.
    function biomeAtUncached(x, z, knownElevation) {
      const terrainPlan = terrainPlanAt(x, z);
      const elevation = Number.isFinite(knownElevation) ? knownElevation : terrainPlan.height;
      const distanceFromSpawn = Math.hypot(x, z);
      if (distanceFromSpawn < 28) return 'plains';

      const temperature = temperatureAt(x, z, elevation);
      const temperatureBand = temperature < 0.42 ? 'cold' : temperature > 0.68 ? 'hot' : 'warm';
      const moisture = valueNoise((x + 173) * 0.0040, (z - 91) * 0.0040, seed ^ 0x7ab3);
      const climateDetail = valueNoise(x * 0.012, z * 0.012, seed ^ 0x79c4);
      const localMoisture = clamp(moisture + (climateDetail - 0.5) * 0.10, 0, 1);

      // The water biome follows the accepted terrain proposal, so a climate
      // biome cannot independently erase a river or lake channel.
      if (terrainPlan.waterBiome) return terrainPlan.waterBiome;
      if (temperatureBand !== 'cold' && shorelineWaterLevelAt(x, z, elevation) !== null) return 'beach';
      if (terrainPlan.customBiome) return terrainPlan.customBiome;

      if (elevation >= 38) return 'mountains';
      if (temperature > 0.70 && moisture < 0.24 && elevation >= 24 && elevation < 38 && climateDetail > 0.54) return 'volcanic';
      if (elevation > 18 && elevation < 36 && temperature > 0.34 && temperature < 0.66 &&
          localMoisture > 0.76 && climateDetail > 0.58) return 'redwood_forest';
      if (elevation > 31 && temperatureBand === 'cold' && localMoisture > 0.40) return 'grove';
      if (temperature < 0.25) return 'snowy';
      if (temperatureBand === 'cold' && localMoisture > 0.48 && climateDetail > 0.67) return 'old_growth_taiga';
      if (temperatureBand === 'cold' && localMoisture > 0.48) return 'taiga';
      if (temperatureBand === 'warm' && temperature > 0.44 && temperature < 0.64 && localMoisture > 0.73 && climateDetail > 0.55) return 'dark_forest';
      if (elevation > 22 && elevation < 36 && temperature > 0.40 && temperature < 0.72 && localMoisture > 0.37 && localMoisture < 0.67) return 'meadow';
      if (temperatureBand !== 'cold' && temperature > 0.43 && temperature < 0.68 && localMoisture > 0.48 && climateDetail > 0.76) return 'flower_forest';
      if (temperatureBand === 'hot' && localMoisture > 0.78) return 'mangrove_swamp';
      if (temperatureBand === 'hot' && moisture < 0.28) return 'badlands';
      if (temperatureBand === 'hot' && moisture < 0.43) return 'savanna';
      if (temperatureBand === 'hot' && moisture > 0.69) return 'jungle';
      if (localMoisture > 0.76 && temperatureBand === 'warm') return 'swamp';
      if (temperatureBand === 'hot' && temperature > 0.73 && moisture < 0.58) return 'desert';
      if (temperatureBand === 'warm' && temperature > 0.55 && moisture > 0.57) return 'cherry';
      if (temperatureBand === 'warm' && temperature > 0.39 && temperature < 0.61 && moisture > 0.39 && moisture < 0.66) return 'autumn';
      if (temperatureBand === 'warm' && temperature > 0.40 && temperature < 0.61 && moisture > 0.58) return 'birch';
      if (localMoisture > 0.59) return 'forest';
      return 'plains';
    }

    function biomeAt(x, z, knownElevation) {
      const key = key2(x, z);
      if (biomeCache.has(key)) return biomeCache.get(key);
      return rememberTerrainValue(biomeCache, key, biomeAtUncached(x, z, knownElevation));
    }

    function caveBiomeAt(x, z) {
      const crystalField = valueNoise((x - 311) * 0.0105, (z + 127) * 0.0105, seed ^ 0x9ca7);
      if (crystalField > 0.79) return 'crystal_caves';
      const moisture = valueNoise((x + 173) * 0.0040, (z - 91) * 0.0040, seed ^ 0x7ab3);
      return moisture > 0.53 ? 'lush_caves' : 'dripstone_caves';
    }

    // The HUD previously displayed the surface biome even inside a cave.
    function biomeAtPlayer(x, y, z) {
      const bx = Math.floor(x), bz = Math.floor(z);
      const surfaceTop = heightAt(bx, bz);
      const feetY = Math.floor(y + 0.08);
      if (feetY < surfaceTop - 7 &&
          getLoadedBlock(bx, feetY, bz) === 0 &&
          getLoadedBlock(bx, feetY + 1, bz) === 0 &&
          isCaveVoxel(bx, feetY, bz, surfaceTop)) {
        return caveBiomeAt(bx, bz);
      }
      return biomeAt(bx, bz, surfaceTop);
    }

    function isWaterBiome(biome) {
      return biome === 'ocean' || biome === 'river' || biome === 'lake' || biome === 'mangrove_swamp';
    }

    function biomeLabel(biome) {
      return ({
        plains: 'Plains', forest: 'Forest', birch: 'Birch Forest', snowy: 'Snowy Taiga', desert: 'Desert',
        mountains: 'Mountains', taiga: 'Taiga', jungle: 'Jungle', swamp: 'Swamp',
        savanna: 'Savanna', badlands: 'Badlands', ocean: 'Deep Ocean', river: 'River',
        lake: 'Lake', beach: 'Beach', cherry: 'Cherry Grove', autumn: 'Autumn Forest',
        meadow: 'Meadow', flower_forest: 'Flower Forest', dark_forest: 'Dark Forest',
        old_growth_taiga: 'Old Growth Taiga', grove: 'Grove', mangrove_swamp: 'Mangrove Swamp',
        redwood_forest: 'Redwood Forest', volcanic: 'Volcanic Highlands',
        lush_caves: 'Lush Caves', dripstone_caves: 'Dripstone Caves', crystal_caves: 'Crystal Caverns'
      })[biome] || activeModBiomes.find(item=>item.id===biome)?.name || (voidWorld ? 'Void Arena' : 'Plains');
    }

    // Deterministic coarse-grid pool candidates keep lava basins aligned
    // across chunk boundaries without storing a separate world feature map.
    function findNaturalPool(x, z, grid, salt, chance, radiusMin, radiusMax, minY = null, maxY = null) {
      const cellX = floorDiv(x, grid), cellZ = floorDiv(z, grid);
      let best = null, bestDistance = Infinity;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const gx = cellX + dx, gz = cellZ + dz;
          if (hash2(gx, gz, seed ^ salt) >= chance) continue;
          const centerX = gx * grid + 5 + Math.floor(hash2(gx, gz, seed ^ (salt + 0x101)) * (grid - 10));
          const centerZ = gz * grid + 5 + Math.floor(hash2(gz, gx, seed ^ (salt + 0x203)) * (grid - 10));
          const radius = radiusMin + hash2(gx, gz, seed ^ (salt + 0x307)) * (radiusMax - radiusMin);
          const ddx = x - centerX, ddz = z - centerZ;
          const distanceSq = ddx * ddx + ddz * ddz;
          if (distanceSq > radius * radius || distanceSq >= bestDistance) continue;
          const poolY = Number.isFinite(minY) && Number.isFinite(maxY)
            ? Math.floor(minY + hash2(gx, gz, seed ^ (salt + 0x409)) * (maxY - minY + 1))
            : heightAt(centerX, centerZ) - 1;
          best = { x: centerX, z: centerZ, y: poolY, radius, distanceSq };
          bestDistance = distanceSq;
        }
      }
      return best;
    }

    function isCaveVoxel(x, y, z, surfaceTop) {
      if (y < WORLD_MIN_Y + 4 || y > surfaceTop - 8) return false;

      // Two world-space fields replace the old three-field carve test. The very
      // broad field opens mega chambers; the higher-frequency field connects
      // them with winding tunnels and roughens their walls. Coordinates are
      // global, so the networks remain continuous at chunk borders.
      const megaField = valueNoise3(
        x * 0.020,
        y * 0.030,
        z * 0.020,
        seed ^ 0x2a71
      );
      const tunnelField = valueNoise3(
        x * 0.052,
        y * 0.082,
        z * 0.052,
        seed ^ 0x73a9
      );

      return (megaField > 0.68 && tunnelField > 0.38) ||
        (megaField > 0.53 && tunnelField > 0.72);
    }

    function isCaveEntrance(x, y, z, surfaceTop) {
      const cellX = floorDiv(x, 32);
      const cellZ = floorDiv(z, 32);
      const roll = hash2(cellX, cellZ, seed ^ 0x4c31);
      if (roll < 0.91) return false;

      const centerX = cellX * 32 + 5 + Math.floor(hash2(cellX, cellZ, seed ^ 0x1337) * 22);
      const centerZ = cellZ * 32 + 5 + Math.floor(hash2(cellZ, cellX, seed ^ 0x1b73) * 22);
      const depth = surfaceTop - y;
      if (depth < 0 || depth > 16) return false;

      // A small surface opening bends into a descending cave tunnel.
      const bendX = Math.sin(depth * 0.22) * 1.5;
      const bendZ = Math.cos(depth * 0.19) * 1.3;
      const dx = x - (centerX + bendX);
      const dz = z - (centerZ + bendZ);
      const radiusSquared = depth < 3 ? 2.5 : 1.65;
      return dx * dx + dz * dz <= radiusSquared;
    }

    function chunkIndex(x, y, z) {
      // Chunk storage is zero-based internally; world coordinates remain -100..60.
      return ((y - WORLD_MIN_Y) * CHUNK_SIZE + z) * CHUNK_SIZE + x;
    }

    function makeChunk(cx, cz) {
      const chunk = {
        cx, cz,
        blocks: new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE),
        buffer: null,
        vertexCount: 0,
        waterBuffer: null,
        waterVertexCount: 0,
        waterSimulationSeeded: false,
        waterColorOffset: 0,
        waterUvOffset: 0,
        needsMesh: true,
        meshBuild: null,
        generationComplete: !!voidWorld,
        generationFailed: false,
        lastUsed: frameCounter
      };
      if (voidWorld) {
        for (const [editKey, id] of edits) {
          const p = editKey.split(',').map(Number);
          if (floorDiv(p[0], CHUNK_SIZE) === cx && floorDiv(p[2], CHUNK_SIZE) === cz && p[1] >= WORLD_MIN_Y && p[1] <= WORLD_MAX_Y) {
            chunk.blocks[chunkIndex(mod(p[0], CHUNK_SIZE), p[1], mod(p[2], CHUNK_SIZE))] = id;
          }
        }
      }
      return chunk;
    }

    // Chunk terrain is generated in resumable column/row slices. This keeps
    // expensive noise, caves and structure placement from blocking a render frame.
    function* generateChunkContent(chunk) {
      const cx = chunk.cx;
      const cz = chunk.cz;
      const baseX = cx * CHUNK_SIZE;
      const baseZ = cz * CHUNK_SIZE;

      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const x = baseX + lx;
          const z = baseZ + lz;
          const terrainPlan = terrainPlanAt(x, z);
          const naturalTop = terrainPlan.height;
          const biome = biomeAt(x, z, naturalTop);
          const customBiomeDef = terrainPlan.customBiome
            ? activeModBiomes.find(item=>item.id===terrainPlan.customBiome) || null
            : null;
          const top = naturalTop;
          const riverStrength = riverStrengthAt(x, z);
          const beach = biome === 'beach';
          const waterSurfaceY = Number.isFinite(terrainPlan.waterLevel) ? terrainPlan.waterLevel : null;
          const isShore = biome === 'beach';
          for (let y = WORLD_MIN_Y; y <= top; y++) {
            let id;
            if (y === WORLD_MIN_Y || (y < WORLD_MIN_Y + 3 && hash3(x, y, z, seed ^ 0x7bed) > 0.48)) id = 7;
            else if (y >= top - 16 && isCaveEntrance(x, y, z, top)) continue;
            else if (y === top) {
              if (customBiomeDef) id = customBiomeDef.topBlock;
              else if (biome === 'volcanic') id = 74;
              else if (biome === 'snowy' || biome === 'taiga' || (biome === 'mountains' && top > 38)) id = 28;
              else if (biome === 'mountains') id = 3;
              else if (biome === 'badlands') id = 29;
              else if (biome === 'swamp' && hash2(x, z, seed ^ 0x77a1) > 0.62) id = 67;
              else if (isWaterBiome(biome) || isShore || biome === 'desert') id = 6;
              else id = 1;
            } else if (y >= top - 3) {
              if (customBiomeDef) id = customBiomeDef.fillerBlock;
              else if (biome === 'volcanic') id = 74;
              else if (biome === 'badlands') id = 29;
              else if (isWaterBiome(biome) || isShore || biome === 'desert') id = 6;
              else if (biome === 'swamp') id = 67;
              else if (riverStrength > 0.45 && y === top - 1) id = 68;
              else id = 2;
            } else {
              if (isCaveVoxel(x, y, z, top)) continue;
              if ((biome === 'desert' || biome === 'badlands') && y >= top - 9) id = 29;
              else {
                const oreRoll = hash3(x, y, z, seed ^ 0x119);
                const depth = top - y;
                const deep = y < -8;
                // Deepslate ore variants are restricted to the deepslate band.
                if (deep && oreRoll > 0.99945 && y < -88) id = 86;
                else if (deep && oreRoll > 0.99915 && y < -76) id = 85;
                else if (deep && oreRoll > 0.99885 && y < -64) id = 84;
                else if (deep && oreRoll > 0.9982 && y < -52) id = 82;
                else if (deep && oreRoll > 0.9970 && y < -36) id = 81;
                else if (deep && oreRoll > 0.9948 && y < -20) id = 80;
                else if (deep && oreRoll > 0.9928 && y < -10) id = 83;
                else if (deep && oreRoll > 0.9900 && depth > 7) id = 79;
                else if (oreRoll > 0.9885 && y > 0 && y < 28) id = 15;
                else if (oreRoll > 0.9870 && y > 0 && y < 34) id = 14;
                else if (oreRoll > 0.9840 && y > 0 && y < 39) id = 13;
                else if (oreRoll > 0.9810) id = deep ? 79 : 8;
                else id = deep ? 74 : 3;
              }
            }
            chunk.blocks[chunkIndex(lx, y, lz)] = id;
          }

          // Cave biomes decorate real cave surfaces. Lush caves get sparse
          // moss/berries; dripstone caves grow spikes from ceilings and floors.
          const caveStyle = caveBiomeAt(x, z);
          if (caveStyle === 'lush_caves') {
            // Decorate actual cave floor/ceiling cells, not one arbitrary Y sample.
            const minCaveY = WORLD_MIN_Y + 10;
            const maxCaveY = Math.min(top - 5, WORLD_MAX_Y - 2);
            let lushDecorations = 0;
            for (let sampleY = minCaveY; sampleY <= maxCaveY; sampleY += 4) {
              const sampleIndex = chunkIndex(lx, sampleY, lz);
              if (chunk.blocks[sampleIndex] !== 0 || !isCaveVoxel(x, sampleY, z, top)) continue;
              const aboveId = chunk.blocks[chunkIndex(lx, sampleY + 1, lz)];
              const belowId = chunk.blocks[chunkIndex(lx, sampleY - 1, lz)];
              const ceilingSolid = !!(BLOCKS[aboveId] && BLOCKS[aboveId].solid);
              const floorSolid = !!(BLOCKS[belowId] && BLOCKS[belowId].solid);
              const roll = hash3(x, sampleY, z, seed ^ 0xcca2);
              if (floorSolid && roll > 0.70) {
                chunk.blocks[sampleIndex] = 123;
                lushDecorations++;
              } else if (ceilingSolid && roll > 0.91) {
                chunk.blocks[sampleIndex] = 124;
                trackLocalLight(x, sampleY, z, 124);
                lushDecorations++;
              }
              if (lushDecorations >= 2) break;
            }
          } else {
            // Search along the whole column for actual cave roof/floor cells.
            // Sparse random Y samples often miss narrow chambers completely.
            const minCaveY = WORLD_MIN_Y + 9;
            const yOffset = Math.floor(hash2(x, z, seed ^ 0xcca4) * 2);
            let placedDripstone = false;
            for (let sampleY = minCaveY + yOffset; sampleY < top - 4; sampleY += 4) {
              const sampleIndex = chunkIndex(lx, sampleY, lz);
              if (chunk.blocks[sampleIndex] !== 0 || !isCaveVoxel(x, sampleY, z, top)) continue;
              const aboveId = sampleY < WORLD_MAX_Y ? chunk.blocks[chunkIndex(lx, sampleY + 1, lz)] : 0;
              const belowId = sampleY > WORLD_MIN_Y ? chunk.blocks[chunkIndex(lx, sampleY - 1, lz)] : 0;
              const ceilingSolid = !!(BLOCKS[aboveId] && BLOCKS[aboveId].solid);
              const floorSolid = !!(BLOCKS[belowId] && BLOCKS[belowId].solid);
              const roll = hash3(x, sampleY, z, seed ^ 0xcca5);
              if (ceilingSolid && roll > 0.91) {
                const length = 1 + Math.floor(hash3(x, sampleY, z, seed ^ 0xcca6) * 4);
                for (let n = 0; n < length; n++) {
                  const py = sampleY - n;
                  if (py < WORLD_MIN_Y + 1) break;
                  const pi = chunkIndex(lx, py, lz);
                  if (chunk.blocks[pi] !== 0 || !isCaveVoxel(x, py, z, top)) break;
                  chunk.blocks[pi] = 126;
                }
                placedDripstone = true;
                break;
              }
              if (floorSolid && roll > 0.91) {
                const length = 1 + Math.floor(hash3(x, sampleY, z, seed ^ 0xcca7) * 4);
                for (let n = 0; n < length; n++) {
                  const py = sampleY + n;
                  if (py >= top - 3) break;
                  const pi = chunkIndex(lx, py, lz);
                  if (chunk.blocks[pi] !== 0 || !isCaveVoxel(x, py, z, top)) break;
                  chunk.blocks[pi] = 126;
                }
                placedDripstone = true;
                break;
              }
            }
          }

          // Underground lava pools form shallow, irregular basins on actual cave
          // floors. Their centres are seed-stable and never cross the deepslate band.
          const undergroundLava = findNaturalPool(x, z, 40, 0x5a71, 0.055, 2.2, 4.1, -70, -18);
          if (undergroundLava && top - undergroundLava.y > 8) {
            for (let lavaY = undergroundLava.y + 4; lavaY >= undergroundLava.y - 4; lavaY--) {
              if (lavaY <= WORLD_MIN_Y + 2 || lavaY >= top - 4) continue;
              const lavaIndex = chunkIndex(lx, lavaY, lz);
              const floorId = chunk.blocks[chunkIndex(lx, lavaY - 1, lz)];
              if (chunk.blocks[lavaIndex] !== 0 || !isCaveVoxel(x, lavaY, z, top) ||
                  !BLOCKS[floorId] || !BLOCKS[floorId].solid) continue;
              chunk.blocks[lavaIndex] = 144;
              trackLocalLight(x, lavaY, z, 144);
              break;
            }
          }

          // Large water sub-biomes have their own water levels and consistently
          // cover connected columns; beaches remain a dry transition zone.
          const inWaterway = isWaterBiome(biome) && terrainPlan.waterBiome === biome &&
            waterSurfaceY !== null && (biome !== 'ocean' || x * x + z * z > 28 * 28);
          if (inWaterway && top < waterSurfaceY - 1) {
            for (let waterY = top + 1; waterY < waterSurfaceY; waterY++) {
              chunk.blocks[chunkIndex(lx, waterY, lz)] = 64;
            }
            const inOcean = biome === 'ocean';
            if (inOcean && top <= 9) {
              const reef = hash2(x, z, seed ^ 0x0cea);
              if (reef > 0.91) {
                chunk.blocks[chunkIndex(lx, top + 1, lz)] = 88 + Math.floor(hash2(x, z, seed ^ 0x0ceb) * 4);
              } else if (reef > 0.77) {
                const waterDepth = waterSurfaceY - top - 1;
                if (reef > 0.85 && waterDepth >= 3) {
                  // Kelp grows upward from the seabed as connected underwater segments.
                  const kelpHeight = Math.min(2 + Math.floor(hash2(x, z, seed ^ 0x0cec) * 4), Math.max(1, waterDepth - 1));
                  for (let segment = 0; segment < kelpHeight; segment++) {
                    const kelpY = top + 1 + segment;
                    const kelpIndex = chunkIndex(lx, kelpY, lz);
                    if (isWaterBlock(chunk.blocks[kelpIndex])) chunk.blocks[kelpIndex] = 95;
                  }
                } else {
                  chunk.blocks[chunkIndex(lx, top + 1, lz)] = 94;
                }
              }
              if (reef > 0.985 && top + 1 <= WORLD_MAX_Y) chunk.blocks[chunkIndex(lx, top + 1, lz)] = 92;
            }
          }

          // Rare exposed lava springs carve a small, mostly level basin into
          // dry terrain. The surrounding columns use the same world-grid seed.
          const surfaceLava = findNaturalPool(x, z, 64, 0x5b82, 0.035, 2.4, 3.8);
          const volcanicSurfaceBiome = biome === 'volcanic' || biome === 'badlands' || biome === 'mountains' || biome === 'desert';
          if (surfaceLava && volcanicSurfaceBiome && top > 12 && !inWaterway &&
              !isWaterBiome(biome) && top >= surfaceLava.y && top - surfaceLava.y <= 3) {
            for (let clearY = surfaceLava.y; clearY <= top; clearY++) {
              chunk.blocks[chunkIndex(lx, clearY, lz)] = 0;
            }
            chunk.blocks[chunkIndex(lx, surfaceLava.y, lz)] = 144;
            trackLocalLight(x, surfaceLava.y, z, 144);
          }
          yield;
        }
      }

      // Clouds are rendered as smooth, high-altitude 3D cumulus forms by
      // renderer-webgpu.js. Do not store block-shaped cloud voxels in chunks.


      // Biome-aware trees use stable world-coordinate rolls and species-specific
      // silhouettes. The wider halo keeps crowns and branches seamless at chunks.
      for (let z = baseZ - 5; z < baseZ + CHUNK_SIZE + 5; z++) {
        for (let x = baseX - 5; x < baseX + CHUNK_SIZE + 5; x++) {
          const top = heightAt(x,z), biome = biomeAt(x,z,top);
          if (biome === 'desert' || biome === 'badlands' || biome === 'mountains' ||
              biome === 'meadow' || isWaterBiome(biome) || biome === 'beach' ||
              (x*x+z*z < 11*11)) continue;
          const treeChance = biome === 'redwood_forest' ? .92 : biome === 'jungle' ? .958 : biome === 'dark_forest' ? .945 :
            biome === 'old_growth_taiga' ? .965 : biome === 'flower_forest' ? .974 :
            biome === 'grove' ? .984 : biome === 'cherry' ? .968 :
            biome === 'autumn' ? .972 : biome === 'forest' ? .978 :
            biome === 'birch' ? .980 : (biome === 'snowy' || biome === 'taiga') ? .984 :
            biome === 'swamp' ? .986 : biome === 'savanna' ? .991 : .996;
          if (hash2(x,z,seed ^ 0x7f31) < treeChance || top <= 10 || top > 27) continue;

          const variant = Math.floor(hash2(x,z,seed ^ 0x5ca7)*3);
          const conifer = biome === 'snowy' || biome === 'taiga' ||
            biome === 'old_growth_taiga' || biome === 'grove';
          const trunkId = biome === 'cherry' ? 127 : biome === 'birch' ? 65 : 4;
          const leafId = biome === 'redwood_forest' ? 33 : biome === 'savanna' ? 150 : biome === 'cherry' ? 128 : biome === 'autumn' ? 130 :
            conifer ? 33 : biome === 'birch' ? 66 : 5;
          const h = hash2(x,z,seed ^ 0x23a1);
          const trunkHeight = biome === 'redwood_forest' ? 12+Math.floor(h*7) : biome === 'jungle' ? 8+Math.floor(h*4) :
            conifer ? 7+Math.floor(h*4) : biome === 'cherry' ? 5+Math.floor(h*3) :
            biome === 'birch' ? 6+Math.floor(h*3) : biome === 'savanna' ? 4+Math.floor(h*3) :
            4+Math.floor(h*3);
          for (let y=top+1;y<=top+trunkHeight;y++) putLocalGenerated(chunk,x,y,z,trunkId);
          if(biome==='redwood_forest') {
            for(const [rx,rz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
              putLocalGenerated(chunk,x+rx,top+1,z+rz,trunkId);
              putLocalGenerated(chunk,x+rx*2,top+1,z+rz*2,trunkId);
            }
          }
          const crownY=top+trunkHeight;
          const leafLayer=(cx,cy,cz,rx,rz,sparse=.16)=>{
            for(let dz=-rz;dz<=rz;dz++) for(let dx=-rx;dx<=rx;dx++){
              const edge=(dx*dx)/(rx*rx+.25)+(dz*dz)/(rz*rz+.25);
              if(edge>1.18 || (edge>.72 && hash2(cx+dx,cz+dz,seed ^ (0x4c19+cy*17))<sparse)) continue;
              putLocalGenerated(chunk,cx+dx,cy,cz+dz,leafId);
            }
          };
          const branch=(dx,dz,branchY,length)=>{
            for(let n=1;n<=length;n++){
              putLocalGenerated(chunk,x+Math.sign(dx)*n,branchY+(n>1?1:0),z+Math.sign(dz)*n,trunkId);
            }
          };

          if(biome==='redwood_forest'){
            leafLayer(x,crownY+2,z,2,2,.07);
            leafLayer(x,crownY+1,z,3,3,.08);
            leafLayer(x,crownY,z,4,4,.10);
            leafLayer(x,crownY-1,z,4,4,.12);
            leafLayer(x,crownY-2,z,3,3,.16);
          }else if(conifer){
            const profile=variant===1
              ? [[2,0],[1,1],[0,1],[-1,2],[-2,2],[-3,2],[-4,3],[-5,2],[-6,1]]
              : [[2,0],[1,1],[0,1],[-1,2],[-2,2],[-3,3],[-4,2],[-5,1]];
            for(const [dy,r] of profile) leafLayer(x,crownY+dy,z,r,r,.12);
          }else if(biome==='cherry'){
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
              if(hash2(x+dx,z+dz,seed ^ 0x5ca8)>.38) branch(dx,dz,crownY-2,variant===1?3:2);
            }
            leafLayer(x,crownY+1,z,variant===1?2:1,variant===1?2:1,.10);
            leafLayer(x,crownY,z,3,variant===0?2:3,.12);
            leafLayer(x,crownY-1,z,3,variant===0?2:3,.16);
            leafLayer(x,crownY-2,z,2,2,.22);
            for(const [dx,dz] of [[2,0],[-2,0],[0,2],[0,-2]]){
              if(hash2(x+dx,z+dz,seed ^ 0x5ca9)>.45) leafLayer(x+dx,crownY-1,z+dz,2,2,.18);
            }
          }else if(biome==='jungle'){
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) branch(dx,dz,crownY-2,2);
            leafLayer(x,crownY+1,z,2,2,.10); leafLayer(x,crownY,z,3,3,.12);
            leafLayer(x,crownY-1,z,3,3,.16); leafLayer(x,crownY-2,z,2,2,.22);
          }else if(biome==='birch'){
            leafLayer(x,crownY+2,z,1,1,.08); leafLayer(x,crownY+1,z,2,2,.12);
            leafLayer(x,crownY,z,2,2,.16); leafLayer(x,crownY-1,z,1,2,.22);
          }else if(biome==='savanna'){
            const dx=variant===0?1:variant===1?-1:0, dz=variant===2?1:0;
            branch(dx||1,dz,crownY-2,3);
            leafLayer(x+dx*2,crownY+1,z+dz*2,2,2,.10);
            leafLayer(x+dx*2,crownY,z+dz*2,3,2,.14);
            leafLayer(x+dx*2,crownY-1,z+dz*2,3,2,.18);
          }else if(variant===0){
            leafLayer(x,crownY+1,z,1,1,.08); leafLayer(x,crownY,z,2,2,.16);
            leafLayer(x,crownY-1,z,2,2,.18); leafLayer(x,crownY-2,z,1,2,.24);
          }else if(variant===1){
            leafLayer(x,crownY+1,z,2,2,.10); leafLayer(x,crownY,z,3,3,.12);
            leafLayer(x,crownY-1,z,3,3,.16); leafLayer(x,crownY-2,z,3,2,.20);
            branch(1,0,crownY-2,1); branch(-1,0,crownY-2,1);
          }else{
            for(const [dx,dz] of [[0,0],[2,0],[-2,0],[0,2],[0,-2]]){
              leafLayer(x+dx,crownY+(dx===0&&dz===0?0:1),z+dz,dx===0&&dz===0?2:1,dx===0&&dz===0?2:1,.12);
            }
            leafLayer(x,crownY-1,z,2,2,.20); branch(1,0,crownY-2,2);
          }
        }
        yield;
      }

      // Sparse cacti give deserts a distinct silhouette. Their positions and heights
      // are deterministic, and the small loop only touches columns near this chunk.
      for (let z = baseZ - 2; z < baseZ + CHUNK_SIZE + 2; z++) {
        for (let x = baseX - 2; x < baseX + CHUNK_SIZE + 2; x++) {
          const cactusBiome = biomeAt(x, z);
          if ((cactusBiome !== 'desert' && cactusBiome !== 'badlands') || hash2(x, z, seed ^ 0x6c41) < 0.994) continue;
          const top = heightAt(x, z);
          if (top <= 11 || top > 25) continue;
          const height = 1 + Math.floor(hash2(x, z, seed ^ 0x6c42) * 3);
          for (let y = top + 1; y <= top + height; y++) putLocalGenerated(chunk, x, y, z, 30);
        }
        yield;
      }

      // Deterministic boulder groups add silhouettes to mountain slopes and taiga edges.
      for (let z = baseZ - 2; z < baseZ + CHUNK_SIZE + 2; z++) {
        for (let x = baseX - 2; x < baseX + CHUNK_SIZE + 2; x++) {
          const ground = heightAt(x, z);
          const rockBiome = biomeAt(x, z, ground);
          if (rockBiome !== 'mountains' && rockBiome !== 'taiga' && rockBiome !== 'volcanic' && rockBiome !== 'badlands') continue;
          const featureThreshold = rockBiome === 'volcanic' ? 0.988 : rockBiome === 'badlands' ? 0.996 : 0.994;
          if (hash2(x, z, seed ^ 0x6d21) < featureThreshold) continue;
          if (ground < 15 || ground >= 34) continue;
          const volcanic = rockBiome === 'volcanic';
          const badlands = rockBiome === 'badlands';
          putLocalGenerated(chunk, x, ground + 1, z, volcanic ? 74 : badlands ? 29 : 10);
          if (badlands) {
            // Hoodoo pillars have layered sandstone stems and a harder cap.
            const hoodooHeight = 3 + Math.floor(hash2(x,z,seed ^ 0x6d26) * 5);
            for (let sy=2;sy<=hoodooHeight;sy++) {
              putLocalGenerated(chunk,x,ground+sy,z,sy===hoodooHeight?10:29);
            }
            for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
              if(hash2(x+dx,z+dz,seed ^ 0x6d27)>0.42) putLocalGenerated(chunk,x+dx,ground+hoodooHeight-1,z+dz,29);
            }
          }
          if (volcanic) {
            const spireHeight = 2 + Math.floor(hash2(x,z,seed ^ 0x6d24) * 4);
            for (let sy=2;sy<=spireHeight;sy++) putLocalGenerated(chunk,x,ground+sy,z,sy===spireHeight?10:74);
            if (hash2(x,z,seed ^ 0x6d25) > 0.992) putLocalGenerated(chunk,x,ground+spireHeight+1,z,144);
          }
          if (hash2(x, z, seed ^ 0x6d22) > 0.48) putLocalGenerated(chunk, x + 1, ground + 1, z, 3);
          if (hash2(x, z, seed ^ 0x6d23) > 0.65) putLocalGenerated(chunk, x, ground + 1, z + 1, 10);
        }
        yield;
      }

      // Buried, irregular stone fragments add old-world texture without making
      // obvious circles, pillars or perfectly repeated ground patterns.
      const ruinGrid = 96;
      const minRuinX = floorDiv(baseX - 5, ruinGrid);
      const maxRuinX = floorDiv(baseX + CHUNK_SIZE - 1 + 5, ruinGrid);
      const minRuinZ = floorDiv(baseZ - 5, ruinGrid);
      const maxRuinZ = floorDiv(baseZ + CHUNK_SIZE - 1 + 5, ruinGrid);
      for (let rz = minRuinZ; rz <= maxRuinZ; rz++) {
        for (let rx = minRuinX; rx <= maxRuinX; rx++) {
          if (hash2(rx, rz, seed ^ 0x51a7) < 0.90) continue;
          const ruinX = rx * ruinGrid + 12 + Math.floor(hash2(rx, rz, seed ^ 0x51a8) * 72);
          const ruinZ = rz * ruinGrid + 12 + Math.floor(hash2(rz, rx, seed ^ 0x51a9) * 72);
          if (Math.abs(ruinX - (baseX + 8)) > 13 || Math.abs(ruinZ - (baseZ + 8)) > 13) continue;
          const ruinBiome = biomeAt(ruinX, ruinZ);
          const anchorGround = heightAt(ruinX, ruinZ);
          if (ruinBiome === 'snowy' || ruinBiome === 'taiga' || isWaterBiome(ruinBiome) ||
              ruinBiome === 'beach' || anchorGround <= 12) continue;
          const material = (ruinBiome === 'desert' || ruinBiome === 'badlands') ? 29 : 32;
          let fragments = 0;
          for (let dz = -4; dz <= 4 && fragments < 8; dz++) {
            for (let dx = -4; dx <= 4 && fragments < 8; dx++) {
              const wx = ruinX + dx, wz = ruinZ + dz;
              const groundY = heightAt(wx, wz);
              if (Math.abs(groundY - anchorGround) > 2) continue;
              const roll = hash2(wx, wz, seed ^ 0x51aa);
              if (roll < 0.92) continue;
              // Replacing the surface block buries most of each fragment; only
              // a very rare piece has one extra block above the ground.
              putLocalGenerated(chunk, wx, groundY, wz, material);
              if (roll > 0.997) putLocalGenerated(chunk, wx, groundY + 1, wz, material);
              fragments++;
            }
          }
        }
      }

      // Sparse deterministic villages: two small huts, a gravel lane and a villager.
      // Structures are generated per world-coordinate grid cell so chunk borders align.
      const villageGrid = 112;
      const minVillageX = floorDiv(baseX - 27, villageGrid);
      const maxVillageX = floorDiv(baseX + CHUNK_SIZE + 27, villageGrid);
      const minVillageZ = floorDiv(baseZ - 27, villageGrid);
      const maxVillageZ = floorDiv(baseZ + CHUNK_SIZE + 27, villageGrid);
      for (let vzCell = minVillageZ; vzCell <= maxVillageZ; vzCell++) {
        for (let vxCell = minVillageX; vxCell <= maxVillageX; vxCell++) {
          const villageRoll = hash2(vxCell, vzCell, seed ^ 0x4b771);
          if (villageRoll < 0.885) continue;
          const villageX = vxCell * villageGrid + 18 + Math.floor(hash2(vxCell, vzCell, seed ^ 0x4b772) * 76);
          const villageZ = vzCell * villageGrid + 18 + Math.floor(hash2(vzCell, vxCell, seed ^ 0x4b773) * 76);
          if (Math.abs(villageX - (baseX + 8)) > 27 || Math.abs(villageZ - (baseZ + 8)) > 27) continue;
          const villageBiome = biomeAt(villageX, villageZ);
          if (!['plains','forest','birch','savanna'].includes(villageBiome)) continue;
          const villageGround = heightAt(villageX, villageZ);
          if (villageGround < 13 || villageGround > 25) continue;
          const houses = [[villageX-8,villageZ-8],[villageX+8,villageZ-8],[villageX-8,villageZ+8],[villageX+8,villageZ+8]];
          for (let hi = 0; hi < houses.length; hi++) {
            const hx = houses[hi][0], hz = houses[hi][1], floorY = heightAt(hx,hz)+1;
            const frontDz = hz < villageZ ? 3 : -3;
            const towardCenterZ = hz < villageZ ? 1 : -1;
            for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
              const edge = Math.abs(dx) === 3 || Math.abs(dz) === 3;
              putLocalGenerated(chunk,hx+dx,floorY,hz+dz,10);
              if (edge) {
                for (let wy = 1; wy <= 3; wy++) {
                  const doorGap = dx === 0 && dz === frontDz && wy <= 2;
                  const windowGap = (Math.abs(dx) === 3 && dz === 0 && wy === 2);
                  if (doorGap) continue;
                  putLocalGenerated(chunk,hx+dx,floorY+wy,hz+dz,windowGap ? 11 : ((Math.abs(dx)===3 && Math.abs(dz)===3) ? 4 : 9));
                }
              }
            }
            for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
              if (Math.abs(dx) + Math.abs(dz) <= 6) putLocalGenerated(chunk,hx+dx,floorY+4,hz+dz, hi===0 ? 9 : 10);
            }
            putLocalGenerated(chunk,hx,floorY+1,hz-2,17);
            // Every hut gets a real two-block door, warm interior light and a
            // small porch step. The upper cell is a state marker, not a second item.
            putLocalGenerated(chunk,hx,floorY+1,hz+frontDz,110);
            putLocalGenerated(chunk,hx,floorY+2,hz+frontDz,131);
            putLocalGenerated(chunk,hx-2,floorY+1,hz-2,102);
            putLocalGenerated(chunk,hx,floorY,hz+frontDz+towardCenterZ,68);
            // Gravel paths run from each front step into the central crossroad.
            for (let pathStep=0; pathStep<=5; pathStep++) {
              const pathZ=hz+frontDz+pathStep*towardCenterZ;
              putLocalGenerated(chunk,hx,heightAt(hx,pathZ)+1,pathZ,68);
            }
          }
          // A wider cross-shaped village lane links all four homes to a central plaza.
          for (let step = -13; step <= 13; step++) {
            putLocalGenerated(chunk,villageX+step,heightAt(villageX+step,villageZ)+1,villageZ,68);
            putLocalGenerated(chunk,villageX,heightAt(villageX,villageZ+step)+1,villageZ+step,68);
          }
          putLocalGenerated(chunk,villageX,villageGround+1,villageZ,101);
          putLocalGenerated(chunk,villageX+1,villageGround+1,villageZ,10);
          putLocalGenerated(chunk,villageX-1,villageGround+1,villageZ,10);
          if (floorDiv(villageX,CHUNK_SIZE) === cx && floorDiv(villageZ,CHUNK_SIZE) === cz && !villagerVillageKeys.has(vxCell+','+vzCell)) {
            villagerVillageKeys.add(vxCell+','+vzCell);
            if (animals.length < 20) {
              const jobs = ['farmer', 'librarian', 'toolsmith', 'builder'];
              const villagers = [
                { x: villageX, z: villageZ, job: Math.floor(hash2(vxCell,vzCell,seed^0x4b774)*jobs.length) },
                { x: villageX+2, z: villageZ+2, job: 1 },
                { x: villageX-2, z: villageZ-2, job: 0 }
              ];
              for (let vi=0; vi<villagers.length && animals.length<20; vi++) {
                const spec=villagers[vi];
                const villager=createAnimal('villager',spec.x+0.5,spec.z+0.5,heightAt(spec.x,spec.z)+1);
                villager.profession=jobs[spec.job];
                villager.tradeCooldown=0;
                animals.push(villager);
                const worksite={farmer:100,librarian:98,toolsmith:34,builder:99}[villager.profession];
                putLocalGenerated(chunk,spec.x+1,heightAt(spec.x,spec.z)+1,spec.z+1,worksite);
              }
              if (villagers[0].job === 0) {
                for (let fx = -2; fx <= 2; fx++) {
                  putLocalGenerated(chunk, villageX + fx, villageGround, villageZ + 15, 67);
                  if (Math.abs(fx) < 2) putLocalGenerated(chunk, villageX + fx, villageGround + 1, villageZ + 15, 94);
                }
              }
            }
          }
        }
        yield;
      }

      // Mangrove water has floating lily pads on shallow, calm surface cells.
      for (let lz=0;lz<CHUNK_SIZE;lz++) {
        for (let lx=0;lx<CHUNK_SIZE;lx++) {
          const wx=baseX+lx,wz=baseZ+lz,biome=biomeAt(wx,wz,heightAt(wx,wz));
          if(biome!=='mangrove_swamp')continue;
          const surfaceY=WATER_BIOME_LEVELS.mangrove_swamp;
          const waterY=surfaceY-1;
          const waterId=chunk.blocks[chunkIndex(lx,waterY,lz)];
          const aboveId=chunk.blocks[chunkIndex(lx,surfaceY,lz)];
          if(isWaterBlock(waterId) && aboveId===0 && hash2(wx,wz,seed^0x1420)>0.93) {
            putLocalGenerated(chunk,wx,surfaceY,wz,142);
          }
        }
        yield;
      }

      // Biome-specific grass, flowers and ferns add surface detail without changing collision.
      for (let lz=0;lz<CHUNK_SIZE;lz++) {
        for (let lx=0;lx<CHUNK_SIZE;lx++) {
        const wx=baseX+lx,wz=baseZ+lz,top=heightAt(wx,wz),biome=biomeAt(wx,wz,top);
        const groundId=chunk.blocks[chunkIndex(lx,top,lz)];
        if (!groundId || isWaterBiome(biome) || biome==='beach' || biome==='mountains') continue;
        const roll=hash2(wx,wz,seed^0x44f10);
        let plant=0;
        if (biome==='desert' || biome==='badlands') { if (roll>0.992) plant=141; }
        else if (biome==='redwood_forest') { if (roll>0.91) plant=137; }
        else if (biome==='volcanic') { if (roll>0.995) plant=141; }
        else if (biome==='swamp' || biome==='mangrove_swamp') { if (roll>0.978) plant=140; }
        else if (biome==='flower_forest') { if (roll>0.84) plant=roll>0.94?139:roll>0.89?138:143; }
        else if (biome==='meadow') { if (roll>0.79) plant=roll>0.93?139:roll>0.87?138:143; }
        else if (biome==='cherry') { if (roll>0.86) plant=roll>0.975?143:129; }
        else if (biome==='forest' || biome==='dark_forest' || biome==='birch' || biome==='taiga' || biome==='old_growth_taiga' || biome==='grove') {
          if (roll>0.91) plant=137; else if (roll>0.84) plant=136;
        } else if (roll>0.94) plant=136;
        if (plant) putLocalGenerated(chunk,wx,top+1,wz,plant);
        }
        yield;
      }

      // Rare crystal-cave clusters grow from cave floors. Anchors are region-seeded
      // and each chunk writes only its own slice, so formations stay seamless.
      const crystalGrid = 48;
      const minCrystalX = floorDiv(baseX - 3, crystalGrid), maxCrystalX = floorDiv(baseX + CHUNK_SIZE - 1 + 3, crystalGrid);
      const minCrystalZ = floorDiv(baseZ - 3, crystalGrid), maxCrystalZ = floorDiv(baseZ + CHUNK_SIZE - 1 + 3, crystalGrid);
      for (let cz = minCrystalZ; cz <= maxCrystalZ; cz++) {
        for (let cx = minCrystalX; cx <= maxCrystalX; cx++) {
          const roll = hash2(cx, cz, seed ^ 0x9ca8);
          if (roll < 0.66) continue;
          const anchorX = cx * crystalGrid + 8 + Math.floor(hash2(cx, cz, seed ^ 0x9ca9) * 32);
          const anchorZ = cz * crystalGrid + 8 + Math.floor(hash2(cz, cx, seed ^ 0x9caa) * 32);
          const surfaceTop = heightAt(anchorX, anchorZ);
          if (caveBiomeAt(anchorX, anchorZ) !== 'crystal_caves' || surfaceTop < WORLD_MIN_Y + 24) continue;
          const depthRange = Math.max(1, surfaceTop - (WORLD_MIN_Y + 22));
          let sampleY = null;
          for (let sample = 0; sample < 16; sample++) {
            const candidateY = WORLD_MIN_Y + 12 + Math.floor(depthRange * (sample + 0.5) / 16);
            if (isCaveVoxel(anchorX, candidateY, anchorZ, surfaceTop)) { sampleY = candidateY; break; }
          }
          if (sampleY === null) continue;
          const crystalId = roll > 0.965 ? 86 : roll > 0.89 ? 85 : 84;
          for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dz * dz > 5 || hash2(anchorX + dx, anchorZ + dz, seed ^ 0x9cac) < 0.48) continue;
            const wx = anchorX + dx, wz = anchorZ + dz, lx = wx - baseX, lz = wz - baseZ;
            if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) continue;
            const columnTop = heightAt(wx, wz);
            let floorY = null;
            for (let candidateY = sampleY - 3; candidateY <= sampleY + 3; candidateY++) {
              if (candidateY <= WORLD_MIN_Y + 1 || candidateY >= columnTop - 8 || !isCaveVoxel(wx,candidateY,wz,columnTop)) continue;
              const current = chunk.blocks[chunkIndex(lx,candidateY,lz)];
              const below = chunk.blocks[chunkIndex(lx,candidateY-1,lz)];
              if (current === 0 && below !== 0 && BLOCKS[below] && BLOCKS[below].solid) { floorY = candidateY; break; }
            }
            if (floorY === null) continue;
            const height = 1 + Math.floor(hash2(wx,wz,seed ^ 0x9cad) * (dx === 0 && dz === 0 ? 3 : 2));
            for (let h=0;h<height;h++) putLocalGenerated(chunk,wx,floorY+h,wz,crystalId);
          }
        }
        yield;
      }

      // Mod world features use world-space seeded rolls, so chunk borders stay deterministic.
      for (const mod of registeredMods.values()) {
        if (!activeModIds.has(mod.id)) continue;
        for (const feature of mod.worldFeatures) {
          for (let lz=0;lz<CHUNK_SIZE;lz++) for (let lx=0;lx<CHUNK_SIZE;lx++) {
            const wx=baseX+lx,wz=baseZ+lz,top=heightAt(wx,wz),biome=biomeAt(wx,wz,top);
            const featureBiome=feature.type==='cave'?caveBiomeAt(wx,wz):biome;
            if (feature.biomes.length && !feature.biomes.includes(featureBiome)) continue;
            if (feature.type==='surface') {
              if (top<feature.minY || top>feature.maxY || isWaterBiome(biome)) continue;
              if (hash2(wx,wz,seed^feature.blockId*131^0x71a1) > feature.chance) continue;
              const below=chunk.blocks[chunkIndex(lx,top,lz)];
              if (below && BLOCKS[below] && BLOCKS[below].solid) putLocalGenerated(chunk,wx,top+1,wz,feature.blockId);
            } else {
              const y0=Math.max(feature.minY,WORLD_MIN_Y+2,top-18);
              const y1=Math.min(feature.maxY,top-3);
              for(let wy=y0;wy<=y1;wy++) {
                const index=chunkIndex(lx,wy,lz);
                const below=chunk.blocks[chunkIndex(lx,wy-1,lz)];
                if(chunk.blocks[index]!==0 || !below || !BLOCKS[below] || !BLOCKS[below].solid) continue;
                if(!isCaveVoxel(wx,wy,wz,top)) continue;
                if(hash3(wx,wy,wz,seed^feature.blockId*193^0x71a2)>feature.chance) continue;
                putLocalGenerated(chunk,wx,wy,wz,feature.blockId);
                break;
              }
            }
          }
        }
      }

      // Third-party structures use deterministic region anchors. Adjacent chunks
      // calculate the same anchor and only place their own block slice, avoiding
      // seams when a structure crosses a 16x16 chunk boundary.
      for (const structure of activeModStructures) {
        const grid=structure.gridSize, radius=structure.radius;
        const minCellX=floorDiv(baseX-radius,grid), maxCellX=floorDiv(baseX+CHUNK_SIZE-1+radius,grid);
        const minCellZ=floorDiv(baseZ-radius,grid), maxCellZ=floorDiv(baseZ+CHUNK_SIZE-1+radius,grid);
        for(let cellZ=minCellZ;cellZ<=maxCellZ;cellZ++) for(let cellX=minCellX;cellX<=maxCellX;cellX++) {
          const anchorX=cellX*grid+Math.floor(hash2(cellX,cellZ,seed^structure.seedSalt^0x51a7)*grid);
          const anchorZ=cellZ*grid+Math.floor(hash2(cellZ,cellX,seed^structure.seedSalt^0x51a8)*grid);
          const anchorTop=heightAt(anchorX,anchorZ);
          const biome=biomeAt(anchorX,anchorZ,anchorTop);
          if(structure.biomes.length&&!structure.biomes.includes(biome)) continue;
          if(isWaterBiome(biome)||hash2(anchorX,anchorZ,seed^structure.seedSalt^0x51a9)>structure.chance) continue;
          const anchorY=anchorTop+1;
          for(const block of structure.blocks) {
            putLocalGenerated(chunk,anchorX+block.x,anchorY+block.y,anchorZ+block.z,block.blockId);
          }
        }
      }

      // Ocean ruins and small shipwreck fragments are deterministic world structures.
      // Each chunk evaluates nearby grid anchors, keeping structures seamless at chunk edges.
      const oceanGrid = 96;
      const minOceanX = floorDiv(baseX - 10, oceanGrid), maxOceanX = floorDiv(baseX + CHUNK_SIZE + 10, oceanGrid);
      const minOceanZ = floorDiv(baseZ - 10, oceanGrid), maxOceanZ = floorDiv(baseZ + CHUNK_SIZE + 10, oceanGrid);
      for (let ozCell = minOceanZ; ozCell <= maxOceanZ; ozCell++) for (let oxCell = minOceanX; oxCell <= maxOceanX; oxCell++) {
        const roll = hash2(oxCell, ozCell, seed ^ 0x0cea7);
        if (roll < 0.72) continue;
        const sx = oxCell * oceanGrid + 12 + Math.floor(hash2(oxCell, ozCell, seed ^ 0x0cea8) * 72);
        const sz = ozCell * oceanGrid + 12 + Math.floor(hash2(ozCell, oxCell, seed ^ 0x0cea9) * 72);
        if (Math.abs(sx - (baseX + 8)) > 11 || Math.abs(sz - (baseZ + 8)) > 11) continue;
        if (biomeAt(sx, sz, heightAt(sx, sz)) !== 'ocean') continue;
        const floorY = heightAt(sx, sz) + 1;
        if (roll > 0.88) {
          // Small broken prismarine ruin on the seabed.
          for (let dz=-3; dz<=3; dz++) for (let dx=-3; dx<=3; dx++) {
            if (Math.abs(dx) !== 3 && Math.abs(dz) !== 3 && hash2(sx+dx,sz+dz,seed^0x0ceaA)<0.55) continue;
            putLocalGenerated(chunk,sx+dx,floorY,sz+dz,92);
            if ((Math.abs(dx)===3 && Math.abs(dz)===3) && hash2(dx,dz,seed^0x0ceaB)>0.45) putLocalGenerated(chunk,sx+dx,floorY+1,sz+dz,93);
          }
        } else {
          // Broken timber hull remains partly buried in the seabed.
          for (let dx=-4; dx<=4; dx++) {
            const taper = Math.abs(dx) > 2 ? 1 : 2;
            for (let dz=-taper; dz<=taper; dz++) {
              if (Math.abs(dx)===4 && Math.abs(dz)>0) continue;
              putLocalGenerated(chunk,sx+dx,floorY,sz+dz,9);
              if (Math.abs(dz)===taper && hash2(dx,dz,seed^0x0ceac)>0.3) putLocalGenerated(chunk,sx+dx,floorY+1,sz+dz,4);
            }
          }
          putLocalGenerated(chunk,sx,floorY+1,sz,17);
          putLocalGenerated(chunk,sx+1,floorY+1,sz,10);
        }
      }

      for (const [editKey, id] of edits) {
        const p = editKey.split(',').map(Number);
        if (floorDiv(p[0], CHUNK_SIZE) === cx && floorDiv(p[2], CHUNK_SIZE) === cz && p[1] >= WORLD_MIN_Y && p[1] <= WORLD_MAX_Y) {
          chunk.blocks[chunkIndex(mod(p[0], CHUNK_SIZE), p[1], mod(p[2], CHUNK_SIZE))] = id;
          trackLocalLight(p[0], p[1], p[2], id);
        }
      }
      return true;
    }


    function putLocalGenerated(chunk, x, y, z, id) {
      if (y < WORLD_MIN_Y || y > WORLD_MAX_Y) return;
      const lx = x - chunk.cx * CHUNK_SIZE;
      const lz = z - chunk.cz * CHUNK_SIZE;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
      const index = chunkIndex(lx, y, lz);
      if (chunk.blocks[index] === 0 || id === 4 || id === 65 || chunk.blocks[index] === 64) {
        chunk.blocks[index] = id;
        trackLocalLight(x, y, z, id);
      }
    }

    function markChunkMeshDirty(chunk, urgent = false) {
      if (!chunk) return;
      chunk.needsMesh = true;
      // Discard obsolete partial work; edits rebuild from current voxel data.
      if (chunk.meshBuild) chunk.meshBuild = null;
      if (urgent) chunk.meshUrgent = true;
    }

    function refreshChunkNeighbors(chunk) {
      for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const neighbor = chunks.get(key2(chunk.cx + dx, chunk.cz + dz));
        if (neighbor && neighbor.generationComplete) markChunkMeshDirty(neighbor);
      }
    }

    function finishChunkGeneration(chunk) {
      if (!chunk) return;
      chunk.generationComplete = true;
      chunk.generationFailed = false;
      chunk.needsMesh = true;
      refreshChunkNeighbors(chunk);
    }

    function getChunk(cx, cz) {
      const k = key2(cx, cz);
      let chunk = chunks.get(k);
      if (!chunk) {
        chunk = makeChunk(cx, cz);
        chunks.set(k, chunk);
        if (!chunk.generationComplete) {
          chunkGenerationQueue.push({ chunk, iterator: generateChunkContent(chunk) });
        } else {
          refreshChunkNeighbors(chunk);
        }
      }
      chunk.lastUsed = frameCounter;
      return chunk;
    }

    function processChunkGeneration() {
      if (!chunkGenerationQueue.length) return;
      const scale = chunkWorkScale;
      const maxSteps = scale >= 0.85 ? 16 : scale >= 0.60 ? 10 : scale >= 0.35 ? 5 : 2;
      const timeBudgetMs = scale >= 0.85 ? 4.0 : scale >= 0.60 ? 2.8 : scale >= 0.35 ? 1.8 : 1.0;
      const clock = () => global.performance && typeof global.performance.now === 'function'
        ? global.performance.now()
        : Date.now();
      const started = clock();
      let steps = 0;

      // Candidate creation is nearest-first. Process the front job in bounded
      // slices so the spawn chunk completes before distant terrain is touched.
      while (chunkGenerationQueue.length && steps < maxSteps) {
        const job = chunkGenerationQueue[0];
        if (!job || chunks.get(key2(job.chunk.cx, job.chunk.cz)) !== job.chunk) {
          chunkGenerationQueue.shift();
          continue;
        }
        try {
          const result = job.iterator.next();
          steps++;
          if (result.done) {
            chunkGenerationQueue.shift();
            finishChunkGeneration(job.chunk);
          }
        } catch (error) {
          chunkGenerationQueue.shift();
          job.chunk.generationFailed = true;
          reportEngineError('chunk-generation', error);
        }
        if (clock() - started >= timeBudgetMs) break;
      }
    }

    function getBlock(x, y, z) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (y < WORLD_MIN_Y) return 7;
      if (y > WORLD_MAX_Y) return 0;
      const chunk = getChunk(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE));
      if (!chunk.generationComplete) return 0;
      return chunk.blocks[chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))];
    }

    function getLoadedBlock(x, y, z) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (y < WORLD_MIN_Y) return 7;
      if (y > WORLD_MAX_Y) return 0;
      const chunk = chunks.get(key2(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
      if (!chunk || !chunk.generationComplete) return 0;
      return chunk.blocks[chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))];
    }

    function animalGroundY(x, z, referenceY) {
      const bx = Math.floor(x);
      const bz = Math.floor(z);
      const ref = Number.isFinite(referenceY) ? referenceY : heightAt(bx, bz) + 1;
      const start = clamp(Math.floor(ref + 3), WORLD_MIN_Y + 1, WORLD_MAX_Y);
      const bottom = clamp(Math.floor(ref - 5), WORLD_MIN_Y + 1, WORLD_MAX_Y);

      for (let y = start; y >= bottom; y--) {
        const id = getLoadedBlock(bx, y, bz);
        // Animals don't use leaf canopies as floors.
        if (id && id !== 5 && id !== 33 && BLOCKS[id] && BLOCKS[id].solid) {
          return y + 1;
        }
      }

      return heightAt(bx, bz) + 1;
    }

    function getAnimalHitbox(animal) {
      const type = animal && animal.type ? String(animal.type) : '';
      const scale = clamp(Number(animal && animal.scale) || 1, 0.35, 1.5);
      const defaults = {
        pig:{ radius:0.34, height:0.88 },
        cow:{ radius:0.46, height:1.08 },
        sheep:{ radius:0.39, height:0.98 },
        dog:{ radius:0.32, height:0.86 },
        cat:{ radius:0.27, height:0.72 },
        villager:{ radius:0.34, height:1.86 },
        mod_entity:{ radius:0.34, height:1.25 }
      };
      const fallback = defaults[type] || defaults.pig;
      const radius = Number.isFinite(Number(animal && animal.radius)) ? Number(animal.radius) : fallback.radius;
      const height = Number.isFinite(Number(animal && animal.height)) ? Number(animal.height) : fallback.height;
      return { radius:clamp(radius*scale,0.12,0.65), height:clamp(height*scale,0.45,2.15) };
    }

    function animalAabbOverlapsPlayer(x, z, feetY, hitbox) {
      const verticalOverlap = feetY < player.y + player.height && feetY + hitbox.height > player.y;
      return verticalOverlap &&
        Math.abs(x-player.x) < hitbox.radius + player.radius &&
        Math.abs(z-player.z) < hitbox.radius + player.radius;
    }

    function animalCanOccupy(x, z, feetY, dimensions = null) {
      const hitbox = dimensions && dimensions.type
        ? getAnimalHitbox(dimensions)
        : dimensions
          ? { radius:clamp(Number(dimensions.radius) || 0.23,0.12,0.65), height:clamp(Number(dimensions.height) || 0.88,0.45,2.15) }
          : { radius:0.23, height:0.88 };
      const radius = hitbox.radius, height = hitbox.height;
      if (animalAabbOverlapsPlayer(x,z,feetY,hitbox)) return false;
      for (const other of animals) {
        if (other === dimensions) continue;
        const otherHitbox = getAnimalHitbox(other);
        const verticalOverlap = feetY < other.y + otherHitbox.height && feetY + height > other.y;
        if (verticalOverlap &&
            Math.abs(x-other.x) < radius + otherHitbox.radius &&
            Math.abs(z-other.z) < radius + otherHitbox.radius) return false;
      }
      const samples = [
        [-radius, -radius], [radius, -radius],
        [-radius, radius], [radius, radius], [0, 0]
      ];

      for (const [ox, oz] of samples) {
        const bx = Math.floor(x + ox);
        const bz = Math.floor(z + oz);
        const minY = Math.floor(feetY + 0.06);
        const maxY = Math.floor(feetY + height - 0.04);

        for (let by = minY; by <= maxY; by++) {
          const id = getLoadedBlock(bx, by, bz);
          if (id && BLOCKS[id] && BLOCKS[id].solid) return false;
        }
      }

      return true;
    }

    function setBlock(x, y, z, id, immediateRender = false) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (y < WORLD_MIN_Y || y > WORLD_MAX_Y || (y === WORLD_MIN_Y && mode !== 'creative')) return false;
      if (!Number.isInteger(id) || !BLOCKS[id]) return false;
      const cx = floorDiv(x, CHUNK_SIZE), cz = floorDiv(z, CHUNK_SIZE);
      const chunk = getChunk(cx, cz);
      const idx = chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE));
      const old = chunk.blocks[idx];
      if (old === id) return false;
      chunk.blocks[idx] = id;
      edits.set(key3(x, y, z), id);
      trackLocalLight(x, y, z, id);
      if (isWaterBlock(id)) queueWaterCell(x, y, z);
      if (!isWaterBlock(id)) {
        for (const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
          const neighbourId = getLoadedBlock(x + dx, y + dy, z + dz);
          if (isWaterBlock(neighbourId)) queueWaterCell(x + dx, y + dy, z + dz);
        }
      }
      markChunkMeshDirty(chunk, true);
      // Player edits rebuild the touched chunk immediately. The old renderer
      // spread urgent work over 24 vertical layers per frame, leaving stale
      // blocks visible after the click had already succeeded.
      if (immediateRender && threeRendererActive && chunk.generationComplete) rebuildChunkMesh(chunk);
      // Rebuild loaded neighbours too when an edit touches a chunk boundary.
      const dirtyNeighbour = neighbour => {
        if (!neighbour) return;
        markChunkMeshDirty(neighbour, true);
        if (immediateRender && threeRendererActive) rebuildChunkMesh(neighbour);
      };
      if (mod(x, CHUNK_SIZE) === 0) dirtyNeighbour(chunks.get(key2(cx - 1, cz)));
      if (mod(x, CHUNK_SIZE) === CHUNK_SIZE - 1) dirtyNeighbour(chunks.get(key2(cx + 1, cz)));
      if (mod(z, CHUNK_SIZE) === 0) dirtyNeighbour(chunks.get(key2(cx, cz - 1)));
      if (mod(z, CHUNK_SIZE) === CHUNK_SIZE - 1) dirtyNeighbour(chunks.get(key2(cx, cz + 1)));
      worldDirty = true;
      scheduleSave();
      emitModEvent('block.changed', { x, y, z, previousBlock: old, block: id, remote: !!applyingRemoteBlock });
      if (old !== 0 && id === 0) emitModEvent('block.broken', { x, y, z, block: old, remote: !!applyingRemoteBlock });
      else if (old === 0 && id !== 0) emitModEvent('block.placed', { x, y, z, block: id, remote: !!applyingRemoteBlock });
      if (!applyingRemoteBlock && onBlockChange) {
        try { onBlockChange({ x, y, z, block: id }); } catch (error) { console.warn('[PicoCraft] Block sync callback failed.', error); }
      }
      return true;
    }

    function simulateWater(dt) {
      if (voidWorld) return;
      waterTickTimer += dt;
      if (waterTickTimer < 0.12) return;
      waterTickTimer = 0;
      seedNearbyRenderedChunkWater();
      if (!waterFrontier.size) return;

      let changes = 0;
      const directions = [[1,0],[-1,0],[0,1],[0,-1]];
      const pending = Array.from(waterFrontier)
        .sort((a, b) => waterQueueDistance(a) - waterQueueDistance(b))
        .slice(0, MAX_WATER_CHECKS_PER_TICK);

      for (const key of pending) {
        waterFrontier.delete(key);
        const parts = key.split(',').map(Number);
        const x = parts[0], y = parts[1], z = parts[2];
        if (changes >= MAX_WATER_CHANGES_PER_TICK) {
          queueWaterCell(x, y, z);
          continue;
        }
        if (Math.abs(x - player.x) > WATER_ACTIVE_DISTANCE ||
            Math.abs(z - player.z) > WATER_ACTIVE_DISTANCE) continue;

        const id = getLoadedBlock(x, y, z);
        if (!isWaterBlock(id)) continue;
        const level = waterLevelOf(id);
        const above = getLoadedBlock(x, y + 1, z);
        const below = getLoadedBlock(x, y - 1, z);
        const belowIsSolid = !!(BLOCKS[below] && BLOCKS[below].solid);
        const coveredByWater = isWaterBlock(above);

        if (below === 0 && y > WORLD_MIN_Y) {
          // Falling water remains a continuous stream, and the source is
          // requeued so it can also spread sideways instead of only falling.
          if (setBlock(x, y - 1, z, waterBlockForLevel(1))) {
            changes++;
            queueWaterCell(x, y - 1, z);
          }
          queueWaterCell(x, y, z);
          continue;
        }
        if (level >= 7) continue;
        if (coveredByWater && !belowIsSolid) continue;

        const nextLevel = Math.min(7, level + 1);
        const first = Math.floor(hash2(x, z, seed ^ 0x7f10) * 4);
        let spread = false;
        let waitingForChunk = false;
        for (let k = 0; k < 4 && changes < MAX_WATER_CHANGES_PER_TICK; k++) {
          const d = directions[(first + k) % 4];
          const nx = x + d[0], nz = z + d[1];
          if (Math.abs(nx - player.x) > WATER_ACTIVE_DISTANCE ||
              Math.abs(nz - player.z) > WATER_ACTIVE_DISTANCE) continue;

          const targetChunk = chunks.get(key2(floorDiv(nx, CHUNK_SIZE), floorDiv(nz, CHUNK_SIZE)));
          if (!targetChunk) { waitingForChunk = true; continue; }

          const target = getLoadedBlock(nx, y, nz);
          if (target === 0) {
            const targetBelow = getLoadedBlock(nx, y - 1, nz);
            const targetBelowIsSolid = !!(BLOCKS[targetBelow] && BLOCKS[targetBelow].solid);
            if (targetBelow === 0 && y > WORLD_MIN_Y) {
              const fallId = waterBlockForLevel(1);
              if (setBlock(nx, y - 1, nz, fallId)) {
                spread = true;
                changes++;
              }
            } else if (targetBelowIsSolid || isWaterBlock(targetBelow)) {
              if (setBlock(nx, y, nz, waterBlockForLevel(nextLevel))) {
                spread = true;
                changes++;
              }
            }
          } else if (isWaterBlock(target) && waterLevelOf(target) > nextLevel) {
            if (setBlock(nx, y, nz, waterBlockForLevel(nextLevel))) {
              spread = true;
              changes++;
            }
          }
        }
        if ((spread || waitingForChunk) && nextLevel < 7) queueWaterCell(x, y, z);
      }
    }

    function isLeafBlock(id) { return id === 5 || id === 33 || id === 66 || id === 128 || id === 130 || id === 150; }

    function isOpaque(id) {
      if (!id || isWaterBlock(id) || isLeafBlock(id)) return false;
      const def = BLOCKS[id];
      // Lava is visually opaque for face culling, but remains non-solid for
      // player movement so it behaves like a liquid volume.
      return !!(def && ((def.solid && !def.transparent) || id === 144) && id !== 57);
    }

    function faceColor(id, shade, x, y, z, faceIndex) {
      const variation = 0.94 + hash3(x * 3 + faceIndex, y, z, seed) * 0.06;
      const surface = heightAt(x, z);
      const caveShade = y < surface - 3 ? 0.96 : 1.0;
      // Mild baked face contrast and cave tint are combined with per-corner AO;
      // the native WebGPU Standard material supplies the actual sunlight.
      const directionalShade = 0.88 + clamp(shade, 0.45, 1.0) * 0.12;
      const finalShade = clamp(variation * caveShade * directionalShade, 0.70, 1.08);
      // The top of grass blends between dry gold-green, temperate meadow and
      // deep wet green using continuous climate fields, not hard biome edges.
      if (id === 1 && faceIndex === 2) {
        const moisture = valueNoise((x + 173) * 0.0040, (z - 91) * 0.0040, seed ^ 0x7ab3);
        const temperature = temperatureAt(x, z, surface);
        const dry = smooth(clamp((0.48 - moisture) / 0.32, 0, 1));
        const lush = smooth(clamp((moisture - 0.48) / 0.36, 0, 1));
        const cold = smooth(clamp((0.42 - temperature) / 0.28, 0, 1));
        const warm = smooth(clamp((temperature - 0.50) / 0.38, 0, 1));
        const tint = [
          0.98 + dry * 0.16 - lush * 0.18 + warm * 0.02,
          1.02 + dry * 0.02 + lush * 0.10 - cold * 0.03,
          0.91 - dry * 0.19 - lush * 0.10 + cold * 0.20
        ];
        return tint.map(channel => channel * finalShade);
      }
      return [finalShade, finalShade, finalShade];
    }

    // Vertex AO follows the reference demo's three-sample corner method.
    // It is intentionally subtle so ambient occlusion does not muddy the blocks.
    function voxelCornerAO(wx, wy, wz, face, corner) {
      const [dx, dy, dz] = face.d;
      const cx = corner[0] === 0 ? -1 : 1;
      const cy = corner[1] === 0 ? -1 : 1;
      const cz = corner[2] === 0 ? -1 : 1;
      let occlusion = 0;
      if (dx !== 0) {
        const fx = wx + dx;
        if (isOpaque(getLoadedBlock(fx, wy + cy, wz))) occlusion++;
        if (isOpaque(getLoadedBlock(fx, wy, wz + cz))) occlusion++;
        if (isOpaque(getLoadedBlock(fx, wy + cy, wz + cz))) occlusion++;
      } else if (dy !== 0) {
        const fy = wy + dy;
        if (isOpaque(getLoadedBlock(wx + cx, fy, wz))) occlusion++;
        if (isOpaque(getLoadedBlock(wx, fy, wz + cz))) occlusion++;
        if (isOpaque(getLoadedBlock(wx + cx, fy, wz + cz))) occlusion++;
      } else {
        const fz = wz + dz;
        if (isOpaque(getLoadedBlock(wx + cx, wy, fz))) occlusion++;
        if (isOpaque(getLoadedBlock(wx, wy + cy, fz))) occlusion++;
        if (isOpaque(getLoadedBlock(wx + cx, wy + cy, fz))) occlusion++;
      }
      return Math.max(0.68, 1.0 - occlusion * 0.10);
    }

    function blockUV(id) {
      const textureId = (id >= 116 && id <= 122) ? 64 : id;
      const tile = Math.max(0, Math.min(254, textureId - 1));
      const col = tile % 8;
      const row = Math.floor(tile / 8);
      const atlasW = 256;
      const atlasH = 1024;
      const slotSize = 32;
      const gutter = 8;
      const tileSize = 16;
      const inset = 0.5;
      const u0 = (col * slotSize + gutter + inset) / atlasW;
      const u1 = (col * slotSize + gutter + tileSize - inset) / atlasW;
      const v0 = 1 - (row * slotSize + gutter + tileSize - inset) / atlasH;
      const v1 = 1 - (row * slotSize + gutter + inset) / atlasH;
      return [[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
    }

    function appendMeshBox(wx, wy, wz, minX, minY, minZ, maxX, maxY, maxZ, textureId, positions, colors, uvs) {
      const tileUV = blockUV(textureId);
      const order = [0, 1, 2, 0, 2, 3];
      for (let f = 0; f < FACE_DATA.length; f++) {
        const face = FACE_DATA[f];
        const shade = face.s;
        const color = faceColor(textureId, shade, wx, wy, wz, f);
        for (let i = 0; i < 6; i++) {
          const corner = order[i];
          const v = face.v[corner];
          const uv = tileUV[corner];
          const ao = voxelCornerAO(wx, wy, wz, face, v);
          positions.push(wx + minX + (maxX - minX) * v[0], wy + minY + (maxY - minY) * v[1], wz + minZ + (maxZ - minZ) * v[2]);
          colors.push(color[0] * ao, color[1] * ao, color[2] * ao);
          uvs.push(uv[0], uv[1]);
        }
      }
    }

    function appendTorchBox(wx, wy, wz, bounds, textureId, positions, colors, uvs, tiltX = 0, tiltZ = 0) {
      const localP = [], localC = [], localUV = [];
      appendMeshBox(wx, wy, wz, ...bounds, textureId, localP, localC, localUV);
      const cx = Math.cos(tiltX), sx = Math.sin(tiltX);
      const cz = Math.cos(tiltZ), sz = Math.sin(tiltZ);
      for (let i = 0; i < localP.length; i += 3) {
        const x = localP[i] - wx - 0.5, y = localP[i + 1] - wy - 0.5, z = localP[i + 2] - wz - 0.5;
        const rx = x * cz - y * sz, ry0 = x * sz + y * cz;
        const ry = ry0 * cx - z * sx, rz = ry0 * sx + z * cx;
        positions.push(wx + 0.5 + rx, wy + 0.5 + ry, wz + 0.5 + rz);
      }
      colors.push(...localC);
      uvs.push(...localUV);
    }

    const MESH_Y_LAYERS_PER_FRAME = 24;

    function seedRenderedChunkWater(chunk) {
      if (!chunk || !chunk.threeSynced || chunk.waterSimulationSeeded || voidWorld) return;
      const baseX = chunk.cx * CHUNK_SIZE;
      const baseZ = chunk.cz * CHUNK_SIZE;
      // Generated oceans, rivers and lakes are static terrain, not simulation
      // sources. Scanning every natural-water column and queuing it caused
      // thousands of redundant checks and repeated mesh updates around shores.
      // Only player-placed water in edits is seeded by updateNearbyWaterSeedScan.
      if (Math.max(Math.abs(baseX - player.x), Math.abs(baseX + CHUNK_SIZE - 1 - player.x)) > WATER_ACTIVE_DISTANCE ||
          Math.max(Math.abs(baseZ - player.z), Math.abs(baseZ + CHUNK_SIZE - 1 - player.z)) > WATER_ACTIVE_DISTANCE) return;
      chunk.waterSimulationSeeded = true;
    }

    function seedNearbyRenderedChunkWater() {
      for (const chunk of chunks.values()) {
        if (chunk.threeSynced && !chunk.waterSimulationSeeded) seedRenderedChunkWater(chunk);
      }
    }

    function rebuildChunkMesh(chunk) {
      if (!threeRendererActive || !threeRenderer) return false;
      if (!chunk.meshBuild) {
        chunk.meshBuild = {
          positions: [], colors: [], uvs: [],
          glassPositions: [], glassColors: [], glassUVs: [],
          waterPositions: [], waterColors: [], waterUVs: [],
          oreGlowPositions: [], oreGlowUVs: [],
          nextY: WORLD_MIN_Y,
          stale: false
        };
      }
      const build = chunk.meshBuild;
      const positions = build.positions;
      const colors = build.colors;
      const uvs = build.uvs;
      const glassPositions = build.glassPositions;
      const glassColors = build.glassColors;
      const glassUVs = build.glassUVs;
      const waterPositions = build.waterPositions;
      const waterColors = build.waterColors;
      const waterUVs = build.waterUVs;
      const oreGlowPositions = build.oreGlowPositions;
      const oreGlowUVs = build.oreGlowUVs;
      const baseX = chunk.cx * CHUNK_SIZE;
      const baseZ = chunk.cz * CHUNK_SIZE;
      const order = [0, 1, 2, 0, 2, 3];
      const waterTileUV = blockUV(64);

      function appendQuad(targetP, targetC, targetUV, verts, tileUV, shade) {
        for (let i = 0; i < 6; i++) {
          const corner = order[i];
          const v = verts[corner];
          const uv = tileUV[corner];
          targetP.push(v[0], v[1], v[2]);
          targetC.push(shade[0], shade[1], shade[2]);
          targetUV.push(uv[0], uv[1]);
        }
      }

      const layerBudget = chunk.meshUrgent
        ? Math.max(MESH_Y_LAYERS_PER_FRAME, Math.floor(MESH_Y_LAYERS_PER_FRAME * 1.5))
        : (chunkWorkScale < 0.75 ? 8 : chunkWorkScale < 0.90 ? 16 : MESH_Y_LAYERS_PER_FRAME);
      const sliceEndY = Math.min(WORLD_MAX_Y, build.nextY + layerBudget - 1);
      for (let y = build.nextY; y <= sliceEndY; y++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          for (let x = 0; x < CHUNK_SIZE; x++) {
            const id = chunk.blocks[chunkIndex(x, y, z)];
            if (!id || id === 87) continue;
            const wx = baseX + x;
            const wz = baseZ + z;

            if (isWaterBlock(id)) {
              const above = getLoadedBlock(wx, y + 1, wz);
              const heightAtCell = (sx, sz) => {
                const waterId = getLoadedBlock(sx, y, sz);
                if (!isWaterBlock(waterId)) return null;
                // Any cell in a vertical water column is full height.
                return isWaterBlock(getLoadedBlock(sx, y + 1, sz)) ? 1.0 : waterSurfaceHeight(waterId);
              };
              const cornerHeight = (cx, cz, fallback) => {
                let total = 0, count = 0;
                for (const ox of [-1, 0]) for (const oz of [-1, 0]) {
                  const value = heightAtCell(cx + ox, cz + oz);
                  if (value !== null) { total += value; count++; }
                }
                return count ? total / count : fallback;
              };
              const fallback = isWaterBlock(above) ? 1.0 : waterSurfaceHeight(id);
              const h00 = cornerHeight(wx, wz, fallback);
              const h10 = cornerHeight(wx + 1, wz, fallback);
              const h11 = cornerHeight(wx + 1, wz + 1, fallback);
              const h01 = cornerHeight(wx, wz + 1, fallback);
              if (!isWaterBlock(above) && !isOpaque(above)) {
                // Shared, averaged corner heights let shallow water transition
                // between neighbouring levels instead of forming a staircase.
                appendQuad(waterPositions, waterColors, waterUVs, [
                  [wx, y + h01, wz + 1], [wx + 1, y + h11, wz + 1],
                  [wx + 1, y + h10, wz], [wx, y + h00, wz]
                ], waterTileUV, [0.96, 1.0, 1.0]);
              }
              const sides = [
                {neighbor:getLoadedBlock(wx+1,y,wz),verts:[[wx+1,y,wz],[wx+1,y+h10,wz],[wx+1,y+h11,wz+1],[wx+1,y,wz+1]]},
                {neighbor:getLoadedBlock(wx-1,y,wz),verts:[[wx,y,wz+1],[wx,y+h01,wz+1],[wx,y+h00,wz],[wx,y,wz]]},
                {neighbor:getLoadedBlock(wx,y,wz+1),verts:[[wx+1,y,wz+1],[wx+1,y+h11,wz+1],[wx,y+h01,wz+1],[wx,y,wz+1]]},
                {neighbor:getLoadedBlock(wx,y,wz-1),verts:[[wx,y,wz],[wx,y+h00,wz],[wx+1,y+h10,wz],[wx+1,y,wz]]}
              ];
              for (const side of sides) {
                if (isOpaque(side.neighbor) || isWaterBlock(side.neighbor)) continue;
                appendQuad(waterPositions, waterColors, waterUVs, side.verts, waterTileUV, [0.66, 0.84, 0.96]);
              }
              continue;
            }

            if (id === 94) {
              // Seagrass is a cluster of short, tapered fronds rooted on the seabed.
              const tileUV = blockUV(id);
              const baseY = y + 0.015;
              const fronds = [
                [[wx+.50,baseY,wz+.50],[wx+.54,y+.54,wz+.49],[wx+.36,y+.62,wz+.48],[wx+.34,baseY,wz+.49]],
                [[wx+.50,baseY,wz+.50],[wx+.60,y+.70,wz+.54],[wx+.49,y+.78,wz+.58],[wx+.48,baseY,wz+.51]],
                [[wx+.50,baseY,wz+.50],[wx+.42,y+.66,wz+.62],[wx+.30,y+.58,wz+.58],[wx+.48,baseY,wz+.51]],
                [[wx+.50,baseY,wz+.50],[wx+.69,y+.48,wz+.43],[wx+.58,y+.58,wz+.38],[wx+.49,baseY,wz+.49]]
              ];
              for (const frond of fronds) {
                appendQuad(positions,colors,uvs,frond,tileUV,[.91,1.0,.88]);
                appendQuad(positions,colors,uvs,[frond[1],frond[0],frond[3],frond[2]],tileUV,[.72,.88,.72]);
              }
              continue;
            }

            if (id === 95) {
              // Kelp is a slender, gently bending two-ribbon stalk. Stacked
              // segments join into a continuous column instead of cube faces.
              const tileUV = blockUV(id);
              const baseY = y + .005;
              const topY = y + .995;
              const phase = hash2(wx,wz,seed ^ 0x95a1) * Math.PI * 2;
              const bendX = Math.sin(y * .58 + phase) * .045;
              const bendZ = Math.cos(y * .52 + phase) * .045;
              const width = .105;
              const ribbonA = [
                [wx+.5-width,baseY,wz+.5],
                [wx+.5+width,baseY,wz+.5],
                [wx+.5+width+bendX,topY,wz+.5+bendZ],
                [wx+.5-width+bendX,topY,wz+.5+bendZ]
              ];
              const ribbonB = [
                [wx+.5,baseY,wz+.5-width],
                [wx+.5,baseY,wz+.5+width],
                [wx+.5+bendX,topY,wz+.5+width+bendZ],
                [wx+.5+bendX,topY,wz+.5-width+bendZ]
              ];
              for (const ribbon of [ribbonA,ribbonB]) {
                appendQuad(positions,colors,uvs,ribbon,tileUV,[.78,1.0,.78]);
                appendQuad(positions,colors,uvs,[ribbon[1],ribbon[0],ribbon[3],ribbon[2]],tileUV,[.58,.82,.62]);
              }
              continue;
            }

            if (id === 142) {
              appendMeshBox(wx,y,wz,.04,.025,.04,.96,.075,.96,142,positions,colors,uvs);
              continue;
            }

            if (id === 129) {
              // Pink petals are a thin, alpha-cut scatter on top of grass,
              // rather than a full-height block buried in the terrain layer.
              const petalUV=blockUV(id),py=y+0.018;
              appendQuad(positions,colors,uvs,[
                [wx,py,wz+1],[wx+1,py,wz+1],[wx+1,py,wz],[wx,py,wz]
              ],petalUV,[1.0,0.96,1.0]);
              continue;
            }

            if (BLOCKS[id] && BLOCKS[id].model === 'plant') {
              const tileUV=blockUV(id),yBase=y+0.001,yTop=y+0.96;
              const planes=[
                [[wx+.13,yBase,wz+.13],[wx+.87,yBase,wz+.87],[wx+.87,yTop,wz+.87],[wx+.13,yTop,wz+.13]],
                [[wx+.87,yBase,wz+.13],[wx+.13,yBase,wz+.87],[wx+.13,yTop,wz+.87],[wx+.87,yTop,wz+.13]]
              ];
              for(const plane of planes){
                appendQuad(positions,colors,uvs,plane,tileUV,[.96,1.0,.92]);
                appendQuad(positions,colors,uvs,[plane[1],plane[0],plane[3],plane[2]],tileUV,[.76,.86,.72]);
              }
              continue;
            }

            if (id === 110 || id === 132) {
              // Render the complete two-block door from its lower state cell.
              // The upper cell stores the paired state and is skipped below.
              if (id === 110) appendMeshBox(wx,y,wz,.06,0,.46,.94,2,.54,110,positions,colors,uvs);
              else appendMeshBox(wx,y,wz,.46,0,.06,.54,2,.94,132,positions,colors,uvs);
              continue;
            }
            if (id === 131 || id === 133) continue;

            if (id === 12) {
              // Floor torches stand upright; wall torches lean away from support.
              const solid = blockId => !!(BLOCKS[blockId] && BLOCKS[blockId].solid);
              let tiltX = 0, tiltZ = 0;
              if (!solid(getLoadedBlock(wx, y - 1, wz))) {
                if (solid(getLoadedBlock(wx + 1, y, wz))) tiltZ = 0.28;
                else if (solid(getLoadedBlock(wx - 1, y, wz))) tiltZ = -0.28;
                else if (solid(getLoadedBlock(wx, y, wz + 1))) tiltX = -0.28;
                else if (solid(getLoadedBlock(wx, y, wz - 1))) tiltX = 0.28;
              }
              appendTorchBox(wx, y, wz, [.465,.10,.465,.535,.73,.535], 4, positions, colors, uvs, tiltX, tiltZ);
              appendTorchBox(wx, y, wz, [.405,.69,.405,.595,.91,.595], 12, positions, colors, uvs, tiltX, tiltZ);
              continue;
            }

            if (id === 102) {
              // Hanging lantern: compact metal cage around a warm glass core.
              appendMeshBox(wx, y, wz, .46,.82,.46,.54,.91,.54, 103, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .31,.29,.31,.69,.72,.69, 102, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .25,.35,.25,.75,.66,.75, 114, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .38,.24,.38,.62,.31,.62, 103, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .38,.69,.38,.62,.76,.62, 103, positions, colors, uvs);
              continue;
            }

            if (id === 124) {
              // Hanging glow berries: thin vine, small leaves and bright berries.
              appendMeshBox(wx, y, wz, .47,.20,.47,.53,1.00,.53, 123, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .25,.60,.28,.46,.66,.42, 128, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .54,.35,.55,.72,.41,.69, 124, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .35,.12,.33,.48,.25,.46, 124, positions, colors, uvs);
              continue;
            }

            if (id === 126) {
              const aboveId = getLoadedBlock(wx, y + 1, wz);
              const belowId = getLoadedBlock(wx, y - 1, wz);
              const attachedToCeiling = !!(BLOCKS[aboveId] && BLOCKS[aboveId].solid);
              const attachedToFloor = !!(BLOCKS[belowId] && BLOCKS[belowId].solid);

              // Render only the segment touching the supporting stone. The
              // remaining contiguous ID-126 cells form the length of one spike.
              if (!attachedToCeiling && !attachedToFloor) continue;
              const hanging = attachedToCeiling && !attachedToFloor;
              const length = (() => {
                let count = 1;
                if (hanging) {
                  while (count < 4 && getLoadedBlock(wx, y - count, wz) === 126) count++;
                } else {
                  while (count < 4 && getLoadedBlock(wx, y + count, wz) === 126) count++;
                }
                return count;
              })();

              const dripUV = blockUV(126);
              const centerX = wx + 0.5, centerZ = wz + 0.5;
              const baseY = hanging ? y + 1 : y;
              const tipY = hanging ? y - length + 1 : y + length;
              const middleY = baseY + (tipY - baseY) * 0.56;
              const rings = [
                { y: baseY, r: 0.32 },
                { y: middleY, r: 0.135 },
                { y: tipY, r: 0.018 }
              ];
              const dripShade = [0.88, 0.88, 0.88];
              const sides = 6;
              for (let segment = 0; segment < 2; segment++) {
                const lower = rings[segment], upper = rings[segment + 1];
                for (let side = 0; side < sides; side++) {
                  const next = (side + 1) % sides;
                  const a0 = side / sides * Math.PI * 2;
                  const a1 = next / sides * Math.PI * 2;
                  const lowerA = [centerX + Math.cos(a0) * lower.r, lower.y, centerZ + Math.sin(a0) * lower.r];
                  const lowerB = [centerX + Math.cos(a1) * lower.r, lower.y, centerZ + Math.sin(a1) * lower.r];
                  const upperB = [centerX + Math.cos(a1) * upper.r, upper.y, centerZ + Math.sin(a1) * upper.r];
                  const upperA = [centerX + Math.cos(a0) * upper.r, upper.y, centerZ + Math.sin(a0) * upper.r];
                  // Reverse the ring order so computed normals face outwards.
                  appendQuad(positions, colors, uvs,
                    [lowerB, lowerA, upperA, upperB], dripUV, dripShade);
                }
              }
              continue;
            }


            if (id === 129) {
              // Small petals sit just above the ground and do not block movement.
              appendMeshBox(wx, y, wz, .15,.015,.22,.46,.075,.39, 129, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .42,.015,.30,.76,.075,.48, 129, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .30,.015,.55,.60,.075,.79, 129, positions, colors, uvs);
              continue;
            }

            if (id === 57) {
              // Beds are low-profile furniture rather than full cubes.
              appendMeshBox(wx, y, wz, .09,.09,.08,.91,.25,.92, 9, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .07,.25,.06,.93,.49,.94, 57, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .09,.48,.08,.91,.61,.31, 70, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .10,0,.10,.23,.12,.23, 9, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .77,0,.10,.90,.12,.23, 9, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .10,0,.77,.23,.12,.90, 9, positions, colors, uvs);
              appendMeshBox(wx, y, wz, .77,0,.77,.90,.12,.90, 9, positions, colors, uvs);
              continue;
            }

            if (id === 87) {
              // Single consistent cloud volume; hide faces shared with adjacent
              // cloud cells so connected banks have no overlapping inner shells.
              const cloudUV = blockUV(87);
              for (let f = 0; f < FACE_DATA.length; f++) {
                const face = FACE_DATA[f];
                const neighbor = getLoadedBlock(wx + face.d[0], y + face.d[1], wz + face.d[2]);
                if (neighbor === 87) continue;
                // Full connected cells across three possible heights make the
                // cloud bank volumetric; only its outer silhouette is rendered.
                const cloudTint = f === 2 ? [1.0, 1.0, 1.0] : [0.90, 0.95, 1.0];
                for (let i = 0; i < 6; i++) {
                  const corner = order[i];
                  const v = face.v[corner];
                  const uv = cloudUV[corner];
                  positions.push(wx + v[0], y + v[1], wz + v[2]);
                  colors.push(cloudTint[0], cloudTint[1], cloudTint[2]);
                  uvs.push(uv[0], uv[1]);
                }
              }
              continue;
            }

            const oreGlowStart = isOreBlock(id) ? positions.length : -1;
            const isGlass = id === 11;
            const targetPositions = isGlass ? glassPositions : positions;
            const targetColors = isGlass ? glassColors : colors;
            const targetUVs = isGlass ? glassUVs : uvs;
            const tileUV = blockUV(id);
            for (let f = 0; f < FACE_DATA.length; f++) {
              const face = FACE_DATA[f];
              const neighbor = getLoadedBlock(wx + face.d[0], y + face.d[1], wz + face.d[2]);
              // Cut-out foliage must not hide an opaque neighbour: the alpha gaps
              // in a leaf tile would otherwise expose the missing face behind it.
              // Connected leaf clusters still cull their shared internal faces.
              if (isOpaque(neighbor) || neighbor === 87 ||
                  (isLeafBlock(id) && isLeafBlock(neighbor)) ||
                  (isGlass && neighbor === 11)) continue;
              const color = isGlass ? [0.92, 0.98, 1.0] : faceColor(id, face.s, wx, y, wz, f);
              for (let i = 0; i < 6; i++) {
                const corner = order[i];
                const v = face.v[corner];
                const uv = tileUV[corner];
                const ao = voxelCornerAO(wx, y, wz, face, v);
                targetPositions.push(wx + v[0], y + v[1], wz + v[2]);
                targetColors.push(color[0] * ao, color[1] * ao, color[2] * ao);
                targetUVs.push(uv[0], uv[1]);
              }
            }
            if (oreGlowStart >= 0) {
              for (let j = oreGlowStart; j < positions.length; j++) oreGlowPositions.push(positions[j]);
              const uvStart = (oreGlowStart / 3) * 2;
              for (let j = uvStart; j < uvs.length; j++) oreGlowUVs.push(uvs[j]);
            }
          }
        }
      }

      build.nextY = sliceEndY + 1;
      if (build.nextY <= WORLD_MAX_Y) return false;

      // Keep the previous GPU mesh visible if edits occurred during this build.
      // Discard the mixed snapshot and queue one clean rebuild.
      if (build.stale) {
        chunk.meshBuild = null;
        chunk.needsMesh = true;
        return false;
      }

      threeRenderer.syncChunkMesh(chunk, positions, colors, uvs, waterPositions, waterColors, waterUVs,
        glassPositions, glassColors, glassUVs, oreGlowPositions, oreGlowUVs);
      chunk.threeSynced = true;
      chunk.vertexCount = positions.length / 3;
      chunk.waterVertexCount = waterPositions.length / 3;
      chunk.meshBuild = null;
      chunk.needsMesh = false;
      chunk.meshUrgent = false;
      seedRenderedChunkWater(chunk);
      return true;
    }

    // Candidate offsets are immutable for a given render radius. Building and
    // sorting ~900 objects every 75 ms starved entity updates and new chunks.
    let cachedChunkOffsetRadius = -1;
    let cachedChunkOffsets = [];
    function getChunkCandidateOffsets(radius) {
      if (cachedChunkOffsetRadius === radius) return cachedChunkOffsets;
      const offsets = [];
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const distanceSq = dx * dx + dz * dz;
          if (distanceSq <= radius * radius + 2) offsets.push({ dx, dz, distanceSq });
        }
      }
      offsets.sort((a, b) => a.distanceSq - b.distanceSq);
      cachedChunkOffsetRadius = radius;
      cachedChunkOffsets = offsets;
      return cachedChunkOffsets;
    }

    // Mesh work is sliced vertically, so advance one mesh slice every frame.
    // Previously this only ran with the 110 ms chunk-generation timer, stretching
    // a seven-slice mesh into nearly a second even when the GPU was idle.
    function prepareChunkMeshes() {
      if (!threeRendererActive || !threeRenderer || chunkWorkScale < 0.60) return;
      const pcx = floorDiv(Math.floor(player.x), CHUNK_SIZE);
      const pcz = floorDiv(Math.floor(player.z), CHUNK_SIZE);
      const maxDistanceSq = (renderDistance + 1) * (renderDistance + 1);
      let urgentChunk = null;
      let urgentDistanceSq = Infinity;
      let nearestChunk = null;
      let nearestDistanceSq = Infinity;

      for (const chunk of chunks.values()) {
        if (!chunk.needsMesh || !chunk.generationComplete) continue;
        const dx = chunk.cx - pcx, dz = chunk.cz - pcz;
        const distanceSq = dx * dx + dz * dz;
        if (distanceSq > maxDistanceSq + 2) continue;
        if (chunk.meshUrgent && distanceSq < urgentDistanceSq) {
          urgentChunk = chunk;
          urgentDistanceSq = distanceSq;
        }
        if (distanceSq < nearestDistanceSq) {
          nearestChunk = chunk;
          nearestDistanceSq = distanceSq;
        }
      }

      const target = urgentChunk || nearestChunk;
      if (target) rebuildChunkMesh(target);
    }

    function prepareVisibleChunks() {
      const pcx = floorDiv(Math.floor(player.x), CHUNK_SIZE);
      const pcz = floorDiv(Math.floor(player.z), CHUNK_SIZE);
      const preloadRadius = Math.min(17, renderDistance + 1);
      const candidates = getChunkCandidateOffsets(preloadRadius);

      // Chunk shells enter a small queue immediately; terrain content is filled
      // in frame-sized slices. Back-pressure keeps unfinished chunks from piling up.
      let generationBudget = chunkWorkScale >= 0.60 && chunkGenerationQueue.length < 3 ? 1 : 0;

      // Generate the player's current chunk first. It is the only terrain the
      // player must have immediately underfoot before nearby rings can stream.

      if (generationBudget > 0 && !chunks.has(key2(pcx, pcz))) {
        getChunk(pcx, pcz);
        generationBudget--;
      }

      // Warm the next chunk in the direction of travel first, then fall back
      // to the cached nearest-first ring around the player.
      if (generationBudget > 0) {
        const leadCx = pcx + Math.round(chunkTravelX);
        const leadCz = pcz + Math.round(chunkTravelZ);
        if (leadCx !== pcx || leadCz !== pcz) {
          const leadKey = key2(leadCx, leadCz);
          if (!chunks.has(leadKey)) {
            getChunk(leadCx, leadCz);
            generationBudget--;
          }
        }
      }

      for (const entry of candidates) {
        const cx = pcx + entry.dx, cz = pcz + entry.dz;
        const key = key2(cx, cz);
        if (!chunks.has(key) && generationBudget > 0) {
          getChunk(cx, cz);
          generationBudget--;
        }
        if (generationBudget <= 0) break;
      }

      // Keep the current view plus a small travel buffer. This cap protects
      // memory during long exploration while allowing the preload ring to fill.
      const cacheLimit = Math.max(100, Math.min(1100, Math.ceil(Math.PI * (renderDistance + 1) * (renderDistance + 1)) + 100));
      if (chunks.size > cacheLimit) {
        for (const [key, chunk] of chunks) {
          if (Math.abs(chunk.cx - pcx) > renderDistance + 1 || Math.abs(chunk.cz - pcz) > renderDistance + 1) {
            if (threeRenderer) threeRenderer.removeChunk(chunk.cx, chunk.cz);
            chunks.delete(key);
            lightSourcesByChunk.delete(key);
            localLightCacheDirty = true;
          }
        }
      }
    }
    function getDirection() {
      const cp = Math.cos(pitch);
      return [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    }

    function rayAabbHit(origin, dir, min, max) {
      let near = -Infinity, far = Infinity;
      let hitNormal = { x: 0, y: 0, z: 0 };
      for (const axis of ['x', 'y', 'z']) {
        const index = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
        const direction = dir[index];
        if (Math.abs(direction) < 1e-9) {
          if (origin[axis] < min[axis] || origin[axis] > max[axis]) return null;
          continue;
        }
        let entry, exit, entryNormal;
        if (direction > 0) {
          entry = (min[axis] - origin[axis]) / direction;
          exit = (max[axis] - origin[axis]) / direction;
          entryNormal = -1;
        } else {
          entry = (max[axis] - origin[axis]) / direction;
          exit = (min[axis] - origin[axis]) / direction;
          entryNormal = 1;
        }
        if (entry > near) {
          near = entry;
          hitNormal = { x: 0, y: 0, z: 0 };
          hitNormal[axis] = entryNormal;
        }
        far = Math.min(far, exit);
        if (near > far) return null;
      }
      if (far < 0) return null;
      if (near < 0) {
        const dominant = Math.abs(dir[0]) >= Math.abs(dir[1]) && Math.abs(dir[0]) >= Math.abs(dir[2])
          ? 0 : Math.abs(dir[1]) >= Math.abs(dir[2]) ? 1 : 2;
        hitNormal = { x: 0, y: 0, z: 0 };
        hitNormal[dominant] = dir[dominant] > 0 ? -1 : 1;
      }
      return { distance: Math.max(0, near), normal: hitNormal };
    }

    function raycast(maxDistance, includeWater = false) {
      const dir = getDirection();
      const epsilon = 1e-7;
      const startCell = (value, direction) => {
        const floor = Math.floor(value);
        return direction < 0 && Math.abs(value - floor) < epsilon ? floor - 1 : floor;
      };
      let x = startCell(camera.x, dir[0]);
      let y = startCell(camera.y, dir[1]);
      let z = startCell(camera.z, dir[2]);
      const stepX = dir[0] >= 0 ? 1 : -1;
      const stepY = dir[1] >= 0 ? 1 : -1;
      const stepZ = dir[2] >= 0 ? 1 : -1;
      const deltaX = Math.abs(dir[0]) < epsilon ? Infinity : Math.abs(1 / dir[0]);
      const deltaY = Math.abs(dir[1]) < epsilon ? Infinity : Math.abs(1 / dir[1]);
      const deltaZ = Math.abs(dir[2]) < epsilon ? Infinity : Math.abs(1 / dir[2]);
      let maxX = dir[0] > epsilon ? (x + 1 - camera.x) * deltaX : dir[0] < -epsilon ? (camera.x - x) * deltaX : Infinity;
      let maxY = dir[1] > epsilon ? (y + 1 - camera.y) * deltaY : dir[1] < -epsilon ? (camera.y - y) * deltaY : Infinity;
      let maxZ = dir[2] > epsilon ? (z + 1 - camera.z) * deltaZ : dir[2] < -epsilon ? (camera.z - z) * deltaZ : Infinity;
      let distance = 0;
      let normal = { x: 0, y: 0, z: 0 };
      const maxSteps = Math.ceil(maxDistance * (Math.abs(dir[0]) + Math.abs(dir[1]) + Math.abs(dir[2]))) + 8;

      for (let step = 0; step < maxSteps && distance <= maxDistance + epsilon; step++) {
        const id = getLoadedBlock(x, y, z);
        if (id && (includeWater || !isWaterBlock(id))) {
          let hitNormal = normal;
          if (id === 57) {
            const bedHit = rayAabbHit(camera, dir,
              { x: x + 0.04, y, z: z + 0.04 },
              { x: x + 0.96, y: y + 0.62, z: z + 0.96 });
            if (bedHit && bedHit.distance <= maxDistance) {
              hitNormal = bedHit.normal;
              return {
                x, y, z,
                px: x + hitNormal.x, py: y + hitNormal.y, pz: z + hitNormal.z,
                nx: hitNormal.x, ny: hitNormal.y, nz: hitNormal.z,
                id, distance: bedHit.distance
              };
            }
            // Continue if the ray passed through the empty space above a bed.
          } else {
            if (!hitNormal.x && !hitNormal.y && !hitNormal.z) {
              const dominant = Math.abs(dir[0]) >= Math.abs(dir[1]) && Math.abs(dir[0]) >= Math.abs(dir[2])
                ? 0 : Math.abs(dir[1]) >= Math.abs(dir[2]) ? 1 : 2;
              hitNormal = { x: 0, y: 0, z: 0 };
              hitNormal[dominant] = dir[dominant] > 0 ? -1 : 1;
            }
            return {
              x, y, z,
              px: x + hitNormal.x, py: y + hitNormal.y, pz: z + hitNormal.z,
              nx: hitNormal.x, ny: hitNormal.y, nz: hitNormal.z,
              id, distance
            };
          }
        }
        const nextDistance = Math.min(maxX, maxY, maxZ);
        if (!Number.isFinite(nextDistance) || nextDistance > maxDistance + epsilon) break;
        // Step tied axes together to avoid selecting blocks touched only at a corner.
        const crossX = Math.abs(maxX - nextDistance) <= epsilon;
        const crossY = Math.abs(maxY - nextDistance) <= epsilon;
        const crossZ = Math.abs(maxZ - nextDistance) <= epsilon;
        const axes = [];
        if (crossX) axes.push(0);
        if (crossY) axes.push(1);
        if (crossZ) axes.push(2);
        let faceAxis = axes[0];
        for (const axis of axes) if (Math.abs(dir[axis]) > Math.abs(dir[faceAxis])) faceAxis = axis;
        if (crossX) { x += stepX; maxX += deltaX; }
        if (crossY) { y += stepY; maxY += deltaY; }
        if (crossZ) { z += stepZ; maxZ += deltaZ; }
        normal = { x: 0, y: 0, z: 0 };
        normal[faceAxis === 0 ? 'x' : faceAxis === 1 ? 'y' : 'z'] =
          faceAxis === 0 ? -stepX : faceAxis === 1 ? -stepY : -stepZ;
        distance = nextDistance;
      }
      return null;
    }

    function itemMaxStack(id) {
      if (id === 134 || id === 135) return 16;
      return isUnstackable(id) ? 1 : 64;
    }

    function addItem(id, amount) {
      if (!id || amount <= 0 || mode === 'creative') return;
      let remaining = amount;
      const maxStack = itemMaxStack(id);
      for (let i = 0; i < inventory.length && remaining > 0; i++) {
        if (inventory[i].id === id && inventory[i].count < maxStack) {
          const take = Math.min(maxStack - inventory[i].count, remaining);
          inventory[i].count += take;
          remaining -= take;
        }
      }
      for (let i = 0; i < inventory.length && remaining > 0; i++) {
        if (inventory[i].id === 0 || inventory[i].count <= 0) {
          const take = Math.min(maxStack, remaining);
          inventory[i] = { id, count: take };
          remaining -= take;
        }
      }
      updateUI();
      if (inventoryOpen) populateRecipes();
      scheduleSave();
      if (remaining > 0) showMessage('Inventory full');
      return remaining === 0;
    }

    function spawnItemDrop(id, amount, x = player.x, y = player.y + 0.35, z = player.z, networkId = null) {
      if (!id || amount <= 0 || !BLOCKS[id]) return null;
      const drop = { uid: networkId || ('drop-' + String(options.localPlayerId || 'local') + '-' + Date.now().toString(36) + '-' + (++dropSequence).toString(36)), id, count: Math.min(64, amount),
        x: Number(x), y: Number(y), z: Number(z), vx: (Math.random() - .5) * 1.8, vy: 2.2, vz: (Math.random() - .5) * 1.8, age: 0 };
      itemDrops.push(drop);
      if (typeof options.onItemDrop === 'function' && !networkId) { try { options.onItemDrop({ uid: drop.uid, id: drop.id, count: drop.count, x: drop.x, y: drop.y, z: drop.z }); } catch (_) {} }
      return drop;
    }
    function dropSelectedItem(dropStack = false) {
      if (paused || inventoryOpen || dead) return false;
      const slot = inventory[selectedSlot];
      if (!slot || !slot.id || slot.count <= 0 || !BLOCKS[slot.id]) {
        showMessage('Nothing to drop');
        return false;
      }
      const id = slot.id;
      const amount = dropStack ? slot.count : 1;
      const direction = getDirection();
      const drop = spawnItemDrop(id, amount,
        player.x + direction[0] * 1.9,
        player.y + 0.85,
        player.z + direction[2] * 1.9);
      if (!drop) return false;
      slot.count -= amount;
      if (slot.count <= 0) inventory[selectedSlot] = { id: 0, count: 0 };
      updateUI();
      if (inventoryOpen) populateRecipes();
      scheduleSave();
      playSound('pickup', id);
      showMessage('Dropped ' + amount + ' × ' + BLOCKS[id].name);
      return true;
    }

    function setRemoteItemDrop(drop) {
      if (!drop || !drop.uid || !Number.isFinite(Number(drop.id))) return;
      if (itemDrops.some(d => d.uid === String(drop.uid))) return;
      spawnItemDrop(Number(drop.id), Math.max(1, Math.min(64, Number(drop.count) || 1)), Number(drop.x) || 0, Number(drop.y) || 0, Number(drop.z) || 0, String(drop.uid));
    }
    function removeItemDrop(uid) { itemDrops = itemDrops.filter(d => d.uid !== String(uid)); }
    function addDroppedItems(id, amount) {
      if (mode !== 'creative') return addItem(id, amount);
      if (!BLOCKS[id] || amount <= 0) return false;
      let remaining = Math.floor(amount);
      const maxStack = itemMaxStack(id);
      for (const slot of inventory) {
        if (slot.id === id && slot.count < maxStack && remaining > 0) {
          const take = Math.min(maxStack - slot.count, remaining);
          slot.count += take;
          remaining -= take;
        }
      }
      for (const slot of inventory) {
        if ((!slot.id || slot.count <= 0) && remaining > 0) {
          const take = Math.min(maxStack, remaining);
          slot.id = id;
          slot.count = take;
          remaining -= take;
        }
      }
      updateUI();
      if (inventoryOpen) populateRecipes();
      scheduleSave();
      return remaining === 0;
    }

    function confirmItemPickup(uid) {
      const index = itemDrops.findIndex(d => d.uid === String(uid));
      if (index < 0) return false;
      const d = itemDrops[index];
      if (!canAddItem(d.id, d.count) || !addDroppedItems(d.id, d.count)) { d.pending = false; return false; }
      playSound('pickup', d.id); itemDrops.splice(index, 1); return true;
    }
    function denyItemPickup(uid) { const d = itemDrops.find(entry => entry.uid === String(uid)); if (d) d.pending = false; }
    function updateItemDrops(dt) {
      for (let i = itemDrops.length - 1; i >= 0; i--) {
        const d = itemDrops[i]; d.age += dt;
        d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        const floor = Math.floor(d.y - .12);
        if (d.y < floor + 1.12 && getLoadedBlock(Math.floor(d.x), floor, Math.floor(d.z)) !== AIR) { d.y = floor + 1.12; d.vy = 0; d.vx *= .72; d.vz *= .72; }
        d.vx *= Math.max(0, 1 - dt * 2.5); d.vz *= Math.max(0, 1 - dt * 2.5);
        // Compare against the player's full standing volume; bouncing drops often sit
        // above the feet, outside the previous feet-to-feet pickup test.
        const pickupDx = d.x - player.x, pickupDz = d.z - player.z;
        const pickupDy = d.y - (player.y + player.height * 0.52);
        if (!d.pending && d.age > 1.0 && pickupDx * pickupDx + pickupDz * pickupDz < 1.55 * 1.55 && Math.abs(pickupDy) < 1.65) {
          if (canAddItem(d.id, d.count)) {
            if (typeof options.onItemPickup === 'function') {
              d.pending = true;
              try { options.onItemPickup({ uid:d.uid }); } catch (_) { d.pending = false; }
            } else if (addDroppedItems(d.id, d.count)) { playSound('pickup', d.id); itemDrops.splice(i,1); }
          }
        }
        if (d.age > 600) itemDrops.splice(i,1);
      }
    }

    function countItems(id) {
      return inventory.reduce((total, slot) => total + (slot.id === id ? slot.count : 0), 0);
    }

    function canAddItem(id, amount) {
      if (!BLOCKS[id] || !Number.isFinite(amount) || amount <= 0) return false;
      const maxStack = itemMaxStack(id);
      let capacity = 0;
      for (const slot of inventory) {
        if (slot.id === id) capacity += Math.max(0, maxStack - slot.count);
        else if (!slot.id || slot.count <= 0) capacity += maxStack;
      }
      return capacity >= amount;
    }

    function removeItems(id, amount) {
      amount = Math.floor(Number(amount));
      if (!Number.isInteger(id) || amount <= 0 || countItems(id) < amount) return false;
      let remaining = amount;
      for (const slot of inventory) {
        if (slot.id !== id || remaining <= 0) continue;
        const take = Math.min(slot.count, remaining);
        slot.count -= take;
        remaining -= take;
        if (slot.count <= 0) { slot.id = 0; slot.count = 0; }
      }
      updateUI();
      if (inventoryOpen) populateRecipes();
      scheduleSave();
      return remaining === 0;
    }

    function canAddItems(items) {
      if (!Array.isArray(items)) return false;
      const simulated = inventory.map(slot => ({ id: slot.id, count: slot.count }));
      for (const pair of items) {
        const id = Number(pair && pair[0]);
        let remaining = Math.floor(Number(pair && pair[1]));
        if (!BLOCKS[id] || remaining <= 0) return false;
        const maxStack = itemMaxStack(id);
        for (const slot of simulated) {
          if (slot.id === id && slot.count < maxStack && remaining > 0) {
            const take = Math.min(maxStack - slot.count, remaining);
            slot.count += take;
            remaining -= take;
          }
        }
        for (const slot of simulated) {
          if ((!slot.id || slot.count <= 0) && remaining > 0) {
            const take = Math.min(maxStack, remaining);
            slot.id = id;
            slot.count = take;
            remaining -= take;
          }
        }
        if (remaining > 0) return false;
      }
      return true;
    }

    const FOOD_VALUES = { 22: 3, 23: 3, 24: 2, 38: 6, 39: 7, 40: 6 };
    let eatState = null;
    function eatSelectedFood() {
      if (mode !== 'survival' || dead) return false;
      if (eatState) return true;
      const slot = inventory[selectedSlot], nutrition = slot && FOOD_VALUES[slot.id];
      if (!nutrition) return false;
      if (hunger >= 20) { showMessage('You are not hungry'); return true; }
      eatState = { id:slot.id, slotIndex:selectedSlot, nutrition, elapsed:0, duration:1.55 };
      showMessage('Eating ' + BLOCKS[slot.id].name + '…');
      return true;
    }
    function updateEating(dt) {
      if (!eatState || paused || inventoryOpen || dead) return;
      eatState.elapsed += dt;
      if (eatState.elapsed < eatState.duration) return;
      const eating=eatState;eatState=null;
      const slot=inventory[eating.slotIndex];
      if (!slot || slot.id!==eating.id || slot.count<=0) return;
      if (hunger>=20) { showMessage('You are full'); return; }
      hunger=Math.min(20,hunger+eating.nutrition);
      slot.count--;
      if(slot.count<=0)inventory[eating.slotIndex]={id:0,count:0};
      updateUI();scheduleSave();playSound('pickup',eating.id);
      showMessage('Ate ' + BLOCKS[eating.id].name);
    }

    function removeSelectedItem() {
      if (mode === 'creative') return true;
      const slot = inventory[selectedSlot];
      if (!slot || slot.count <= 0) return false;
      slot.count--;
      if (slot.count <= 0) inventory[selectedSlot] = { id: 0, count: 0 };
      updateUI();
      return true;
    }

    function playBreakSound(id) {
      playSound('break', id);
    }

    function raycastAnimal(maxDistance) {
      const dir = getDirection();
      const origin = { x:camera.x, y:camera.y, z:camera.z };
      let nearest = null;
      let nearestDistance = maxDistance;
      for (const animal of animals) {
        const hitbox = getAnimalHitbox(animal);
        const hit = rayAabbHit(origin, dir,
          { x:animal.x-hitbox.radius, y:animal.y+0.03, z:animal.z-hitbox.radius },
          { x:animal.x+hitbox.radius, y:animal.y+hitbox.height, z:animal.z+hitbox.radius });
        if (!hit || hit.distance > nearestDistance) continue;
        nearest = { animal, distance:hit.distance, hitbox };
        nearestDistance = hit.distance;
      }
      return nearest;
    }

    function attackAnimal(animal) {
      if (!animal || paused || inventoryOpen || dead) return;

      const now = global.performance && global.performance.now
        ? global.performance.now()
        : Date.now();

      if (now - lastAnimalAttack < 260) return;
      lastAnimalAttack = now;

      const heldId = inventory[selectedSlot].id;
      let damageAmount = 1;

      if (heldId === 25) damageAmount = 2;
      if (heldId === 26) damageAmount = 3;
      if (heldId === 27) damageAmount = 4;
      if (heldId === 58 || heldId === 59) damageAmount = 2;
      if (heldId === 60) damageAmount = 3;
      if (heldId === 147) damageAmount = 5;
      if (heldId === 148) damageAmount = 4;

      animal.health = Math.max(0, animal.health - damageAmount);
      animal.hurtTimer = 0.18;
      if(animal.modEntity) emitModEvent('entity.damaged',{entityId:animal.modEntityId,health:animal.health,damage:damageAmount,x:animal.x,y:animal.y,z:animal.z});

      const awayX = animal.x - player.x;
      const awayZ = animal.z - player.z;
      const awayLength = Math.hypot(awayX, awayZ) || 1;
      animal.targetX = animal.x + (awayX / awayLength) * 3.0;
      animal.targetZ = animal.z + (awayZ / awayLength) * 3.0;
      animal.timer = 2.0;
      animal.stepChoice = null;
      animal.pathTimer = 0;

      if (animal.health <= 0) {
        const index = animals.indexOf(animal);
        if (index >= 0) animals.splice(index, 1);
        if(animal.modEntity) emitModEvent('entity.despawned',{entityId:animal.modEntityId,x:animal.x,y:animal.y,z:animal.z,reason:'defeated'});

        const drops = { pig:22, cow:23, sheep:24 };
        if (drops[animal.type]) {
          spawnItemDrop(drops[animal.type], 1 + (Math.random() < 0.35 ? 1 : 0), animal.x, animal.y + .5, animal.z);
          showMessage(animal.type.charAt(0).toUpperCase() + animal.type.slice(1) + ' dropped food');
        } else {
          showMessage(animal.type.charAt(0).toUpperCase() + animal.type.slice(1) + ' wandered away');
        }

        playSound('break', animal.type === 'cow' ? 4 : 2);
      } else {
        showMessage(
          animal.type.charAt(0).toUpperCase() +
          animal.type.slice(1) + ' hit · ' + animal.health + ' health left'
        );
        playSound('step', animal.type === 'cow' ? 4 : 2);
      }
    }

    function heldToolInfo() {
      const id = inventory[selectedSlot] && inventory[selectedSlot].id;
      const tools = {
        19: { kind: 'pickaxe', tier: 1, name: 'Wooden Pickaxe' },
        20: { kind: 'pickaxe', tier: 2, name: 'Stone Pickaxe' },
        21: { kind: 'pickaxe', tier: 3, name: 'Iron Pickaxe' },
        58: { kind: 'axe', tier: 1, name: 'Wooden Axe' },
        59: { kind: 'axe', tier: 2, name: 'Stone Axe' },
        60: { kind: 'axe', tier: 3, name: 'Iron Axe' },
        61: { kind: 'shovel', tier: 1, name: 'Wooden Shovel' },
        62: { kind: 'shovel', tier: 2, name: 'Stone Shovel' },
        63: { kind: 'shovel', tier: 3, name: 'Iron Shovel' },
        146: { kind: 'pickaxe', tier: 4, name: 'Diamond Pickaxe' },
        148: { kind: 'axe', tier: 4, name: 'Diamond Axe' },
        149: { kind: 'shovel', tier: 4, name: 'Diamond Shovel' }
      };
      return tools[id] || null;
    }

    function blockToolKind(id) {
      if ([3,7,8,10,13,14,15,16,29,32,34,74,75,76,77,78,79,80,81,82,83,84,85,86].includes(id)) return 'pickaxe';
      if ([4,9,17,65].includes(id)) return 'axe';
      if ([1,2,6,28,30,31,67,68].includes(id)) return 'shovel';
      return null;
    }

    function blockHardness(id) {
      const hardness = {
        1:0.65, 2:0.58, 3:2.55, 4:1.55, 5:0.28, 6:0.48, 7:5.0,
        8:2.85, 9:0.95, 10:2.35, 11:0.20, 13:3.25, 14:3.55, 15:3.9,
        16:3.0, 17:1.35, 28:0.36, 29:1.95, 30:0.55, 31:0.72,
        32:2.25, 33:0.28, 34:2.15, 45:0.34, 46:0.34, 47:0.34,
        48:0.34, 49:0.34, 50:0.34, 51:0.34, 52:0.34, 53:0.34,
        54:0.34, 55:0.34, 56:0.34, 57:0.72, 64:0.18, 65:1.6,
        66:0.28, 67:0.72, 68:0.82, 74:3.4, 75:3.1, 76:3.6, 77:3.8, 78:3.9,
        79:3.5, 80:3.8, 81:4.0, 82:4.2, 83:3.7, 84:4.4, 85:4.5, 86:4.8
      };
      return hardness[id] || 0.75;
    }

    function miningDurationFor(id) {
      const kind = blockToolKind(id);
      const tool = heldToolInfo();
      let speed = 1;
      if (kind && tool && tool.kind === kind) {
        const speeds = {
          pickaxe: [0, 1.65, 2.45, 3.35, 4.25],
          axe: [0, 1.75, 2.65, 3.60, 4.45],
          shovel: [0, 1.85, 2.75, 3.75, 4.65]
        };
        speed = speeds[kind][tool.tier] || 1;
      }
      return clamp((blockHardness(id) / speed) * 0.82, 0.12, 4.5);
    }

    function minimumPickaxeTier(id) {
      return ({ 3:1, 8:1, 10:1, 13:2, 14:3, 15:3, 16:2, 29:1, 32:1, 34:1, 74:1, 75:1, 76:1, 77:1, 78:1, 79:1, 80:2, 81:3, 82:3, 83:2, 84:3, 85:3, 86:3, 88:0, 89:0, 90:0, 91:0, 92:1, 93:0, 96:0 })[id] || 0;
    }

    function finishMining(hit) {
      if (!hit || hit.y < WORLD_MIN_Y || (hit.y === WORLD_MIN_Y && mode !== 'creative')) return;
      if (canBreakBlock && !canBreakBlock({ x: hit.x, y: hit.y, z: hit.z, id: hit.id })) {
        showMessage('Block breaking is disabled in this challenge');
        breakTarget = null;
        breakProgress = 0;
        updateBreakUI();
        return;
      }
      const current = getLoadedBlock(hit.x, hit.y, hit.z);
      if (!current || current !== hit.id) return;
      const isDoorPart = current === 110 || current === 131 || current === 132 || current === 133;
      const doorLowerY = (current === 131 || current === 133) ? hit.y - 1 : hit.y;
      if (isDoorPart) {
        setBlock(hit.x, doorLowerY, hit.z, AIR);
        setBlock(hit.x, doorLowerY + 1, hit.z, AIR);
      }
      if (setBlock(hit.x, hit.y, hit.z, AIR, true) || isDoorPart) {
        const drop = isDoorPart ? 110 : current === 3 ? 10 : current === 74 ? 75 : (current === 15 || current === 82) ? 145 : current;
        const harvestBlockId = isDoorPart ? 110 : current;
        const requiredTier = minimumPickaxeTier(harvestBlockId);
        const tool = heldToolInfo();
        const canHarvest = requiredTier === 0 || (tool && tool.kind === 'pickaxe' && tool.tier >= requiredTier);
        const recoverablePlacedBlock = !!(BLOCKS[harvestBlockId] &&
          (BLOCKS[harvestBlockId].solid || BLOCKS[harvestBlockId].placeable || harvestBlockId === 18));
        if (canHarvest && recoverablePlacedBlock) spawnItemDrop(drop, 1, hit.x + .5, hit.y + .65, hit.z + .5);
        if (canHarvest) recordJourneyMining(harvestBlockId, hit);
        playBreakSound(current);
        if (!canHarvest) {
          const requiredName = requiredTier >= 3 ? 'Iron Pickaxe' : requiredTier === 2 ? 'Stone Pickaxe' : 'Wooden Pickaxe';
          showMessage(BLOCKS[current].name + ' broken · needs ' + requiredName + ' for drops');
        } else {
          showMessage((BLOCKS[current] && BLOCKS[current].name || 'Block') + ' mined');
        }
      }
      breakTarget = null;
      breakProgress = 0;
      updateBreakUI();
    }

    function beginBreaking() {
      if (paused || inventoryOpen || dead) return;

      const animalHit = raycastAnimal(MAX_RAY_DISTANCE);
      const blockHit = raycast(MAX_RAY_DISTANCE);

      if (
        animalHit &&
        (!blockHit || animalHit.distance <= blockHit.distance + 0.02)
      ) {
        breakHeld = false;
        breakTarget = null;
        breakProgress = 0;
        attackAnimal(animalHit.animal);
        updateBreakUI();
        return;
      }

      breakHeld = true;
      const hit = blockHit;
      if (!hit || hit.y < WORLD_MIN_Y || (hit.y === WORLD_MIN_Y && mode !== 'creative')) {
        breakTarget = null;
        breakProgress = 0;
        updateBreakUI();
        return;
      }
      const id = key3(hit.x, hit.y, hit.z);
      if (!breakTarget || breakTarget.key !== id) {
        breakTarget = { ...hit, key: id };
        breakProgress = 0;
        currentBreakDuration = miningDurationFor(hit.id);
        const kind = blockToolKind(hit.id);
        const tool = heldToolInfo();
        if (kind && (!tool || tool.kind !== kind)) {
          showMessage(BLOCKS[hit.id].name + ' · ' + kind + ' makes this faster');
        } else if (kind && tool && tool.kind === kind) {
          showMessage(BLOCKS[hit.id].name + ' · ' + tool.name);
        }
      }
      if (mode === 'creative') {
        // Creative mode instantly removes the targeted block, including bedrock.
        finishMining(breakTarget);
        breakHeld = false;
        breakProgress = 0;
        updateBreakUI();
        return;
      }
      updateBreakUI();
    }

    function stopBreaking() {
      breakHeld = false;
      breakProgress = 0;
      breakTarget = null;
      currentBreakDuration = 0.75;
      updateBreakUI();
    }

    function updateBreaking(dt) {
      if (!breakHeld || paused || inventoryOpen || dead || mode === 'creative') return;
      const animalHit = raycastAnimal(MAX_RAY_DISTANCE);
      const hit = raycast(MAX_RAY_DISTANCE);
      if (animalHit && (!hit || animalHit.distance <= hit.distance + 0.02)) {
        breakTarget = null;
        breakProgress = 0;
        updateBreakUI();
        return;
      }
      if (!hit || hit.y < WORLD_MIN_Y || (hit.y === WORLD_MIN_Y && mode !== 'creative')) {
        breakTarget = null;
        breakProgress = 0;
        updateBreakUI();
        return;
      }
      const id = key3(hit.x, hit.y, hit.z);
      if (!breakTarget || breakTarget.key !== id) {
        breakTarget = { ...hit, key: id };
        breakProgress = 0;
      } else {
        breakTarget = { ...hit, key: id };
      }
      currentBreakDuration = miningDurationFor(hit.id);
      breakProgress += dt;
      if (breakProgress >= currentBreakDuration) {
        finishMining(breakTarget);
        if (breakHeld) beginBreaking();
      } else {
        updateBreakUI();
      }
    }

    // Each recipe is a shaped pattern. Zero means an empty crafting square.
    const RECIPES = [
      { name: 'Oak Planks', pattern: [[4]], output: { id: 9, count: 4 } },
      { name: 'Sticks', pattern: [[9], [9]], output: { id: 18, count: 4 } },
      { name: 'Crafting Table', pattern: [[9,9], [9,9]], output: { id: 17, count: 1 } },
      { name: 'Wooden Sword', pattern: [[9], [9], [18]], output: { id: 25, count: 1 } },
      { name: 'Wooden Pickaxe', pattern: [[9,9,9], [0,18,0], [0,18,0]], output: { id: 19, count: 1 } },
      { name: 'Stone Pickaxe', pattern: [[10,10,10], [0,18,0], [0,18,0]], output: { id: 20, count: 1 } },
      { name: 'Iron Pickaxe', pattern: [[35,35,35], [0,18,0], [0,18,0]], output: { id: 21, count: 1 } },
      { name: 'Diamond Pickaxe', pattern: [[145,145,145], [0,18,0], [0,18,0]], output: { id: 146, count: 1 } },
      { name: 'Wooden Axe', pattern: [[9,9], [9,18], [0,18]], output: { id: 58, count: 1 } },
      { name: 'Stone Axe', pattern: [[10,10], [10,18], [0,18]], output: { id: 59, count: 1 } },
      { name: 'Iron Axe', pattern: [[35,35], [35,18], [0,18]], output: { id: 60, count: 1 } },
      { name: 'Diamond Axe', pattern: [[145,145], [145,18], [0,18]], output: { id: 148, count: 1 } },
      { name: 'Wooden Shovel', pattern: [[9], [18], [18]], output: { id: 61, count: 1 } },
      { name: 'Stone Shovel', pattern: [[10], [18], [18]], output: { id: 62, count: 1 } },
      { name: 'Iron Shovel', pattern: [[35], [18], [18]], output: { id: 63, count: 1 } },
      { name: 'Diamond Shovel', pattern: [[145], [18], [18]], output: { id: 149, count: 1 } },
      { name: 'Stone Sword', pattern: [[10], [10], [18]], output: { id: 26, count: 1 } },
      { name: 'Iron Sword', pattern: [[35], [35], [18]], output: { id: 27, count: 1 } },
      { name: 'Diamond Sword', pattern: [[145], [145], [18]], output: { id: 147, count: 1 } },
      { name: 'Torches', pattern: [[8], [18]], output: { id: 12, count: 4 } },
      { name: 'Furnace', pattern: [[10,10,10], [10,0,10], [10,10,10]], output: { id: 34, count: 1 } },
      { name: 'Iron Helmet', pattern: [[35,35,35], [35,0,35]], output: { id: 41, count: 1 } },
      { name: 'Iron Chestplate', pattern: [[35,0,35], [35,35,35], [35,35,35]], output: { id: 42, count: 1 } },
      { name: 'Iron Leggings', pattern: [[35,35,35], [35,0,35], [35,0,35]], output: { id: 43, count: 1 } },
      { name: 'Iron Boots', pattern: [[35,0,35], [35,0,35]], output: { id: 44, count: 1 } },
      { name: 'Bookshelf', pattern: [[9,9,9], [9,9,9]], output: { id: 98, count: 1 } },
      { name: 'Barrel', pattern: [[9,18,9], [9,0,9], [9,9,9]], output: { id: 99, count: 1 } },
      { name: 'Composter', pattern: [[9,0,9], [9,0,9], [9,9,9]], output: { id: 100, count: 1 } },
      { name: 'Lantern', pattern: [[35,35,35], [35,12,35], [0,35,0]], output: { id: 102, count: 1 } },
      { name: 'Lever', pattern: [[18], [10]], output: { id: 104, count: 1 } },
      { name: 'Stone Button', pattern: [[10]], output: { id: 105, count: 1 } },
      { name: 'Pressure Plate', pattern: [[10,10]], output: { id: 106, count: 1 } },
      { name: 'Piston', pattern: [[9,9,9], [10,35,10], [10,18,10]], output: { id: 107, count: 1 } },
      { name: 'Sticky Piston', pattern: [[5], [107]], output: { id: 108, count: 1 } },
      { name: 'Copper Lamp', pattern: [[37,37,37], [37,12,37], [37,37,37]], output: { id: 109, count: 1 } },
      { name: 'Oak Door', pattern: [[9,9], [9,9], [9,9]], output: { id: 110, count: 1 } },
      { name: 'Oak Slab', pattern: [[9,9,9]], output: { id: 112, count: 6 } },
      { name: 'Bucket', pattern: [[35,0,35],[0,35,0]], output: { id: 134, count: 1 } }
    ];
    for (const mod of registeredMods.values()) if (activeModIds.has(mod.id)) RECIPES.push(...mod.recipes);

    function getCraftGridSize() {
      return craftingTableOpen ? 3 : 2;
    }

    function getCraftGridIndices() {
      return craftingTableOpen
        ? [0,1,2,3,4,5,6,7,8]
        : [0,1,3,4];
    }

    function countItem(id) {
      return inventory.reduce(
        (sum, slot) => sum + (slot.id === id ? slot.count : 0),
        0
      );
    }

    function canFitOutput(id, amount) {
      if (mode === 'creative') return true;
      const maxStack = itemMaxStack(id);
      let capacity = 0;
      for (const slot of inventory) {
        if (slot.id === id) capacity += Math.max(0, maxStack - slot.count);
        else if (!slot.id || slot.count <= 0) capacity += maxStack;
      }
      return capacity >= amount;
    }

    function matchCraftingRecipe() {
      const size = getCraftGridSize();
      const gridIndices = getCraftGridIndices();
      const grid = Array.from({ length: size * size }, (_, i) => craftingGrid[gridIndices[i]]);

      for (const recipe of RECIPES) {
        const height = recipe.pattern.length;
        const width = recipe.pattern[0].length;
        if (width > size || height > size) continue;

        for (let offsetY = 0; offsetY <= size - height; offsetY++) {
          for (let offsetX = 0; offsetX <= size - width; offsetX++) {
            let matches = true;
            const used = [];

            for (let y = 0; y < size && matches; y++) {
              for (let x = 0; x < size; x++) {
                const gridIndex = y * size + x;
                const slot = grid[gridIndex] || { id: 0, count: 0 };
                const patternX = x - offsetX;
                const patternY = y - offsetY;
                const expected =
                  patternX >= 0 && patternX < width &&
                  patternY >= 0 && patternY < height
                    ? recipe.pattern[patternY][patternX]
                    : 0;

                if (expected === 0) {
                  if (slot.id !== 0 && slot.count > 0) {
                    matches = false;
                    break;
                  }
                } else if (slot.id !== expected || slot.count < 1) {
                  matches = false;
                  break;
                } else {
                  used.push(gridIndices[gridIndex]);
                }
              }
            }

            if (matches) return { recipe, used };
          }
        }
      }

      return null;
    }

    function insertCraftingItem(inventoryIndex) {
      const source = inventory[inventoryIndex];
      if (!source || source.id <= 0 || source.count <= 0) return;
      const target = craftingGrid[selectedCraftSlot];

      if (target.id !== 0 && target.id !== source.id) {
        showMessage('That crafting square already has a different item');
        return;
      }

      if (target.count >= 64) {
        showMessage('That crafting stack is full');
        return;
      }

      target.id = source.id;
      target.count++;

      if (mode !== 'creative') {
        source.count--;
        if (source.count <= 0) inventory[inventoryIndex] = { id: 0, count: 0 };
      }

      updateUI();
      populateRecipes();
      scheduleSave();
    }

    function returnCraftingItem(gridIndex) {
      const source = craftingGrid[gridIndex];
      if (!source || source.id <= 0 || source.count <= 0) return;

      if (!canFitOutput(source.id, 1)) {
        showMessage('Make room in your inventory first');
        return;
      }

      addItem(source.id, 1);
      source.count--;
      if (source.count <= 0) craftingGrid[gridIndex] = { id: 0, count: 0 };

      selectedCraftSlot = gridIndex;
      updateUI();
      populateRecipes();
      scheduleSave();
    }

    function craftFromGrid(targetIndex) {
      const match = matchCraftingRecipe();
      if (!match) {
        showMessage('That recipe does not make anything');
        return false;
      }

      const output = match.recipe.output;
      let destination = null;
      if (Number.isInteger(targetIndex)) {
        destination = inventory[targetIndex];
        if (destination.id && destination.id !== output.id) {
          showMessage('That inventory slot contains a different item');
          return false;
        }
        if (destination.count + output.count > itemMaxStack(output.id)) {
          showMessage('That inventory stack is full');
          return false;
        }
      }

      if (mode !== 'creative' && !canFitOutput(output.id, output.count)) {
        showMessage('Make room in your inventory first');
        return false;
      }

      // Consume one item from each required crafting square per craft.
      if (mode !== 'creative') {
        for (const index of match.used) {
          const slot = craftingGrid[index];
          slot.count--;
          if (slot.count <= 0) craftingGrid[index] = { id: 0, count: 0 };
        }
      }

      if (destination) {
        destination.id = output.id;
        destination.count = mode === 'creative' ? itemMaxStack(output.id) : destination.count + output.count;
        selectedSlot = targetIndex % 9;
      } else if (mode === 'creative') {
        inventory[selectedSlot] = { id: output.id, count: itemMaxStack(output.id) };
      } else {
        addItem(output.id, output.count);
      }
      updateUI();
      populateRecipes();
      scheduleSave();
      showMessage((mode === 'creative' ? 'Created ' : 'Crafted ') + match.recipe.name);
      return true;
    }

    const SMELT_RECIPES = {
      13: { id: 35, count: 1, seconds: 7 },
      14: { id: 36, count: 1, seconds: 7 },
      16: { id: 37, count: 1, seconds: 7 },
      22: { id: 38, count: 1, seconds: 5 },
      23: { id: 39, count: 1, seconds: 5 },
      24: { id: 40, count: 1, seconds: 5 }
    };
    function activateFurnace(hit) {
      if (!hit || hit.id !== 34) return;
      const nextKey = key3(hit.x, hit.y, hit.z);
      if (nextKey === activeFurnaceKey) return;
      furnaceStates.set(activeFurnaceKey, furnaceState);
      activeFurnaceKey = nextKey;
      furnaceState = furnaceStates.get(nextKey) || {
        input: { id: 0, count: 0 }, fuel: { id: 0, count: 0 },
        output: { id: 0, count: 0 }, burnTime: 0, burnMax: 0, progress: 0
      };
      furnaceStates.set(nextKey, furnaceState);
      refreshFurnaceUI();
    }
    function fuelSeconds(id) {
      if (id === 8) return 40;
      if (id === 4 || id === 9) return 15;
      if (id === 18) return 5;
      return 0;
    }
    function furnaceCanOutput(recipe) {
      const out = furnaceState.output;
      return !out.id || (out.id === recipe.id && out.count + recipe.count <= itemMaxStack(out.id));
    }
    function consumeFurnaceInput() {
      furnaceState.input.count--;
      if (furnaceState.input.count <= 0) furnaceState.input = { id: 0, count: 0 };
    }
    function consumeFurnaceFuel() {
      const seconds = fuelSeconds(furnaceState.fuel.id);
      if (!seconds || furnaceState.fuel.count <= 0) return false;
      furnaceState.fuel.count--;
      if (furnaceState.fuel.count <= 0) furnaceState.fuel = { id: 0, count: 0 };
      furnaceState.burnTime = seconds;
      furnaceState.burnMax = seconds;
      return true;
    }
    function updateFurnace(dt) {
      furnaceRefreshTimer -= dt;
      const shouldRefresh = furnaceRefreshTimer <= 0;
      if (shouldRefresh) furnaceRefreshTimer = 0.14;
      const recipe = SMELT_RECIPES[furnaceState.input.id];
      if (!recipe || !furnaceCanOutput(recipe)) {
        furnaceState.progress = Math.max(0, furnaceState.progress - dt * 0.7);
        furnaceState.burnTime = Math.max(0, furnaceState.burnTime - dt * 0.6);
        if (shouldRefresh && inventoryOpen && furnaceOpen) refreshFurnaceUI();
        return;
      }
      if (furnaceState.burnTime <= 0 && !consumeFurnaceFuel()) {
        furnaceState.progress = Math.max(0, furnaceState.progress - dt * 0.7);
        if (shouldRefresh && inventoryOpen && furnaceOpen) refreshFurnaceUI();
        return;
      }
      furnaceState.burnTime = Math.max(0, furnaceState.burnTime - dt);
      furnaceState.progress += dt;
      if (furnaceState.progress >= recipe.seconds) {
        consumeFurnaceInput();
        if (!furnaceState.output.id) furnaceState.output = { id: recipe.id, count: recipe.count };
        else furnaceState.output.count += recipe.count;
        furnaceState.progress = 0;
        scheduleSave();
        showMessage('Smelting complete: ' + BLOCKS[recipe.id].name);
      }
      if (shouldRefresh && inventoryOpen && furnaceOpen) refreshFurnaceUI();
    }
    function putFurnaceSlot(which, sourceRef) {
      const source = resolveSlotRef(sourceRef);
      if (!source || !source.id || source.count <= 0) return false;
      const target = furnaceState[which];
      if (which === 'output') return false;
      if (which === 'fuel' && !fuelSeconds(source.id)) { showMessage('That item is not furnace fuel'); return false; }
      if (which === 'input' && !SMELT_RECIPES[source.id]) { showMessage('That item cannot be smelted'); return false; }
      if (target.id && target.id !== source.id) { showMessage('Take the current stack out first'); return false; }
      target.id = source.id;
      target.count += source.count;
      source.id = 0; source.count = 0;
      scheduleSave();
      refreshFurnaceUI();
      updateUI();
      return true;
    }
    function collectFurnaceOutput() {
      const out = furnaceState.output;
      if (!out.id || out.count <= 0) return;
      if (!canFitOutput(out.id, out.count)) { showMessage('Make room in your inventory first'); return; }
      if (mode === 'creative') addCreativeItem(out.id);
      else addItem(out.id, out.count);
      furnaceState.output = { id: 0, count: 0 };
      scheduleSave();
      refreshFurnaceUI();
    }
    function refreshFurnaceUI() {
      if (!furnacePanel) return;
      const refs = ['input', 'fuel', 'output'];
      for (const which of refs) {
        const el = furnacePanel.querySelector(`[data-furnace-slot="${which}"]`);
        if (!el) continue;
        const slot = furnaceState[which];
        el.innerHTML = slot.id ? `${itemIconMarkup(slot.id, 'large')}<small>${slot.count}</small>` : '<span class="pc-empty-slot">+</span>';
        el.title = slot.id ? `${BLOCKS[slot.id].name} ×${slot.count}` : which.charAt(0).toUpperCase() + which.slice(1);
      }
      const burn = furnacePanel.querySelector('.pc-furnace-burn-fill');
      const cook = furnacePanel.querySelector('.pc-furnace-cook-fill');
      if (burn) burn.style.height = `${furnaceState.burnMax > 0 ? clamp(furnaceState.burnTime / furnaceState.burnMax, 0, 1) * 100 : 0}%`;
      const recipe = SMELT_RECIPES[furnaceState.input.id];
      if (cook) cook.style.width = `${recipe ? clamp(furnaceState.progress / recipe.seconds, 0, 1) * 100 : 0}%`;
    }

    function itemCategory(id) {
      if (ITEM_CATEGORIES.gear.has(id)) return 'gear';
      if (ITEM_CATEGORIES.food.has(id)) return 'food';
      if (ITEM_CATEGORIES.tools.has(id)) return 'tools';
      if (ITEM_CATEGORIES.ores.has(id)) return 'ores';
      if (ITEM_CATEGORIES.nature.has(id)) return 'nature';
      return (ITEM_CATEGORIES.blocks.has(id) || (BLOCKS[id] && BLOCKS[id].solid)) ? 'blocks' : 'items';
    }
    function addCreativeItem(id, targetIndex) {
      if (!BLOCKS[id]) return;
      const amount = isUnstackable(id) ? 1 : 64;
      const index = Number.isInteger(targetIndex) ? targetIndex : selectedSlot;
      inventory[index] = { id, count: amount };
      if (index < 9) selectedSlot = index;
      updateUI();
      scheduleSave();
      showMessage('Added ' + BLOCKS[id].name + ' to hotbar slot ' + (selectedSlot + 1));
    }
    function populateCreativeCatalog() {
      if (!creativeGrid) return;
      const search = creativeSearch.trim().toLowerCase();
      const ids = itemSlots.filter(id => {
        if (creativeCategory !== 'all' && itemCategory(id) !== creativeCategory && !(creativeCategory === 'blocks' && ITEM_CATEGORIES.blocks.has(id))) return false;
        return !search || BLOCKS[id].name.toLowerCase().includes(search);
      });
      creativeGrid.innerHTML = '';
      for (const id of ids) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pc-creative-item';
        button.title = BLOCKS[id].name + ' — click to add a stack; drag to an inventory slot';
        button.innerHTML = `${itemIconMarkup(id, 'large')}<span>${escapeHTML(BLOCKS[id].name)}</span>`;
        button.addEventListener('click', () => addCreativeItem(id));
        enableSlotDrag(button, { type: 'creative', id });
        creativeGrid.appendChild(button);
      }
    }
    function setInventoryTab(tab) {
      inventoryTab = tab;
      const invScreen = uiRoot && uiRoot.querySelector('#pc-inventory-screen');
      const creativeScreen = uiRoot && uiRoot.querySelector('#pc-creative-screen');
      if (invScreen) invScreen.style.display = tab === 'inventory' ? 'grid' : 'none';
      if (creativeScreen) creativeScreen.style.display = tab === 'creative' ? 'flex' : 'none';
      if (uiRoot) uiRoot.querySelectorAll('[data-pc-tab]').forEach(button => button.classList.toggle('active', button.dataset.pcTab === tab));
      if (tab === 'creative') populateCreativeCatalog();
      if (tab === 'inventory') populateRecipes();
      const title = uiRoot && uiRoot.querySelector('#pc-inventory-title');
      if (title && !furnaceOpen) title.textContent = craftingTableOpen ? 'CRAFTING TABLE' : tab === 'creative' ? 'CREATIVE INVENTORY' : 'PLAYER INVENTORY';
    }

    function quickFillRecipe(recipe) {
      if (!recipe || !Array.isArray(recipe.pattern)) return false;
      const size=getCraftGridSize(),indices=getCraftGridIndices();
      const height=recipe.pattern.length,width=Math.max(0,...recipe.pattern.map(row=>row.length));
      if(!width||width>size||height>size){showMessage('Use a crafting table for this recipe');return false;}
      if(craftingGrid.some(slot=>slot.id&&slot.count>0)){
        showMessage('Clear the crafting grid before auto-filling a recipe');return false;
      }
      const needs=new Map();
      for(const row of recipe.pattern)for(const id of row)if(id)needs.set(id,(needs.get(id)||0)+1);
      if(mode!=='creative'){
        for(const [id,count] of needs)if(countItem(id)<count){
          showMessage('Missing '+BLOCKS[id].name+' ×'+count);return false;
        }
      }
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const id=recipe.pattern[y][x]||0;if(!id)continue;
        if(mode!=='creative'){
          let remaining=1;
          for(let index=0;index<inventory.length&&remaining;index++){
            const slot=inventory[index];if(slot.id!==id||slot.count<=0)continue;
            slot.count--;if(slot.count<=0)inventory[index]={id:0,count:0};
            remaining--;
          }
          if(remaining){showMessage('Could not load recipe ingredients');return false;}
        }
        const targetIndex=indices[y*size+x];
        craftingGrid[targetIndex]={id,count:1};
      }
      updateUI();
      populateRecipes();
      showMessage('Ingredients loaded — select the result to craft');
      scheduleSave();
      return true;
    }

    function populateRecipes() {
      if (!recipeElement) return;

      const table = craftingTableOpen;
      const size = table ? 3 : 2;
      const indices = getCraftGridIndices();
      const match = matchCraftingRecipe();
      activeCraftMatch = match;

      const title = table ? 'CRAFTING TABLE' : 'PLAYER CRAFTING';
      const instruction = table
        ? 'Drag stacks from your inventory into the 3×3 grid, or tap a square then tap an item.'
        : 'Drag items into the 2×2 grid. A Crafting Table unlocks 3×3 recipes.';

      recipeElement.innerHTML = `
        <div class="pc-craft-heading">
          <strong>${title}</strong>
          <span>${table ? '3 × 3' : '2 × 2'}</span>
        </div>
        <div class="pc-craft-instruction">${instruction}</div>
        <div class="pc-craft-workbench">
          <div id="pc-craft-grid" class="pc-craft-grid ${table ? 'three' : 'two'}"></div>
          <div class="pc-craft-arrow">➜</div>
          <button type="button" id="pc-craft-output" class="pc-craft-output" aria-label="Crafting result"></button>
        </div>
        <div id="pc-craft-result-name" class="pc-craft-result-name">${match ? escapeHTML(match.recipe.name) : 'Place ingredients to see a result'}</div>
        <div class="pc-craft-recipe-book">
          <div class="pc-recipe-title">RECIPE GUIDE · TAP TO AUTO-FILL</div>
          <input id="pc-recipe-search" class="pc-recipe-search" type="search" placeholder="Find a recipe…" value="">
          <div class="pc-craft-recipe-list"></div>
        </div>
      `;

      const gridElement = recipeElement.querySelector('#pc-craft-grid');
      indices.forEach((gridIndex, localIndex) => {
        const slot = craftingGrid[gridIndex];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pc-craft-slot';
        if (gridIndex === selectedCraftSlot) button.classList.add('selected');
        if (slot.id) {
          button.innerHTML = `${itemIconMarkup(slot.id, 'large')}<small>${slot.count}</small>`;
          button.title = `${BLOCKS[slot.id]?.name || 'Item'} ×${slot.count} — drag to inventory or click to return one`;
        } else {
          button.innerHTML = '<span class="pc-craft-plus">+</span>';
          button.title = 'Drag an item here or select this square then tap an inventory item';
        }
        enableSlotDrag(button, { type: 'craft', index: gridIndex });
        button.dataset.slotType = 'craft';
        button.dataset.slotIndex = String(gridIndex);
        button.addEventListener('click', () => {
          if (slot.id) {
            returnCraftingItem(gridIndex);
          } else {
            selectedCraftSlot = gridIndex;
            populateRecipes();
          }
        });
        gridElement.appendChild(button);
      });

      const outputButton = recipeElement.querySelector('#pc-craft-output');
      if (match) {
        outputButton.innerHTML = `${itemIconMarkup(match.recipe.output.id, 'large')}<small>×${match.recipe.output.count}</small>`;
        outputButton.classList.add('available');
        enableSlotDrag(outputButton, { type: 'craft-output' });
        outputButton.title = 'Click to craft ' + match.recipe.name;
        outputButton.addEventListener('click', craftFromGrid);
      } else {
        outputButton.innerHTML = '<span class="pc-craft-empty">?</span>';
        outputButton.disabled = true;
      }

      const recipeList = recipeElement.querySelector('.pc-craft-recipe-list');
      RECIPES.forEach(recipe => {
        const row = document.createElement('button');
        row.type='button';
        row.className = 'pc-craft-recipe-row';
        row.textContent = `${recipe.name}  ·  ${recipe.pattern.map(r => r.map(id => id ? (BLOCKS[id]?.name || 'Mod item') : '·').join(' ')).join(' / ')}`;
        row.addEventListener('click',()=>quickFillRecipe(recipe));
        recipeList.appendChild(row);
      });
      const recipeSearch=recipeElement.querySelector('#pc-recipe-search');
      if(recipeSearch)recipeSearch.addEventListener('input',()=>{
        const query=recipeSearch.value.trim().toLowerCase();
        recipeList.querySelectorAll('.pc-craft-recipe-row').forEach(row=>{
          row.hidden=query&&!row.textContent.toLowerCase().includes(query);
        });
      });
    }

    const COLLISION_UNLOADED = -1;

    function getCollisionBlock(x, y, z) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (y < WORLD_MIN_Y) return 7;
      if (y > WORLD_MAX_Y) return 0;
      const chunk = chunks.get(key2(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
      // Keep "not generated yet" distinct from bedrock. Movement treats an
      // unloaded footprint as temporarily blocked, never as a real floor.
      if (!chunk || !chunk.generationComplete) return COLLISION_UNLOADED;
      return chunk.blocks[chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))];
    }

    function blockCollisionTop(blockId, blockY) {
      if (blockId === 57) return blockY + 0.62;
      if (blockId === 112) return blockY + 0.50;
      return blockY + 1;
    }

    function collidesAt(x, y, z) {
      const minX = Math.floor(x - player.radius);
      const maxX = Math.floor(x + player.radius);
      const minY = Math.floor(y + 0.001);
      const maxY = Math.floor(y + player.height - 0.05);
      const minZ = Math.floor(z - player.radius);
      const maxZ = Math.floor(z + player.radius);
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          for (let bx = minX; bx <= maxX; bx++) {
            const blockId = getCollisionBlock(bx, by, bz);
            if (blockId === COLLISION_UNLOADED) return true;
            if (!BLOCKS[blockId] || !BLOCKS[blockId].solid) continue;
            if (blockId === 57) {
              if (y < by + 0.62 && y + player.height > by + 0.09) return true;
            } else if (blockId === 112) {
              if (y < by + 0.50 && y + player.height > by) return true;
            } else if (blockId === 110 || blockId === 131) {
              // Closed oak doors are thin panels, not full solid cubes.
              if (y < by + 1 && y + player.height > by &&
                  z + player.radius > bz + 0.43 && z - player.radius < bz + 0.57) return true;
            } else if (blockId === 111) {
              // Stair collision: a full-width lower half plus a raised rear half.
              const lowerHalf = y < by + 0.50 && y + player.height > by;
              const raisedHalf = y < by + 1 && y + player.height > by + 0.50 &&
                z + player.radius > bz + 0.50;
              if (lowerHalf || raisedHalf) return true;
            } else {
              return true;
            }
          }
        }
      }
      for (const animal of animals) {
        const hitbox = getAnimalHitbox(animal);
        const verticalOverlap = y < animal.y + hitbox.height - 0.04 && y + player.height > animal.y + 0.04;
        if (verticalOverlap &&
            Math.abs(x-animal.x) < player.radius + hitbox.radius &&
            Math.abs(z-animal.z) < player.radius + hitbox.radius) return true;
      }
      return false;
    }

    // Find a real top face crossed during downward movement. A side-wall
    // overlap must not be mistaken for a landing surface.
    function findLandingSurface(x, z, fromY, toY) {
      const minX = Math.floor(x - player.radius);
      const maxX = Math.floor(x + player.radius);
      const minZ = Math.floor(z - player.radius);
      const maxZ = Math.floor(z + player.radius);
      const minY = Math.max(WORLD_MIN_Y, Math.floor(toY) - 1);
      const maxY = Math.min(WORLD_MAX_Y, Math.floor(fromY));
      let highestTop = null;
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          for (let bx = minX; bx <= maxX; bx++) {
            const blockId = getCollisionBlock(bx, by, bz);
            if (blockId === COLLISION_UNLOADED) continue;
            if (!BLOCKS[blockId] || !BLOCKS[blockId].solid) continue;
            const top = blockCollisionTop(blockId, by);
            if (top <= fromY + 0.002 && top >= toY - 0.002 &&
                (highestTop === null || top > highestTop)) highestTop = top;
          }
        }
      }
      return highestTop;
    }

    function hasGroundSupport(x = player.x, y = player.y, z = player.z) {
      const by = Math.floor(y - 0.045);
      const minX = Math.floor(x - player.radius + 0.04);
      const maxX = Math.floor(x + player.radius - 0.04);
      const minZ = Math.floor(z - player.radius + 0.04);
      const maxZ = Math.floor(z + player.radius - 0.04);
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          const blockId = getCollisionBlock(bx, by, bz);
          if (blockId === COLLISION_UNLOADED) continue;
          if (!BLOCKS[blockId] || !BLOCKS[blockId].solid) continue;
          const top = blockCollisionTop(blockId, by);
          if (top >= y - 0.11 && top <= y + 0.035) return true;
        }
      }
      return false;
    }

    // Spawn/teleport/flight recovery works in both modes. Creative mode used to
    // skip this path, so players could disable flight while inside terrain.
    function liftPlayerOutOfBlocks() {
      const cx = floorDiv(Math.floor(player.x), CHUNK_SIZE);
      const cz = floorDiv(Math.floor(player.z), CHUNK_SIZE);
      if (!chunks.has(key2(cx, cz))) getChunk(cx, cz);
      if (!collidesAt(player.x, player.y, player.z)) {
        onGround = hasGroundSupport();
        return false;
      }

      const originalY = player.y;
      for (let offset = 0.25; offset <= 12.0; offset += 0.25) {
        const candidateY = originalY + offset;
        if (candidateY > WORLD_MAX_Y - player.height) break;
        if (!collidesAt(player.x, candidateY, player.z)) {
          player.y = candidateY;
          verticalVelocity = 0;
          onGround = hasGroundSupport();
          camera.x = player.x;
          camera.y = player.y + 1.62;
          camera.z = player.z;
          return true;
        }
      }

      const surfaceY = Math.min(WORLD_MAX_Y - player.height, heightAt(Math.floor(player.x), Math.floor(player.z)) + 2);
      if (!collidesAt(player.x, surfaceY, player.z)) {
        player.y = surfaceY;
        verticalVelocity = 0;
        onGround = hasGroundSupport();
        camera.x = player.x;
        camera.y = player.y + 1.62;
        camera.z = player.z;
        return true;
      }
      return false;
    }

    function toggleCreativeFlight() {
      if (mode !== 'creative') return;
      const disabling = fly;
      fly = !fly;
      verticalVelocity = 0;
      if (disabling) {
        liftPlayerOutOfBlocks();
        onGround = hasGroundSupport();
      } else {
        onGround = false;
      }
      showMessage(fly ? 'Flight enabled' : 'Flight disabled');
    }

    function placeBlockNow() {
      const selected = inventory[selectedSlot];
      const blockId = selected && selected.id > 0 && selected.count > 0 ? selected.id : 0;
      if (!blockId || !BLOCKS[blockId]) return;
      const selectedDefinition = BLOCKS[blockId];
      // Inventory items are not world blocks. Only solid blocks and explicitly
      // placeable non-solid objects (plants, torches, controls, etc.) may be placed.
      if (!selectedDefinition.solid && !selectedDefinition.placeable && blockId !== 134 && blockId !== 135) {
        if (blockId === 18) showMessage('Sticks are crafting items and cannot be placed');
        return;
      }
      const hit = raycast(MAX_RAY_DISTANCE, blockId === 134);
      if (!hit) return;

      // Empty buckets collect source blocks; flowing water is not collectable.
      if (blockId === 134) {
        if (hit.id !== 64) { showMessage('A bucket can collect a source block'); return; }
        if (!setBlock(hit.x, hit.y, hit.z, AIR, true)) return;
        removeSelectedItem();
        addItem(135, 1);
        playSound('pickup', 64);
        showMessage('Water bucket filled');
        return;
      }

      // Filled buckets place a fresh source on the face being targeted.
      if (blockId === 135) {
        const x = hit.px, y = hit.py, z = hit.pz;
        if (canPlaceBlock && !canPlaceBlock({ x, y, z, hit, liquid: true })) {
          showMessage('Water placement is disabled in this challenge');
          return;
        }
        if (y < WORLD_MIN_Y + 1 || y > WORLD_MAX_Y || getLoadedBlock(x,y,z) !== AIR) return;
        const targetChunk = chunks.get(key2(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
        if (!targetChunk) { showMessage('That area is still loading'); return; }
        if (x + 1 > player.x - player.radius && x < player.x + player.radius &&
            y + 1 > player.y && y < player.y + player.height &&
            z + 1 > player.z - player.radius && z < player.z + player.radius) return;
        if (!setBlock(x,y,z,64,true)) return;
        removeSelectedItem();
        addItem(134,1);
        playSound('place',64);
        showMessage('Water placed');
        return;
      }

      if (getLoadedBlock(hit.x, hit.y, hit.z) !== hit.id) return;
      if (canPlaceBlock && !canPlaceBlock({ x: hit.px, y: hit.py, z: hit.pz, hit })) {
        showMessage('Block placing is disabled in this challenge');
        return;
      }
      const x = hit.px, y = hit.py, z = hit.pz;
      if (y < WORLD_MIN_Y + 1 || y > WORLD_MAX_Y) return;
      const targetChunk = chunks.get(key2(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
      if (!targetChunk) { showMessage('That area is still loading'); return; }
      if (getLoadedBlock(x, y, z) !== 0) return;
      if (blockId === 110) {
        if (x + 1 > player.x - player.radius && x < player.x + player.radius &&
            y + 2 > player.y && y + 1 < player.y + player.height &&
            z + 1 > player.z - player.radius && z < player.z + player.radius) return;
        if (y + 1 > WORLD_MAX_Y || getLoadedBlock(x,y+1,z) !== 0) { showMessage('A door needs two clear blocks of space'); return; }
        if (!setBlock(x,y,z,110,true)) return;
        if (!setBlock(x,y+1,z,131,true)) { setBlock(x,y,z,0,true); return; }
        removeSelectedItem(); playSound('place',110); showMessage('Oak door placed'); return;
      }
      if (x + 1 > player.x - player.radius && x < player.x + player.radius &&
          y + 1 > player.y && y < player.y + player.height &&
          z + 1 > player.z - player.radius && z < player.z + player.radius) return;
      if (!setBlock(x, y, z, blockId, true)) return;
      removeSelectedItem();
      playSound('place', blockId);
      showMessage((BLOCKS[blockId].name || 'Block') + ' placed');
    }
    function requestPlaceBlock() {
      if (paused || inventoryOpen || dead || placeQueued) return;
      if (eatSelectedFood()) return;
      placeRequestHit = raycast(MAX_RAY_DISTANCE);
      if (!placeRequestHit) return;
      // Execute placement in the input handler; don't make clicks/taps wait in a queue.
      placeQueued = false;
      placeDelayRemaining = 0;
      placeBlockNow();
      placeRequestHit = null;
      placeRepeatTimer = PLACE_REPEAT_DELAY;
    }

    function updatePlacement(dt) {
      if (paused || inventoryOpen || dead) {
        placeQueued = false;
        placeRequestHit = null;
        placeDelayRemaining = 0;
        return;
      }

      if (placeQueued) {
        placeDelayRemaining -= dt;
        if (placeDelayRemaining <= 0) {
          placeQueued = false;
          placeRequestHit = null;
          placeBlockNow();
          placeRepeatTimer = PLACE_REPEAT_DELAY;
        }
        return;
      }

      if (placeHeld) {
        placeRepeatTimer -= dt;
        if (placeRepeatTimer <= 0) {
          placeBlockNow();
          placeRepeatTimer = PLACE_REPEAT_DELAY;
        }
      }
    }

    function selectSlot(index) {
      const previousSlot = selectedSlot;
      selectedSlot = mod(index, 9);
      updateUI();
      if (selectedSlot !== previousSlot) {
        const selected = inventory[selectedSlot];
        const selectedName = selected && selected.id && BLOCKS[selected.id]
          ? BLOCKS[selected.id].name
          : 'Empty slot';
        showMessage('Selected: ' + selectedName);
      }
    }

    function returnAllCraftingItems() {
      const totals = new Map();
      for (const slot of craftingGrid) {
        if (slot.id && slot.count > 0) {
          totals.set(slot.id, (totals.get(slot.id) || 0) + slot.count);
        }
      }
      for (const [id, count] of totals) {
        if (mode !== 'creative' && !canFitOutput(id, count)) {
          showMessage('Inventory full — remove some items before closing');
          return false;
        }
      }
      for (const slot of craftingGrid) {
        if (slot.id && slot.count > 0 && mode !== 'creative') {
          addItem(slot.id, slot.count);
        }
        slot.id = 0;
        slot.count = 0;
      }
      return true;
    }

    function toggleInventory(force, station) {
      const nextOpen = typeof force === 'boolean' ? force : !inventoryOpen;

      if (nextOpen && !inventoryOpen) {
        const targeted = station === 'table' ? null : station === 'furnace' ? null : raycast(5);
        craftingTableOpen = station === 'table' || (!!targeted && targeted.id === 17);
        furnaceOpen = station === 'furnace' || (!!targeted && targeted.id === 34);
        // openFurnace() has already selected the real world coordinate. Only
        // auto-select here for the normal E-key interaction path.
        if (furnaceOpen && targeted && targeted.id === 34) activateFurnace(targeted);
        const visibleSlots = craftingTableOpen ? [0,1,2,3,4,5,6,7,8] : [0,1,3,4];
        if (!visibleSlots.includes(selectedCraftSlot)) selectedCraftSlot = visibleSlots[0];
        if (craftingTableOpen || furnaceOpen) setInventoryTab('inventory');
        else setInventoryTab(mode === 'creative' ? 'creative' : 'inventory');
      } else if (!nextOpen && inventoryOpen) {
        // Closing a crafting screen returns unused ingredients to the inventory.
        if (!returnAllCraftingItems()) return;
        craftingTableOpen = false;
        furnaceOpen = false;
      }

      inventoryOpen = nextOpen;
      if (inventoryPanel) inventoryPanel.style.display = inventoryOpen ? 'flex' : 'none';
      const invScreen = uiRoot && uiRoot.querySelector('#pc-inventory-screen');
      const creativeScreen = uiRoot && uiRoot.querySelector('#pc-creative-screen');
      if (inventoryPanel) inventoryPanel.classList.toggle('pc-furnace-mode', furnaceOpen);
      if (invScreen) invScreen.style.display = inventoryOpen && inventoryTab === 'inventory' ? 'grid' : 'none';
      if (creativeScreen) creativeScreen.style.display = inventoryOpen && !furnaceOpen && inventoryTab === 'creative' ? 'flex' : 'none';
      if (furnacePanel) furnacePanel.style.display = inventoryOpen && furnaceOpen ? 'flex' : 'none';
      if (inventoryOpen && document.pointerLockElement === canvas) document.exitPointerLock();
      if (inventoryOpen) {
        placeQueued = false;
        placeDelayRemaining = 0;
        placeHeld = false;
        if (furnaceOpen) { refreshFurnaceUI(); showMessage('Furnace · smelting'); }
        else { populateRecipes(); if (inventoryTab === 'creative') populateCreativeCatalog(); if (craftingTableOpen) showMessage('Crafting Table · 3×3 crafting'); }
        const title = uiRoot && uiRoot.querySelector('#pc-inventory-title');
        if (title) title.textContent = furnaceOpen ? 'FURNACE' : craftingTableOpen ? 'CRAFTING TABLE' : inventoryTab === 'creative' ? 'CREATIVE INVENTORY' : 'PLAYER INVENTORY';
      }
      updateUI();
    }

    function openCraftingTable() {
      const hit = raycast(5);
      if (!hit || hit.id !== 17) { showMessage('Look at a Crafting Table first'); return false; }
      toggleInventory(true, 'table');
      return true;
    }
    function openFurnace() {
      const hit = raycast(5);
      if (!hit || hit.id !== 34) { showMessage('Look at a Furnace first'); return false; }
      activateFurnace(hit);
      toggleInventory(true, 'furnace');
      return true;
    }

    function setPaused(value) {
      paused = !!value;
      keys.clear();
      activeActionPointers.clear();
      activeActionCounts.clear();
      stopBreaking();
      placeHeld = false;
      placeQueued = false;
      placeRequestHit = null;
      placeDelayRemaining = 0;
      if (paused && document.pointerLockElement === canvas) document.exitPointerLock();
    }

    function showMessage(message) {
      if (!messageElement) return;
      messageElement.textContent = message;
      messageElement.classList.add('visible');
      clearTimeout(showMessage.timer);
      showMessage.timer = setTimeout(() => messageElement && messageElement.classList.remove('visible'), 1300);
    }

    function resolveSlotRef(ref) {
      if (!ref) return null;
      if (ref.type === 'inventory') return inventory[ref.index] || null;
      if (ref.type === 'craft') return craftingGrid[ref.index] || null;
      if (ref.type === 'armor') return equippedArmor[ref.slot] || null;
      if (ref.type === 'furnace') return furnaceState[ref.slot] || null;
      return null;
    }
    function setSlotRef(ref, slot) {
      if (!ref) return;
      if (ref.type === 'inventory') inventory[ref.index] = slot;
      else if (ref.type === 'craft') craftingGrid[ref.index] = slot;
      else if (ref.type === 'armor') equippedArmor[ref.slot] = slot;
      else if (ref.type === 'furnace') furnaceState[ref.slot] = slot;
    }
    function slotAccepts(ref, slot) {
      if (!ref || !slot || !slot.id) return false;
      if (ref.type === 'armor') return armorSlotForItem(slot.id) === ref.slot;
      if (ref.type === 'furnace') {
        if (ref.slot === 'input') return !!SMELT_RECIPES[slot.id];
        if (ref.slot === 'fuel') return fuelSeconds(slot.id) > 0;
        return false;
      }
      return ref.type === 'inventory' || ref.type === 'craft';
    }
    function handleSlotDrop(sourceRef, targetRef) {
      if (!sourceRef || !targetRef) return;
      if (sourceRef.type === 'creative') {
        if (targetRef.type === 'inventory') { addCreativeItem(sourceRef.id, targetRef.index); return; }
        if (targetRef.type === 'armor' && armorSlotForItem(sourceRef.id) === targetRef.slot) {
          const old = equippedArmor[targetRef.slot];
          equippedArmor[targetRef.slot] = { id: sourceRef.id, count: 1 };
          if (old.id) addCreativeItem(old.id);
          updateUI(); scheduleSave();
        }
        return;
      }
      if (sourceRef.type === 'craft-output') {
        if (targetRef.type === 'inventory') craftFromGrid(targetRef.index);
        return;
      }
      if (sourceRef.type === 'furnace' && sourceRef.slot === 'output') {
        if (targetRef.type !== 'inventory') return;
        const out = furnaceState.output;
        if (!out.id || !canFitOutput(out.id, out.count)) return;
        const target = inventory[targetRef.index];
        if (target.id && target.id !== out.id) return;
        const capacity = itemMaxStack(out.id) - target.count;
        const moved = Math.min(capacity, out.count);
        target.id = out.id; target.count += moved; out.count -= moved;
        if (out.count <= 0) furnaceState.output = { id: 0, count: 0 };
        updateUI(); refreshFurnaceUI(); scheduleSave(); return;
      }
      const source = resolveSlotRef(sourceRef);
      const target = resolveSlotRef(targetRef);
      if (!source || !target || !source.id || source.count <= 0) return;
      if (sourceRef.type === targetRef.type && sourceRef.index === targetRef.index && sourceRef.slot === targetRef.slot) return;
      if (!slotAccepts(targetRef, source)) { showMessage('That item does not fit in this slot'); return; }
      if (targetRef.type === 'furnace' && targetRef.slot === 'output') return;
      if (target.id && target.id !== source.id && !slotAccepts(sourceRef, target)) { showMessage('The items cannot be swapped'); return; }
      const sourceCopy = { id: source.id, count: source.count };
      const targetCopy = { id: target.id, count: target.count };
      if (target.id === source.id && targetRef.type !== 'armor' && targetRef.type !== 'furnace') {
        const moved = Math.min(itemMaxStack(target.id) - target.count, source.count);
        if (moved <= 0) return;
        target.count += moved; source.count -= moved;
        if (source.count <= 0) { source.id = 0; source.count = 0; }
      } else {
        setSlotRef(targetRef, sourceCopy);
        setSlotRef(sourceRef, targetCopy);
      }
      updateUI();
      if (inventoryOpen) populateRecipes();
      if (furnaceOpen) refreshFurnaceUI();
      scheduleSave();
    }
    function enableSlotDrag(element, ref) {
      element.draggable = true;
      element.addEventListener('dragstart', event => {
        try { event.dataTransfer.setData('application/x-picocraft-slot', JSON.stringify(ref)); event.dataTransfer.effectAllowed = 'move'; } catch (_) {}
        element.classList.add('dragging');
      });
      element.addEventListener('dragend', () => element.classList.remove('dragging'));
      element.addEventListener('dragover', event => { event.preventDefault(); element.classList.add('drag-over'); });
      element.addEventListener('dragleave', () => element.classList.remove('drag-over'));
      element.addEventListener('drop', event => {
        event.preventDefault(); element.classList.remove('drag-over');
        let sourceRef = null;
        try { sourceRef = JSON.parse(event.dataTransfer.getData('application/x-picocraft-slot')); } catch (_) {}
        if (sourceRef) handleSlotDrop(sourceRef, ref);
      });
    }
    function equipArmorFromInventory(index) {
      const item = inventory[index];
      const slotName = armorSlotForItem(item.id);
      if (!slotName) return false;
      const old = equippedArmor[slotName];
      equippedArmor[slotName] = { id: item.id, count: 1 };
      item.count--;
      if (item.count <= 0) inventory[index] = { id: 0, count: 0 };
      if (old.id) { if (mode === 'creative') addCreativeItem(old.id); else addItem(old.id, 1); }
      showMessage('Equipped ' + BLOCKS[equippedArmor[slotName].id].name);
      updateUI(); scheduleSave();
      return true;
    }
    function unequipArmor(slotName) {
      const slot = equippedArmor[slotName];
      if (!slot || !slot.id) return;
      if (!canFitOutput(slot.id, 1)) { showMessage('Make room in your inventory first'); return; }
      if (mode === 'creative') addCreativeItem(slot.id); else addItem(slot.id, 1);
      equippedArmor[slotName] = { id: 0, count: 0 };
      updateUI(); scheduleSave();
    }
    function finishInventoryMove(message) {
      updateUI();
      if (inventoryOpen && !furnaceOpen) populateRecipes();
      if (furnaceOpen) refreshFurnaceUI();
      scheduleSave();
      if (message) showMessage(message);
    }

    // Shift-click quickly moves a whole stack between the hotbar and backpack.
    // Matching stacks are topped up first, then empty slots are used.
    function quickMoveInventorySlot(index) {
      if (!inventoryOpen || !Number.isInteger(index) || index < 0 || index >= inventory.length) return false;
      const source = inventory[index];
      if (!source || !source.id || source.count <= 0) return false;
      const targetStart = index < 9 ? 9 : 0;
      const targetEnd = index < 9 ? 36 : 9;
      const maxStack = itemMaxStack(source.id);
      let remaining = source.count;

      for (let pass = 0; pass < 2 && remaining > 0; pass++) {
        for (let targetIndex = targetStart; targetIndex < targetEnd && remaining > 0; targetIndex++) {
          const target = inventory[targetIndex];
          const canMerge = pass === 0
            ? target.id === source.id && target.count < maxStack
            : (!target.id || target.count <= 0);
          if (!canMerge) continue;
          const available = pass === 0 ? maxStack - target.count : maxStack;
          const moved = Math.min(available, remaining);
          if (moved <= 0) continue;
          if (!target.id) inventory[targetIndex] = { id: source.id, count: moved };
          else target.count += moved;
          remaining -= moved;
        }
      }

      const moved = source.count - remaining;
      if (moved <= 0) {
        showMessage(index < 9 ? 'Backpack is full' : 'Hotbar is full');
        return false;
      }
      source.count = remaining;
      if (remaining <= 0) inventory[index] = { id: 0, count: 0 };
      finishInventoryMove(moved + ' ' + BLOCKS[source.id].name + (moved === 1 ? ' moved' : ' moved') + (index < 9 ? ' to backpack' : ' to hotbar'));
      return true;
    }

    // Right-click splits half a stack into the first empty slot on the other
    // side of the inventory. It never silently discards an overflow amount.
    function splitInventoryStack(index) {
      if (!inventoryOpen || !Number.isInteger(index) || index < 0 || index >= inventory.length) return false;
      const source = inventory[index];
      if (!source || !source.id || source.count < 2 || itemMaxStack(source.id) < 2) {
        showMessage('Need at least two stackable items to split');
        return false;
      }
      const targetStart = index < 9 ? 9 : 0;
      const targetEnd = index < 9 ? 36 : 9;
      let targetIndex = -1;
      for (let i = targetStart; i < targetEnd; i++) {
        if (!inventory[i].id || inventory[i].count <= 0) { targetIndex = i; break; }
      }
      if (targetIndex < 0) {
        showMessage(index < 9 ? 'No empty backpack slot' : 'No empty hotbar slot');
        return false;
      }
      const moved = Math.floor(source.count / 2);
      if (moved < 1) return false;
      inventory[targetIndex] = { id: source.id, count: moved };
      source.count -= moved;
      finishInventoryMove('Split ' + BLOCKS[source.id].name + ' stack');
      return true;
    }

    function sortInventory() {
      // Keep the player's chosen hotbar arrangement intact; only tidy the backpack.
      const nonEmpty = inventory.slice(9).filter(slot => slot.id && slot.count > 0).map(slot => ({ ...slot }));
      nonEmpty.sort((a, b) => a.id - b.id || b.count - a.count);
      for (let i = 9; i < inventory.length; i++) inventory[i] = nonEmpty[i - 9] || { id: 0, count: 0 };
      finishInventoryMove('Backpack sorted · hotbar unchanged');
    }

    function addUI() {
      const parent = canvas.parentElement || document.body;
      const style = global.getComputedStyle ? global.getComputedStyle(parent) : null;
      if (style && style.position === 'static') parent.style.position = 'relative';

      uiRoot = document.createElement('div');
      uiRoot.id = 'pc-engine-ui';
      uiRoot.className = 'pc-engine-ui';
      uiRoot.innerHTML = `
        <div id="pc-status" class="pc-status"><span class="pc-health">♥ 20</span><span class="pc-hunger">● 20</span><span class="pc-armor-status">◆ 0</span><span class="pc-biome">Plains</span><span class="pc-time">☀ 12:00</span><span class="pc-coords">0, 0, 0</span></div>
        <section id="pc-journey" class="pc-journey" aria-label="Frontier Journal">
          <div class="pc-journey-head"><strong>FRONTIER JOURNAL</strong><span id="pc-journey-rank">Rank 1</span></div>
          <div id="pc-journey-list"></div>
          <div class="pc-journey-foot">Press R or Use near a villager to trade. Progress saves with this world.</div>
        </section>
        <div id="pc-crosshair" class="pc-crosshair" aria-hidden="true"><span class="pc-crosshair-arm pc-crosshair-top"></span><span class="pc-crosshair-arm pc-crosshair-right"></span><span class="pc-crosshair-arm pc-crosshair-bottom"></span><span class="pc-crosshair-arm pc-crosshair-left"></span><span class="pc-crosshair-dot"></span></div>
        <div id="pc-message" class="pc-message"></div>
        <div id="pc-death-overlay" hidden style="position:absolute;inset:0;z-index:100;display:none;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;background:rgba(3,7,5,.78);backdrop-filter:blur(8px);pointer-events:auto">
          <section style="width:min(420px,100%);padding:28px 24px;text-align:center;border:1px solid rgba(255,255,255,.2);border-radius:16px;background:linear-gradient(160deg,#202a25,#101713);box-shadow:0 20px 70px #000b;color:#fff">
            <div style="font-size:11px;letter-spacing:3px;color:#a8d58a;font-weight:900">PICOCRAFT</div>
            <h2 style="font-size:32px;margin:12px 0 6px">You died</h2>
            <p style="margin:0 0 22px;color:#c5d0c4">You fell into the void. Your inventory is still with you.</p>
            <button type="button" id="pc-respawn-button" style="width:100%;padding:13px 18px;border:0;border-radius:9px;background:linear-gradient(135deg,#9bd66b,#5b9c42);color:#14200f;font-weight:900;font-size:15px;cursor:pointer">RESPAWN</button>
          </section>
        </div>
        <div id="pc-hotbar" class="pc-hotbar"></div>
        <div id="pc-inventory" class="pc-inventory" style="display:none">
          <div class="pc-inventory-head"><strong id="pc-inventory-title">INVENTORY</strong><button type="button" id="pc-close-inventory">×</button></div>
          <div class="pc-tabs"><button type="button" data-pc-tab="inventory">Inventory</button><button type="button" data-pc-tab="creative">Creative Items</button><button type="button" data-pc-tab="sort" id="pc-sort-items">Sort</button></div>
          <div id="pc-inventory-screen" class="pc-inventory-screen">
            <div class="pc-player-panel"><div class="pc-player-title">PLAYER · G TO SWAP OFFHAND</div><div class="pc-equipment-slot pc-offhand-slot" id="pc-offhand-slot" title="Offhand · press G to swap">OFF</div><div class="pc-player-doll"><span>●</span><i></i><b></b></div><div class="pc-armor-slots">
              <div class="pc-equipment-slot" data-armor-slot="head" title="Helmet">⌑</div>
              <div class="pc-equipment-slot" data-armor-slot="chest" title="Chestplate">▣</div>
              <div class="pc-equipment-slot" data-armor-slot="legs" title="Leggings">Ⅱ</div>
              <div class="pc-equipment-slot" data-armor-slot="feet" title="Boots">⌟</div>
            </div><div class="pc-armor-stat" id="pc-armor-stat">Armor 0 / 7</div></div>
            <div class="pc-inventory-work"><div id="pc-recipes" class="pc-recipes"></div><div class="pc-inventory-label">INVENTORY</div><div id="pc-inventory-grid" class="pc-inventory-grid"></div><div class="pc-hotbar-label">HOTBAR · 1–9</div></div>
          </div>
          <div id="pc-creative-screen" class="pc-creative-screen" style="display:none">
            <div class="pc-creative-toolbar"><input id="pc-creative-search" type="search" placeholder="Search blocks and items…" autocomplete="off"></div>
            <div class="pc-creative-categories"><button data-category="all" class="active">All</button><button data-category="blocks">Blocks</button><button data-category="nature">Nature</button><button data-category="ores">Ores</button><button data-category="tools">Tools</button><button data-category="food">Food</button><button data-category="gear">Gear</button></div>
            <div class="pc-creative-hint">Click an item to add a stack. Drag it to a hotbar or inventory slot.</div>
            <div id="pc-creative-grid" class="pc-creative-grid"></div>
          </div>
          <div id="pc-furnace-panel" class="pc-furnace-panel" style="display:none">
            <div class="pc-furnace-title">FURNACE</div><div class="pc-furnace-work">
              <div class="pc-furnace-input-wrap"><span>INPUT</span><button class="pc-furnace-slot" data-furnace-slot="input"></button><span>FUEL</span><button class="pc-furnace-slot" data-furnace-slot="fuel"></button></div>
              <div class="pc-furnace-meter"><div class="pc-furnace-burn"><div class="pc-furnace-burn-fill"></div></div><div class="pc-furnace-arrow"><div class="pc-furnace-cook-fill"></div></div></div>
              <div class="pc-furnace-output-wrap"><span>RESULT</span><button class="pc-furnace-slot pc-furnace-result" data-furnace-slot="output"></button></div>
            </div><p class="pc-furnace-note">Ores and raw food cook here. Coal, logs, planks and sticks work as fuel.</p>
          </div>
        </div>
        <div class="pc-breakbar" id="pc-breakbar"><div id="pc-breakbar-fill"></div></div>
        <div id="pc-touch-controls" class="pc-touch-controls" style="display:none">
          <div class="pc-joystick" aria-label="Movement joystick"><div class="pc-joystick-knob"></div></div>
          <div class="pc-touch-actions">
            <button type="button" data-action="jump" aria-label="Jump">Jump</button>
            <button type="button" data-action="sprint" aria-label="Sprint">Run</button>
            <button type="button" data-action="break" aria-label="Break block">Mine</button>
            <button type="button" data-action="place" aria-label="Place block">Place</button>
            <button type="button" data-action="interact" aria-label="Interact with door or block">Use</button>
            <button type="button" data-action="sneak" aria-label="Sneak">Sneak</button>
            <button type="button" data-action="inventory" aria-label="Open inventory">Bag</button>
            <button type="button" data-action="drop" aria-label="Drop selected item">Drop</button>
            <button type="button" data-action="attack" aria-label="Attack player" style="display:none">Hit</button>
            <button type="button" data-action="fly" aria-label="Toggle flight" style="display:none">Fly</button>
          </div>
        </div>
        <section id="pc-debug-overlay" class="pc-debug-overlay" hidden>
          <div class="pc-debug-head"><strong>PICOCRAFT DIAGNOSTICS</strong><button type="button" id="pc-debug-close" aria-label="Close diagnostics">×</button></div>
          <pre id="pc-debug-data">Waiting for diagnostics…</pre>
          <div class="pc-debug-actions"><button type="button" id="pc-debug-run">Run checks</button><span id="pc-debug-results">Not run</span></div>
        </section>`;
      parent.appendChild(uiRoot);
      hotbarElement = uiRoot.querySelector('#pc-hotbar');
      inventoryPanel = uiRoot.querySelector('#pc-inventory');
      inventoryGrid = uiRoot.querySelector('#pc-inventory-grid');
      inventoryElement = inventoryGrid;
      recipeElement = uiRoot.querySelector('#pc-recipes');
      creativeGrid = uiRoot.querySelector('#pc-creative-grid');
      furnacePanel = uiRoot.querySelector('#pc-furnace-panel');
      statusElement = uiRoot.querySelector('#pc-status');
      journeyPanelElement = uiRoot.querySelector('#pc-journey');
      biomeElement = uiRoot.querySelector('.pc-biome');
      messageElement = uiRoot.querySelector('#pc-message');
      deadOverlayElement = uiRoot.querySelector('#pc-death-overlay');
      const respawnButton = uiRoot.querySelector('#pc-respawn-button');
      if (respawnButton) listen(respawnButton, 'click', respawn);
      crosshairElement = uiRoot.querySelector('#pc-crosshair');
      touchControls = uiRoot.querySelector('#pc-touch-controls');
      applyHudPosition(hudPosition);
      if (statusElement) {
        statusElement.title = 'Drag to move the status HUD';
        listen(statusElement, 'pointerdown', event => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          const rect = statusElement.getBoundingClientRect();
          hudDragPointer = {
            id:event.pointerId,
            offsetX:event.clientX - rect.left,
            offsetY:event.clientY - rect.top
          };
          statusElement.classList.add('pc-hud-dragging');
          try { statusElement.setPointerCapture(event.pointerId); } catch (_) {}
          event.preventDefault();
        });
        listen(statusElement, 'pointermove', event => {
          if (!hudDragPointer || event.pointerId !== hudDragPointer.id || !uiRoot) return;
          const bounds = uiRoot.getBoundingClientRect();
          const maxLeft = Math.max(8, bounds.width - statusElement.offsetWidth - 8);
          const maxTop = Math.max(8, bounds.height - statusElement.offsetHeight - 92);
          const left = clamp(event.clientX - bounds.left - hudDragPointer.offsetX, 8, maxLeft);
          const top = clamp(event.clientY - bounds.top - hudDragPointer.offsetY, 8, maxTop);
          hudDragPosition = {
            x:maxLeft > 8 ? (left - 8) / (maxLeft - 8) : 0,
            y:maxTop > 8 ? (top - 8) / (maxTop - 8) : 0
          };
          applyHudPosition();
          event.preventDefault();
        });
        const finishHudDrag = event => {
          if (!hudDragPointer || event.pointerId !== hudDragPointer.id) return;
          const pointerId = hudDragPointer.id;
          hudDragPointer = null;
          statusElement.classList.remove('pc-hud-dragging');
          try {
            if (statusElement.hasPointerCapture(pointerId)) statusElement.releasePointerCapture(pointerId);
          } catch (_) {}
          saveHudDragPosition();
        };
        listen(statusElement, 'pointerup', finishHudDrag);
        listen(statusElement, 'pointercancel', finishHudDrag);
        listen(global, 'resize', () => {
          if (hudDragPosition) applyHudPosition();
        });
      }
      joystick = uiRoot.querySelector('.pc-joystick');
      debugOverlayElement = uiRoot.querySelector('#pc-debug-overlay');
      refreshJourneyUI();

      const styleElement = document.createElement('style');
      styleElement.id = 'pc-engine-default-style';
      styleElement.textContent = `
        .pc-engine-ui{position:absolute;inset:0;z-index:15;pointer-events:none;font-family:Arial,sans-serif;color:#fff;text-shadow:0 2px 3px #000;}
        .pc-debug-overlay{position:absolute;top:56px;right:10px;z-index:95;width:min(360px,calc(100vw - 20px));max-height:54vh;overflow:auto;padding:10px;background:#07110fee;border:1px solid #a6c59b;border-radius:9px;box-shadow:0 8px 30px #000b;pointer-events:auto;text-shadow:none;color:#e8f4e4;font:11px/1.5 ui-monospace,monospace;}
        .pc-debug-overlay[hidden]{display:none!important}.pc-debug-head{display:flex;align-items:center;justify-content:space-between;font:800 11px Arial,sans-serif;letter-spacing:1px;}
        .pc-debug-head button{width:26px;height:26px;border:1px solid #78906f;border-radius:5px;background:#243a2a;color:white;font-size:18px;}
        .pc-debug-overlay pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:9px 0;font:inherit;color:#cfe0ca;}
        .pc-debug-actions{display:flex;align-items:center;gap:10px}.pc-debug-actions button{padding:7px 10px;border:1px solid #83c957;border-radius:5px;background:#29452d;color:white;font-weight:700;font-size:11px;}
        .pc-status{position:absolute;top:14px;right:14px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box;padding:9px 13px;background:#101b16e8;border:1px solid #ffffff32;border-radius:9px;font-size:14px;font-weight:800;line-height:1.35;box-shadow:0 4px 18px #0008;white-space:normal;overflow-wrap:anywhere;backdrop-filter:blur(8px);pointer-events:auto;touch-action:none;user-select:none;cursor:grab;transition:top .16s ease,left .16s ease,right .16s ease,bottom .16s ease,transform .16s ease;will-change:top,left;}
        .pc-status.pc-hud-dragging{cursor:grabbing;transition:none!important;}
        .pc-journey{position:absolute;top:62px;left:max(12px,env(safe-area-inset-left));width:min(238px,calc(100vw - 28px));max-height:38vh;overflow:auto;padding:9px 10px 8px;background:rgba(11,24,17,.88);border:1px solid rgba(198,231,182,.34);border-radius:9px;box-shadow:0 5px 18px #0007;pointer-events:none;text-shadow:0 1px 2px #000;}
        .pc-journey[hidden]{display:none!important}.pc-journey-head{display:flex;justify-content:space-between;align-items:center;font-size:10px;letter-spacing:1px;color:#d9edcf;margin-bottom:6px}.pc-journey-head span{color:#f3d48b;font-size:10px;letter-spacing:0}
        .pc-journey-row{margin:5px 0 7px}.pc-journey-row-top{display:flex;justify-content:space-between;gap:8px;font-size:10px;font-weight:700;color:#fff}.pc-journey-row-top small{font-size:9px;color:#d4decf;font-weight:500;white-space:nowrap}.pc-journey-bar{height:4px;margin-top:3px;background:#ffffff24;border-radius:5px;overflow:hidden}.pc-journey-fill{height:100%;background:linear-gradient(90deg,#84b95f,#d5ce73);border-radius:5px}.pc-journey-foot{font-size:9px;color:#b9c9b2;opacity:.88;margin-top:4px;line-height:1.35}
        .pc-hud-hidden #pc-status,.pc-hud-hidden #pc-hotbar,.pc-hud-hidden #pc-vitals,.pc-hud-hidden #pc-crosshair,.pc-hud-hidden #pc-breakbar{opacity:0!important;pointer-events:none!important;transition:opacity .15s ease;}

        .pc-health{color:#ff7777}.pc-hunger{color:#ffc86b}.pc-biome{color:#b8e1b1}.pc-time{color:#ffe8a6}.pc-coords{color:#d9e8d9;opacity:.9}.pc-armor-status{color:#c7d9ef}
        #pc-engine-ui #pc-crosshair{position:absolute!important;left:50%!important;top:50%!important;width:22px!important;height:22px!important;display:block!important;transform:translate(-50%,-50%)!important;pointer-events:none;opacity:.98;filter:drop-shadow(0 1px 2px #000b);}
        #pc-engine-ui #pc-crosshair .pc-crosshair-arm{position:absolute;display:block;border-radius:1px;background:#f2ffe9;box-shadow:0 0 0 1px #17251a88;}
        #pc-engine-ui #pc-crosshair .pc-crosshair-top{left:50%;top:0;width:2px;height:5px;transform:translateX(-50%);}
        #pc-engine-ui #pc-crosshair .pc-crosshair-right{right:0;top:50%;width:5px;height:2px;transform:translateY(-50%);}
        #pc-engine-ui #pc-crosshair .pc-crosshair-bottom{left:50%;bottom:0;width:2px;height:5px;transform:translateX(-50%);}
        #pc-engine-ui #pc-crosshair .pc-crosshair-left{left:0;top:50%;width:5px;height:2px;transform:translateY(-50%);}
        #pc-engine-ui #pc-crosshair .pc-crosshair-dot{position:absolute;left:50%;top:50%;width:3px;height:3px;transform:translate(-50%,-50%);border-radius:50%;background:#c9f49d;box-shadow:0 0 0 1px #101a12;}
        .pc-message{position:absolute;left:50%;top:63%;transform:translate(-50%,-50%);padding:7px 12px;background:#101b16e8;border-radius:7px;font-size:13px;opacity:0;transition:opacity .15s;}.pc-message.visible{opacity:1}
        .pc-hotbar{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:4px;pointer-events:auto;}
        .pc-slot{width:43px;height:43px;display:flex;align-items:center;justify-content:center;position:relative;background:#17231de8;border:2px solid #9aab9a88;border-radius:5px;box-sizing:border-box;cursor:pointer;color:white;font-size:10px;}
        .pc-slot.selected{border:2px solid #fff;box-shadow:0 0 0 2px #202b22,0 0 12px #ffffff55;}
        .pc-slot .pc-item-icon{width:30px;height:30px;}.pc-slot .pc-slot-count{position:absolute;right:3px;bottom:1px;font-size:11px;font-weight:bold;color:#fff;text-shadow:1px 1px #000;}
        .pc-item-icon{display:inline-block;width:26px;height:26px;background-size:contain;background-position:center;background-repeat:no-repeat;image-rendering:pixelated;flex:0 0 auto;filter:drop-shadow(1px 1px 1px #0008);}.pc-item-icon.large{width:32px;height:32px;}
        .pc-inventory{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(720px,96vw);max-height:92%;overflow:auto;padding:12px;background:#c6c6c6;border:3px solid #373737;border-top-color:#f2f2f2;border-left-color:#f2f2f2;border-radius:3px;display:none;flex-direction:column;gap:8px;pointer-events:auto;box-shadow:0 12px 40px #000b;text-shadow:none;color:#222;}
        .pc-inventory-head{display:flex;align-items:center;justify-content:space-between;color:#252525;font-size:13px;letter-spacing:1px;padding:1px 2px 5px;border-bottom:1px solid #888;}.pc-inventory-head button{border:2px solid #555;border-top-color:#fff;border-left-color:#fff;background:#b5b5b5;color:#222;font-size:22px;width:32px;height:30px;cursor:pointer;}
        .pc-tabs{display:flex;gap:5px}.pc-tabs button,.pc-creative-categories button{border:2px solid #555;border-top-color:#fff;border-left-color:#fff;background:#bcbcbc;color:#222;padding:5px 10px;font-size:11px;font-weight:bold;cursor:pointer;}.pc-tabs button.active,.pc-creative-categories button.active{background:#6d845f;color:#fff;border-color:#43543b;}
        .pc-inventory-screen{display:grid;grid-template-columns:150px minmax(0,1fr);gap:12px;align-items:start;}.pc-player-panel{min-height:300px;background:#a6a6a6;border:2px solid #7b7b7b;border-top-color:#ededed;border-left-color:#ededed;padding:8px;display:flex;flex-direction:column;align-items:center;gap:10px;}.pc-player-title,.pc-inventory-label,.pc-hotbar-label{font-size:10px;font-weight:bold;color:#282828;letter-spacing:1px;align-self:flex-start;}.pc-player-doll{position:relative;width:80px;height:105px;background:#8f9eaa;border:2px solid #66717a;display:flex;align-items:center;justify-content:center;clip-path:polygon(25% 0,75% 0,75% 15%,98% 20%,90% 60%,76% 58%,76% 100%,24% 100%,24% 58%,10% 60%,2% 20%,25% 15%);}.pc-player-doll span{position:absolute;top:5px;font-size:26px;color:#e1b28e;text-shadow:none;}.pc-player-doll i{position:absolute;top:37px;width:26px;height:45px;background:#526a82;}.pc-player-doll b{position:absolute;top:42px;left:7px;width:66px;height:13px;background:#526a82;}.pc-armor-slots{display:grid;grid-template-columns:repeat(2,42px);gap:6px;}.pc-equipment-slot{width:42px;height:42px;border:2px solid #666;border-top-color:#eee;border-left-color:#eee;background:#777;display:flex;align-items:center;justify-content:center;color:#ddd;font-size:18px;position:relative;cursor:pointer;}.pc-equipment-slot .pc-item-icon{width:31px;height:31px;}.pc-offhand-slot{width:42px;height:42px;display:flex;align-items:center;justify-content:center;border:2px solid #e6d18b;background:#48483f;color:#fff;font-size:9px;font-weight:bold;cursor:pointer}.pc-offhand-slot .pc-item-icon{width:30px;height:30px}.pc-armor-stat{font-size:10px;color:#28364a;font-weight:bold;}
        .pc-inventory-work{display:flex;flex-direction:column;gap:7px;min-width:0;}.pc-inventory-grid{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:4px;}.pc-inventory .pc-slot{width:auto;height:42px;background:#858585;border:2px solid #4a4a4a;border-top-color:#eee;border-left-color:#eee;border-radius:2px;}.pc-inventory .pc-slot .pc-item-icon{width:31px;height:31px;}.pc-inventory .pc-slot.selected{outline:2px solid #e9d376;border:2px solid #f7e8a2;}
        .pc-recipes{display:flex;flex-direction:column;gap:7px;padding:8px;background:#aaaaaa;border:2px solid #777;border-top-color:#eee;border-left-color:#eee;}.pc-craft-heading{display:flex;align-items:center;justify-content:space-between;color:#252525;font-size:12px;letter-spacing:1px;font-weight:bold;}.pc-craft-heading span{font-size:10px;color:#555;letter-spacing:0;}.pc-craft-instruction{font-size:10px;line-height:1.35;color:#444;}.pc-craft-workbench{display:flex;align-items:center;justify-content:center;gap:20px;padding:9px;background:#9c9c9c;border:1px solid #777;}.pc-craft-grid{display:grid;gap:4px;}.pc-craft-grid.two{grid-template-columns:repeat(2,42px);}.pc-craft-grid.three{grid-template-columns:repeat(3,38px);}.pc-craft-slot,.pc-craft-output{position:relative;display:flex;align-items:center;justify-content:center;min-width:0;height:42px;padding:2px;border:2px solid #555;border-top-color:#e6e6e6;border-left-color:#e6e6e6;border-radius:2px;background:#777;color:white;cursor:pointer;text-align:center;}.pc-craft-slot .pc-item-icon,.pc-craft-output .pc-item-icon{width:31px;height:31px;}.pc-craft-grid.three .pc-craft-slot{height:38px;}.pc-craft-slot.selected{outline:2px solid #e4c65e;background:#8d8d8d;}.pc-craft-slot small,.pc-craft-output small,.pc-furnace-slot small{position:absolute;right:2px;bottom:0px;font-size:10px;font-weight:bold;color:white;text-shadow:1px 1px #000;}.pc-craft-plus,.pc-empty-slot{font-size:18px;color:#ddd;}.pc-craft-arrow{font-size:27px;color:#555;text-shadow:none;}.pc-craft-output{width:56px;height:56px;background:#858585;}.pc-craft-output.available{background:#98986b;outline:2px solid #d2c06a;}.pc-craft-output:disabled{opacity:.65;cursor:default;}.pc-craft-result-name{font-size:10px;color:#333;text-align:center;min-height:13px;}.pc-craft-recipe-book{border-top:1px solid #888;padding-top:6px;}.pc-recipe-title{color:#333;font-size:10px;letter-spacing:1px;font-weight:bold;margin-bottom:4px;}.pc-craft-recipe-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;max-height:72px;overflow:auto;}.pc-craft-recipe-row{padding:3px 5px;background:#999;color:#333;font-size:9px;line-height:1.3;}
        .pc-creative-screen{display:none;flex-direction:column;gap:7px;min-height:300px;}.pc-creative-toolbar input{width:100%;box-sizing:border-box;padding:8px;border:2px solid #666;border-top-color:#eee;border-left-color:#eee;background:#eee;color:#222;font-size:12px;}.pc-creative-categories{display:flex;flex-wrap:wrap;gap:4px;}.pc-creative-hint{font-size:10px;color:#424242;}.pc-creative-grid{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:4px;max-height:410px;overflow:auto;padding:2px;}.pc-creative-item{min-width:0;min-height:58px;border:2px solid #4d4d4d;border-top-color:#eee;border-left-color:#eee;background:#858585;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:grab;color:white;font-size:8px;text-align:center;padding:2px;}.pc-creative-item span:last-child{max-width:100%;overflow-wrap:anywhere;line-height:1.05;}.pc-creative-item:active{cursor:grabbing;}.pc-slot.drag-over,.pc-craft-slot.drag-over,.pc-equipment-slot.drag-over,.pc-furnace-slot.drag-over{outline:2px solid #f5d75f;filter:brightness(1.2);}
        .pc-furnace-panel{display:flex;flex-direction:column;gap:12px;padding:14px;background:#aaa;border:2px solid #777;border-top-color:#eee;border-left-color:#eee;min-height:210px;}.pc-inventory.pc-furnace-mode .pc-inventory-screen{grid-template-columns:minmax(0,1fr);}.pc-inventory.pc-furnace-mode .pc-player-panel,.pc-inventory.pc-furnace-mode #pc-recipes{display:none;}.pc-furnace-title{font-weight:bold;font-size:13px;letter-spacing:1px;color:#222;}.pc-furnace-work{display:flex;align-items:center;justify-content:center;gap:22px;}.pc-furnace-input-wrap,.pc-furnace-output-wrap{display:flex;flex-direction:column;align-items:center;gap:5px;font-size:9px;font-weight:bold;color:#333;}.pc-furnace-slot{width:50px;height:50px;background:#777;border:2px solid #555;border-top-color:#eee;border-left-color:#eee;display:flex;align-items:center;justify-content:center;position:relative;cursor:pointer;}.pc-furnace-slot .pc-item-icon{width:36px;height:36px;}.pc-furnace-meter{display:flex;align-items:center;gap:8px;}.pc-furnace-burn{width:12px;height:42px;border:1px solid #555;background:#555;display:flex;align-items:flex-end;}.pc-furnace-burn-fill{width:100%;height:0;background:#ef892e;}.pc-furnace-arrow{width:55px;height:13px;border:1px solid #555;background:#777;position:relative;overflow:hidden;}.pc-furnace-cook-fill{height:100%;width:0;background:#d9d5a3;}.pc-furnace-note{font-size:10px;color:#333;margin:0;text-align:center;}
        .pc-breakbar{position:absolute;left:50%;top:calc(50% + 23px);transform:translateX(-50%);width:100px;height:6px;background:#1119;border:1px solid #fff8;border-radius:9px;overflow:hidden;opacity:0;}.pc-breakbar.active{opacity:1;}#pc-breakbar-fill{width:0;height:100%;background:#e7eadc;transition:width .04s linear;}
        .pc-touch-controls{position:absolute;inset:0;pointer-events:none;touch-action:none;}.pc-joystick{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:max(18px,env(safe-area-inset-bottom));width:116px;height:116px;border-radius:50%;background:#0b171b88;border:2px solid #ffffff8a;box-shadow:inset 0 0 0 8px #ffffff0c,0 6px 20px #0005;pointer-events:auto;touch-action:none;}.pc-joystick-knob{position:absolute;left:35px;top:35px;width:42px;height:42px;border-radius:50%;background:linear-gradient(145deg,#ffffffd8,#bcd4d2aa);border:1px solid #fff;box-shadow:0 2px 8px #0005;}.pc-touch-actions{position:absolute;right:max(12px,env(safe-area-inset-right));bottom:max(17px,env(safe-area-inset-bottom));display:grid;grid-template-columns:repeat(3,minmax(48px,58px));gap:6px;pointer-events:auto;}.pc-touch-actions button{min-width:48px;height:46px;padding:0 4px;border:1px solid #ffffffa6;border-radius:13px;background:linear-gradient(145deg,#243d3beF,#101b20ee);box-shadow:0 4px 12px #0005,inset 0 1px #ffffff2a;color:white;font-weight:800;font-size:10px;letter-spacing:.2px;touch-action:none;user-select:none;-webkit-user-select:none;}.pc-touch-actions button:active{transform:scale(.94);background:#4f7b69;}.pc-touch-actions button[data-action=break]{background:linear-gradient(145deg,#9a493d,#542821);}.pc-touch-actions button[data-action=jump]{background:linear-gradient(145deg,#3b805c,#204834);}.pc-touch-actions button[data-action=sprint]{background:linear-gradient(145deg,#4c7395,#27435d);}.pc-touch-actions button.pc-sprinting{background:linear-gradient(145deg,#5b974d,#2d5a35);border-color:#d6f5ad;box-shadow:0 0 0 2px #8fca5c44,0 4px 12px #0005,inset 0 1px #ffffff45;}
        @media(max-width:650px){.pc-status{font-size:10px;gap:5px 8px;padding:7px 9px;max-width:calc(100vw - 16px)}.pc-crosshair{width:22px;height:22px}.pc-crosshair-arm{width:5px;height:2px}.pc-hotbar{bottom:8px;gap:2px;transform:translateX(-50%) scale(.88)}.pc-slot{width:36px;height:38px}.pc-touch-controls{display:block}.pc-inventory{width:96vw;padding:7px;max-height:88%;}.pc-inventory-screen{grid-template-columns:84px minmax(0,1fr);gap:6px;}.pc-player-panel{min-height:220px;padding:4px;gap:6px;}.pc-player-doll{width:62px;height:80px;}.pc-armor-slots{grid-template-columns:repeat(2,34px);gap:3px;}.pc-equipment-slot{width:34px;height:34px;}.pc-inventory-grid{gap:2px;}.pc-inventory .pc-slot{height:34px;}.pc-inventory .pc-slot .pc-item-icon{width:25px;height:25px;}.pc-craft-workbench{gap:8px;padding:5px;}.pc-craft-grid.two{grid-template-columns:repeat(2,34px);}.pc-craft-grid.three{grid-template-columns:repeat(3,31px);}.pc-craft-slot,.pc-craft-grid.three .pc-craft-slot{height:34px;}.pc-craft-slot .pc-item-icon,.pc-craft-output .pc-item-icon{width:25px;height:25px;}.pc-craft-output{width:46px;height:48px;}.pc-creative-grid{grid-template-columns:repeat(6,minmax(0,1fr));max-height:300px;}.pc-creative-item{min-height:52px;}.pc-creative-item .pc-item-icon{width:27px;height:27px;}.pc-craft-recipe-list{grid-template-columns:1fr 1fr;max-height:58px;}.pc-furnace-work{gap:10px;}}
      `;
      parent.appendChild(styleElement);
      applyHudPosition();
      uiRoot.querySelector('#pc-debug-close').addEventListener('click', () => setDiagnosticsVisible(false));
      uiRoot.querySelector('#pc-debug-run').addEventListener('click', () => {
        const results = runLocalDiagnostics();
        const passed = results.filter(result => result.ok).length;
        const target = uiRoot.querySelector('#pc-debug-results');
        target.textContent = passed + '/' + results.length + ' checks passed';
        target.title = results.map(result => (result.ok ? 'PASS ' : 'FAIL ') + result.name + (result.detail ? ': ' + result.detail : '')).join('\n');
        updateDebugOverlay(true);
      });

      for (let i = 0; i < 9; i++) {
        const slot = document.createElement('div');
        slot.className = 'pc-slot';
        slot.dataset.slot = String(i);
        slot.title = 'Hotbar slot ' + (i + 1);
        slot.addEventListener('click', event => {
          if (inventoryOpen && event.shiftKey) { event.preventDefault(); quickMoveInventorySlot(i); return; }
          selectSlot(i);
        });
        slot.addEventListener('contextmenu', event => {
          if (!inventoryOpen) return;
          event.preventDefault();
          splitInventoryStack(i);
        });
        enableSlotDrag(slot, { type: 'inventory', index: i });
        hotbarElement.appendChild(slot);
      }
      const closeInventoryButton = uiRoot.querySelector('#pc-close-inventory');
      closeInventoryButton.addEventListener('click', () => toggleInventory(false));
      const offhandButton = uiRoot.querySelector('#pc-offhand-slot');
      if (offhandButton) offhandButton.addEventListener('click', () => { const selected = inventory[selectedSlot]; inventory[selectedSlot] = { ...offhandSlot }; offhandSlot = { ...selected }; updateUI(); scheduleSave(); showMessage('Offhand swapped'); });
      uiRoot.querySelectorAll('[data-pc-tab]').forEach(button => {
        button.addEventListener('click', () => {
          if (button.dataset.pcTab === 'sort') { sortInventory(); return; }
          if (button.dataset.pcTab === 'creative' && mode !== 'creative') { showMessage('Creative items are only available in Creative mode'); return; }
          if (furnaceOpen || craftingTableOpen) return;
          setInventoryTab(button.dataset.pcTab);
        });
      });
      uiRoot.querySelectorAll('[data-category]').forEach(button => {
        button.addEventListener('click', () => {
          creativeCategory = button.dataset.category;
          uiRoot.querySelectorAll('[data-category]').forEach(item => item.classList.toggle('active', item === button));
          populateCreativeCatalog();
        });
      });
      const searchInput = uiRoot.querySelector('#pc-creative-search');
      searchInput.addEventListener('input', () => { creativeSearch = searchInput.value; populateCreativeCatalog(); });
      uiRoot.querySelectorAll('[data-armor-slot]').forEach(element => {
        const slotName = element.dataset.armorSlot;
        enableSlotDrag(element, { type: 'armor', slot: slotName });
        element.addEventListener('click', () => unequipArmor(slotName));
      });
      uiRoot.querySelectorAll('[data-furnace-slot]').forEach(element => {
        const which = element.dataset.furnaceSlot;
        enableSlotDrag(element, { type: 'furnace', slot: which });
        element.addEventListener('click', () => {
          if (which === 'output') collectFurnaceOutput();
          else if (inventoryOpen && furnaceOpen) {
            const choice = inventory.findIndex(item => item.id && (which === 'input' ? SMELT_RECIPES[item.id] : fuelSeconds(item.id)));
            if (choice >= 0) putFurnaceSlot(which, { type: 'inventory', index: choice });
          }
        });
      });
      if (mode !== 'creative') uiRoot.querySelector('[data-pc-tab="creative"]').style.display = 'none';
      if (mode === 'creative') setInventoryTab('creative');
      else setInventoryTab('inventory');
      refreshFurnaceUI();
      for (let i = 0; i < 36; i++) {
        const slot = document.createElement('div');
        slot.className = 'pc-slot';
        slot.dataset.slot = String(i);
        slot.title = 'Inventory slot';
        slot.addEventListener('click', event => {
          if (!inventoryOpen || !inventory[i].id || inventory[i].count <= 0) return;
          if (event.shiftKey) { event.preventDefault(); quickMoveInventorySlot(i); return; }
          if (armorSlotForItem(inventory[i].id)) equipArmorFromInventory(i);
          else if (furnaceOpen) {
            if (SMELT_RECIPES[inventory[i].id] && !furnaceState.input.id) putFurnaceSlot('input', { type: 'inventory', index: i });
            else if (fuelSeconds(inventory[i].id) && !furnaceState.fuel.id) putFurnaceSlot('fuel', { type: 'inventory', index: i });
            else showMessage('Drag the item into an empty furnace slot');
          } else insertCraftingItem(i);
        });
        slot.addEventListener('contextmenu', event => {
          if (!inventoryOpen) return;
          event.preventDefault();
          splitInventoryStack(i);
        });
        enableSlotDrag(slot, { type: 'inventory', index: i });
        inventoryElement.appendChild(slot);
      }
      // Bind touch controls on every device. Their visibility and touch-look
      // behaviour are controlled by the selectable input mode, so switching
      // modes from the pause/settings screen works without restarting a world.
      touchControls.dataset.mode = mode;
      const attackButton = touchControls.querySelector('[data-action="attack"]');
      if (attackButton) attackButton.style.display = options.playerCombat ? '' : 'none';
      uiRoot.querySelectorAll('[data-action]').forEach(button => {
        const action = button.dataset.action;
        const down = event => {
          event.preventDefault();
          if (button.setPointerCapture && event.pointerId != null) {
            try { button.setPointerCapture(event.pointerId); } catch (_) {}
          }
          if (event.pointerId != null) {
            activeActionPointers.set(event.pointerId, up);
            if (['jump', 'sprint', 'sneak', 'break', 'place'].includes(action)) {
              activeActionCounts.set(action, (activeActionCounts.get(action) || 0) + 1);
            }
          }
          if (action === 'jump') keys.add(' ');
          if (action === 'sprint' && (activeActionCounts.get(action) || 1) === 1) pressSprint();
          if (action === 'sneak') keys.add('shift');
          if (action === 'break') { ensureAudio(); beginBreaking(); }
          if (action === 'place') { if (!eatSelectedFood()) { placeHeld = true; requestPlaceBlock(); } }
          if (action === 'inventory') toggleInventory();
          if (action === 'drop') dropSelectedItem(false);
          if (action === 'attack') tryAttackRemotePlayer();
          if (action === 'interact') interactEngineeringBlock();
          if (action === 'fly' && mode === 'creative') toggleCreativeFlight();
        };
        const up = event => {
          if (event.pointerId != null) {
            if (!activeActionPointers.has(event.pointerId)) return;
            activeActionPointers.delete(event.pointerId);
            const remaining = activeActionCounts.get(action) || 1;
            if (remaining > 1) { activeActionCounts.set(action, remaining - 1); return; }
            activeActionCounts.delete(action);
          }
          if (event.cancelable) event.preventDefault();
          if (action === 'jump') keys.delete(' ');
          if (action === 'sprint') releaseSprint();
          if (action === 'sneak') keys.delete('shift');
          if (action === 'break') stopBreaking();
          if (action === 'place') placeHeld = false;
        };
        button.addEventListener('pointerdown', down);
        button.addEventListener('pointerup', up);
        button.addEventListener('pointercancel', up);
        button.addEventListener('lostpointercapture', up);
      });
      setupJoystick();
      applyInputMode(inputMode);
      updateSprintButton();
      updateUI();
    }

    function applyInputMode(nextMode) {
      if (!['auto', 'pc', 'touchscreen'].includes(nextMode)) return false;
      inputMode = nextMode;
      touchMode = inputMode === 'touchscreen' || (inputMode === 'auto' && deviceHasTouch());
      if (touchControls) {
        touchControls.style.display = touchMode ? 'block' : 'none';
        touchControls.dataset.inputMode = inputMode;
        touchControls.dataset.mode = mode;
        const flyButton = touchControls.querySelector('[data-action="fly"]');
        if (flyButton) flyButton.style.display = mode === 'creative' ? '' : 'none';
      }
      if (!touchMode) {
        joystickPointer = null;
        joystickVector = { x: 0, y: 0 };
        const knob = joystick && joystick.querySelector('.pc-joystick-knob');
        if (knob) knob.style.transform = '';
        delete canvas.dataset.touchId;
        delete canvas.dataset.touchX;
        delete canvas.dataset.touchY;
      }
      return true;
    }

    function setupJoystick() {
      if (!joystick) return;
      const knob = joystick.querySelector('.pc-joystick-knob');
      const move = event => {
        const rect = joystick.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = event.clientX - cx;
        const dy = event.clientY - cy;
        const max = rect.width * 0.34;
        const length = Math.hypot(dx, dy) || 1;
        const scale = Math.min(1, max / length);
        joystickVector.x = (dx * scale) / max;
        joystickVector.y = (dy * scale) / max;
        knob.style.transform = `translate(${joystickVector.x * max}px,${joystickVector.y * max}px)`;
      };
      listen(joystick, 'pointerdown', event => {
        ensureAudio();
        joystickPointer = event.pointerId;
        joystick.setPointerCapture(event.pointerId);
        move(event);
      });
      listen(joystick, 'pointermove', event => { if (event.pointerId === joystickPointer) move(event); });
      const end = event => {
        if (event.pointerId !== joystickPointer) return;
        joystickPointer = null;
        joystickVector = { x: 0, y: 0 };
        knob.style.transform = '';
      };
      listen(joystick, 'pointerup', end);
      listen(joystick, 'pointercancel', end);
    }

    function updateUI() {
      if (!uiRoot) return;
      if (deadOverlayElement) {
        deadOverlayElement.hidden = !dead;
        deadOverlayElement.style.display = dead ? 'flex' : 'none';
      }
      if (statusElement) {
        const healthEl = statusElement.querySelector('.pc-health');
        const hungerEl = statusElement.querySelector('.pc-hunger');
        const coordsEl = statusElement.querySelector('.pc-coords');
        const armorEl = statusElement.querySelector('.pc-armor-status');
        const timeEl = statusElement.querySelector('.pc-time');
        if (healthEl) { healthEl.textContent = '♥ ' + Math.max(0, Math.ceil(health)); healthEl.style.setProperty('--level', String(Math.max(0, Math.min(20, health)) * 5)); }
        if (hungerEl) { hungerEl.textContent = '● ' + Math.max(0, Math.ceil(hunger)); hungerEl.style.setProperty('--level', String(Math.max(0, Math.min(20, hunger)) * 5)); }
        if (coordsEl) coordsEl.textContent = Math.floor(player.x) + ', ' + Math.floor(player.y) + ', ' + Math.floor(player.z);
        if (armorEl) armorEl.textContent = '◆ ' + armorPoints();
        if (timeEl) {
          const clockHours = ((worldTime * 24 + 6) % 24 + 24) % 24;
          const hours = Math.floor(clockHours);
          const minutes = Math.floor((clockHours - hours) * 60);
          timeEl.textContent = (Math.sin(worldTime * Math.PI * 2) > 0 ? '☀ ' : '☾ ') + String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
        }
        if (biomeElement) biomeElement.textContent = biomeLabel(biomeAtPlayer(player.x, player.y, player.z));
      }
      const offhandEl = uiRoot.querySelector('#pc-offhand-slot');
      if (offhandEl) { offhandEl.innerHTML = offhandSlot.id ? itemIconMarkup(offhandSlot.id) + '<small style="position:absolute;right:2px;bottom:0">' + offhandSlot.count + '</small>' : '<span>OFFHAND</span><small>CLICK / G</small>'; offhandEl.title = offhandSlot.id && BLOCKS[offhandSlot.id] ? 'Offhand: ' + BLOCKS[offhandSlot.id].name + ' ×' + offhandSlot.count + ' · press G to swap' : 'Offhand empty · press G to swap'; }
      if (hotbarElement) {
        Array.from(hotbarElement.children).forEach((element, i) => {
          const slot = inventory[i];
          element.classList.toggle('selected', i === selectedSlot);
          const name = slot.id && BLOCKS[slot.id] ? BLOCKS[slot.id].name : 'Empty';
          const count = slot.count > 0 ? `<span class="pc-slot-count">${slot.count}</span>` : '';
          element.title = slot.id ? `${name} ×${slot.count}` : `Hotbar slot ${i + 1}`;
          element.innerHTML = `${slot.id ? itemIconMarkup(slot.id) : ''}${count}`;
        });
      }
      if (inventoryElement) {
        Array.from(inventoryElement.children).forEach((element, i) => {
          const slot = inventory[i];
          element.classList.toggle('selected', i === selectedSlot);
          const name = slot.id && BLOCKS[slot.id] ? BLOCKS[slot.id].name : '';
          const count = slot.count > 0 ? `<span class="pc-slot-count">${slot.count}</span>` : '';
          element.title = slot.id ? `${name} ×${slot.count}` : 'Empty inventory slot';
          element.innerHTML = `${slot.id ? itemIconMarkup(slot.id) : ''}${count}`;
        });
      }
      if (uiRoot) {
        uiRoot.querySelectorAll('[data-armor-slot]').forEach(element => {
          const slot = equippedArmor[element.dataset.armorSlot];
          element.innerHTML = slot && slot.id ? itemIconMarkup(slot.id, 'large') : (element.dataset.armorSlot === 'head' ? '⌑' : element.dataset.armorSlot === 'chest' ? '▣' : element.dataset.armorSlot === 'legs' ? 'Ⅱ' : '⌟');
          element.title = slot && slot.id ? BLOCKS[slot.id].name + ' — click to unequip' : element.dataset.armorSlot;
        });
        const armorStat = uiRoot.querySelector('#pc-armor-stat');
        if (armorStat) armorStat.textContent = 'Armor ' + armorPoints() + ' / 7';
      }
      updateBreakUI();
      refreshJourneyUI();
    }

    function journeyGoal(key) {
      const definition = JOURNEY_TRACK_DEFS[key], track = journey.tracks[key];
      return definition.base + track.tier * definition.step;
    }

    function refreshJourneyUI() {
      if (!journeyPanelElement) return;
      journeyPanelElement.hidden = voidWorld || mode === 'creative';
      if (journeyPanelElement.hidden) return;
      const rank = 1 + Object.values(journey.tracks).reduce((sum, track) => sum + track.tier, 0);
      const rankElement = journeyPanelElement.querySelector('#pc-journey-rank');
      if (rankElement) rankElement.textContent = 'Rank ' + rank;
      const list = journeyPanelElement.querySelector('#pc-journey-list');
      if (!list) return;
      list.innerHTML = Object.entries(JOURNEY_TRACK_DEFS).map(([key, definition]) => {
        const track = journey.tracks[key], goal = journeyGoal(key);
        const percent = clamp(track.progress / goal * 100, 0, 100);
        const rewardAmount = Math.min(64, definition.rewardBase + track.tier * definition.rewardStep);
        const rewardName = BLOCKS[definition.reward] ? BLOCKS[definition.reward].name : 'Supplies';
        return '<div class="pc-journey-row"><div class="pc-journey-row-top"><span>' +
          definition.label + ' · ' + definition.task + '</span><small>' +
          Math.min(track.progress, goal) + '/' + goal + ' ' + definition.unit +
          '</small></div><div class="pc-journey-bar"><div class="pc-journey-fill" style="width:' +
          percent.toFixed(1) + '%"></div></div><div class="pc-journey-row-top"><small>Reward: ' +
          rewardAmount + ' ' + rewardName + '</small><small>Tier ' + (track.tier + 1) + '</small></div></div>';
      }).join('');
    }

    function advanceJourneyTrack(key, amount = 1) {
      if (voidWorld || mode === 'creative' || !JOURNEY_TRACK_DEFS[key]) return;
      const definition = JOURNEY_TRACK_DEFS[key], track = journey.tracks[key];
      const increment = Math.max(0, Math.floor(Number(amount) || 0));
      if (!increment) return;
      track.progress += increment;
      while (track.progress >= journeyGoal(key)) {
        const previousTier = track.tier;
        track.progress -= journeyGoal(key);
        track.tier++;
        const rewardAmount = Math.min(64, definition.rewardBase + previousTier * definition.rewardStep);
        if (!addItem(definition.reward, rewardAmount)) {
          spawnItemDrop(definition.reward, rewardAmount, player.x, player.y + 0.6, player.z);
        }
        showMessage(definition.label + ' contract complete · +' + rewardAmount + ' ' + BLOCKS[definition.reward].name);
      }
      refreshJourneyUI();
      scheduleSave();
    }

    function recordJourneyBiome() {
      if (voidWorld || mode === 'creative') return;
      const x = Math.floor(player.x), z = Math.floor(player.z);
      const biome = biomeAt(x, z, heightAt(x, z));
      if (journey.visitedBiomes.includes(biome)) return;
      journey.visitedBiomes.push(biome);
      if (journey.visitedBiomes.length > 48) journey.visitedBiomes.shift();
      advanceJourneyTrack('explore');
      showMessage('Discovered biome: ' + biomeLabel(biome));
      scheduleSave();
    }

    function updateJourneyDiscovery(dt) {
      if (voidWorld || mode === 'creative') return;
      journeyBiomeScanTimer += dt;
      if (journeyBiomeScanTimer < 1.0) return;
      journeyBiomeScanTimer = 0;
      recordJourneyBiome();
    }

    function recordJourneyMining(blockId, hit) {
      if (voidWorld || mode === 'creative') return;
      if ([4,65,127].includes(blockId)) advanceJourneyTrack('wood');
      if ([3,10,32,74,75,76,77,78].includes(blockId)) advanceJourneyTrack('stone');
      if (isOreBlock(blockId)) advanceJourneyTrack('ore');
      if (heightAt(hit.x, hit.z) - hit.y >= 12 && [2,3,10,32,67,68,74,75,76,77,78].includes(blockId)) {
        advanceJourneyTrack('cave');
      }
    }

    function escapeHTML(value) {
      return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    }

    function updateBreakUI() {
      if (!uiRoot) return;
      const bar = uiRoot.querySelector('#pc-breakbar');
      const fill = uiRoot.querySelector('#pc-breakbar-fill');
      const active = !!(breakHeld && breakTarget);
      if (bar) bar.classList.toggle('active', active);
      if (fill) fill.style.width = `${clamp(breakProgress / currentBreakDuration, 0, 1) * 100}%`;
    }

    function ensureAudio() {
      if (!soundEnabled) return null;
      if (!audioContext) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return null;
        try {
          audioContext = new AudioCtx();
          audioMaster = audioContext.createGain();
          audioMaster.gain.value = 0.42;
          audioMaster.connect(audioContext.destination);
        } catch (_) {
          audioContext = null;
          audioMaster = null;
          return null;
        }
      }
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      return audioContext;
    }

    function playSound(kind, blockId) {
      const ctx = ensureAudio();
      if (!ctx || !audioMaster) return;
      const now = ctx.currentTime;
      const isStep = kind === 'step';
      const isPickup = kind === 'pickup';
      const isSwing = kind === 'swing';
      const isHit = kind === 'hit';
      const isPlace = kind === 'place';
      const isBreak = kind === 'break';
      const profiles = {
        wood: [178, 105, 1050, 0.075],
        stone: [218, 125, 760, 0.085],
        coal: [265, 120, 850, 0.075],
        iron: [345, 145, 1450, 0.065],
        gold: [480, 165, 1900, 0.055],
        diamond: [720, 205, 2300, 0.05],
        copper: [310, 135, 1250, 0.07],
        dirt: [132, 85, 520, 0.09],
        sand: [165, 75, 680, 0.075],
        leaves: [420, 115, 2100, 0.07],
        glass: [760, 180, 2600, 0.035],
        pickup: [680, 125, 1800, 0.025],
        swing: [205, 90, 1250, 0.055],
        hit: [118, 135, 560, 0.11],
        default: [205, 105, 850, 0.075]
      };
      let material = 'default';
      if ([4, 9, 17, 18, 19, 20, 21].includes(blockId)) material = 'wood';
      else if (blockId === 3 || blockId === 10) material = 'stone';
      else if (blockId === 8) material = 'coal';
      else if (blockId === 13) material = 'iron';
      else if (blockId === 14) material = 'gold';
      else if (blockId === 15) material = 'diamond';
      else if (blockId === 16) material = 'copper';
      else if (blockId === 5) material = 'leaves';
      else if (blockId === 6) material = 'sand';
      else if (blockId === 2 || blockId === 1) material = 'dirt';
      else if (blockId === 11) material = 'glass';
      const profile = profiles[isPickup ? 'pickup' : isSwing ? 'swing' : isHit ? 'hit' : material];
      const variation = 0.91 + Math.random() * 0.18;
      const base = profile[0] * variation * (isStep ? 0.68 : isPlace ? 0.88 : 1);
      const duration = isStep ? 0.105 : isPickup ? 0.19 : isSwing ? 0.12 : isHit ? 0.19 : profile[1] / 1000;
      const toneVolume = isStep ? 0.035 : isPickup ? 0.085 : isSwing ? 0.045 : isHit ? 0.12 : isBreak ? 0.085 : isPlace ? 0.07 : 0.10;
      const brightMaterial = ['glass', 'gold', 'diamond'].includes(material);
      
      // A soft body tone gives each material a recognisable weight.
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = brightMaterial || isPickup ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(base, now);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(42, base * (isPickup ? 1.38 : 0.52)), now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(toneVolume, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(audioMaster);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.015);

      // A quiet low thump makes wood, stone and dirt feel less like electronic beeps.
      if (!brightMaterial && !isPickup && !isSwing) {
        const thump = ctx.createOscillator();
        const thumpGain = ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(Math.max(48, base * 0.42), now);
        thump.frequency.exponentialRampToValueAtTime(42, now + 0.075);
        thumpGain.gain.setValueAtTime(0.0001, now);
        thumpGain.gain.linearRampToValueAtTime(isStep ? 0.025 : 0.045, now + 0.004);
        thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
        thump.connect(thumpGain);
        thumpGain.connect(audioMaster);
        thump.start(now);
        thump.stop(now + 0.09);
      }

      // Filtered noise supplies the crack, scrape or soft rustle on top.
      const noiseLength = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
      const buffer = ctx.createBuffer(1, noiseLength, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < noiseLength; i++) {
        const fade = 1 - i / noiseLength;
        data[i] = (Math.random() * 2 - 1) * fade * fade;
      }
      const noise = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const noiseGain = ctx.createGain();
      noise.buffer = buffer;
      filter.type = brightMaterial ? 'highpass' : 'lowpass';
      filter.frequency.value = profile[2];
      filter.Q.value = 0.65;
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(profile[3] * (isStep ? 0.72 : 1), now + 0.004);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + (isStep ? 0.075 : 0.12));
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(audioMaster);
      noise.start(now);
      noise.stop(now + 0.13);

      // Pickups get a gentle two-note sparkle instead of a single piercing beep.
      if (isPickup) {
        const chime = ctx.createOscillator();
        const chimeGain = ctx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(base * 1.48, now + 0.035);
        chime.frequency.exponentialRampToValueAtTime(base * 1.22, now + 0.17);
        chimeGain.gain.setValueAtTime(0.0001, now);
        chimeGain.gain.linearRampToValueAtTime(0.035, now + 0.045);
        chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.20);
        chime.connect(chimeGain);
        chimeGain.connect(audioMaster);
        chime.start(now + 0.035);
        chime.stop(now + 0.21);
      }
    }
    function updateFootsteps(dt, moved) {
      if (!moved || !onGround || paused || inventoryOpen || dead) {
        footstepTimer = Math.min(footstepTimer, 0.08);
        return;
      }
      footstepTimer -= dt;
      if (footstepTimer <= 0) {
        const groundId = getLoadedBlock(Math.floor(player.x), Math.floor(player.y - 0.08), Math.floor(player.z));
        playSound('step', groundId);
        footstepTimer = keys.has('shift') ? 0.25 : 0.38;
      }
    }

    const MAX_ANIMALS = 20;
    let animalSpawnTimer = 3.0;
    let animalSpawnAnchorX = player.x;
    let animalSpawnAnchorZ = player.z;

    function createAnimal(type, x, z, surface) {
      return {
        type,
        profession: type === 'villager' ? 'farmer' : '',
        greet: false,
        x,
        z,
        y: surface,
        homeX: x,
        homeZ: z,
        targetX: x,
        targetZ: z,
        yaw: Math.random() * Math.PI * 2,
        walk: 0,
        timer: 1 + Math.random() * 4,
        speed: type === 'pig' ? 0.65 : type === 'dog' ? 0.78 : type === 'cat' ? 0.72 : type === 'villager' ? 0.28 : 0.48,
        vy: 0,
        grounded: true,
        blockedTime: 0,
        pathTimer: Math.random() * 0.32,
        stepChoice: null,
        health: type === 'villager' ? 99 : 3,
        hurtTimer: 0
      };
    }

    function trySpawnAnimal(initial, centerX, centerZ) {
      if (animals.length >= MAX_ANIMALS) return false;
      const originX = Number.isFinite(centerX) ? centerX : player.x;
      const originZ = Number.isFinite(centerZ) ? centerZ : player.z;

      for (let attempt = 0; attempt < 32; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const distance = initial
          ? 9 + Math.random() * 18
          : 18 + Math.random() * 24;

        const x = Math.floor(originX + Math.cos(angle) * distance) + 0.5;
        const z = Math.floor(originZ + Math.sin(angle) * distance) + 0.5;
        const bx = Math.floor(x);
        const bz = Math.floor(z);
        if (!chunks.has(key2(floorDiv(bx, CHUNK_SIZE), floorDiv(bz, CHUNK_SIZE)))) continue;
        const ground = animalGroundY(x, z, heightAt(bx, bz) + 1);

        // Normal farm animals spawn in open grassy areas, not beaches,
        // cave entrances, tree trunks or places with solid blocks overhead.
        const groundBlock = getLoadedBlock(bx, ground - 1, bz);
        if (ground <= 12 || (groundBlock !== 1 && groundBlock !== 28)) continue;
        if (!animalCanOccupy(x, z, ground)) continue;
        if (Math.hypot(x - player.x, z - player.z) < 8) continue;

        const crowded = animals.some(animal =>
          Math.hypot(animal.x - x, animal.z - z) < 2.8
        );
        if (crowded) continue;

        const typeRoll = Math.random();
        const type = typeRoll < 0.23 ? 'pig' : typeRoll < 0.46 ? 'cow' : typeRoll < 0.69 ? 'sheep' : typeRoll < 0.85 ? 'dog' : 'cat';

        animals.push(createAnimal(type, x, z, ground));
        return true;
      }

      return false;
    }

    function spawnAnimals() {
      // Keep deterministic village villagers generated with their terrain chunks.
      for (let i = animals.length - 1; i >= 0; i--) if (animals[i].type !== 'villager') animals.splice(i, 1);
      animalSpawnAnchorX = player.x;
      animalSpawnAnchorZ = player.z;

      // Start with a small herd. The periodic spawn system fills in other
      // grassy areas as the player explores.
      const startingCount = 6 + Math.floor(Math.random() * 3);
      for (let i = 0; i < startingCount; i++) {
        trySpawnAnimal(true, player.x, player.z);
      }

      animalSpawnTimer = 4 + Math.random() * 4;
    }

    function spawnModEntitiesNearby() {
      if(voidWorld||!activeModEntities.length||animals.length>=MAX_ANIMALS) return 0;
      let spawned=0;
      const nearbyChunks=Array.from(chunks.values()).filter(chunk=>
        Math.hypot(chunk.cx*CHUNK_SIZE+8-player.x,chunk.cz*CHUNK_SIZE+8-player.z)<=38
      );
      for(const entity of activeModEntities) {
        for(const chunk of nearbyChunks) {
          if(animals.length>=MAX_ANIMALS) return spawned;
          const spawnKey=entity.id+'@'+chunk.cx+','+chunk.cz;
          if(animals.some(animal=>animal.spawnKey===spawnKey)) continue;
          const rule=entity.spawn;
          if(hash2(chunk.cx,chunk.cz,seed^entity.seedSalt^0x7e11)>rule.chance) continue;
          const groupSize=rule.groupMin+Math.floor(hash2(chunk.cx,chunk.cz,seed^entity.seedSalt^0x7e12)*(rule.groupMax-rule.groupMin+1));
          let inGroup=0;
          for(let index=0;index<groupSize&&animals.length<MAX_ANIMALS;index++) {
            const x=chunk.cx*CHUNK_SIZE+Math.floor(hash2(chunk.cx+index,chunk.cz,seed^entity.seedSalt^0x7e13)*CHUNK_SIZE)+0.5;
            const z=chunk.cz*CHUNK_SIZE+Math.floor(hash2(chunk.cz-index,chunk.cx,seed^entity.seedSalt^0x7e14)*CHUNK_SIZE)+0.5;
            const bx=Math.floor(x),bz=Math.floor(z),top=heightAt(bx,bz),biome=biomeAt(bx,bz,top);
            if(rule.biomes.length&&!rule.biomes.includes(biome)) continue;
            if(top<rule.minY||top>rule.maxY||isWaterBiome(biome)) continue;
            const ground=animalGroundY(x,z,top+1);
            const groundBlock=getLoadedBlock(bx,ground-1,bz);
            if(!groundBlock||!BLOCKS[groundBlock]||!BLOCKS[groundBlock].solid||isWaterBlock(groundBlock)) continue;
            if(Math.hypot(x-player.x,z-player.z)<7||!animalCanOccupy(x,z,ground,entity)) continue;
            const animal=createAnimal('mod_entity',x,z,ground);
            Object.assign(animal,{
              modEntity:true,modEntityId:entity.id,displayName:entity.name,
              behaviour:entity.behaviour,model:entity.model,color:entity.color,
              scale:entity.scale,radius:entity.radius,height:entity.height,
              health:entity.health,speed:entity.speed,spawnKey,
              id:spawnKey+':'+index,homeX:x,homeZ:z,targetX:x,targetZ:z
            });
            animals.push(animal);
            emitModEvent('entity.spawned',{entityId:entity.id,name:entity.name,x,y:ground,z,spawnKey});
            inGroup++;spawned++;
          }
          if(inGroup) break;
        }
      }
      return spawned;
    }

    function updateAnimalSpawning(dt) {
      animalSpawnTimer -= dt;

      const exploredDistance = Math.hypot(
        player.x - animalSpawnAnchorX,
        player.z - animalSpawnAnchorZ
      );

      // Exploration triggers a new spawn area so the player finds wildlife
      // instead of only seeing the original herd.
      if (exploredDistance > 24) {
        animalSpawnAnchorX = player.x;
        animalSpawnAnchorZ = player.z;
        animalSpawnTimer = Math.min(animalSpawnTimer, 1.2);
      }

      if (animalSpawnTimer <= 0 && animals.length < MAX_ANIMALS) {
        // Spawn small herds rather than isolated animals, then sample each
        // nearby chunk for deterministic mod-entity spawn candidates.
        const groupSize = 2 + Math.floor(Math.random() * 2);
        let spawned = 0;
        for (let i = 0; i < groupSize && animals.length < MAX_ANIMALS; i++) {
          if (trySpawnAnimal(false, player.x, player.z)) spawned++;
        }
        spawned += spawnModEntitiesNearby();
        animalSpawnTimer = spawned > 0 ? 9 + Math.random() * 7 : 4 + Math.random() * 4;
      }

      // Remove animals that have travelled far away. New herds can then
      // naturally populate the area the player is exploring.
      for (let i = animals.length - 1; i >= 0; i--) {
        const animal = animals[i];
        const distance = Math.hypot(
          animal.x - player.x,
          animal.z - player.z
        );
        if (distance > 60) {
          if(animal.modEntity) emitModEvent('entity.despawned',{entityId:animal.modEntityId,x:animal.x,y:animal.y,z:animal.z,reason:'distance'});
          animals.splice(i, 1);
        }
      }
    }

    function chooseAnimalTarget(animal, avoidAngle) {
      if(animal.modEntity) {
        const dx=player.x-animal.x,dz=player.z-animal.z,distance=Math.hypot(dx,dz)||1;
        if(animal.behaviour==='stationary') {
          animal.targetX=animal.x;animal.targetZ=animal.z;animal.timer=3.0;return;
        }
        if(animal.behaviour==='follow_player') {
          const angle=Math.atan2(dz,dx);
          if(distance>2.2) {
            animal.targetX=player.x-Math.cos(angle)*1.65;
            animal.targetZ=player.z-Math.sin(angle)*1.65;
          } else { animal.targetX=animal.x;animal.targetZ=animal.z; }
          animal.timer=0.55;return;
        }
        if(animal.behaviour==='avoid_player'&&distance<15) {
          const angle=Math.atan2(-dz,-dx);
          animal.targetX=animal.x+Math.cos(angle)*5;
          animal.targetZ=animal.z+Math.sin(angle)*5;
          animal.timer=1.1;return;
        }
        if(animal.behaviour==='guard'&&Math.hypot(animal.x-animal.homeX,animal.z-animal.homeZ)>4) {
          animal.targetX=animal.homeX;animal.targetZ=animal.homeZ;animal.timer=1.2;return;
        }
        const angle=(Number.isFinite(avoidAngle)?avoidAngle:hash2(Math.floor(animal.x*7),Math.floor(animal.z*9),seed^animal.modEntityId.length)*Math.PI*2);
        const distanceToWalk=animal.behaviour==='guard'?1.5:2.5;
        animal.targetX=animal.behaviour==='guard'
          ? animal.homeX+Math.cos(angle)*distanceToWalk
          : animal.x+Math.cos(angle)*distanceToWalk;
        animal.targetZ=animal.behaviour==='guard'
          ? animal.homeZ+Math.sin(angle)*distanceToWalk
          : animal.z+Math.sin(angle)*distanceToWalk;
        animal.timer=animal.behaviour==='guard'?2.4:2.0;
        return;
      }
      const randomAngle = hash2(
        Math.floor(animal.x * 11 + animalClock * 3),
        Math.floor(animal.z * 13 - animalClock),
        seed ^ 0x6d31
      ) * Math.PI * 2;

      const angle = Number.isFinite(avoidAngle)
        ? avoidAngle + (hash2(Math.floor(animal.x * 5), Math.floor(animal.z * 7), seed) - 0.5) * 1.2
        : randomAngle;

      const distance = 2 + hash2(
        Math.floor(animal.z * 9),
        Math.floor(animal.x * 7),
        seed ^ 0x99
      ) * 4;

      animal.targetX = animal.x + Math.cos(angle) * distance;
      animal.targetZ = animal.z + Math.sin(angle) * distance;
      animal.timer = 2.5 + hash2(
        Math.floor(animal.x),
        Math.floor(animal.z),
        seed ^ Math.floor(animalClock + 1)
      ) * 3.5;
    }

    function chooseAnimalStep(animal, desiredAngle) {
      const offsets = [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI * 0.75, -Math.PI * 0.75, Math.PI];
      let best = null;
      let bestScore = -Infinity;

      for (const offset of offsets) {
        const angle = desiredAngle + offset;
        const distance = 0.42;
        const nx = animal.x + Math.cos(angle) * distance;
        const nz = animal.z + Math.sin(angle) * distance;
        const groundY = animalGroundY(nx, nz, animal.y + 0.5);
        const rise = groundY - animal.y;
        const drop = animal.y - groundY;

        // Don't walk into cliffs or drop off tall ledges.
        if (rise > 1.12 || drop > 1.8) continue;

        // For a step-up, test the space at the top of the block.
        const testY = rise > 0.12 ? groundY : animal.y;
        if (!animalCanOccupy(nx, nz, testY, animal)) continue;

        const alignment = Math.cos(offset);
        const score = alignment - Math.abs(rise) * 0.30 - Math.max(0, drop - 0.8) * 0.25;

        if (score > bestScore) {
          bestScore = score;
          best = { x: nx, z: nz, y: groundY, angle, rise };
        }
      }

      return best;
    }

    function updateAnimals(dt) {
      animalClock += dt;
      // Path probes are the expensive part of animal AI. Stagger them so only
      // two animals recalculate navigation in any rendered frame.
      let pathBudget = 2;

      for (const animal of animals) {
        // Entity simulation LOD: keep nearby actors fully responsive, tick
        // mid-distance AI at 4 Hz, and sleep actors beyond eight chunks.
        // Actors remain in the scene; this only skips expensive behaviour work.
        const simDx = animal.x - player.x, simDz = animal.z - player.z;
        const simDistanceSq = simDx * simDx + simDz * simDz;
        const simFarSq = (CHUNK_SIZE * 8) * (CHUNK_SIZE * 8);
        if (simDistanceSq > simFarSq) continue;
        if (simDistanceSq > (CHUNK_SIZE * 4) * (CHUNK_SIZE * 4)) {
          animal.simulationLodTimer = (animal.simulationLodTimer || 0) - dt;
          if (animal.simulationLodTimer > 0) continue;
          animal.simulationLodTimer = 0.25;
        }
        if (animal.type === 'villager' && animal.tradeCooldown > 0) animal.tradeCooldown = Math.max(0, animal.tradeCooldown - dt);
        animal.timer -= dt;
        animal.hurtTimer = Math.max(0, (animal.hurtTimer || 0) - dt);

        if (animal.timer <= 0) {
          chooseAnimalTarget(animal);
        }
        if (animal.type === 'villager') {
          const toPlayerX = player.x - animal.x, toPlayerZ = player.z - animal.z;
          const playerDistance = Math.hypot(toPlayerX, toPlayerZ);
          animal.greet = playerDistance < 5.2;
          if (animal.greet) {
            animal.targetX = animal.x;
            animal.targetZ = animal.z;
            animal.timer = Math.max(animal.timer, 0.45);
            const desiredYaw = Math.atan2(toPlayerX, toPlayerZ);
            const yawDelta = Math.atan2(Math.sin(desiredYaw - animal.yaw), Math.cos(desiredYaw - animal.yaw));
            animal.yaw += clamp(yawDelta, -dt * 4.5, dt * 4.5);
          }
        }

        // Gravity and landing: the feet are always kept above the block surface.
        if (!animal.grounded) {
          animal.vy -= 14.0 * dt;
          animal.y += animal.vy * dt;
          const ground = animalGroundY(animal.x, animal.z, animal.y + 0.7);
          if (animal.y <= ground && animal.vy <= 0) {
            animal.y = ground;
            animal.vy = 0;
            animal.grounded = true;
          }
        } else {
          animal.y = animalGroundY(animal.x, animal.z, animal.y + 0.25);
        }

        const dx = animal.targetX - animal.x;
        const dz = animal.targetZ - animal.z;
        const distance = Math.hypot(dx, dz);

        if (distance > 0.20) {
          const desiredAngle = Math.atan2(dz, dx);
          animal.pathTimer -= dt;

          // Recalculate nearby block navigation several times per second,
          // rather than doing expensive voxel checks on every rendered frame.
          if (animal.pathTimer <= 0 && pathBudget > 0) {
            animal.stepChoice = chooseAnimalStep(animal, desiredAngle);
            animal.pathTimer = 0.32 + Math.random() * 0.12;
            pathBudget--;
          }

          const step = animal.stepChoice;

          if (step) {
            if (step.rise > 0.12 && animal.grounded) {
              // Hop onto a one-block rise rather than clipping through it.
              animal.vy = 5.5;
              animal.grounded = false;
            }

            // Only move once the animal has cleared the face of the obstacle.
            if (step.rise <= 0.12 || animal.y >= step.y - 0.04) {
              const travel = Math.min(distance, animal.speed * dt);
              const nx = animal.x + Math.cos(step.angle) * travel;
              const nz = animal.z + Math.sin(step.angle) * travel;

              if (animalCanOccupy(nx, nz, animal.y, animal)) {
                animal.x = nx;
                animal.z = nz;
                animal.yaw = step.angle;
                animal.blockedTime = 0;
                animal.walk += dt * 8;
              } else {
                animal.blockedTime += dt;
                animal.stepChoice = null;
              }
            } else {
              animal.blockedTime += dt;
            }
          } else {
            animal.blockedTime += dt;
          }

          if (animal.blockedTime > 0.55) {
            // If every nearby route is blocked, turn away and pick a new path.
            chooseAnimalTarget(animal, desiredAngle + Math.PI);
            animal.stepChoice = null;
            animal.pathTimer = 0;
            animal.blockedTime = 0;
          }
        } else {
          animal.stepChoice = null;
          animal.walk *= Math.max(0, 1 - dt * 5);
        }
      }
    }

    function setRemotePlayers(list) {
      const incoming = new Set();
      for (const raw of Array.isArray(list) ? list : []) {
        if (!raw || raw.id == null || String(raw.id) === String(options.localPlayerId || '')) continue;
        const id = String(raw.id);
        const x = Number(raw.x), y = Number(raw.y), z = Number(raw.z);
        if (![x,y,z].every(Number.isFinite)) continue;
        incoming.add(id);
        let entry = remotePlayers.get(id);
        if (!entry) {
          entry = { id, name: String(raw.name || 'Player').slice(0,16), x, y, z, tx:x, ty:y, tz:z,
            yaw:Number(raw.yaw)||0, tyaw:Number(raw.yaw)||0, pitch:Number(raw.pitch)||0,
            health:20, hunger:20, dead:false, held:0, tag:null, walk:0, moving:false, lastX:x, lastZ:z, swing:0,
            samples:[{t:performance.now(),x,y,z,yaw:Number(raw.yaw)||0}], velocity:0, verticalVelocity:0, walkPhase:0 };
          entry.tag = document.createElement('div');
          entry.tag.textContent = entry.name;
          entry.tag.style.cssText = 'position:absolute;transform:translate(-50%,-100%);white-space:nowrap;padding:2px 6px;border-radius:5px;background:rgba(8,15,12,.72);border:1px solid rgba(255,255,255,.18);color:#fff;font:600 12px Arial,sans-serif;text-shadow:0 1px 2px #000;';
          nameTagLayer.appendChild(entry.tag);
          remotePlayers.set(id, entry);
        }
        entry.name = String(raw.name || entry.name || 'Player').slice(0,16);
        entry.health = clamp(Number(raw.health ?? entry.health), 0, 20);
        entry.hunger = clamp(Number(raw.hunger ?? entry.hunger), 0, 20);
        entry.dead = !!raw.dead;
        entry.held = clamp(Number(raw.held ?? entry.held), 0, 73);
        entry.offhand = clamp(Number(raw.offhand ?? entry.offhand), 0, 73);
        const skinPalettes = {
          classic: { skin:[0.82,0.62,0.46], shirt:[0.20,0.48,0.72] },
          forest: { skin:[0.69,0.49,0.34], shirt:[0.23,0.43,0.25] },
          ember: { skin:[0.84,0.63,0.49], shirt:[0.68,0.23,0.19] },
          ocean: { skin:[0.75,0.62,0.49], shirt:[0.18,0.39,0.65] },
          violet: { skin:[0.77,0.66,0.82], shirt:[0.42,0.27,0.61] },
          monochrome: { skin:[0.72,0.72,0.72], shirt:[0.31,0.33,0.35] }
        };
        const palette = skinPalettes[String(raw.skin || 'classic')] || skinPalettes.classic;
        entry.skin = palette.skin;
        entry.shirt = palette.shirt;
        entry.team = Number.isFinite(Number(raw.team)) ? Number(raw.team) : -1;
        entry.tag.textContent = entry.dead ? entry.name + ' · OUT' : entry.name + ' · ♥ ' + Math.ceil(entry.health);
        entry.tx = x; entry.ty = y; entry.tz = z;
        entry.tyaw = Number(raw.yaw) || 0;
        entry.pitch = Number(raw.pitch) || 0;
        const stamp = performance.now();
        const samples = entry.samples || (entry.samples = []);
        const previous = samples[samples.length - 1];
        if (!previous || stamp - previous.t > 35) {
          samples.push({t:stamp,x,y,z,yaw:entry.tyaw});
          while (samples.length > 5 || (samples.length > 2 && stamp - samples[0].t > 700)) samples.shift();
        }
      }
      for (const [id, entry] of remotePlayers) {
        if (!incoming.has(id)) {
          if (entry.tag && entry.tag.parentNode) entry.tag.parentNode.removeChild(entry.tag);
          remotePlayers.delete(id);
        }
      }
    }

    function removeRemotePlayer(id) {
      const entry = remotePlayers.get(String(id));
      if (entry && entry.tag && entry.tag.parentNode) entry.tag.parentNode.removeChild(entry.tag);
      remotePlayers.delete(String(id));
    }

    function itemTileUV(id) {
      const tile=Math.max(0,Math.min(254,Number(id)-1)),col=tile%8,row=Math.floor(tile/8);
      return {u0:(col*32+8.5)/256,u1:(col*32+23.5)/256,
        v0:1-(row*32+23.5)/1024,v1:1-(row*32+8.5)/1024};
    }
    function appendDropBlockBox(pos,id,outP,outC,outUV) {
      const [cx,cy,cz,sx,sy,sz,angle]=pos,hx=sx*.5,hy=sy*.5,hz=sz*.5,tile=itemTileUV(id);
      const faces=[
        [[hx,-hy,-hz],[hx,hy,-hz],[hx,hy,hz],[hx,-hy,hz],.84],
        [[-hx,-hy,hz],[-hx,hy,hz],[-hx,hy,-hz],[-hx,-hy,-hz],.74],
        [[-hx,hy,hz],[hx,hy,hz],[hx,hy,-hz],[-hx,hy,-hz],1],
        [[-hx,-hy,-hz],[hx,-hy,-hz],[hx,-hy,hz],[-hx,-hy,hz],.56],
        [[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz],[-hx,-hy,hz],.90],
        [[-hx,-hy,-hz],[-hx,hy,-hz],[hx,hy,-hz],[hx,-hy,-hz],.78]
      ];
      const uv=[[tile.u0,tile.v0],[tile.u0,tile.v1],[tile.u1,tile.v1],[tile.u1,tile.v0]],tri=[0,1,2,0,2,3],ca=Math.cos(angle),sa=Math.sin(angle);
      for(const face of faces)for(const vi of tri){const v=face[vi],t=uv[vi];outP.push(cx+v[0]*ca+v[2]*sa,cy+v[1],cz-v[0]*sa+v[2]*ca);outC.push(face[4],face[4],face[4]);outUV.push(t[0],t[1]);}
    }
    function appendDropSprite(x,y,z,id,angle,outP,outC,outUV) {
      const tile=itemTileUV(id),w=.17,h=.28,uv=[[tile.u0,tile.v0],[tile.u0,tile.v1],[tile.u1,tile.v1],[tile.u1,tile.v0]],tri=[0,1,2,0,2,3];
      for(const a of [angle,angle+Math.PI*.5]){
        const dx=Math.cos(a)*w,dz=Math.sin(a)*w,v=[[x-dx,y+.015,z-dz],[x-dx,y+h,z-dz],[x+dx,y+h,z+dz],[x+dx,y+.015,z+dz]];
        for(const i of tri){outP.push(...v[i]);outC.push(.96,.96,.96);outUV.push(...uv[i]);}
      }
    }

    function appendRemoteBox(pos, color, outP, outC, outUV) {
      const [cx,cy,cz,sx,sy,sz,angle] = pos;
      const hx=sx*.5, hy=sy*.5, hz=sz*.5;
      const faces = [
        [[hx,-hy,-hz],[hx,hy,-hz],[hx,hy,hz],[hx,-hy,hz],.82],
        [[-hx,-hy,hz],[-hx,hy,hz],[-hx,hy,-hz],[-hx,-hy,-hz],.72],
        [[-hx,hy,hz],[hx,hy,hz],[hx,hy,-hz],[-hx,hy,-hz],1],
        [[-hx,-hy,-hz],[hx,-hy,-hz],[hx,-hy,hz],[-hx,-hy,hz],.52],
        [[hx,-hy,hz],[hx,hy,hz],[-hx,hy,hz],[-hx,-hy,hz],.88],
        [[-hx,-hy,-hz],[-hx,hy,-hz],[hx,hy,-hz],[hx,-hy,-hz],.76]
      ];
      const ca=Math.cos(angle), sa=Math.sin(angle);
      for (const face of faces) {
        const shade=face[4];
        const verts=[face[0],face[1],face[2],face[0],face[2],face[3]];
        for (const v of verts) {
          const wx=cx + v[0]*ca + v[2]*sa;
          const wz=cz - v[0]*sa + v[2]*ca;
          outP.push(wx,cy+v[1],wz);
          outC.push(color[0]*shade,color[1]*shade,color[2]*shade);
          outUV.push(.5,.5);
        }
      }
    }

    function getNearbyLocalLights() {
      const moved = !Number.isFinite(lastLightScanX) ||
        (player.x - lastLightScanX) * (player.x - lastLightScanX) +
        (player.z - lastLightScanZ) * (player.z - lastLightScanZ) >= 4;
      // Light source discovery is throttled to every six frames unless the
      // player moves or a block edit changes the local light index.
      if (!localLightCacheDirty && !moved && frameCounter - localLightCacheFrame < 6) {
        return localLightCache;
      }
      lastLightScanX = player.x;
      lastLightScanZ = player.z;
      localLightCacheFrame = frameCounter;
      localLightCacheDirty = false;
      const pcx = floorDiv(Math.floor(player.x), CHUNK_SIZE);
      const pcz = floorDiv(Math.floor(player.z), CHUNK_SIZE);
      const nearby = [];
      // A 5x5 chunk window is enough for all configured light radii. Only
      // indexed light blocks are visited; no full-world voxel scan is performed.
      for (let cz = pcz - 2; cz <= pcz + 2; cz++) {
        for (let cx = pcx - 2; cx <= pcx + 2; cx++) {
          const bucket = lightSourcesByChunk.get(key2(cx, cz));
          if (!bucket) continue;
          for (const source of bucket.values()) {
            let color = 0xffb45c;
            let intensity = 32;
            let range = 10;
            let yOffset = 0.78;
            if (source.id === 102) {
              color = 0xffc16c; intensity = 39; range = 13; yOffset = 0.62;
            } else if (source.id === 114) {
              color = 0xffad52; intensity = 45; range = 15; yOffset = 0.50;
            } else if (source.id === 93) {
              color = 0xb9eaff; intensity = 38; range = 14; yOffset = 0.50;
            } else if (source.id === 124) {
              color = 0xffbd55; intensity = 20; range = 8; yOffset = 0.55;
            } else if (source.id === 144) {
              color = 0xff5a12; intensity = 32; range = 10; yOffset = 0.42;
            }
            const x = source.x + 0.5;
            const y = source.y + yOffset;
            const z = source.z + 0.5;
            const dx = x - player.x;
            const dy = y - (player.y + 1.0);
            const dz = z - player.z;
            const distanceSq = dx * dx + dy * dy + dz * dz;
            if (distanceSq <= (range + 2) * (range + 2)) {
              nearby.push({ x, y, z, color, intensity, range, id: source.id, distanceSq });
            }
          }
        }
      }
      nearby.sort((a, b) => a.distanceSq - b.distanceSq);
      localLightCache = nearby.slice(0, MAX_LOCAL_LIGHTS)
        .map(({ distanceSq, ...light }) => light);
      return localLightCache;
    }

    function renderWorldLightDecorations(localLights) {
      const positions = [], colors = [], uvs = [];
      for (const light of localLights) {
        const x = light.x;
        const y = light.y;
        const z = light.z;
        if (light.id === 12) {
          // Compact torch ember. The previous oversized orange cube could
          // cover a large part of the first-person view when this is a held light.
          const flicker = 0.96 + Math.sin(frameCounter * 0.42 + x * 2.7 + z * 3.9) * 0.04;
          const flameScale = light.held ? 0.34 : 0.58;
          appendRemoteBox([x, y + 0.025, z, 0.055 * flameScale * flicker, 0.105 * flameScale * flicker, 0.055 * flameScale * flicker, 0],
            [1.0, 0.31, 0.045], positions, colors, uvs);
          appendRemoteBox([x, y + 0.045, z, 0.028 * flameScale * flicker, 0.065 * flameScale * flicker, 0.028 * flameScale * flicker, 0],
            [1.0, 0.84, 0.34], positions, colors, uvs);
        } else if (light.id === 144) {
          // Small hot flicker over each nearby lava source; actual light falloff
          // is supplied by the capped point-light pool in the WebGPU renderer.
          const flicker = 0.92 + Math.sin(frameCounter * 0.31 + x * 1.7 + z * 2.1) * 0.08;
          appendRemoteBox([x, y + 0.44, z, 0.12 * flicker, 0.035, 0.12 * flicker, 0],
            [1.0, 0.31, 0.035], positions, colors, uvs);
          appendRemoteBox([x + 0.04, y + 0.47, z - 0.02, 0.045, 0.025, 0.045, 0],
            [1.0, 0.83, 0.22], positions, colors, uvs);
        } else if (light.id === 102) {
          // Lantern cage and the warm glass core; the point light illuminates nearby blocks.
          const iron = [0.20, 0.24, 0.28];
          appendRemoteBox([x, y + 0.12, z, 0.38, 0.045, 0.38, 0], iron, positions, colors, uvs);
          appendRemoteBox([x, y - 0.28, z, 0.38, 0.045, 0.38, 0], iron, positions, colors, uvs);
          for (const ox of [-0.16, 0.16]) for (const oz of [-0.16, 0.16]) {
            appendRemoteBox([x + ox, y - 0.08, z + oz, 0.035, 0.36, 0.035, 0], iron, positions, colors, uvs);
          }
          appendRemoteBox([x, y - 0.08, z, 0.20, 0.28, 0.20, 0],
            [1.0, 0.62, 0.24], positions, colors, uvs);
        }
      }
      threeRenderer.setGeometryLayer('worldLights', positions, colors, uvs);
    }

    function appendHeldTool(entry, outP, outC, outUV, overrideId = null, side = 0) {
      const id = overrideId == null ? (Number(entry.held) || 0) : (Number(overrideId) || 0);
      if (!id) return;
      const a = entry.yaw;
      const handX = entry.x + .43*Math.cos(a) + .08 + side * .34;
      const handY = entry.y + .91;
      const handZ = entry.z - .43*Math.sin(a);
      const wood = [0.48,0.29,0.13];
      const requestedMaterial = String(entry.material || '').toLowerCase();
      const materialPalette = {
        wood:[0.62,0.40,0.21], stone:[0.55,0.57,0.59], iron:[0.80,0.83,0.87],
        gold:[1.00,0.73,0.16], diamond:[0.20,0.88,0.83]
      };
      const materialName = requestedMaterial || (id===19||id===25||id===58||id===61 ? 'wood' :
        id===20||id===26||id===59||id===62 ? 'stone' :
        id===21||id===27||id===60||id===63 ? 'iron' : 'wood');
      const metal = materialPalette[materialName] || materialPalette.iron;
      const sword = id>=25 && id<=27;
      const pick = id>=19 && id<=21;
      const axe = id>=58 && id<=60;
      const shovel = id>=61 && id<=63;
      const toolAngle = a + .58;
      // Handle / grip: visible as a narrow wooden shaft.
      appendRemoteBox([handX,handY+.02,handZ,.075,.62,.075,toolAngle],wood,outP,outC,outUV);
      if (sword) {
        appendRemoteBox([handX,handY+.43,handZ,.105,.48,.10,toolAngle],metal,outP,outC,outUV);
        appendRemoteBox([handX,handY+.17,handZ,.30,.075,.12,toolAngle],wood,outP,outC,outUV);
      } else if (pick) {
        appendRemoteBox([handX,handY+.34,handZ,.48,.11,.12,toolAngle],metal,outP,outC,outUV);
        appendRemoteBox([handX-.19*Math.cos(toolAngle),handY+.28,handZ+.19*Math.sin(toolAngle),.10,.18,.12,toolAngle],metal,outP,outC,outUV);
        appendRemoteBox([handX+.19*Math.cos(toolAngle),handY+.28,handZ-.19*Math.sin(toolAngle),.10,.18,.12,toolAngle],metal,outP,outC,outUV);
      } else if (axe) {
        appendRemoteBox([handX+.10*Math.cos(toolAngle),handY+.32,handZ-.10*Math.sin(toolAngle),.28,.25,.13,toolAngle],metal,outP,outC,outUV);
      } else if (shovel) {
        appendRemoteBox([handX,handY+.38,handZ,.20,.25,.13,toolAngle],metal,outP,outC,outUV);
      } else if (BLOCKS[id]) {
        appendRemoteBox([handX,handY+.18,handZ,.22,.22,.22,toolAngle],BLOCKS[id].color||[.7,.7,.7],outP,outC,outUV);
      }
    }

    function renderRemotePlayers() {
      if (!remotePlayers.size && !itemDrops.length) {
        nameTagLayer.style.display='none';
        if (threeRenderer) {
          threeRenderer.setGeometryLayer('remotePlayers', [], [], []);
          threeRenderer.setPlayerActorLayer('remote', []);
          threeRenderer.setItemDropLayer([], [], []);
        }
        return;
      }
      nameTagLayer.style.display=remotePlayers.size ? 'block' : 'none';
      const positions=[],colors=[],uvs=[],actors=[],itemPositions=[],itemColors=[],itemUVs=[];
      for(const d of itemDrops){
        const bob=Math.sin(performance.now()*.006+d.age*3)*.045,definition=BLOCKS[d.id],angle=d.age*1.3;
        if(definition&&definition.solid)appendDropBlockBox([d.x,d.y+bob,d.z,.24,.24,.24,angle],d.id,itemPositions,itemColors,itemUVs);
        else appendDropSprite(d.x,d.y+bob-.10,d.z,d.id,angle,itemPositions,itemColors,itemUVs);
      }
      const now = performance.now() * .001;
      for (const [playerKey,entry] of remotePlayers.entries()) {
        const skin = entry.skin || [.82,.62,.46];
        const shirt = entry.shirt || [.20,.48,.72];
        const x=entry.x, y=entry.y, z=entry.z, a=entry.yaw;
        const rawSpeed = Math.max(0, Number(entry.velocity) || 0);
        const animDt = entry.lastAnimTime ? Math.max(0, Math.min(.05, now-entry.lastAnimTime)) : 0;
        entry.lastAnimTime=now;
        const speedBlend = 1 - Math.exp(-animDt * 8);
        entry.animSpeed = Number.isFinite(entry.animSpeed)
          ? entry.animSpeed + (rawSpeed - entry.animSpeed) * speedBlend
          : rawSpeed;
        const movingTarget = entry.animSpeed > .07 ? 1 : 0;
        entry.walkBlend = (entry.walkBlend || 0) + (movingTarget - (entry.walkBlend || 0)) * (1 - Math.exp(-animDt * 12));
        entry.walkPhase=(entry.walkPhase||0)+Math.min(7,entry.animSpeed)*animDt*1.7;
        const stride=Math.sin(entry.walkPhase)*.16*entry.walkBlend;
        const armSwing=Math.sin(entry.walkPhase+Math.PI)*.10*entry.walkBlend;
        const bob=Math.abs(Math.sin(entry.walkPhase))*.012*entry.walkBlend;
        const skinKey = String(entry.skinName || 'classic');
        actors.push({
          id:playerKey,x,y,z,yaw:a,skin:skinKey,skinColor:skin,stride,armSwing,bob,
          shirtColor:entry.shirtColor||shirt,pantsColor:entry.pantsColor||null,
          held:Number(entry.held)||0,offhand:Number(entry.offhand)||0,
          mainMaterial:String(entry.material||''),offhandMaterial:String(entry.offhandMaterial||''),
          mainIsBlock:!!(BLOCKS[Number(entry.held)]&&BLOCKS[Number(entry.held)].solid),
          offhandIsBlock:!!(BLOCKS[Number(entry.offhand)]&&BLOCKS[Number(entry.offhand)].solid)
        });
        const clipX=currentMVP[0]*x+currentMVP[4]*(y+2.05)+currentMVP[8]*z+currentMVP[12];
        const clipY=currentMVP[1]*x+currentMVP[5]*(y+2.05)+currentMVP[9]*z+currentMVP[13];
        const clipW=currentMVP[3]*x+currentMVP[7]*(y+2.05)+currentMVP[11]*z+currentMVP[15];
        if (clipW>.08) {
          const sx=(clipX/clipW*.5+.5)*(canvas.clientWidth||canvas.width);
          const sy=(.5-clipY/clipW*.5)*(canvas.clientHeight||canvas.height);
          entry.tag.style.display=(sx>=-80&&sx<=(canvas.clientWidth||canvas.width)+80&&sy>=-40&&sy<=(canvas.clientHeight||canvas.height)+20)?'block':'none';
          entry.tag.style.left=sx+'px'; entry.tag.style.top=sy+'px';
        } else entry.tag.style.display='none';
      }
      if (threeRenderer) {
        threeRenderer.setGeometryLayer('remotePlayers',positions,colors,uvs);
        threeRenderer.setPlayerActorLayer('remote',actors);
        threeRenderer.setItemDropLayer(itemPositions,itemColors,itemUVs);
      }
    }
    let localAvatarLastPosition = null;
    let localAvatarWalkPhase = 0;
    let localAvatarLastFrameTime = 0;
    let localAvatarSpeed = 0;
    let localAvatarMovementBlend = 0;
    let localAvatarSprintBlend = 0;
    let localAvatarCrouchBlend = 0;
    let localAvatarPose = { walkBlend:0, walkPhase:0, sprint:0, crouch:0, jump:0, attack:0, stride:0, armSwing:0, bob:0, bodyLean:0, actionSwing:0 };
    function renderLocalAvatar() {
      // Travel distance controls cadence; pose channels are shared with the
      // first-person arms so both camera modes use the same movement feel.
      const currentPosition = { x: player.x, z: player.z };
      const now = performance.now();
      const animDt = localAvatarLastFrameTime
        ? clamp((now - localAvatarLastFrameTime) * 0.001, 0, 0.12)
        : 0;
      localAvatarLastFrameTime = now;
      let movedDistance = 0;
      if (localAvatarLastPosition) {
        movedDistance = Math.hypot(
          currentPosition.x - localAvatarLastPosition.x,
          currentPosition.z - localAvatarLastPosition.z
        );
      }
      localAvatarLastPosition = currentPosition;
      const plausibleTravel = movedDistance <= Math.max(0.85, animDt * 10);
      const measuredSpeed = plausibleTravel && animDt > 0.001
        ? clamp(movedDistance / animDt, 0, 9.5)
        : 0;
      localAvatarSpeed += (measuredSpeed - localAvatarSpeed) * (1 - Math.exp(-animDt * 9));
      localAvatarWalkPhase += localAvatarSpeed * animDt * 1.45;
      const movingTarget = localAvatarSpeed > 0.16 ? 1 : 0;
      localAvatarMovementBlend += (movingTarget - localAvatarMovementBlend) * (1 - Math.exp(-animDt * 11));
      const sprintTarget = isSprinting() && !keys.has('shift') && localAvatarMovementBlend > 0.04 ? 1 : 0;
      localAvatarSprintBlend += (sprintTarget - localAvatarSprintBlend) * (1 - Math.exp(-animDt * 9));
      const crouchTarget = keys.has('shift') && !(fly && mode === 'creative') ? 1 : 0;
      localAvatarCrouchBlend += (crouchTarget - localAvatarCrouchBlend) * (1 - Math.exp(-animDt * 12));
      const jump = fly && mode === 'creative'
        ? Math.max(-1, Math.min(1, ((keys.has(' ') ? 1 : 0) - (keys.has('shift') ? 1 : 0)) * 0.45))
        : Math.max(-1, Math.min(1, verticalVelocity / 7.1));
      const stride = Math.sin(localAvatarWalkPhase) * (.29 + .05 * localAvatarSprintBlend) * localAvatarMovementBlend;
      const armSwing = Math.sin(localAvatarWalkPhase + Math.PI) * (.23 + .05 * localAvatarSprintBlend) * localAvatarMovementBlend;
      const bob = Math.abs(Math.sin(localAvatarWalkPhase * 2)) * (.012 + .004 * localAvatarSprintBlend) * localAvatarMovementBlend + Math.max(0, jump) * .014;
      const attackAge = playerAttackStartedAt ? (now - playerAttackStartedAt) / 340 : 1;
      const attackProgress = playerAttackStartedAt && attackAge >= 0 && attackAge < 1 ? attackAge : 0;
      if (playerAttackStartedAt && attackAge >= 1) playerAttackStartedAt = 0;
      const attackPulse = Math.sin(attackProgress * Math.PI);
      const actionSwing = breakHeld ? (-.20 + Math.sin(now * .014) * .12) : eatState ? -.14 : attackPulse * .72;
      const bodyLean = .018 * localAvatarMovementBlend + .045 * localAvatarSprintBlend + Math.max(0, jump) * .025;
      localAvatarPose = {
        walkBlend:localAvatarMovementBlend, walkPhase:localAvatarWalkPhase,
        sprint:localAvatarSprintBlend, crouch:localAvatarCrouchBlend, jump,
        attack:attackProgress, stride, armSwing, bob, bodyLean, actionSwing
      };
      if (!threeRenderer || cameraViewMode === 0) {
        if (threeRenderer) threeRenderer.setPlayerActorLayer('local', []);
        return;
      }
      const mainHeldId = inventory[selectedSlot] && inventory[selectedSlot].count > 0
        ? Number(inventory[selectedSlot].id) || 0 : 0;
      const offHeldId = Number(offhandSlot.id) || 0;
      threeRenderer.setPlayerActorLayer('local', [{
        id:'local', x:player.x, y:player.y, z:player.z, yaw,
        skin:String(options.playerSkin || 'classic'), stride, armSwing, bob,
        bodyLean, jump, crouch:localAvatarCrouchBlend, actionSwing,
        held:mainHeldId,offhand:offHeldId,
        mainMaterial:BLOCKS[mainHeldId]&&BLOCKS[mainHeldId].material||'',
        offhandMaterial:BLOCKS[offHeldId]&&BLOCKS[offHeldId].material||'',
        mainIsBlock:!!(BLOCKS[mainHeldId]&&BLOCKS[mainHeldId].solid),
        offhandIsBlock:!!(BLOCKS[offHeldId]&&BLOCKS[offHeldId].solid)
      }]);
    }
    function renderLocalHeldItem() {
      // The WebGPU view model renders both hands and held items as 3D meshes.
    }

    function updateRemotePlayers(dt) {
      // Render remote clients slightly behind real time and interpolate between
      // timestamped network snapshots. This avoids the visible 8-10 Hz stepping.
      const now = performance.now();
      const renderAt = now - 135;
      for (const entry of remotePlayers.values()) {
        const samples = entry.samples || [];
        if (samples.length >= 2) {
          let a = samples[0], b = samples[1];
          for (let i = 0; i < samples.length - 1; i++) {
            if (samples[i].t <= renderAt && samples[i + 1].t >= renderAt) { a = samples[i]; b = samples[i + 1]; break; }
            if (samples[i + 1].t < renderAt) { a = samples[i + 1]; b = samples[Math.min(i + 2, samples.length - 1)]; }
          }
          const span = Math.max(1, b.t - a.t);
          const f = Math.max(0, Math.min(1, (renderAt - a.t) / span));
          const nx = a.x + (b.x - a.x) * f;
          const ny = a.y + (b.y - a.y) * f;
          const nz = a.z + (b.z - a.z) * f;
          const deltaYaw = ((b.yaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          const targetYaw = a.yaw + deltaYaw * f;
          const distance = Math.hypot(b.x - a.x, b.z - a.z);
          const sampleSpeed = distance / (span / 1000);
          const verticalSpeed = (b.y - a.y) / (span / 1000);
          entry.velocity = (entry.velocity || 0) * 0.72 + Math.min(7, sampleSpeed) * 0.28;
          entry.verticalVelocity = (Number(entry.verticalVelocity) || 0) * 0.62 + Math.max(-28, Math.min(8, verticalSpeed)) * 0.38;
          entry.x = nx; entry.y = ny; entry.z = nz; entry.yaw = targetYaw;
        } else {
          const blend = 1 - Math.exp(-Math.min(.1, dt) * 10);
          entry.verticalVelocity *= 0.82;
          entry.x += (entry.tx - entry.x) * blend;
          entry.y += (entry.ty - entry.y) * blend;
          entry.z += (entry.tz - entry.z) * blend;
          let delta = ((entry.tyaw - entry.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          entry.yaw += delta * blend;
          entry.velocity *= 0.85;
        }
        while (samples.length > 2 && samples[1].t < renderAt - 250) samples.shift();
      }
    }

    function applyRemoteBlock(x,y,z,id) {
      applyingRemoteBlock=true;
      try { return setBlock(x,y,z,id,true); }
      finally { applyingRemoteBlock=false; }
    }

    function renderAnimals() {
      if (!threeRenderer || !threeRenderer.setAnimalModels) return;
      threeRenderer.setAnimalModels(animals.map((animal,index)=>({
        uid: animal.id || animal.uid || (animal.type + '-' + index),
        type: animal.modEntity ? 'mod_entity' : animal.type,
        model: animal.model || '', color: animal.color || null, scale: animal.scale || 1,
        profession: animal.profession || 'farmer', greet: !!animal.greet, animTime: animalClock,
        x: animal.x, y: animal.y, z: animal.z, yaw: animal.yaw || 0, walk: animal.walk || 0
      })));
    }

    const CRACK_PATHS = [
      [[0.50,0.50],[0.36,0.38],[0.43,0.22],[0.28,0.08]],
      [[0.50,0.50],[0.65,0.39],[0.58,0.25],[0.76,0.12]],
      [[0.50,0.50],[0.43,0.66],[0.27,0.73],[0.18,0.93]],
      [[0.50,0.50],[0.62,0.62],[0.73,0.70],[0.86,0.88]],
      [[0.36,0.38],[0.22,0.34],[0.10,0.42]],
      [[0.65,0.39],[0.80,0.42],[0.92,0.35]],
      [[0.43,0.66],[0.40,0.83],[0.48,0.96]],
      [[0.62,0.62],[0.64,0.82],[0.57,0.94]]
    ];

    function renderBreakingCracks() {
      if (!breakTarget || !breakHeld || breakProgress <= 0) {
        if (threeRenderer) threeRenderer.setLineLayer('breakingCracks', []);
        return;
      }
      const hit = breakTarget;
      const normal = [hit.nx, hit.ny, hit.nz];
      const paths = CRACK_PATHS;
      const visiblePaths = Math.max(1, Math.ceil((breakProgress / currentBreakDuration) * paths.length));
      const positions = [];
      for (let p = 0; p < visiblePaths; p++) {
        const path = paths[p];
        for (let i = 0; i < path.length - 1; i++) {
          for (let j = 0; j < 2; j++) {
            const point = path[i + j];
            let x, y, z;
            if (normal[0] !== 0) {
              x = hit.x + (normal[0] > 0 ? 1.003 : -0.003);
              y = hit.y + point[1]; z = hit.z + point[0];
            } else if (normal[1] !== 0) {
              x = hit.x + point[0];
              y = hit.y + (normal[1] > 0 ? 1.003 : -0.003); z = hit.z + point[1];
            } else {
              x = hit.x + point[0]; y = hit.y + point[1];
              z = hit.z + (normal[2] > 0 ? 1.003 : -0.003);
            }
            positions.push(x, y, z);
          }
        }
      }
      if (threeRenderer) threeRenderer.setLineLayer('breakingCracks', positions);
    }

    function respawn() {
      health = 20;
      hunger = 20;
      dead = false;
      player.x = 0.5;
      player.z = 0.5;
      player.y = voidWorld ? 20 : heightAt(0, 0) + 2;
      verticalVelocity = 0;
      liftPlayerOutOfBlocks();
      showMessage('You respawned');
      updateUI();
    }

    function damage(amount) {
      if (mode === 'creative' || dead) return;
      const mitigation = Math.min(0.56, armorPoints() * 0.08);
      const reduced = Math.max(0.2, amount * (1 - mitigation));
      health = Math.max(0, health - reduced);
      if (health <= 0) {
        dead = true;
        showMessage('You fainted — press R to respawn');
      }
      updateUI();
    }

    function updateSurvival(dt) {
      if (mode !== 'survival' || dead) return;
      lastHungerTick += dt;
      if (lastHungerTick > 12) {
        lastHungerTick = 0;
        hunger = Math.max(0, hunger - 1);
        if (hunger === 0) damage(1);
        else if (hunger > 16 && health < 20) health = Math.min(20, health + 1);
        updateUI();
      }
    }

    function updateCactusContact(dt) {
      if (mode !== 'survival' || dead) return;
      cactusDamageTimer = Math.max(0, cactusDamageTimer - dt);
      if (cactusDamageTimer > 0) return;
      const minX = Math.floor(player.x - player.radius - 0.16);
      const maxX = Math.floor(player.x + player.radius + 0.16);
      const minZ = Math.floor(player.z - player.radius - 0.16);
      const maxZ = Math.floor(player.z + player.radius + 0.16);
      const minY = Math.floor(player.y + 0.08);
      const maxY = Math.floor(player.y + player.height - 0.08);
      for (let y = minY; y <= maxY; y++) {
        for (let z = minZ; z <= maxZ; z++) {
          for (let x = minX; x <= maxX; x++) {
            if (getLoadedBlock(x, y, z) !== 30) continue;
            const nearestX = clamp(player.x, x, x + 1);
            const nearestZ = clamp(player.z, z, z + 1);
            const dx = player.x - nearestX;
            const dz = player.z - nearestZ;
            if (dx * dx + dz * dz <= (player.radius + 0.12) ** 2) {
              cactusDamageTimer = 1.0;
              damage(1);
              showMessage('Ouch! Cactus needles');
              return;
            }
          }
        }
      }
    }

    function playerIsInWater() {
      const bx = Math.floor(player.x);
      const bz = Math.floor(player.z);
      const samples = [player.y + 0.18, player.y + 0.72, player.y + 1.28];
      return samples.some(sampleY => isWaterBlock(getLoadedBlock(bx, Math.floor(sampleY), bz)));
    }

    function updatePlayer(dt) {
      if (paused || inventoryOpen || dead) return;
      const beforeX = player.x;
      const beforeZ = player.z;
      const inWater = playerIsInWater();
      const forwardKey = keys.has('w') || keys.has('arrowup');
      const backKey = keys.has('s') || keys.has('arrowdown');
      const leftKey = keys.has('a') || keys.has('arrowleft');
      const rightKey = keys.has('d') || keys.has('arrowright');
      let forward = (forwardKey ? 1 : 0) - (backKey ? 1 : 0) - joystickVector.y;
      let side = (rightKey ? 1 : 0) - (leftKey ? 1 : 0) + joystickVector.x;
      const magnitude = Math.hypot(forward, side);
      if (magnitude > 1) { forward /= magnitude; side /= magnitude; }
      const sneaking = keys.has('shift') && !(fly && mode === 'creative');
      const sprinting = isSprinting() && !sneaking;
      const speed = moveSpeed * (sprinting ? 1.45 : 1) * (sneaking ? 0.48 : 1) * (inWater && !(fly && mode === 'creative') ? 0.62 : 1);
      const dx = (Math.sin(yaw) * forward + Math.cos(yaw) * side) * speed * dt;
      const dz = (-Math.cos(yaw) * forward + Math.sin(yaw) * side) * speed * dt;

      if (fly && mode === 'creative') {
        const vertical = (keys.has(' ') ? 1 : 0) - (keys.has('shift') ? 1 : 0);
        player.x += dx;
        player.z += dz;
        player.y += vertical * speed * dt;
        player.y = clamp(player.y, WORLD_MIN_Y + 2, WORLD_MAX_Y - 2);
      } else {
        const nextX = player.x + dx;
        if (!collidesAt(nextX, player.y, player.z)) player.x = nextX;
        const nextZ = player.z + dz;
        if (!collidesAt(player.x, player.y, nextZ)) player.z = nextZ;

        if (inWater) {
          // Gentle buoyancy and slower movement make rivers traversable without
          // needing a heavy fluid simulation or extra entity state.
          if (keys.has(' ')) verticalVelocity = Math.min(3.2, verticalVelocity + 15 * dt);
          else verticalVelocity = Math.max(-2.4, verticalVelocity - 4.5 * dt);
          onGround = false;
        } else {
          if (keys.has(' ') && onGround) {
            verticalVelocity = 7.1;
            onGround = false;
          }
          // A terminal fall speed plus short collision substeps prevents the
          // player tunnelling through the floor after a long fall.
          verticalVelocity = Math.max(-28, verticalVelocity - 19 * dt);
        }
        const verticalDelta = verticalVelocity * dt;
        const verticalSteps = Math.max(1, Math.ceil(Math.abs(verticalDelta) / 0.25));
        let verticalCollision = false;
        for (let step = 0; step < verticalSteps; step++) {
          const previousY = player.y;
          const candidateY = previousY + verticalDelta / verticalSteps;
          if (!collidesAt(player.x, candidateY, player.z)) {
            player.y = candidateY;
            continue;
          }

          verticalCollision = true;
          if (verticalVelocity < 0) {
            // Only a top face crossed during this downward step can ground the
            // player. Side-wall overlap must not snap feet onto another block.
            const landingY = findLandingSurface(player.x, player.z, previousY, candidateY);
            if (landingY !== null && !collidesAt(player.x, landingY, player.z)) {
              player.y = landingY;
              onGround = true;
            } else {
              player.y = previousY;
              onGround = false;
            }
          } else {
            // Ceiling collision: stop at the last clear position.
            player.y = previousY;
            onGround = false;
          }
          verticalVelocity = 0;
          break;
        }
        if (!verticalCollision) onGround = false;
      }
      if (player.y < WORLD_MIN_Y + 1 && !dead) {
        // The void is lethal in every mode, including Creative; ordinary damage
        // is intentionally disabled there, so set the death state directly.
        health = 0;
        dead = true;
        showMessage('You fell into the void');
        updateUI();
      }
      const moved = Math.hypot(player.x - beforeX, player.z - beforeZ) > 0.001;
      updateFootsteps(dt, moved);
      const travelX = player.x - beforeX;
      const travelZ = player.z - beforeZ;
      const travelLength = Math.hypot(travelX, travelZ);
      if (travelLength > 0.0005) {
        const targetX = travelX / travelLength;
        const targetZ = travelZ / travelLength;
        const directionBlend = 1 - Math.exp(-dt * 9);
        chunkTravelX += (targetX - chunkTravelX) * directionBlend;
        chunkTravelZ += (targetZ - chunkTravelZ) * directionBlend;
        const directionLength = Math.hypot(chunkTravelX, chunkTravelZ) || 1;
        chunkTravelX /= directionLength;
        chunkTravelZ /= directionLength;
      }
      camera.x = player.x;
      camera.y = player.y + 1.62;
      camera.z = player.z;
    }

    function update(dt) {
      if (!running || paused) return;
      // Run collision/movement on a fixed 60 Hz simulation step. Rendering
      // can run at a variable refresh rate without feeding jitter into physics.
      playerStepAccumulator = Math.min(0.10, playerStepAccumulator + dt);
      const playerStep = 1 / 60;
      let playerSteps = 0;
      while (playerStepAccumulator >= playerStep && playerSteps < 3) {
        updatePlayer(playerStep);
        playerStepAccumulator -= playerStep;
        playerSteps++;
      }
      if (playerSteps === 3 && playerStepAccumulator > playerStep * 3) {
        playerStepAccumulator = playerStep * 3;
      }
      updateSurvival(dt);
      updateJourneyDiscovery(dt);
      updateCactusContact(dt);
      updateBreaking(dt);
      updatePlacement(dt);
      if (!voidWorld) {
        updateAnimals(dt);
        updateAnimalSpawning(dt);
      }
      updateFurnace(dt);
      updateEating(dt);
      updateNearbyWaterSeedScan();
      simulateWater(dt);
      updateRemotePlayers(dt);
      updateItemDrops(dt);
      worldTime = (worldTime + dt / 1200) % 1;
      // Terrain and mesh work both advance in bounded slices every frame.
      processChunkGeneration();
      prepareChunkMeshes();
      chunkPrepareTimer += dt;
      if (chunkPrepareTimer >= 0.11) {
        chunkPrepareTimer %= 0.11;
        prepareVisibleChunks();
      }
    }

    function calculateFogRange() {
      const distance = renderDistance * CHUNK_SIZE;
      if (fogMode === 'off') return [100000, 100001];
      if (fogMode === 'light') return [Math.max(8, distance * 0.72), Math.max(18, distance * 1.18)];
      if (fogMode === 'dense') return [Math.max(4, distance * 0.28), Math.max(12, distance * 0.78)];
      return [Math.max(7, distance * 0.48), Math.max(16, distance * 0.98)];
    }

    function render() {
      if (!threeRendererActive || !threeRenderer) return;
      const width = Math.max(1, canvas.clientWidth || canvas.width || 1);
      const height = Math.max(1, canvas.clientHeight || canvas.height || 1);
      const dpr = Math.min(Math.min(global.devicePixelRatio || 1, 1.6) * renderScale, 1.8);
      const pixelWidth = Math.floor(width * dpr);
      const pixelHeight = Math.floor(height * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      const sunHeight = Math.sin(worldTime * Math.PI * 2);
      const daylightPosition = clamp((sunHeight + 0.18) / 0.46, 0, 1);
      const daylightSmooth = daylightPosition * daylightPosition * (3 - 2 * daylightPosition);
      const daylight = 0.035 + daylightSmooth * 0.965;
      const twilightPosition = clamp(1 - Math.abs(sunHeight) / 0.42, 0, 1);
      const twilight = twilightPosition * twilightPosition * (3 - 2 * twilightPosition);
      // Brighter daytime and a readable blue night sky, while retaining a
      // warmer horizon during dawn and dusk.
      const skyNight = [0.035, 0.065, 0.13];
      // A more saturated, bright blue gives daytime a clear open-sky appearance.
      const skyDay = [0.48, 0.76, 1.00];
      const skyDawn = [0.98, 0.48, 0.31];
      const skyMix = skyNight.map((v, i) =>
        v + (skyDay[i] - v) * daylight + (skyDawn[i] - skyNight[i]) * twilight * 0.26
      );
      activeFogColor = skyMix;
      const fogRange = calculateFogRange();
      activeFogStart = fogRange[0];
      activeFogEnd = fogRange[1];
      const direction = getDirection();
      if (cameraViewMode === 0) {
        renderCamera.x = camera.x;
        renderCamera.y = camera.y;
        renderCamera.z = camera.z;
      } else {
        const target = { x: player.x, y: player.y + 1.30, z: player.z };
        const distance = 4.4;
        const sign = cameraViewMode === 1 ? -1 : 1;
        const desired = {
          x: target.x + Math.sin(yaw) * distance * sign,
          y: target.y + 1.0,
          z: target.z - Math.cos(yaw) * distance * sign
        };
        let safeT = 1;
        for (let step = 1; step <= 9; step++) {
          const t = step / 9;
          const sx = target.x + (desired.x - target.x) * t;
          const sy = target.y + (desired.y - target.y) * t;
          const sz = target.z + (desired.z - target.z) * t;
          const block = getLoadedBlock(Math.floor(sx), Math.floor(sy), Math.floor(sz));
          if (block && BLOCKS[block] && BLOCKS[block].solid) {
            safeT = Math.max(0.18, t - 0.10);
            break;
          }
        }
        renderCamera.x = target.x + (desired.x - target.x) * safeT;
        renderCamera.y = target.y + (desired.y - target.y) * safeT;
        renderCamera.z = target.z + (desired.z - target.z) * safeT;
      }
      activeRenderCamera = renderCamera;
      const targetPoint = cameraViewMode === 1
        ? [player.x + direction[0] * 2.4, player.y + 1.20 + direction[1] * 1.6, player.z + direction[2] * 2.4]
        : cameraViewMode === 2
          ? [player.x, player.y + 1.28, player.z]
          : [camera.x + direction[0], camera.y + direction[1], camera.z + direction[2]];
      const view = mat4LookAt([renderCamera.x, renderCamera.y, renderCamera.z], targetPoint, [0, 1, 0]);
      const projection = mat4Perspective(fieldOfView * Math.PI / 180, canvas.width / canvas.height, 0.08, 190);
      currentMVP = mat4Multiply(projection, view);

      renderLocalAvatar();
      renderRemotePlayers();
      renderAnimals(yaw);
      renderBreakingCracks();
      renderLocalHeldItem();

      // A held torch is a real local light, including when it occupies the
      // offhand. Keep one slot free so it is not displaced by placed lights.
      const mainHeldId = inventory[selectedSlot] && inventory[selectedSlot].count > 0
        ? Number(inventory[selectedSlot].id) || 0 : 0;
      const offHeldId = Number(offhandSlot.id) || 0;
      const handTorch = mainHeldId === 12 || offHeldId === 12;
      const localLights = voidWorld ? [] : getNearbyLocalLights().slice(
        0, handTorch ? MAX_LOCAL_LIGHTS - 1 : MAX_LOCAL_LIGHTS
      );
      if (handTorch && cameraViewMode === 0 && !voidWorld) {
        localLights.unshift({
          x: renderCamera.x + direction[0] * 0.42,
          y: renderCamera.y + direction[1] * 0.42 - 0.04,
          z: renderCamera.z + direction[2] * 0.42,
          color: 0xffb45c, intensity: 30, range: 9, id: 12, held: true
        });
      }

      // Determine whether opaque blocks cover the player's sky column. This
      // keeps open shafts bright but makes sealed caves depend on local lights.
      const playerBlockX = Math.floor(player.x), playerBlockZ = Math.floor(player.z);
      const eyeY = player.y + 1.62;
      const surfaceY = heightAt(playerBlockX, playerBlockZ);
      let underground = false;
      if (!voidWorld && eyeY < surfaceY - 1.0) {
        const scanTop = Math.min(WORLD_MAX_Y, Math.ceil(surfaceY));
        for (let scanY = Math.floor(eyeY) + 1; scanY <= scanTop; scanY++) {
          const coverId = getLoadedBlock(playerBlockX, scanY, playerBlockZ);
          if (coverId && !isWaterBlock(coverId) && isOpaque(coverId)) {
            underground = true;
            break;
          }
        }
      }

      renderWorldLightDecorations(localLights);
      threeRenderer.renderFrame({
        width: canvas.width, height: canvas.height, fov: fieldOfView,
        camPos: renderCamera, targetPos: targetPoint, playerPos: player,
        skyMix, fogColor: activeFogColor, fogStart: activeFogStart,
        fogEnd: activeFogEnd, worldTime, daylight, brightnessMode, underground,
        colorProfile, shaderTime: frameCounter / 60, fogEnabled: fogMode !== 'off',
        renderDistance, chunkSize: CHUNK_SIZE,
        localLights,
        heldItems: {
          mainId: mainHeldId,
          offhandId: offHeldId,
          mainMaterial: BLOCKS[mainHeldId] && BLOCKS[mainHeldId].material || '',
          offhandMaterial: BLOCKS[offHeldId] && BLOCKS[offHeldId].material || '',
          mainIsBlock: !!(BLOCKS[mainHeldId] && BLOCKS[mainHeldId].solid),
          offhandIsBlock: !!(BLOCKS[offHeldId] && BLOCKS[offHeldId].solid),
          firstPerson: cameraViewMode === 0,
          action: eatState ? 'eat' : breakHeld ? 'mine' : placeHeld ? 'place' : localAvatarPose.attack > 0 ? 'attack' : 'idle',
          actionProgress: eatState ? clamp(eatState.elapsed / eatState.duration,0,1) : localAvatarPose.attack,
          walkBlend: localAvatarPose.walkBlend, walkPhase: localAvatarPose.walkPhase,
          sprint: localAvatarPose.sprint, crouch: localAvatarPose.crouch, jump: localAvatarPose.jump,
          skin: String(options.playerSkin || 'classic')
        },
        breakTarget: breakHeld ? breakTarget : null
      });
    }

    function reportEngineError(stage, error) {
      engineErrorCount++;
      const message = error && error.message ? String(error.message) : String(error);
      const stack = error && error.stack ? String(error.stack) : message;
      lastEngineError = { stage, message: message.slice(0, 240), stack: stack.slice(0, 1200), at: Date.now() };
      const now = Date.now();
      if (now - lastErrorLogAt > 1200) {
        lastErrorLogAt = now;
        try { console.error('[PicoCraft] ' + stage + ' failed:', error); } catch (_) {}
      }
    }

    function setDiagnosticsVisible(value) {
      diagnosticsVisible = !!value;
      if (debugOverlayElement) debugOverlayElement.hidden = !diagnosticsVisible;
      if (diagnosticsVisible) updateDebugOverlay(true);
      return diagnosticsVisible;
    }

    function toggleDiagnostics() {
      return setDiagnosticsVisible(!diagnosticsVisible);
    }

    function cycleCameraView() {
      cameraViewMode = (cameraViewMode + 1) % 3;
      const labels = ['First person', 'Third person (rear)', 'Third person (front)'];
      showMessage('Camera: ' + labels[cameraViewMode]);
      return cameraViewMode;
    }

    function runLocalDiagnostics() {
      const results = [];
      const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
      check('Player and camera positions are finite',
        [player.x, player.y, player.z, camera.x, camera.y, camera.z].every(Number.isFinite));
      check('Camera view mode is valid', cameraViewMode >= 0 && cameraViewMode <= 2);
      check('Water level IDs round-trip',
        Array.from({ length: 8 }, (_, level) => waterLevelOf(waterBlockForLevel(level)) === level).every(Boolean));
      check('Water frontier stays within its cap', waterFrontier.size <= MAX_WATER_FRONTIER);

      const savedFrontier = Array.from(waterFrontier);
      let priorityStressPassed = false;
      try {
        waterFrontier.clear();
        const px = Math.floor(player.x), pz = Math.floor(player.z), py = Math.floor(player.y);
        let added = 0;
        for (let dx = -WATER_ACTIVE_DISTANCE; dx <= WATER_ACTIVE_DISTANCE && added < MAX_WATER_FRONTIER; dx++) {
          for (let dz = -WATER_ACTIVE_DISTANCE; dz <= WATER_ACTIVE_DISTANCE && added < MAX_WATER_FRONTIER; dz++) {
            if (queueWaterCell(px + dx, py, pz + dz)) added++;
          }
        }
        const nearKey = key3(px, py, pz);
        queueWaterCell(px, py, pz);
        priorityStressPassed = waterFrontier.size <= MAX_WATER_FRONTIER && waterFrontier.has(nearKey);
      } catch (_) {
        priorityStressPassed = false;
      } finally {
        waterFrontier.clear();
        for (const key of savedFrontier) waterFrontier.add(key);
      }
      check('Water queue prioritises nearby sources under load', priorityStressPassed);

      const expectedChunkLength = CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE;
      const chunksValid = Array.from(chunks.values()).every(chunk =>
        chunk.blocks && chunk.blocks.length === expectedChunkLength
      );
      check('Loaded chunk storage is valid', chunksValid);
      return results;
    }

    function updateDebugOverlay(force = false) {
      if (!diagnosticsVisible || !debugOverlayElement) return;
      const now = Date.now();
      if (!force && now - lastDebugRefresh < 500) return;
      lastDebugRefresh = now;
      let pendingMeshes = 0;
      for (const chunk of chunks.values()) if (chunk.generationComplete && (chunk.needsMesh || chunk.meshBuild)) pendingMeshes++;
      const cx = floorDiv(Math.floor(player.x), CHUNK_SIZE);
      const cz = floorDiv(Math.floor(player.z), CHUNK_SIZE);
      const scanProgress = waterSeedChunks.length
        ? (waterSeedChunkIndex * CHUNK_SIZE * CHUNK_SIZE + waterSeedColumnIndex) + '/' + (waterSeedChunks.length * CHUNK_SIZE * CHUNK_SIZE)
        : 'idle';
      const lines = [
        'FPS: ' + fps + '   Frame: ' + lastFrameMs.toFixed(1) + ' ms',
        'Position: ' + player.x.toFixed(2) + ', ' + player.y.toFixed(2) + ', ' + player.z.toFixed(2),
        'Chunk: ' + cx + ', ' + cz + '   Loaded: ' + chunks.size,
        'Generation queue: ' + chunkGenerationQueue.length + ' pending',
        'Mesh rebuilds: ' + pendingMeshes,
        'Water queue: ' + waterFrontier.size + '/' + MAX_WATER_FRONTIER + '   Scan: ' + scanProgress,
        'Entities: animals ' + animals.length + ' · remote ' + remotePlayers.size + ' · drops ' + itemDrops.length,
        'Renderer: ' + renderingBackend,
        'Errors: ' + engineErrorCount + (lastEngineError ? '   Last: ' + lastEngineError.stage + ' — ' + lastEngineError.message : '')
      ];
      debugOverlayElement.querySelector('#pc-debug-data').textContent = lines.join('\n');
    }

    function frame(time) {
      if (!running) return;
      try {
        const rawFrameMs = lastFrame ? Math.max(0, time - lastFrame) : 16;
        const dt = Math.min(0.05, rawFrameMs / 1000);
        lastFrame = time;
        lastFrameMs = rawFrameMs;
        chunkWorkScale = rawFrameMs > 34 ? 0.35 : rawFrameMs > 24 ? 0.60 : rawFrameMs > 18 ? 0.85 : 1;
        frameCounter++;
        fpsFrames++;
        fpsTime += dt;
        if (fpsTime >= 0.5) {
          fps = Math.round(fpsFrames / fpsTime);
          fpsFrames = 0;
          fpsTime = 0;
        }
        try { update(dt); } catch (error) { reportEngineError('update', error); }
        try { render(); } catch (error) { reportEngineError('render', error); }
        if (frameCounter % 15 === 0) {
          try { updateUI(); } catch (error) { reportEngineError('ui', error); }
        }
        if (diagnosticsVisible) updateDebugOverlay();
      } catch (error) {
        reportEngineError('frame', error);
      } finally {
        if (running) {
          try { animationFrame = global.requestAnimationFrame(frame); }
          catch (error) { reportEngineError('scheduler', error); }
        }
      }
    }

    function tradeWithNearbyVillager() {
      if (paused || inventoryOpen || dead) return false;
      const villager = animals.filter(a => a.type === 'villager')
        .sort((a,b) => Math.hypot(a.x-player.x,a.z-player.z) - Math.hypot(b.x-player.x,b.z-player.z))[0];
      if (!villager || Math.hypot(villager.x-player.x, villager.z-player.z) > 4.2) return false;
      const offers = {
        farmer: { cost: 9, amount: 8, reward: 69, rewardAmount: 1, label: '8 wheat for 1 emerald' },
        librarian: { cost: 69, amount: 1, reward: 98, rewardAmount: 1, label: '1 emerald for 1 bookshelf' },
        toolsmith: { cost: 35, amount: 3, reward: 20, rewardAmount: 1, label: '3 iron ingots for a stone pickaxe' },
        builder: { cost: 10, amount: 16, reward: 9, rewardAmount: 24, label: '16 cobblestone for 24 planks' }
      };
      const offer = offers[villager.profession] || offers.farmer;
      const profession = villager.profession.charAt(0).toUpperCase() + villager.profession.slice(1);
      if (villager.tradeCooldown > 0) { showMessage(profession + ' is restocking.'); return true; }
      if (mode !== 'creative' && countItems(offer.cost) < offer.amount) {
        showMessage(profession + ' offers ' + offer.label + ' — not enough items.'); return true;
      }
      if (mode !== 'creative' && !canAddItem(offer.reward, offer.rewardAmount)) { showMessage('Inventory full.'); return true; }
      if (mode !== 'creative') removeItems(offer.cost, offer.amount);
      addItem(offer.reward, offer.rewardAmount);
      villager.tradeCooldown = 12;
      playSound('pickup', offer.reward);
      showMessage(profession + ' trade complete: ' + offer.label);
      advanceJourneyTrack('village');
      return true;
    }

    function interactEngineeringBlock() {
      if (paused || inventoryOpen || dead) return false;
      const hit = raycast(5);
      if (!hit) return tradeWithNearbyVillager();
      if (hit.id === 110 || hit.id === 131 || hit.id === 132 || hit.id === 133) {
        const lowerY=(hit.id===131 || hit.id===133)?hit.y-1:hit.y;
        const lower=getLoadedBlock(hit.x,lowerY,hit.z);
        const upper=getLoadedBlock(hit.x,lowerY+1,hit.z);
        if (![110,132].includes(lower) || ![131,133].includes(upper)) { showMessage('Door is missing a half'); return true; }
        const opening=lower===110;
        setBlock(hit.x,lowerY,hit.z,opening?132:110);
        setBlock(hit.x,lowerY+1,hit.z,opening?133:131);
        showMessage(opening?'Door opened':'Door closed');
        return true;
      }
      if (hit.id === 104 || hit.id === 113 || hit.id === 105) {
        const next = hit.id === 113 ? 104 : (hit.id === 104 ? 113 : 105);
        setBlock(hit.x, hit.y, hit.z, next);
        // A powered lever can toggle a nearby copper lamp.
        for (const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
          const bx=hit.x+dx, by=hit.y+dy, bz=hit.z+dz;
          if (!chunks.has(key2(floorDiv(bx, CHUNK_SIZE), floorDiv(bz, CHUNK_SIZE)))) continue;
          const id=getLoadedBlock(bx,by,bz);
          if (id===109 || id===114) setBlock(bx,by,bz,id===109?114:109);
        }
        showMessage(next === 113 ? 'Lever switched ON' : 'Lever switched OFF');
        return true;
      }
      if (hit.id === 107 || hit.id === 108 || hit.id === 115) {
        const dx = Math.abs(Math.sin(yaw)) > Math.abs(Math.cos(yaw)) ? (Math.sin(yaw)>0?1:-1) : 0;
        const dz = dx === 0 ? (Math.cos(yaw)>0?1:-1) : 0;
        const tx=hit.x+dx, ty=hit.y, tz=hit.z+dz;
        const targetChunkLoaded = chunks.has(key2(floorDiv(tx, CHUNK_SIZE), floorDiv(tz, CHUNK_SIZE)));
        const destChunkLoaded = chunks.has(key2(floorDiv(tx+dx, CHUNK_SIZE), floorDiv(tz+dz, CHUNK_SIZE)));
        if (!targetChunkLoaded || !destChunkLoaded) { showMessage('Area is still loading'); return true; }
        const pushed=getLoadedBlock(tx,ty,tz), dest=getLoadedBlock(tx+dx,ty,tz+dz);
        if (pushed && BLOCKS[pushed]?.solid && dest===0 && pushed!==7) {
          setBlock(tx,ty,tz,0); setBlock(tx+dx,ty,tz+dz,pushed);
          setBlock(hit.x,hit.y,hit.z,115);
          showMessage('Piston extended · block moved');
        } else {
          setBlock(hit.x,hit.y,hit.z, hit.id===115 ? (hit.id===108?108:107) : 115);
          showMessage('Piston activated');
        }
        return true;
      }
      if (hit.id === 101) { playSound('pickup', 101); showMessage('Village bell ringing!'); return true; }
      return tradeWithNearbyVillager();
    }

    function onKeyDown(event) {
      const target = event.target;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ''))) return;
      const key = event.key.toLowerCase();
      if (key === 'f5' && event.cancelable) event.preventDefault();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
      if (key === ' ' || key === 'w' || key === 'a' || key === 's' || key === 'd') ensureAudio();
      if (key === 'q') {
        if (sprintMode === 'toggle') { if (!event.repeat) pressSprint(); }
        else keys.add('q');
      } else {
        keys.add(key);
      }
      if (/^[1-9]$/.test(key)) selectSlot(Number(key) - 1);
      if (!event.repeat && key === 'h' && !inventoryOpen) {
        const hidden = uiRoot && uiRoot.classList.toggle('pc-hud-hidden');
        showMessage(hidden ? 'HUD hidden · press H to show' : 'HUD visible');
      }
      if (!event.repeat && (key === 'f5' || key === 'c')) cycleCameraView();
      if (!event.repeat && key === 'f3') toggleDiagnostics();
      if (!event.repeat && (key === 'e' || key === 'i')) toggleInventory();
      if (!event.repeat && key === 'r') { if (dead) respawn(); else if (!tradeWithNearbyVillager()) showMessage('No villager nearby.'); }
      if (!event.repeat && key === 'v') interactEngineeringBlock();
      if (!event.repeat && key === 'x' && !inventoryOpen) dropSelectedItem(!!event.shiftKey);
      if (!event.repeat && key === 'f' && mode === 'creative') toggleCreativeFlight();
      if (!event.repeat && key === 'g' && !inventoryOpen) { const selected = inventory[selectedSlot]; inventory[selectedSlot] = { ...offhandSlot }; offhandSlot = { ...selected }; updateUI(); scheduleSave(); showMessage('Offhand swapped'); }
      if (key === ' ') ensureAudio();

      if (key === 'escape' && inventoryOpen) toggleInventory(false);
    }

    function onKeyUp(event) {
      const key = event.key.toLowerCase();
      if (key === 'q') { if (sprintMode === 'hold') releaseSprint(); return; }
      keys.delete(key);
    }

    function onMouseMove(event) {
      if (!pointerLocked || paused || inventoryOpen) return;
      yaw += event.movementX * (lookSensitivity * 0.55);
      pitch = clamp(pitch - event.movementY * (lookSensitivity * 0.55), -1.50, 1.50);
    }

    function tryAttackRemotePlayer() {
      if (!options.playerCombat || paused || inventoryOpen || dead) return false;
      const dir = getDirection();
      const origin = { x:camera.x, y:camera.y, z:camera.z };
      let nearest = null;
      let nearestAlong = 4.35;
      for (const entry of remotePlayers.values()) {
        if (entry.dead) continue;
        const hit = rayAabbHit(origin, dir,
          { x:entry.x-PLAYER_HITBOX.radius, y:entry.y+0.02, z:entry.z-PLAYER_HITBOX.radius },
          { x:entry.x+PLAYER_HITBOX.radius, y:entry.y+1.95, z:entry.z+PLAYER_HITBOX.radius });
        if (!hit || hit.distance < 0.15 || hit.distance > nearestAlong) continue;
        nearest = entry;
        nearestAlong = hit.distance;
      }
      if (!nearest) return false;
      const now = global.performance && global.performance.now ? global.performance.now() : Date.now();
      if (now - lastPlayerAttack < 420) return true;
      lastPlayerAttack = now;
      playerAttackStartedAt = now;
      playSound('swing', 0);
      const heldId = inventory[selectedSlot] && inventory[selectedSlot].count > 0 ? inventory[selectedSlot].id : 0;
      const damageByWeapon = { 25: 4, 26: 5, 27: 7, 58: 3, 59: 4, 60: 5, 147: 9, 148: 6 };
      const damageAmount = damageByWeapon[heldId] || 1;
      if (typeof options.onPlayerAttack === 'function') {
        try { options.onPlayerAttack({ id: nearest.id, name: nearest.name, damage: damageAmount, weapon: heldId }); }
        catch (error) { console.warn('[PicoCraft] Player attack callback failed.', error); }
      }
      showMessage('Hit ' + (nearest.name || 'player'));
      return true;
    }

    function onMouseDown(event) {
      if (paused || inventoryOpen || dead) return;
      // Creative middle-click copies the looked-at block into the hotbar,
      // selecting an existing copy first so it never wastes inventory space.
      if (event.button === 1 && mode === 'creative') {
        event.preventDefault();
        const hit = raycast(MAX_RAY_DISTANCE);
        if (!hit || !BLOCKS[hit.id]) { showMessage('No block to pick'); return; }
        let existing = inventory.findIndex((slot, index) => index < 9 && slot.id === hit.id && slot.count > 0);
        if (existing >= 0) {
          selectSlot(existing);
          showMessage('Picked ' + BLOCKS[hit.id].name);
          return;
        }
        existing = inventory.findIndex(slot => slot.id === hit.id && slot.count > 0);
        if (existing >= 9) {
          handleSlotDrop({ type: 'inventory', index: existing }, { type: 'inventory', index: selectedSlot });
          showMessage('Picked ' + BLOCKS[hit.id].name);
          return;
        }
        addCreativeItem(hit.id);
        return;
      }
      if (!pointerLocked && !touchMode) {
        if (canvas.requestPointerLock) canvas.requestPointerLock();
        return;
      }
      ensureAudio();
      if (event.button === 0) {
        if (!tryAttackRemotePlayer()) beginBreaking();
      }
      if (event.button === 2) {
        const hit = raycast(5);
        if (hit && hit.id === 17) { openCraftingTable(); return; }
        if (hit && hit.id === 34) { openFurnace(); return; }
        if (eatSelectedFood()) return;
        placeHeld = true;
        requestPlaceBlock();
      }
    }

    function onMouseUp(event) {
      if (event.button === 0) stopBreaking();
      if (event.button === 2) placeHeld = false;
    }

    function onWheel(event) {
      if (inventoryOpen) return;
      selectSlot(selectedSlot + (event.deltaY > 0 ? 1 : -1));
    }

    function onPointerLockChange() { pointerLocked = document.pointerLockElement === canvas; }

    function onTouchLookStart(event) {
      if (touchMode) ensureAudio();
      if (!touchMode || event.target !== canvas || canvas.dataset.touchId != null) return;
      const touch = event.changedTouches && event.changedTouches[0];
      if (!touch) return;
      canvas.dataset.touchId = String(touch.identifier);
      canvas.dataset.touchX = String(touch.clientX);
      canvas.dataset.touchY = String(touch.clientY);
    }

    function onTouchLookMove(event) {
      if (!touchMode || canvas.dataset.touchX == null || inventoryOpen || paused) return;
      const id = Number(canvas.dataset.touchId);
      let touch = null;
      for (let i = 0; i < event.touches.length; i++) {
        if (event.touches[i].identifier === id) { touch = event.touches[i]; break; }
      }
      if (!touch) return;
      event.preventDefault();
      const oldX = Number(canvas.dataset.touchX), oldY = Number(canvas.dataset.touchY);
      yaw += (touch.clientX - oldX) * lookSensitivity;
      pitch = clamp(pitch - (touch.clientY - oldY) * lookSensitivity, -1.50, 1.50);
      canvas.dataset.touchX = String(touch.clientX);
      canvas.dataset.touchY = String(touch.clientY);
    }

    function onTouchLookEnd(event) {
      if (canvas.dataset.touchId == null) return;
      const id = Number(canvas.dataset.touchId);
      for (let i = 0; i < event.changedTouches.length; i++) {
        if (event.changedTouches[i].identifier === id) {
          delete canvas.dataset.touchId;
          delete canvas.dataset.touchX;
          delete canvas.dataset.touchY;
          break;
        }
      }
    }

    function bindEvents() {
      const offhandSlotElement = uiRoot && uiRoot.querySelector('#pc-offhand-slot');
      if (offhandSlotElement) listen(offhandSlotElement, 'click', () => {
        const selected = inventory[selectedSlot];
        inventory[selectedSlot] = { ...offhandSlot };
        offhandSlot = { ...selected };
        updateUI(); scheduleSave(); showMessage('Offhand swapped');
      });
      listen(global, 'keydown', onKeyDown);
      listen(global, 'keyup', onKeyUp);
      listen(canvas, 'mousemove', onMouseMove);
      listen(canvas, 'mousedown', onMouseDown);
      listen(global, 'mouseup', onMouseUp);
      listen(canvas, 'wheel', onWheel, { passive: true });
      listen(canvas, 'contextmenu', event => event.preventDefault());
      listen(document, 'pointerlockchange', onPointerLockChange);
      listen(canvas, 'touchstart', onTouchLookStart, { passive: true });
      listen(canvas, 'touchmove', onTouchLookMove, { passive: false });
      listen(canvas, 'touchend', onTouchLookEnd, { passive: true });
      listen(canvas, 'touchcancel', onTouchLookEnd, { passive: true });
      listen(global, 'pointerup', event => { const release = activeActionPointers.get(event.pointerId); if (release) release(event); });
      listen(global, 'pointercancel', event => { const release = activeActionPointers.get(event.pointerId); if (release) release(event); });
      listen(global, 'blur', () => { activeActionPointers.clear(); activeActionCounts.clear(); keys.clear(); sprintToggled = false; updateSprintButton(); stopBreaking(); placeHeld = false; placeQueued = false; placeRequestHit = null; placeDelayRemaining = 0; });
      listen(document, 'visibilitychange', () => {
        if (document.hidden) {
          activeActionPointers.clear(); activeActionCounts.clear(); keys.clear();
          sprintToggled = false; updateSprintButton();
          stopBreaking(); placeHeld = false; placeQueued = false;
          placeRequestHit = null; placeDelayRemaining = 0;
        }
      });
      listen(global, 'resize', () => { canvas.width = 0; });
    }

    function scheduleSave() {
      if (voidWorld) return;
      worldDirty = true;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveTimer = 0; save().catch(() => {}); }, 1800);
    }

    function getSaveData() {
      furnaceStates.set(activeFurnaceKey, furnaceState);
      return {
        version: VERSION,
        seed,
        worldName: String(options.worldName || ("World " + seed)).slice(0,24),
        mode,
        savedAt: Date.now(),
        player: { x: player.x, y: player.y, z: player.z, yaw, pitch },
        health,
        hunger,
        worldTime,
        journey: { tracks: Object.fromEntries(Object.entries(journey.tracks).map(([key, track]) => [key, { ...track }])), visitedBiomes: journey.visitedBiomes.slice() },
        inventory,
        offhand: { ...offhandSlot },
        craftingGrid,
        equippedArmor,
        furnaceState,
        activeFurnaceKey,
        furnaces: Array.from(furnaceStates.entries()),
        edits: Array.from(edits.entries())
      };
    }

    function openDatabase() {
      return new Promise(resolve => {
        if (!('indexedDB' in global)) return resolve(null);
        let request;
        try { request = global.indexedDB.open('PicoCraftWorlds', 1); }
        catch (_) { return resolve(null); }
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('worlds')) db.createObjectStore('worlds', { keyPath: 'key' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      });
    }

    const databasePromise = openDatabase();

    async function save() {
      if (voidWorld) { worldDirty = false; return true; }
      const data = getSaveData();
      const key = 'seed-' + seed;
      let stored = false;

      // Write the small localStorage snapshot before yielding to IndexedDB.
      // This means pagehide/visibility saves still get a synchronous best-effort
      // write even if Brave closes or reloads the tab immediately afterwards.
      try {
        global.localStorage.setItem('picocraft-world-' + seed, JSON.stringify(data));
        stored = true;
      } catch (error) {
        // IndexedDB below may still have enough room to save the world.
      }

      try {
        const db = await databasePromise;
        if (db) {
          await new Promise((resolve, reject) => {
            const tx = db.transaction('worlds', 'readwrite');
            tx.objectStore('worlds').put({ key, data });
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
            tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
          });
          stored = true;
        }
      } catch (error) {
        // The localStorage snapshot remains available as a fallback.
      }
      if (!stored) throw new Error('Could not save this world. Browser storage may be full or disabled.');
      // Maintain a lightweight index so the menus can list saved worlds.
      try {
        const indexKey = 'picocraft_saved_world_index_v1';
        const list = JSON.parse(global.localStorage.getItem(indexKey) || '[]');
        const worlds = Array.isArray(list) ? list.filter(w => String(w.seed) !== String(seed)) : [];
        worlds.unshift({ seed: String(seed), name: data.worldName || ('World ' + seed), mode, updated: data.savedAt || Date.now() });
        global.localStorage.setItem(indexKey, JSON.stringify(worlds.slice(0, 40)));
      } catch (_) {}
      worldDirty = false;
      return true;
    }

    async function load() {
      if (voidWorld) return false;
      const key = 'seed-' + seed;
      let data = null;
      try {
        const db = await databasePromise;
        if (db) {
          data = await new Promise(resolve => {
            const tx = db.transaction('worlds', 'readonly');
            const request = tx.objectStore('worlds').get(key);
            request.onsuccess = () => resolve(request.result ? request.result.data : null);
            request.onerror = () => resolve(null);
          });
        }
      } catch (_) { data = null; }
      if (!data) {
        try {
          const raw = global.localStorage.getItem('picocraft-world-' + seed);
          if (raw) data = JSON.parse(raw);
        } catch (_) { data = null; }
      }
      if (!data || data.seed !== seed) return false;
      if (data.journey && typeof data.journey === 'object') {
        if (data.journey.tracks && typeof data.journey.tracks === 'object') {
          for (const key of Object.keys(JOURNEY_TRACK_DEFS)) {
            const saved = data.journey.tracks[key];
            if (!saved || typeof saved !== 'object') continue;
            journey.tracks[key].tier = clamp(Math.floor(Number(saved.tier) || 0), 0, 999);
            journey.tracks[key].progress = clamp(Math.floor(Number(saved.progress) || 0), 0, journeyGoal(key) - 1);
          }
        }
        journey.visitedBiomes = Array.isArray(data.journey.visitedBiomes)
          ? data.journey.visitedBiomes.filter(name => typeof name === 'string').slice(0, 48)
          : [];
      }
      if (!options.skipSavedEdits && Array.isArray(data.edits)) {
        edits.clear();
        for (const entry of data.edits) {
          if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string') continue;
          const id = Number(entry[1]);
          const p = entry[0].split(',').map(Number);
          if (!Number.isInteger(id) || id < 0 || !BLOCKS[id] || p.length !== 3 ||
              !p.every(Number.isFinite) || p[1] < WORLD_MIN_Y || p[1] > WORLD_MAX_Y) continue;
          edits.set(entry[0], id);
          trackLocalLight(p[0], p[1], p[2], id);
          if (isWaterBlock(id)) {
            const p = entry[0].split(',').map(Number);
            queueWaterCell(p[0], p[1], p[2]);
          }
        }
        // Chunks may have been generated before IndexedDB finished loading.
        // Apply saved edits to those live chunks as well as future chunks.
        for (const [editKey, id] of edits) {
          const parts = editKey.split(',').map(Number);
          const x = parts[0], y = parts[1], z = parts[2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || y < WORLD_MIN_Y || y > WORLD_MAX_Y) continue;
          const chunk = chunks.get(key2(floorDiv(x, CHUNK_SIZE), floorDiv(z, CHUNK_SIZE)));
          if (chunk) {
            chunk.blocks[chunkIndex(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE))] = id;
            trackLocalLight(x, y, z, id);
            markChunkMeshDirty(chunk);
          }
        }
      }
      if (Array.isArray(data.craftingGrid)) {
        data.craftingGrid.slice(0, 9).forEach((slot, i) => {
          if (slot && Number.isFinite(slot.id) && Number.isFinite(slot.count)) {
            const id = Math.floor(clamp(slot.id, 0, 130));
            craftingGrid[i] = { id: BLOCKS[id] ? id : 0, count: clamp(slot.count, 0, 64) };
          }
        });
      }
      if (data.equippedArmor && typeof data.equippedArmor === 'object') {
        for (const slotName of ['head','chest','legs','feet']) {
          const slot = data.equippedArmor[slotName];
          if (slot && Number.isFinite(slot.id) && Number.isFinite(slot.count)) equippedArmor[slotName] = { id: slot.id, count: clamp(slot.count, 0, 1) };
        }
      }
      if (data.furnaces && Array.isArray(data.furnaces)) {
        furnaceStates.clear();
        for (const entry of data.furnaces) {
          if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !entry[1]) continue;
          const saved = entry[1];
          const state = { input: { id: 0, count: 0 }, fuel: { id: 0, count: 0 }, output: { id: 0, count: 0 }, burnTime: 0, burnMax: 0, progress: 0 };
          for (const slotName of ['input','fuel','output']) {
            const slot = saved[slotName];
            if (slot && Number.isFinite(slot.id) && Number.isFinite(slot.count)) {
              const id = Math.floor(clamp(slot.id, 0, 130));
              state[slotName] = { id: BLOCKS[id] ? id : 0, count: clamp(slot.count, 0, 64) };
            }
          }
          state.burnTime = clamp(Number(saved.burnTime) || 0, 0, 60);
          state.burnMax = clamp(Number(saved.burnMax) || 0, 0, 60);
          state.progress = clamp(Number(saved.progress) || 0, 0, 8);
          furnaceStates.set(entry[0], state);
        }
      }
      if (data.furnaceState && typeof data.furnaceState === 'object') {
        for (const key of ['input','fuel','output']) {
          const slot = data.furnaceState[key];
          if (slot && Number.isFinite(slot.id) && Number.isFinite(slot.count)) {
            const id = Math.floor(clamp(slot.id, 0, 130));
            furnaceState[key] = { id: BLOCKS[id] ? id : 0, count: clamp(slot.count, 0, 64) };
          }
        }
        furnaceState.burnTime = clamp(Number(data.furnaceState.burnTime) || 0, 0, 60);
        furnaceState.burnMax = clamp(Number(data.furnaceState.burnMax) || 0, 0, 60);
        furnaceState.progress = clamp(Number(data.furnaceState.progress) || 0, 0, 8);
      }
      activeFurnaceKey = typeof data.activeFurnaceKey === 'string' ? data.activeFurnaceKey : 'default';
      if (furnaceStates.has(activeFurnaceKey)) furnaceState = furnaceStates.get(activeFurnaceKey);
      else furnaceStates.set(activeFurnaceKey, furnaceState);
      // Existing saves may contain the old pre-filled hotbar. Clear it on load
      // so both Survival and Creative follow the new empty-inventory rule.
      clearPlayerInventory();
      if (data.player) {
        player.x = Number.isFinite(Number(data.player.x)) ? clamp(Number(data.player.x), -10000, 10000) : 0.5;
        player.z = Number.isFinite(Number(data.player.z)) ? clamp(Number(data.player.z), -10000, 10000) : 0.5;
        const savedY = Number(data.player.y);
        player.y = Number.isFinite(savedY)
          ? clamp(savedY, WORLD_MIN_Y + 1, WORLD_MAX_Y - player.height)
          : heightAt(Math.floor(player.x), Math.floor(player.z)) + 2;
        yaw = Number.isFinite(Number(data.player.yaw)) ? Number(data.player.yaw) : 0;
        pitch = clamp(Number.isFinite(Number(data.player.pitch)) ? Number(data.player.pitch) : -0.12, -1.5, 1.5);
      }
      health = clamp(Number(data.health) || 20, 0, 20);
      hunger = clamp(Number(data.hunger) || 20, 0, 20);
      if (Number.isFinite(Number(data.worldTime))) worldTime = ((Number(data.worldTime) % 1) + 1) % 1;
      if (mode === 'creative') {
        health = 20;
        hunger = 20;
        dead = false;
      }
      camera.x = player.x;
      camera.y = player.y + 1.62;
      camera.z = player.z;
      for (const chunk of chunks.values()) {
        markChunkMeshDirty(chunk);
      }
      worldDirty = false;
      updateUI();
      return true;
    }

    // The game is playable only after both local world data and WebGPU are ready.
    const worldReady = load().then(found => {
      if (!found) {
        player.y = voidWorld ? 20 : heightAt(0, 0) + 2;
        camera.y = player.y + 1.62;
      }
      prepareVisibleChunks();
      liftPlayerOutOfBlocks();
      if (!voidWorld) spawnAnimals();
      else animals.length = 0;
      updateUI();
      return true;
    }).catch(error => {
      console.warn('[PicoCraft] World load failed; starting a fresh world.', error);
      player.y = voidWorld ? 20 : heightAt(0, 0) + 2;
      camera.y = player.y + 1.62;
      prepareVisibleChunks();
      if (!voidWorld) spawnAnimals();
      else animals.length = 0;
      return true;
    });
    const ready = Promise.all([worldReady, rendererReady]).then(() => true);

    function setQABotActor(pose) {
      if (!threeRenderer || typeof threeRenderer.setGeometryLayer !== 'function') return false;
      if (!pose || pose.visible === false) {
        threeRenderer.setGeometryLayer('picocraft-qa-bot', [], [], []);
        return true;
      }
      const px=Number(pose.x), py=Number(pose.y), pz=Number(pose.z), yawValue=Number(pose.yaw)||0;
      if (![px,py,pz,yawValue].every(Number.isFinite)) return false;
      const positions=[], colors=[];
      const faces=[[0,1,3,0,3,2],[4,6,7,4,7,5],[0,4,5,0,5,1],[2,3,7,2,7,6],[0,2,6,0,6,4],[1,5,7,1,7,3]];
      const addBox=(cx,cy,cz,sx,sy,sz)=>{
        const x0=cx-sx/2,x1=cx+sx/2,y0=cy-sy/2,y1=cy+sy/2,z0=cz-sz/2,z1=cz+sz/2;
        const corners=[[x0,y0,z0],[x1,y0,z0],[x0,y1,z0],[x1,y1,z0],[x0,y0,z1],[x1,y0,z1],[x0,y1,z1],[x1,y1,z1]];
        for(const face of faces) for(const index of face){
          const point=corners[index],lx=point[0],lz=point[2];
          positions.push(px+lx*Math.cos(yawValue)+lz*Math.sin(yawValue),py+point[1],pz-lx*Math.sin(yawValue)+lz*Math.cos(yawValue));
          colors.push(1,1,1);
        }
      };
      const walk=clamp(Number(pose.walk)||0,-1,1), swing=Math.sin(Number(pose.animationTime)||0)*0.18*Math.abs(walk);
      addBox(0,1.12,0,.52,.70,.30);
      addBox(0,1.68,0,.46,.46,.46);
      addBox(-.36,1.12+swing,0,.18,.66,.18);
      addBox(.36,1.12-swing,0,.18,.66,.18);
      addBox(-.14,.40-swing,0,.22,.72,.24);
      addBox(.14,.40+swing,0,.22,.72,.24);
      threeRenderer.setGeometryLayer('picocraft-qa-bot',positions,colors,[]);
      return true;
    }

    function getState() {
      return {
        version: VERSION,
        seed: seedDisplay,
        ready: true,
        renderingBackend,
        worldTime,
        mode,
        paused,
        inventoryOpen,
        dead,
        health,
        hunger,
        fly,
        biome: voidWorld ? 'Void Arena' : biomeLabel(biomeAtPlayer(player.x, player.y, player.z)),
        player: { x: player.x, y: player.y, z: player.z, yaw, pitch },
        selectedSlot,
        offhand: { ...offhandSlot },
        inventory: inventory.map(slot => ({ id: slot.id, count: slot.count })),
        craftingGrid: craftingGrid.map(slot => ({ id: slot.id, count: slot.count })),
        equippedArmor: Object.fromEntries(Object.entries(equippedArmor).map(([key, slot]) => [key, { ...slot }])),
        furnace: { input: { ...furnaceState.input }, fuel: { ...furnaceState.fuel }, output: { ...furnaceState.output }, progress: furnaceState.progress, burnTime: furnaceState.burnTime }
      };
    }

    function stop() {
      if (!running) return;
      running = false;
      modRegistryLocked = false;
      modEventListeners.clear();
      if (animationFrame) global.cancelAnimationFrame(animationFrame);
      if (saveTimer) clearTimeout(saveTimer);
      save().catch(() => {});
      if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
      eventHandlers.forEach(remove => { try { remove(); } catch (_) {} });
      threeRendererDisposed = true;
      if (threeRenderer) {
        try { threeRenderer.setGeometryLayer('picocraft-qa-bot', [], [], []); } catch (_) {}
        try { threeRenderer.dispose(); } catch (_) {}
        shaderModRuntime = null;
        threeRenderer = null;
      }
      chunks.clear();
      chunkGenerationQueue.length = 0;
      nameTagLayer.remove();
      heldItemOverlay.remove();
      itemDrops.length = 0;
      if (audioContext && audioContext.state !== 'closed') audioContext.close().catch(() => {});
      if (uiRoot && uiRoot.parentNode) uiRoot.parentNode.removeChild(uiRoot);
      const defaultStyle = document.getElementById('pc-engine-default-style');
      if (defaultStyle) defaultStyle.remove();
    }

    addUI();
    bindEvents();
    prepareVisibleChunks();
    animationFrame = global.requestAnimationFrame(frame);

    const api = {
      version: VERSION,
      ready,
      save,
      stop,
      toggleInventory,
      openCraftingTable,
      openFurnace,
      setPaused,
      getState,
      getModContentSummary() {
        return {
          abiVersion: 3,
          registeredEntityTypes: activeModEntities.length,
          registeredStructures: activeModStructures.length,
          registeredBiomes: activeModBiomes.length,
          registeredTerrainModifiers: activeModTerrainModifiers.length,
          spawnedModEntities: animals.reduce((count,animal)=>count+(animal.modEntity?1:0),0),
          activeModIds: Array.from(activeModIds)
        };
      },
      events: Object.freeze({ on: subscribeModEvent, names: MOD_EVENT_NAMES.slice() }),
      setQABotActor,
      setRemotePlayers,
      setRemoteItemDrop,
      removeItemDrop,
      confirmItemPickup,
      denyItemPickup,
      playSoundEffect(kind, blockId) { ensureAudio(); playSound(kind, blockId || 0); },
      removeRemotePlayer,
      applyRemoteBlock,
      getStats: () => ({
        fps, health, hunger, mode,
        renderingBackend,
        renderer: 'Three.js r187 WebGPU', worldTime,
        biome: voidWorld ? 'Void Arena' : biomeLabel(biomeAtPlayer(player.x, player.y, player.z)),
        x: player.x, y: player.y, z: player.z,
        renderDistance, fogMode, textureFilter, brightnessMode, colorProfile, renderScale: Math.round(renderScale * 100),
        sprintMode, sprinting: isSprinting(), hudPosition,
        shaderEffects: { ...shaderEffectsState },
        shaderMods: shaderModRuntime ? shaderModRuntime.getStats() : { status: 'initializing' },
        loadedChunks: chunks.size,
        pendingGeneration: chunkGenerationQueue.length,
        pendingMeshes: Array.from(chunks.values()).filter(chunk => chunk.generationComplete && (chunk.needsMesh || chunk.meshBuild)).length,
        activeWaterCells: waterFrontier.size,
        activeAnimals: animals.length,
        remotePlayers: remotePlayers.size,
        itemDrops: itemDrops.length,
        engineErrors: engineErrorCount,
        lastEngineError: lastEngineError ? { stage: lastEngineError.stage, message: lastEngineError.message } : null,
        extensions: { ...extensionInfo }, webgpuDevice: threeRenderer ? threeRenderer.getDeviceInfo() : { backend: 'WebGPU', status: 'initializing' }, gpuTimeMs
      }),
      setInputMode(nextMode) {
        return applyInputMode(nextMode);
      },
      cycleCameraView,
      toggleDiagnostics,
      runDiagnostics: runLocalDiagnostics,
      loadResourcePack: applyResourcePack,
      shaderMods: Object.freeze({
        register(definition) { if (!shaderModRuntime) throw new Error('Shader mod runtime is not ready.'); return shaderModRuntime.register(definition); },
        attachMaterial(mesh, materialId) { return shaderModRuntime ? shaderModRuntime.attachMaterial(mesh, materialId) : false; },
        getScene() { return threeRenderer ? threeRenderer.scene : null; },
        remove(id) { return shaderModRuntime ? shaderModRuntime.remove(id) : false; },
        setEffectEnabled(id, enabled) { return shaderModRuntime ? shaderModRuntime.setEffectEnabled(id, enabled) : false; },
        validateWGSL(source) { return shaderModRuntime ? shaderModRuntime.validateWGSL(source) : Promise.reject(new Error('Shader mod runtime is not ready.')); },
        getStats() { return shaderModRuntime ? shaderModRuntime.getStats() : { status: 'initializing' }; }
      }),
      setGraphicsSettings(nextSettings) {
        if (!nextSettings || typeof nextSettings !== 'object') return false;
        if (Number.isFinite(Number(nextSettings.renderDistance))) renderDistance = clamp(Number(nextSettings.renderDistance), 1, 16);
        if (['off', 'light', 'balanced', 'dense'].includes(nextSettings.fogMode)) fogMode = nextSettings.fogMode;
        if (nextSettings.textureFilter === 'pixel') {
          textureFilter = 'pixel';
          applyBlockTextureFilter('pixel');
        }
        if (['adaptive', 'balanced', 'darker'].includes(nextSettings.brightnessMode)) brightnessMode = nextSettings.brightnessMode;
        if (['natural', 'muted', 'vibrant'].includes(nextSettings.colorProfile)) colorProfile = nextSettings.colorProfile;
        if (Number.isFinite(Number(nextSettings.renderScale))) renderScale = clamp(Number(nextSettings.renderScale), 65, 115) / 100;
        if (Number.isFinite(Number(nextSettings.fieldOfView))) fieldOfView = clamp(Number(nextSettings.fieldOfView), 60, 100);
        if (Number.isFinite(Number(nextSettings.lookSensitivity))) lookSensitivity = clamp(Number(nextSettings.lookSensitivity), 1, 12) / 1000;
        if (HUD_POSITIONS.includes(nextSettings.hudPosition) && (nextSettings.hudPosition !== hudPosition || nextSettings.resetHudPosition === true)) applyHudPosition(nextSettings.hudPosition, nextSettings.resetHudPosition === true);
        if (['hold', 'toggle'].includes(nextSettings.sprintMode) && nextSettings.sprintMode !== sprintMode) {
          sprintMode = nextSettings.sprintMode;
          sprintToggled = false;
          keys.delete('q');
          updateSprintButton();
        }
        const shaderUpdate = {};
        for (const key of ['waterWaves', 'waterShimmer', 'colorGrading', 'warmLighting', 'terrainDither', 'waterTint']) {
          if (typeof nextSettings[key] === 'boolean') shaderUpdate[key] = nextSettings[key];
        }
        Object.assign(shaderEffectsState, shaderUpdate);
        if (threeRenderer && Object.keys(shaderUpdate).length) threeRenderer.setEffects(shaderUpdate);
        prepareVisibleChunks();
        return true;
      },
      setMode(nextMode) {
        mode = nextMode === 'creative' ? 'creative' : 'survival';
        fly = mode === 'creative';
        clearPlayerInventory();
        if (mode === 'creative') {
          health = 20;
          hunger = 20;
          dead = false;
          verticalVelocity = 0;
          onGround = false;
        } else {
          fly = false;
          verticalVelocity = 0;
          liftPlayerOutOfBlocks();
          onGround = hasGroundSupport();
        }
        const creativeTab = uiRoot && uiRoot.querySelector('[data-pc-tab="creative"]');
        if (creativeTab) creativeTab.style.display = mode === 'creative' ? '' : 'none';
        if (touchControls) {
          touchControls.dataset.mode = mode;
          const flyButton = touchControls.querySelector('[data-action="fly"]');
          if (flyButton) flyButton.style.display = mode === 'creative' ? '' : 'none';
        }
        if (mode === 'creative' && inventoryOpen) setInventoryTab('creative');
        else if (inventoryOpen) setInventoryTab('inventory');
        updateUI();
        if (inventoryOpen && !furnaceOpen) populateRecipes();
        scheduleSave();
      },
      setSelectedSlot: selectSlot,
      dropSelectedItem,
      addItem,
      removeItems,
      countItems,
      canAddItem,
      canAddItems,
      clearInventory,
      damagePlayer: damage,
      tryAttackRemotePlayer,
      teleport(x, y, z) {
        player.x = Number(x) || 0.5;
        player.y = Number(y) || 2;
        player.z = Number(z) || 0.5;
        verticalVelocity = 0;
        liftPlayerOutOfBlocks();
        camera.x = player.x;
        camera.y = player.y + 1.62;
        camera.z = player.z;
        updateUI();
        scheduleSave();
      },
      setFacing(nextYaw, nextPitch) {
        if (Number.isFinite(Number(nextYaw))) yaw = Number(nextYaw);
        if (Number.isFinite(Number(nextPitch))) pitch = clamp(Number(nextPitch), -1.45, 1.45);
        updateUI();
      },
      eatSelectedFood,
      showMessage,
      setSoundEnabled(value) { soundEnabled = !!value; if (!soundEnabled && audioMaster) audioMaster.gain.value = 0; else if (audioMaster) audioMaster.gain.value = 0.42; },
      setCreativeInventory() { clearPlayerInventory(); updateUI(); },
      getWorldBlock: getBlock,
      setWorldBlock: setBlock,
      isVoidWorld: voidWorld,
      respawnAt(x, y, z) {
        health = 20;
        hunger = 20;
        dead = false;
        player.x = Number.isFinite(Number(x)) ? Number(x) : 0.5;
        player.y = Number.isFinite(Number(y)) ? Number(y) : 20;
        player.z = Number.isFinite(Number(z)) ? Number(z) : 0.5;
        verticalVelocity = 0;
        lastHungerTick = 0;
        liftPlayerOutOfBlocks();
        camera.x = player.x;
        camera.y = player.y + 1.62;
        camera.z = player.z;
        showMessage('Respawned');
        updateUI();
        return true;
      },
      setWorldTime(value) {
        const time = Number(value);
        if (!Number.isFinite(time)) return false;
        worldTime = ((time % 1) + 1) % 1;
        updateUI();
        return true;
      }
    };

    for (const mod of registeredMods.values()) {
      if (!activeModIds.has(mod.id)) continue;
      if (mod.onWorldReady) ready.then(() => {
        try { mod.onWorldReady(api); }
        catch (error) { console.error('[PicoCraft mod:' + mod.id + '] onWorldReady failed:', error); }
      });
    }
    ready.then(() => {
      if (running) emitModEvent('world.ready', { version: VERSION, worldType: voidWorld ? 'void' : 'normal' });
    }).catch(() => {});
    return api;
  }

  function inspectGraphicsSupport() {
    const secureContext = typeof global.isSecureContext === 'boolean' ? global.isSecureContext : false;
    const webgpu = !!(global.navigator && global.navigator.gpu);
    return {
      secureContext,
      webgpu,
      renderer: 'Three.js r187 WebGPU',
      noFallback: true,
      ready: secureContext && webgpu,
      message: !secureContext
        ? 'Trusted HTTPS is required for WebGPU on this device.'
        : !webgpu
          ? 'This browser or GPU does not expose WebGPU.'
          : 'WebGPU is available; renderer initialization will verify the backend.'
    };
  }

  global.PicoCraft = {
    version: VERSION,
    modApiVersion: 3,
    modAbiVersion: 3,
    create,
    inspectGraphicsSupport,
    registerMod,
    loadMod,
    getMods() {
      return Array.from(registeredMods.values(), mod => ({
        id:mod.id,name:mod.name,version:mod.version,
        blocks:mod.blocks.map(block=>({...block})),
        recipes:mod.recipes.length,worldFeatures:mod.worldFeatures.length,
        entities:(mod.entities||[]).length,structures:(mod.structures||[]).length,
        biomes:(mod.biomes||[]).length,terrainModifiers:(mod.terrainModifiers||[]).length
      }));
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
