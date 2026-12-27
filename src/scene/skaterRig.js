import * as THREE from 'three';

/**
 * High-Craft Articulated Stylized 3D Skateboarder & Concave 7-Ply Maple Skateboard.
 *
 * Features:
 * - Sculpted streetwear skater: colorblock fleece hoodie with hood collar, drawstrings & front pocket,
 *   expressive sculpted face with brows, ears, reflective skate shades, layered hair under a curved-brim
 *   snapback cap, baggy twill cargo skate pants, striped crew socks, low-top vulcanized skate sneakers,
 *   articulated wrists/hands, and slim tech sling-pack.
 * - True concave 7-ply layered maple skateboard with upturned nose/tail kicks, metallic trucks with kingpins,
 *   anodized teal bushings, and spinning urethane wheels.
 * - Expressive procedural animation: idle knee bounce, realistic back-foot push stride, ollie tail-snap & tuck,
 *   full-body frontflip/backflip somersaults, powerslide lean + skid smoke, Indy/Melon/Tail grabs,
 *   tightrope rail-grind arm balance, Regular/Goofy stance mirror, and multi-effect particle system
 *   (grind sparks, powerslide smoke, landing dust, golden perfect-landing burst, speed streaks).
 *
 * Local coordinate convention:
 * - +Z = board nose / forward travel direction
 * - +Y = up
 * - +X = skater chest facing direction (regular stance; mirrored cleanly for goofy stance!)
 */
export class SkaterRig {
  constructor(textures) {
    this.root = new THREE.Group();
    this.root.name = 'skater-root';

    // Aligns board + skater with ground/ramp surface slope
    this.slopeGroup = new THREE.Group();
    this.root.add(this.slopeGroup);

    // Extra air-pitch/flip wrapper (handles full-body frontflips/backflips + powerslide board yaw!)
    this.airFrame = new THREE.Group();
    this.slopeGroup.add(this.airFrame);

    // Board group (spins independently during Kickflip / Heelflip / Pop Shuvit / Treflip)
    this.boardPivot = new THREE.Group();
    this.boardPivot.position.y = 0.088;
    this.airFrame.add(this.boardPivot);

    this.wheels = [];
    this._buildSkateboard(textures);

    // Character body root (stands atop the skateboard; flips X scale cleanly for Goofy stance)
    this.stanceGroup = new THREE.Group();
    this.stanceGroup.position.y = 0.11;
    this.airFrame.add(this.stanceGroup);

    this.bodyPivot = new THREE.Group();
    this.stanceGroup.add(this.bodyPivot);

    this._buildSkaterBody(textures);

    // Multi-effect pooled particle system (sparks, dust, powerslide smoke, golden star/perfect bursts)
    this.particles = new SkaterParticleSystem();

    // Smooth visual interpolation state
    this._smoothedUp = new THREE.Vector3(0, 1, 0);
    this._wheelAngle = 0;
    this._pushPhase = 0;
    this._idleTime = 0;
    this._landingCompression = 0;
    this._wasAirborne = false;
    this._bailBoardPos = new THREE.Vector3();
    this._stanceSign = 1; // +1 Regular, -1 Goofy
  }

  _buildSkateboard(textures) {
    const gripMat = new THREE.MeshStandardMaterial({
      map: textures.gripTape,
      roughness: 0.92,
      metalness: 0.02,
    });
    const graphicMat = new THREE.MeshStandardMaterial({
      map: textures.deckGraphic,
      roughness: 0.36,
      metalness: 0.08,
    });
    const maplePlyMat = new THREE.MeshStandardMaterial({
      color: 0xdba96b,
      roughness: 0.62,
    });
    const dyedPlyMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      roughness: 0.55,
    });

    // Center deck with subtle dyed center-ply visual stripe
    const deckCenter = new THREE.Mesh(
      new THREE.BoxGeometry(0.23, 0.017, 0.54),
      [maplePlyMat, maplePlyMat, gripMat, graphicMat, maplePlyMat, maplePlyMat]
    );
    deckCenter.castShadow = true;
    deckCenter.receiveShadow = true;
    this.boardPivot.add(deckCenter);

    // Dyed middle maple veneer accent rail around deck perimeter
    const plyAccent = new THREE.Mesh(new THREE.BoxGeometry(0.234, 0.004, 0.542), dyedPlyMat);
    this.boardPivot.add(plyAccent);

    // Curved upturned Nose (+Z) and Tail (-Z) kicks
    const makeKick = (zSign) => {
      const kickGroup = new THREE.Group();
      kickGroup.position.set(0, 0.002, zSign * 0.27);
      kickGroup.rotation.x = -zSign * 0.3;

      const kickGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.017, 20, 1, false, 0, Math.PI);
      kickGeo.rotateY(zSign > 0 ? -Math.PI / 2 : Math.PI / 2);
      const kick = new THREE.Mesh(kickGeo, [maplePlyMat, gripMat, graphicMat]);
      kick.scale.set(1, 1, 1.48);
      kick.castShadow = true;
      kickGroup.add(kick);
      return kickGroup;
    };
    this.boardPivot.add(makeKick(1));
    this.boardPivot.add(makeKick(-1));

    // Detailed Aluminum Trucks, Anodized Teal Bushings & Wide Urethane Wheels
    const truckMat = new THREE.MeshStandardMaterial({
      color: 0xd8e0ea,
      roughness: 0.2,
      metalness: 0.88,
    });
    const bushingMat = new THREE.MeshStandardMaterial({
      color: 0x00b894,
      roughness: 0.4,
      metalness: 0.12,
    });
    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0xfaf5eb,
      roughness: 0.42,
      metalness: 0.02,
    });
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      roughness: 0.32,
      metalness: 0.18,
    });

    for (const zTruck of [0.225, -0.225]) {
      const baseplate = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.02, 0.078), truckMat);
      baseplate.position.set(0, -0.018, zTruck);
      this.boardPivot.add(baseplate);

      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.028, 10), bushingMat);
      bushing.position.set(0, -0.036, zTruck);
      this.boardPivot.add(bushing);

      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.012, 0.225, 12), truckMat);
      hanger.rotation.z = Math.PI / 2;
      hanger.position.set(0, -0.05, zTruck);
      hanger.castShadow = true;
      this.boardPivot.add(hanger);

      for (const xWheel of [-0.11, 0.11]) {
        const wheelGroup = new THREE.Group();
        wheelGroup.position.set(xWheel, -0.05, zTruck);

        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.038, 16), wheelMat);
        tire.rotation.z = Math.PI / 2;
        tire.castShadow = true;
        wheelGroup.add(tire);

        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.041, 12), hubMat);
        hub.rotation.z = Math.PI / 2;
        wheelGroup.add(hub);

        // Bearing bolt cap
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.044, 8), truckMat);
        nut.rotation.z = Math.PI / 2;
        wheelGroup.add(nut);

        this.boardPivot.add(wheelGroup);
        this.wheels.push(wheelGroup);
      }
    }
  }

  _buildSkaterBody(textures) {
    const hoodieMat = new THREE.MeshStandardMaterial({
      map: textures.hoodieFabric,
      roughness: 0.78,
      metalness: 0.02,
    });
    const hoodieSolidOrange = new THREE.MeshStandardMaterial({
      color: 0xf0511c,
      roughness: 0.76,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0x1c222b,
      roughness: 0.72,
    });
    const teeHemMat = new THREE.MeshStandardMaterial({
      color: 0xf6f2e8,
      roughness: 0.82,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      map: textures.jeansFabric,
      roughness: 0.86,
    });
    const pocketMat = new THREE.MeshStandardMaterial({
      color: 0x1e2836,
      roughness: 0.84,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xdca47a,
      roughness: 0.58,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x1f1814,
      roughness: 0.88,
    });
    const sneakerUpperMat = new THREE.MeshStandardMaterial({
      color: 0x171b22,
      roughness: 0.65,
    });
    const sneakerStripeMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      roughness: 0.45,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: 0xf7f3ea,
      roughness: 0.78,
    });
    const gumSoleMat = new THREE.MeshStandardMaterial({
      color: 0xb67b42,
      roughness: 0.85,
    });
    const sockMat = new THREE.MeshStandardMaterial({
      color: 0xf4f0e6,
      roughness: 0.82,
    });
    const capCrownMat = new THREE.MeshStandardMaterial({
      color: 0x161b23,
      roughness: 0.68,
    });
    const capBrimMat = new THREE.MeshStandardMaterial({
      color: 0x00b894,
      roughness: 0.52,
    });
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0xff9f1c,
      roughness: 0.14,
      metalness: 0.78,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x151920,
      roughness: 0.6,
    });

    // Pelvis / Hips container (controls crouch, jump tuck & idle bounce)
    this.hips = new THREE.Group();
    this.hips.position.set(0, 0.8, 0);
    this.bodyPivot.add(this.hips);

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.31), pantsMat);
    pelvis.castShadow = true;
    this.hips.add(pelvis);

    // Belt with metallic buckle detail
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.04, 0.32), cuffMat);
    belt.position.y = 0.068;
    this.hips.add(belt);

    // Helper: Articulated baggy skate leg + crew sock + sculpted low-top vulcanized skate sneaker
    const buildLeg = (zOffset, footYaw) => {
      const hipJoint = new THREE.Group();
      hipJoint.position.set(0, -0.05, zOffset);
      this.hips.add(hipJoint);

      // Baggy upper thigh + cargo pocket
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.26, 8, 12), pantsMat);
      thigh.position.y = -0.175;
      thigh.scale.set(1.06, 1, 1.02);
      thigh.castShadow = true;
      hipJoint.add(thigh);

      const cargoPocket = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.095), pocketMat);
      cargoPocket.position.set(0, -0.19, zOffset > 0 ? 0.072 : -0.072);
      hipJoint.add(cargoPocket);

      const kneeJoint = new THREE.Group();
      kneeJoint.position.y = -0.35;
      hipJoint.add(kneeJoint);

      // Cuffed baggy shin
      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 8, 12), pantsMat);
      calf.position.y = -0.155;
      calf.castShadow = true;
      kneeJoint.add(calf);

      // Rolled cuff rim
      const pantCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.036, 12), pocketMat);
      pantCuff.position.y = -0.285;
      kneeJoint.add(pantCuff);

      // Striped skate crew sock above sneaker
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.046, 0.07, 10), sockMat);
      sock.position.y = -0.325;
      kneeJoint.add(sock);

      const sockStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.014, 10), sneakerStripeMat);
      sockStripe.position.y = -0.315;
      kneeJoint.add(sockStripe);

      // Sculpted Low-Top Skate Sneaker
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0.03, -0.37, 0);
      shoeGroup.rotation.y = footYaw;
      kneeJoint.add(shoeGroup);

      // Main shoe quarter & heel
      const heel = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.072, 0.096), sneakerUpperMat);
      heel.position.set(-0.015, 0.042, 0);
      heel.castShadow = true;
      shoeGroup.add(heel);

      // Rounded suede toe box
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), sneakerUpperMat);
      toe.scale.set(1.32, 0.72, 1.0);
      toe.position.set(0.068, 0.034, 0);
      toe.castShadow = true;
      shoeGroup.add(toe);

      // Side skate stripe accents
      for (const sZ of [-0.049, 0.049]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.006), sneakerStripeMat);
        stripe.position.set(0.01, 0.045, sZ);
        stripe.rotation.z = -0.14;
        shoeGroup.add(stripe);
      }

      // White foxing sole + waffle gum bottom
      const foxing = new THREE.Mesh(new THREE.BoxGeometry(0.225, 0.024, 0.102), soleMat);
      foxing.position.set(0.015, 0.014, 0);
      shoeGroup.add(foxing);

      const waffle = new THREE.Mesh(new THREE.BoxGeometry(0.222, 0.008, 0.098), gumSoleMat);
      waffle.position.set(0.015, 0.002, 0);
      shoeGroup.add(waffle);

      return { hipJoint, kneeJoint, shoeGroup };
    };

    // Authentic skate stance: front foot angled ~22° toward nose, back foot across tail
    this.frontLeg = buildLeg(0.165, -0.35);
    this.backLeg = buildLeg(-0.175, 0.08);

    // Torso: Layered Undershirt Hem + Sculpted Oversized Graphic Hoodie
    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.085, 0);
    this.hips.add(this.torso);

    // Peeking white tee hem under hoodie
    const teeHem = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.178, 0.065, 16), teeHemMat);
    teeHem.scale.set(0.84, 1, 1.08);
    teeHem.position.y = 0.015;
    this.torso.add(teeHem);

    // Main sculpted hoodie torso
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.178, 0.168, 0.44, 18), hoodieMat);
    chest.scale.set(0.84, 1, 1.08);
    chest.position.y = 0.255;
    chest.castShadow = true;
    this.torso.add(chest);

    // Rounded upper shoulder yoke dome
    const shoulderDome = new THREE.Mesh(new THREE.SphereGeometry(0.178, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), cuffMat);
    shoulderDome.scale.set(0.84, 0.58, 1.08);
    shoulderDome.position.y = 0.455;
    shoulderDome.castShadow = true;
    this.torso.add(shoulderDome);

    // Kangaroo front hoodie pocket (on +X chest side)
    const kangaroo = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.125, 0.22), hoodieSolidOrange);
    kangaroo.position.set(0.135, 0.145, 0);
    this.torso.add(kangaroo);

    // Draped hoodie collar / hood resting behind shoulders + twin cream drawstrings
    const hoodCollar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.044, 10, 18), cuffMat);
    hoodCollar.rotation.x = Math.PI / 2;
    hoodCollar.rotation.y = 0.24;
    hoodCollar.position.set(-0.02, 0.51, 0);
    hoodCollar.castShadow = true;
    this.torso.add(hoodCollar);

    for (const dZ of [-0.045, 0.045]) {
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), teeHemMat);
      string.position.set(0.142, 0.41, dZ);
      string.rotation.z = 0.08;
      this.torso.add(string);
    }

    // Sleek Urban Crossbody Tech Sling Pack on back (-X) + diagonal chest strap
    const slingPack = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.16, 8, 12), strapMat);
    slingPack.scale.set(0.65, 1.05, 1.15);
    slingPack.position.set(-0.155, 0.28, -0.01);
    slingPack.rotation.x = 0.22;
    slingPack.castShadow = true;
    this.torso.add(slingPack);

    const packAccent = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.03), capBrimMat);
    packAccent.position.set(-0.2, 0.28, -0.01);
    packAccent.rotation.x = 0.22;
    this.torso.add(packAccent);

    // Neck & Expressive Sculpted Head (facing +Z travel direction!)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.54, 0);
    this.torso.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.09, 12), skinMat);
    neck.position.y = 0.025;
    this.headGroup.add(neck);

    // Sculpted jaw & cranium
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 18, 16), skinMat);
    cranium.scale.set(0.95, 1.06, 1.0);
    cranium.position.y = 0.15;
    cranium.castShadow = true;
    this.headGroup.add(cranium);

    // Subtle nose & ears for expressive side-scroller profile!
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.042, 8), skinMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.14, 0.122);
    this.headGroup.add(nose);

    for (const earX of [-0.112, 0.112]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), skinMat);
      ear.scale.set(0.55, 1.0, 0.85);
      ear.position.set(earX, 0.145, -0.005);
      this.headGroup.add(ear);
    }

    // Layered messy skate hair tufts peeking under the cap
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.114, 14, 10), hairMat);
    hairBack.scale.set(1.02, 0.72, 0.92);
    hairBack.position.set(0, 0.145, -0.032);
    this.headGroup.add(hairBack);

    const hairFringe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.036, 0.055), hairMat);
    hairFringe.position.set(0, 0.215, 0.088);
    hairFringe.rotation.x = 0.22;
    this.headGroup.add(hairFringe);

    // Reflective Sport Skate Shades (wraparound frame + amber-mirrored visor lens)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.048, 0.055), capCrownMat);
    frame.position.set(0, 0.162, 0.095);
    this.headGroup.add(frame);

    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.184, 0.036, 0.018), lensMat);
    lens.position.set(0, 0.162, 0.118);
    this.headGroup.add(lens);

    // Stylish Backwards Street Snapback Cap with contrast teal flat brim + top button
    const capCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.129, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      capCrownMat
    );
    capCrown.position.y = 0.172;
    capCrown.rotation.x = -0.08;
    capCrown.castShadow = true;
    this.headGroup.add(capCrown);

    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), capBrimMat);
    capButton.position.set(0, 0.302, -0.01);
    this.headGroup.add(capButton);

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.014, 16, 1, false, 0, Math.PI), capBrimMat);
    brim.rotation.y = Math.PI / 2;
    brim.position.set(0, 0.18, -0.105);
    brim.rotation.x = 0.15;
    brim.castShadow = true;
    this.headGroup.add(brim);

    // Articulated Hoodie Arms + Ribbed Cuffs + Hands
    const buildArm = (zOffset) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0, 0.445, zOffset);
      this.torso.add(shoulder);

      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), cuffMat);
      shoulder.add(shoulderCap);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.21, 8, 10), hoodieSolidOrange);
      upperArm.position.y = -0.125;
      upperArm.castShadow = true;
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.y = -0.255;
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.19, 8, 10), hoodieSolidOrange);
      forearm.position.y = -0.11;
      forearm.castShadow = true;
      elbow.add(forearm);

      const wristCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.042, 10), cuffMat);
      wristCuff.position.y = -0.215;
      elbow.add(wristCuff);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), skinMat);
      hand.scale.set(0.85, 1.15, 0.95);
      hand.position.y = -0.265;
      hand.castShadow = true;
      elbow.add(hand);

      return { shoulder, elbow };
    };

    this.frontArm = buildArm(0.22);
    this.backArm = buildArm(-0.22);
  }

  /**
   * Updates the 3D skater rig, board physics angles, stance, and VFX particles each frame.
   */
  updateFromPhysics(state, dt) {
    this._idleTime += dt;

    // 1. Position & primary heading
    this.root.position.set(state.x, state.y, state.z);
    this.root.rotation.y = state.yaw;

    // Smoothly apply Regular (frontside toward +Z in side-scroller) vs Goofy stance mirror
    const targetStance = state.stance === 'goofy' ? 1 : -1;
    this._stanceSign += (targetStance - this._stanceSign) * Math.min(1, dt * 14);
    this.stanceGroup.scale.x = Math.abs(this._stanceSign) < 0.05 ? 0.05 * targetStance : this._stanceSign;

    // 2. Smoothly align slopeGroup to ramp surface normal (or upright in air)
    const targetUp = state.grounded
      ? new THREE.Vector3(state.normalX, state.normalY, state.normalZ).normalize()
      : new THREE.Vector3(0, 1, 0);

    const localTargetUp = targetUp.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -state.yaw);
    const blend = 1 - Math.exp(-15 * dt);
    this._smoothedUp.lerp(localTargetUp, blend).normalize();

    const alignQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), this._smoothedUp);
    this.slopeGroup.quaternion.copy(alignQuat);

    // 3. Full-body air pitch / frontflip / backflip + powerslide whip yaw
    const powerslideYaw = state.powersliding ? (state.steer >= 0 ? 1.12 : -1.12) : 0;
    const airBodyPitch = state.grounded ? 0 : state.airPitch + state.bodyFlipAngle;
    this.airFrame.rotation.set(airBodyPitch, powerslideYaw, 0);

    // Landing impact knee absorption spring
    if (this._wasAirborne && state.grounded) {
      this._landingCompression = Math.min(1, Math.abs(state.lastImpactVy) / 6.0);
      this.particles.emitBurst(state.x, state.y + 0.06, state.z, 10, 'dust');
    }
    this._wasAirborne = !state.grounded;
    this._landingCompression = Math.max(0, this._landingCompression - dt * 4.0);

    // 4. Spin skateboard wheels proportionally to travel speed
    if (state.grounded && !state.grinding) {
      this._wheelAngle += (state.speed / 0.038) * dt;
    } else {
      this._wheelAngle += state.speed * 3.8 * dt;
    }
    for (const w of this.wheels) {
      w.rotation.x = this._wheelAngle;
    }

    // 5. Board trick angles (Kickflip, Heelflip, Treflip, Shuvit, Manual / Nose Manual, Bail kickout)
    const carveTilt = state.grounded && !state.grinding ? state.steer * 0.24 * Math.min(1, state.speed / 4) : 0;
    const manualPitch = state.manual === 'nose' ? 0.26 : state.manual ? -0.28 : 0;
    const grindYaw =
      state.grinding && (state.grindStyle === 'Boardslide' || state.grindStyle === 'Lipslide')
        ? Math.PI / 2
        : state.grinding && state.grindStyle === 'Smith Grind'
          ? 0.35
          : 0;
    const grindPitch =
      state.grinding && state.grindStyle === '5-0 Grind'
        ? -0.24
        : state.grinding && state.grindStyle === 'Nosegrind'
          ? 0.24
          : 0;

    if (state.bailed) {
      const bt = state.bailTimer;
      this.boardPivot.position.set(Math.sin(bt * 4) * 0.45, 0.088 + Math.max(0, Math.sin(bt * 6) * 0.42), bt * 1.4);
      this.boardPivot.rotation.set(bt * 8, bt * 5, bt * 10);
    } else {
      this.boardPivot.position.set(0, 0.088, 0);
      this.boardPivot.rotation.set(
        state.boardPitch + manualPitch + grindPitch,
        state.boardYaw + grindYaw,
        state.boardRoll + carveTilt
      );
    }

    // 6. Expressive Skater Pose Animation
    const idleBounce = state.grounded && state.speed < 0.4 && !state.bailed ? Math.sin(this._idleTime * 3.2) * 0.018 : 0;
    const airTuck = !state.grounded ? Math.min(0.65, state.airTime * 1.8) : 0;
    const crouch = Math.min(
      1,
      state.ollieCharge * 0.92 +
        this._landingCompression * 0.72 +
        (state.grabbing ? 0.78 : 0) +
        (state.crouching ? 0.55 : 0) +
        (state.powersliding ? 0.48 : 0) +
        airTuck * 0.42
    );

    const hipDrop = crouch * 0.26 + (state.bailed ? 0.48 : 0) - idleBounce;
    this.hips.position.y = 0.8 - hipDrop + (state.grounded ? 0 : 0.1);
    this.hips.position.x = state.powersliding ? -0.12 : 0;

    // Knee bends follow hip drop cleanly
    const bend = 0.16 + crouch * 0.98;
    this.frontLeg.hipJoint.rotation.z = -bend * 0.56;
    this.frontLeg.kneeJoint.rotation.z = bend * 1.12;

    // Back-foot realistic pushing stride on flat concrete
    const isPushing = state.grounded && !state.grinding && !state.powersliding && state.pushing && state.speed < 9.5;
    if (isPushing) {
      this._pushPhase += dt * (6.8 + state.speed * 0.35);
      const swing = Math.sin(this._pushPhase);
      this.backLeg.hipJoint.rotation.x = swing * 0.62;
      this.backLeg.hipJoint.rotation.z = -0.18 + Math.max(0, -swing) * 0.24;
      this.backLeg.kneeJoint.rotation.x = Math.max(0, -swing) * 0.58;
      this.backLeg.kneeJoint.rotation.z = 0.28;
    } else {
      this.backLeg.hipJoint.rotation.x *= 0.8;
      this.backLeg.kneeJoint.rotation.x *= 0.8;
      this.backLeg.hipJoint.rotation.z = -bend * 0.56;
      this.backLeg.kneeJoint.rotation.z = bend * 1.12;
    }

    // Torso lean into carve / powerslide / manual / balance wobble
    const carveLean = state.grounded ? state.steer * 0.28 * this._stanceSign : 0;
    const slideLean = state.powersliding ? -0.42 : 0;
    this.torso.rotation.z = -crouch * 0.36 + carveLean + slideLean + (state.bailed ? 0.95 : 0);
    this.torso.rotation.x = state.grinding || state.manual ? state.balanceMeter * 0.32 : 0;
    this.torso.rotation.y = state.grabbing ? 0.42 : -state.steer * 0.22;

    // Head looks into upcoming turn or landing spot
    this.headGroup.rotation.y = -state.steer * 0.36 * this._stanceSign;
    this.headGroup.rotation.x = state.grounded ? 0.04 : state.vy < 0 ? 0.18 : -0.14;

    // Expressive Arm Poses
    if (state.grabbing) {
      // Indy / Tail grab reaching right down onto the maple deck!
      const isTailGrab = state.grabStyle === 'Tail Grab';
      if (isTailGrab) {
        this.backArm.shoulder.rotation.z = -0.82;
        this.backArm.shoulder.rotation.x = -0.25;
        this.backArm.elbow.rotation.z = -0.4;
        this.frontArm.shoulder.rotation.z = 0.65;
        this.frontArm.shoulder.rotation.x = 0.95;
      } else {
        this.frontArm.shoulder.rotation.z = -0.88;
        this.frontArm.shoulder.rotation.x = 0.22;
        this.frontArm.elbow.rotation.z = -0.45;
        this.backArm.shoulder.rotation.z = 0.68;
        this.backArm.shoulder.rotation.x = -0.95;
        this.backArm.elbow.rotation.x = -0.35;
      }
    } else if (state.grinding || state.manual) {
      // Wide tightrope balance arms responding to live balanceMeter!
      const wob = state.balanceMeter * 0.65;
      this.frontArm.shoulder.rotation.x = 1.28 + wob;
      this.frontArm.shoulder.rotation.z = 0.18;
      this.frontArm.elbow.rotation.x = 0.22;

      this.backArm.shoulder.rotation.x = -1.28 + wob;
      this.backArm.shoulder.rotation.z = 0.18;
      this.backArm.elbow.rotation.x = -0.22;
    } else if (state.powersliding) {
      // Low stylish powerslide counter-balance pose
      this.frontArm.shoulder.rotation.x = 0.95;
      this.frontArm.shoulder.rotation.z = -0.4;
      this.backArm.shoulder.rotation.x = -1.15;
      this.backArm.shoulder.rotation.z = -0.55;
    } else if (state.bailed) {
      this.frontArm.shoulder.rotation.x = 1.9;
      this.backArm.shoulder.rotation.x = -1.9;
    } else {
      const airLift = state.grounded ? 0 : 0.78;
      const pushArm = isPushing ? Math.sin(this._pushPhase) * 0.48 : 0;
      this.frontArm.shoulder.rotation.x = 0.28 + airLift - pushArm * 0.5 + state.steer * 0.22;
      this.frontArm.shoulder.rotation.z = -0.14 - crouch * 0.24;
      this.frontArm.elbow.rotation.z = -0.36;
      this.frontArm.elbow.rotation.x = 0.18;

      this.backArm.shoulder.rotation.x = -0.34 - airLift + pushArm;
      this.backArm.shoulder.rotation.z = -0.12 - crouch * 0.22;
      this.backArm.elbow.rotation.z = -0.32;
      this.backArm.elbow.rotation.x = -0.18;
    }

    // 7. Dynamic VFX Emissions
    if (state.grinding && Math.random() < 0.92) {
      this.particles.emitBurst(state.x, state.y + 0.04, state.z, 3, 'spark');
    }
    if (state.powersliding && state.speed > 2.2 && Math.random() < 0.85) {
      this.particles.emitBurst(state.x, state.y + 0.04, state.z, 2, 'smoke');
    }
    if (state.flowLevel >= 2 && state.speed > 9.5 && Math.random() < 0.55) {
      this.particles.emitBurst(state.x, state.y + 0.4, state.z, 1, 'flow');
    }

    this.particles.update(dt);
  }

  emitGoldenBurst(x, y, z) {
    this.particles.emitBurst(x, y + 0.3, z, 16, 'gold');
  }
}

/**
 * Pooled multi-effect particle emitter for metallic grind sparks, powerslide smoke,
 * landing dust puffs, flow trail streaks, and golden star/perfect-landing bursts.
 */
class SkaterParticleSystem {
  constructor(maxCount = 140) {
    this.group = new THREE.Group();
    this.group.name = 'skater-particles';
    this.pool = [];

    const geo = new THREE.BoxGeometry(0.046, 0.046, 0.09);
    this.mats = {
      spark: new THREE.MeshBasicMaterial({ color: 0xffb703 }),
      gold: new THREE.MeshBasicMaterial({ color: 0x00d9a5 }),
      flow: new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.72 }),
      dust: new THREE.MeshBasicMaterial({ color: 0xe6dfd3, transparent: true, opacity: 0.62 }),
      smoke: new THREE.MeshBasicMaterial({ color: 0xf4f1ea, transparent: true, opacity: 0.52 }),
    };

    for (let i = 0; i < maxCount; i++) {
      const mesh = new THREE.Mesh(geo, this.mats.spark);
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({
        mesh,
        active: false,
        life: 0,
        maxLife: 0.4,
        vx: 0,
        vy: 0,
        vz: 0,
        gravityScale: 1,
        baseScale: 1,
      });
    }
    this._cursor = 0;
  }

  emitBurst(x, y, z, count, kind = 'spark') {
    const mat = this.mats[kind] || this.mats.spark;
    for (let i = 0; i < count; i++) {
      const p = this.pool[this._cursor];
      this._cursor = (this._cursor + 1) % this.pool.length;
      p.active = true;
      p.life = 0;
      p.mesh.material = mat;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.2, y, z + (Math.random() - 0.5) * 0.2);

      const angle = Math.random() * Math.PI * 2;
      if (kind === 'smoke') {
        p.maxLife = 0.45 + Math.random() * 0.25;
        p.vx = Math.cos(angle) * (0.6 + Math.random() * 0.9);
        p.vy = 0.8 + Math.random() * 1.1;
        p.vz = Math.sin(angle) * (0.6 + Math.random() * 0.9);
        p.gravityScale = -0.15;
        p.baseScale = 1.9;
      } else if (kind === 'gold') {
        p.maxLife = 0.45 + Math.random() * 0.25;
        const spd = 2.6 + Math.random() * 2.8;
        p.vx = Math.cos(angle) * spd;
        p.vy = 2.2 + Math.random() * 2.8;
        p.vz = Math.sin(angle) * spd;
        p.gravityScale = 0.75;
        p.baseScale = 1.25;
      } else if (kind === 'flow') {
        p.maxLife = 0.25;
        p.vx = (Math.random() - 0.5) * 0.6;
        p.vy = 0.2;
        p.vz = (Math.random() - 0.5) * 0.6;
        p.gravityScale = 0;
        p.baseScale = 0.9;
      } else {
        p.maxLife = kind === 'spark' ? 0.24 + Math.random() * 0.22 : 0.35 + Math.random() * 0.2;
        const spd = kind === 'spark' ? 2.5 + Math.random() * 2.8 : 0.9 + Math.random() * 1.3;
        p.vx = Math.cos(angle) * spd;
        p.vy = kind === 'spark' ? 1.6 + Math.random() * 2.5 : 0.7 + Math.random() * 1.2;
        p.vz = Math.sin(angle) * spd;
        p.gravityScale = 1;
        p.baseScale = kind === 'spark' ? 0.82 : 1.35;
      }

      p.mesh.scale.setScalar(p.baseScale);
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
      p.vy -= 9.8 * p.gravityScale * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.02, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 6;
      p.mesh.rotation.y += dt * 5;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(p.baseScale * fade);
    }
  }
}
