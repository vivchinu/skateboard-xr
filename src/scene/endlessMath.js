/**
 * Pure mathematical procedural Endless 3D Side-Scroller Skate Course generator.
 * Streams infinite varied skate chunks along +X with exact analytical height/normal
 * sampling, open urban pit gaps, grindable handrails & sky-rails, and collectible skate stars.
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

const CHUNK_SEQUENCE_POOL = [
  'rollers',
  'gap_kicker',
  'stair_rail',
  'split_skyrail',
  'rainbow_plaza',
  'mega_drop',
];

export class EndlessCourseMath {
  constructor() {
    this.chunks = [];
    this.rails = [];
    this.stars = [];
    this._nextStartX = -10;
    this._chunkIndex = 0;
    this._starId = 1;
    this._lastArchetype = '';
  }

  reset() {
    this.chunks = [];
    this.rails = [];
    this.stars = [];
    this._nextStartX = -10;
    this._chunkIndex = 0;
    this._starId = 1;
    this._lastArchetype = '';
    this.ensureChunksAhead(0);
  }

  /**
   * Streams new chunks ahead of `skaterX` and prunes old chunks far behind.
   * Returns `{ added, removedIds }` so the 3D renderer can sync meshes cleanly.
   */
  ensureChunksAhead(skaterX, lookahead = 95, keepBehind = 32) {
    const added = [];
    const removedIds = [];

    // Prune chunks well behind skater
    while (this.chunks.length > 0 && this.chunks[0].endX < skaterX - keepBehind) {
      const old = this.chunks.shift();
      removedIds.push(old.id);
    }

    // Generate new chunks ahead
    while (this._nextStartX < skaterX + lookahead) {
      const chunk = this._generateNextChunk();
      this.chunks.push(chunk);
      added.push(chunk);
    }

    if (added.length > 0 || removedIds.length > 0) {
      this._rebuildActiveRailsAndStars();
    }

    return { added, removedIds };
  }

  _generateNextChunk() {
    const idx = this._chunkIndex++;
    const startX = this._nextStartX;
    let type = 'runway';

    if (idx === 0) {
      type = 'runway';
    } else if (idx === 1) {
      type = 'rollers';
    } else if (idx === 2) {
      type = 'gap_kicker';
    } else if (idx === 3) {
      type = 'stair_rail';
    } else {
      // Deterministic-feeling varied mix avoiding back-to-back repeats
      const candidates = CHUNK_SEQUENCE_POOL.filter((t) => t !== this._lastArchetype);
      type = candidates[Math.floor(Math.random() * candidates.length)];
    }
    this._lastArchetype = type;

    const length =
      type === 'runway'
        ? 24
        : type === 'gap_kicker'
          ? 24
          : type === 'split_skyrail' || type === 'mega_drop'
            ? 28
            : 26;

    const endX = startX + length;
    this._nextStartX = endX;

    const id = `endless-chunk-${idx}`;
    const rails = this._buildChunkRails(id, type, startX, length);
    const stars = this._buildChunkStars(id, type, startX, length);

    return {
      id,
      index: idx,
      type,
      startX,
      endX,
      length,
      halfWidth: 2.35,
      rails,
      stars,
    };
  }

  _buildChunkRails(chunkId, type, sx, len) {
    const list = [];
    const pushRail = (label, kind, points) => {
      const lengths = [0];
      let totalLength = 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        totalLength += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        lengths.push(totalLength);
      }
      list.push({
        id: `${chunkId}-rail-${list.length}`,
        rampId: chunkId,
        kind,
        label,
        points,
        lengths,
        totalLength,
      });
    };

    if (type === 'runway') {
      pushRail('Flatbar Rail', 'rail', [
        [sx + 13.5, 0.52, 0],
        [sx + 20.5, 0.52, 0],
      ]);
    } else if (type === 'stair_rail') {
      // Elevated flat approach rail descending cleanly down the 10-stair drop!
      pushRail('Stair Handrail', 'rail', [
        [sx + 8.5, 2.08, 0],
        [sx + 11.8, 2.08, 0],
        [sx + 18.8, 0.45, 0],
      ]);
    } else if (type === 'split_skyrail') {
      // High bonus sky-rail soaring over the lower speed wave!
      pushRail('Sky Rail', 'rail', [
        [sx + 7.2, 2.15, 0],
        [sx + 14.5, 2.55, 0],
        [sx + 22.0, 2.15, 0],
      ]);
    } else if (type === 'rainbow_plaza') {
      const pts = [];
      const steps = 12;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = sx + 6.5 + t * 11.5;
        const y = 0.55 + Math.sin(t * Math.PI) * 1.48;
        pts.push([x, y, 0]);
      }
      pushRail('Rainbow Rail', 'rail', pts);
    } else if (type === 'mega_drop') {
      // Rooftop coping edge rail before the big drop!
      pushRail('Rooftop Ledge', 'ledge', [
        [sx + 8.2, 2.38, 0],
        [sx + 14.8, 2.38, 0],
      ]);
    } else if (type === 'gap_kicker') {
      // Optional high rail floating slightly past the gap lip
      pushRail('Gap Transfer Rail', 'rail', [
        [sx + 15.6, 1.56, 0],
        [sx + 21.5, 0.65, 0],
      ]);
    }

    return list;
  }

  _buildChunkStars(chunkId, type, sx) {
    const stars = [];
    const addStar = (x, y) => {
      stars.push({
        id: `star-${this._starId++}`,
        chunkId,
        x,
        y,
        z: 0,
        collected: false,
      });
    };

    if (type === 'rollers') {
      for (let i = 0; i < 4; i++) addStar(sx + 6 + i * 3.8, 1.55 + (i % 2) * 0.65);
    } else if (type === 'gap_kicker') {
      // High arc of 4 stars directly across the open pit gap
      addStar(sx + 9.2, 2.25);
      addStar(sx + 11.0, 2.85);
      addStar(sx + 12.8, 2.75);
      addStar(sx + 14.4, 2.1);
    } else if (type === 'stair_rail') {
      addStar(sx + 10.5, 2.65);
      addStar(sx + 13.5, 2.2);
      addStar(sx + 16.5, 1.5);
    } else if (type === 'split_skyrail') {
      // Generous reward stars lining the elevated sky rail!
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        addStar(sx + 8.5 + t * 12.2, 2.85 + Math.sin(t * Math.PI) * 0.45);
      }
    } else if (type === 'rainbow_plaza') {
      for (let i = 0; i < 4; i++) {
        const t = (i + 0.5) / 4;
        addStar(sx + 6.5 + t * 11.5, 1.35 + Math.sin(t * Math.PI) * 1.45);
      }
    } else if (type === 'mega_drop') {
      addStar(sx + 11.5, 3.0);
      addStar(sx + 15.8, 3.35);
      addStar(sx + 18.4, 2.55);
      addStar(sx + 21.0, 1.4);
    }

    return stars;
  }

  _rebuildActiveRailsAndStars() {
    this.rails = [];
    this.stars = [];
    for (const chunk of this.chunks) {
      for (const r of chunk.rails) this.rails.push(r);
      for (const st of chunk.stars) this.stars.push(st);
    }
  }

  /**
   * Sample exact height, unit normal, and pit/lip metadata at world X for a given chunk.
   */
  sampleChunkLocal(chunk, u) {
    const len = chunk.length;
    const t = clamp(u / len, 0, 1);

    switch (chunk.type) {
      case 'runway': {
        // Gentle warmup bump between u=5..11
        if (u >= 5 && u <= 11) {
          const p = (u - 8) / 3;
          const amp = 0.48;
          const y = amp * 0.5 * (1 + Math.cos(Math.PI * p));
          const dydx = (-amp * 0.5 * Math.PI * Math.sin(Math.PI * p)) / 3;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
        }
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
      }

      case 'rollers': {
        // Two juicy pumpable skate hills!
        const evalWave = (center, halfSpan, amp) => {
          const p = (u - center) / halfSpan;
          const y = amp * 0.5 * (1 + Math.cos(Math.PI * p));
          const dydx = (-amp * 0.5 * Math.PI * Math.sin(Math.PI * p)) / halfSpan;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'concrete', isLip: Math.abs(p) < 0.12, isDeck: false, isPit: false };
        };
        if (u >= 2 && u <= 12) return evalWave(7, 5, 1.05);
        if (u >= 13 && u <= 24) return evalWave(18.5, 5.5, 1.38);
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
      }

      case 'gap_kicker': {
        // Takeoff kicker [2.5, 8.2] -> OPEN URBAN GAP PIT (8.2, 13.8) -> Catch landing [13.8, 22.5]
        if (u >= 2.5 && u <= 8.2) {
          const kLen = 5.7;
          const kt = (u - 2.5) / kLen;
          const h = 1.48;
          const y = h * Math.pow(kt, 1.65);
          const dydx = (h * 1.65 * Math.pow(Math.max(kt, 0.001), 0.65)) / kLen;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'birch', isLip: kt > 0.85, isDeck: false, isPit: false };
        }
        if (u > 8.2 && u < 13.8) {
          // Deep sunken pit gap — clear it in mid-air!
          return { y: -1.8, nx: 0, ny: 1, nz: 0, surface: 'pit', isLip: false, isDeck: false, isPit: true };
        }
        if (u >= 13.8 && u <= 22.2) {
          const lLen = 8.4;
          const lt = (u - 13.8) / lLen;
          const h = 1.42;
          const y = h * 0.5 * (1 + Math.cos(Math.PI * lt));
          const dydx = (-h * 0.5 * Math.PI * Math.sin(Math.PI * lt)) / lLen;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'birch', isLip: false, isDeck: lt < 0.08, isPit: false };
        }
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
      }

      case 'stair_rail': {
        // Smooth bank up [1.5, 8.0] -> flat deck [8.0, 11.8] -> steep 10-stair rollout [11.8, 19.2]
        const h = 1.62;
        if (u >= 1.5 && u <= 8.0) {
          const bt = (u - 1.5) / 6.5;
          const y = h * 0.5 * (1 - Math.cos(Math.PI * bt));
          const dydx = (h * 0.5 * Math.PI * Math.sin(Math.PI * bt)) / 6.5;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'concrete', isLip: false, isDeck: false, isPit: false };
        }
        if (u > 8.0 && u <= 11.8) {
          return { y: h, nx: 0, ny: 1, nz: 0, surface: 'deck', isLip: u > 11.3, isDeck: true, isPit: false };
        }
        if (u > 11.8 && u <= 19.2) {
          const st = (u - 11.8) / 7.4;
          const y = h * (1 - st);
          const slope = -h / 7.4;
          const nLen = Math.hypot(slope, 1);
          return { y, nx: -slope / nLen, ny: 1 / nLen, nz: 0, surface: 'stairs', isLip: false, isDeck: false, isPit: false };
        }
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
      }

      case 'split_skyrail': {
        // Launch kicker [2.0, 6.6] to reach the elevated Sky Rail, plus smooth lower rolling wave underneath
        if (u >= 2.0 && u <= 6.6) {
          const kt = (u - 2.0) / 4.6;
          const h = 1.25;
          const y = h * Math.pow(kt, 1.55);
          const dydx = (h * 1.55 * Math.pow(Math.max(kt, 0.001), 0.55)) / 4.6;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'birch', isLip: kt > 0.85, isDeck: false, isPit: false };
        }
        if (u >= 11.0 && u <= 23.0) {
          const p = (u - 17.0) / 6.0;
          const amp = 0.78;
          const y = amp * 0.5 * (1 + Math.cos(Math.PI * p));
          const dydx = (-amp * 0.5 * Math.PI * Math.sin(Math.PI * p)) / 6.0;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'concrete', isLip: false, isDeck: false, isPit: false };
        }
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
      }

      case 'rainbow_plaza': {
        // Mini kicker launch into rainbow arch rail + spine transfer at the exit!
        if (u >= 2.5 && u <= 6.2) {
          const kt = (u - 2.5) / 3.7;
          const h = 0.75;
          const y = h * kt * kt;
          const dydx = (2 * h * kt) / 3.7;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'birch', isLip: kt > 0.85, isDeck: false, isPit: false };
        }
        if (u >= 19.0 && u <= 24.5) {
          const p = (u - 21.75) / 2.75;
          const amp = 1.08;
          const y = amp * 0.5 * (1 + Math.cos(Math.PI * p));
          const dydx = (-amp * 0.5 * Math.PI * Math.sin(Math.PI * p)) / 2.75;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'birch', isLip: Math.abs(p) < 0.12, isDeck: false, isPit: false };
        }
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
      }

      case 'mega_drop': {
        // Steep bank up [1.5, 8.2] -> high rooftop [8.2, 15.0] -> thrilling drop gap (15.0, 17.6) -> steep catch landing [17.6, 26.2]
        const h = 2.15;
        if (u >= 1.5 && u <= 8.2) {
          const bt = (u - 1.5) / 6.7;
          const y = h * 0.5 * (1 - Math.cos(Math.PI * bt));
          const dydx = (h * 0.5 * Math.PI * Math.sin(Math.PI * bt)) / 6.7;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'concrete', isLip: false, isDeck: false, isPit: false };
        }
        if (u > 8.2 && u <= 15.0) {
          return { y: h, nx: 0, ny: 1, nz: 0, surface: 'deck', isLip: u > 14.3, isDeck: true, isPit: false };
        }
        if (u > 15.0 && u < 17.5) {
          // Exciting drop chasm — launch or roll off the rooftop onto the catch bank!
          return { y: -1.6, nx: 0, ny: 1, nz: 0, surface: 'pit', isLip: false, isDeck: false, isPit: true };
        }
        if (u >= 17.5 && u <= 26.2) {
          const ct = (u - 17.5) / 8.7;
          const y = 1.65 * 0.5 * (1 + Math.cos(Math.PI * ct));
          const dydx = (-1.65 * 0.5 * Math.PI * Math.sin(Math.PI * ct)) / 8.7;
          const nLen = Math.hypot(dydx, 1);
          return { y, nx: -dydx / nLen, ny: 1 / nLen, nz: 0, surface: 'birch', isLip: false, isDeck: false, isPit: false };
        }
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false };
      }

      default:
        return { y: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', isLip: false, isDeck: false, isPit: false, t };
    }
  }

  sampleSurface(x) {
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      if (x >= c.startX && x <= c.endX) {
        const hit = this.sampleChunkLocal(c, x - c.startX);
        return { ...hit, rampId: c.id, rampType: c.type };
      }
    }
    return {
      y: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      surface: 'asphalt',
      isLip: false,
      isDeck: false,
      isPit: false,
      rampId: null,
      rampType: 'endless',
    };
  }

  /**
   * Checks if any uncollected golden stars are within pickup radius of the skater.
   */
  collectStarsNear(x, y, z, radius = 0.95) {
    const picked = [];
    const rSq = radius * radius;
    for (const star of this.stars) {
      if (star.collected) continue;
      const dx = x - star.x;
      const dy = y + 0.7 - star.y; // check around skater chest/board center
      const dz = z - star.z;
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        star.collected = true;
        picked.push(star);
      }
    }
    return picked;
  }
}
