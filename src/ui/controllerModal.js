/**
 * Native `<dialog>` EvoFox One S Bluetooth & Gamepad Controller Pairing Hub.
 * Features an interactive live SVG diagram modeled on the EvoFox One S hardware
 * (symmetrical analog sticks, top-left D-Pad, Xbox-colored A/B/X/Y, SELECT/START/HOME,
 * LB/RB/LT/RT triggers, and M1/M2 rear paddle tips), X-Input/D-Input profile selector,
 * Web Bluetooth pairing, deadzone tuning, and rumble test.
 */
export class ControllerModalUI {
  constructor({ bluetoothManager, inputManager, xrManager, notifications }) {
    this.ble = bluetoothManager;
    this.input = inputManager;
    this.xr = xrManager;
    this.notifications = notifications;

    this.dialog = document.getElementById('controller-modal');
    this.openBtn = document.getElementById('btn-open-controller');
    this.badgeText = document.getElementById('controller-badge-text');
    this.badgeDot = document.getElementById('controller-badge-dot');

    this.pairAllBtn = document.getElementById('btn-ble-pair-all');
    this.pairFilterBtn = document.getElementById('btn-ble-pair-filter');
    this.disconnectBtn = document.getElementById('btn-ble-disconnect');
    this.testRumbleBtn = document.getElementById('btn-test-rumble');
    this.profileSelect = document.getElementById('evofox-profile-mode');

    this.bleStatusEl = document.getElementById('ble-status-text');
    this.bleDeviceMetaEl = document.getElementById('ble-device-meta');
    this.bleBridgeHintEl = document.getElementById('ble-bridge-hint');
    this.blePacketEl = document.getElementById('ble-packet-readout');
    this.gamepadListEl = document.getElementById('gamepad-list');

    this.liveButtonsEl = document.getElementById('live-active-buttons');
    this.deadzoneSlider = document.getElementById('input-deadzone');
    this.deadzoneValue = document.getElementById('input-deadzone-value');
    this.hapticsCheckbox = document.getElementById('input-haptics');

    // Live SVG elements inside the EvoFox One S hardware schematic
    this.svgEls = {
      lsKnob: document.getElementById('evo-ls-knob'),
      rsKnob: document.getElementById('evo-rs-knob'),
      a: document.getElementById('evo-btn-a'),
      b: document.getElementById('evo-btn-b'),
      x: document.getElementById('evo-btn-x'),
      y: document.getElementById('evo-btn-y'),
      lb: document.getElementById('evo-btn-lb'),
      rb: document.getElementById('evo-btn-rb'),
      lt: document.getElementById('evo-btn-lt'),
      rt: document.getElementById('evo-btn-rt'),
      select: document.getElementById('evo-btn-select'),
      start: document.getElementById('evo-btn-start'),
      dUp: document.getElementById('evo-dpad-up'),
      dDown: document.getElementById('evo-dpad-down'),
      dLeft: document.getElementById('evo-dpad-left'),
      dRight: document.getElementById('evo-dpad-right'),
    };

    this._bindEvents();
    this._setupLightDismissFallback();
    this.renderStatus();
  }

  _bindEvents() {
    this.openBtn?.addEventListener('click', () => this.open());

    this.dialog?.addEventListener('close', () => {
      this.dialog.returnValue = '';
      this.notifications.flushPending();
    });

    this.pairAllBtn?.addEventListener('click', async () => {
      const res = await this.ble.pairDevice({ filterControllersOnly: false });
      this.renderStatus();
      if (res.ok) {
        this.notifications.announce(`Paired with Bluetooth device ${res.deviceName}`);
      }
    });

    this.pairFilterBtn?.addEventListener('click', async () => {
      const res = await this.ble.pairDevice({ filterControllersOnly: true });
      this.renderStatus();
      if (res.ok) {
        this.notifications.announce(`Paired with Bluetooth controller ${res.deviceName}`);
      }
    });

    this.disconnectBtn?.addEventListener('click', () => {
      this.ble.disconnect();
      this.renderStatus();
    });

    this.testRumbleBtn?.addEventListener('click', () => {
      this.input.triggerHaptics(0.85, 220, this.xr.session);
      this.notifications.announce('Sent dual-rumble vibration pulse to connected controllers');
    });

    this.profileSelect?.addEventListener('change', (e) => {
      this.input.setProfileMode(e.target.value);
    });

    this.deadzoneSlider?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.input.deadzone = pct / 100;
      if (this.deadzoneValue) this.deadzoneValue.textContent = `${pct}%`;
    });

    this.hapticsCheckbox?.addEventListener('change', (e) => {
      this.input.hapticsEnabled = Boolean(e.target.checked);
    });

    this.ble.onChange(() => this.renderStatus());
    this.input.onChange(() => this.renderStatus());
  }

  _setupLightDismissFallback() {
    if (!this.dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e) => {
      const r = this.dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    this.dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e);
    });
    this.dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e)) this.dialog.close();
    });
  }

  open() {
    if (!this.dialog || this.dialog.open) return;
    this.renderStatus();
    this.dialog.showModal();
  }

  renderStatus() {
    const gamepads = this.input.getConnectedGamepads();
    const hasBle = this.ble.connected;
    const hasGp = gamepads.length > 0;

    if (this.badgeText && this.badgeDot) {
      if (hasGp) {
        const shortName = gamepads[0].id.split('(')[0].trim().slice(0, 18) || 'EvoFox One S';
        this.badgeText.textContent = shortName;
        this.badgeDot.dataset.state = 'connected';
      } else if (hasBle) {
        this.badgeText.textContent = this.ble.deviceName.slice(0, 18);
        this.badgeDot.dataset.state = 'connected';
      } else {
        this.badgeText.textContent = 'EvoFox / Pair BT';
        this.badgeDot.dataset.state = 'idle';
      }
    }

    if (this.bleStatusEl) this.bleStatusEl.textContent = this.ble.statusMessage;

    if (this.bleDeviceMetaEl) {
      if (hasBle) {
        const batt = this.ble.batteryLevel !== null ? ` · Battery ${this.ble.batteryLevel}%` : '';
        const stream = this.ble.activeCharacteristics.length > 0 ? ' · BLE Stream Active' : ' · Connected';
        this.bleDeviceMetaEl.textContent = `${this.ble.deviceName}${batt}${stream}`;
        this.bleDeviceMetaEl.hidden = false;
      } else {
        this.bleDeviceMetaEl.hidden = true;
      }
    }

    if (this.bleBridgeHintEl) {
      this.bleBridgeHintEl.textContent = this.ble.bridgeHint;
      this.bleBridgeHintEl.hidden = !this.ble.bridgeHint;
    }

    if (this.disconnectBtn) this.disconnectBtn.hidden = !hasBle;
    if (this.pairAllBtn) this.pairAllBtn.disabled = this.ble.connecting;
    if (this.pairFilterBtn) this.pairFilterBtn.disabled = this.ble.connecting;

    if (this.gamepadListEl) {
      this.gamepadListEl.replaceChildren();
      if (gamepads.length === 0) {
        const li = document.createElement('li');
        li.className = 'gamepad-empty';
        li.textContent =
          'Pair your EvoFox One S in X-Input (HOME + X) or Android mode via device Bluetooth settings, then press A or move either stick to wake it here.';
        this.gamepadListEl.appendChild(li);
      } else {
        for (const gp of gamepads) {
          const li = document.createElement('li');
          li.className = 'gamepad-card';
          const title = document.createElement('strong');
          title.textContent = gp.id;
          const meta = document.createElement('span');
          meta.className = 'gamepad-meta';
          meta.textContent = `Mode: ${gp.mapping} · ${gp.axesCount} axes · ${gp.buttonsCount} buttons${gp.hasHaptics ? ' · Dual Rumble Ready' : ''}`;
          li.append(title, meta);
          this.gamepadListEl.appendChild(li);
        }
      }
    }
  }

  /**
   * Animates the live EvoFox One S SVG diagram & button readouts every frame while open.
   */
  updateLiveVisualizer(snapshot) {
    if (!this.dialog?.open) return;

    const evo = snapshot.evoFox;
    if (evo) {
      if (this.svgEls.lsKnob) {
        this.svgEls.lsKnob.setAttribute('transform', `translate(${(evo.lx * 9).toFixed(1)}, ${(-evo.ly * 9).toFixed(1)})`);
      }
      if (this.svgEls.rsKnob) {
        this.svgEls.rsKnob.setAttribute('transform', `translate(${(evo.rx * 9).toFixed(1)}, ${(-evo.ry * 9).toFixed(1)})`);
      }

      const toggleActive = (el, active) => {
        if (el) el.classList.toggle('evo-active', Boolean(active));
      };
      toggleActive(this.svgEls.a, evo.a);
      toggleActive(this.svgEls.b, evo.b);
      toggleActive(this.svgEls.x, evo.x);
      toggleActive(this.svgEls.y, evo.y);
      toggleActive(this.svgEls.lb, evo.lb);
      toggleActive(this.svgEls.rb, evo.rb);
      toggleActive(this.svgEls.lt, evo.lt > 0.12);
      toggleActive(this.svgEls.rt, evo.rt > 0.12);
      toggleActive(this.svgEls.select, evo.select);
      toggleActive(this.svgEls.start, evo.start);
      toggleActive(this.svgEls.dUp, evo.dUp);
      toggleActive(this.svgEls.dDown, evo.dDown);
      toggleActive(this.svgEls.dLeft, evo.dLeft);
      toggleActive(this.svgEls.dRight, evo.dRight);
    }

    if (this.liveButtonsEl) {
      const labels = [...snapshot.activeButtons];
      if (snapshot.jumpHeld && !labels.some((l) => l.includes('Ollie'))) labels.push('A · Ollie');
      this.liveButtonsEl.textContent =
        labels.length > 0
          ? labels.join('  |  ')
          : `LS (${snapshot.steer.toFixed(2)}, ${snapshot.throttle.toFixed(2)}) · RS (${snapshot.rightStickX.toFixed(2)}, ${snapshot.rightStickY.toFixed(2)}) · ${snapshot.activeSource}`;
    }

    if (this.blePacketEl) {
      this.blePacketEl.textContent = this.ble.lastPacketSummary
        ? `BLE RX: ${this.ble.lastPacketSummary}`
        : 'BLE RX: Ready for GATT telemetry or OS Bluetooth Gamepad API';
    }
  }
}
