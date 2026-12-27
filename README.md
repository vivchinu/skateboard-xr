# SkateXR — Mixed Reality WebXR Skateboard Game

A WebXR Mixed Reality (`immersive-ar`) skateboard game built with Three.js and Vite where you control an articulated 3D skater across six modular ramp archetypes using Bluetooth controllers, WebXR headset controllers, keyboard, or on-screen touch controls.

## Features

- **WebXR Mixed Reality (`immersive-ar`)**: Transparent passthrough canvas, grounded `ShadowMaterial` floor shadow catcher, DOM Overlay HUD, hit-test surface anchoring (`Anchor on Floor`), and 4 room-scale presets (**Tabletop 12%**, **Living Room 28%**, **Garage 55%**, **Life-Size 100%**). Includes a sunlit 3D skatepark studio mode and an opt-in camera passthrough preview for desktop/mobile browsers without a headset.
- **Bluetooth Controller Pairing Hub**:
  - **Web Bluetooth API (`navigator.bluetooth.requestDevice`)**: Pair nearby BLE controllers or custom ESP32/Arduino BLE gamepads (supports Nordic UART, HM-10, Battery Service, and JSON / CSV / ASCII / compact binary joystick frames).
  - **W3C Gamepad API**: Automatic support for Xbox, PlayStation DualSense/DualShock, Nintendo Switch Pro, and 8BitDo Bluetooth controllers with live stick monitoring, deadzone tuning, and dual-rumble haptics.
  - **WebXR Controllers**: Native thumbstick, trigger, grip, button, and haptic pulse support on Meta Quest and Android XR headsets.
- **6 Modular Ramp Archetypes & Custom Park Builder**:
  1. **Vert Half-Pipe** — Twin curved birch transitions and steel coping lips.
  2. **Quarter-Pipe Deck** — Curved launch transition, top deck, and coping rail.
  3. **Street Funbox & Rail** — Four-sided pyramid hip deck, A-frame street down-rail, and waxed concrete hubba ledge.
  4. **Launch Kicker & Gap** — Concave launch ramp over a 2.6 m striped gap into a landing bank.
  5. **Mega Spine Transfer** — Back-to-back curved transitions meeting at a grindable coping spine.
  6. **Flow Wave & Rainbow Rail** — Speed pump roller, curved turnaround bank, and arching rainbow grind rail.
- **Skate Physics, Tricks & Procedural Web Audio**: Carving, pushing, pumping transitions, vert launches, charge-and-release Ollies, Kickflips, Heelflips, 360 Pop Shuvits, Melon Grabs, mid-air 180–720 spins, magnetic rail/coping grinding with sparks, Manuals, combo multipliers, and zero-dependency procedural Web Audio SFX.

## Running Locally

```bash
npm install
npm run dev
```

### Testing on a Mixed Reality Headset (Meta Quest / Android XR)

WebXR (`immersive-ar`) and Web Bluetooth require a secure HTTPS context when accessed over a local network. Start Vite with self-signed HTTPS enabled:

```bash
npm run dev:https
```

Then open the printed `https://<your-lan-ip>:5173` URL in your headset's browser (accept the local dev certificate) and click **Enter Mixed Reality**.

## Testing & Production Build

```bash
npm test      # Runs unit tests for ramp geometry, skate physics, grinding, and BLE packet parsing
npm run build # Builds production bundle to dist/
```
