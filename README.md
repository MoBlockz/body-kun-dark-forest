# Body-kun // Midnight Woods

A pitch-black midnight **WebGL2 HDR** third-person 3D game inspired by *Samurai Jack*'s stark chiaroscuro atmosphere. Run, sprint, leap, and double-jump unarmed through a rain-drenched dark forest as a 32-joint articulated **Bandai S.H.Figuarts Male Body-kun (Gray & Solid Black Ver.)**.

**Play Live:** https://ty-robb.github.io/body-kun-dark-forest/

## Controls

| Input | Action |
|---|---|
| `WASD` / Arrow Keys | Move (camera-relative) |
| `Shift` | Sprint (with dynamic FOV boost) |
| `Space` | Soaring variable-height jump & aerial double-jump |
| Mouse / Drag | Orbit camera (pointer lock on click, drag fallback) |
| Scroll | Zoom camera distance |
| `B` | Toggle `Gray Ver.` / `Solid Black Ver.` |
| `G` | Graphics quality (`Ultra` / `High` / `Perf`) |
| `M` | Toggle procedural midnight rain, wind & footstep audio |
| `R` | Reset position to the trail start |

## Visuals & Engine

- **Always Pitch-Black Night**: Deep ink-black shadows & distant fog swallowing the woods beneath a giant luminous silver full moon with subtle lunar craters and twinkling stars.
- **Samurai Jack Chiaroscuro**: High-contrast stark silver moonlight, razor-sharp Fresnel silver rim lighting on Body-kun and wet bark, and 16-step Interleaved Gradient Noise volumetric silver moonbeams.
- **High-Graphics WebGL2 HDR Pipeline**:
  - Dual shadow maps: `2048×2048` static alpha-cutout forest + `1024×1024` dynamic player shadow map.
  - Readable `DEPTH_COMPONENT24` depth texture + 8-tap rotated-spiral contact **SSAO**.
  - **2-level wide separable Gaussian HDR bloom** (`RGBA16F` with `RGBA8` fallback), ACES filmic tone mapping, subtle chromatic aberration, cinema vignette & night film grain.
  - **Animated raindrop puddle ripples**, slanted falling silver night rain streaks, wet scaly bark & boulder tangent-plane micro-normals, wind-swaying alpha-cutout pine needles & serrated ferns.
- **Unarmed 32-Joint Body-kun**: Zero sword; full real-time procedural martial-arts idle, sprint stride with toe push-off, soaring leap, double-jump tuck, and landing squash.
- **Procedural Web Audio**: Continuous midnight rain & wind ambience, wet footsteps, jump whooshes, and landing thuds.

## Standalone Viewers & 3D Assets

- `preview.html` — Unarmed Male Body-kun studio viewer
- `forest-preview.html` — Dark Misty Forest environment viewer
- `body-kun-reference.glb`, `body-kun-apose.glb`, `dark-forest.glb` — Exported binary glTF 2.0 assets
