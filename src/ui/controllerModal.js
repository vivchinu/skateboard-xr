/**
 * Native `<dialog>` Bluetooth & Gamepad Controller Pairing Hub.
 * Combines real Web Bluetooth pairing, automatic Bluetooth Gamepad API monitoring,
 * live analog stick & button visualizer, deadzone slider, haptic rumble test,
 * and cross-device control reference.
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

    this.bleStatusEl = document.getElementById('ble-status-text');
    this.bleDeviceMetaEl = document.getElementById('ble-device-meta');
    this.bleBridgeHintEl = document.getElementById('ble-bridge-hint');
    this.blePacketEl = document.getElementById('ble-packet-readout');
    this.gamepadListEl = document.getElementById('gamepad-list');

    this.stickDotEl = document.getElementById('live-stick-dot');
    this.liveButtonsEl = document.getElementById('live-active-buttons');
    this.deadzoneSlider = document.getElementById('input-deadzone');
    this.deadzoneValue = document.getElementById('input-deadzone-value');
    this.hapticsCheckbox = document.getElementById('input-haptics');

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
      this.notifications.announce('Sent vibration pulse to connected controllers');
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

  /**
   * Graceful fallback for browsers without native `<dialog closedby="any">`.
   */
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

    // 1. Update top HUD toolbar status pill
    if (this.badgeText && this.badgeDot) {
      if (hasGp) {
        const shortName = gamepads[0].id.split('(')[0].trim().slice(0, 18) || 'Controller';
        this.badgeText.textContent = shortName;
        this.badgeDot.dataset.state = 'connected';
      } else if (hasBle) {
        this.badgeText.textContent = this.ble.deviceName.slice(0, 18);
        this.badgeDot.dataset.state = 'connected';
      } else {
        this.badgeText.textContent = 'Pair Controller';
        this.badgeDot.dataset.state = 'idle';
      }
    }

    // 2. Update Web Bluetooth section
    if (this.bleStatusEl) {
      this.bleStatusEl.textContent = this.ble.statusMessage;
    }

    if (this.bleDeviceMetaEl) {
      if (hasBle) {
        const batt = this.ble.batteryLevel !== null ? ` · Battery ${this.ble.batteryLevel}%` : '';
        const stream =
          this.ble.activeCharacteristics.length > 0 ? ' · BLE Stream Active' : ' · Connected';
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

    if (this.disconnectBtn) {
      this.disconnectBtn.hidden = !hasBle;
    }

    if (this.pairAllBtn) {
      this.pairAllBtn.disabled = this.ble.connecting;
    }
    if (this.pairFilterBtn) {
      this.pairFilterBtn.disabled = this.ble.connecting;
    }

    // 3. Update OS-paired Bluetooth Gamepads list
    if (this.gamepadListEl) {
      this.gamepadListEl.replaceChildren();
      if (gamepads.length === 0) {
        const li = document.createElement('li');
        li.className = 'gamepad-empty';
        li.textContent =
          'No Bluetooth gamepad awake yet. Pair an Xbox, PlayStation, Switch Pro, or 8BitDo controller in your device Bluetooth settings and press any button.';
        this.gamepadListEl.appendChild(li);
      } else {
        for (const gp of gamepads) {
          const li = document.createElement('li');
          li.className = 'gamepad-card';
          const title = document.createElement('strong');
          title.textContent = gp.id;
          const meta = document.createElement('span');
          meta.className = 'gamepad-meta';
          meta.textContent = `${gp.axesCount} axes · ${gp.buttonsCount} buttons${gp.hasHaptics ? ' · Rumble ready' : ''}`;
          li.append(title, meta);
          this.gamepadListEl.appendChild(li);
        }
      }
    }
  }

  /**
   * Called each frame when the Controller Hub dialog is open to animate live stick & button readouts.
   */
  updateLiveVisualizer(snapshot) {
    if (!this.dialog?.open) return;

    if (this.stickDotEl) {
      const px = snapshot.steer * 28;
      const py = -snapshot.throttle * 28;
      this.stickDotEl.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    }

    if (this.liveButtonsEl) {
      const labels = [...snapshot.activeButtons];
      if (snapshot.jumpHeld && !labels.some((l) => l.includes('Ollie'))) labels.push('Ollie');
      if (snapshot.grabHeld && !labels.some((l) => l.includes('Grab'))) labels.push('Grab');
      if (snapshot.grindHeld && !labels.some((l) => l.includes('Grind'))) labels.push('Grind');
      if (snapshot.manualHeld && !labels.some((l) => l.includes('Manual'))) labels.push('Manual');
      this.liveButtonsEl.textContent =
        labels.length > 0
          ? labels.join(' · ')
          : `Steer ${snapshot.steer.toFixed(2)} · Push ${snapshot.throttle.toFixed(2)} (${snapshot.activeSource})`;
    }

    if (this.blePacketEl) {
      this.blePacketEl.textContent = this.ble.lastPacketSummary
        ? `BLE RX: ${this.ble.lastPacketSummary}`
        : 'BLE RX: Waiting for GATT telemetry (JSON, CSV, or binary joystick frame)';
    }
  }
}
