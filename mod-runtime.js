(function (global) {
  'use strict';

  const ABI_VERSION = 3;
  const SUPPORTED_ABI_VERSIONS = new Set([1, 2, 3]);
  const DB_NAME = 'PicoCraftModStore';
  const STORE_NAME = 'mods';
  const MAX_WASM_BYTES = 4 * 1024 * 1024;
  const WORKER_TIMEOUT_MS = 5000;
  const scriptUrl = document.currentScript && document.currentScript.src ? document.currentScript.src : document.baseURI;
  const workerUrl = new URL('./mod-worker.js', scriptUrl);
  const loadedIds = new Set();
  const failures = new Map();
  let installedCache = [];

  function validateManifest(manifest) {
    if (!manifest || manifest.format !== 'picocraft-wasm-mod') throw new Error('Select a BoxCraft Rust mod JSON manifest.');
    if (!SUPPORTED_ABI_VERSIONS.has(Number(manifest.abiVersion))) throw new Error('This mod uses an unsupported ABI version.');
    if (!/^[a-z0-9][a-z0-9._-]{1,47}$/.test(String(manifest.id || ''))) throw new Error('Manifest ID must use 2–48 lowercase letters, digits, dots, underscores or hyphens.');
    if (!String(manifest.name || '').trim() || !String(manifest.version || '').trim()) throw new Error('Manifest name and version are required.');
    if (manifest.dependencies != null && (!Array.isArray(manifest.dependencies) || manifest.dependencies.some(item => typeof item !== 'string'))) {
      throw new Error('Manifest dependencies must be an array of mod IDs.');
    }
    if (manifest.capabilities != null && (!Array.isArray(manifest.capabilities) || manifest.capabilities.some(item => typeof item !== 'string'))) {
      throw new Error('Manifest capabilities must be an array of strings.');
    }
    return manifest;
  }

  function openDatabase() {
    if (!global.indexedDB) return Promise.reject(new Error('IndexedDB is unavailable in this browser context.'));
    return new Promise((resolve, reject) => {
      let request;
      try { request = global.indexedDB.open(DB_NAME, 1); }
      catch (error) { reject(error); return; }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open PicoCraft mod storage.'));
      request.onblocked = () => reject(new Error('Mod storage is blocked by another open PicoCraft tab.'));
    });
  }

  function databaseRequest(mode, operation) {
    return openDatabase().then(db => new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const store = transaction.objectStore(STORE_NAME);
      let result;
      let request;
      try { request = operation(store); }
      catch (error) { db.close(); reject(error); return; }
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => { db.close(); reject(request.error || new Error('Mod storage operation failed.')); };
      transaction.oncomplete = () => { db.close(); resolve(result); };
      transaction.onerror = () => { db.close(); reject(transaction.error || new Error('Mod storage transaction failed.')); };
      transaction.onabort = () => { db.close(); reject(transaction.error || new Error('Mod storage transaction was aborted.')); };
    }));
  }

  function runInWorker(manifest, bytes) {
    return new Promise((resolve, reject) => {
      if (typeof global.Worker !== 'function' || typeof global.WebAssembly !== 'object') {
        reject(new Error('This browser does not support the PicoCraft Rust/Wasm runtime.'));
        return;
      }
      let worker = null;
      let finished = false;
      const timer = global.setTimeout(() => finish(new Error('Rust mod initialization exceeded 5 seconds and was stopped.')), WORKER_TIMEOUT_MS);
      const finish = (error, value) => {
        if (finished) return;
        finished = true;
        global.clearTimeout(timer);
        if (worker) worker.terminate();
        if (error) reject(error); else resolve(value);
      };
      try {
        worker = new global.Worker(workerUrl.href);
        worker.onmessage = event => {
          const data = event.data || {};
          if (!data.ok) finish(new Error(data.error || 'Rust mod validation failed.'));
          else finish(null, data);
        };
        worker.onerror = event => {
          event.preventDefault();
          finish(new Error(event.message || 'Rust mod worker failed to start.'));
        };
        const transfer = bytes.slice(0);
        worker.postMessage({ manifest, bytes: transfer }, [transfer]);
      } catch (error) {
        finish(error);
      }
    });
  }

  function registerDefinition(definition) {
    if (!global.PicoCraft || typeof global.PicoCraft.registerMod !== 'function') throw new Error('PicoCraft engine is not available.');
    const current = global.PicoCraft.getMods ? global.PicoCraft.getMods() : [];
    const existing = current.find(mod => mod.id === definition.id);
    if (existing) {
      loadedIds.add(definition.id);
      return existing;
    }
    const result = global.PicoCraft.registerMod(definition);
    loadedIds.add(definition.id);
    return result;
  }

  async function listInstalled() {
    const records = await databaseRequest('readonly', store => store.getAll());
    installedCache = Array.isArray(records) ? records : [];
    return installedCache.slice().sort((a, b) => String(a.id).localeCompare(String(b.id)));
  }

  async function install(manifestFile, wasmFile) {
    if (!manifestFile || !wasmFile) throw new Error('Choose both a JSON manifest and a .wasm file.');
    const manifest = validateManifest(JSON.parse(await manifestFile.text()));
    if (wasmFile.size < 8 || wasmFile.size > MAX_WASM_BYTES) throw new Error('WASM file must be between 8 bytes and 4 MiB.');
    if (!String(wasmFile.name || '').toLowerCase().endsWith('.wasm')) throw new Error('The compiled Rust module must use the .wasm extension.');
    const bytes = await wasmFile.arrayBuffer();
    const validated = await runInWorker(manifest, bytes);
    const record = {
      id: manifest.id,
      manifest,
      bytes,
      enabled: true,
      installedAt: Date.now(),
      fileName: wasmFile.name
    };
    await databaseRequest('readwrite', store => store.put(record));
    const registration = registerDefinition(validated.definition);
    failures.delete(manifest.id);
    await refreshManager();
    return { id: manifest.id, name: manifest.name, registration, logs: validated.logs || [] };
  }

  async function loadEnabled() {
    const records = await listInstalled();
    const enabled = records.filter(record => record.enabled !== false);
    const enabledIds = new Set(enabled.map(record => record.id));
    const loaded = [];
    for (const record of enabled) {
      if (loadedIds.has(record.id)) { loaded.push(record.id); continue; }
      const dependencies = Array.isArray(record.manifest.dependencies) ? record.manifest.dependencies : [];
      const missing = dependencies.filter(id => !enabledIds.has(id));
      if (missing.length) {
        failures.set(record.id, 'Missing enabled dependencies: ' + missing.join(', '));
        continue;
      }
      try {
        const validated = await runInWorker(record.manifest, record.bytes);
        registerDefinition(validated.definition);
        failures.delete(record.id);
        loaded.push(record.id);
      } catch (error) {
        failures.set(record.id, error && error.message ? error.message : String(error));
      }
    }
    await refreshManager();
    return loaded;
  }

  async function setEnabled(id, enabled) {
    const record = await databaseRequest('readonly', store => store.get(id));
    if (!record) throw new Error('Mod is not installed.');
    record.enabled = !!enabled;
    await databaseRequest('readwrite', store => store.put(record));
    await refreshManager();
    return record.enabled;
  }

  async function remove(id) {
    await databaseRequest('readwrite', store => store.delete(id));
    failures.delete(id);
    // Already-registered code stays in the engine registry until a page reload.
    await refreshManager();
    return true;
  }

  async function refreshManager() {
    const records = await listInstalled();
    const list = document.getElementById('rustModList');
    const status = document.getElementById('rustModStatus');
    if (!list || !status) return records;
    list.replaceChildren();
    const enabledCount = records.filter(record => record.enabled !== false).length;
    status.textContent = records.length + ' installed · ' + enabledCount + ' enabled · ' + loadedIds.size + ' loaded in this page';
    if (!records.length) {
      const empty = document.createElement('p');
      empty.className = 'muted';
      empty.style.fontSize = '12px';
      empty.textContent = 'No Rust mods installed yet. Use the starter crate in mods/rust-template.';
      list.appendChild(empty);
      return records;
    }
    for (const record of records) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px;background:var(--panel2);border:1px solid var(--border);border-radius:8px';
      const left = document.createElement('div');
      left.style.cssText = 'display:flex;align-items:center;gap:9px;min-width:0';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = record.enabled !== false;
      checkbox.addEventListener('change', () => setEnabled(record.id, checkbox.checked).catch(showError));
      const text = document.createElement('div');
      text.style.minWidth = '0';
      const title = document.createElement('strong');
      title.textContent = record.manifest.name + ' · ' + record.manifest.version;
      title.style.display = 'block';
      title.style.fontSize = '12px';
      const detail = document.createElement('small');
      detail.textContent = record.id + (failures.has(record.id) ? ' · ' + failures.get(record.id) : '');
      detail.style.cssText = 'display:block;color:var(--muted);font-size:10px;overflow-wrap:anywhere';
      text.append(title, detail);
      left.append(checkbox, text);
      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'panel-button';
      removeButton.textContent = 'Remove';
      removeButton.style.padding = '7px 9px';
      removeButton.addEventListener('click', () => {
        if (!global.confirm('Remove this Rust mod from local storage? Reload PicoCraft to fully unload its registered content.')) return;
        remove(record.id).catch(showError);
      });
      row.append(left, removeButton);
      list.appendChild(row);
    }
    return records;
  }

  function showError(error) {
    const status = document.getElementById('rustModStatus');
    if (status) status.textContent = error && error.message ? error.message : String(error);
  }

  function bindManager() {
    const button = document.getElementById('rustModInstall');
    if (!button) return;
    button.addEventListener('click', async () => {
      const manifestFile = document.getElementById('rustModManifestFile').files[0];
      const wasmFile = document.getElementById('rustModWasmFile').files[0];
      const status = document.getElementById('rustModStatus');
      button.disabled = true;
      status.textContent = 'Checking manifest and running the WASM validation worker…';
      try {
        const result = await install(manifestFile, wasmFile);
        status.textContent = 'Installed ' + result.name + ' (' + result.id + '). It is enabled for the next local single-player world.';
        document.getElementById('rustModManifestFile').value = '';
        document.getElementById('rustModWasmFile').value = '';
      } catch (error) {
        showError(error);
      } finally {
        button.disabled = false;
        await refreshManager().catch(showError);
      }
    });
    refreshManager().catch(showError);
  }

  function getStatus() {
    return {
      abiVersion: ABI_VERSION,
      installedIds: installedCache.map(record => record.id),
      loadedIds: Array.from(loadedIds),
      failures: Object.fromEntries(failures.entries()),
      workerAvailable: typeof global.Worker === 'function',
      wasmAvailable: typeof global.WebAssembly === 'object'
    };
  }

  global.PicoCraftModRuntime = Object.freeze({
    abiVersion: ABI_VERSION,
    install,
    loadEnabled,
    listInstalled,
    setEnabled,
    remove,
    refreshManager,
    getStatus
  });

  bindManager();
})(window);
