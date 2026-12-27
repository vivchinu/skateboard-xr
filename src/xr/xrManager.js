import * as THREE from 'three';

/**
 * Scale presets for fitting the Mixed Reality skatepark into any physical environment
 * (coffee table, living room floor, garage, or full outdoor life-size scale).
 */
export const MR_SCALE_PRESETS = [
  { id: 'tabletop', label: 'Tabletop', scale: 0.12, distance: 1.0, detail: 'Coffee table miniature' },
  { id: 'room', label: 'Living Room', scale: 0.28, distance: 2.1, detail: 'Fits a 4 m floor' },
  { id: 'studio', label: 'Garage', scale: 0.55, distance: 3.4, detail: 'Large indoor space' },
  { id: 'full', label: 'Life-Size', scale: 1.0, distance: 4.8, detail: '1:1 real skate scale' },
];

/**
 * WebXR Mixed Reality (`immersive-ar`) & VR (`immersive-vr`) Session Manager.
 * Handles passthrough rendering, DOM Overlay, Hit-Test surface anchoring,
 * park scale/rotation adjustments in real space, and optional desktop camera passthrough preview.
 */
export class MixedRealityManager {
  constructor({ renderer, scene, parkRoot, environment, domOverlayRoot }) {
    this.renderer = renderer;
    this.scene = scene;
    this.parkRoot = parkRoot;
    this.environment = environment;
    this.domOverlayRoot = domOverlayRoot;

    this.arSupported = false;
    this.vrSupported = false;
    this.session = null;
    this.mode = 'desktop'; // 'desktop' | 'mr-camera' | 'immersive-ar' | 'immersive-vr'
    this.placingMode = false;
    this.scalePresetId = 'room';

    this._hitTestSource = null;
    this._hitTestRequested = false;
    this._lastHitMatrix = new THREE.Matrix4();
    this._hasValidHit = false;
    this._cameraStream = null;

    this.listeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) fn(this);
  }

  async detectCapabilities() {
    if (typeof navigator === 'undefined' || !navigator.xr) {
      this.arSupported = false;
      this.vrSupported = false;
      this._emit();
      return { ar: false, vr: false };
    }

    try {
      this.arSupported = await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      this.arSupported = false;
    }

    try {
      this.vrSupported = await navigator.xr.isSessionSupported('immersive-vr');
    } catch {
      this.vrSupported = false;
    }

    this._emit();
    return { ar: this.arSupported, vr: this.vrSupported };
  }

  /**
   * Starts a true WebXR Mixed Reality (`immersive-ar`) or VR (`immersive-vr`) session.
   */
  async startXRSession(requestedMode = 'immersive-ar') {
    if (!navigator.xr) {
      return { ok: false, reason: 'WebXR is not supported on this browser/device.' };
    }

    if (this.session) {
      await this.endSession();
    }

    // Stop camera preview if running
    this.stopCameraPreview(false);

    const isAR = requestedMode === 'immersive-ar';
    const sessionInit = {
      optionalFeatures: [
        'local-floor',
        'bounded-floor',
        'hand-tracking',
        ...(isAR ? ['hit-test', 'plane-detection', 'anchors'] : []),
      ],
    };

    if (isAR && this.domOverlayRoot) {
      sessionInit.optionalFeatures.push('dom-overlay');
      sessionInit.domOverlay = { root: this.domOverlayRoot };
    }

    try {
      const session = await navigator.xr.requestSession(requestedMode, sessionInit);
      this.session = session;
      this.mode = requestedMode;
      this._hitTestRequested = false;
      this._hitTestSource = null;
      this._hasValidHit = false;

      this.renderer.xr.setReferenceSpaceType('local-floor');
      await this.renderer.xr.setSession(session);

      if (isAR) {
        this.renderer.setClearColor(0x000000, 0);
        this.environment.setMixedRealityMode(true);
        this.applyScalePreset(this.scalePresetId, true);
      } else {
        this.renderer.setClearColor(0xeae6dc, 1);
        this.environment.setMixedRealityMode(false);
        this.parkRoot.position.set(0, 0, -4.5);
        this.parkRoot.scale.setScalar(0.6);
      }

      session.addEventListener('select', () => {
        if (this.placingMode && this._hasValidHit) {
          this.anchorParkToReticle();
        }
      });

      session.addEventListener('end', () => {
        this._cleanupXRState();
      });

      this._emit();
      return { ok: true, mode: requestedMode };
    } catch (err) {
      return { ok: false, reason: err?.message || 'Unable to start WebXR session.' };
    }
  }

  async endSession() {
    if (this.session) {
      await this.session.end();
      return;
    }
    if (this.mode === 'mr-camera') {
      this.stopCameraPreview(true);
    }
  }

  _cleanupXRState() {
    if (this._hitTestSource) {
      try {
        this._hitTestSource.cancel();
      } catch {
        // ignore
      }
    }
    this._hitTestSource = null;
    this._hitTestRequested = false;
    this.session = null;
    this.placingMode = false;
    this.mode = 'desktop';

    this.renderer.setClearColor(0xeae6dc, 1);
    this.environment.setMixedRealityMode(false);
    this.environment.setPlacementGuidesVisible(false);

    // Restore desktop canonical placement
    this.parkRoot.position.set(0, 0, 0);
    this.parkRoot.rotation.set(0, 0, 0);
    this.parkRoot.scale.setScalar(1);
    this._emit();
  }

  /**
   * Opt-in Webcam Passthrough MR Preview for testing Mixed Reality look on laptops/phones without a headset.
   */
  async toggleCameraPreview(videoEl) {
    if (this.mode === 'mr-camera') {
      this.stopCameraPreview(true);
      return { ok: true, active: false };
    }
    if (!navigator.mediaDevices?.getUserMedia || !videoEl) {
      return { ok: false, reason: 'Camera passthrough preview is unavailable in this browser.' };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      this._cameraStream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();
      videoEl.hidden = false;

      this.mode = 'mr-camera';
      this.renderer.setClearColor(0x000000, 0);
      this.environment.setMixedRealityMode(true);
      this._emit();
      return { ok: true, active: true };
    } catch (err) {
      return { ok: false, reason: err?.message || 'Camera permission denied.' };
    }
  }

  stopCameraPreview(emit = true, videoEl = null) {
    if (this._cameraStream) {
      for (const track of this._cameraStream.getTracks()) track.stop();
      this._cameraStream = null;
    }
    const vid = videoEl || document.getElementById('mr-camera-feed');
    if (vid) {
      vid.srcObject = null;
      vid.hidden = true;
    }
    if (this.mode === 'mr-camera') {
      this.mode = 'desktop';
      this.renderer.setClearColor(0xeae6dc, 1);
      this.environment.setMixedRealityMode(false);
      if (emit) this._emit();
    }
  }

  togglePlacementMode() {
    if (this.mode !== 'immersive-ar') return false;
    this.placingMode = !this.placingMode;
    this.environment.setPlacementGuidesVisible(this.placingMode);
    if (!this.placingMode) {
      this.environment.reticle.visible = false;
    }
    this._emit();
    return this.placingMode;
  }

  applyScalePreset(presetId, repositionInFront = false) {
    const preset = MR_SCALE_PRESETS.find((p) => p.id === presetId) || MR_SCALE_PRESETS[1];
    this.scalePresetId = preset.id;
    if (this.mode === 'immersive-ar') {
      this.parkRoot.scale.setScalar(preset.scale);
      if (repositionInFront) {
        this.parkRoot.position.set(0, 0, -preset.distance);
      }
    }
    this._emit();
  }

  rotateParkInMR(deltaRad = Math.PI / 4) {
    this.parkRoot.rotation.y = (this.parkRoot.rotation.y + deltaRad) % (Math.PI * 2);
  }

  anchorParkToReticle() {
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    this._lastHitMatrix.decompose(pos, quat, scl);

    this.parkRoot.position.copy(pos);
    this.placingMode = false;
    this.environment.reticle.visible = false;
    this.environment.setPlacementGuidesVisible(false);
    this._emit();
  }

  /**
   * Per-frame WebXR hit-test update while in `immersive-ar` placement mode.
   */
  updateXRFrame(frame) {
    if (!frame || this.mode !== 'immersive-ar' || !this.session) return;

    if (!this._hitTestRequested && this.placingMode) {
      this._hitTestRequested = true;
      this.session
        .requestReferenceSpace('viewer')
        .then((viewerSpace) => this.session.requestHitTestSource({ space: viewerSpace }))
        .then((source) => {
          this._hitTestSource = source;
        })
        .catch(() => {
          // Hit-test unavailable on this device — user still has instant floor placement
        });
    }

    if (this.placingMode && this._hitTestSource) {
      const refSpace = this.renderer.xr.getReferenceSpace();
      if (!refSpace) return;
      const results = frame.getHitTestResults(this._hitTestSource);
      if (results.length > 0) {
        const pose = results[0].getPose(refSpace);
        if (pose) {
          this._lastHitMatrix.fromArray(pose.transform.matrix);
          this.environment.reticle.matrix.copy(this._lastHitMatrix);
          this.environment.reticle.visible = true;
          this._hasValidHit = true;
          return;
        }
      }
      this.environment.reticle.visible = false;
      this._hasValidHit = false;
    }
  }
}
