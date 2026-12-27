import { sampleParkSurface, findNearestRail, evaluateRailAt } from '../scene/rampMath.js';

const GRAVITY = 15.6; // Snappy arcade-skate gravity (feels lofty yet punchy!)
const ARENA_HALF_X = 13.4;
const ARENA_HALF_Z = 11.1;

/**
 * Deterministic Skateboarding Physics & Trick Combo Engine.
 * Operates completely in park-local meters so scaling/rotating/moving the park in Mixed Reality
 * keeps gameplay feel 100% consistent across tabletop, living-room, and life-size scales.
 */
export class SkatePhysics {
  constructor() {
    this.state = this._createInitialState();
    this.listeners = new Set();
    this._prevJumpHeld = false;
    this._grindCooldown = 0;
    this._railState = null;
  }

  _createInitialState() {
    return {
      x: 0,
      y: 0,
      z: 3.5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0, // Forward = (sin(yaw), 0, cos(yaw))
      speed: 0,
      steer: 0,
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      surface: 'ground',

      grounded: true,
      pushing: false,
      crouching: false,
      manual: false,
      grabbing: false,
      grinding: false,
      grindStyle: '',
      grindBalance: 0,
      bailed: false,
      bailTimer: 0,

      ollieCharge: 0,
      airTime: 0,
      airSpinAccum: 0,
      lastImpactVy: 0,

      // Independent board trick animation angles
      boardPitch: 0,
      boardRoll: 0,
      boardYaw: 0,
      activeFlip: null, // { type, progress, duration, axis, dir }

      // Scoring & live combo
      score: 0,
      bestScore: 0,
      comboPoints: 0,
      comboMultiplier: 0,
      comboTricks: [],
      lastBanked: null, // { points, summary, time }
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

  reset({ x = 0, z = 3.5, yaw = 0, keepScore = true } = {}) {
    const prevScore = this.state.score;
    const prevBest = this.state.bestScore;
    this.state = this._createInitialState();
    this.state.x = x;
    this.state.z = z;
    this.state.yaw = yaw;
    if (keepScore) {
      this.state.score = prevScore;
      this.state.bestScore = prevBest;
    }
    this._prevJumpHeld = false;
    this._grindCooldown = 0;
    this._railState = null;
  }

  setBestScore(value) {
    this.state.bestScore = Math.max(this.state.bestScore, Number(value) || 0);
  }

  /**
   * Advance the simulation by `dt` seconds given normalized controller input,
   * the current list of placed ramps, and flattened park rail splines.
   *
   * Input contract:
   * - steer: [-1 (left) .. +1 (right)]
   * - throttle: [-1 (brake/reverse) .. +1 (accelerate)]
   * - jumpHeld: boolean (hold to crouch/charge ollie, release to pop; quick tap also pops)
   * - jumpPressed: boolean (edge trigger for instant ollie/pop)
   * - kickflipPressed: boolean
   * - heelflipPressed: boolean
   * - shuvitPressed: boolean
   * - grabHeld: boolean
   * - grindHeld: boolean
   * - crouchHeld: boolean (pump / tuck / speed boost)
   * - manualHeld: boolean
   */
  step(dt, input, ramps, rails) {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
    const s = this.state;

    if (this._grindCooldown > 0) this._grindCooldown -= clampedDt;
    s.steer = input.steer ?? 0;
    s.crouching = Boolean(input.crouchHeld);

    // 1. Handle active bail / recovery timer
    if (s.bailed) {
      s.bailTimer += clampedDt;
      s.vx *= Math.exp(-4.5 * clampedDt);
      s.vz *= Math.exp(-4.5 * clampedDt);
      s.x += s.vx * clampedDt;
      s.z += s.vz * clampedDt;
      const surf = sampleParkSurface(ramps, s.x, s.z);
      s.y = surf.y;
      s.normalX = surf.nx;
      s.normalY = surf.ny;
      s.normalZ = surf.nz;
      s.speed = Math.hypot(s.vx, s.vz);

      if (s.bailTimer >= 0.9) {
        s.bailed = false;
        s.bailTimer = 0;
        s.boardPitch = 0;
        s.boardRoll = 0;
        s.boardYaw = 0;
        s.activeFlip = null;
        s.grounded = true;
      }
      this._prevJumpHeld = Boolean(input.jumpHeld);
      return s;
    }

    // 2. Rail / Coping Grinding Mode
    if (s.grinding && this._railState) {
      this._stepGrinding(clampedDt, input, ramps);
      this._prevJumpHeld = Boolean(input.jumpHeld);
      return s;
    }

    // 3. Grounded Skating Mode
    if (s.grounded) {
      this._stepGrounded(clampedDt, input, ramps);
    } else {
      // 4. Airborne Trick & Transition Physics
      this._stepAirborne(clampedDt, input, ramps, rails);
    }

    // 5. Soft arena bounds so skater stays cleanly inside the MR skatepark
    this._applyArenaBounds();

    // Update scalar speed for HUD & audio
    s.speed = Math.hypot(s.vx, s.vz);
    this._prevJumpHeld = Boolean(input.jumpHeld);
    return s;
  }

  _stepGrounded(dt, input, ramps) {
    const s = this.state;
    const throttle = input.throttle ?? 0;
    const steer = input.steer ?? 0;

    // Sample surface beneath wheels
    const surf = sampleParkSurface(ramps, s.x, s.z);
    s.normalX = surf.nx;
    s.normalY = surf.ny;
    s.normalZ = surf.nz;
    s.surface = surf.surface;

    // Steering (carving radius scales naturally with speed)
    const speedMag = Math.hypot(s.vx, s.vz);
    const turnRate = speedMag < 0.8 ? 2.6 : 2.35 - Math.min(0.65, speedMag * 0.045);
    s.yaw -= steer * turnRate * dt;

    const fwdX = Math.sin(s.yaw);
    const fwdZ = Math.cos(s.yaw);

    // Project horizontal velocity onto board forward axis (wheels resist lateral sliding!)
    let forwardVel = s.vx * fwdX + s.vz * fwdZ;
    const rightX = -fwdZ;
    const rightZ = fwdX;
    let lateralVel = s.vx * rightX + s.vz * rightZ;
    lateralVel *= Math.exp(-11.5 * dt); // High urethane grip, slight power-slide on hard carve

    // Forward acceleration (pushing) & braking
    const maxSpeed = s.crouching ? 13.4 : 10.8;
    const accelRate = s.crouching ? 10.5 : 8.4;

    s.pushing = throttle > 0.15 && forwardVel >= -0.2;
    if (throttle > 0.08) {
      if (forwardVel < maxSpeed) {
        forwardVel = Math.min(maxSpeed, forwardVel + throttle * accelRate * dt);
      }
    } else if (throttle < -0.1) {
      if (forwardVel > 0.4) {
        // Braking
        forwardVel = Math.max(0, forwardVel + throttle * 12.5 * dt);
      } else {
        // Gentle kick-turn / slow reverse roll
        forwardVel = Math.max(-3.8, forwardVel + throttle * 5.2 * dt);
      }
    } else {
      // Natural low-friction urethane bearing roll decay
      forwardVel *= Math.exp(-0.55 * dt);
      if (Math.abs(forwardVel) < 0.05) forwardVel = 0;
    }

    // Slope gravity acceleration projected along board heading!
    // Slope tangent along forward: -(nx * fwdX + nz * fwdZ) / ny (approximated cleanly with nx*fwdX + nz*fwdZ)
    const slopeDot = surf.nx * fwdX + surf.nz * fwdZ;
    const pumpBoost = s.crouching && slopeDot > 0.06 ? 1.4 : 1.0;
    forwardVel += GRAVITY * slopeDot * pumpBoost * dt;

    // If going backward down a steep vert transition, smoothly flip heading into descent!
    if (forwardVel < -1.1 && Math.abs(slopeDot) > 0.18) {
      s.yaw += Math.PI;
      forwardVel = -forwardVel;
    }

    // Reconstruct horizontal velocity
    const newFwdX = Math.sin(s.yaw);
    const newFwdZ = Math.cos(s.yaw);
    const newRightX = -newFwdZ;
    const newRightZ = newFwdX;
    s.vx = newFwdX * forwardVel + newRightX * lateralVel;
    s.vz = newFwdZ * forwardVel + newRightZ * lateralVel;

    // Advance horizontal position
    const prevY = s.y;
    const nextX = s.x + s.vx * dt;
    const nextZ = s.z + s.vz * dt;
    const nextSurf = sampleParkSurface(ramps, nextX, nextZ);

    // Compute implied vertical velocity along surface
    const impliedVy = (nextSurf.y - prevY) / dt;

    // Manual balance mode keeps an active combo alive on flat concrete
    s.manual = Boolean(input.manualHeld) && Math.abs(forwardVel) > 1.2 && nextSurf.ny > 0.94;
    if (s.manual) {
      if (s.comboTricks.length === 0 || s.comboTricks[s.comboTricks.length - 1] !== 'Manual') {
        this._addTrick('Manual', 120);
      }
      s.comboPoints += 85 * dt;
    } else if (s.comboTricks.length > 0 && s.airTime === 0) {
      // Bank any pending combo once rolling smoothly without manual
      this._bankCombo();
    }

    // Check transition launch! (Leaving a steep ramp lip or flying off a kicker gap!)
    const heightDrop = prevY - nextSurf.y;
    const launchedOffKicker =
      (surf.isLip || surf.ny < 0.88) &&
      (heightDrop > 0.18 || (surf.isLip && s.vy > 2.2 && nextSurf.isDeck && Math.abs(forwardVel) > 5.0));

    if (launchedOffKicker) {
      s.x = nextX;
      s.z = nextZ;
      // Launch upward along tangent velocity + generous vert kick!
      const tangentVy = Math.max(s.vy, Math.abs(forwardVel) * Math.sqrt(Math.max(0, 1 - surf.ny * surf.ny)));
      s.vy = Math.max(4.4, Math.min(11.2, tangentVy * 1.12));
      s.y = prevY + s.vy * dt;
      s.grounded = false;
      s.airTime = 0.01;
      s.airSpinAccum = 0;
      s.ollieCharge = 0;
      // On very steep vert half-pipe/quarter-pipe lips, curb outward horizontal drift slightly so skater arcs back cleanly into the transition!
      if ((surf.rampType === 'halfpipe' || surf.rampType === 'quarterpipe') && surf.ny < 0.55) {
        s.vx *= 0.25;
        s.vz *= 0.25;
      }
      this._addTrick(surf.rampType === 'kicker' ? 'Big Air Launch' : 'Vert Air', 180);
      this._emit('launch', { vy: s.vy, rampType: surf.rampType });
      return;
    }

    // Stay snapped to surface
    s.x = nextX;
    s.z = nextZ;
    s.y = nextSurf.y;
    s.vy = Math.max(-10, Math.min(12, impliedVy));
    s.normalX = nextSurf.nx;
    s.normalY = nextSurf.ny;
    s.normalZ = nextSurf.nz;
    s.surface = nextSurf.surface;

    // Smoothly settle board angles back to 0 when grounded
    s.boardPitch *= Math.exp(-14 * dt);
    s.boardRoll *= Math.exp(-14 * dt);
    s.boardYaw *= Math.exp(-14 * dt);

    // Ollie Charge & Pop!
    const jumpHeld = Boolean(input.jumpHeld);
    if (jumpHeld) {
      s.ollieCharge = Math.min(1, s.ollieCharge + dt * 2.7);
    }
    const releasedJump = this._prevJumpHeld && !jumpHeld;
    const instantPop = Boolean(input.jumpPressed) && !jumpHeld;

    if (releasedJump || instantPop) {
      const popStrength = 5.8 + s.ollieCharge * 2.55;
      s.vy = Math.max(s.vy * 0.6, 0) + popStrength;
      s.y += 0.08;
      s.grounded = false;
      s.airTime = 0.01;
      s.airSpinAccum = 0;
      s.boardPitch = -0.45; // snappy tail pop pitch!
      s.ollieCharge = 0;
      this._addTrick('Ollie', 100);
      this._emit('ollie', { power: popStrength });
    }
  }

  _stepAirborne(dt, input, ramps, rails) {
    const s = this.state;
    s.airTime += dt;
    s.pushing = false;
    s.manual = false;

    // Mid-air rotation (180 / 360 / 540 / 720!)
    const steer = input.steer ?? 0;
    if (Math.abs(steer) > 0.08) {
      const spinDelta = -steer * 5.4 * dt;
      s.yaw += spinDelta;
      s.airSpinAccum += Math.abs(spinDelta);
    }

    // Subtle air control for lining up rail grinds & transitions cleanly
    const airControl = 2.1;
    const fwdX = Math.sin(s.yaw);
    const fwdZ = Math.cos(s.yaw);
    if (Math.abs(input.throttle ?? 0) > 0.1) {
      s.vx += fwdX * input.throttle * airControl * dt;
      s.vz += fwdZ * input.throttle * airControl * dt;
    }

    // Trigger flip tricks while airborne (if no flip currently mid-spin)
    if (!s.activeFlip) {
      if (input.kickflipPressed) {
        s.activeFlip = { type: 'Kickflip', progress: 0, duration: 0.42, axis: 'roll', dir: 1, points: 250 };
        this._emit('flip', { trick: 'Kickflip' });
      } else if (input.heelflipPressed) {
        s.activeFlip = { type: 'Heelflip', progress: 0, duration: 0.44, axis: 'roll', dir: -1, points: 270 };
        this._emit('flip', { trick: 'Heelflip' });
      } else if (input.shuvitPressed) {
        s.activeFlip = { type: '360 Pop Shuvit', progress: 0, duration: 0.46, axis: 'yaw', dir: 1, points: 320 };
        this._emit('flip', { trick: '360 Pop Shuvit' });
      }
    }

    // Advance active flip trick
    if (s.activeFlip) {
      s.activeFlip.progress += dt / s.activeFlip.duration;
      const p = Math.min(1, s.activeFlip.progress);
      if (s.activeFlip.axis === 'roll') {
        s.boardRoll = p * Math.PI * 2 * s.activeFlip.dir;
        s.boardPitch = -0.22 * Math.sin(p * Math.PI);
      } else {
        s.boardYaw = p * Math.PI * 2 * s.activeFlip.dir;
        s.boardPitch = -0.18 * Math.sin(p * Math.PI);
      }

      if (s.activeFlip.progress >= 1) {
        this._addTrick(s.activeFlip.type, s.activeFlip.points);
        s.boardRoll = 0;
        s.boardYaw = 0;
        s.activeFlip = null;
      }
    } else {
      // Smoothly level ollie pitch during apex & descent
      s.boardPitch *= Math.exp(-5.5 * dt);
    }

    // Mid-air Grab trick (Indy / Melon Grab)
    s.grabbing = Boolean(input.grabHeld) && !s.activeFlip;
    if (s.grabbing) {
      if (s.comboTricks[s.comboTricks.length - 1] !== 'Melon Grab') {
        this._addTrick('Melon Grab', 200);
      }
      s.comboPoints += 260 * dt;
    }

    // Integrate ballistic arc
    s.vy -= GRAVITY * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;

    // Check Rail / Coping Grind capture!
    if (this._grindCooldown <= 0 && s.vy <= 2.4 && rails && rails.length > 0) {
      const captureDist = input.grindHeld ? 0.72 : 0.46;
      const near = findNearestRail(rails, s.x, s.y, s.z, captureDist);
      if (near && s.y >= near.y - 0.32) {
        this._enterGrind(near);
        return;
      }
    }

    // Check landing against ramp / floor surface
    const surf = sampleParkSurface(ramps, s.x, s.z);
    if (s.y <= surf.y + 0.02 && s.vy <= 0) {
      s.lastImpactVy = s.vy;
      s.y = surf.y;
      s.normalX = surf.nx;
      s.normalY = surf.ny;
      s.normalZ = surf.nz;
      s.surface = surf.surface;

      // Did the skater catch the board cleanly or bail mid-flip?
      const unfinishedFlip = s.activeFlip && s.activeFlip.progress > 0.18 && s.activeFlip.progress < 0.82;
      if (unfinishedFlip) {
        this._triggerBail('Missed flip catch');
        return;
      }

      // Award spin bonus (180 / 360 / 540 / 720)
      const spinDeg = Math.round(((s.airSpinAccum * 180) / Math.PI) / 180) * 180;
      if (spinDeg >= 180) {
        this._addTrick(`${spinDeg}° Spin`, spinDeg * 1.4);
      }

      // Align velocity cleanly down a ramp transition when landing on a slope!
      if (surf.ny < 0.92) {
        const downSlopeMag = Math.abs(s.vy) * Math.sqrt(Math.max(0, 1 - surf.ny * surf.ny));
        const slopeDirLen = Math.hypot(surf.nx, surf.nz) || 1;
        s.vx += (surf.nx / slopeDirLen) * downSlopeMag * 0.75;
        s.vz += (surf.nz / slopeDirLen) * downSlopeMag * 0.75;
        if (Math.hypot(s.vx, s.vz) > 1.5) {
          s.yaw = Math.atan2(s.vx, s.vz);
        }
      }

      s.vy = 0;
      s.grounded = true;
      s.grabbing = false;
      s.activeFlip = null;
      s.boardPitch = 0;
      s.boardRoll = 0;
      s.boardYaw = 0;
      s.airTime = 0;
      s.airSpinAccum = 0;

      this._emit('land', { impact: Math.abs(s.lastImpactVy) });

      if (!input.manualHeld) {
        this._bankCombo();
      }
    }
  }

  _enterGrind(hit) {
    const s = this.state;
    const velMag = Math.max(5.2, Math.hypot(s.vx, s.vz));
    // Pick rail travel direction matching skater's current motion
    const dot = s.vx * hit.tx + s.vz * hit.tz;
    const dir = dot >= 0 ? 1 : -1;

    // Choose authentic grind style based on approach angle & rail kind
    const fwdX = Math.sin(s.yaw);
    const fwdZ = Math.cos(s.yaw);
    const alignDot = Math.abs(fwdX * hit.tx + fwdZ * hit.tz);
    let style = '50-50 Grind';
    if (hit.rail.label === 'Rainbow Rail') {
      style = 'Rainbow Grind';
    } else if (hit.rail.kind === 'coping') {
      style = alignDot < 0.65 ? 'Lipslide' : '50-50 Coping';
    } else if (alignDot < 0.68) {
      style = 'Boardslide';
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
    s.activeFlip = null;
    s.boardPitch = 0;
    s.boardRoll = 0;
    s.boardYaw = 0;
    s.grindStyle = style;
    s.grindBalance = (Math.random() - 0.5) * 0.2;
    s.x = hit.x;
    s.y = hit.y;
    s.z = hit.z;
    s.vy = 0;

    this._addTrick(style, 280);
    this._emit('grindStart', { style, label: hit.rail.label });
  }

  _stepGrinding(dt, input) {
    const s = this.state;
    const rs = this._railState;
    const steer = input.steer ?? 0;

    // Advance along rail polyline
    rs.s += rs.dir * rs.speed * dt;
    // Slight acceleration downhill or minimum rail glide speed
    const pt = evaluateRailAt(rs.rail, rs.s);
    rs.speed = Math.max(4.4, Math.min(13.5, rs.speed - pt.ty * rs.dir * GRAVITY * 0.55 * dt));

    s.x = pt.x;
    s.y = pt.y;
    s.z = pt.z;
    s.vx = pt.tx * rs.dir * rs.speed;
    s.vz = pt.tz * rs.dir * rs.speed;
    s.vy = pt.ty * rs.dir * rs.speed;
    s.yaw = Math.atan2(s.vx, s.vz);
    s.normalX = 0;
    s.normalY = 1;
    s.normalZ = 0;

    // Subtle rail balance oscillation (steering counteracts wobble!)
    s.grindBalance += (Math.sin(performance.now() * 0.005) * 0.45 - steer * 1.4) * dt;
    s.grindBalance = Math.max(-1, Math.min(1, s.grindBalance));
    s.comboPoints += 320 * dt;

    // Pop off rail on jump press OR exit cleanly at either end of rail!
    const popOff = Boolean(input.jumpPressed) || (this._prevJumpHeld && !input.jumpHeld);
    const reachedEnd = rs.s <= 0.05 || rs.s >= rs.rail.totalLength - 0.05;

    if (popOff || reachedEnd) {
      s.grinding = false;
      s.grounded = false;
      s.grindStyle = '';
      this._railState = null;
      this._grindCooldown = 0.28;
      s.airTime = 0.02;
      s.vy = popOff ? 6.4 : Math.max(2.2, s.vy + 1.8);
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
    s.comboTricks.push(name);
    s.comboMultiplier = Math.min(12, s.comboTricks.length);
    s.comboPoints += basePoints;
    this._emit('trick', {
      name,
      comboPoints: Math.round(s.comboPoints),
      multiplier: s.comboMultiplier,
      tricks: [...s.comboTricks],
    });
  }

  _bankCombo() {
    const s = this.state;
    if (s.comboTricks.length === 0) return;

    const total = Math.round(s.comboPoints) * Math.max(1, s.comboMultiplier);
    const summary = s.comboTricks.slice(-4).join(' + ');
    s.score += total;
    if (s.score > s.bestScore) s.bestScore = s.score;

    s.lastBanked = {
      points: total,
      summary,
      multiplier: s.comboMultiplier,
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
    s.activeFlip = null;
    s.comboPoints = 0;
    s.comboMultiplier = 0;
    s.comboTricks = [];
    this._railState = null;
    this._emit('bail', { reason, lost });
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
