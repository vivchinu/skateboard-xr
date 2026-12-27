/**
 * Unified Multi-Source Input Hub fusing:
 * 1) OS-Paired Bluetooth Gamepads (W3C Gamepad API: Xbox, DualSense, Switch Pro, 8BitDo) + Dual Rumble
 * 2) Direct Web Bluetooth BLE Controllers (via BluetoothControllerManager)
 * 3) WebXR Headset Controllers (XRInputSource thumbsticks, triggers, grip, face buttons + haptics)
 * 4) Keyboard + On-Screen Touch Virtual Controls
 */

function applyDeadzone(val, deadzone) {
  if (Math.abs(val) < deadzone) return 0;
  const sign = Math.sign(val);
  return sign * ((Math.abs(val) - deadzone) / (1 - deadzone));
}

export class UnifiedInputManager {
  constructor(bluetoothManager) {
    this.ble = bluetoothManager;
    this.deadzone = 0.14;
    this.hapticsEnabled = true;

    this.keys = new Set();
    this.touch = {
      steer: 0,
      throttle: 0,
      jump: false,
      kickflip: false,
      heelflip: false,
      shuvit: false,
      grab: false,
      grind: false,
      crouch: false,
      manual: false,
    };

    // Connected W3C Gamepads metadata
    this.gamepads = [];
    this.activeSource = 'keyboard'; // 'gamepad' | 'bluetooth' | 'xr' | 'keyboard' | 'touch'

    // Previous frame button states for clean rising-edge triggers
    this._prevButtons = {
      jump: false,
      kickflip: false,
      heelflip: false,
      shuvit: false,
      nextPreset: false,
      prevPreset: false,
      reset: false,
    };

    // Snapshot for UI live visualizer
    this.snapshot = {
      steer: 0,
      throttle: 0,
      jumpHeld: false,
      jumpPressed: false,
      kickflipPressed: false,
      heelflipPressed: false,
      shuvitPressed: false,
      grabHeld: false,
      grindHeld: false,
      crouchHeld: false,
      manualHeld: false,
      nextPresetPressed: false,
      prevPresetPressed: false,
      resetPressed: false,
      activeSource: 'keyboard',
      gamepadAxes: [0, 0, 0, 0],
      activeButtons: [],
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

  _bindEvents() {
    if (typeof window === 'undefined') return;

    window.addEventListener('keydown', (e) => {
      // Ignore keyboard gameplay when typing in inputs or interacting inside open modals
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (document.querySelector('dialog[open]:modal')) return;

      const code = e.code;
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code) &&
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

    window.addEventListener('gamepadconnected', (e) => {
      this._refreshGamepads();
      this.activeSource = 'gamepad';
      this._emit();
      this.triggerHaptics(0.35, 110);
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
      mapping: gp.mapping,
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

  /**
   * Poll all input channels (Gamepad API, Web Bluetooth BLE, WebXR controllers, Keyboard, Touch)
   * and return a unified normalized control snapshot for this frame.
   */
  poll(xrSession = null) {
    let steer = 0;
    let throttle = 0;
    let jump = false;
    let kickflip = false;
    let heelflip = false;
    let shuvit = false;
    let grab = false;
    let grind = false;
    let crouch = false;
    let manual = false;
    let nextPreset = false;
    let prevPreset = false;
    let reset = false;

    let detectedSource = this.activeSource;
    const activeButtons = [];
    const gamepadAxes = [0, 0, 0, 0];

    // 1. Keyboard input
    const kbSteer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbThrottle =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);

    if (kbSteer !== 0 || kbThrottle !== 0 || this.keys.size > 0) {
      steer = kbSteer;
      throttle = kbThrottle;
      jump = this.keys.has('Space');
      kickflip = this.keys.has('KeyJ') || this.keys.has('KeyZ');
      heelflip = this.keys.has('KeyK') || this.keys.has('KeyX');
      shuvit = this.keys.has('KeyL') || this.keys.has('KeyC');
      grab = this.keys.has('KeyE');
      grind = this.keys.has('KeyF');
      crouch = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      manual = this.keys.has('KeyM') || this.keys.has('KeyQ');
      reset = this.keys.has('KeyR');
      prevPreset = this.keys.has('BracketLeft');
      nextPreset = this.keys.has('BracketRight');
      if (kbSteer || kbThrottle || jump || kickflip || heelflip || shuvit) {
        detectedSource = 'keyboard';
      }
    }

    // 2. Touch virtual pad
    if (Math.abs(this.touch.steer) > Math.abs(steer)) steer = this.touch.steer;
    if (Math.abs(this.touch.throttle) > Math.abs(throttle)) throttle = this.touch.throttle;
    jump ||= this.touch.jump;
    kickflip ||= this.touch.kickflip;
    heelflip ||= this.touch.heelflip;
    shuvit ||= this.touch.shuvit;
    grab ||= this.touch.grab;
    grind ||= this.touch.grind;
    crouch ||= this.touch.crouch;
    manual ||= this.touch.manual;

    // 3. Direct Web Bluetooth BLE stream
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

    // 4. Standard OS-Paired Bluetooth Gamepad API (Xbox / DualSense / Switch Pro / 8BitDo)
    const liveGamepads = this._refreshGamepads();
    for (const gp of liveGamepads) {
      const lx = applyDeadzone(gp.axes[0] ?? 0, this.deadzone);
      const ly = applyDeadzone(-(gp.axes[1] ?? 0), this.deadzone);
      const rx = applyDeadzone(gp.axes[2] ?? 0, this.deadzone);
      const ry = applyDeadzone(-(gp.axes[3] ?? 0), this.deadzone);
      gamepadAxes[0] = lx;
      gamepadAxes[1] = ly;
      gamepadAxes[2] = rx;
      gamepadAxes[3] = ry;

      const btn = (idx) => Boolean(gp.buttons[idx]?.pressed);
      const triggerVal = (idx) => gp.buttons[idx]?.value ?? 0;

      const rt = triggerVal(7); // Right Trigger = Push/Accelerate
      const lt = triggerVal(6); // Left Trigger = Brake / Manual
      const gpThrottle = Math.abs(ly) > 0.08 ? ly : rt - lt;

      let gpUsed = false;
      if (Math.abs(lx) > Math.abs(steer)) {
        steer = lx;
        gpUsed = true;
      }
      if (Math.abs(gpThrottle) > Math.abs(throttle)) {
        throttle = Math.max(-1, Math.min(1, gpThrottle));
        gpUsed = true;
      }

      if (btn(0)) {
        jump = true;
        activeButtons.push('A / Ollie');
        gpUsed = true;
      }
      if (btn(2)) {
        kickflip = true;
        activeButtons.push('X / Kickflip');
        gpUsed = true;
      }
      if (btn(3)) {
        heelflip = true;
        grind = true;
        activeButtons.push('Y / Heelflip & Grind');
        gpUsed = true;
      }
      if (btn(1)) {
        shuvit = true;
        activeButtons.push('B / 360 Shuvit');
        gpUsed = true;
      }
      if (btn(5)) {
        grab = true;
        crouch = true;
        activeButtons.push('RB / Grab & Pump');
        gpUsed = true;
      }
      if (btn(4)) {
        manual = true;
        grind = true;
        activeButtons.push('LB / Grind & Manual');
        gpUsed = true;
      }
      if (btn(9)) {
        reset = true;
        activeButtons.push('Menu / Reset');
        gpUsed = true;
      }
      if (btn(14)) {
        prevPreset = true;
        activeButtons.push('D-Left / Prev Ramp');
        gpUsed = true;
      }
      if (btn(15)) {
        nextPreset = true;
        activeButtons.push('D-Right / Next Ramp');
        gpUsed = true;
      }
      if (gpUsed) detectedSource = 'gamepad';
    }

    // 5. WebXR Headset Controllers (Quest Touch / Android XR / Pico)
    if (xrSession && xrSession.inputSources) {
      for (const source of xrSession.inputSources) {
        const gp = source.gamepad;
        if (!gp) continue;
        // Standard xr-standard mapping: thumbstick is axes[2], axes[3] (fallback [0],[1])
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
          } // Trigger = Ollie
          if (b(1)) {
            grab = true;
            crouch = true;
            xrUsed = true;
          } // Grip = Grab / Pump
          if (b(4)) {
            kickflip = true;
            xrUsed = true;
          } // A = Kickflip
          if (b(5)) {
            shuvit = true;
            xrUsed = true;
          } // B = 360 Shuvit
        } else if (source.handedness === 'left') {
          if (b(0)) {
            grind = true;
            xrUsed = true;
          } // Left Trigger = Grind
          if (b(1)) {
            manual = true;
            xrUsed = true;
          } // Left Grip = Manual
          if (b(4)) {
            heelflip = true;
            xrUsed = true;
          } // X = Heelflip
          if (b(5)) {
            nextPreset = true;
            xrUsed = true;
          } // Y = Cycle Ramp Preset
        } else {
          if (b(0)) jump = true;
        }

        if (xrUsed) detectedSource = 'xr';
      }
    }

    if (detectedSource !== this.activeSource) {
      this.activeSource = detectedSource;
    }

    // Rising-edge detection for discrete actions
    const jumpPressed = jump && !this._prevButtons.jump;
    const kickflipPressed = kickflip && !this._prevButtons.kickflip;
    const heelflipPressed = heelflip && !this._prevButtons.heelflip;
    const shuvitPressed = shuvit && !this._prevButtons.shuvit;
    const nextPresetPressed = nextPreset && !this._prevButtons.nextPreset;
    const prevPresetPressed = prevPreset && !this._prevButtons.prevPreset;
    const resetPressed = reset && !this._prevButtons.reset;

    this._prevButtons.jump = jump;
    this._prevButtons.kickflip = kickflip;
    this._prevButtons.heelflip = heelflip;
    this._prevButtons.shuvit = shuvit;
    this._prevButtons.nextPreset = nextPreset;
    this._prevButtons.prevPreset = prevPreset;
    this._prevButtons.reset = reset;

    this.snapshot = {
      steer,
      throttle,
      jumpHeld: jump,
      jumpPressed,
      kickflipPressed,
      heelflipPressed,
      shuvitPressed,
      grabHeld: grab,
      grindHeld: grind,
      crouchHeld: crouch,
      manualHeld: manual,
      nextPresetPressed,
      prevPresetPressed,
      resetPressed,
      activeSource: this.activeSource,
      gamepadAxes,
      activeButtons,
    };

    return this.snapshot;
  }

  /**
   * Fires haptic vibration on connected Bluetooth Gamepads AND WebXR headset controllers.
   */
  triggerHaptics(intensity = 0.5, durationMs = 100, xrSession = null) {
    if (!this.hapticsEnabled) return;

    // 1. W3C Gamepad API dual-rumble (Xbox / DualSense / Switch / 8BitDo)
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

    // 2. WebXR Controller Haptics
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
