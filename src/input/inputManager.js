/**
 * Unified Multi-Source Input Hub tuned specifically for the EvoFox One S Bluetooth Controller
 * (supporting both X-Input standard mapping and Android D-Input HID mapping),
 * plus Web Bluetooth BLE streams, WebXR Headset Controllers, Keyboard, and Virtual Touch Pad.
 *
 * EvoFox One S Mapping:
 * - Left Stick (LS): Carve / Steer & Push (Park) | Speed / Brake + Air Pitch & Flips (Side-Scroller)
 * - Right Stick (RS): Flick-It Tricks in Air (L=Kickflip, R=Heelflip, D=360 Shuvit, U=Impossible, Diag=Treflip)
 *                     Camera Orbit on Ground (Park) | Manual / Nose Manual + Balance (Side-Scroller)
 * - RT / LT: Analog Push / Sprint & Analog Powerslide / Brake
 * - A (Green): Hold to crouch/charge Ollie, Release to Pop
 * - X (Blue): Kickflip (X+B = 360 Treflip)
 * - Y (Yellow): Heelflip & Rail Grind Lock
 * - B (Red): 360 Pop Shuvit & Landing Revert
 * - RB: Melon Grab (Air) & Transition Pump / Crouch Boost (Ground)
 * - LB: Tail Grab (Air) & Manual / Grind Lock (Ground)
 * - L3: Switch Stance (Regular <-> Goofy)
 * - R3: Reset Camera Angle
 * - SELECT / D-Pad Up or Down: Toggle Endless 3D Side-Scroller <-> Mixed Reality Skatepark
 * - D-Pad Left / Right: Cycle Skatepark Ramp Presets
 * - START: Reset Skater / Instant Restart Endless Run
 */

function applyDeadzone(val, deadzone) {
  if (Math.abs(val) < deadzone) return 0;
  const sign = Math.sign(val);
  return sign * ((Math.abs(val) - deadzone) / (1 - deadzone));
}

/**
 * Pure parser normalizing an EvoFox One S (or standard/Android HID Bluetooth gamepad)
 * into a consistent physical control layout.
 */
export function readEvoFoxGamepad(gp, profileMode = 'auto', deadzone = 0.14) {
  const isDInput = profileMode === 'dinput' || (profileMode === 'auto' && gp.mapping !== 'standard');
  const axes = gp.axes || [];
  const buttons = gp.buttons || [];
  const btn = (idx) => Boolean(buttons[idx]?.pressed);
  const val = (idx) => buttons[idx]?.value ?? (btn(idx) ? 1 : 0);

  const lx = applyDeadzone(axes[0] ?? 0, deadzone);
  const ly = applyDeadzone(-(axes[1] ?? 0), deadzone);

  // Right stick: standard X-Input uses axes[2], axes[3]; some Android D-Input pads map RY to axes[5]
  const rawRx = axes[2] ?? 0;
  const rawRy = isDInput && axes.length >= 6 && Math.abs(axes[3] ?? 0) < 0.01 ? axes[5] ?? 0 : axes[3] ?? 0;
  const rx = applyDeadzone(rawRx, deadzone);
  const ry = applyDeadzone(-rawRy, deadzone);

  // D-pad HAT switch decoding for Android D-Input (axes[9]) when buttons 12-15 are absent
  let dUp = btn(12);
  let dDown = btn(13);
  let dLeft = btn(14);
  let dRight = btn(15);

  if (isDInput && axes.length >= 10 && !dUp && !dDown && !dLeft && !dRight) {
    const hat = axes[9];
    if (hat >= -1.05 && hat <= 1.05) {
      if (hat < -0.75 || hat > 0.85) dUp = true;
      if (hat > -0.15 && hat < 0.45) dDown = true;
      if (hat > 0.45 && hat < 0.95) dLeft = true;
      if (hat > -0.75 && hat < -0.15) dRight = true;
    }
  }

  if (isDInput) {
    // EvoFox One S in Android / D-Input Bluetooth mode
    const ltAxis = axes.length >= 5 && axes[3] > 0.1 ? (axes[3] + 1) * 0.5 : 0;
    const rtAxis = axes.length >= 5 && axes[4] > 0.1 ? (axes[4] + 1) * 0.5 : 0;
    return {
      mode: 'dinput',
      lx,
      ly,
      rx,
      ry,
      a: btn(0),
      b: btn(1),
      x: btn(3) || btn(2),
      y: btn(4),
      lb: btn(6),
      rb: btn(7),
      lt: Math.max(val(8), ltAxis),
      rt: Math.max(val(9), rtAxis),
      select: btn(10),
      start: btn(11),
      l3: btn(13),
      r3: btn(14),
      home: btn(12) && axes.length >= 10,
      dUp,
      dDown,
      dLeft,
      dRight,
    };
  }

  // EvoFox One S in X-Input / Xbox Wireless standard Bluetooth mode
  return {
    mode: 'xinput',
    lx,
    ly,
    rx,
    ry,
    a: btn(0),
    b: btn(1),
    x: btn(2),
    y: btn(3),
    lb: btn(4),
    rb: btn(5),
    lt: val(6),
    rt: val(7),
    select: btn(8),
    start: btn(9),
    l3: btn(10),
    r3: btn(11),
    home: btn(16),
    dUp,
    dDown,
    dLeft,
    dRight,
  };
}

export class UnifiedInputManager {
  constructor(bluetoothManager) {
    this.ble = bluetoothManager;
    this.deadzone = 0.14;
    this.hapticsEnabled = true;
    this.profileMode = 'auto'; // 'auto' | 'xinput' | 'dinput'

    this.keys = new Set();
    this.touch = {
      steer: 0,
      throttle: 0,
      brake: 0,
      jump: false,
      kickflip: false,
      heelflip: false,
      shuvit: false,
      treflip: false,
      grab: false,
      grind: false,
      crouch: false,
      manual: false,
    };

    this.gamepads = [];
    this.activeSource = 'keyboard';
    this._rsFlickCooldown = 0;

    this._prev = {
      jump: false,
      kickflip: false,
      heelflip: false,
      shuvit: false,
      treflip: false,
      impossible: false,
      nextPreset: false,
      prevPreset: false,
      modeToggle: false,
      stanceToggle: false,
      cameraReset: false,
      reset: false,
    };

    this.evoFoxLive = {
      mode: 'xinput',
      lx: 0,
      ly: 0,
      rx: 0,
      ry: 0,
      a: false,
      b: false,
      x: false,
      y: false,
      lb: false,
      rb: false,
      lt: 0,
      rt: 0,
      select: false,
      start: false,
      l3: false,
      r3: false,
      home: false,
      dUp: false,
      dDown: false,
      dLeft: false,
      dRight: false,
    };

    this.snapshot = {
      steer: 0,
      throttle: 0,
      brake: 0,
      rightStickX: 0,
      rightStickY: 0,
      jumpHeld: false,
      jumpPressed: false,
      kickflipPressed: false,
      heelflipPressed: false,
      shuvitPressed: false,
      treflipPressed: false,
      impossiblePressed: false,
      grabHeld: false,
      tailGrabHeld: false,
      grindHeld: false,
      crouchHeld: false,
      manualHeld: false,
      nextPresetPressed: false,
      prevPresetPressed: false,
      modeTogglePressed: false,
      stanceTogglePressed: false,
      cameraResetPressed: false,
      resetPressed: false,
      activeSource: 'keyboard',
      gamepadAxes: [0, 0, 0, 0],
      activeButtons: [],
      evoFox: this.evoFoxLive,
    };

    this.listeners = new Set();
    this._bindEvents();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) fn(this);
  }

  setProfileMode(mode) {
    this.profileMode = mode;
    this._emit();
  }

  _bindEvents() {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (document.querySelector('dialog[open]:modal')) return;

      const code = e.code;
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code) &&
        !['BUTTON', 'A'].includes(document.activeElement?.tagName)
      ) {
        e.preventDefault();
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });

    window.addEventListener('gamepadconnected', () => {
      this._refreshGamepads();
      this.activeSource = 'gamepad';
      this._emit();
      this.triggerHaptics(0.4, 120);
    });

    window.addEventListener('gamepaddisconnected', () => {
      this._refreshGamepads();
      this._emit();
    });
  }

  _refreshGamepads() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    const list = Array.from(navigator.getGamepads()).filter(Boolean);
    this.gamepads = list.map((gp) => ({
      index: gp.index,
      id: gp.id,
      mapping: gp.mapping || 'd-input / non-standard',
      buttonsCount: gp.buttons.length,
      axesCount: gp.axes.length,
      hasHaptics: Boolean(gp.vibrationActuator),
    }));
    return list;
  }

  getConnectedGamepads() {
    this._refreshGamepads();
    return this.gamepads;
  }

  setTouchControl(name, value) {
    if (name in this.touch) {
      this.touch[name] = value;
      if (value) this.activeSource = 'touch';
    }
  }

  poll(xrSession = null, isAirborne = false) {
    let steer = 0;
    let throttle = 0;
    let brake = 0;
    let rightStickX = 0;
    let rightStickY = 0;

    let jump = false;
    let kickflip = false;
    let heelflip = false;
    let shuvit = false;
    let treflip = false;
    let impossible = false;
    let grab = false;
    let tailGrab = false;
    let grind = false;
    let crouch = false;
    let manual = false;
    let nextPreset = false;
    let prevPreset = false;
    let modeToggle = false;
    let stanceToggle = false;
    let cameraReset = false;
    let reset = false;

    let detectedSource = this.activeSource;
    const activeButtons = [];
    const gamepadAxes = [0, 0, 0, 0];

    // Reset visual EvoFox state mirror
    const evo = {
      mode: this.profileMode === 'dinput' ? 'dinput' : 'xinput',
      lx: 0,
      ly: 0,
      rx: 0,
      ry: 0,
      a: false,
      b: false,
      x: false,
      y: false,
      lb: false,
      rb: false,
      lt: 0,
      rt: 0,
      select: false,
      start: false,
      l3: false,
      r3: false,
      home: false,
      dUp: false,
      dDown: false,
      dLeft: false,
      dRight: false,
    };

    // 1. Keyboard Input
    const kbSteer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbThrottle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    if (kbSteer !== 0 || kbThrottle !== 0 || this.keys.size > 0) {
      steer = kbSteer;
      throttle = kbThrottle;
      brake = kbThrottle < 0 ? -kbThrottle : 0;
      jump = this.keys.has('Space');
      kickflip = this.keys.has('KeyJ') || this.keys.has('KeyZ');
      heelflip = this.keys.has('KeyK') || this.keys.has('KeyX');
      shuvit = this.keys.has('KeyL') || this.keys.has('KeyC');
      treflip = this.keys.has('KeyU') || (kickflip && shuvit);
      impossible = this.keys.has('KeyI');
      grab = this.keys.has('KeyE');
      tailGrab = this.keys.has('KeyQ');
      grind = this.keys.has('KeyF');
      crouch = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      manual = this.keys.has('KeyM');
      stanceToggle = this.keys.has('KeyV');
      modeToggle = this.keys.has('Tab');
      reset = this.keys.has('KeyR');
      prevPreset = this.keys.has('BracketLeft');
      nextPreset = this.keys.has('BracketRight');

      // Mirror keyboard into EvoFox visual diagram for easy preview
      evo.lx = kbSteer;
      evo.ly = kbThrottle;
      evo.a = jump;
      evo.x = kickflip;
      evo.y = heelflip || grind;
      evo.b = shuvit;
      evo.rb = grab || crouch;
      evo.lb = tailGrab || manual;
      evo.rt = kbThrottle > 0 ? 1 : 0;
      evo.lt = brake;

      if (kbSteer || kbThrottle || jump || kickflip || heelflip || shuvit) {
        detectedSource = 'keyboard';
      }
    }

    // 2. Touch Virtual Pad
    if (Math.abs(this.touch.steer) > Math.abs(steer)) steer = this.touch.steer;
    if (Math.abs(this.touch.throttle) > Math.abs(throttle)) throttle = this.touch.throttle;
    if (this.touch.brake > brake) brake = this.touch.brake;
    jump ||= this.touch.jump;
    kickflip ||= this.touch.kickflip;
    heelflip ||= this.touch.heelflip;
    shuvit ||= this.touch.shuvit;
    treflip ||= this.touch.treflip;
    grab ||= this.touch.grab;
    grind ||= this.touch.grind;
    crouch ||= this.touch.crouch;
    manual ||= this.touch.manual;

    // 3. Direct Web Bluetooth BLE Stream
    if (this.ble && this.ble.connected) {
      const bleIn = this.ble.getLiveInput();
      if (Math.abs(bleIn.steer) > Math.abs(steer)) {
        steer = bleIn.steer;
        detectedSource = 'bluetooth';
      }
      if (Math.abs(bleIn.throttle) > Math.abs(throttle)) {
        throttle = bleIn.throttle;
        detectedSource = 'bluetooth';
      }
      if (bleIn.jump || bleIn.kickflip || bleIn.heelflip || bleIn.shuvit || bleIn.grab || bleIn.grind) {
        detectedSource = 'bluetooth';
      }
      jump ||= bleIn.jump;
      kickflip ||= bleIn.kickflip;
      heelflip ||= bleIn.heelflip;
      shuvit ||= bleIn.shuvit;
      grab ||= bleIn.grab;
      grind ||= bleIn.grind;
      crouch ||= bleIn.crouch;
      manual ||= bleIn.manual;
    }

    // 4. EvoFox One S / Standard & Android D-Input Bluetooth Gamepads
    const liveGamepads = this._refreshGamepads();
    for (const gp of liveGamepads) {
      const pad = readEvoFoxGamepad(gp, this.profileMode, this.deadzone);
      Object.assign(evo, pad);

      gamepadAxes[0] = pad.lx;
      gamepadAxes[1] = pad.ly;
      gamepadAxes[2] = pad.rx;
      gamepadAxes[3] = pad.ry;

      if (Math.abs(pad.rx) > Math.abs(rightStickX)) rightStickX = pad.rx;
      if (Math.abs(pad.ry) > Math.abs(rightStickY)) rightStickY = pad.ry;

      // Analog RT pushes forward cleanly; analog LT applies smooth powerslide / brake
      const gpThrottle = pad.rt > 0.08 || pad.lt > 0.08 ? pad.rt - pad.lt : pad.ly;

      let gpUsed = false;
      if (Math.abs(pad.lx) > Math.abs(steer)) {
        steer = pad.lx;
        gpUsed = true;
      }
      if (Math.abs(gpThrottle) > Math.abs(throttle)) {
        throttle = Math.max(-1, Math.min(1, gpThrottle));
        gpUsed = true;
      }
      if (pad.lt > brake) {
        brake = pad.lt;
        gpUsed = true;
      }

      // Face buttons (EvoFox One S Xbox-color layout: A=Green, B=Red, X=Blue, Y=Yellow)
      if (pad.a) {
        jump = true;
        activeButtons.push('A · Ollie');
        gpUsed = true;
      }
      if (pad.x && pad.b) {
        treflip = true;
        activeButtons.push('X+B · 360 Treflip');
        gpUsed = true;
      } else {
        if (pad.x) {
          kickflip = true;
          activeButtons.push('X · Kickflip');
          gpUsed = true;
        }
        if (pad.b) {
          shuvit = true;
          activeButtons.push('B · 360 Shuvit / Revert');
          gpUsed = true;
        }
      }
      if (pad.y) {
        heelflip = true;
        grind = true;
        activeButtons.push('Y · Heelflip & Grind');
        gpUsed = true;
      }

      // Bumpers & Triggers
      if (pad.rb) {
        grab = true;
        crouch = true;
        activeButtons.push('RB · Grab & Pump');
        gpUsed = true;
      }
      if (pad.lb) {
        tailGrab = true;
        manual = true;
        grind = true;
        activeButtons.push('LB · Tail Grab & Manual');
        gpUsed = true;
      }
      if (pad.rt > 0.15) {
        activeButtons.push(`RT · Push ${Math.round(pad.rt * 100)}%`);
        gpUsed = true;
      }
      if (pad.lt > 0.15) {
        activeButtons.push(`LT · Powerslide ${Math.round(pad.lt * 100)}%`);
        gpUsed = true;
      }

      // Right-Stick Flick-It Tricks while airborne!
      if (isAirborne) {
        const mag = Math.hypot(pad.rx, pad.ry);
        if (mag > 0.68) {
          gpUsed = true;
          if (Math.abs(pad.rx) > 0.45 && Math.abs(pad.ry) > 0.45) {
            treflip = true;
            activeButtons.push('RS Diag · 360 Treflip');
          } else if (pad.rx < -0.62) {
            kickflip = true;
            activeButtons.push('RS Left · Kickflip');
          } else if (pad.rx > 0.62) {
            heelflip = true;
            activeButtons.push('RS Right · Heelflip');
          } else if (pad.ry < -0.62) {
            shuvit = true;
            activeButtons.push('RS Down · 360 Shuvit');
          } else if (pad.ry > 0.62) {
            impossible = true;
            activeButtons.push('RS Up · Impossible');
          }
        }
      }

      // Center Buttons, Stick Clicks & D-Pad
      if (pad.l3) {
        stanceToggle = true;
        activeButtons.push('L3 · Switch Stance');
        gpUsed = true;
      }
      if (pad.r3) {
        cameraReset = true;
        activeButtons.push('R3 · Reset Cam');
        gpUsed = true;
      }
      if (pad.select || pad.dUp || pad.dDown) {
        modeToggle = true;
        activeButtons.push(pad.select ? 'SELECT · Switch Mode' : 'D-Pad · Switch Mode');
        gpUsed = true;
      }
      if (pad.start) {
        reset = true;
        activeButtons.push('START · Reset');
        gpUsed = true;
      }
      if (pad.dLeft) {
        prevPreset = true;
        activeButtons.push('D-Left · Prev Ramp');
        gpUsed = true;
      }
      if (pad.dRight) {
        nextPreset = true;
        activeButtons.push('D-Right · Next Ramp');
        gpUsed = true;
      }

      if (gpUsed) detectedSource = 'gamepad';
    }

    // 5. WebXR Headset Controllers
    if (xrSession && xrSession.inputSources) {
      for (const source of xrSession.inputSources) {
        const gp = source.gamepad;
        if (!gp) continue;
        const axX = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] ?? 0;
        const axY = gp.axes.length >= 4 ? -(gp.axes[3] ?? 0) : -(gp.axes[1] ?? 0);
        const sx = applyDeadzone(axX, this.deadzone);
        const sy = applyDeadzone(axY, this.deadzone);

        let xrUsed = false;
        if (Math.abs(sx) > Math.abs(steer)) {
          steer = sx;
          xrUsed = true;
        }
        if (Math.abs(sy) > Math.abs(throttle)) {
          throttle = sy;
          xrUsed = true;
        }

        const b = (i) => Boolean(gp.buttons[i]?.pressed);
        if (source.handedness === 'right') {
          if (b(0)) {
            jump = true;
            xrUsed = true;
          }
          if (b(1)) {
            grab = true;
            crouch = true;
            xrUsed = true;
          }
          if (b(4)) {
            kickflip = true;
            xrUsed = true;
          }
          if (b(5)) {
            shuvit = true;
            xrUsed = true;
          }
        } else if (source.handedness === 'left') {
          if (b(0)) {
            grind = true;
            xrUsed = true;
          }
          if (b(1)) {
            manual = true;
            xrUsed = true;
          }
          if (b(4)) {
            heelflip = true;
            xrUsed = true;
          }
          if (b(5)) {
            modeToggle = true;
            xrUsed = true;
          }
        } else if (b(0)) {
          jump = true;
        }

        if (xrUsed) detectedSource = 'xr';
      }
    }

    if (detectedSource !== this.activeSource) {
      this.activeSource = detectedSource;
    }

    this.evoFoxLive = evo;

    const edge = (curr, key) => {
      const pressed = curr && !this._prev[key];
      this._prev[key] = curr;
      return pressed;
    };

    this.snapshot = {
      steer,
      throttle,
      brake,
      rightStickX,
      rightStickY,
      jumpHeld: jump,
      jumpPressed: edge(jump, 'jump'),
      kickflipPressed: edge(kickflip, 'kickflip'),
      heelflipPressed: edge(heelflip, 'heelflip'),
      shuvitPressed: edge(shuvit, 'shuvit'),
      treflipPressed: edge(treflip, 'treflip'),
      impossiblePressed: edge(impossible, 'impossible'),
      grabHeld: grab,
      tailGrabHeld: tailGrab,
      grindHeld: grind,
      crouchHeld: crouch,
      manualHeld: manual,
      nextPresetPressed: edge(nextPreset, 'nextPreset'),
      prevPresetPressed: edge(prevPreset, 'prevPreset'),
      modeTogglePressed: edge(modeToggle, 'modeToggle'),
      stanceTogglePressed: edge(stanceToggle, 'stanceToggle'),
      cameraResetPressed: edge(cameraReset, 'cameraReset'),
      resetPressed: edge(reset, 'reset'),
      activeSource: this.activeSource,
      gamepadAxes,
      activeButtons,
      evoFox: evo,
    };

    return this.snapshot;
  }

  triggerHaptics(intensity = 0.5, durationMs = 100, xrSession = null) {
    if (!this.hapticsEnabled) return;

    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      for (const gp of navigator.getGamepads()) {
        const act = gp?.vibrationActuator;
        if (act && typeof act.playEffect === 'function') {
          act
            .playEffect('dual-rumble', {
              startDelay: 0,
              duration: durationMs,
              weakMagnitude: Math.min(1, intensity),
              strongMagnitude: Math.min(1, intensity * 0.8),
            })
            .catch(() => {});
        }
      }
    }

    if (xrSession && xrSession.inputSources) {
      for (const source of xrSession.inputSources) {
        const pulse = source.gamepad?.hapticActuators?.[0];
        if (pulse && typeof pulse.pulse === 'function') {
          pulse.pulse(Math.min(1, intensity), durationMs).catch(() => {});
        }
      }
    }
  }
}
