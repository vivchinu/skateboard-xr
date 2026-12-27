import * as THREE from 'three';
import { EndlessCourseMath } from './endlessMath.js';

/**
 * 3D Visual Renderer for the Procedural Endless Side-Scroller Skate Course.
 * Builds exact height-matched 3D terrain ribbons, structural side skirts, stairs,
 * grindable tubular rails, glowing spinning golden skate stars, architectural
 * distance markers, and sunlit urban scenery props.
 */
export class EndlessCourseManager {
  constructor(parkRoot, textures) {
    this.parkRoot = parkRoot;
    this.math = new EndlessCourseMath();

    this.group = new THREE.Group();
    this.group.name = 'endless-course-root';
    this.group.visible = false;
    this.parkRoot.add(this.group);

    this.chunkMeshes = new Map();
    this.starMeshes = new Map();
    this._sceneryVisible = true;

    this.mats = {
      asphalt: new THREE.MeshStandardMaterial({
        map: textures.asphalt,
        roughness: 0.85,
        metalness: 0.03,
      }),
      birch: new THREE.MeshStandardMaterial({
        map: textures.birch,
        roughness: 0.62,
        metalness: 0.04,
      }),
      side: new THREE.MeshStandardMaterial({
        map: textures.sidePanel,
        roughness: 0.68,
        metalness: 0.08,
      }),
      railOrange: new THREE.MeshStandardMaterial({
        color: 0xff5a1f,
        roughness: 0.28,
        metalness: 0.78,
      }),
      railTeal: new THREE.MeshStandardMaterial({
        color: 0x00b894,
        roughness: 0.24,
        metalness: 0.8,
      }),
      railing: new THREE.MeshStandardMaterial({
        color: 0x1e242c,
        roughness: 0.45,
        metalness: 0.65,
      }),
      pitHazard: new THREE.MeshStandardMaterial({
        map: textures.gapStripe,
        roughness: 0.9,
      }),
      starGold: new THREE.MeshStandardMaterial({
        color: 0xffb703,
        emissive: 0xd97706,
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.82,
      }),
      sceneryWall: new THREE.MeshStandardMaterial({
        color: 0xd9d4ca,
        roughness: 0.88,
      }),
      sceneryAccent: new THREE.MeshStandardMaterial({
        color: 0x26313f,
        roughness: 0.7,
      }),
      foliage: new THREE.MeshStandardMaterial({
        color: 0x2b6e58,
        roughness: 0.78,
      }),
      trunk: new THREE.MeshStandardMaterial({
        color: 0x6b4f3a,
        roughness: 0.88,
      }),
    };
  }

  setActive(active, isMixedReality = false) {
    this.group.visible = active;
    this.setSceneryVisible(!isMixedReality);
    if (active && this.chunkMeshes.size === 0) {
      this.reset();
    }
  }

  setSceneryVisible(visible) {
    this._sceneryVisible = visible;
    for (const chunkObj of this.chunkMeshes.values()) {
      const scenery = chunkObj.getObjectByName('scenery-backdrop');
      if (scenery) scenery.visible = visible;
    }
  }

  reset() {
    for (const mesh of this.chunkMeshes.values()) {
      this.group.remove(mesh);
    }
    this.chunkMeshes.clear();
    this.starMeshes.clear();

    this.math.reset();
    for (const chunk of this.math.chunks) {
      this._mountChunk(chunk);
    }
  }

  update(skaterX, dt, timeSec) {
    if (!this.group.visible) return;

    const { added, removedIds } = this.math.ensureChunksAhead(skaterX);
    for (const id of removedIds) {
      const m = this.chunkMeshes.get(id);
      if (m) {
        this.group.remove(m);
        this.chunkMeshes.delete(id);
      }
      // Cleanup star references belonging to pruned chunks
      for (const [starId, mesh] of this.starMeshes.entries()) {
        if (mesh.userData.chunkId === id) {
          this.starMeshes.delete(starId);
        }
      }
    }
    for (const chunk of added) {
      this._mountChunk(chunk);
    }

    // Spin & gently bob active golden skate stars
    for (const [starId, mesh] of this.starMeshes.entries()) {
      if (!mesh.visible) continue;
      mesh.rotation.y += dt * 2.8;
      mesh.position.y = mesh.userData.baseY + Math.sin(timeSec * 3.5 + mesh.userData.phase) * 0.12;
    }
  }

  hideCollectedStars(pickedStars) {
    for (const s of pickedStars) {
      const mesh = this.starMeshes.get(s.id);
      if (mesh) mesh.visible = false;
    }
  }

  _mountChunk(chunk) {
    const cg = new THREE.Group();
    cg.name = chunk.id;

    // 1. Build exact solid track segments (splitting cleanly across pit gaps!)
    this._buildTrackSegments(cg, chunk);

    // 2. Build all grindable rails with support posts
    this._buildChunkRails(cg, chunk);

    // 3. Build glowing collectible golden skate stars
    for (const star of chunk.stars) {
      const starMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), this.mats.starGold);
      starMesh.scale.set(1, 1.25, 0.55);
      starMesh.position.set(star.x, star.y, star.z);
      starMesh.castShadow = true;
      starMesh.userData = { chunkId: chunk.id, baseY: star.y, phase: star.x * 0.4 };
      cg.add(starMesh);
      this.starMeshes.set(star.id, starMesh);
    }

    // 4. Add stylish background architectural scenery (automatically hidden in Mixed Reality passthrough)
    const scenery = this._buildChunkScenery(chunk);
    scenery.name = 'scenery-backdrop';
    scenery.visible = this._sceneryVisible;
    cg.add(scenery);

    this.group.add(cg);
    this.chunkMeshes.set(chunk.id, cg);
  }

  _buildTrackSegments(cg, chunk) {
    const step = 0.4;
    const hw = chunk.halfWidth;
    const floorDepth = -1.6;

    // Partition chunk into contiguous non-pit spans
    const spans = [];
    let current = [];
    for (let u = 0; u <= chunk.length + 0.001; u += step) {
      const cu = Math.min(chunk.length, u);
      const hit = this.math.sampleChunkLocal(chunk, cu);
      if (hit.isPit) {
        if (current.length >= 2) spans.push(current);
        current = [];
      } else {
        current.push({ x: chunk.startX + cu, y: hit.y, surface: hit.surface });
      }
    }
    if (current.length >= 2) spans.push(current);

    for (const pts of spans) {
      const segCount = pts.length - 1;
      const positions = [];
      const uvs = [];
      const indices = [];

      let arc = 0;
      for (let i = 0; i < pts.length; i++) {
        if (i > 0) arc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        const p = pts[i];
        positions.push(p.x, p.y, -hw);
        positions.push(p.x, p.y, hw);
        uvs.push(arc * 0.25, 0);
        uvs.push(arc * 0.25, 1);
      }
      for (let i = 0; i < segCount; i++) {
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

      const hasBirch = pts.some((p) => p.surface === 'birch');
      const topMesh = new THREE.Mesh(topGeo, hasBirch ? this.mats.birch : this.mats.asphalt);
      topMesh.receiveShadow = true;
      topMesh.castShadow = true;
      cg.add(topMesh);

      // Solid structural side facade facing the side-scroller camera (+Z) & rear (-Z)
      const shape = new THREE.Shape();
      shape.moveTo(pts[0].x, floorDepth);
      for (const p of pts) shape.lineTo(p.x, p.y);
      shape.lineTo(pts[pts.length - 1].x, floorDepth);
      shape.closePath();

      const frontSide = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.mats.side);
      frontSide.position.z = hw;
      frontSide.receiveShadow = true;
      frontSide.castShadow = true;
      cg.add(frontSide);

      const backMat = this.mats.side.clone();
      backMat.side = THREE.BackSide;
      const backSide = new THREE.Mesh(new THREE.ShapeGeometry(shape), backMat);
      backSide.position.z = -hw;
      cg.add(backSide);

      // End caps at gap cliffs so open urban canyons look architectural and sharp
      for (const endIdx of [0, pts.length - 1]) {
        const ep = pts[endIdx];
        const capH = ep.y - floorDepth;
        const capGeo = new THREE.PlaneGeometry(hw * 2, capH);
        capGeo.rotateY(endIdx === 0 ? -Math.PI / 2 : Math.PI / 2);
        const cap = new THREE.Mesh(capGeo, this.mats.side);
        cap.position.set(ep.x, floorDepth + capH / 2, 0);
        cg.add(cap);
      }
    }

    // Add yellow/black hazard pit floor below open gaps so players clearly spot jump canyons!
    if (chunk.type === 'gap_kicker' || chunk.type === 'mega_drop') {
      const gapStart = chunk.type === 'gap_kicker' ? chunk.startX + 8.2 : chunk.startX + 15.0;
      const gapLen = chunk.type === 'gap_kicker' ? 5.6 : 2.5;
      const pitGeo = new THREE.PlaneGeometry(gapLen, hw * 2);
      pitGeo.rotateX(-Math.PI / 2);
      const pitFloor = new THREE.Mesh(pitGeo, this.mats.pitHazard);
      pitFloor.position.set(gapStart + gapLen / 2, floorDepth + 0.02, 0);
      cg.add(pitFloor);
    }

    // Add visual stair treads on `stair_rail` chunk
    if (chunk.type === 'stair_rail') {
      const stepsCount = 10;
      const sx = chunk.startX + 11.8;
      const span = 7.4;
      const h = 1.62;
      for (let i = 0; i < stepsCount; i++) {
        const treadW = span / stepsCount;
        const treadH = h * (1 - i / stepsCount);
        const stepMesh = new THREE.Mesh(
          new THREE.BoxGeometry(treadW, 0.14, hw * 1.96),
          this.mats.sceneryWall
        );
        stepMesh.position.set(sx + treadW * (i + 0.5), treadH - 0.08, 0);
        stepMesh.receiveShadow = true;
        cg.add(stepMesh);
      }
    }
  }

  _buildChunkRails(cg, chunk) {
    for (const r of chunk.rails) {
      const vecPts = r.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const isRainbow = r.label === 'Rainbow Rail' || r.label === 'Sky Rail';
      const mat = isRainbow ? this.mats.railTeal : this.mats.railOrange;
      const radius = 0.042;

      if (vecPts.length > 2 && r.label === 'Rainbow Rail') {
        const curve = new THREE.CatmullRomCurve3(vecPts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, radius, 12, false), mat);
        tube.castShadow = true;
        cg.add(tube);
        for (const f of [0.05, 0.5, 0.95]) {
          const p = curve.getPoint(f);
          const surf = this.math.sampleSurface(p.x);
          const base = surf.isPit ? -1.4 : surf.y;
          const postH = Math.max(0.1, p.y - base);
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, postH, 8), this.mats.railing);
          post.position.set(p.x, base + postH / 2, p.z);
          cg.add(post);
        }
      } else {
        for (let i = 0; i < vecPts.length - 1; i++) {
          const a = vecPts[i];
          const b = vecPts[i + 1];
          const dir = new THREE.Vector3().subVectors(b, a);
          const len = dir.length();
          if (len < 1e-4) continue;
          const seg = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 12), mat);
          seg.position.copy(a).add(b).multiplyScalar(0.5);
          seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
          seg.castShadow = true;
          cg.add(seg);
        }
        for (const p of vecPts) {
          const surf = this.math.sampleSurface(p.x);
          const base = surf.isPit ? -1.4 : surf.y;
          const postH = Math.max(0.12, p.y - base);
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, postH, 8), this.mats.railing);
          post.position.set(p.x, base + postH / 2, p.z);
          cg.add(post);
        }
      }
    }
  }

  _buildChunkScenery(chunk) {
    const bg = new THREE.Group();
    const midX = chunk.startX + chunk.length * 0.5;

    // Low concrete promenade wall behind the track (-Z)
    const wall = new THREE.Mesh(new THREE.BoxGeometry(chunk.length, 1.35, 0.45), this.mats.sceneryWall);
    wall.position.set(midX, -0.65, -3.5);
    wall.receiveShadow = true;
    bg.add(wall);

    // Architectural sunlit brutalist blocks / coastal palm-cypress silhouettes along background
    const blockH = 2.6 + ((chunk.index * 17) % 5) * 0.9;
    const blockW = 3.2 + ((chunk.index * 11) % 3) * 1.4;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(blockW, blockH, 2.2), this.mats.sceneryWall);
    pillar.position.set(midX - 4, blockH / 2 - 1.4, -7.2);
    bg.add(pillar);

    // Accent stripe banner on backdrop building
    const band = new THREE.Mesh(new THREE.BoxGeometry(blockW + 0.06, 0.32, 2.26), this.mats.railOrange);
    band.position.set(midX - 4, blockH - 2.0, -7.2);
    bg.add(band);

    // Stylized California cypress / tree silhouettes
    for (const offset of [2.5, chunk.length - 5.5]) {
      const tx = chunk.startX + offset;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 2.4, 8), this.mats.trunk);
      trunk.position.set(tx, 0.2, -5.0);
      bg.add(trunk);

      const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.92, 3.2, 10), this.mats.foliage);
      canopy.position.set(tx, 2.4, -5.0);
      bg.add(canopy);
    }

    // Modern skatepark street lamp post
    const lampX = chunk.startX + chunk.length * 0.72;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 5.2, 8), this.mats.sceneryAccent);
    pole.position.set(lampX, 1.8, -3.2);
    bg.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.3), this.mats.sceneryAccent);
    arm.position.set(lampX, 4.35, -2.6);
    bg.add(arm);

    return bg;
  }
}
