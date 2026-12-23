# Nightfall — Blackpine Grove

[Play on GitHub Pages](https://ty-robb.github.io/body-kun-dark-forest/) or download **game-preview.html** and open it in a WebGL2 browser. All models, shaders and audio run locally.

## Install and play offline

Open [Nightfall](https://ty-robb.github.io/body-kun-dark-forest/) online once. Wait for **Install Nightfall** to appear after the offline files finish downloading. On iPhone or iPad, open the site in Safari and use **Share → Add to Home Screen**. On Android or desktop Chromium browsers use **Install Nightfall** or the browser app installation menu. Keep the site's stored data to play offline.

On Windows x64 you can also extract the [Windows ZIP](https://github.com/Ty-Robb/body-kun-dark-forest/releases/download/v1.1.0/Nightfall-Windows-x64.zip) and launch Nightfall.exe with the DLLs beside it. This unsigned build requires the Microsoft Edge WebView2 Runtime. If Application Control blocks it, use the installable web version. The game is embedded in the executable.

The graphics update adds stepped lighting, depth outlines on High and Ultra, low blue mist and tapered sword arcs. The gear button changes graphics quality. Use Perf for slower phones.

## Modes

- **Witch duel** pits you against a computer-controlled swordswoman. A red glow signals her windup. Tap guard as the blade arrives to parry. Hold guard to absorb a hit at the cost of stamina.
- **Local versus** puts two people on one keyboard with a shared camera. Both have a four-hit sword combo, guard, parry, jump and dash. The first player to win three rounds takes the match. There is no online matchmaking.
- **Explore the woods** removes the opponent. Run, double-jump and practice sword techniques.

| Action | Player 1 | Player 2 |
|---|---|---|
| Move | WASD | Arrow keys |
| Slash | X or left click | K |
| Guard / parry | F or right mouse | L |
| Dash | Q | J |
| Jump | Space | I |

Use E to sheath or draw, B for grey or black finish, M for audio, R to restart, and Esc for the menu. In solo play, use Shift to sprint, C to chase, T to toggle lock, 1–3 for special attacks and G to awaken. Drag to look and scroll to zoom.

On touchscreens, move with the left stick and drag or pinch on the right. Push the stick to its edge to sprint. Tap the gear for graphics, sound, touch controls and the menu. Select Perf on slower devices.

## Models and rendering

The equipped fighters are **ronin.glb** and **witch.glb**. The unarmed articulated figures are **body-kun-reference.glb** and **body-kun-apose.glb**. **dark-forest.glb** contains the grove. The GLBs include geometry, materials and vertex shading. The game adds procedural surfaces, weather, foliage cutouts, fog, animated lighting and blade trails in WebGL2.

## Build with Bun

Run from the repository root. On Windows, app/build.ps1 also packages the desktop game using .NET Framework and the pinned WebView2 SDK. Bump the cache version in sw.js when changing cached files. The game uses the modules in src directly. Regenerate the standalone HTML and assets after changing them.

```sh
bun src/export_glb.js
bun src/export_forest_glb.js
bun src/build_preview.js
bun src/build_forest_preview.js
bun src/build_game_preview.js
```
