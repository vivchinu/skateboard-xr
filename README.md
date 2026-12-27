# SkateXR — Mixed Reality & Endless 3D Side-Scroller Skateboard Game

A WebXR Mixed Reality (`immersive-ar`) and **Endless 3D Side-Scroller** skateboard game built with Three.js and Vite, tailored for the **EvoFox One S** Bluetooth controller (plus any Xbox/DualSense/Switch/8BitDo gamepad, Web Bluetooth BLE controller, WebXR headset controllers, keyboard, or touch pad).

**Play Live:** https://vivchinu.github.io/skateboard-xr/

## Features

- **Dual Play Modes (1-Click or `SELECT` / `D-Pad ↑↓` / `Tab`)**:
  - **MR Park (Free-Roam)**: Six modular ramp archetypes (**Vert Half-Pipe**, **Quarter-Pipe Deck**, **Street Funbox & A-Frame Rail**, **Launch Kicker & Gap**, **Mega Spine Transfer**, and **Flow Wave & Rainbow Rail**), preset layouts, custom park builder, and WebXR floor anchoring + room scaling.
  - **Endless 3D Side-Scroller**: Infinite procedural 3D street course streaming rolling pump hills, open urban pit gaps, 10-stair handrail sets, elevated high-reward Sky Rails, Rainbow Arch rails, rooftop mega drops, spinning Golden Skate Stars, distance/best-distance tracking, and Mixed Reality diorama treadmill mode.
- **EvoFox One S Controller Mapping**:
  - **Auto X-Input & Android D-Input HID Detection** + interactive live EvoFox One S schematic inside the Controller Hub.
  - **Left Stick (`LS`)**: Carve & 360 Air Spins (MR Park) · Speed/Brake & Air Pitch / **Backflip / Frontflip** (Endless 3D).
  - **Right Stick (`RS`)**: Ground Camera Orbit (Park) / **Manual & Nose Manual** (Endless 3D) · Mid-air **Flick-It Tricks** (`Left` Kickflip, `Right` Heelflip, `Down` 360 Pop Shuvit, `Up` Impossible, `Diagonal` 360 Treflip).
  - **RT / LT Triggers**: Analog Push/Sprint & smoky **Powerslides**.
  - **A / X / Y / B**: Ollie (charge & pop), Kickflip, Heelflip + Rail Grind Lock, 360 Pop Shuvit + Landing Revert (`X+B` = 360 Treflip).
  - **RB / LB**: Melon Grab + Transition Pump / Tail Grab + Manual & Grind Lock.
  - **L3 / R3 / SELECT / START**: Switch Stance (Regular ↔ Goofy +25% bonus) / Reset Camera / Toggle Endless 3D ↔ MR Park / Reset or Instant Restart.
  - **Rear Paddles (`M1` / `M2`)**: Program `M1 → A` (Ollie) and `M2 → RB` (Grab/Pump) for effortless dual-stick Flick-It riding.
- **Enhanced Physics & Stylized Skater**:
  - Colorblock streetwear hoodie, hood collar & drawstrings, reflective shades, backwards snapback cap, baggy cargo denim, striped crew socks, vulcanized sneakers, and 7-ply maple deck.
  - Interactive **Grind & Manual Balance Meter**, **Flow Heat (`1×` → `3× MAX`)** with dynamic speed FOV, slope-matched **Perfect Landings** with speed bursts, powerslides with smoke, and procedural Web Audio SFX.

## Running Locally

```bash
npm install
npm run dev        # Standard local dev
npm run dev:https  # Self-signed HTTPS over LAN for headset testing
npm test           # Run 7 automated unit tests (ramps, physics, endless chunks, EvoFox & BLE parsers)
npm run build      # Build production bundle to dist/
```
