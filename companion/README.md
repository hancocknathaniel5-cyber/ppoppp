# PicoCraft Companion

PicoCraft Companion packages the browser client locally so Single Player does not need the Pico server or an internet connection after installation.

## Build

From the repository root:

```powershell
py tools/build_companion.py
```

This creates `dist/PicoCraft-Companion`.

## Install for local testing

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select the `dist/PicoCraft-Companion` folder.
5. Click the PicoCraft extension icon to launch the game.

## Current scope

- Single-player client is packaged locally.
- Three.js r187 WebGPU modules are bundled locally.
- The extension page is a secure origin, so the WebGPU secure-context check accepts it.
- Multiplayer still requires a separately running PicoCraft server. Connection permissions and the online join flow are the next integration step.

The build deliberately excludes `three/three.module.js`, the legacy WebGL bundle. The active renderer imports `three.webgpu.js`, which uses the core and TSL modules.
