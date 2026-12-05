/* PicoCraft QA Bot — lightweight in-game test dummy and manual inspection controls. */
(function (global) {
  'use strict';
  const SUITE_VERSION = 'qa-4-shader-mods';
  const HISTORY_KEY = 'picocraft_qa_history_v1';
  let game = null, panel = null, active = false, manual = false, timer = 0;
  let actor = { x: 0, y: 0, z: 0, yaw: 0, walk: 0, animationTime: 0 };
  let lastReport = [];

  const escapeHTML = value => String(value).replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[ch]));

  function addPanel() {
    if (panel) panel.remove();
    panel = document.createElement('section');
    panel.id = 'pc-qa-panel';
    panel.innerHTML = `
      <style>
        #pc-qa-panel{position:fixed;z-index:75;right:12px;top:76px;width:min(310px,calc(100vw - 24px));max-height:calc(100vh - 100px);overflow:auto;background:#111a20ed;color:#f5f8fa;border:1px solid #ffffff35;border-radius:13px;padding:12px;font:12px system-ui;box-shadow:0 12px 40px #0008;backdrop-filter:blur(12px)}
        #pc-qa-panel[hidden]{display:none}#pc-qa-panel header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
        #pc-qa-panel h3{font-size:14px;margin:0}#pc-qa-panel button{border:1px solid #ffffff35;border-radius:8px;background:#293b43;color:white;padding:7px 9px;font:inherit;cursor:pointer}
        #pc-qa-panel button.primary{background:#e8eef2;color:#182027;font-weight:700}#pc-qa-panel .row{display:flex;gap:6px;flex-wrap:wrap;margin:7px 0}
        #pc-qa-panel .status{color:#c7d2d9;margin:6px 0}#pc-qa-panel .results{max-height:180px;overflow:auto;border-top:1px solid #ffffff22;margin-top:8px;padding-top:6px}
        #pc-qa-panel .result{padding:3px 0;display:flex;gap:6px}#pc-qa-panel .ok{color:#9fe2a7}#pc-qa-panel .fail{color:#ff9b9b}
        #pc-qa-panel .pad{display:grid;grid-template-columns:repeat(3,38px);gap:4px;justify-content:center;margin:8px auto}
        #pc-qa-panel .pad button{height:34px;padding:0;font-size:16px}#pc-qa-panel .muted{color:#9caeb8;font-size:11px}
        @media(max-width:600px){#pc-qa-panel{top:auto;bottom:10px;right:8px;width:min(285px,calc(100vw - 16px));max-height:45vh}}
      </style>
      <header><h3>⬜ QA Dummy · ${SUITE_VERSION}</h3><button data-action="hide" aria-label="Hide QA panel">×</button></header>
      <div class="status" data-status>Preparing test dummy…</div>
      <div class="row"><button class="primary" data-action="run">Run tests</button><button data-action="control">Take control</button><button data-action="auto">Auto: ON</button></div>
      <div class="pad" aria-label="Dummy movement controls">
        <span></span><button data-move="forward">↑</button><span></span>
        <button data-move="left">←</button><button data-move="back">↓</button><button data-move="right">→</button>
      </div>
      <div class="row"><button data-action="turn-left">↶ Turn</button><button data-action="turn-right">Turn ↷</button><button data-action="mine">Test break</button><button data-action="place">Test place</button></div>
      <div class="muted">The white dummy is separate from your player. Test edits are restored immediately. Manual movement only moves the dummy.</div>
      <div class="results" data-results></div>
    `;
    document.getElementById('gameScreen').appendChild(panel);
    panel.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      const action = button.dataset.action;
      if (action === 'hide') { panel.hidden = true; return; }
      if (action === 'run') runSuite();
      if (action === 'control') setManual(!manual);
      if (action === 'auto') {
        active = !active;
        button.textContent = 'Auto: ' + (active ? 'ON' : 'OFF');
        if (active) runSuite();
      }
      if (action === 'turn-left') { actor.yaw -= Math.PI/8; drawActor(); }
      if (action === 'turn-right') { actor.yaw += Math.PI/8; drawActor(); }
      if (action === 'mine') testBlockAction(false);
      if (action === 'place') testBlockAction(true);
      if (button.dataset.move) moveActor(button.dataset.move);
    });
    panel.querySelectorAll('[data-move]').forEach(button => {
      const move = event => { event.preventDefault(); moveActor(button.dataset.move); };
      button.addEventListener('pointerdown', move);
    });
  }

  function setStatus(message) {
    if (panel) panel.querySelector('[data-status]').textContent = message;
  }

  function drawActor() {
    if (!game || !game.setQABotActor) return;
    game.setQABotActor({ ...actor, visible: true });
  }

  function moveActor(direction) {
    if (!manual || !game) return;
    const step = 0.42;
    const forward = direction === 'forward' ? 1 : direction === 'back' ? -1 : 0;
    const side = direction === 'right' ? 1 : direction === 'left' ? -1 : 0;
    const dx = (Math.sin(actor.yaw) * forward + Math.cos(actor.yaw) * side) * step;
    const dz = (-Math.cos(actor.yaw) * forward + Math.sin(actor.yaw) * side) * step;
    const nx = actor.x + dx, nz = actor.z + dz;
    const feet = Math.floor(actor.y + 0.08), head = Math.floor(actor.y + 1.45);
    const blocked = (x,z) => (game.getWorldBlock(Math.floor(x), feet, Math.floor(z)) > 0) ||
      (game.getWorldBlock(Math.floor(x), head, Math.floor(z)) > 0);
    if (!blocked(nx,nz)) { actor.x=nx; actor.z=nz; actor.walk=1; actor.animationTime+=0.8; }
    else { actor.walk=0; setStatus('Dummy movement blocked by a voxel.'); }
    drawActor();
  }

  function renderResults(results) {
    lastReport = results;
    const passed = results.filter(result=>result.ok).length;
    const failed = results.length-passed;
    if (!panel) return;
    panel.querySelector('[data-status]').textContent =
      'Suite ' + SUITE_VERSION + ' · ' + passed + '/' + results.length + ' passed' + (failed ? ' · ' + failed + ' failed' : '');
    panel.querySelector('[data-results]').innerHTML = results.map(result =>
      '<div class="result"><b class="' + (result.ok?'ok':'fail') + '">' + (result.ok?'PASS':'FAIL') +
      '</b><span>' + escapeHTML(result.name) + (result.detail ? ' — ' + escapeHTML(result.detail) : '') + '</span></div>'
    ).join('');
    try {
      const history=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');
      history.unshift({suite:SUITE_VERSION,at:Date.now(),passed,failed,results});
      localStorage.setItem(HISTORY_KEY,JSON.stringify(history.slice(0,20)));
    } catch (_) {}
  }

  function runSuite() {
    if (!game || !panel) return;
    const results=[];
    const check=(name,ok,detail='')=>results.push({name,ok:!!ok,detail});
    try {
      const state=game.getState();
      check('Player state contains finite coordinates',
        !!state && state.player && [state.player.x,state.player.y,state.player.z].every(Number.isFinite));
      check('World block read API is available',typeof game.getWorldBlock==='function');
      check('World block write API is available',typeof game.setWorldBlock==='function');
      check('QA dummy renderer is available',typeof game.setQABotActor==='function');
      const diagnostics=game.runDiagnostics ? game.runDiagnostics() : [];
      if (Array.isArray(diagnostics)) diagnostics.forEach(result=>check('Engine: '+result.name,result.ok,result.detail||''));
      else check('Engine diagnostics returned a result list',false,'Unexpected diagnostics response');
      const before=JSON.stringify(game.getState().inventory||[]);
      check('Inventory snapshot can be read',Array.isArray(state.inventory));
      check('Mod event hooks are exposed',!!game.events && typeof game.events.on==='function');
      check('Mod registry can be inspected',!!global.PicoCraft && typeof global.PicoCraft.getMods==='function');
      const modRuntime=global.PicoCraftModRuntime;
      check('Rust/Wasm mod runtime is available',!!modRuntime && typeof modRuntime.loadEnabled==='function');
      if(modRuntime){
        const modStatus=modRuntime.getStatus();
        check('Mod runtime diagnostics are readable',!!modStatus && modStatus.abiVersion===2 && Array.isArray(modStatus.installedIds));
      }
      const modSummary=typeof game.getModContentSummary==='function'?game.getModContentSummary():null;
      check('Mod entity and structure summary is readable',!!modSummary && modSummary.abiVersion===2);
      check('Registered mod entity types stay within cap',!!modSummary && modSummary.registeredEntityTypes>=0 && modSummary.registeredEntityTypes<=12);
      check('Registered mod structures stay within cap',!!modSummary && modSummary.registeredStructures>=0 && modSummary.registeredStructures<=12);
      check('Live mod entities stay within world cap',!!modSummary && modSummary.spawnedModEntities>=0 && modSummary.spawnedModEntities<=20);
      check('Entity lifecycle events are exposed',!!game.events && game.events.names.includes('entity.spawned') && game.events.names.includes('entity.despawned'));
      check('Renderer reports a finite loaded-chunk count',
        Number.isFinite(Number(game.getStats && game.getStats().loadedChunks)));
      check('Shader mod runtime is exposed',!!game.shaderMods && typeof game.shaderMods.register==='function');
      if (game.shaderMods && typeof game.shaderMods.register==='function') {
        const shaderBefore = game.shaderMods.getStats();
        let shaderRegistered = false, shaderRemoved = false;
        try {
          const result = game.shaderMods.register({
            id: 'qa-shader',
            materials: [{ id: 'test-material', color: 0x55aaff, roughness: 0.7 }],
            effects: [{ id: 'test-effect', effect: 'waterShimmer', enabled: false, order: 10 }]
          });
          shaderRegistered = result.status === 'registered' && result.materials.length === 1 && result.effects.length === 1;
          shaderRemoved = game.shaderMods.remove('qa-shader');
        } catch (shaderError) {
          check('Shader mod registration error', false, shaderError && shaderError.message ? shaderError.message : String(shaderError));
        }
        check('TSL material and effect profile register', shaderRegistered);
        check('Shader mod removal cleans registrations', shaderRemoved);
        const shaderAfter = game.shaderMods.getStats();
        check('Shader mod registry returns to baseline',
          !!shaderBefore && !!shaderAfter && shaderBefore.materials === shaderAfter.materials && shaderBefore.effects === shaderAfter.effects);
      }
      // Exercise the block write/read path at a temporary cell and restore it
      // synchronously, before the engine's delayed save can run.
      const px=Math.floor(state.player.x)+2, py=Math.max(-98,Math.min(58,Math.floor(state.player.y)+2)), pz=Math.floor(state.player.z)+2;
      const old=game.getWorldBlock(px,py,pz);
      const testId=old===9?10:9;
      const wrote=game.setWorldBlock(px,py,pz,testId);
      const roundTrip=wrote && game.getWorldBlock(px,py,pz)===testId;
      if (wrote) game.setWorldBlock(px,py,pz,old);
      check('Temporary block write/read/restore round-trip',roundTrip,'Test cell restored immediately');
      check('Inventory unchanged by QA checks',JSON.stringify(game.getState().inventory||[])===before);
    } catch(error) {
      check('QA runner completed without throwing',false,error && error.message ? error.message : String(error));
    }
    renderResults(results);
    return results;
  }

  function testBlockAction(placing) {
    if (!game) return;
    const px=Math.floor(actor.x), py=Math.max(-98,Math.min(58,Math.floor(actor.y)+2)), pz=Math.floor(actor.z)+1;
    const old=game.getWorldBlock(px,py,pz);
    const next=placing?9:0;
    if (placing && old!==0) { setStatus('Test place skipped: QA cell is occupied.'); return; }
    const ok=game.setWorldBlock(px,py,pz,next);
    const verified=ok && game.getWorldBlock(px,py,pz)===next;
    if (ok) game.setWorldBlock(px,py,pz,old);
    setStatus((placing?'Place':'Break')+' API test: '+(verified?'PASS':'FAIL')+' · cell restored');
  }

  function setManual(value) {
    manual=!!value;
    if (!panel) return;
    panel.querySelector('[data-action="control"]').textContent=manual?'Release control':'Take control';
    setStatus(manual?'Manual control active — use arrows or WASD to move the white dummy.':'Auto-test mode active.');
  }

  function onKeyDown(event) {
    if (!manual || !panel || panel.hidden) return;
    const key=event.key.toLowerCase();
    const dirs={w:'forward',arrowup:'forward',s:'back',arrowdown:'back',a:'left',arrowleft:'left',d:'right',arrowright:'right'};
    if (dirs[key]) { event.preventDefault(); event.stopImmediatePropagation(); moveActor(dirs[key]); }
  }

  function attach(nextGame) {
    detach();
    game=nextGame;
    const state=game.getState();
    actor={x:state.player.x+1.6,y:state.player.y,z:state.player.z+1.6,yaw:state.player.yaw||0,walk:0,animationTime:0};
    addPanel();
    drawActor();
    document.addEventListener('keydown',onKeyDown,true);
    runSuite();
    active=true;
    timer=global.setInterval(()=>{
      if (!game || !active) return;
      if (!manual) {
        actor.animationTime+=0.035;
        actor.walk=0;
        drawActor();
      }
    },100);
    return true;
  }

  function detach() {
    if (timer) global.clearInterval(timer);
    timer=0; active=false; manual=false;
    document.removeEventListener('keydown',onKeyDown,true);
    if (game && game.setQABotActor) game.setQABotActor({visible:false});
    if (panel) panel.remove();
    panel=null; game=null;
  }

  global.PicoCraftQA={attach,detach,run:runSuite,getLastReport:()=>lastReport.slice(),version:SUITE_VERSION};
})(window);
