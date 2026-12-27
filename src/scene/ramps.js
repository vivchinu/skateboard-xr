import * as THREE from 'three';
import {
  RAMP_CATALOG,
  sampleRampLocal,
  getRampLocalRails,
  buildParkRails,
} from './rampMath.js';

/**
 * Builds crisp procedural Three.js geometry for any of the 6 ramp types,
 * deriving every riding-surface vertex directly from `sampleRampLocal()`
 * so visual geometry and physics heights match to the millimeter.
 */
export class RampMeshFactory {
  constructor(textures) {
    this.textures = textures;

    this.materials = {
      birch: new THREE.MeshStandardMaterial({
        map: textures.birch,
        roughness: 0.62,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      deck: new THREE.MeshStandardMaterial({
        color: 0x303742,
        roughness: 0.78,
        metalness: 0.08,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      concrete: new THREE.MeshStandardMaterial({
        map: textures.concrete,
        roughness: 0.84,
        metalness: 0.03,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      side: new THREE.MeshStandardMaterial({
        map: textures.sidePanel,
        roughness: 0.68,
        metalness: 0.06,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: 0xd8dfe8,
        roughness: 0.24,
        metalness: 0.88,
      }),
      railOrange: new THREE.MeshStandardMaterial({
        color: 0xff5a1f,
        roughness: 0.3,
        metalness: 0.72,
      }),
      railTeal: new THREE.MeshStandardMaterial({
        color: 0x00b894,
        roughness: 0.28,
        metalness: 0.75,
      }),
      hubba: new THREE.MeshStandardMaterial({
        color: 0x6f7782,
        roughness: 0.55,
        metalness: 0.12,
      }),
      gapStripe: new THREE.MeshStandardMaterial({
        map: textures.gapStripe,
        roughness: 0.85,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      railing: new THREE.MeshStandardMaterial({
        color: 0x1e242c,
        roughness: 0.42,
        metalness: 0.68,
      }),
      selectionRing: new THREE.MeshBasicMaterial({
        color: 0xff5a1f,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    };
  }

  /**
   * Build a complete Three.js Group for a ramp placement `{ id, type, x, z, rotation, scale }`.
   */
  createRampGroup(rampDef) {
    const group = new THREE.Group();
    group.name = `ramp-${rampDef.id}`;
    group.userData = { rampId: rampDef.id, rampType: rampDef.type };

    switch (rampDef.type) {
      case 'halfpipe':
        this._buildProfiledRamp(group, 'halfpipe', -6.35, 6.35, 2.7, 72, this.materials.birch);
        this._addGuardRails(group, [
          { x: -6.28, y: 2.02, z0: -2.65, z1: 2.65 },
          { x: 6.28, y: 2.02, z0: -2.65, z1: 2.65 },
        ]);
        break;

      case 'quarterpipe': {
        const { radius, thetaMax, deckLen, halfWidth } = RAMP_CATALOG.quarterpipe.specs;
        const maxX = radius * Math.sin(thetaMax) + deckLen;
        const maxH = radius * (1 - Math.cos(thetaMax));
        this._buildProfiledRamp(group, 'quarterpipe', -0.45, maxX, halfWidth, 44, this.materials.birch);
        this._addGuardRails(group, [{ x: maxX - 0.07, y: maxH, z0: -halfWidth + 0.05, z1: halfWidth - 0.05 }]);
        break;
      }

      case 'funbox':
        this._buildHeightfieldBox(group, 'funbox', -3.7, 3.7, -2.4, 2.4, 30, 22, this.materials.concrete);
        this._addHubbaLedge(group);
        break;

      case 'kicker': {
        const { halfWidth, gapHalf } = RAMP_CATALOG.kicker.specs;
        // Takeoff ramp
        this._buildProfiledRamp(group, 'kicker', -4.5, -gapHalf, halfWidth, 24, this.materials.birch);
        // Landing ramp
        this._buildProfiledRamp(group, 'kicker', gapHalf, 4.8, halfWidth, 28, this.materials.birch);
        // Painted gap hazard pad on floor between takeoff and landing
        const padGeo = new THREE.PlaneGeometry(gapHalf * 2 - 0.08, halfWidth * 2);
        padGeo.rotateX(-Math.PI / 2);
        const padMesh = new THREE.Mesh(padGeo, this.materials.gapStripe);
        padMesh.position.set(0, 0.016, 0);
        padMesh.receiveShadow = true;
        group.add(padMesh);
        break;
      }

      case 'spine': {
        const { radius, thetaMax, apexHalf, halfWidth } = RAMP_CATALOG.spine.specs;
        const maxX = apexHalf + radius * Math.sin(thetaMax);
        this._buildProfiledRamp(group, 'spine', -maxX, maxX, halfWidth, 56, this.materials.birch);
        break;
      }

      case 'wavebank': {
        const { halfWidth } = RAMP_CATALOG.wavebank.specs;
        // Pump roller [-3.8, -0.6]
        this._buildProfiledRamp(group, 'wavebank', -3.8, -0.6, halfWidth, 24, this.materials.concrete);
        // Turnaround bank [0.85, 3.85]
        this._buildProfiledRamp(group, 'wavebank', 0.85, 3.85, halfWidth, 24, this.materials.concrete);
        // Connecting concrete pad under valley
        const padGeo = new THREE.BoxGeometry(1.6, 0.04, halfWidth * 2);
        const padMesh = new THREE.Mesh(padGeo, this.materials.concrete);
        padMesh.position.set(0.125, 0.02, 0);
        padMesh.receiveShadow = true;
        group.add(padMesh);
        break;
      }
    }

    // Add all grindable steel coping & rails directly from rampMath splines
    this._addRailsForRamp(group, rampDef.type);

    // Subtle highlight footprint indicator (hidden unless selected in Park Builder)
    const fp = RAMP_CATALOG[rampDef.type].footprint;
    const outlineGeo = new THREE.RingGeometry(
      Math.max(fp.halfX, fp.halfZ) * 0.92,
      Math.max(fp.halfX, fp.halfZ) * 1.0,
      48
    );
    outlineGeo.rotateX(-Math.PI / 2);
    const selMesh = new THREE.Mesh(outlineGeo, this.materials.selectionRing);
    selMesh.position.y = 0.032;
    selMesh.visible = false;
    selMesh.name = 'selection-indicator';
    group.add(selMesh);

    group.position.set(rampDef.x, 0, rampDef.z);
    group.rotation.y = rampDef.rotation ?? 0;
    const scale = rampDef.scale ?? 1;
    group.scale.setScalar(scale);

    return group;
  }

  /**
   * Builds a solid 2D-profile-extruded ramp (constant cross-section along Z)
   * with separate top riding surface, structural side walls, and rear vertical walls.
   */
  _buildProfiledRamp(group, type, xMin, xMax, halfWidth, segments, topMaterial) {
    const xs = [];
    const ys = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = xMin + (xMax - xMin) * t;
      const hit = sampleRampLocal(type, x, 0);
      xs.push(x);
      // Lift flat ramp sheets 18mm above concrete slab so there is zero z-fighting
      ys.push(Math.max(0.018, hit ? hit.y : 0));
    }

    // 1. Top riding surface ribbon
    const positions = [];
    const uvs = [];
    const indices = [];
    let arcLen = 0;
    for (let i = 0; i <= segments; i++) {
      if (i > 0) {
        arcLen += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
      }
      const x = xs[i];
      const y = ys[i];
      // Left edge (-halfWidth) and Right edge (+halfWidth)
      positions.push(x, y, -halfWidth);
      positions.push(x, y, halfWidth);
      uvs.push(arcLen * 0.35, 0);
      uvs.push(arcLen * 0.35, halfWidth * 0.7);
    }
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    topGeo.setIndex(indices);
    topGeo.computeVertexNormals();

    const topMesh = new THREE.Mesh(topGeo, topMaterial);
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    group.add(topMesh);

    // 2. Side silhouette walls (at z = +halfWidth and z = -halfWidth)
    const shape = new THREE.Shape();
    shape.moveTo(xs[0], 0);
    for (let i = 0; i <= segments; i++) {
      shape.lineTo(xs[i], Math.max(0.015, ys[i]));
    }
    shape.lineTo(xs[segments], 0);
    shape.closePath();

    const sideGeoFront = new THREE.ShapeGeometry(shape);
    const sideFront = new THREE.Mesh(sideGeoFront, this.materials.side);
    sideFront.position.z = halfWidth;
    sideFront.castShadow = true;
    sideFront.receiveShadow = true;
    group.add(sideFront);

    const sideBackMat = this.materials.side.clone();
    sideBackMat.side = THREE.BackSide;
    const sideBackMesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), sideBackMat);
    sideBackMesh.position.z = -halfWidth;
    sideBackMesh.castShadow = true;
    sideBackMesh.receiveShadow = true;
    group.add(sideBackMesh);

    // 3. End vertical caps when start or end height > 0.05
    if (ys[0] > 0.05) {
      const capGeo = new THREE.PlaneGeometry(halfWidth * 2, ys[0]);
      capGeo.rotateY(-Math.PI / 2);
      const cap = new THREE.Mesh(capGeo, this.materials.side);
      cap.position.set(xs[0], ys[0] / 2, 0);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
    }
    if (ys[segments] > 0.05) {
      const capGeo = new THREE.PlaneGeometry(halfWidth * 2, ys[segments]);
      capGeo.rotateY(Math.PI / 2);
      const cap = new THREE.Mesh(capGeo, this.materials.side);
      cap.position.set(xs[segments], ys[segments] / 2, 0);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
    }
  }

  /**
   * Builds a 2D heightfield grid mesh (used for 4-sided pyramid funbox).
   */
  _buildHeightfieldBox(group, type, xMin, xMax, zMin, zMax, segX, segZ, material) {
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let iz = 0; iz <= segZ; iz++) {
      const vz = iz / segZ;
      const z = zMin + (zMax - zMin) * vz;
      for (let ix = 0; ix <= segX; ix++) {
        const vx = ix / segX;
        const x = xMin + (xMax - xMin) * vx;
        const hit = sampleRampLocal(type, x, z);
        const y = hit ? hit.y : 0;
        positions.push(x, y, z);
        uvs.push(vx * 3, vz * 2);
      }
    }

    const row = segX + 1;
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Subtle colored trim strip framing top flat deck of funbox
    const { topHalfX, topHalfZ, height } = RAMP_CATALOG.funbox.specs;
    const deckGeo = new THREE.BoxGeometry(topHalfX * 2, 0.025, topHalfZ * 2);
    const deckMesh = new THREE.Mesh(deckGeo, this.materials.deck);
    deckMesh.position.set(0, height - 0.004, 0);
    deckMesh.receiveShadow = true;
    group.add(deckMesh);
  }

  /**
   * Adds the waxed concrete hubba ledge block along the -Z flank of the funbox.
   */
  _addHubbaLedge(group) {
    const { topHalfX, height } = RAMP_CATALOG.funbox.specs;
    const zPos = -1.12;
    const thickness = 0.24;

    // Flat center hubba block
    const midGeo = new THREE.BoxGeometry(topHalfX * 2 + 0.08, 0.28, thickness);
    const midMesh = new THREE.Mesh(midGeo, this.materials.hubba);
    midMesh.position.set(0, height + 0.14, zPos);
    midMesh.castShadow = true;
    midMesh.receiveShadow = true;
    group.add(midMesh);

    // Sloped hubba wings on -X and +X
    const buildWing = (sign) => {
      const startX = sign * topHalfX;
      const endX = sign * 3.5;
      const y0 = height + 0.28;
      const y1 = 0.28;
      const shape = new THREE.Shape();
      shape.moveTo(startX, height);
      shape.lineTo(startX, y0);
      shape.lineTo(endX, y1);
      shape.lineTo(endX, 0);
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: false,
      });
      extrudeGeo.translate(0, 0, -thickness / 2);
      const wing = new THREE.Mesh(extrudeGeo, this.materials.hubba);
      wing.position.z = zPos;
      wing.castShadow = true;
      wing.receiveShadow = true;
      group.add(wing);
    };

    buildWing(1);
    buildWing(-1);
  }

  /**
   * Adds protective rear deck railings on vert ramps (purely visual polish).
   */
  _addGuardRails(group, railsSpec) {
    for (const spec of railsSpec) {
      const len = Math.abs(spec.z1 - spec.z0);
      const midZ = (spec.z0 + spec.z1) / 2;
      const barH = 0.88;

      // Top & middle horizontal bars
      for (const hOff of [barH, barH * 0.52]) {
        const barGeo = new THREE.CylinderGeometry(0.024, 0.024, len, 8);
        barGeo.rotateX(Math.PI / 2);
        const bar = new THREE.Mesh(barGeo, this.materials.railing);
        bar.position.set(spec.x, spec.y + hOff, midZ);
        bar.castShadow = true;
        group.add(bar);
      }

      // Vertical posts
      const postCount = 4;
      for (let i = 0; i < postCount; i++) {
        const z = spec.z0 + (len * i) / (postCount - 1);
        const postGeo = new THREE.CylinderGeometry(0.025, 0.025, barH, 8);
        const post = new THREE.Mesh(postGeo, this.materials.railing);
        post.position.set(spec.x, spec.y + barH / 2, z);
        post.castShadow = true;
        group.add(post);
      }
    }
  }

  /**
   * Creates smooth tubular steel coping & grind rails directly from `getRampLocalRails()`.
   */
  _addRailsForRamp(group, type) {
    const rails = getRampLocalRails(type);
    for (const r of rails) {
      const vecPts = r.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const radius = r.kind === 'coping' ? 0.042 : r.kind === 'ledge' ? 0.024 : 0.036;
      const mat =
        r.kind === 'rail'
          ? type === 'wavebank'
            ? this.materials.railTeal
            : this.materials.railOrange
          : this.materials.steel;

      if (vecPts.length > 2 && r.label === 'Rainbow Rail') {
        const curve = new THREE.CatmullRomCurve3(vecPts);
        const tubeGeo = new THREE.TubeGeometry(curve, 32, radius, 12, false);
        const tube = new THREE.Mesh(tubeGeo, mat);
        tube.castShadow = true;
        group.add(tube);

        // Add sleek vertical support stanchions to ground
        for (const frac of [0.04, 0.35, 0.65, 0.96]) {
          const pt = curve.getPoint(frac);
          const legGeo = new THREE.CylinderGeometry(0.024, 0.028, pt.y, 8);
          const leg = new THREE.Mesh(legGeo, this.materials.railing);
          leg.position.set(pt.x, pt.y / 2, pt.z);
          leg.castShadow = true;
          group.add(leg);
        }
      } else {
        // Straight segments with smooth sphere joints
        for (let i = 0; i < vecPts.length - 1; i++) {
          const a = vecPts[i];
          const b = vecPts[i + 1];
          const dir = new THREE.Vector3().subVectors(b, a);
          const len = dir.length();
          if (len < 1e-4) continue;

          const segGeo = new THREE.CylinderGeometry(radius, radius, len, 12);
          const seg = new THREE.Mesh(segGeo, mat);
          seg.position.copy(a).add(b).multiplyScalar(0.5);
          seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
          seg.castShadow = true;
          group.add(seg);
        }

        // Support posts for freestanding street rails
        if (r.kind === 'rail') {
          for (const pt of vecPts) {
            const surf = sampleRampLocal(type, pt.x, pt.z);
            const baseH = surf ? surf.y : 0;
            const postH = Math.max(0.05, pt.y - baseH);
            const postGeo = new THREE.CylinderGeometry(0.024, 0.028, postH, 8);
            const post = new THREE.Mesh(postGeo, this.materials.railing);
            post.position.set(pt.x, baseH + postH / 2, pt.z);
            post.castShadow = true;
            group.add(post);
          }
        }
      }
    }
  }
}

/**
 * Manages the active set of ramps in the parkRoot Three.js Group,
 * supporting preset switching, individual ramp adding/rotating/removal, and rail rebuilding.
 */
export class SkateparkManager {
  constructor(parkRoot, textures) {
    this.parkRoot = parkRoot;
    this.factory = new RampMeshFactory(textures);
    this.rampsContainer = new THREE.Group();
    this.rampsContainer.name = 'ramps-container';
    this.parkRoot.add(this.rampsContainer);

    this.ramps = [];
    this.rails = [];
    this.meshMap = new Map();
    this.selectedRampId = null;
    this.activePresetId = 'full_park';
    this.nextIdCounter = 1;
    this.listeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) fn(this);
  }

  loadPreset(preset) {
    this.clearRamps(false);
    this.activePresetId = preset.id;
    for (const r of preset.ramps) {
      this._insertRamp({ ...r, scale: r.scale ?? 1 }, false);
    }
    this.selectedRampId = this.ramps[0]?.id ?? null;
    this._refreshSelectionIndicators();
    this._rebuildRails();
    this._emit();
  }

  /**
   * Immediately replace the park with a single chosen ramp type centered at (0, 0).
   */
  loadSingleRamp(type) {
    if (!RAMP_CATALOG[type]) return;
    this.clearRamps(false);
    this.activePresetId = `solo_${type}`;
    const ramp = this._insertRamp(
      { id: `solo-${type}-${this.nextIdCounter++}`, type, x: 0, z: 0, rotation: 0, scale: 1 },
      false
    );
    this.selectedRampId = ramp.id;
    this._refreshSelectionIndicators();
    this._rebuildRails();
    this._emit();
  }

  /**
   * Add a new ramp of the given type to the current park at a clean non-overlapping spot (or specified coords).
   */
  addRamp(type, opts = {}) {
    if (!RAMP_CATALOG[type]) return null;
    const pos = opts.x !== undefined && opts.z !== undefined ? { x: opts.x, z: opts.z } : this._findFreeSpot(type);
    const id = `custom-${type}-${this.nextIdCounter++}`;
    this.activePresetId = 'custom';
    const ramp = this._insertRamp(
      {
        id,
        type,
        x: pos.x,
        z: pos.z,
        rotation: opts.rotation ?? 0,
        scale: opts.scale ?? 1,
      },
      true
    );
    this.selectedRampId = ramp.id;
    this._refreshSelectionIndicators();
    this._emit();
    return ramp;
  }

  rotateRamp(id, deltaRadians = Math.PI / 4) {
    const ramp = this.ramps.find((r) => r.id === id);
    if (!ramp) return;
    ramp.rotation = (ramp.rotation + deltaRadians) % (Math.PI * 2);
    const mesh = this.meshMap.get(id);
    if (mesh) mesh.rotation.y = ramp.rotation;
    this.activePresetId = 'custom';
    this._rebuildRails();
    this._emit();
  }

  nudgeRamp(id, dx, dz) {
    const ramp = this.ramps.find((r) => r.id === id);
    if (!ramp) return;
    ramp.x = Math.max(-11.5, Math.min(11.5, ramp.x + dx));
    ramp.z = Math.max(-10.5, Math.min(10.5, ramp.z + dz));
    const mesh = this.meshMap.get(id);
    if (mesh) mesh.position.set(ramp.x, 0, ramp.z);
    this.activePresetId = 'custom';
    this._rebuildRails();
    this._emit();
  }

  removeRamp(id) {
    const idx = this.ramps.findIndex((r) => r.id === id);
    if (idx === -1) return;
    this.ramps.splice(idx, 1);
    const mesh = this.meshMap.get(id);
    if (mesh) {
      this.rampsContainer.remove(mesh);
      this.meshMap.delete(id);
    }
    if (this.selectedRampId === id) {
      this.selectedRampId = this.ramps[0]?.id ?? null;
    }
    this.activePresetId = 'custom';
    this._refreshSelectionIndicators();
    this._rebuildRails();
    this._emit();
  }

  selectRamp(id) {
    this.selectedRampId = id;
    this._refreshSelectionIndicators();
    this._emit();
  }

  clearRamps(emit = true) {
    for (const mesh of this.meshMap.values()) {
      this.rampsContainer.remove(mesh);
    }
    this.meshMap.clear();
    this.ramps = [];
    this.rails = [];
    this.selectedRampId = null;
    if (emit) {
      this.activePresetId = 'custom';
      this._emit();
    }
  }

  _insertRamp(rampDef, rebuild) {
    this.ramps.push(rampDef);
    const mesh = this.factory.createRampGroup(rampDef);
    this.rampsContainer.add(mesh);
    this.meshMap.set(rampDef.id, mesh);
    if (rebuild) this._rebuildRails();
    return rampDef;
  }

  _rebuildRails() {
    this.rails = buildParkRails(this.ramps);
  }

  _refreshSelectionIndicators() {
    for (const [id, mesh] of this.meshMap.entries()) {
      const ring = mesh.getObjectByName('selection-indicator');
      if (ring) {
        ring.visible = false; // toggled visible only while park builder drawer is actively editing
      }
    }
  }

  setEditHighlightVisible(visible) {
    for (const [id, mesh] of this.meshMap.entries()) {
      const ring = mesh.getObjectByName('selection-indicator');
      if (ring) {
        ring.visible = visible && id === this.selectedRampId;
      }
    }
  }

  _findFreeSpot(type) {
    const fp = RAMP_CATALOG[type].footprint;
    const minRadius = Math.hypot(fp.halfX, fp.halfZ);

    // Candidate grid positions spiraling outward from center
    const candidates = [
      { x: 0, z: 0 },
      { x: 0, z: -6.5 },
      { x: 0, z: 6.5 },
      { x: 7.5, z: 0 },
      { x: -7.5, z: 0 },
      { x: 7.5, z: -6.5 },
      { x: -7.5, z: -6.5 },
      { x: 7.5, z: 6.5 },
      { x: -7.5, z: 6.5 },
    ];

    for (const cand of candidates) {
      let collides = false;
      for (const existing of this.ramps) {
        const eFp = RAMP_CATALOG[existing.type].footprint;
        const dist = Math.hypot(cand.x - existing.x, cand.z - existing.z);
        if (dist < (minRadius + Math.hypot(eFp.halfX, eFp.halfZ)) * 0.65) {
          collides = true;
          break;
        }
      }
      if (!collides) return cand;
    }

    // Fallback ring offset
    const angle = this.ramps.length * 1.15;
    return { x: Math.cos(angle) * 7.5, z: Math.sin(angle) * 6.0 };
  }
}
