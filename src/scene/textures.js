import * as THREE from 'three';

/**
 * Generates procedural canvas textures for birch skate ramps, poured concrete,
 * grip tape, street-art deck graphics, woven skate hoodie graphics, asphalt street lanes,
 * and hazard gap stripes.
 */
export function createParkTextures() {
  return {
    birch: makeBirchPlywoodTexture(),
    concrete: makeConcreteTexture(),
    asphalt: makeAsphaltTexture(),
    sidePanel: makeSidePanelTexture(),
    gripTape: makeGripTapeTexture(),
    deckGraphic: makeDeckGraphicTexture(),
    gapStripe: makeGapStripeTexture(),
    hoodieFabric: makeHoodieTexture(),
    jeansFabric: makeDenimTexture(),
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

  ctx.fillStyle = '#DFC49C';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 160; i++) {
    const y = Math.random() * 512;
    const h = 1 + Math.random() * 2.5;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(165, 126, 78, 0.13)' : 'rgba(255, 244, 222, 0.14)';
    ctx.fillRect(0, y, 512, h);
  }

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

  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 175 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgba(${v}, ${v - 2}, ${v - 6}, 0.28)`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(92, 96, 102, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);
  ctx.strokeRect(256, 1, 255, 254);
  ctx.strokeRect(1, 256, 254, 255);
  ctx.strokeRect(256, 256, 255, 255);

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

function makeAsphaltTexture() {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');

  // Sun-bleached boardwalk concrete / skate lane for Endless 3D Side-Scroller
  ctx.fillStyle = '#C8C5BD';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 145 + Math.floor(Math.random() * 68);
    ctx.fillStyle = `rgba(${v}, ${v - 2}, ${v - 5}, 0.32)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Painted street lane stripes along top & bottom edges
  ctx.fillStyle = '#FF5A1F';
  ctx.fillRect(0, 18, 512, 16);
  ctx.fillStyle = '#1E242C';
  ctx.fillRect(0, 476, 512, 18);

  // Dashed center flow guide
  ctx.fillStyle = 'rgba(255, 250, 240, 0.45)';
  for (let x = 20; x < 512; x += 96) {
    ctx.fillRect(x, 250, 52, 10);
  }

  // Expansion seams
  ctx.strokeStyle = 'rgba(72, 76, 84, 0.32)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSidePanelTexture() {
  const canvas = makeCanvas(512, 256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252B33';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let x = 0; x < 512; x += 32) {
    ctx.fillRect(x, 0, 4, 256);
  }

  ctx.fillStyle = '#FF5A1F';
  ctx.fillRect(0, 14, 512, 16);
  ctx.fillStyle = '#F4EFE6';
  ctx.fillRect(0, 34, 512, 6);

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

  ctx.fillStyle = '#191C21';
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    const b = 32 + Math.floor(Math.random() * 52);
    ctx.fillStyle = `rgb(${b},${b},${b + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Twin racing grip cut lines near nose so direction is super readable
  ctx.fillStyle = '#FF5A1F';
  ctx.fillRect(16, 94, 224, 16);
  ctx.fillStyle = '#F4EFE6';
  ctx.fillRect(16, 116, 224, 6);

  // Silver hardware bolt dots (4 front, 4 back)
  ctx.fillStyle = '#CBD5E1';
  for (const by of [138, 162, 350, 374]) {
    for (const bx of [98, 158]) {
      ctx.beginPath();
      ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDeckGraphicTexture() {
  const canvas = makeCanvas(256, 512);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#F4EDE2';
  ctx.fillRect(0, 0, 256, 512);

  ctx.fillStyle = '#181E27';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(256, 0);
  ctx.lineTo(256, 170);
  ctx.lineTo(0, 236);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FF5A1F';
  ctx.beginPath();
  ctx.moveTo(0, 206);
  ctx.lineTo(256, 140);
  ctx.lineTo(256, 308);
  ctx.lineTo(0, 372);
  ctx.closePath();
  ctx.fill();

  // Rising sun & teal wave skate-art emblem
  ctx.fillStyle = '#00B894';
  ctx.beginPath();
  ctx.arc(128, 256, 66, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFB703';
  ctx.beginPath();
  ctx.arc(128, 256, 36, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#181E27';
  ctx.fillRect(0, 412, 256, 28);
  ctx.fillStyle = '#FF5A1F';
  ctx.fillRect(0, 446, 256, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGapStripeTexture() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252A32';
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

function makeHoodieTexture() {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d');

  // Rich sunset-terracotta streetwear fleece base
  ctx.fillStyle = '#F0511C';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle knit cotton weave texture
  for (let i = 0; i < 3800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(60, 14, 0, 0.06)';
    ctx.fillRect(x, y, 3, 1.5);
  }

  // Colorblock upper yoke in crisp asphalt charcoal + cream & teal athletic piping
  ctx.fillStyle = '#1E242E';
  ctx.fillRect(0, 0, 512, 130);
  ctx.fillStyle = '#F6F2E8';
  ctx.fillRect(0, 130, 512, 14);
  ctx.fillStyle = '#00B894';
  ctx.fillRect(0, 144, 512, 24);

  // Subtle center back/front skate crest motif
  ctx.strokeStyle = 'rgba(246, 242, 232, 0.85)';
  ctx.lineWidth = 6;
  ctx.strokeRect(204, 214, 104, 104);
  ctx.fillStyle = '#1E242E';
  ctx.fillRect(216, 226, 80, 80);
  ctx.fillStyle = '#FFB703';
  ctx.beginPath();
  ctx.moveTo(256, 240);
  ctx.lineTo(284, 292);
  ctx.lineTo(228, 292);
  ctx.closePath();
  ctx.fill();

  // Ribbed hem at bottom
  ctx.fillStyle = '#1E242E';
  ctx.fillRect(0, 456, 512, 56);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDenimTexture() {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d');

  // Deep washed slate-indigo skate cargo denim
  ctx.fillStyle = '#253142';
  ctx.fillRect(0, 0, 256, 256);

  // Twill diagonal weave
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  for (let i = -256; i < 512; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }

  // Contrast golden-tan double stitch line
  ctx.strokeStyle = 'rgba(232, 179, 84, 0.45)';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
