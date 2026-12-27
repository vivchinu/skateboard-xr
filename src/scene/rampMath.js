/**
 * Pure mathematical ramp catalog, analytical surface evaluators, grind rail splines,
 * and curated multi-ramp skatepark presets.
 *
 * Shared by both the Three.js procedural mesh builder (exact vertex heights)
 * and the skateboarding physics engine (exact height, surface normal, and rail queries).
 */

const DEG2RAD = Math.PI / 180;

export const RAMP_CATALOG = {
  halfpipe: {
    id: 'halfpipe',
    name: 'Vert Half-Pipe',
    shortName: 'Half-Pipe',
    category: 'Vert',
    accent: '#FF5A1F',
    description: 'Classic U-shaped birch vert ramp with twin coping lips for massive airs and transfers.',
    footprint: { halfX: 6.35, halfZ: 2.75 },
    specs: { flatHalf: 2.4, radius: 2.75, thetaMax: 1.28, deckLen: 1.25, halfWidth: 2.7 },
  },
  quarterpipe: {
    id: 'quarterpipe',
    name: 'Quarter-Pipe Deck',
    shortName: 'Quarter-Pipe',
    category: 'Vert',
    accent: '#E17055',
    description: 'Curved launch transition with top deck platform and grindable galvanized steel coping.',
    footprint: { halfX: 3.9, halfZ: 2.35 },
    specs: { apronMin: -2.0, radius: 2.55, thetaMax: 1.25, deckLen: 1.35, halfWidth: 2.3 },
  },
  funbox: {
    id: 'funbox',
    name: 'Street Funbox & Rail',
    shortName: 'Funbox + Rail',
    category: 'Street',
    accent: '#00B894',
    description: 'Four-sided pyramid hip deck with an A-frame street down-rail and waxed hubba ledge.',
    footprint: { halfX: 3.75, halfZ: 2.45 },
    specs: { topHalfX: 1.35, topHalfZ: 1.25, slopeX: 2.35, slopeZ: 1.15, height: 0.86 },
  },
  kicker: {
    id: 'kicker',
    name: 'Launch Kicker & Gap',
    shortName: 'Kicker Gap',
    category: 'Big Air',
    accent: '#F59E0B',
    description: 'Steep launch kicker over a 2.6 m open gap into a smooth wide landing bank.',
    footprint: { halfX: 4.85, halfZ: 1.95 },
    specs: { halfWidth: 1.9, height: 1.16, gapHalf: 1.3 },
  },
  spine: {
    id: 'spine',
    name: 'Mega Spine Transfer',
    shortName: 'Mega Spine',
    category: 'Transfer',
    accent: '#0EA5E9',
    description: 'Back-to-back curved vert transitions meeting at a grindable double-coping spine.',
    footprint: { halfX: 2.45, halfZ: 2.35 },
    specs: { halfWidth: 2.3, radius: 2.65, thetaMax: 1.12, apexHalf: 0.14 },
  },
  wavebank: {
    id: 'wavebank',
    name: 'Flow Wave & Rainbow Rail',
    shortName: 'Wave + Rail',
    category: 'Flow',
    accent: '#10B981',
    description: 'Sinusoidal speed roller, curved turnaround bank, and an arching rainbow grind rail.',
    footprint: { halfX: 3.9, halfZ: 2.5 },
    specs: { halfWidth: 2.45 },
  },
};

export const RAMP_TYPES = Object.keys(RAMP_CATALOG);

export const PARK_PRESETS = {
  full_park: {
    id: 'full_park',
    name: 'Full MR Skatepark',
    description: 'All 6 ramp styles laid out in a flowing multi-ramp plaza.',
    spawn: { x: -5.6, z: 0, yaw: Math.PI / 2 },
    ramps: [
      { id: 'r-funbox', type: 'funbox', x: 0, z: 0, rotation: 0 },
      { id: 'r-halfpipe', type: 'halfpipe', x: 0, z: -7.8, rotation: 0 },
      { id: 'r-kicker', type: 'kicker', x: 0, z: 6.8, rotation: 0 },
      { id: 'r-qp-east', type: 'quarterpipe', x: 8.6, z: 0, rotation: 0 },
      { id: 'r-qp-west', type: 'quarterpipe', x: -8.6, z: 0, rotation: Math.PI },
      { id: 'r-spine', type: 'spine', x: -8.2, z: 6.8, rotation: 0 },
      { id: 'r-wave', type: 'wavebank', x: 9.4, z: 6.8, rotation: 0 },
    ],
  },
  vert_arena: {
    id: 'vert_arena',
    name: 'Vert & Spine Arena',
    description: 'Centerpiece Half-Pipe flanked by Mega Spine transfers and Quarter-Pipes.',
    spawn: { x: 0, z: 0, yaw: Math.PI / 2 },
    ramps: [
      { id: 'r-hp-main', type: 'halfpipe', x: 0, z: 0, rotation: 0 },
      { id: 'r-spine-n', type: 'spine', x: 0, z: -6.4, rotation: Math.PI / 2 },
      { id: 'r-qp-s', type: 'quarterpipe', x: 0, z: 6.8, rotation: -Math.PI / 2 },
    ],
  },
  street_plaza: {
    id: 'street_plaza',
    name: 'Street Plaza & Rails',
    description: 'Technical street line with Funbox, Hubba ledge, Rainbow Rail, and Launch Gap.',
    spawn: { x: -5.5, z: 0, yaw: Math.PI / 2 },
    ramps: [
      { id: 'r-fb-1', type: 'funbox', x: 0, z: 0, rotation: 0 },
      { id: 'r-wave-1', type: 'wavebank', x: 0, z: -5.8, rotation: 0 },
      { id: 'r-kick-1', type: 'kicker', x: 0, z: 5.8, rotation: 0 },
      { id: 'r-qp-e', type: 'quarterpipe', x: 8.4, z: 0, rotation: 0 },
      { id: 'r-qp-w', type: 'quarterpipe', x: -8.4, z: 0, rotation: Math.PI },
    ],
  },
  big_air: {
    id: 'big_air',
    name: 'Big Air Mega Line',
    description: 'High-speed line chaining Quarter-Pipe drop-in into Kicker Gap and Mega Spine.',
    spawn: { x: -8.8, z: 0, yaw: Math.PI / 2 },
    ramps: [
      { id: 'r-qp-drop', type: 'quarterpipe', x: -9.8, z: 0, rotation: Math.PI },
      { id: 'r-kick-mega', type: 'kicker', x: -1.4, z: 0, rotation: 0 },
      { id: 'r-spine-end', type: 'spine', x: 6.4, z: 0, rotation: 0 },
      { id: 'r-qp-catch', type: 'quarterpipe', x: 11.4, z: 0, rotation: 0 },
    ],
  },
  single_halfpipe: {
    id: 'single_halfpipe',
    name: 'Solo Vert Half-Pipe',
    description: 'Compact single Half-Pipe ideal for tabletop or living-room Mixed Reality.',
    spawn: { x: 0, z: 0, yaw: Math.PI / 2 },
    ramps: [{ id: 'r-solo-hp', type: 'halfpipe', x: 0, z: 0, rotation: 0 }],
  },
  single_funbox: {
    id: 'single_funbox',
    name: 'Solo Funbox & Rail',
    description: 'Compact street funbox centerpiece with grind rail and hubba ledge.',
    spawn: { x: -4.8, z: 0, yaw: Math.PI / 2 },
    ramps: [{ id: 'r-solo-fb', type: 'funbox', x: 0, z: 0, rotation: 0 }],
  },
  single_kicker: {
    id: 'single_kicker',
    name: 'Solo Launch Kicker',
    description: 'Focused big-air kicker and landing gap for practicing flips and grabs.',
    spawn: { x: -6.2, z: 0, yaw: Math.PI / 2 },
    ramps: [{ id: 'r-solo-kick', type: 'kicker', x: 0, z: 0, rotation: 0 }],
  },
  single_wavebank: {
    id: 'single_wavebank',
    name: 'Solo Wave & Rainbow Rail',
    description: 'Speed roller, turnaround bank, and arching rainbow rail in one compact footprint.',
    spawn: { x: -5.2, z: 0, yaw: Math.PI / 2 },
    ramps: [{ id: 'r-solo-wave', type: 'wavebank', x: 0, z: 0, rotation: 0 }],
  },
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Exact circular arc profile helper:
 * Given u in [0, xSpan] where xSpan = R * sin(thetaMax):
 * y = R * (1 - cos(theta)), dy/du = tan(theta), unit normal = (-sign * sin(theta), cos(theta), 0)
 */
function evalCircularTransition(u, radius, thetaMax) {
  const xSpan = radius * Math.sin(thetaMax);
  const clampedU = clamp(u, 0, xSpan);
  const sinT = clamp(clampedU / radius, 0, 0.985);
  const cosT = Math.sqrt(Math.max(0.0001, 1 - sinT * sinT));
  const y = radius * (1 - cosT);
  return { y, sinT, cosT, xSpan, maxH: radius * (1 - Math.cos(thetaMax)) };
}

/**
 * Sample a single ramp's local surface at (lx, lz).
 * Returns null if (lx, lz) is outside the ramp footprint.
 */
export function sampleRampLocal(type, lx, lz) {
  switch (type) {
    case 'halfpipe': {
      const { flatHalf, radius, thetaMax, deckLen, halfWidth } = RAMP_CATALOG.halfpipe.specs;
      const xSpan = radius * Math.sin(thetaMax);
      const maxX = flatHalf + xSpan + deckLen;
      if (Math.abs(lz) > halfWidth || Math.abs(lx) > maxX) return null;

      const absX = Math.abs(lx);
      const signX = lx >= 0 ? 1 : -1;
      const maxH = radius * (1 - Math.cos(thetaMax));

      if (absX <= flatHalf) {
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'birch', isDeck: false, isLip: false };
      }
      if (absX <= flatHalf + xSpan) {
        const u = absX - flatHalf;
        const { y, sinT, cosT } = evalCircularTransition(u, radius, thetaMax);
        const isLip = u > xSpan - 0.3;
        return {
          y,
          nx: -signX * sinT,
          ny: cosT,
          nz: 0,
          surface: 'birch',
          isDeck: false,
          isLip,
        };
      }
      return {
        y: maxH,
        nx: 0,
        ny: 1,
        nz: 0,
        surface: 'deck',
        isDeck: true,
        isLip: absX < flatHalf + xSpan + 0.25,
      };
    }

    case 'quarterpipe': {
      const { apronMin, radius, thetaMax, deckLen, halfWidth } = RAMP_CATALOG.quarterpipe.specs;
      const xSpan = radius * Math.sin(thetaMax);
      const maxX = xSpan + deckLen;
      if (Math.abs(lz) > halfWidth || lx < apronMin || lx > maxX) return null;

      const maxH = radius * (1 - Math.cos(thetaMax));
      if (lx <= 0) {
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'birch', isDeck: false, isLip: false };
      }
      if (lx <= xSpan) {
        const { y, sinT, cosT } = evalCircularTransition(lx, radius, thetaMax);
        return {
          y,
          nx: -sinT,
          ny: cosT,
          nz: 0,
          surface: 'birch',
          isDeck: false,
          isLip: lx > xSpan - 0.3,
        };
      }
      return {
        y: maxH,
        nx: 0,
        ny: 1,
        nz: 0,
        surface: 'deck',
        isDeck: true,
        isLip: lx < xSpan + 0.25,
      };
    }

    case 'funbox': {
      const { topHalfX, topHalfZ, slopeX, slopeZ, height } = RAMP_CATALOG.funbox.specs;
      const maxX = topHalfX + slopeX;
      const maxZ = topHalfZ + slopeZ;
      const absX = Math.abs(lx);
      const absZ = Math.abs(lz);
      if (absX > maxX || absZ > maxZ) return null;

      if (absX <= topHalfX && absZ <= topHalfZ) {
        return { y: height, nx: 0, ny: 1, nz: 0, surface: 'concrete', isDeck: true, isLip: false };
      }

      const tx = clamp((absX - topHalfX) / slopeX, 0, 1);
      const tz = clamp((absZ - topHalfZ) / slopeZ, 0, 1);

      if (tx >= tz) {
        const y = height * (1 - tx);
        const slope = height / slopeX;
        const len = Math.hypot(slope, 1);
        const signX = lx >= 0 ? 1 : -1;
        return {
          y,
          nx: (signX * slope) / len,
          ny: 1 / len,
          nz: 0,
          surface: 'concrete',
          isDeck: false,
          isLip: false,
        };
      } else {
        const y = height * (1 - tz);
        const slope = height / slopeZ;
        const len = Math.hypot(slope, 1);
        const signZ = lz >= 0 ? 1 : -1;
        return {
          y,
          nx: 0,
          ny: 1 / len,
          nz: (signZ * slope) / len,
          surface: 'concrete',
          isDeck: false,
          isLip: false,
        };
      }
    }

    case 'kicker': {
      const { halfWidth, height, gapHalf } = RAMP_CATALOG.kicker.specs;
      if (Math.abs(lz) > halfWidth || lx < -4.5 || lx > 4.8) return null;

      // Takeoff curved kicker on [-4.5, -1.3]
      if (lx >= -4.5 && lx <= -gapHalf) {
        const len = 4.5 - gapHalf; // 3.2m
        const t = clamp((lx + 4.5) / len, 0, 1);
        // Smooth concave kicker: y = H * t^1.65
        const y = height * Math.pow(t, 1.65);
        const dydx = (height * 1.65 * Math.pow(Math.max(t, 0.001), 0.65)) / len;
        const nLen = Math.hypot(dydx, 1);
        return {
          y,
          nx: -dydx / nLen,
          ny: 1 / nLen,
          nz: 0,
          surface: 'birch',
          isDeck: false,
          isLip: t > 0.86,
        };
      }

      // Open gap floor between -gapHalf and +gapHalf
      if (lx > -gapHalf && lx < gapHalf) {
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'gap', isDeck: false, isLip: false };
      }

      // Landing crown [1.3, 1.85]
      if (lx >= gapHalf && lx <= gapHalf + 0.55) {
        return {
          y: height,
          nx: 0,
          ny: 1,
          nz: 0,
          surface: 'deck',
          isDeck: true,
          isLip: lx < gapHalf + 0.25,
        };
      }

      // Smooth landing roll-down [1.85, 4.8]
      const downStart = gapHalf + 0.55;
      const downLen = 4.8 - downStart; // 2.95m
      const u = clamp((lx - downStart) / downLen, 0, 1);
      // Smooth S-curve landing transition: y = H * 0.5 * (1 + cos(pi * u))
      const y = height * 0.5 * (1 + Math.cos(Math.PI * u));
      const dydx = (-height * 0.5 * Math.PI * Math.sin(Math.PI * u)) / downLen;
      const nLen = Math.hypot(dydx, 1);
      return {
        y,
        nx: -dydx / nLen,
        ny: 1 / nLen,
        nz: 0,
        surface: 'birch',
        isDeck: false,
        isLip: false,
      };
    }

    case 'spine': {
      const { halfWidth, radius, thetaMax, apexHalf } = RAMP_CATALOG.spine.specs;
      const xSpan = radius * Math.sin(thetaMax);
      const maxX = apexHalf + xSpan;
      const absX = Math.abs(lx);
      if (Math.abs(lz) > halfWidth || absX > maxX) return null;

      const maxH = radius * (1 - Math.cos(thetaMax));
      if (absX <= apexHalf) {
        return { y: maxH, nx: 0, ny: 1, nz: 0, surface: 'deck', isDeck: true, isLip: true };
      }

      // Distance inward from outer edge toward the center spine apex
      const u = maxX - absX; // 0 at outer edge, xSpan at apex
      const { y, sinT, cosT } = evalCircularTransition(u, radius, thetaMax);
      const signX = lx >= 0 ? 1 : -1;
      return {
        y,
        nx: signX * sinT,
        ny: cosT,
        nz: 0,
        surface: 'birch',
        isDeck: false,
        isLip: u > xSpan - 0.3,
      };
    }

    case 'wavebank': {
      const { halfWidth } = RAMP_CATALOG.wavebank.specs;
      if (Math.abs(lz) > halfWidth || lx < -3.8 || lx > 3.85) return null;

      // Speed pump roller on [-3.8, -0.6]
      if (lx >= -3.8 && lx <= -0.6) {
        const center = -2.2;
        const halfSpan = 1.6;
        const t = (lx - center) / halfSpan; // [-1, 1]
        const amp = 0.62;
        const y = amp * 0.5 * (1 + Math.cos(Math.PI * t));
        const dydx = (-amp * 0.5 * Math.PI * Math.sin(Math.PI * t)) / halfSpan;
        const nLen = Math.hypot(dydx, 1);
        return {
          y,
          nx: -dydx / nLen,
          ny: 1 / nLen,
          nz: 0,
          surface: 'concrete',
          isDeck: false,
          isLip: false,
        };
      }

      // Flat middle valley (-0.6, 0.85)
      if (lx > -0.6 && lx < 0.85) {
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'concrete', isDeck: false, isLip: false };
      }

      // Curved turnaround bank on [0.85, 3.05] + top deck [3.05, 3.85]
      const bankLen = 2.2;
      const bankH = 1.42;
      if (lx <= 0.85 + bankLen) {
        const u = clamp((lx - 0.85) / bankLen, 0, 1);
        const y = bankH * Math.pow(u, 1.75);
        const dydx = (bankH * 1.75 * Math.pow(Math.max(u, 0.001), 0.75)) / bankLen;
        const nLen = Math.hypot(dydx, 1);
        return {
          y,
          nx: -dydx / nLen,
          ny: 1 / nLen,
          nz: 0,
          surface: 'concrete',
          isDeck: false,
          isLip: u > 0.86,
        };
      }
      return {
        y: bankH,
        nx: 0,
        ny: 1,
        nz: 0,
        surface: 'deck',
        isDeck: true,
        isLip: lx < 3.3,
      };
    }

    default:
      return null;
  }
}

/**
 * Returns local grindable rails / copings / ledges for a given ramp type.
 * Each item: { kind: 'rail' | 'coping' | 'ledge', label: string, points: Array<[x, y, z]> }
 */
export function getRampLocalRails(type) {
  switch (type) {
    case 'halfpipe': {
      const { flatHalf, radius, thetaMax, halfWidth } = RAMP_CATALOG.halfpipe.specs;
      const xLip = flatHalf + radius * Math.sin(thetaMax);
      const yLip = radius * (1 - Math.cos(thetaMax)) + 0.04;
      const zSpan = halfWidth - 0.08;
      return [
        {
          kind: 'coping',
          label: 'Vert Coping',
          points: [
            [-xLip, yLip, -zSpan],
            [-xLip, yLip, zSpan],
          ],
        },
        {
          kind: 'coping',
          label: 'Vert Coping',
          points: [
            [xLip, yLip, -zSpan],
            [xLip, yLip, zSpan],
          ],
        },
      ];
    }

    case 'quarterpipe': {
      const { radius, thetaMax, halfWidth } = RAMP_CATALOG.quarterpipe.specs;
      const xLip = radius * Math.sin(thetaMax);
      const yLip = radius * (1 - Math.cos(thetaMax)) + 0.04;
      const zSpan = halfWidth - 0.08;
      return [
        {
          kind: 'coping',
          label: 'Quarter Coping',
          points: [
            [xLip, yLip, -zSpan],
            [xLip, yLip, zSpan],
          ],
        },
      ];
    }

    case 'funbox': {
      const { topHalfX, height } = RAMP_CATALOG.funbox.specs;
      // A-Frame Street Down-Rail along +Z side + Waxed Hubba Ledge along -Z side
      return [
        {
          kind: 'rail',
          label: 'A-Frame Rail',
          points: [
            [-3.55, 0.36, 1.08],
            [-topHalfX, height + 0.34, 1.08],
            [topHalfX, height + 0.34, 1.08],
            [3.55, 0.36, 1.08],
          ],
        },
        {
          kind: 'ledge',
          label: 'Hubba Ledge',
          points: [
            [-3.5, 0.28, -1.12],
            [-topHalfX, height + 0.28, -1.12],
            [topHalfX, height + 0.28, -1.12],
            [3.5, 0.28, -1.12],
          ],
        },
      ];
    }

    case 'kicker': {
      const { halfWidth, height, gapHalf } = RAMP_CATALOG.kicker.specs;
      return [
        {
          kind: 'coping',
          label: 'Gap Lip',
          points: [
            [gapHalf, height + 0.04, -(halfWidth - 0.1)],
            [gapHalf, height + 0.04, halfWidth - 0.1],
          ],
        },
      ];
    }

    case 'spine': {
      const { radius, thetaMax, halfWidth } = RAMP_CATALOG.spine.specs;
      const yTop = radius * (1 - Math.cos(thetaMax)) + 0.045;
      const zSpan = halfWidth - 0.08;
      return [
        {
          kind: 'coping',
          label: 'Spine Coping',
          points: [
            [0, yTop, -zSpan],
            [0, yTop, zSpan],
          ],
        },
      ];
    }

    case 'wavebank': {
      const { halfWidth } = RAMP_CATALOG.wavebank.specs;
      // Rainbow arch rail spanning across the valley + bank coping at top
      const rainbowPts = [];
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const rx = -2.3 + t * 3.6; // [-2.3, +1.3]
        const ry = 0.42 + Math.sin(t * Math.PI) * 0.86; // arcs up to 1.28m
        rainbowPts.push([rx, ry, 0]);
      }
      return [
        {
          kind: 'rail',
          label: 'Rainbow Rail',
          points: rainbowPts,
        },
        {
          kind: 'coping',
          label: 'Bank Coping',
          points: [
            [3.05, 1.46, -(halfWidth - 0.12)],
            [3.05, 1.46, halfWidth - 0.12],
          ],
        },
      ];
    }

    default:
      return [];
  }
}

/**
 * Transform a local point by ramp placement (x, z, rotation, scale) into park space.
 */
export function localToParkPoint(ramp, lx, ly, lz) {
  const s = ramp.scale ?? 1;
  const rot = ramp.rotation ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return [
    ramp.x + (lx * cos + lz * sin) * s,
    ly * s,
    ramp.z + (-lx * sin + lz * cos) * s,
  ];
}

/**
 * Sample the combined skatepark surface at park-local (wx, wz).
 * Returns the highest surface among all placed ramps, or the ground plane y = 0.
 */
export function sampleParkSurface(ramps, wx, wz) {
  let best = {
    y: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    surface: 'ground',
    isDeck: false,
    isLip: false,
    rampId: null,
    rampType: null,
  };

  for (let i = 0; i < ramps.length; i++) {
    const ramp = ramps[i];
    const s = ramp.scale ?? 1;
    const rot = ramp.rotation ?? 0;
    const dx = wx - ramp.x;
    const dz = wz - ramp.z;

    // Quick radial bounding rejection
    const fp = RAMP_CATALOG[ramp.type]?.footprint;
    if (!fp) continue;
    const maxR = Math.hypot(fp.halfX, fp.halfZ) * s + 0.2;
    if (dx * dx + dz * dz > maxR * maxR) continue;

    // Inverse rotate into ramp local space (matching localToParkPoint: Three.js Y-rotation)
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const lx = (dx * cos - dz * sin) / s;
    const lz = (dx * sin + dz * cos) / s;

    const hit = sampleRampLocal(ramp.type, lx, lz);
    if (!hit) continue;

    const worldY = hit.y * s;
    if (worldY > best.y || (worldY === best.y && best.surface === 'ground' && hit.surface !== 'gap')) {
      // Rotate normal back into park space
      const wnx = hit.nx * cos + hit.nz * sin;
      const wnz = -hit.nx * sin + hit.nz * cos;
      best = {
        y: worldY,
        nx: wnx,
        ny: hit.ny,
        nz: wnz,
        surface: hit.surface,
        isDeck: hit.isDeck,
        isLip: hit.isLip,
        rampId: ramp.id,
        rampType: ramp.type,
      };
    }
  }

  return best;
}

/**
 * Build flattened world-space rail segments for all placed ramps so grind detection is fast and exact.
 */
export function buildParkRails(ramps) {
  const allRails = [];
  for (const ramp of ramps) {
    const localRails = getRampLocalRails(ramp.type);
    for (let rIdx = 0; rIdx < localRails.length; rIdx++) {
      const r = localRails[rIdx];
      const worldPoints = r.points.map(([lx, ly, lz]) => localToParkPoint(ramp, lx, ly, lz));
      // Compute cumulative arc length for smooth spline traversal
      const lengths = [0];
      let totalLen = 0;
      for (let i = 1; i < worldPoints.length; i++) {
        const a = worldPoints[i - 1];
        const b = worldPoints[i];
        totalLen += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        lengths.push(totalLen);
      }
      allRails.push({
        id: `${ramp.id}-rail-${rIdx}`,
        rampId: ramp.id,
        kind: r.kind,
        label: r.label,
        points: worldPoints,
        lengths,
        totalLength: totalLen,
      });
    }
  }
  return allRails;
}

/**
 * Evaluate position and unit tangent at arc-length distance `s` along a rail polyline.
 */
export function evaluateRailAt(rail, s) {
  const dist = clamp(s, 0, rail.totalLength);
  const pts = rail.points;
  const lens = rail.lengths;

  for (let i = 0; i < pts.length - 1; i++) {
    if (dist <= lens[i + 1] || i === pts.length - 2) {
      const segLen = Math.max(1e-5, lens[i + 1] - lens[i]);
      const t = clamp((dist - lens[i]) / segLen, 0, 1);
      const a = pts[i];
      const b = pts[i + 1];
      return {
        x: a[0] + (b[0] - a[0]) * t,
        y: a[1] + (b[1] - a[1]) * t,
        z: a[2] + (b[2] - a[2]) * t,
        tx: (b[0] - a[0]) / segLen,
        ty: (b[1] - a[1]) / segLen,
        tz: (b[2] - a[2]) / segLen,
      };
    }
  }
  const p = pts[0];
  return { x: p[0], y: p[1], z: p[2], tx: 1, ty: 0, tz: 0 };
}

/**
 * Find the closest point on any rail polyline to (px, py, pz) within a capture radius.
 */
export function findNearestRail(rails, px, py, pz, maxDist = 0.55) {
  let best = null;
  let bestDistSq = maxDist * maxDist;

  for (const rail of rails) {
    const pts = rail.points;
    const lens = rail.lengths;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const abx = b[0] - a[0];
      const aby = b[1] - a[1];
      const abz = b[2] - a[2];
      const abLenSq = abx * abx + aby * aby + abz * abz;
      if (abLenSq < 1e-6) continue;

      const apx = px - a[0];
      const apy = py - a[1];
      const apz = pz - a[2];
      const t = clamp((apx * abx + apy * aby + apz * abz) / abLenSq, 0, 1);

      const cx = a[0] + abx * t;
      const cy = a[1] + aby * t;
      const cz = a[2] + abz * t;

      const dx = px - cx;
      const dy = py - cy;
      const dz = pz - cz;
      // Slightly more generous horizontally than below the rail
      const distSq = dx * dx + dy * dy * 1.15 + dz * dz;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        const segLen = Math.sqrt(abLenSq);
        best = {
          rail,
          s: lens[i] + segLen * t,
          x: cx,
          y: cy,
          z: cz,
          tx: abx / segLen,
          ty: aby / segLen,
          tz: abz / segLen,
          dist: Math.sqrt(distSq),
        };
      }
    }
  }
  return best;
}

export function degreesToRadians(deg) {
  return deg * DEG2RAD;
}
