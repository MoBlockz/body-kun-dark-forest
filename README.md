# MugeN // Body-kun Midnight Sword PvP

A pitch-black midnight **WebGL2 HDR** fast-paced sword PvP game inspired by Roblox **MugeN (`無限`)**. Wield a curved katana & lacquered hip sheath (`saya`) in an oppressive dark forest against an eerie pale-faced **Witch-Hat Shadow Duelist**, with 4-hit slashing sequences, glowing 3D blade ribbon trails, blocking, **Perfect Parrying**, blade clashes, flash-step dashing, skills, Awakening, and full **multi-touch mobile controls**.

**Play Live:** https://ty-robb.github.io/body-kun-dark-forest/

## Desktop Controls

| Input | Action |
|---|---|
| `WASD` / Arrows | Move (camera-relative) |
| `Shift` | Sprint |
| `LMB` | 4-hit katana slashing combo (auto-draws if sheathed) |
| `F` / `RMB` | Hold to Block (Guard bar) · Tap on enemy telegraph for **Perfect Parry** |
| `E` | Draw / Sheathe katana (`saya` scabbard on left hip) |
| `Q` | Flash-Step Dash (with lightning arc & i-frames) |
| `C` | Chase lightning lunge onto Rival |
| `T` | Toggle Target Lock-On |
| `1` / `2` / `3` | Sword Skills: **Iaido Flash**, **Crescent Cleave**, **Tempest Flurry** |
| `G` | Activate **MugeN Awakening (`無限`)** when gauge reaches 100% |
| `Space` | Variable-height jump & aerial double-jump |
| Mouse / Drag / Scroll | Orbit camera & zoom |
| `B` / `M` / `R` | Gray vs Black finish / Audio toggle / Reset |

## Mobile & Touch Controls

Touch controls appear automatically on touchscreens & narrow viewports (`≤ 640px`), and can also be toggled anytime with the **`Touch`** pill:

- **Left Virtual Thumbstick**: Analog camera-relative movement (push past outer ring for auto-sprint)
- **Right Canvas Drag / Pinch**: Orbit camera with one finger; pinch with two fingers to zoom
- **Right Action Arc**:
  - **`SLASH`**: Tap or hold for fast 4-hit katana combo chains
  - **`GUARD`**: Hold to block; tap on the rival's red telegraph aura to **Perfect Parry**
  - **`DASH`** / **`CHASE`** / **`JUMP`** (tap again mid-air for double-jump)
  - **`SHEATH`** / **`LOCK`** / **`RUN`** chips
- **Bottom Hotbar**: Tap **`1 IAIDO`**, **`2 CLEAVE`**, **`3 FLURRY`**, or **`G 無限`** directly

## Engine & Visuals

- **Oppressive MugeN Darkness**: Ultra-dark ink shadows, heavy fog swallowing the woods, haunting veiled full moon, cold silver-blue rim silhouettes, cool-desaturated horror grading, vignette & film grain.
- **3D HDR Combat VFX**: Sub-stepped GPU **katana slash ribbon trails** (gold-amber → electric-cyan for Player; crimson → ghost-silver for Rival), crackling midpoint-displaced 3D lightning bolts, expanding shockwave rings, dynamic combat point light, hit-stop, camera shake & impact flash/chromatic aberration.
- **Dual Characters (`src/weapons.js`)**: Articulated 32-joint **S.H.Figuarts Male Body-kun** + procedural curved katana & lacquered `saya` scabbard, facing a custom **Witch-Hat Shadow Duelist** with porcelain face mask, hollow eyes, pale bangs, and flared dark mantle.
- **Dual Shadows, SSAO & Bloom**: `2048×2048` static alpha-cutout forest + `1024×1024` dynamic fighter shadows, `DEPTH_COMPONENT24` 8-tap SSAO, 2-level wide separable HDR bloom, soft raindrop puddle ripples & slanted falling silver rain.
- **Procedural Web Audio (`src/audio.js`)**: Katana metallic draw *shing!*, scabbard *clack*, razor slashes, multi-partial steel clash & thunder Perfect Parry, dash zap, Awakening thunderclap, rain & wind.
