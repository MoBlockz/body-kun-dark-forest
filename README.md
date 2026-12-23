# Body-kun // Dark Misty Forest

A high-graphics, zero-dependency **WebGL2 HDR** third-person 3D game where you run, sprint, jump, double-jump, climb mossy boulders/logs, and swing a katana as a fully articulated **Bandai S.H.Figuarts Male Body-kun (Gray & Solid Black Ver.)** inside a dark, atmospheric misty forest.

**Play Live:** https://ty-robb.github.io/body-kun-dark-forest/

## Controls

| Input | Action |
|---|---|
| `WASD` / Arrow Keys | Move (camera-relative) |
| `Shift` | Sprint (with dynamic FOV boost) |
| `Space` | Variable-height jump & mid-air double-jump |
| Mouse / Drag | Orbit camera (pointer lock on click, drag fallback) |
| Scroll | Zoom camera distance |
| `Left Click` / `E` | Katana slash flourish |
| `B` | Toggle `Gray Ver.` / `Solid Black Ver.` |
| `F` | Toggle katana equipped / unarmed |
| `1` / `2` / `3` | Atmosphere (`Deep Mist` / `Moonlit Twilight` / `Silver Dawn`) |
| `G` | Graphics quality (`Ultra` / `High` / `Perf`) |
| `M` | Toggle procedural forest wind & foley audio |
| `R` | Reset position to the misty trail start |

## Rendering & Architecture

- **Pure WebGL2 + Vanilla ES Modules** (zero build step, zero external CDNs or asset dependencies).
- **Dual Shadow Maps**: `2048×2048` static forest shadow map with procedural foliage alpha-cutout (`discard;`) + `1024×1024` dynamic player shadow map following Body-kun every frame.
- **HDR Offscreen Pipeline & Bloom**: `RGBA16F` (with automatic `RGBA8` fallback) → bright-pass extraction → separable 9-tap Gaussian blur → ACES filmic tone mapping → vignette & film grain.
- **Atmospheric Dark Forest**: Displaced `104×104` woodland trail with specular mud puddles, tangent-plane-perturbed 3D bark & mossy boulder micro-normals, wind-swaying alpha-cutout pine needles / serrated bipinnate ferns / canopy leaf sprays, layered height fog with `fogStart`, and 12-step Interleaved Gradient Noise volumetric god-rays.
- **33-Joint Articulated Body-kun**: Real-time procedural animation (breathing idle, walk/run/sprint stride with toe push-off, coyote time + jump buffer, double-jump tuck, landing squash, and diagonal katana slash) updating transforms on GPU-resident meshes with zero geometry rebuilds.
- **Procedural Web Audio**: Synthesized forest breeze, footsteps, jumps, landing thuds, and katana whoosh.

## Standalone Viewers & 3D Assets

- `preview.html` — Articulated Male Body-kun studio viewer
- `forest-preview.html` — Dark Misty Forest environment viewer
- `body-kun-reference.glb`, `body-kun-apose.glb`, `dark-forest.glb` — Exported binary glTF 2.0 assets
