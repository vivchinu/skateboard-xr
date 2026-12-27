import * as THREE from 'three';

/**
 * Generates crisp procedural canvas textures for birch skate ramps, poured concrete,
 * grip tape, brushed steel coping, hazard gap stripes, and a custom street-art skateboard deck.
 */
export function createParkTextures() {
  return {
    birch: makeBirchPlywoodTexture(),
    concrete: makeConcreteTexture(),
    sidePanel: makeSidePanelTexture(),
    gripTape: makeGripTapeTexture(),
    deckGraphic: makeDeckGraphicTexture(),
    gapStripe: makeGapStripeTexture(),
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeBirchPlywoodTexture() {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');

  // Warm skatepark birch base
  ctx.fillStyle = '#DFC49C';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle wood grain lines
  for (let i = 0; i < 160; i++) {
    const y = Math.random() * 512;
    const h = 1 + Math.random() * 2.5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(165, 126, 78, 0.13)' : 'rgba(255, 244, 222, 0.14)';
    ctx.fillRect(0, y, 512, h);
  }

  // Plywood sheet seams (Skatelite / birch panels)
  ctx.strokeStyle = 'rgba(110, 82, 50, 0.28)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Subtle dark wheel scuff streaks for authentic skatepark wear
  ctx.strokeStyle = 'rgba(42, 36, 30, 0.08)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 18; i++) {
    const sx = Math.random() * 512;
    const sy = Math.random() * 512;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + 30, sy + (Math.random() - 0.5) * 40, sx + 75, sy + (Math.random() - 0.5) * 20);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeConcreteTexture() {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#D5D2CA';
  ctx.fillRect(0, 0, 512, 512);

  // Fine aggregate speckle
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 175 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgba(${v}, ${v - 2}, ${v - 6}, 0.28)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Architectural concrete slab expansion joints
  ctx.strokeStyle = 'rgba(92, 96, 102, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);
  ctx.strokeRect(256, 1, 255, 254);
  ctx.strokeRect(1, 256, 254, 255);
  ctx.strokeRect(256, 256, 255, 255);

  // Subtle sunlit sheen variation across slabs
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fillRect(2, 2, 252, 252);
  ctx.fillStyle = 'rgba(40, 45, 52, 0.04)';
  ctx.fillRect(257, 257, 253, 253);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSidePanelTexture() {
  const canvas = makeCanvas(512, 256);
  const ctx = canvas.getContext('2d');

  // Deep architectural charcoal timber panel
  ctx.fillStyle = '#252B33';
  ctx.fillRect(0, 0, 512, 256);

  // Vertical structural ribbing lines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let x = 0; x < 512; x += 32) {
    ctx.fillRect(x, 0, 4, 256);
  }

  // Bold orange & cream street-park graphic stripe along top trim
  ctx.fillStyle = '#FF5A1F';
  ctx.fillRect(0, 14, 512, 16);
  ctx.fillStyle = '#F4EFE6';
  ctx.fillRect(0, 34, 512, 6);

  // Subtle stencil mark
  ctx.fillStyle = 'rgba(244, 239, 230, 0.14)';
  ctx.font = '700 44px system-ui, sans-serif';
  ctx.fillText('XR // PARK', 24, 155);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGripTapeTexture() {
  const canvas = makeCanvas(256, 512);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1B1E23';
  ctx.fillRect(0, 0, 256, 512);

  // Coarse sandpaper grit
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const b = 35 + Math.floor(Math.random() * 48);
    ctx.fillStyle = `rgb(${b},${b},${b + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Clean minimalist orange grip-stripe near nose so rider direction is immediately readable
  ctx.fillStyle = '#FF5A1F';
  ctx.fillRect(16, 98, 224, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDeckGraphicTexture() {
  const canvas = makeCanvas(256, 512);
  const ctx = canvas.getContext('2d');

  // Warm maple/cream street art graphic
  ctx.fillStyle = '#F4EDE2';
  ctx.fillRect(0, 0, 256, 512);

  // Diagonal geometric color blocks (burnt orange, charcoal, teal, ochre)
  ctx.fillStyle = '#1C222B';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(256, 0);
  ctx.lineTo(256, 175);
  ctx.lineTo(0, 240);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FF5A1F';
  ctx.beginPath();
  ctx.moveTo(0, 210);
  ctx.lineTo(256, 145);
  ctx.lineTo(256, 305);
  ctx.lineTo(0, 365);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#00B894';
  ctx.beginPath();
  ctx.arc(128, 256, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F4EDE2';
  ctx.beginPath();
  ctx.arc(128, 256, 26, 0, Math.PI * 2);
  ctx.fill();

  // Bold stripe at tail
  ctx.fillStyle = '#1C222B';
  ctx.fillRect(0, 420, 256, 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGapStripeTexture() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#2A3038';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#F59E0B';
  for (let i = -256; i < 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 28, 0);
    ctx.lineTo(i + 28 + 256, 256);
    ctx.lineTo(i + 256, 256);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
