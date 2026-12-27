import './styles/main.css';
import * as THREE from 'three';
import { createParkTextures } from './scene/textures.js';
import { PARK_PRESETS, RAMP_CATALOG } from './scene/rampMath.js';
import { SkateparkManager } from './scene/ramps.js';
import { SkaterRig } from './scene/skaterRig.js';
import { ParkEnvironment } from './scene/environment.js';
import { SkatePhysics } from './physics/skatePhysics.js';
import { SkateSoundEngine } from './audio/soundEngine.js';
import { BluetoothControllerManager } from './input/bluetoothManager.js';
import { UnifiedInputManager } from './input/inputManager.js';
import { MixedRealityManager, MR_SCALE_PRESETS } from './xr/xrManager.js';
import { NotificationCenter } from './ui/notifications.js';
import { ControllerModalUI } from './ui/controllerModal.js';
import { RampDrawerUI } from './ui/rampDrawer.js';

const BEST_SCORE_STORAGE_KEY = 'skatexr_best_score_v1';
const PRESET_CYCLE_ORDER = ['full_park', 'vert_arena', 'street_plaza', 'big_air'];

class SkateXRApp {
  constructor() {
    this.canvas = document.getElementById('xr-canvas');
    this.domOverlayRoot = document.getElementById('xr-dom-overlay');
    this.cameraVideoEl = document.getElementById('mr-camera-feed');

    // 1. Three.js Renderer configured for WebXR Mixed Reality transparent passthrough
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.xr.enabled = true;

    // 2. Scene, Camera & Unified Park Root (scales/moves cleanly in Mixed Reality)
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.08, 120);
    this.camera.position.set(0, 4.6, 11.2);

    this.parkRoot = new THREE.Group();
    this.parkRoot.name = 'skatepark-root';
    this.scene.add(this.parkRoot);

    // 3. Procedural Textures, Environment, Ramps & Articulated Skater Rig
    this.textures = createParkTextures();
    this.environment = new ParkEnvironment(this.scene, this.parkRoot, this.textures);
    this.parkManager = new SkateparkManager(this.parkRoot, this.textures);

    this.skaterRig = new SkaterRig(this.textures);
    this.parkRoot.add(this.skaterRig.root);
    this.parkRoot.add(this.skaterRig.particles.group);

    // 4. Skate Physics & Procedural Audio
    this.physics = new SkatePhysics();
    this.sound = new SkateSoundEngine();
    this._loadPersistedBestScore();

    // Load default multi-ramp Mixed Reality Skatepark
    const initialPreset = PARK_PRESETS.full_park;
    this.parkManager.loadPreset(initialPreset);
    this.physics.reset({ ...initialPreset.spawn, keepScore: true });

    // 5. Input Hub (Web Bluetooth + Gamepad API + WebXR Controllers + Keyboard/Touch)
    this.bluetooth = new BluetoothControllerManager();
    this.input = new UnifiedInputManager(this.bluetooth);

    // 6. WebXR Mixed Reality Manager
    this.xrManager = new MixedRealityManager({
      renderer: this.renderer,
      scene: this.scene,
      parkRoot: this.parkRoot,
      environment: this.environment,
      domOverlayRoot: this.domOverlayRoot,
    });

    // 7. UI Components
    this.notifications = new NotificationCenter();
    this.controllerModal = new ControllerModalUI({
      bluetoothManager: this.bluetooth,
      inputManager: this.input,
      xrManager: this.xrManager,
      notifications: this.notifications,
    });
    this.rampDrawer = new RampDrawerUI({
      parkManager: this.parkManager,
      xrManager: this.xrManager,
      notifications: this.notifications,
      onPresetLoaded: (preset) => {
        this.physics.reset({ ...preset.spawn, keepScore: true });
        this._syncQuickRampChips();
      },
      onSkaterReset: (spawn) => {
        this.physics.reset({ ...spawn, keepScore: true });
        this._syncQuickRampChips();
      },
    });

    // Desktop chase camera orbit controls (pointer drag lets you inspect ramps at any angle)
    this._camOrbitYaw = 0;
    this._camOrbitPitch = 0.36;
    this._camDistance = 6.2;
    this._camLookPos = new THREE.Vector3(0, 1, 3.5);
    this._dragging = false;
    this._lastPointer = { x: 0, y: 0 };

    // HUD DOM elements
    this.hudScore = document.getElementById('hud-score');
    this.hudBest = document.getElementById('hud-best');
    this.hudSpeed = document.getElementById('hud-speed');
    this.comboBanner = document.getElementById('combo-banner');
    this.comboTricks = document.getElementById('combo-tricks');
    this.comboPoints = document.getElementById('combo-points');
    this.ollieWrap = document.getElementById('ollie-meter-wrap');
    this.ollieFill = document.getElementById('ollie-fill');
    this.controlHintBar = document.getElementById('control-hint-bar');
    this.enterMrBtn = document.getElementById('btn-enter-mr');
    this.enterMrLabel = document.getElementById('btn-enter-mr-label');
    this.mrSessionBar = document.getElementById('mr-session-bar');
    this.mrScaleCycleBtn = document.getElementById('btn-mr-scale-cycle');
    this.cameraMrBtn = document.getElementById('btn-toggle-camera-mr');

    this._bannerHoldUntil = 0;
    this._lastTime = 0;
    this._lastHintSource = '';

    this._wirePhysicsEvents();
    this._wireToolbarAndQuickBar();
    this._wireVirtualPad();
    this._wireCameraDrag();
    this._wireXRState();
    this._unlockAudioOnFirstGesture();

    // Detect WebXR capabilities & start render loop
    this.xrManager.detectCapabilities();
    window.addEventListener('resize', () => this._onResize());
    this.renderer.setAnimationLoop((time, frame) => this._tick(time, frame));
  }

  _loadPersistedBestScore() {
    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY) || 0);
      if (saved > 0) this.physics.setBestScore(saved);
    } catch {
      // Ignore storage access errors
    }
  }

  _saveBestScore(best) {
    try {
      localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.round(best)));
    } catch {
      // Ignore
    }
  }

  _unlockAudioOnFirstGesture() {
    const unlock = () => {
      this.sound.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  _wirePhysicsEvents() {
    this.physics.onEvent((type, payload) => {
      const xrSess = this.xrManager.session;

      switch (type) {
        case 'ollie':
          this.sound.playOllie();
          this.input.triggerHaptics(0.32, 65, xrSess);
          break;
        case 'launch':
          this.sound.playOllie();
          this.input.triggerHaptics(0.45, 90, xrSess);
          break;
        case 'flip':
          this.sound.playFlip();
          this.input.triggerHaptics(0.22, 45, xrSess);
          break;
        case 'grindStart':
          this.input.triggerHaptics(0.38, 120, xrSess);
          break;
        case 'land':
          this.sound.playLand(payload.impact || 1);
          this.input.triggerHaptics(Math.min(0.65, 0.2 + (payload.impact || 1) * 0.05), 80, xrSess);
          break;
        case 'bank':
          this.sound.playComboBank();
          this._saveBestScore(this.physics.state.bestScore);
          this._showComboBanner('banked', payload.summary, `+${payload.points.toLocaleString()} PTS`, 1800);
          break;
        case 'bail':
          this.sound.playBail();
          this.input.triggerHaptics(0.9, 240, xrSess);
          this._showComboBanner('bail', `BAIL · ${payload.reason}`, 'Combo Dropped', 1300);
          break;
      }
    });
  }

  _wireToolbarAndQuickBar() {
    // Enter / Exit Mixed Reality button
    this.enterMrBtn?.addEventListener('click', async () => {
      if (this.xrManager.session || this.xrManager.mode === 'mr-camera') {
        await this.xrManager.endSession();
        this.notifications.show('Exited Mixed Reality session.', { variant: 'info' });
        return;
      }

      if (this.xrManager.arSupported) {
        const res = await this.xrManager.startXRSession('immersive-ar');
        if (res.ok) {
          this.notifications.show('Entered Mixed Reality! Pair a Bluetooth controller or use XR sticks to skate.', {
            variant: 'success',
          });
        } else {
          this.notifications.show(res.reason, { variant: 'warning' });
        }
      } else if (this.xrManager.vrSupported) {
        const res = await this.xrManager.startXRSession('immersive-vr');
        if (!res.ok) this.notifications.show(res.reason, { variant: 'warning' });
      } else {
        // On desktop browsers without a WebXR headset, toggle camera MR passthrough preview or explain clearly
        const res = await this.xrManager.toggleCameraPreview(this.cameraVideoEl);
        if (res.ok && res.active) {
          this.notifications.show(
            'Camera Mixed Reality Preview active! Open on Meta Quest or AR-capable Android Chrome for full 6DoF WebXR.',
            { variant: 'success' }
          );
        } else {
          this.notifications.show(
            'WebXR Mixed Reality requires a headset (Meta Quest 3/2, Android XR) or ARCore Chrome over HTTPS. Play right here in 3D Studio mode!',
            { variant: 'info', durationMs: 5200 }
          );
        }
      }
    });

    // Camera MR Preview Toggle button
    this.cameraMrBtn?.addEventListener('click', async () => {
      const res = await this.xrManager.toggleCameraPreview(this.cameraVideoEl);
      if (res.ok) {
        this.notifications.show(
          res.active ? 'Camera Mixed Reality Preview enabled.' : 'Returned to Sunlit Skatepark Studio.',
          { variant: 'info' }
        );
      } else {
        this.notifications.show(res.reason, { variant: 'warning' });
      }
    });

    // Audio Mute toggle
    const audioBtn = document.getElementById('btn-toggle-audio');
    const iconOn = document.getElementById('icon-audio-on');
    const iconOff = document.getElementById('icon-audio-off');
    audioBtn?.addEventListener('click', () => {
      this.sound.unlock();
      const muted = this.sound.toggleMute();
      audioBtn.setAttribute('aria-pressed', String(muted));
      audioBtn.setAttribute('aria-label', muted ? 'Unmute Audio' : 'Mute Audio');
      if (iconOn) iconOn.hidden = muted;
      if (iconOff) iconOff.hidden = !muted;
    });

    // Reset Skater button
    document.getElementById('btn-reset-skater')?.addEventListener('click', () => {
      this._resetSkaterToActivePark();
      this.notifications.show('Skater reset to launch line.', { variant: 'info', durationMs: 1800 });
    });

    // Virtual Controller Toggle
    const touchBtn = document.getElementById('btn-toggle-touch');
    const vpad = document.getElementById('virtual-pad');
    touchBtn?.addEventListener('click', () => {
      if (!vpad) return;
      const show = vpad.hidden;
      vpad.hidden = !show;
      touchBtn.setAttribute('aria-pressed', String(show));
    });

    // MR Session Quick Bar buttons
    document.getElementById('btn-mr-place')?.addEventListener('click', () => {
      const placing = this.xrManager.togglePlacementMode();
      this.notifications.show(
        placing ? 'Look at your real floor or table and tap/trigger to anchor.' : 'Park anchored.',
        { variant: 'success' }
      );
    });
    document.getElementById('btn-mr-rotate')?.addEventListener('click', () => {
      this.xrManager.rotateParkInMR(Math.PI / 4);
    });
    this.mrScaleCycleBtn?.addEventListener('click', () => {
      const idx = MR_SCALE_PRESETS.findIndex((p) => p.id === this.xrManager.scalePresetId);
      const next = MR_SCALE_PRESETS[(idx + 1) % MR_SCALE_PRESETS.length];
      this.xrManager.applyScalePreset(next.id, true);
    });
    document.getElementById('btn-mr-exit')?.addEventListener('click', () => {
      this.xrManager.endSession();
    });

    // Quick Ramp Bar (bottom-left instant 1-tap ramp & park switcher)
    document.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const parkId = chip.dataset.quickPark;
        const rampType = chip.dataset.quickRamp;
        if (parkId && PARK_PRESETS[parkId]) {
          const preset = PARK_PRESETS[parkId];
          this.parkManager.loadPreset(preset);
          this.physics.reset({ ...preset.spawn, keepScore: true });
          this.notifications.show(`Loaded ${preset.name}`, { variant: 'success', durationMs: 2200 });
        } else if (rampType && RAMP_CATALOG[rampType]) {
          this.parkManager.loadSingleRamp(rampType);
          this.physics.reset({
            x: rampType === 'halfpipe' ? 0 : -5.4,
            z: 0,
            yaw: Math.PI / 2,
            keepScore: true,
          });
          this.notifications.show(`Switched to ${RAMP_CATALOG[rampType].name}`, {
            variant: 'success',
            durationMs: 2200,
          });
        }
        this._syncQuickRampChips();
      });
    });

    this.parkManager.onChange(() => this._syncQuickRampChips());
  }

  _syncQuickRampChips() {
    const activePreset = this.parkManager.activePresetId;
    document.querySelectorAll('.quick-chip').forEach((chip) => {
      const isMatch =
        (chip.dataset.quickPark && chip.dataset.quickPark === activePreset) ||
        (chip.dataset.quickRamp && `solo_${chip.dataset.quickRamp}` === activePreset);
      chip.classList.toggle('is-active', Boolean(isMatch));
      chip.setAttribute('aria-pressed', String(Boolean(isMatch)));
    });
  }

  _wireVirtualPad() {
    document.querySelectorAll('[data-vpad]').forEach((btn) => {
      const name = btn.dataset.vpad;
      const val = Number(btn.dataset.val);
      const isAxis = name === 'steer' || name === 'throttle';

      const press = (e) => {
        e.preventDefault();
        this.sound.unlock();
        btn.classList.add('is-pressed');
        this.input.setTouchControl(name, isAxis ? val : true);
      };
      const release = (e) => {
        e.preventDefault();
        btn.classList.remove('is-pressed');
        this.input.setTouchControl(name, isAxis ? 0 : false);
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointerleave', release);
      btn.addEventListener('pointercancel', release);
    });
  }

  _wireCameraDrag() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.xrManager.session) return;
      this._dragging = true;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this._dragging || this.xrManager.session) return;
      const dx = e.clientX - this._lastPointer.x;
      const dy = e.clientY - this._lastPointer.y;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;
      this._camOrbitYaw -= dx * 0.006;
      this._camOrbitPitch = Math.max(0.14, Math.min(1.1, this._camOrbitPitch + dy * 0.005));
    });

    window.addEventListener('pointerup', () => {
      this._dragging = false;
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.xrManager.session) return;
        this._camDistance = Math.max(3.6, Math.min(13.5, this._camDistance + e.deltaY * 0.004));
      },
      { passive: true }
    );
  }

  _wireXRState() {
    this.xrManager.onChange((xr) => {
      if (this.enterMrLabel) {
        if (xr.mode === 'immersive-ar' || xr.mode === 'immersive-vr') {
          this.enterMrLabel.textContent = 'Exit Mixed Reality';
        } else if (xr.mode === 'mr-camera') {
          this.enterMrLabel.textContent = 'Exit MR Preview';
        } else if (xr.arSupported) {
          this.enterMrLabel.textContent = 'Enter Mixed Reality';
        } else if (xr.vrSupported) {
          this.enterMrLabel.textContent = 'Enter WebXR VR';
        } else {
          this.enterMrLabel.textContent = 'Mixed Reality (WebXR)';
        }
      }

      if (this.mrSessionBar) {
        this.mrSessionBar.hidden = xr.mode !== 'immersive-ar';
      }

      if (this.mrScaleCycleBtn) {
        const preset = MR_SCALE_PRESETS.find((p) => p.id === xr.scalePresetId) || MR_SCALE_PRESETS[1];
        this.mrScaleCycleBtn.textContent = `Scale: ${preset.label}`;
      }

      if (this.cameraMrBtn) {
        this.cameraMrBtn.setAttribute('aria-pressed', String(xr.mode === 'mr-camera'));
      }
    });
  }

  _resetSkaterToActivePark() {
    const preset = PARK_PRESETS[this.parkManager.activePresetId];
    if (preset) {
      this.physics.reset({ ...preset.spawn, keepScore: true });
    } else {
      this.physics.reset({ x: 0, z: 3.5, yaw: 0, keepScore: true });
    }
  }

  _cycleParkPreset(direction) {
    const idx = PRESET_CYCLE_ORDER.indexOf(this.parkManager.activePresetId);
    const nextIdx = (idx + direction + PRESET_CYCLE_ORDER.length) % PRESET_CYCLE_ORDER.length;
    const preset = PARK_PRESETS[PRESET_CYCLE_ORDER[nextIdx]];
    this.parkManager.loadPreset(preset);
    this.physics.reset({ ...preset.spawn, keepScore: true });
    this.notifications.show(`Switched park: ${preset.name}`, { variant: 'success', durationMs: 2200 });
  }

  _showComboBanner(state, tricksText, pointsText, holdMs = 0) {
    if (!this.comboBanner) return;
    this.comboBanner.dataset.state = state;
    if (this.comboTricks) this.comboTricks.textContent = tricksText;
    if (this.comboPoints) this.comboPoints.textContent = pointsText;
    if (holdMs > 0) {
      this._bannerHoldUntil = performance.now() + holdMs;
    }
  }

  _updateDesktopCamera(state, dt) {
    // Smooth follow behind skater + optional user orbit offset
    const targetYaw = state.yaw + this._camOrbitYaw;
    const horizDist = Math.cos(this._camOrbitPitch) * this._camDistance;
    const vertDist = Math.sin(this._camOrbitPitch) * this._camDistance + 1.05;

    const desiredCamPos = new THREE.Vector3(
      state.x - Math.sin(targetYaw) * horizDist,
      Math.max(0.85, state.y + vertDist),
      state.z - Math.cos(targetYaw) * horizDist
    );

    const smooth = 1 - Math.exp(-6.5 * dt);
    this.camera.position.lerp(desiredCamPos, smooth);

    const desiredLook = new THREE.Vector3(
      state.x + Math.sin(state.yaw) * 1.1,
      state.y + 0.95,
      state.z + Math.cos(state.yaw) * 1.1
    );
    this._camLookPos.lerp(desiredLook, 1 - Math.exp(-9 * dt));
    this.camera.lookAt(this._camLookPos);
  }

  _updateHUD(state, inputSnap) {
    if (this.hudScore) this.hudScore.textContent = Math.round(state.score).toLocaleString();
    if (this.hudBest) this.hudBest.textContent = Math.round(state.bestScore).toLocaleString();
    if (this.hudSpeed) this.hudSpeed.innerHTML = `${state.speed.toFixed(1)} <small>m/s</small>`;

    // Ollie charge bar
    if (this.ollieWrap && this.ollieFill) {
      const charging = state.ollieCharge > 0.04;
      this.ollieWrap.hidden = !charging;
      if (charging) {
        this.ollieFill.style.width = `${Math.round(state.ollieCharge * 100)}%`;
      }
    }

    // Live active combo banner
    const now = performance.now();
    if (state.comboTricks.length > 0) {
      const summary = state.comboTricks.slice(-4).join(' + ');
      const pts = `${Math.round(state.comboPoints).toLocaleString()} × ${state.comboMultiplier}`;
      this._showComboBanner('active', summary, pts, 0);
    } else if (now > this._bannerHoldUntil && this.comboBanner) {
      this.comboBanner.dataset.state = 'idle';
    }

    // Adapt bottom control hint bar automatically to Bluetooth Gamepad / XR / Keyboard
    if (this.controlHintBar && inputSnap.activeSource !== this._lastHintSource) {
      this._lastHintSource = inputSnap.activeSource;
      if (inputSnap.activeSource === 'gamepad' || inputSnap.activeSource === 'bluetooth') {
        this.controlHintBar.innerHTML = `
          <span><kbd>L-Stick</kbd> Ride</span>
          <span><kbd>A</kbd> Ollie</span>
          <span><kbd>X</kbd> Kickflip</span>
          <span><kbd>Y</kbd> Heelflip/Grind</span>
          <span><kbd>B</kbd> 360 Shuvit</span>
          <span><kbd>RB</kbd> Grab/Pump</span>
          <span><kbd>D-Pad</kbd> Ramps</span>
        `;
      } else if (inputSnap.activeSource === 'xr') {
        this.controlHintBar.innerHTML = `
          <span><kbd>Stick</kbd> Ride</span>
          <span><kbd>R-Trig</kbd> Ollie</span>
          <span><kbd>A/X</kbd> Flip Tricks</span>
          <span><kbd>B</kbd> Shuvit</span>
          <span><kbd>R-Grip</kbd> Grab</span>
          <span><kbd>L-Trig</kbd> Grind</span>
        `;
      } else {
        this.controlHintBar.innerHTML = `
          <span><kbd>WASD</kbd> Ride</span>
          <span><kbd>Space</kbd> Ollie</span>
          <span><kbd>J</kbd> Kickflip</span>
          <span><kbd>K</kbd> Heelflip</span>
          <span><kbd>L</kbd> 360 Shuvit</span>
          <span><kbd>E</kbd> Grab</span>
          <span><kbd>F</kbd> Grind</span>
          <span><kbd>Shift</kbd> Pump</span>
        `;
      }
    }
  }

  _tick(time, frame) {
    const dt = this._lastTime ? Math.min(0.05, (time - this._lastTime) / 1000) : 1 / 60;
    this._lastTime = time;

    // 1. Poll unified input (Bluetooth BLE + Gamepad API + XR controllers + Keyboard + Touch)
    const snap = this.input.poll(this.xrManager.session);

    // Quick controller shortcuts (Reset skater / Switch ramp preset via D-Pad or [ ])
    if (snap.resetPressed) this._resetSkaterToActivePark();
    if (snap.nextPresetPressed) this._cycleParkPreset(1);
    if (snap.prevPresetPressed) this._cycleParkPreset(-1);

    // 2. Step skateboard physics
    const state = this.physics.step(dt, snap, this.parkManager.ramps, this.parkManager.rails);

    // 3. Update articulated 3D skater rig + grind sparks + continuous audio
    this.skaterRig.updateFromPhysics(state, dt);
    this.sound.updateContinuous(state);

    // 4. Update WebXR hit-test reticle or desktop smooth chase camera
    if (this.xrManager.session) {
      this.xrManager.updateXRFrame(frame);
    } else {
      this._updateDesktopCamera(state, dt);
    }

    // 5. Update HUD & Controller modal live stick visualizer
    this._updateHUD(state, snap);
    this.controllerModal.updateLiveVisualizer(snap);

    // 6. Render frame
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    if (this.xrManager.session) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

// Bootstrap app when DOM is ready
window.skateXRApp = new SkateXRApp();
