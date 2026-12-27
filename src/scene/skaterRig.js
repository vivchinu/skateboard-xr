import * as THREE from 'three';

/**
 * Articulated procedural 3D Skateboarder Character + Detailed Skateboard
 * with physics-driven stance animation (carving lean, push stride, ollie crouch/pop,
 * kickflip/heelflip/shuvit deck spins, mid-air grabs, rail grind balance, and grind sparks).
 *
 * Local coordinate convention:
 * - +Z = board nose / forward travel direction
 * - +Y = up
 * - +X = skater chest facing direction (regular stance)
 */
export class SkaterRig {
  constructor(textures) {
    this.root = new THREE.Group();
    this.root.name = 'skater-root';

    // Aligns board + skater with ground/ramp surface slope
    this.slopeGroup = new THREE.Group();
    this.root.add(this.slopeGroup);

    // Board group (spins independently during Kickflip / Heelflip / Pop Shuvit)
    this.boardPivot = new THREE.Group();
    this.boardPivot.position.y = 0.085;
    this.slopeGroup.add(this.boardPivot);

    this.wheels = [];
    this._buildSkateboard(textures);

    // Character body root (stands atop the skateboard)
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.y = 0.11;
    this.slopeGroup.add(this.bodyPivot);

    this._buildSkaterBody();

    // Particle pool for metallic rail-grind sparks & landing dust puffs
    this.particles = new SparkParticleSystem();

    // Smooth visual interpolation state
    this._smoothedUp = new THREE.Vector3(0, 1, 0);
    this._wheelAngle = 0;
    this._pushPhase = 0;
    this._landingCompression = 0;
    this._wasAirborne = false;
  }

  _buildSkateboard(textures) {
    const deckMatTop = new THREE.MeshStandardMaterial({
      map: textures.gripTape,
      roughness: 0.92,
      metalness: 0.02,
    });
    const deckMatBottom = new THREE.MeshStandardMaterial({
      map: textures.deckGraphic,
      roughness: 0.42,
      metalness: 0.05,
    });
    const deckEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xd9a86c,
      roughness: 0.65,
    });

    // Multi-material flat center deck (length 0.56m, width 0.22m, thickness 0.016m)
    const deckCenterGeo = new THREE.BoxGeometry(0.22, 0.016, 0.54);
    const deckMats = [
      deckEdgeMat, // +x
      deckEdgeMat, // -x
      deckMatTop, // +y (grip tape)
      deckMatBottom, // -y (graphic)
      deckEdgeMat, // +z
      deckEdgeMat, // -z
    ];
    const deckCenter = new THREE.Mesh(deckCenterGeo, deckMats);
    deckCenter.castShadow = true;
    deckCenter.receiveShadow = true;
    this.boardPivot.add(deckCenter);

    // Curved upturned Nose (+Z) and Tail (-Z) kicks
    const makeKick = (zSign) => {
      const kickGroup = new THREE.Group();
      kickGroup.position.set(0, 0, zSign * 0.27);
      kickGroup.rotation.x = -zSign * 0.28;

      const kickGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.016, 16, 1, false, 0, Math.PI);
      kickGeo.rotateY(zSign > 0 ? -Math.PI / 2 : Math.PI / 2);
      const kick = new THREE.Mesh(kickGeo, [deckEdgeMat, deckMatTop, deckMatBottom]);
      kick.scale.set(1, 1, 1.45);
      kick.castShadow = true;
      kickGroup.add(kick);
      return kickGroup;
    };
    this.boardPivot.add(makeKick(1));
    this.boardPivot.add(makeKick(-1));

    // Aluminum Trucks & Urethane Wheels
    const truckMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.25,
      metalness: 0.85,
    });
    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0xf7f2e8,
      roughness: 0.48,
      metalness: 0.02,
    });
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      roughness: 0.35,
      metalness: 0.15,
    });

    for (const zTruck of [0.22, -0.22]) {
      const baseplate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.024, 0.07), truckMat);
      baseplate.position.set(0, -0.02, zTruck);
      this.boardPivot.add(baseplate);

      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 10), truckMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, -0.048, zTruck);
      axle.castShadow = true;
      this.boardPivot.add(axle);

      for (const xWheel of [-0.105, 0.105]) {
        const wheelGroup = new THREE.Group();
        wheelGroup.position.set(xWheel, -0.048, zTruck);

        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.032, 14), wheelMat);
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        wheelGroup.add(tire);

        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.035, 10), hubMat);
        hub.rotation.z = Math.PI / 2;
        wheelGroup.add(hub);

        this.boardPivot.add(wheelGroup);
        this.wheels.push(wheelGroup);
      }
    }
  }

  _buildSkaterBody() {
    const hoodieMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f, // vibrant sportswear safety orange
      roughness: 0.72,
      metalness: 0.02,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: 0x242c37, // charcoal skate chinos
      roughness: 0.85,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xdba47a,
      roughness: 0.62,
    });
    const sneakerMat = new THREE.MeshStandardMaterial({
      color: 0x161a20,
      roughness: 0.7,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: 0xf4f0e8,
      roughness: 0.8,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x181e26,
      roughness: 0.65,
    });
    const accentTealMat = new THREE.MeshStandardMaterial({
      color: 0x00b894,
      roughness: 0.5,
    });

    // Pelvis / Hips container (controls crouch & jump elevation)
    this.hips = new THREE.Group();
    this.hips.position.set(0, 0.78, 0);
    this.bodyPivot.add(this.hips);

    const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.3), pantsMat);
    pelvisMesh.castShadow = true;
    this.hips.add(pelvisMesh);

    // Helper to build articulated leg (thigh -> knee -> calf -> sneaker)
    const buildLeg = (zOffset) => {
      const hipJoint = new THREE.Group();
      hipJoint.position.set(0, -0.05, zOffset);
      this.hips.add(hipJoint);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.28, 6, 10), pantsMat);
      thigh.position.y = -0.18;
      thigh.castShadow = true;
      hipJoint.add(thigh);

      const kneeJoint = new THREE.Group();
      kneeJoint.position.y = -0.36;
      hipJoint.add(kneeJoint);

      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.28, 6, 10), pantsMat);
      calf.position.y = -0.17;
      calf.castShadow = true;
      kneeJoint.add(calf);

      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0.03, -0.35, 0);
      kneeJoint.add(shoeGroup);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.07, 0.095), sneakerMat);
      upper.position.y = 0.035;
      upper.castShadow = true;
      shoeGroup.add(upper);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.1), soleMat);
      sole.position.y = 0.008;
      shoeGroup.add(sole);

      return { hipJoint, kneeJoint, shoeGroup };
    };

    // Regular stance: Front foot near +Z nose bolts, Back foot near -Z tail
    this.frontLeg = buildLeg(0.16);
    this.backLeg = buildLeg(-0.17);

    // Torso / Oversized Hoodie
    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.08, 0);
    this.hips.add(this.torso);

    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.28, 8, 12), hoodieMat);
    chest.position.y = 0.24;
    chest.scale.set(0.86, 1, 1.06);
    chest.castShadow = true;
    this.torso.add(chest);

    // Teal chest stripe detail
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.065, 0.35), accentTealMat);
    stripe.position.set(0, 0.26, 0);
    this.torso.add(stripe);

    // Slim skate backpack on the -X back side of torso
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.27, 0.21), capMat);
    pack.position.set(-0.145, 0.26, 0);
    pack.castShadow = true;
    this.torso.add(pack);

    // Neck & Head (rotated slightly toward +Z travel direction!)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.52, 0);
    this.torso.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.09, 10), skinMat);
    neck.position.y = 0.02;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 14), skinMat);
    head.position.y = 0.14;
    head.castShadow = true;
    this.headGroup.add(head);

    // Stylish skate helmet / cap facing +Z
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.126, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      capMat
    );
    capDome.position.y = 0.155;
    capDome.castShadow = true;
    this.headGroup.add(capDome);

    // Backwards cap brim pointing toward -Z
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.11), accentTealMat);
    brim.position.set(0, 0.145, -0.115);
    brim.rotation.x = 0.12;
    this.headGroup.add(brim);

    // Cool dark shades facing +Z
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.036, 0.04), capMat);
    visor.position.set(0, 0.145, 0.108);
    this.headGroup.add(visor);

    // Articulated Arms (front +Z shoulder, back -Z shoulder)
    const buildArm = (zOffset) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0, 0.43, zOffset);
      this.torso.add(shoulder);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.2, 6, 8), hoodieMat);
      upperArm.position.y = -0.12;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.y = -0.25;
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.19, 6, 8), hoodieMat);
      forearm.position.y = -0.11;
      forearm.castShadow = true;
      elbow.add(forearm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
      hand.position.y = -0.23;
      elbow.add(hand);

      return { shoulder, elbow };
    };

    this.frontArm = buildArm(0.2);
    this.backArm = buildArm(-0.2);
  }

  /**
   * Updates the 3D skater rig and board pose from the physics state each frame.
   */
  updateFromPhysics(state, dt) {
    // 1. Position & primary heading
    this.root.position.set(state.x, state.y, state.z);
    this.root.rotation.y = state.yaw;

    // 2. Smoothly align slopeGroup to ramp surface normal (or upright in air)
    const targetUp = state.grounded
      ? new THREE.Vector3(state.normalX, state.normalY, state.normalZ).normalize()
      : new THREE.Vector3(0, 1, 0);

    // Convert world-space up into skater's local yaw frame
    const localTargetUp = targetUp.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -state.yaw);
    const blend = 1 - Math.exp(-14 * dt);
    this._smoothedUp.lerp(localTargetUp, blend).normalize();

    const alignQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), this._smoothedUp);
    this.slopeGroup.quaternion.copy(alignQuat);

    // Landing impact knee absorption spring
    if (this._wasAirborne && state.grounded) {
      this._landingCompression = Math.min(1, Math.abs(state.lastImpactVy) / 6.5);
      // Emit subtle landing dust puff
      this.particles.emitBurst(state.x, state.y + 0.06, state.z, 8, 'dust');
    }
    this._wasAirborne = !state.grounded;
    this._landingCompression = Math.max(0, this._landingCompression - dt * 4.2);

    // 3. Spin skateboard wheels proportionally to travel speed
    if (state.grounded && !state.grinding) {
      this._wheelAngle += (state.speed / 0.036) * dt;
    } else {
      this._wheelAngle += state.speed * 4 * dt;
    }
    for (const w of this.wheels) {
      w.rotation.x = this._wheelAngle;
    }

    // 4. Board tricks (Kickflip roll, Pop Shuvit yaw, Ollie pitch, carving tilt)
    const carveTilt = state.grounded && !state.grinding ? state.steer * 0.22 * Math.min(1, state.speed / 4) : 0;
    const manualPitch = state.manual ? -0.26 : 0;
    const bailOffset = state.bailed ? Math.sin(state.bailTimer * 10) * 0.8 : 0;

    this.boardPivot.rotation.set(
      state.boardPitch + manualPitch + bailOffset * 0.4,
      state.boardYaw + (state.grinding && state.grindStyle === 'Boardslide' ? Math.PI / 2 : 0),
      state.boardRoll + carveTilt + bailOffset
    );
    this.boardPivot.position.y = 0.085 + (state.bailed ? 0.05 : 0);

    // 5. Expressive Skater Pose Animation
    const crouch = Math.min(
      1,
      state.ollieCharge * 0.85 +
        this._landingCompression * 0.65 +
        (state.grabbing ? 0.72 : 0) +
        (state.crouching ? 0.45 : 0)
    );

    const hipDrop = crouch * 0.24 + (state.bailed ? 0.42 : 0);
    this.hips.position.y = 0.78 - hipDrop + (state.grounded ? 0 : 0.08);
    this.hips.position.x = 0;

    // Knee bends follow hip drop cleanly
    const bend = 0.14 + crouch * 0.92;
    this.frontLeg.hipJoint.rotation.z = -bend * 0.55;
    this.frontLeg.kneeJoint.rotation.z = bend * 1.1;

    // Push stride animation when accelerating at moderate speed on flat ground
    const isPushing = state.grounded && !state.grinding && state.pushing && state.speed < 8.5;
    if (isPushing) {
      this._pushPhase += dt * 7.5;
      const swing = Math.sin(this._pushPhase);
      this.backLeg.hipJoint.rotation.x = swing * 0.58;
      this.backLeg.hipJoint.rotation.z = -0.15 + Math.max(0, -swing) * 0.2;
      this.backLeg.kneeJoint.rotation.x = Math.max(0, -swing) * 0.55;
      this.backLeg.kneeJoint.rotation.z = 0.25;
    } else {
      this.backLeg.hipJoint.rotation.x *= 0.82;
      this.backLeg.kneeJoint.rotation.x *= 0.82;
      this.backLeg.hipJoint.rotation.z = -bend * 0.55;
      this.backLeg.kneeJoint.rotation.z = bend * 1.1;
    }

    // Torso lean into carve + forward crouch + air spin twist
    const carveLean = state.grounded ? state.steer * 0.26 : 0;
    this.torso.rotation.z = -crouch * 0.38 + carveLean + (state.bailed ? 0.7 : 0);
    this.torso.rotation.x = state.grinding ? Math.sin(state.grindBalance * 3) * 0.24 : 0;
    this.torso.rotation.y = state.grabbing ? 0.35 : -state.steer * 0.18;

    // Head looks toward upcoming path / turn direction
    this.headGroup.rotation.y = -state.steer * 0.34;
    this.headGroup.rotation.x = state.grounded ? 0.04 : -0.12;

    // Arms dynamically react to carving, grabbing, grinding, or bailing
    if (state.grabbing) {
      // Reach front arm down to grab deck edge (Indy/Melon grab)
      this.frontArm.shoulder.rotation.z = -0.85;
      this.frontArm.shoulder.rotation.x = 0.28;
      this.frontArm.elbow.rotation.z = -0.45;

      this.backArm.shoulder.rotation.z = 0.65;
      this.backArm.shoulder.rotation.x = -0.9;
      this.backArm.elbow.rotation.x = -0.35;
    } else if (state.grinding) {
      // Arms spread wide for tightrope rail balance!
      const wob = state.grindBalance * 0.55;
      this.frontArm.shoulder.rotation.x = 1.25 + wob;
      this.frontArm.shoulder.rotation.z = 0.2;
      this.frontArm.elbow.rotation.x = 0.2;

      this.backArm.shoulder.rotation.x = -1.25 + wob;
      this.backArm.shoulder.rotation.z = 0.2;
      this.backArm.elbow.rotation.x = -0.2;
    } else if (state.bailed) {
      this.frontArm.shoulder.rotation.x = 1.8;
      this.backArm.shoulder.rotation.x = -1.8;
    } else {
      // Natural flowing skate arms
      const airLift = state.grounded ? 0 : 0.72;
      const pushArm = isPushing ? Math.sin(this._pushPhase) * 0.45 : 0;
      this.frontArm.shoulder.rotation.x = 0.25 + airLift - pushArm * 0.5 + state.steer * 0.2;
      this.frontArm.shoulder.rotation.z = -0.12 - crouch * 0.22;
      this.frontArm.elbow.rotation.z = -0.35;
      this.frontArm.elbow.rotation.x = 0.15;

      this.backArm.shoulder.rotation.x = -0.32 - airLift + pushArm;
      this.backArm.shoulder.rotation.z = -0.1 - crouch * 0.2;
      this.backArm.elbow.rotation.z = -0.3;
      this.backArm.elbow.rotation.x = -0.15;
    }

    // 6. Emit sparks while grinding metal coping / rail!
    if (state.grinding && Math.random() < 0.85) {
      this.particles.emitBurst(state.x, state.y + 0.04, state.z, 3, 'spark');
    }

    this.particles.update(dt);
  }
}

/**
 * Lightweight pooled particle emitter for grind sparks and landing dust puffs.
 */
class SparkParticleSystem {
  constructor(maxCount = 96) {
    this.group = new THREE.Group();
    this.group.name = 'skater-particles';
    this.pool = [];

    const sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.1);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xe2dcd0,
      transparent: true,
      opacity: 0.65,
    });

    for (let i = 0; i < maxCount; i++) {
      const mesh = new THREE.Mesh(sparkGeo, sparkMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({
        mesh,
        sparkMat,
        dustMat,
        active: false,
        life: 0,
        maxLife: 0.4,
        vx: 0,
        vy: 0,
        vz: 0,
      });
    }
    this._cursor = 0;
  }

  emitBurst(x, y, z, count, kind = 'spark') {
    for (let i = 0; i < count; i++) {
      const p = this.pool[this._cursor];
      this._cursor = (this._cursor + 1) % this.pool.length;
      p.active = true;
      p.life = 0;
      p.maxLife = kind === 'spark' ? 0.22 + Math.random() * 0.24 : 0.35 + Math.random() * 0.2;
      p.mesh.material = kind === 'spark' ? p.sparkMat : p.dustMat;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.14, y, z + (Math.random() - 0.5) * 0.14);
      const speed = kind === 'spark' ? 2.4 + Math.random() * 2.5 : 0.8 + Math.random() * 1.2;
      const angle = Math.random() * Math.PI * 2;
      p.vx = Math.cos(angle) * speed;
      p.vy = kind === 'spark' ? 1.5 + Math.random() * 2.4 : 0.6 + Math.random() * 1.1;
      p.vz = Math.sin(angle) * speed;
      p.mesh.scale.setScalar(kind === 'spark' ? 0.75 : 1.3);
      p.mesh.visible = true;
    }
  }

  update(dt) {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 9.8 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.02, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(fade);
    }
  }
}
