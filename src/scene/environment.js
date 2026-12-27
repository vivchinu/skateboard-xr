import * as THREE from 'three';

/**
 * Manages the visual surroundings for both:
 * 1. Non-XR Studio / Concrete Plaza mode (sunlit outdoor concrete skatepark with subtle boundary curbs)
 * 2. WebXR Mixed Reality mode (transparent passthrough background + invisible ShadowMaterial catcher
 *    so ramps & skater cast grounded real-world shadows directly onto the user's floor/tabletop)
 * 3. WebXR Hit-Test Placement Reticle for anchoring the skatepark onto physical surfaces.
 */
export class ParkEnvironment {
  constructor(scene, parkRoot, textures) {
    this.scene = scene;
    this.parkRoot = parkRoot;

    // 1. Lighting rig (warm California afternoon sun + cool sky hemisphere fill)
    this.hemiLight = new THREE.HemisphereLight(0xf6f8fc, 0x8a8174, 1.05);
    this.hemiLight.position.set(0, 20, 0);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e4, 1.85);
    this.sunLight.position.set(12, 22, 10);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 55;
    const d = 17;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    // Parent sun light to parkRoot so shadows remain crisp regardless of MR park placement/scale!
    parkRoot.add(this.sunLight);
    parkRoot.add(this.sunLight.target);

    // 2. Non-XR Concrete Plaza Floor + Minimalist Perimeter Curbs (hidden in MR passthrough)
    this.studioGroup = new THREE.Group();
    this.studioGroup.name = 'studio-plaza';

    const plazaGeo = new THREE.PlaneGeometry(34, 30);
    plazaGeo.rotateX(-Math.PI / 2);
    const plazaMat = new THREE.MeshStandardMaterial({
      map: textures.concrete,
      roughness: 0.88,
      metalness: 0.02,
    });
    const plazaFloor = new THREE.Mesh(plazaGeo, plazaMat);
    plazaFloor.position.y = -0.004;
    plazaFloor.receiveShadow = true;
    this.studioGroup.add(plazaFloor);

    // Subtle low architectural curb perimeter marking the playable 27m x 23m skate arena
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      roughness: 0.72,
      metalness: 0.06,
    });
    const accentCurbMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      roughness: 0.65,
    });
    const addCurb = (w, h, depth, x, z, accent = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), accent ? accentCurbMat : curbMat);
      m.position.set(x, h / 2, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.studioGroup.add(m);
    };
    // North/South and East/West curbs
    addCurb(28.4, 0.28, 0.36, 0, -11.7);
    addCurb(28.4, 0.28, 0.36, 0, 11.7);
    addCurb(0.36, 0.28, 23.4, -14.0, 0);
    addCurb(0.36, 0.28, 23.4, 14.0, 0);
    // Warm orange corner markers
    addCurb(2.2, 0.3, 0.4, -12.9, -11.7, true);
    addCurb(2.2, 0.3, 0.4, 12.9, -11.7, true);
    addCurb(2.2, 0.3, 0.4, -12.9, 11.7, true);
    addCurb(2.2, 0.3, 0.4, 12.9, 11.7, true);

    parkRoot.add(this.studioGroup);

    // 3. Mixed Reality Shadow-Catcher Floor (invisible except for grounded dark shadows!)
    const shadowPlaneGeo = new THREE.PlaneGeometry(34, 30);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.36 });
    this.mrShadowCatcher = new THREE.Mesh(shadowPlaneGeo, shadowMat);
    this.mrShadowCatcher.receiveShadow = true;
    this.mrShadowCatcher.visible = false;
    parkRoot.add(this.mrShadowCatcher);

    // Subtle translucent MR arena boundary outline (only shown while placing/scaling park in MR)
    const boundaryGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(27.2, 0.02, 22.8));
    const boundaryMat = new THREE.LineBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.65,
    });
    this.mrBoundaryOutline = new THREE.LineSegments(boundaryGeo, boundaryMat);
    this.mrBoundaryOutline.position.y = 0.02;
    this.mrBoundaryOutline.visible = false;
    parkRoot.add(this.mrBoundaryOutline);

    // 4. WebXR Hit-Test Surface Reticle (world-space, not parented to parkRoot)
    this.reticle = this._buildReticle();
    this.reticle.visible = false;
    scene.add(this.reticle);

    // Sky/fog backdrop for non-XR mode
    this.studioSkyColor = new THREE.Color(0xeae6dc);
    this.studioFog = new THREE.Fog(0xeae6dc, 28, 72);
    this.setMixedRealityMode(false);
  }

  _buildReticle() {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;

    const ringGeo = new THREE.RingGeometry(0.14, 0.19, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(ringGeo, ringMat));

    const innerGeo = new THREE.RingGeometry(0.03, 0.055, 24);
    innerGeo.rotateX(-Math.PI / 2);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x00b894,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(innerGeo, innerMat));

    return group;
  }

  /**
   * Toggle between Non-XR sunlit concrete plaza and Mixed Reality transparent passthrough.
   */
  setMixedRealityMode(isMR) {
    this.isMR = isMR;
    if (isMR) {
      this.scene.background = null;
      this.scene.fog = null;
      this.studioGroup.visible = false;
      this.mrShadowCatcher.visible = true;
    } else {
      this.scene.background = this.studioSkyColor;
      this.scene.fog = this.studioFog;
      this.studioGroup.visible = true;
      this.mrShadowCatcher.visible = false;
      this.mrBoundaryOutline.visible = false;
      this.reticle.visible = false;
    }
  }

  setPlacementGuidesVisible(visible) {
    this.mrBoundaryOutline.visible = this.isMR && visible;
  }
}
