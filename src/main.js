import './styles/main.css';
import * as THREE from 'three';
import { createParkTextures } from './scene/textures.js';
import { PARK_PRESETS, RAMP_CATALOG } from './scene/rampMath.js';
import { SkateparkManager } from './scene/ramps.js';
import { EndlessCourseManager } from './scene/endlessCourse.js';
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
const BEST_DIST_STORAGE_KEY = 'skatexr_best_dist_v1';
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

    // 2. Scene, Camera & Unified Park Root
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.08, 140);
    this.camera.position.set(-11, 4.6, 0);

    this.parkRoot = new THREE.Group();
    this.parkRoot.name = 'skatepark-root';
    this.scene.add(this.parkRoot);

    // 3. Procedural Textures, Environment, Free-Roam Park, Endless Side-Scroller Course & Skater Rig
    this.textures = createParkTextures();
    this.environment = new ParkEnvironment(this.scene, this.parkRoot, this.textures);
    this.parkManager = new SkateparkManager(this.parkRoot, this.textures);
    this.endlessCourse = new EndlessCourseManager(this.parkRoot, this.textures);

    this.skaterRig = new SkaterRig(this.textures);
    this.parkRoot.add(this.skaterRig.root);
    this.parkRoot.add(this.skaterRig.particles.group);

    // 4. Dual-Mode Skate Physics & Procedural Audio
    this.physics = new SkatePhysics();
    this.sound = new SkateSoundEngine();
    this._loadPersistedRecords();

    const initialPreset = PARK_PRESETS.full_park;
    this.parkManager.loadPreset(initialPreset);
    this.physics.reset({ ...initialPreset.spawn, keepScore: true });

    // 5. Input Hub (EvoFox One S + Web Bluetooth + WebXR Controllers + Keyboard/Touch)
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
        if (this.physics.gameMode === 'sidescroller') this.setGameMode('freeroam', false);
        this.physics.reset({ ...preset.spawn, keepScore: true });
        this._syncQuickRampChips();
      },
      onSkaterReset: (spawn) => {
        if (this.physics.gameMode === 'sidescroller') this.setGameMode('freeroam', false);
        this.physics.reset({ ...spawn, keepScore: true });
        this._syncQuickRampChips();
      },
    });

    // Camera Orbit & Dynamic FOV state
    this._camOrbitYaw = 0;
    this._camOrbitPitch = 0.34;
    this._camDistance = 6.2;
    this._camLookPos = new THREE.Vector3(-4, 1, 0);
    this._dragging = false;
    this._lastPointer = { x: 0, y: 0 };
    this._mrAnchorBaseX = 0;

    // HUD DOM elements
    this.hudScore = document.getElementById('hud-score');
    this.hudBest = document.getElementById('hud-best');
    this.hudSpeed = document.getElementById('hud-speed');
    this.hudFlow = document.getElementById('hud-flow');
    this.hudDistanceWrap = document.getElementById('hud-distance-wrap');
    this.hudDistanceDiv = document.getElementById('hud-distance-div');
    this.hudDistance = document.getElementById('hud-distance');
    this.hudStars = document.getElementById('hud-stars');
    this.hudBestDist = document.getElementById('hud-best-distance');

    this.comboBanner = document.getElementById('combo-banner');
    this.comboTricks = document.getElementById('combo-tricks');
    this.comboPoints = document.getElementById('combo-points');
    this.ollieWrap = document.getElementById('ollie-meter-wrap');
    this.ollieFill = document.getElementById('ollie-fill');
    this.balanceWrap = document.getElementById('balance-meter-wrap');
    this.balanceLabel = document.getElementById('balance-label');
    this.balanceNeedle = document.getElementById('balance-needle');

    this.endlessCard = document.getElementById('endless-gameover-card');
    this.endlessMainText = document.getElementById('endless-summary-main');
    this.endlessSubText = document.getElementById('endless-summary-sub');
    this.quickRampBar = document.getElementById('quick-ramp-bar');
    this.endlessQuickBar = document.getElementById('endless-quick-bar');
    this.btnModeFreeroam = document.getElementById('btn-mode-freeroam');
    this.btnModeSide = document.getElementById('btn-mode-sidescroller');
    this.btnOpenRamps = document.getElementById('btn-open-ramps');
    this.btnToggleStance = document.getElementById('btn-toggle-stance');

    this.controlHintBar = document.getElementById('control-hint-bar');
    this.enterMrBtn = document.getElementById('btn-enter-mr');
    this.enterMrLabel = document.getElementById('btn-enter-mr-label');
    this.mrSessionBar = document.getElementById('mr-session-bar');
    this.mrScaleCycleBtn = document.getElementById('btn-mr-scale-cycle');
    this.cameraMrBtn = document.getElementById('btn-toggle-camera-mr');

    this._bannerHoldUntil = 0;
    this._lastTime = 0;
    this._lastHintKey = '';

    this._wirePhysicsEvents();
    this._wireModeAndToolbar();
    this._wireVirtualPad();
    this._wireCameraDrag();
    this._wireXRState();
    this._unlockAudioOnFirstGesture();

    this.xrManager.detectCapabilities();
    window.addEventListener('resize', () => this._onResize());
    this.renderer.setAnimationLoop((time, frame) => this._tick(time, frame));
  }

  _loadPersistedRecords() {
    try {
      const bestScore = Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY) || 0);
      const bestDistance = Number(localStorage.getItem(BEST_DIST_STORAGE_KEY) || 0);
      this.physics.setPersistedRecords({ bestScore, bestDistance });
    } catch {
      // ignore storage restrictions
    }
  }

  _saveRecords() {
    try {
      localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.round(this.physics.state.bestScore)));
      localStorage.setItem(BEST_DIST_STORAGE_KEY, String(Math.round(this.physics.state.bestDistance)));
    } catch {
      // ignore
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

  /**
   * Switch seamlessly between Free-Roam MR Skatepark and Endless 3D Side-Scroller!
   */
  setGameMode(mode, announce = true) {
    const target = mode === 'sidescroller' ? 'sidescroller' : 'freeroam';
    const isSide = target === 'sidescroller';
    const isMR = this.xrManager.mode === 'immersive-ar' || this.xrManager.mode === 'mr-camera';

    this.physics.setGameMode(target);
    this.parkManager.rampsContainer.visible = !isSide;
    this.environment.studioGroup.visible = !isSide && !isMR;
    this.endlessCourse.setActive(isSide, isMR);

    if (this.endlessCard) this.endlessCard.hidden = true;
    if (this.hudDistanceWrap) this.hudDistanceWrap.hidden = !isSide;
    if (this.hudDistanceDiv) this.hudDistanceDiv.hidden = !isSide;
    if (this.quickRampBar) this.quickRampBar.hidden = isSide;
    if (this.endlessQuickBar) this.endlessQuickBar.hidden = !isSide;
    if (this.btnOpenRamps) this.btnOpenRamps.hidden = isSide;

    this.btnModeFreeroam?.classList.toggle('is-active', !isSide);
    this.btnModeFreeroam?.setAttribute('aria-pressed', String(!isSide));
    this.btnModeSide?.classList.toggle('is-active', isSide);
    this.btnModeSide?.setAttribute('aria-pressed', String(isSide));

    if (isSide) {
      this.rampDrawer.close();
      this._mrAnchorBaseX = this.parkRoot.position.x;
      this.endlessCourse.reset();
      this.physics.reset({ x: 0, z: 0, yaw: Math.PI / 2, keepScore: false });
      this.camera.position.set(3.5, 3.4, 11.2);
      this._camLookPos.set(4.0, 1.2, 0);
      if (announce) {
        this.notifications.show(
          'Endless 3D Side-Scroller! Use A to Ollie, LS to pitch/Backflip, RS to Flick-It tricks & Manual!',
          { variant: 'success', durationMs: 3600 }
        );
      }
    } else {
      if (this.xrManager.mode === 'immersive-ar') {
        this.parkRoot.position.x = this._mrAnchorBaseX;
      } else {
        this.parkRoot.position.set(0, 0, 0);
      }
      this._resetSkaterToActivePark();
      if (announce) {
        this.notifications.show('Returned to Free-Roam MR Skatepark (all 6 ramp styles).', {
          variant: 'info',
          durationMs: 2400,
        });
      }
    }

    this._lastHintKey = '';
  }

  _restartEndlessRun() {
    if (this.endlessCard) this.endlessCard.hidden = true;
    this.endlessCourse.reset();
    this.physics.reset({ x: 0, z: 0, yaw: Math.PI / 2, keepScore: false });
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
          this.input.triggerHaptics(0.24, 50, xrSess);
          break;
        case 'grindStart':
          this.input.triggerHaptics(0.38, 120, xrSess);
          break;
        case 'powerslide':
          this.input.triggerHaptics(0.2 * (payload.intensity || 0.5), 40, xrSess);
          break;
        case 'perfectLanding':
          this.sound.playPerfectLanding();
          this.skaterRig.emitGoldenBurst(payload.x, payload.y, payload.z);
          this.input.triggerHaptics(0.5, 110, xrSess);
          break;
        case 'star':
          this.sound.playStarPickup();
          this.input.triggerHaptics(0.2, 40, xrSess);
          this._saveRecords();
          break;
        case 'stance':
          if (this.btnToggleStance) {
            this.btnToggleStance.textContent = `Stance: ${payload.stance === 'goofy' ? 'Goofy (Switch)' : 'Regular'}`;
          }
          this.notifications.show(
            payload.stance === 'goofy' ? 'Switch Stance (Goofy) — +25% Trick Bonus!' : 'Regular Stance',
            { variant: 'info', durationMs: 1800 }
          );
          break;
        case 'land':
          this.sound.playLand(payload.impact || 1);
          this.input.triggerHaptics(Math.min(0.65, 0.2 + (payload.impact || 1) * 0.05), 80, xrSess);
          break;
        case 'bank':
          this.sound.playComboBank();
          this._saveRecords();
          this._showComboBanner('banked', payload.summary, `+${payload.points.toLocaleString()} PTS`, 1800);
          break;
        case 'bail':
          this.sound.playBail();
          this.input.triggerHaptics(0.9, 240, xrSess);
          this._saveRecords();
          this._showComboBanner('bail', `BAIL · ${payload.reason}`, 'Combo Dropped', 1400);
          if (this.physics.gameMode === 'sidescroller' && payload.endlessRunOver && this.endlessCard) {
            const st = this.physics.state;
            if (this.endlessMainText) {
              this.endlessMainText.textContent = `${st.distance} m · ${Math.round(st.score).toLocaleString()} PTS`;
            }
            if (this.endlessSubText) {
              this.endlessSubText.textContent = `Best Distance: ${st.bestDistance} m · ★ ${st.starsCollected} Stars`;
            }
            this.endlessCard.hidden = false;
          }
          break;
        case 'endlessRestartRequest':
          this._restartEndlessRun();
          break;
      }
    });
  }

  _wireModeAndToolbar() {
    this.btnModeFreeroam?.addEventListener('click', () => this.setGameMode('freeroam'));
    this.btnModeSide?.addEventListener('click', () => this.setGameMode('sidescroller'));

    document.getElementById('btn-endless-retry')?.addEventListener('click', () => this._restartEndlessRun());
    document.getElementById('btn-endless-restart')?.addEventListener('click', () => this._restartEndlessRun());
    this.btnToggleStance?.addEventListener('click', () => this.physics.toggleStance());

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
          this._mrAnchorBaseX = this.parkRoot.position.x;
          this.notifications.show('Entered Mixed Reality! Use your EvoFox One S or XR controllers to shred.', {
            variant: 'success',
          });
        } else {
          this.notifications.show(res.reason, { variant: 'warning' });
        }
      } else if (this.xrManager.vrSupported) {
        const res = await this.xrManager.startXRSession('immersive-vr');
        if (!res.ok) this.notifications.show(res.reason, { variant: 'warning' });
      } else {
        const res = await this.xrManager.toggleCameraPreview(this.cameraVideoEl);
        if (res.ok && res.active) {
          this.notifications.show('Camera Mixed Reality Preview active!', { variant: 'success' });
        } else {
          this.notifications.show(
            'WebXR Mixed Reality runs on headsets (Meta Quest / Android XR) or ARCore Chrome. Enjoy full 3D & Endless Side-Scroller right here!',
            { variant: 'info', durationMs: 4800 }
          );
        }
      }
    });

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

    document.getElementById('btn-reset-skater')?.addEventListener('click', () => {
      if (this.physics.gameMode === 'sidescroller') {
        this._restartEndlessRun();
      } else {
        this._resetSkaterToActivePark();
      }
      this.notifications.show('Skater reset.', { variant: 'info', durationMs: 1600 });
    });

    const touchBtn = document.getElementById('btn-toggle-touch');
    const vpad = document.getElementById('virtual-pad');
    touchBtn?.addEventListener('click', () => {
      if (!vpad) return;
      const show = vpad.hidden;
      vpad.hidden = !show;
      touchBtn.setAttribute('aria-pressed', String(show));
    });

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

    document.querySelectorAll('.quick-chip[data-quick-park], .quick-chip[data-quick-ramp]').forEach((chip) => {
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
    document.querySelectorAll('.quick-chip[data-quick-park], .quick-chip[data-quick-ramp]').forEach((chip) => {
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
      const isAxis = name === 'steer' || name === 'throttle' || name === 'brake';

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
      if (this.xrManager.session || this.physics.gameMode === 'sidescroller') return;
      this._dragging = true;
      this._lastPointer.x = e.clientX;
      this._lastPointer.y = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this._dragging || this.xrManager.session || this.physics.gameMode === 'sidescroller') return;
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
      const isMR = xr.mode === 'immersive-ar' || xr.mode === 'mr-camera';
      const isSide = this.physics.gameMode === 'sidescroller';
      this.endlessCourse.setSceneryVisible(!isMR);
      this.environment.studioGroup.visible = !isMR && !isSide;
      if (xr.mode === 'immersive-ar') {
        this._mrAnchorBaseX = this.parkRoot.position.x;
      }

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

      if (this.mrSessionBar) this.mrSessionBar.hidden = xr.mode !== 'immersive-ar';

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
      this.physics.reset({ x: -5.6, z: 0, yaw: Math.PI / 2, keepScore: true });
    }
  }

  _cycleParkPreset(direction) {
    if (this.physics.gameMode === 'sidescroller') return;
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
    if (holdMs > 0) this._bannerHoldUntil = performance.now() + holdMs;
  }

  _updateDesktopCamera(state, snap, dt) {
    // Dynamic Flow FOV punch (56 -> 65 deg at high speed/flow!)
    const targetFov = 56 + Math.min(9, Math.max(0, state.speed - 6) * 0.75 + (state.flowLevel - 1) * 1.8);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    if (this.physics.gameMode === 'sidescroller') {
      // Sweeping 3D side-scroller camera looking slightly ahead so incoming gaps & sky-rails are crystal clear!
      const lookAhead = 3.2 + Math.min(2.6, state.speed * 0.16);
      const desiredCamPos = new THREE.Vector3(
        state.x + lookAhead - 0.6,
        Math.max(2.6, state.y + 3.0),
        10.2 + Math.min(2.4, state.speed * 0.12)
      );
      this.camera.position.lerp(desiredCamPos, 1 - Math.exp(-7.5 * dt));

      const desiredLook = new THREE.Vector3(state.x + lookAhead, Math.max(0.9, state.y + 1.05), 0);
      this._camLookPos.lerp(desiredLook, 1 - Math.exp(-9.5 * dt));
      this.camera.lookAt(this._camLookPos);
      return;
    }

    // Free-Roam MR Park Chase Camera + EvoFox Right-Stick smooth ground orbit!
    if (state.grounded && Math.hypot(snap.rightStickX, snap.rightStickY) > 0.12) {
      this._camOrbitYaw -= snap.rightStickX * 2.1 * dt;
      this._camOrbitPitch = Math.max(0.16, Math.min(1.05, this._camOrbitPitch - snap.rightStickY * 1.4 * dt));
    }
    if (snap.cameraResetPressed) {
      this._camOrbitYaw = 0;
      this._camOrbitPitch = 0.34;
    }

    const targetYaw = state.yaw + this._camOrbitYaw;
    const horizDist = Math.cos(this._camOrbitPitch) * this._camDistance;
    const vertDist = Math.sin(this._camOrbitPitch) * this._camDistance + 1.05;

    const desiredCamPos = new THREE.Vector3(
      state.x - Math.sin(targetYaw) * horizDist,
      Math.max(0.85, state.y + vertDist),
      state.z - Math.cos(targetYaw) * horizDist
    );

    this.camera.position.lerp(desiredCamPos, 1 - Math.exp(-6.5 * dt));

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

    if (this.hudFlow) {
      this.hudFlow.textContent = state.flowLevel === 3 ? '3× MAX' : `${state.flowLevel}×`;
      this.hudFlow.dataset.level = String(state.flowLevel);
    }

    if (this.physics.gameMode === 'sidescroller') {
      if (this.hudDistance) this.hudDistance.innerHTML = `${state.distance} <small>m</small>`;
      if (this.hudStars) this.hudStars.textContent = String(state.starsCollected);
      if (this.hudBestDist) this.hudBestDist.textContent = `${state.bestDistance}m`;
    }

    // Ollie Charge Bar
    if (this.ollieWrap && this.ollieFill) {
      const charging = state.ollieCharge > 0.04;
      this.ollieWrap.hidden = !charging;
      if (charging) this.ollieFill.style.width = `${Math.round(state.ollieCharge * 100)}%`;
    }

    // Interactive Rail & Manual Balance Gauge
    if (this.balanceWrap && this.balanceNeedle) {
      const balancing = state.grinding || Boolean(state.manual);
      this.balanceWrap.hidden = !balancing;
      if (balancing) {
        if (this.balanceLabel) {
          this.balanceLabel.textContent = state.grinding
            ? state.grindStyle
            : state.manual === 'nose'
              ? 'Nose Manual'
              : 'Manual';
        }
        const pct = 50 + Math.max(-1, Math.min(1, state.balanceMeter)) * 46;
        this.balanceNeedle.style.left = `${pct.toFixed(1)}%`;
      }
    }

    // Active Combo Banner
    const now = performance.now();
    if (state.comboTricks.length > 0) {
      const summary = state.comboTricks.slice(-4).join(' + ');
      const pts = `${Math.round(state.comboPoints).toLocaleString()} × ${state.comboMultiplier}${state.flowLevel > 1 ? ` × ${state.flowLevel}F` : ''}`;
      this._showComboBanner('active', summary, pts, 0);
    } else if (now > this._bannerHoldUntil && this.comboBanner) {
      this.comboBanner.dataset.state = 'idle';
    }

    // Contextual bottom hint strip synced to Mode + Active Controller (EvoFox One S / XR / Keyboard)
    const hintKey = `${this.physics.gameMode}:${inputSnap.activeSource}`;
    if (this.controlHintBar && hintKey !== this._lastHintKey) {
      this._lastHintKey = hintKey;
      const isSide = this.physics.gameMode === 'sidescroller';

      if (inputSnap.activeSource === 'gamepad' || inputSnap.activeSource === 'bluetooth') {
        this.controlHintBar.innerHTML = isSide
          ? `
            <span><kbd>RT</kbd>/<kbd>LT</kbd> Sprint/Slide</span>
            <span><kbd>A</kbd> Ollie</span>
            <span><kbd>LS</kbd> Pitch/Backflip</span>
            <span><kbd>RS</kbd> Flick Tricks &amp; Manual</span>
            <span><kbd>X</kbd>/<kbd>Y</kbd>/<kbd>B</kbd> Flips &amp; Grind</span>
            <span><kbd>RB</kbd> Grab/Pump</span>
            <span><kbd>SELECT</kbd> MR Park</span>
          `
          : `
            <span><kbd>LS</kbd> Carve</span>
            <span><kbd>RT</kbd>/<kbd>LT</kbd> Push/Slide</span>
            <span><kbd>A</kbd> Ollie</span>
            <span><kbd>RS</kbd> Cam &amp; Flick Tricks</span>
            <span><kbd>X</kbd>/<kbd>Y</kbd>/<kbd>B</kbd> Flips</span>
            <span><kbd>RB</kbd>/<kbd>LB</kbd> Grab/Manual</span>
            <span><kbd>SELECT</kbd> Endless 3D</span>
          `;
      } else if (inputSnap.activeSource === 'xr') {
        this.controlHintBar.innerHTML = `
          <span><kbd>Stick</kbd> Ride</span>
          <span><kbd>R-Trig</kbd> Ollie</span>
          <span><kbd>A/X/B</kbd> Flip Tricks</span>
          <span><kbd>R-Grip</kbd> Grab/Pump</span>
          <span><kbd>L-Trig</kbd> Grind</span>
          <span><kbd>Y</kbd> Endless 3D</span>
        `;
      } else {
        this.controlHintBar.innerHTML = isSide
          ? `
            <span><kbd>A</kbd>/<kbd>D</kbd> Slide/Sprint &amp; Air Flip</span>
            <span><kbd>Space</kbd> Ollie</span>
            <span><kbd>J</kbd>/<kbd>K</kbd>/<kbd>L</kbd>/<kbd>U</kbd> Flips</span>
            <span><kbd>E</kbd> Grab</span>
            <span><kbd>F</kbd> Grind</span>
            <span><kbd>M</kbd> Manual</span>
            <span><kbd>Tab</kbd> MR Park</span>
          `
          : `
            <span><kbd>WASD</kbd> Ride</span>
            <span><kbd>Space</kbd> Ollie</span>
            <span><kbd>J</kbd>/<kbd>K</kbd>/<kbd>L</kbd>/<kbd>U</kbd> Flips</span>
            <span><kbd>E</kbd> Grab</span>
            <span><kbd>F</kbd> Grind</span>
            <span><kbd>M</kbd> Manual</span>
            <span><kbd>Tab</kbd> Endless 3D</span>
          `;
      }
    }
  }

  _tick(time, frame) {
    const dt = this._lastTime ? Math.min(0.05, (time - this._lastTime) / 1000) : 1 / 60;
    this._lastTime = time;
    const timeSec = time * 0.001;
    const isSide = this.physics.gameMode === 'sidescroller';

    // 1. Poll Unified Input (EvoFox One S + BLE + XR + Keyboard + Touch)
    const snap = this.input.poll(this.xrManager.session, !this.physics.state.grounded);

    // Quick Mode & Reset Shortcuts
    if (snap.modeTogglePressed) {
      this.setGameMode(isSide ? 'freeroam' : 'sidescroller');
    }
    if (snap.resetPressed) {
      if (isSide) this._restartEndlessRun();
      else this._resetSkaterToActivePark();
    }
    if (snap.nextPresetPressed) this._cycleParkPreset(1);
    if (snap.prevPresetPressed) this._cycleParkPreset(-1);

    // 2. Step Physics against either Free-Roam MR Park OR Procedural Endless Side-Scroller Course!
    let state;
    if (isSide) {
      this.endlessCourse.update(this.physics.state.x, dt, timeSec);
      state = this.physics.step(dt, snap, {
        sampleSurface: (x) => this.endlessCourse.math.sampleSurface(x),
        rails: this.endlessCourse.math.rails,
      });

      // Collect glowing Golden Skate Stars!
      const picked = this.endlessCourse.math.collectStarsNear(state.x, state.y, state.z, 1.05);
      if (picked.length > 0) {
        this.endlessCourse.hideCollectedStars(picked);
        this.physics.addStarBonus(picked.length);
        this.skaterRig.emitGoldenBurst(state.x, state.y + 0.5, state.z);
      }

      // Move sun light along with skater so shadows stay razor-sharp endlessly!
      this.environment.sunLight.position.set(state.x + 10, 22, 12);
      this.environment.sunLight.target.position.set(state.x + 2, 0, 0);

      // In WebXR Mixed Reality, stream the endless 3D track past the user like a living diorama!
      if (this.xrManager.mode === 'immersive-ar' && !this.xrManager.placingMode) {
        this.parkRoot.position.x = this._mrAnchorBaseX - state.x * this.parkRoot.scale.x;
      }
    } else {
      this.environment.sunLight.position.set(12, 22, 10);
      this.environment.sunLight.target.position.set(0, 0, 0);
      state = this.physics.step(dt, snap, this.parkManager.ramps, this.parkManager.rails);
    }

    // 3. Update Articulated 3D Skater Rig, VFX Particles & Procedural Audio
    this.skaterRig.updateFromPhysics(state, dt);
    this.sound.updateContinuous(state);

    // 4. Update WebXR Hit-Test Reticle OR Desktop Chase / Side-Scroller Camera
    if (this.xrManager.session) {
      this.xrManager.updateXRFrame(frame);
    } else {
      this._updateDesktopCamera(state, snap, dt);
    }

    // 5. Update HUD & EvoFox One S Live Controller Visualizer
    this._updateHUD(state, snap);
    this.controllerModal.updateLiveVisualizer(snap);

    // 6. Render Frame
    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    if (this.xrManager.session) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

window.skateXRApp = new SkateXRApp();
