import { sampleParkSurface, findNearestRail, evaluateRailAt } from '../scene/rampMath.js';

const GRAVITY = 15.8;
const ARENA_HALF_X = 13.4;
const ARENA_HALF_Z = 11.1;

/**
 * Rich Dual-Mode Skateboarding Physics & Trick Combo Engine.
 * Supports BOTH:
 * 1) `freeroam` — Full 360° Mixed Reality Skatepark with modular ramps
 * 2) `sidescroller` — Endless 3D Side-Scroller along +X with urban gaps, pump hills,
 *    sky rails, pitch-matched Perfect Landings, Backflips/Frontflips, and collectible stars
 *
 * Enhanced physics features:
 * - Analog push/sprint + LT powerslides with smoke & rapid carve braking
 * - Transition pumping for speed & Flow Heat (1x -> 2x -> 3x Max Flow)
 * - Right-Stick Flick-It tricks + face buttons (Kickflip, Heelflip, 360 Shuvit, Treflip, Impossible)
 * - Full-body air pitch + Backflip / Frontflip + slope-matched "Perfect Landing!" boost
 * - Interactive Grind & Manual / Nose Manual balance meter (`balanceMeter` in [-1, 1])
 * - Landing Reverts & Regular/Goofy Switch Stance bonus!
 */
export class SkatePhysics {
  constructor() {
    this.gameMode = 'freeroam'; // 'freeroam' | 'sidescroller'
    this.state = this._createInitialState();
    this.listeners = new Set();
    this._prevJumpHeld = false;
    this._grindCooldown = 0;
    this._railState = null;
    this._landRevertWindow = 0;
    this._perfectBannerCooldown = 0;
  }

  _createInitialState() {
    return {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.PI / 2,
      speed: 0,
      steer: 0,
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      surface: 'ground',

      stance: 'regular', // 'regular' | 'goofy'
      grounded: true,
      pushing: false,
      crouching: false,
      powersliding: false,
      manual: false, // false | 'tail' | 'nose'
      grabbing: false,
      grabStyle: '',
      grinding: false,
      grindStyle: '',
      balanceMeter: 0, // [-1 .. +1] interactive rail & manual balance gauge
      bailed: false,
      bailTimer: 0,

      ollieCharge: 0,
      airTime: 0,
      airSpinAccum: 0,
      airPitch: 0, // user nose/tail tilt in air
      bodyFlipAngle: 0, // cumulative frontflip/backflip full-body rotation
      bodyFlipAccum: 0,
      lastImpactVy: 0,

      // Flow Heat system (clean tricks/pumps/landings boost max speed & pop!)
      flowMeter: 0, // [0 .. 1]
      flowLevel: 1, // 1 | 2 | 3

      // Independent board trick animation angles
      boardPitch: 0,
      boardRoll: 0,
      boardYaw: 0,
      activeFlip: null,

      // Scoring, combo & Endless Side-Scroller stats
      score: 0,
      bestScore: 0,
      distance: 0,
      bestDistance: 0,
      starsCollected: 0,
      comboPoints: 0,
      comboMultiplier: 0,
      comboTricks: [],
      lastBanked: null,
      endlessRunOver: false,
      lastEvent: null,
    };
  }

  onEvent(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(type, payload = {}) {
    this.state.lastEvent = { type, ...payload };
    for (const fn of this.listeners) fn(type, payload);
  }

  setGameMode(mode) {
    this.gameMode = mode === 'sidescroller' ? 'sidescroller' : 'freeroam';
  }

  toggleStance() {
    this.state.stance = this.state.stance === 'regular' ? 'goofy' : 'regular';
    this._emit('stance', { stance: this.state.stance });
    return this.state.stance;
  }

  reset({ x = -5.6, z = 0, yaw = Math.PI / 2, keepScore = true } = {}) {
    const prevScore = this.state.score;
    const prevBest = this.state.bestScore;
    const prevBestDist = this.state.bestDistance;
    const prevStance = this.state.stance;
    this.state = this._createInitialState();
    this.state.x = x;
    this.state.z = z;
    this.state.yaw = yaw;
    this.state.stance = prevStance;
    this.state.bestScore = prevBest;
    this.state.bestDistance = prevBestDist;
    if (keepScore) {
      this.state.score = prevScore;
    }
    if (this.gameMode === 'sidescroller') {
      this.state.yaw = Math.PI / 2;
      this.state.vx = 5.4; // smooth rolling start in endless side-scroller
      this.state.speed = 5.4;
    }
    this._prevJumpHeld = false;
    this._grindCooldown = 0;
    this._landRevertWindow = 0;
    this._railState = null;
  }

  setPersistedRecords({ bestScore = 0, bestDistance = 0 }) {
    this.state.bestScore = Math.max(this.state.bestScore, Number(bestScore) || 0);
    this.state.bestDistance = Math.max(this.state.bestDistance, Number(bestDistance) || 0);
  }

  addStarBonus(count = 1) {
    const s = this.state;
    s.starsCollected += count;
    const pts = count * 150 * s.flowLevel;
    s.score += pts;
    if (s.score > s.bestScore) s.bestScore = s.score;
    this._boostFlow(0.18 * count);
    this._emit('star', { count, points: pts });
  }

  /**
   * Advance physics by `dt`.
   * Pass either `{ ramps, rails }` (Free-Roam MR Park) or `{ surfaceSampler, rails }` (Endless Side-Scroller).
   */
  step(dt, input, rampsOrWorld, railsArg = null) {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    const s = this.state;

    // Support both legacy `(dt, input, ramps, rails)` signature and new world descriptor
    const isArrayRamps = Array.isArray(rampsOrWorld);
    const sampleSurf = isArrayRamps
      ? (x, z) => sampleParkSurface(rampsOrWorld, x, z)
      : (x, z) => rampsOrWorld.sampleSurface(x, z);
    const rails = isArrayRamps ? railsArg || [] : rampsOrWorld.rails || [];

    if (this._grindCooldown > 0) this._grindCooldown -= clampedDt;
    if (this._landRevertWindow > 0) this._landRevertWindow -= clampedDt;
    if (this._perfectBannerCooldown > 0) this._perfectBannerCooldown -= clampedDt;

    if (input.stanceTogglePressed) {
      this.toggleStance();
    }

    // Gentle Flow Heat decay over time so active lines stay exciting
    s.flowMeter = Math.max(0, s.flowMeter - clampedDt * 0.032);
    s.flowLevel = s.flowMeter >= 0.72 ? 3 : s.flowMeter >= 0.34 ? 2 : 1;

    s.steer = input.steer ?? 0;
    s.crouching = Boolean(input.crouchHeld);

    // 1. Bail / Recovery state
    if (s.bailed) {
      s.bailTimer += clampedDt;
      s.vx *= Math.exp(-4.5 * clampedDt);
      s.vz *= Math.exp(-4.5 * clampedDt);
      s.x += s.vx * clampedDt;
      s.z += s.vz * clampedDt;
      const surf = sampleSurf(s.x, s.z);
      if (!surf.isPit) {
        s.y = surf.y;
        s.normalX = surf.nx;
        s.normalY = surf.ny;
        s.normalZ = surf.nz;
      }
      s.speed = Math.hypot(s.vx, s.vz);

      // In Endless Side-Scroller, allow instant restart on Jump/Start or auto-recover after 1.1s
      if (s.bailTimer >= 1.05 || (this.gameMode === 'sidescroller' && s.bailTimer > 0.35 && input.jumpPressed)) {
        if (this.gameMode === 'sidescroller' && s.endlessRunOver) {
          // Caller restarts endless course cleanly via 'endlessRestart' event
          this._emit('endlessRestartRequest', {});
        } else {
          s.bailed = false;
          s.bailTimer = 0;
          s.boardPitch = 0;
          s.boardRoll = 0;
          s.boardYaw = 0;
          s.airPitch = 0;
          s.bodyFlipAngle = 0;
          s.activeFlip = null;
          s.grounded = true;
        }
      }
      this._prevJumpHeld = Boolean(input.jumpHeld);
      return s;
    }

    // 2. Active Rail / Coping Grinding
    if (s.grinding && this._railState) {
      this._stepGrinding(clampedDt, input);
      this._updateEndlessMetrics();
      this._prevJumpHeld = Boolean(input.jumpHeld);
      return s;
    }

    // 3. Grounded vs Airborne
    if (s.grounded) {
      this._stepGrounded(clampedDt, input, sampleSurf);
    } else {
      this._stepAirborne(clampedDt, input, sampleSurf, rails);
    }

    // 4. Mode-specific spatial bounds
    if (this.gameMode === 'freeroam') {
      this._applyArenaBounds();
    } else {
      // Side-scroller stays locked on the scenic 3D track centerline z = 0
      s.z *= Math.exp(-12 * clampedDt);
      s.vz = 0;
      s.yaw = Math.PI / 2;
      this._updateEndlessMetrics();
    }

    s.speed = Math.hypot(s.vx, s.vz);
    this._prevJumpHeld = Boolean(input.jumpHeld);
    return s;
  }

  _updateEndlessMetrics() {
    if (this.gameMode !== 'sidescroller') return;
    const s = this.state;
    const dist = Math.max(0, Math.floor(s.x));
    if (dist > s.distance) s.distance = dist;
    if (s.distance > s.bestDistance) s.bestDistance = s.distance;
  }

  _boostFlow(amount) {
    const s = this.state;
    s.flowMeter = Math.min(1, s.flowMeter + amount);
    s.flowLevel = s.flowMeter >= 0.72 ? 3 : s.flowMeter >= 0.34 ? 2 : 1;
  }

  _stepGrounded(dt, input, sampleSurf) {
    const s = this.state;
    const isSide = this.gameMode === 'sidescroller';
    const steer = input.steer ?? 0;
    const brakeAxis = input.brake ?? 0;
    const flowBonusSpeed = (s.flowLevel - 1) * 1.45;

    const surf = sampleSurf(s.x, s.z);
    s.normalX = surf.nx;
    s.normalY = surf.ny;
    s.normalZ = surf.nz;
    s.surface = surf.surface;

    // 1. Heading & Steering
    if (isSide) {
      s.yaw = Math.PI / 2;
    } else {
      const speedMag = Math.hypot(s.vx, s.vz);
      const turnRate = speedMag < 0.8 ? 2.8 : 2.5 - Math.min(0.65, speedMag * 0.042);
      s.yaw -= steer * turnRate * dt;
    }

    const fwdX = Math.sin(s.yaw);
    const fwdZ = Math.cos(s.yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    let forwardVel = s.vx * fwdX + s.vz * fwdZ;
    let lateralVel = isSide ? 0 : s.vx * rightX + s.vz * rightZ;
    lateralVel *= Math.exp(-11.5 * dt);

    // 2. Landing Revert (tap B right after landing to whip a stylish 180 revert & keep flow!)
    if (!isSide && this._landRevertWindow > 0 && input.shuvitPressed && Math.abs(forwardVel) > 2.2) {
      s.yaw += Math.PI;
      this.toggleStance();
      this._addTrick('Revert', 160);
      this._boostFlow(0.14);
      this._landRevertWindow = 0;
      this._emit('powerslide', { intensity: 0.7 });
    }

    // 3. Acceleration, Side-Scroller Auto-Cruise, & Analog Powerslides
    let throttle = input.throttle ?? 0;
    if (isSide) {
      // In Endless Side-Scroller: LS-Right / D / RT accelerates, LS-Left / A / LT brakes/powerslides!
      const sideAccel = Math.max(throttle, Math.max(0, steer));
      const sideBrake = Math.max(brakeAxis, Math.max(0, -steer));
      throttle = sideAccel - sideBrake;
    }

    const wantPowerslide =
      (brakeAxis > 0.45 || (isSide && throttle < -0.45) || (!isSide && throttle < -0.35 && Math.abs(steer) > 0.35)) &&
      forwardVel > 3.2;

    s.powersliding = wantPowerslide;

    const maxSpeed = (s.crouching ? 13.8 : 11.4) + flowBonusSpeed;
    const minSideCruise = 6.2 + (s.flowLevel - 1) * 0.9;
    const accelRate = s.crouching ? 11.2 : 8.8;

    if (s.powersliding) {
      forwardVel = Math.max(isSide ? 3.4 : 0, forwardVel - 13.8 * dt);
      s.pushing = false;
      this._emit('powerslide', { intensity: Math.min(1, forwardVel / 9) });
    } else if (throttle > 0.08) {
      s.pushing = forwardVel >= -0.2;
      if (forwardVel < maxSpeed) {
        forwardVel = Math.min(maxSpeed, forwardVel + throttle * accelRate * dt);
      }
    } else if (throttle < -0.1) {
      s.pushing = false;
      if (isSide) {
        forwardVel = Math.max(3.6, forwardVel + throttle * 11.0 * dt);
      } else if (forwardVel > 0.4) {
        forwardVel = Math.max(0, forwardVel + throttle * 12.5 * dt);
      } else {
        forwardVel = Math.max(-3.8, forwardVel + throttle * 5.2 * dt);
      }
    } else {
      s.pushing = isSide && forwardVel < minSideCruise;
      if (isSide) {
        // Gentle auto-flow cruise toward cruising pace so side-scroller always feels dynamic
        if (forwardVel < minSideCruise) {
          forwardVel = Math.min(minSideCruise, forwardVel + 4.8 * dt);
        } else {
          forwardVel *= Math.exp(-0.22 * dt);
        }
      } else {
        forwardVel *= Math.exp(-0.52 * dt);
        if (Math.abs(forwardVel) < 0.05) forwardVel = 0;
      }
    }

    // 4. Slope Gravity & Transition Pumping!
    const slopeDot = surf.nx * fwdX + surf.nz * fwdZ;
    const isPumpingDownhill = s.crouching && slopeDot > 0.05;
    const pumpBoost = isPumpingDownhill ? 1.65 : 1.0;
    forwardVel += GRAVITY * slopeDot * pumpBoost * dt;
    if (isPumpingDownhill) {
      this._boostFlow(0.28 * dt);
    }

    // Reverse smoothly down steep vert transitions in Free-Roam
    if (!isSide && forwardVel < -1.1 && Math.abs(slopeDot) > 0.18) {
      s.yaw += Math.PI;
      forwardVel = -forwardVel;
    }

    // Reconstruct velocity
    const newFwdX = Math.sin(s.yaw);
    const newFwdZ = Math.cos(s.yaw);
    s.vx = newFwdX * forwardVel + -newFwdZ * lateralVel;
    s.vz = isSide ? 0 : newFwdZ * forwardVel + newFwdX * lateralVel;

    // 5. Advance & Sample Next Surface
    const prevY = s.y;
    const nextX = s.x + s.vx * dt;
    const nextZ = isSide ? 0 : s.z + s.vz * dt;
    const nextSurf = sampleSurf(nextX, nextZ);
    const impliedVy = (nextSurf.y - prevY) / dt;

    // 6. Interactive Manual & Nose Manual (keeps combos chained between ramps!)
    const rsY = input.rightStickY ?? 0;
    const manualRequested = Boolean(input.manualHeld) || Math.abs(rsY) > 0.55;
    if (manualRequested && Math.abs(forwardVel) > 1.8 && nextSurf.ny > 0.9 && !s.powersliding) {
      const nextManual = rsY > 0.55 ? 'nose' : 'tail';
      if (!s.manual) {
        s.balanceMeter = (Math.random() - 0.5) * 0.18;
        this._addTrick(nextManual === 'nose' ? 'Nose Manual' : 'Manual', 130);
      }
      s.manual = nextManual;
      // Interactive balance drift + stick counter-steer!
      const drift = (s.balanceMeter >= 0 ? 1 : -1) * (0.28 + Math.abs(s.balanceMeter) * 0.65);
      const control = isSide ? (input.rightStickX || steer) * 1.55 : steer * 1.3;
      s.balanceMeter += (drift - control) * dt;
      s.comboPoints += 110 * dt;

      if (Math.abs(s.balanceMeter) > 1.05) {
        // Tipped manual out — drops cleanly back onto 4 wheels and banks or bails if extreme
        s.manual = false;
        s.balanceMeter = 0;
        this._bankCombo();
      }
    } else {
      s.manual = false;
      s.balanceMeter *= Math.exp(-8 * dt);
      if (s.comboTricks.length > 0 && s.airTime === 0) {
        this._bankCombo();
      }
    }

    // 7. Transition Launch / Gap Takeoff / Rooftop Drop!
    const heightDrop = prevY - nextSurf.y;
    const launchedOffRamp =
      nextSurf.isPit ||
      heightDrop > 0.22 ||
      ((surf.isLip || surf.ny < 0.88) && s.vy > 2.0 && nextSurf.isDeck && Math.abs(forwardVel) > 4.6);

    if (launchedOffRamp) {
      s.x = nextX;
      s.z = nextZ;
      const slopeTan = Math.sqrt(Math.max(0, 1 - surf.ny * surf.ny));
      const tangentVy = Math.max(s.vy, Math.abs(forwardVel) * slopeTan);
      if (nextSurf.isPit && surf.ny > 0.96) {
        // Rolled off a flat rooftop edge into a drop — gentle upward hop or drop arc
        s.vy = Math.max(1.2, s.vy);
      } else {
        s.vy = Math.max(4.6, Math.min(11.8, tangentVy * 1.15));
      }
      s.y = prevY + s.vy * dt;
      s.grounded = false;
      s.manual = false;
      s.powersliding = false;
      s.airTime = 0.01;
      s.airSpinAccum = 0;
      s.airPitch = -Math.min(0.45, slopeTan * 0.65);
      s.bodyFlipAngle = 0;
      s.bodyFlipAccum = 0;
      s.ollieCharge = 0;

      if (!isSide && (surf.rampType === 'halfpipe' || surf.rampType === 'quarterpipe') && surf.ny < 0.55) {
        s.vx *= 0.25;
        s.vz *= 0.25;
      }

      this._addTrick(isSide ? 'Big Air' : surf.rampType === 'kicker' ? 'Big Air Launch' : 'Vert Air', 180);
      this._emit('launch', { vy: s.vy, rampType: surf.rampType });
      return;
    }

    // Snap cleanly to ramp/ground surface
    s.x = nextX;
    s.z = nextZ;
    s.y = nextSurf.y;
    s.vy = Math.max(-10, Math.min(13, impliedVy));
    s.normalX = nextSurf.nx;
    s.normalY = nextSurf.ny;
    s.normalZ = nextSurf.nz;
    s.surface = nextSurf.surface;

    s.boardPitch *= Math.exp(-14 * dt);
    s.boardRoll *= Math.exp(-14 * dt);
    s.boardYaw *= Math.exp(-14 * dt);
    s.airPitch *= Math.exp(-14 * dt);
    s.bodyFlipAngle = 0;

    // 8. Ollie Charge & Snappy Pop!
    const jumpHeld = Boolean(input.jumpHeld);
    if (jumpHeld) {
      s.ollieCharge = Math.min(1, s.ollieCharge + dt * 2.8);
    }
    const releasedJump = this._prevJumpHeld && !jumpHeld;
    const instantPop = Boolean(input.jumpPressed) && !jumpHeld;

    if (releasedJump || instantPop) {
      const flowPopBonus = (s.flowLevel - 1) * 0.42;
      const popStrength = 6.1 + s.ollieCharge * 2.7 + flowPopBonus;
      s.vy = Math.max(s.vy * 0.65, 0) + popStrength;
      s.y += 0.08;
      s.grounded = false;
      s.manual = false;
      s.powersliding = false;
      s.airTime = 0.01;
      s.airSpinAccum = 0;
      s.airPitch = -0.25;
      s.bodyFlipAngle = 0;
      s.bodyFlipAccum = 0;
      s.boardPitch = -0.45;
      s.ollieCharge = 0;
      this._addTrick(s.ollieCharge > 0.7 ? 'Boned Ollie' : 'Ollie', 110);
      this._emit('ollie', { power: popStrength });
    }
  }

  _stepAirborne(dt, input, sampleSurf, rails) {
    const s = this.state;
    const isSide = this.gameMode === 'sidescroller';
    s.airTime += dt;
    s.pushing = false;
    s.manual = false;
    s.powersliding = false;

    const steer = input.steer ?? 0;

    // 1. Mid-air Rotation (Free-Roam 360 Spins) OR Air Pitch & Backflip/Frontflip (Side-Scroller!)
    if (isSide) {
      if (Math.abs(steer) > 0.14) {
        // Tilt nose/tail to match landing ramps — hold through full 360° on big jumps for Backflip / Frontflip!
        const pitchRate = 4.6;
        const delta = steer * pitchRate * dt;
        s.airPitch += delta;
        s.bodyFlipAccum += Math.abs(delta);

        // Award completed Backflip / Frontflip every full revolution!
        if (s.bodyFlipAccum >= Math.PI * 1.78) {
          const flipName = steer < 0 ? 'Backflip' : 'Frontflip';
          this._addTrick(flipName, 650);
          this._boostFlow(0.28);
          s.bodyFlipAccum -= Math.PI * 2;
          s.airPitch = s.airPitch % (Math.PI * 2);
          this._emit('flip', { trick: flipName });
        }
      } else {
        // Gentle natural leveling toward neutral when stick released
        s.airPitch *= Math.exp(-1.6 * dt);
      }

      // Slight air horizontal speed nudge for nailing rails & gaps
      const airNudge = (input.throttle ?? 0) - (input.brake ?? 0);
      s.vx = Math.max(4.0, Math.min(17.5, s.vx + airNudge * 2.2 * dt));
    } else {
      if (Math.abs(steer) > 0.08) {
        const spinDelta = -steer * 5.6 * dt;
        s.yaw += spinDelta;
        s.airSpinAccum += Math.abs(spinDelta);
      }
      const fwdX = Math.sin(s.yaw);
      const fwdZ = Math.cos(s.yaw);
      if (Math.abs(input.throttle ?? 0) > 0.1) {
        s.vx += fwdX * input.throttle * 2.2 * dt;
        s.vz += fwdZ * input.throttle * 2.2 * dt;
      }
    }

    // 2. Trigger Flip Tricks (Face Buttons OR Right-Stick Flick-It!)
    if (!s.activeFlip) {
      if (input.treflipPressed) {
        s.activeFlip = { type: '360 Treflip', progress: 0, duration: 0.48, axis: 'treflip', dir: 1, points: 480 };
        this._emit('flip', { trick: '360 Treflip' });
      } else if (input.impossiblePressed) {
        s.activeFlip = { type: 'Impossible', progress: 0, duration: 0.46, axis: 'pitch', dir: -1, points: 450 };
        this._emit('flip', { trick: 'Impossible' });
      } else if (input.kickflipPressed) {
        s.activeFlip = { type: 'Kickflip', progress: 0, duration: 0.4, axis: 'roll', dir: 1, points: 250 };
        this._emit('flip', { trick: 'Kickflip' });
      } else if (input.heelflipPressed) {
        s.activeFlip = { type: 'Heelflip', progress: 0, duration: 0.42, axis: 'roll', dir: -1, points: 270 };
        this._emit('flip', { trick: 'Heelflip' });
      } else if (input.shuvitPressed) {
        s.activeFlip = { type: '360 Pop Shuvit', progress: 0, duration: 0.44, axis: 'yaw', dir: 1, points: 320 };
        this._emit('flip', { trick: '360 Pop Shuvit' });
      }
    }

    // Advance active board flip
    if (s.activeFlip) {
      s.activeFlip.progress += dt / s.activeFlip.duration;
      const p = Math.min(1, s.activeFlip.progress);
      if (s.activeFlip.axis === 'roll') {
        s.boardRoll = p * Math.PI * 2 * s.activeFlip.dir;
        s.boardPitch = -0.22 * Math.sin(p * Math.PI);
      } else if (s.activeFlip.axis === 'yaw') {
        s.boardYaw = p * Math.PI * 2 * s.activeFlip.dir;
        s.boardPitch = -0.18 * Math.sin(p * Math.PI);
      } else if (s.activeFlip.axis === 'pitch') {
        s.boardPitch = p * Math.PI * 2 * s.activeFlip.dir;
      } else if (s.activeFlip.axis === 'treflip') {
        s.boardRoll = p * Math.PI * 2;
        s.boardYaw = p * Math.PI * 2;
        s.boardPitch = -0.25 * Math.sin(p * Math.PI);
      }

      if (s.activeFlip.progress >= 1) {
        this._addTrick(s.activeFlip.type, s.activeFlip.points);
        this._boostFlow(0.14);
        s.boardRoll = 0;
        s.boardYaw = 0;
        s.boardPitch = 0;
        s.activeFlip = null;
      }
    } else {
      s.boardPitch *= Math.exp(-5.5 * dt);
    }

    // 3. Air Grabs (RB = Indy/Melon Grab, LB = Tail Grab)
    const wantIndy = Boolean(input.grabHeld);
    const wantTail = Boolean(input.tailGrabHeld);
    s.grabbing = (wantIndy || wantTail) && !s.activeFlip;
    if (s.grabbing) {
      const style = wantTail ? 'Tail Grab' : 'Melon Grab';
      s.grabStyle = style;
      if (s.comboTricks[s.comboTricks.length - 1] !== style) {
        this._addTrick(style, 220);
      }
      s.comboPoints += 280 * dt;
    } else {
      s.grabStyle = '';
    }

    // 4. Integrate Ballistic Arc
    s.vy -= GRAVITY * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += isSide ? 0 : s.vz * dt;

    // 5. Rail / Coping Grind Capture
    if (this._grindCooldown <= 0 && s.vy <= 2.6 && rails && rails.length > 0) {
      const captureDist = input.grindHeld ? 0.78 : 0.52;
      const near = findNearestRail(rails, s.x, s.y, s.z, captureDist);
      if (near && s.y >= near.y - 0.34) {
        this._enterGrind(near, input);
        return;
      }
    }

    // 6. Landing & Urban Gap Pit Check
    const surf = sampleSurf(s.x, s.z);

    if (surf.isPit && s.y <= -0.55) {
      s.endlessRunOver = true;
      this._triggerBail('Fell into urban gap!');
      return;
    }

    if (!surf.isPit && s.y <= surf.y + 0.03 && s.vy <= 0) {
      s.lastImpactVy = s.vy;
      s.y = surf.y;
      s.normalX = surf.nx;
      s.normalY = surf.ny;
      s.normalZ = surf.nz;
      s.surface = surf.surface;

      // Did the skater catch the board cleanly or bail mid-flip / upside-down?
      const unfinishedFlip = s.activeFlip && s.activeFlip.progress > 0.2 && s.activeFlip.progress < 0.8;
      const wrappedPitch = Math.abs(Math.atan2(Math.sin(s.airPitch), Math.cos(s.airPitch)));
      const upsideDown = isSide && wrappedPitch > 1.45;

      if (unfinishedFlip || upsideDown) {
        if (isSide) s.endlessRunOver = true;
        this._triggerBail(upsideDown ? 'Over-rotated flip' : 'Missed flip catch');
        return;
      }

      // Award spin bonus (Free-Roam)
      const spinDeg = Math.round(((s.airSpinAccum * 180) / Math.PI) / 180) * 180;
      if (spinDeg >= 180) {
        this._addTrick(`${spinDeg}° Spin`, spinDeg * 1.45);
      }

      // Check Slope-Matched "PERFECT LANDING!" Bonus!
      const rampSlopeAngle = Math.atan2(surf.nx, surf.ny);
      const pitchError = Math.abs(s.airPitch - rampSlopeAngle);
      const isBigDrop = s.airTime > 0.52;
      if (isBigDrop && pitchError < 0.38 && surf.ny < 0.99) {
        this._addTrick('Perfect Landing', 260);
        this._boostFlow(0.24);
        // Grant juicy downhill flow surge!
        s.vx *= 1.16;
        s.vz *= 1.16;
        if (this._perfectBannerCooldown <= 0) {
          this._perfectBannerCooldown = 0.8;
          this._emit('perfectLanding', { x: s.x, y: s.y, z: s.z });
        }
      }

      // Align velocity cleanly down a landing slope
      if (surf.ny < 0.92) {
        const downSlopeMag = Math.abs(s.vy) * Math.sqrt(Math.max(0, 1 - surf.ny * surf.ny));
        const slopeDirLen = Math.hypot(surf.nx, surf.nz) || 1;
        s.vx += (surf.nx / slopeDirLen) * downSlopeMag * 0.78;
        if (!isSide) {
          s.vz += (surf.nz / slopeDirLen) * downSlopeMag * 0.78;
          if (Math.hypot(s.vx, s.vz) > 1.5) s.yaw = Math.atan2(s.vx, s.vz);
        }
      }

      s.vy = 0;
      s.grounded = true;
      s.grabbing = false;
      s.grabStyle = '';
      s.activeFlip = null;
      s.boardPitch = 0;
      s.boardRoll = 0;
      s.boardYaw = 0;
      s.airPitch = 0;
      s.bodyFlipAngle = 0;
      s.bodyFlipAccum = 0;
      s.airTime = 0;
      s.airSpinAccum = 0;
      this._landRevertWindow = 0.32;

      this._emit('land', { impact: Math.abs(s.lastImpactVy) });

      if (!input.manualHeld && Math.abs(input.rightStickY ?? 0) <= 0.55) {
        this._bankCombo();
      }
    }
  }

  _enterGrind(hit, input) {
    const s = this.state;
    const isSide = this.gameMode === 'sidescroller';
    const velMag = Math.max(isSide ? 7.2 : 5.4, Math.hypot(s.vx, s.vz));
    const dot = s.vx * hit.tx + s.vz * hit.tz;
    const dir = isSide ? (hit.tx >= 0 ? 1 : -1) : dot >= 0 ? 1 : -1;

    // Pick authentic grind variation from approach + stick input
    const rsY = input?.rightStickY ?? 0;
    let style = '50-50 Grind';
    if (hit.rail.label === 'Rainbow Rail') {
      style = 'Rainbow Grind';
    } else if (hit.rail.label === 'Sky Rail') {
      style = 'Sky Rail Grind';
    } else if (rsY > 0.45) {
      style = 'Nosegrind';
    } else if (rsY < -0.45) {
      style = '5-0 Grind';
    } else if (hit.rail.kind === 'coping') {
      style = Math.abs(s.steer) > 0.35 ? 'Lipslide' : '50-50 Coping';
    } else if (Math.abs(s.steer) > 0.4) {
      style = 'Boardslide';
    } else if (input?.grabHeld) {
      style = 'Smith Grind';
    }

    this._railState = {
      rail: hit.rail,
      s: hit.s,
      dir,
      speed: velMag,
    };

    s.grinding = true;
    s.grounded = true;
    s.grabbing = false;
    s.grabStyle = '';
    s.activeFlip = null;
    s.boardPitch = 0;
    s.boardRoll = 0;
    s.boardYaw = 0;
    s.airPitch = 0;
    s.bodyFlipAngle = 0;
    s.bodyFlipAccum = 0;
    s.grindStyle = style;
    s.balanceMeter = (Math.random() - 0.5) * 0.22;
    s.x = hit.x;
    s.y = hit.y;
    s.z = hit.z;
    s.vy = 0;

    this._boostFlow(0.18);
    this._addTrick(style, 300);
    this._emit('grindStart', { style, label: hit.rail.label });
  }

  _stepGrinding(dt, input) {
    const s = this.state;
    const rs = this._railState;
    const isSide = this.gameMode === 'sidescroller';
    const steer = input.steer ?? 0;

    rs.s += rs.dir * rs.speed * dt;
    const pt = evaluateRailAt(rs.rail, rs.s);
    rs.speed = Math.max(isSide ? 6.4 : 4.8, Math.min(15.2, rs.speed - pt.ty * rs.dir * GRAVITY * 0.58 * dt));

    s.x = pt.x;
    s.y = pt.y;
    s.z = pt.z;
    s.vx = pt.tx * rs.dir * rs.speed;
    s.vz = pt.tz * rs.dir * rs.speed;
    s.vy = pt.ty * rs.dir * rs.speed;
    s.yaw = isSide ? Math.PI / 2 : Math.atan2(s.vx, s.vz);
    s.normalX = 0;
    s.normalY = 1;
    s.normalZ = 0;

    // Interactive rail balance physics (player gently counters drift with stick!)
    const drift = (s.balanceMeter >= 0 ? 1 : -1) * (0.34 + Math.abs(s.balanceMeter) * 0.55);
    const counter = (input.rightStickX || steer) * 1.65;
    s.balanceMeter = Math.max(-1.05, Math.min(1.05, s.balanceMeter + (drift - counter) * dt));
    s.comboPoints += 360 * dt;
    this._boostFlow(0.16 * dt);

    const popOff = Boolean(input.jumpPressed) || (this._prevJumpHeld && !input.jumpHeld);
    const reachedEnd = rs.s <= 0.05 || rs.s >= rs.rail.totalLength - 0.05;
    const slippedOff = Math.abs(s.balanceMeter) >= 1.04;

    if (popOff || reachedEnd || slippedOff) {
      s.grinding = false;
      s.grounded = false;
      s.grindStyle = '';
      s.balanceMeter = 0;
      this._railState = null;
      this._grindCooldown = 0.28;
      s.airTime = 0.02;
      s.vy = popOff ? 6.8 : Math.max(2.4, s.vy + 2.0);
      if (popOff) {
        s.boardPitch = -0.35;
        this._emit('ollie', { power: s.vy, fromGrind: true });
      } else {
        this._emit('grindEnd', {});
      }
    }
  }

  _addTrick(name, basePoints) {
    const s = this.state;
    const isSwitch = s.stance === 'goofy';
    const label = isSwitch && !name.startsWith('Switch') && name !== 'Perfect Landing' ? `Switch ${name}` : name;
    const mult = isSwitch ? 1.25 : 1.0;

    s.comboTricks.push(label);
    s.comboMultiplier = Math.min(15, s.comboTricks.length);
    s.comboPoints += basePoints * mult;
    this._emit('trick', {
      name: label,
      comboPoints: Math.round(s.comboPoints),
      multiplier: s.comboMultiplier,
      tricks: [...s.comboTricks],
    });
  }

  _bankCombo() {
    const s = this.state;
    if (s.comboTricks.length === 0) return;

    const total = Math.round(s.comboPoints) * Math.max(1, s.comboMultiplier) * s.flowLevel;
    const summary = s.comboTricks.slice(-4).join(' + ');
    s.score += total;
    if (s.score > s.bestScore) s.bestScore = s.score;

    s.lastBanked = {
      points: total,
      summary,
      multiplier: s.comboMultiplier,
      flowLevel: s.flowLevel,
      time: Date.now(),
    };
    s.comboPoints = 0;
    s.comboMultiplier = 0;
    s.comboTricks = [];
    this._emit('bank', s.lastBanked);
  }

  _triggerBail(reason) {
    const s = this.state;
    const lost = Math.round(s.comboPoints) * Math.max(1, s.comboMultiplier);
    s.bailed = true;
    s.bailTimer = 0;
    s.grounded = true;
    s.grinding = false;
    s.grabbing = false;
    s.powersliding = false;
    s.manual = false;
    s.balanceMeter = 0;
    s.flowMeter = 0;
    s.flowLevel = 1;
    s.activeFlip = null;
    s.comboPoints = 0;
    s.comboMultiplier = 0;
    s.comboTricks = [];
    this._railState = null;
    this._emit('bail', { reason, lost, endlessRunOver: s.endlessRunOver });
  }

  _applyArenaBounds() {
    const s = this.state;
    if (s.x > ARENA_HALF_X) {
      s.x = ARENA_HALF_X;
      if (s.vx > 0) {
        s.vx = -s.vx * 0.55;
        s.yaw = Math.atan2(s.vx, s.vz);
      }
    } else if (s.x < -ARENA_HALF_X) {
      s.x = -ARENA_HALF_X;
      if (s.vx < 0) {
        s.vx = -s.vx * 0.55;
        s.yaw = Math.atan2(s.vx, s.vz);
      }
    }

    if (s.z > ARENA_HALF_Z) {
      s.z = ARENA_HALF_Z;
      if (s.vz > 0) {
        s.vz = -s.vz * 0.55;
        s.yaw = Math.atan2(s.vx, s.vz);
      }
    } else if (s.z < -ARENA_HALF_Z) {
      s.z = -ARENA_HALF_Z;
      if (s.vz < 0) {
        s.vz = -s.vz * 0.55;
        s.yaw = Math.atan2(s.vx, s.vz);
      }
    }
  }
}
