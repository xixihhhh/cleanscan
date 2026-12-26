import { QuadPoints, RGBAImage, clampByte, createSolidImage } from './types.js';
import { drawBitmapText } from './composer.js';
import { unwarpPerspective } from './perspective.js';

export type DemoDocumentKind = 'math-exam' | 'stamped-contract' | 'physics-notes';

export interface GeneratedDemo {
  kind: DemoDocumentKind;
  nameEn: string;
  nameZh: string;
  image: RGBAImage;
  recommendedQuad?: QuadPoints;
}

/** Alpha-blend a single pixel onto an RGBAImage. */
function blendPixel(
  img: RGBAImage,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  alpha = 1
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || ix >= img.width || iy < 0 || iy >= img.height) return;
  const i = (iy * img.width + ix) * 4;
  const a = Math.max(0, Math.min(1, alpha));
  img.data[i] = clampByte(img.data[i] * (1 - a) + r * a);
  img.data[i + 1] = clampByte(img.data[i + 1] * (1 - a) + g * a);
  img.data[i + 2] = clampByte(img.data[i + 2] * (1 - a) + b * a);
  img.data[i + 3] = 255;
}

/** Draw an anti-aliased thick line segment directly on RGBAImage. */
function drawThickLine(
  img: RGBAImage,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  r: number,
  g: number,
  b: number,
  alpha = 1
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist * 1.4));
  const rad = thickness * 0.5;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    const xMin = Math.floor(cx - rad - 1);
    const xMax = Math.ceil(cx + rad + 1);
    const yMin = Math.floor(cy - rad - 1);
    const yMax = Math.ceil(cy + rad + 1);
    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= rad + 0.6) {
          const edge = d <= rad - 0.5 ? 1 : Math.max(0, 1 - (d - (rad - 0.5)) / 1.1);
          blendPixel(img, x, y, r, g, b, alpha * edge);
        }
      }
    }
  }
}

/** Draw a smooth polyline (simulating handwriting strokes). */
function drawPolyline(
  img: RGBAImage,
  pts: Array<[number, number]>,
  thickness: number,
  r: number,
  g: number,
  b: number,
  alpha = 0.92
): void {
  for (let i = 1; i < pts.length; i++) {
    drawThickLine(img, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], thickness, r, g, b, alpha);
  }
}

/** Draw a realistic circular crimson official seal directly onto RGBAImage. */
function drawOfficialSealPure(
  img: RGBAImage,
  cx: number,
  cy: number,
  radius: number
): void {
  const sealR = 208;
  const sealG = 28;
  const sealB = 34;

  // Outer thick border ring + inner hairline ring
  const outerThick = Math.max(3, radius * 0.085);
  const innerR = radius * 0.85;
  const x0 = Math.max(0, Math.floor(cx - radius - outerThick));
  const x1 = Math.min(img.width - 1, Math.ceil(cx + radius + outerThick));
  const y0 = Math.max(0, Math.floor(cy - radius - outerThick));
  const y1 = Math.min(img.height - 1, Math.ceil(cy + radius + outerThick));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (Math.abs(d - radius) <= outerThick * 0.55) {
        blendPixel(img, x, y, sealR, sealG, sealB, 0.92);
      } else if (Math.abs(d - innerR) <= Math.max(1.2, outerThick * 0.2)) {
        blendPixel(img, x, y, sealR, sealG, sealB, 0.78);
      }
    }
  }

  // Central 5-pointed star
  const starOuter = radius * 0.34;
  const starInner = radius * 0.14;
  const starPts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? starOuter : starInner;
    starPts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr]);
  }
  // Scanline fill star
  const sMinY = Math.floor(cy - starOuter);
  const sMaxY = Math.ceil(cy + starOuter);
  for (let y = sMinY; y <= sMaxY; y++) {
    const nodes: number[] = [];
    for (let i = 0, j = starPts.length - 1; i < starPts.length; j = i++) {
      const [xi, yi] = starPts[i];
      const [xj, yj] = starPts[j];
      if ((yi < y && yj >= y) || (yj < y && yi >= y)) {
        nodes.push(xi + ((y - yi) / (yj - yi)) * (xj - xi));
      }
    }
    nodes.sort((a, b) => a - b);
    for (let k = 0; k < nodes.length - 1; k += 2) {
      for (let x = Math.ceil(nodes[k]); x <= Math.floor(nodes[k + 1]); x++) {
        blendPixel(img, x, y, sealR, sealG, sealB, 0.9);
      }
    }
  }

  // Curved stamp blocks along the upper 240° arc (simulating curved official seal text)
  const glyphCount = 11;
  const textR = radius * 0.65;
  for (let i = 0; i < glyphCount; i++) {
    const ang = -Math.PI * 1.18 + (i / (glyphCount - 1)) * Math.PI * 1.36;
    const gx = cx + Math.cos(ang) * textR;
    const gy = cy + Math.sin(ang) * textR;
    const tangX = -Math.sin(ang);
    const tangY = Math.cos(ang);
    const radX = Math.cos(ang);
    const radY = Math.sin(ang);
    const sz = radius * 0.085;
    drawThickLine(
      img,
      gx - tangX * sz,
      gy - tangY * sz,
      gx + tangX * sz,
      gy + tangY * sz,
      Math.max(2, radius * 0.042),
      sealR,
      sealG,
      sealB,
      0.86
    );
    drawThickLine(
      img,
      gx - radX * sz * 0.85,
      gy - radY * sz * 0.85,
      gx + radX * sz * 0.85,
      gy + radY * sz * 0.85,
      Math.max(1.8, radius * 0.036),
      sealR,
      sealG,
      sealB,
      0.86
    );
  }

  // Bottom registration serial strip
  drawBitmapText(
    img,
    'OFFICIAL',
    cx - 24,
    cy + radius * 0.48,
    1,
    sealR,
    sealG,
    sealB
  );
}

/** Apply realistic warm desk paper tone + diagonal phone shadow + paper grain. */
function applyRealisticLightingAndShadow(
  img: RGBAImage,
  kind: DemoDocumentKind
): void {
  const { width, height, data } = img;
  // Deterministic PRNG for repeatable subtle paper fiber grain
  let seed = kind === 'math-exam' ? 1337 : kind === 'stamped-contract' ? 4242 : 7711;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed & 0xffff) / 0xffff;
  };

  for (let y = 0; y < height; y++) {
    const ny = y / height;
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const nx = x / width;
      const i = row + x * 4;

      // Subtle warm desk lamp vignette & slight warm yellow paper cast
      let light = 0.97 - 0.07 * Math.hypot(nx - 0.35, ny - 0.25);
      let rTint = 1.0;
      let gTint = 0.975;
      let bTint = 0.915;

      if (kind === 'math-exam') {
        // Dramatic diagonal smartphone shadow cast across bottom-right half
        const diag = nx * 0.85 + ny * 0.95 - 0.82;
        const shadowEdge = 1 / (1 + Math.exp(-diag * 15));
        light *= 1 - 0.42 * shadowEdge;
        // Cooler ambient blue-gray tint inside the cast phone shadow
        rTint *= 1 - 0.05 * shadowEdge;
        gTint *= 1 - 0.03 * shadowEdge;
        bTint *= 1 + 0.01 * shadowEdge;
      } else if (kind === 'stamped-contract') {
        // Warm overhead lamp + heavy corner shadow on bottom-left
        const corner = Math.hypot(nx - 0.12, ny - 0.88);
        const shadow = Math.max(0, 1 - corner / 0.62);
        light *= 1 - 0.38 * shadow * shadow;
        rTint = 1.0;
        gTint = 0.965;
        bTint = 0.89;
      } else {
        // Vertical notebook fold crease shadow down center + top-right shadow
        const crease = Math.exp(-Math.pow((nx - 0.5) / 0.06, 2));
        const topRight = Math.max(0, (nx - 0.45) * (0.6 - ny) * 1.4);
        light *= 1 - 0.28 * crease - 0.3 * topRight;
      }

      const grain = (nextRand() - 0.5) * 6;
      data[i] = clampByte(data[i] * light * rTint + grain);
      data[i + 1] = clampByte(data[i + 1] * light * gTint + grain);
      data[i + 2] = clampByte(data[i + 2] * light * bTint + grain);
      data[i + 3] = 255;
    }
  }
}

/**
 * Pure TypeScript (Node + Browser universal) procedural realistic demo generator.
 * Deterministic output — ideal for both CLI demos and Vitest pixel-level assertions.
 */
export function generateProceduralDemoPure(
  kind: DemoDocumentKind,
  width = 900,
  height = 1272
): GeneratedDemo {
  const img = createSolidImage(width, height, 248, 245, 238, 255);
  const s = width / 900;

  if (kind === 'math-exam') {
    // Printed black header & rules
    drawBitmapText(img, 'CLEANSCAN MATH ASSESSMENT 2026', 64 * s, 56 * s, Math.max(2, Math.round(3 * s)), 24, 24, 28);
    drawBitmapText(img, 'NAME: _________  CLASS: 3-B  SCORE: ____', 64 * s, 96 * s, Math.max(1, Math.round(2 * s)), 42, 42, 46);
    drawThickLine(img, 58 * s, 128 * s, 842 * s, 128 * s, 2.2 * s, 26, 26, 30, 1);

    // Printed Problem 1
    drawBitmapText(img, '1. SOLVE FOR X:  2X - 5 = 19, FIND X^2 + 3X.', 64 * s, 162 * s, Math.max(1, Math.round(2 * s)), 24, 24, 28);
    drawBitmapText(img, '   SHOW FULL ALGEBRAIC STEPS BELOW:', 64 * s, 194 * s, Math.max(1, Math.round(2 * s)), 45, 45, 50);

    // Printed Problem 2 + Geometry Triangle Diagram
    drawBitmapText(img, '2. IN RIGHT TRIANGLE ABC, AB = 6, BC = 8.', 64 * s, 455 * s, Math.max(1, Math.round(2 * s)), 24, 24, 28);
    drawBitmapText(img, '   COMPUTE HYPOTENUSE AC AND AREA S.', 64 * s, 487 * s, Math.max(1, Math.round(2 * s)), 45, 45, 50);
    // Clean black printed triangle
    drawThickLine(img, 580 * s, 680 * s, 790 * s, 680 * s, 2.5 * s, 22, 22, 26, 1);
    drawThickLine(img, 580 * s, 680 * s, 580 * s, 540 * s, 2.5 * s, 22, 22, 26, 1);
    drawThickLine(img, 580 * s, 540 * s, 790 * s, 680 * s, 2.5 * s, 22, 22, 26, 1);
    drawThickLine(img, 580 * s, 662 * s, 598 * s, 662 * s, 1.8 * s, 22, 22, 26, 1);
    drawThickLine(img, 598 * s, 662 * s, 598 * s, 680 * s, 1.8 * s, 22, 22, 26, 1);

    // Printed Problem 3
    drawBitmapText(img, '3. GIVEN F(X) = X^2 - 4X + 7, FIND MIN VALUE.', 64 * s, 790 * s, Math.max(1, Math.round(2 * s)), 24, 24, 28);
    drawBitmapText(img, '   A) 1    B) 2    C) 3    D) 5', 64 * s, 828 * s, Math.max(1, Math.round(2 * s)), 35, 35, 40);
    drawThickLine(img, 58 * s, 1170 * s, 842 * s, 1170 * s, 1.6 * s, 50, 50, 55, 1);

    // Messy BLUE ballpoint student handwriting workings
    const blueR = 26;
    const blueG = 72;
    const blueB = 205;
    drawPolyline(
      img,
      [
        [105 * s, 255 * s], [135 * s, 248 * s], [160 * s, 275 * s], [190 * s, 252 * s],
        [240 * s, 266 * s], [285 * s, 250 * s], [340 * s, 268 * s], [410 * s, 258 * s]
      ],
      4.5 * s,
      blueR, blueG, blueB, 0.92
    );
    drawPolyline(
      img,
      [
        [110 * s, 315 * s], [150 * s, 305 * s], [190 * s, 330 * s], [235 * s, 308 * s],
        [300 * s, 326 * s], [360 * s, 310 * s], [440 * s, 332 * s]
      ],
      4.2 * s,
      blueR, blueG, blueB, 0.9
    );
    drawPolyline(
      img,
      [
        [120 * s, 565 * s], [175 * s, 558 * s], [220 * s, 585 * s], [280 * s, 560 * s],
        [350 * s, 578 * s], [415 * s, 566 * s]
      ],
      4.4 * s,
      blueR, blueG, blueB, 0.92
    );
    drawPolyline(
      img,
      [
        [115 * s, 915 * s], [170 * s, 902 * s], [230 * s, 932 * s], [295 * s, 910 * s],
        [375 * s, 928 * s], [450 * s, 916 * s]
      ],
      4.4 * s,
      blueR, blueG, blueB, 0.9
    );

    // RED teacher grading checkmarks, cross-outs, and score
    const redR = 216;
    const redG = 34;
    const redB = 42;
    // Red teacher checkmark beside Problem 1
    drawPolyline(
      img,
      [[680 * s, 270 * s], [715 * s, 315 * s], [800 * s, 215 * s]],
      6.5 * s,
      redR, redG, redB, 0.92
    );
    // Red X beside Problem 2
    drawThickLine(img, 450 * s, 545 * s, 520 * s, 615 * s, 6 * s, redR, redG, redB, 0.92);
    drawThickLine(img, 520 * s, 545 * s, 450 * s, 615 * s, 6 * s, redR, redG, redB, 0.92);
    // Red teacher score on top right
    drawBitmapText(img, '86', 725 * s, 62 * s, Math.max(3, Math.round(5 * s)), redR, redG, redB);

    // Light graphite PENCIL scratch workings
    drawPolyline(
      img,
      [[115 * s, 378 * s], [185 * s, 368 * s], [250 * s, 386 * s], [330 * s, 372 * s]],
      3.5 * s,
      168, 168, 170, 0.85
    );
    drawPolyline(
      img,
      [[125 * s, 645 * s], [205 * s, 636 * s], [295 * s, 654 * s], [385 * s, 640 * s]],
      3.5 * s,
      172, 172, 174, 0.85
    );

    applyRealisticLightingAndShadow(img, kind);
    return {
      kind,
      nameEn: 'Math Exam Sheet (Demo)',
      nameZh: '高三数学周测卷（示例）',
      image: img
    };
  }

  if (kind === 'stamped-contract') {
    // Printed formal contract clauses
    drawBitmapText(img, 'TECHNICAL SERVICE AGREEMENT', 148 * s, 72 * s, Math.max(2, Math.round(3 * s)), 20, 20, 24);
    drawThickLine(img, 68 * s, 116 * s, 832 * s, 116 * s, 2.4 * s, 24, 24, 28, 1);

    const lines = [
      'CONTRACT NO: CS-2026-0419',
      'PARTY A: ARCHIVAL SYSTEMS CO. LTD',
      'PARTY B: CLEANSCAN LABS STUDIO',
      '',
      'ARTICLE 1. SCOPE OF DELIVERY',
      '1.1 ALL PROCESSING EXECUTES LOCALLY ON DEVICE.',
      '1.2 ZERO CLOUD UPLOAD AND ZERO THIRD-PARTY SYNC.',
      '1.3 OUTPUT DOCUMENTS PRESERVE OFFICIAL SEALS.',
      '',
      'ARTICLE 2. CONFIDENTIALITY & ARCHIVAL STANDARD',
      '2.1 BOTH PARTIES MAINTAIN STRICT LOCAL STORAGE.',
      '2.2 PRINT-READY 300DPI A4 PDF ARCHIVAL COPY.',
      '',
      'AUTHORIZED SEAL & SIGNATURE:',
      'PARTY A: ___________________   DATE: 2026-04-19',
      'PARTY B: ___________________   DATE: 2026-04-19'
    ];
    let y = 158 * s;
    for (const line of lines) {
      if (line.length > 0) {
        drawBitmapText(img, line, 72 * s, y, Math.max(1, Math.round(2 * s)), 26, 26, 30);
      }
      y += 46 * s;
    }

    // Blue handwritten margin note & draft initials (should be erased!)
    drawPolyline(
      img,
      [[540 * s, 455 * s], [610 * s, 445 * s], [685 * s, 464 * s], [760 * s, 448 * s]],
      4.4 * s,
      24, 68, 198, 0.92
    );
    drawPolyline(
      img,
      [[220 * s, 855 * s], [265 * s, 842 * s], [310 * s, 864 * s], [355 * s, 845 * s]],
      4.2 * s,
      24, 68, 198, 0.9
    );

    // Thin red review checkmark in upper margin (should be erased even when official seal is protected!)
    drawPolyline(
      img,
      [[735 * s, 245 * s], [755 * s, 272 * s], [808 * s, 215 * s]],
      5 * s,
      212, 34, 42, 0.9
    );

    // Vivid crimson circular OFFICIAL SEAL stamped over signature block (MUST BE PROTECTED!)
    drawOfficialSealPure(img, 642 * s, 885 * s, 96 * s);

    applyRealisticLightingAndShadow(img, kind);

    // Add realistic slight desk background + subtle perspective skew for 4-corner demo
    const desk = createSolidImage(width, height, 48, 46, 44, 255);
    // Warp paper onto slightly skewed quad inside desk
    const quad: QuadPoints = [
      { x: Math.round(36 * s), y: Math.round(28 * s) },
      { x: Math.round(874 * s), y: Math.round(48 * s) },
      { x: Math.round(856 * s), y: Math.round(1240 * s) },
      { x: Math.round(22 * s), y: Math.round(1218 * s) }
    ];

    // Map skewed paper onto desk cleanly via forward-inverse rasterization
    const warped = unwarpPerspective(
      img,
      [
        { x: -34 * s, y: -26 * s },
        { x: width + 24 * s, y: -46 * s },
        { x: width + 42 * s, y: height + 30 * s },
        { x: -20 * s, y: height + 50 * s }
      ],
      'auto',
      { width, height }
    );

    // Replace pure white outside-border fallback from warp with dark warm walnut desk
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const i = (py * width + px) * 4;
        const r = warped.data[i];
        const g = warped.data[i + 1];
        const b = warped.data[i + 2];
        // Pixels outside the skewed sheet are exact (255,255,255) from unwarp out-of-bounds fill
        if (r === 255 && g === 255 && b === 255) {
          warped.data[i] = desk.data[i];
          warped.data[i + 1] = desk.data[i + 1];
          warped.data[i + 2] = desk.data[i + 2];
        }
      }
    }

    return {
      kind,
      nameEn: 'Stamped Business Contract (Demo)',
      nameZh: '红章商务合同（示例）',
      image: warped,
      recommendedQuad: quad
    };
  }

  // Physics notes demo
  drawBitmapText(img, 'PHYSICS MECHANICS FORMULA SHEET', 68 * s, 60 * s, Math.max(2, Math.round(3 * s)), 24, 24, 28);
  drawThickLine(img, 60 * s, 108 * s, 840 * s, 108 * s, 2.2 * s, 24, 24, 28, 1);
  drawBitmapText(img, '1. NEWTON SECOND LAW:  F = M * A', 72 * s, 155 * s, Math.max(1, Math.round(2 * s)), 24, 24, 28);
  drawBitmapText(img, '2. KINETIC ENERGY:     EK = 1/2 * M * V^2', 72 * s, 225 * s, Math.max(1, Math.round(2 * s)), 24, 24, 28);
  drawBitmapText(img, '3. MOMENTUM IMPULSE:   J = F * DT = DP', 72 * s, 295 * s, Math.max(1, Math.round(2 * s)), 24, 24, 28);
  drawBitmapText(img, '4. WORK-ENERGY:        W = DEK + DEP', 72 * s, 365 * s, Math.max(1, Math.round(2 * s)), 24, 24, 28);
  drawPolyline(
    img,
    [[110 * s, 460 * s], [240 * s, 452 * s], [390 * s, 472 * s], [540 * s, 455 * s]],
    4.5 * s,
    24, 72, 198, 0.92
  );
  drawPolyline(
    img,
    [[110 * s, 540 * s], [250 * s, 535 * s], [400 * s, 552 * s], [520 * s, 538 * s]],
    4 * s,
    165, 165, 168, 0.88
  );
  applyRealisticLightingAndShadow(img, kind);
  return {
    kind,
    nameEn: 'Physics Study Notes (Demo)',
    nameZh: '物理力学笔记（示例）',
    image: img
  };
}

/**
 * High-resolution Browser Canvas generator with crisp real Chinese + English
 * mathematical typography, vector geometry diagrams, lifelike cursive blue pen
 * workings, red teacher grading marks, vivid curved Chinese official seal, and
 * realistic diagonal smartphone shadow + paper grain.
 * Falls back transparently to pure-TS generator in Node / headless test runners.
 */
export function generateRealisticDemo(
  kind: DemoDocumentKind,
  width = 1120,
  height = 1584
): GeneratedDemo {
  if (typeof document === 'undefined') {
    return generateProceduralDemoPure(kind, width, height);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return generateProceduralDemoPure(kind, width, height);
  }

  const s = width / 1120;

  // Base warm off-white paper
  ctx.fillStyle = '#F7F4EC';
  ctx.fillRect(0, 0, width, height);

  if (kind === 'math-exam') {
    // Crisp printed exam header
    ctx.fillStyle = '#18181B';
    ctx.font = `700 ${Math.round(36 * s)}px "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('2026 届高三数学阶段测试卷（一）', width * 0.5, 92 * s);

    ctx.font = `500 ${Math.round(18 * s)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = '#3F3F46';
    ctx.fillText('SENIOR MATHEMATICS ASSESSMENT  ·  TIME: 90 MIN  ·  FULL SCORE: 100', width * 0.5, 128 * s);

    ctx.textAlign = 'left';
    ctx.font = `400 ${Math.round(19 * s)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillStyle = '#27272A';
    ctx.fillText('姓名：____________     班级：高三(2)班     学号：20260418     得分：________', 84 * s, 178 * s);

    // Double archival header hairline
    ctx.strokeStyle = '#1F1F23';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(76 * s, 200 * s);
    ctx.lineTo(1044 * s, 200 * s);
    ctx.stroke();
    ctx.lineWidth = 1 * s;
    ctx.beginPath();
    ctx.moveTo(76 * s, 207 * s);
    ctx.lineTo(1044 * s, 207 * s);
    ctx.stroke();

    // Section 1: Printed Questions
    ctx.fillStyle = '#18181B';
    ctx.font = `600 ${Math.round(22 * s)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText('一、解答题（本大题共 3 小题，每题 15 分，写出必要的演算步骤）', 80 * s, 256 * s);

    // Question 1
    ctx.font = `500 ${Math.round(21 * s)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText('1. 已知二次函数 f(x) = x² − 2ax + 3 在区间 [1, +∞) 上单调递增，', 80 * s, 308 * s);
    ctx.fillText('   且满足 f(2) = 1。求实数 a 的取值，并求 f(x) 在 [0, 4] 上的最大值与最小值。', 80 * s, 344 * s);

    // Subtle printed answer grid baseline
    ctx.strokeStyle = '#D4D0C8';
    ctx.lineWidth = 1 * s;
    ctx.setLineDash([4 * s, 5 * s]);
    ctx.beginPath();
    ctx.moveTo(84 * s, 616 * s);
    ctx.lineTo(1036 * s, 616 * s);
    ctx.stroke();
    ctx.setLineDash([]);

    // Question 2 + Printed Geometry Figure
    ctx.fillStyle = '#18181B';
    ctx.fillText('2. 如图，在直角三角形 ABC 中，∠B = 90°，AB = 6 cm，BC = 8 cm，', 80 * s, 668 * s);
    ctx.fillText('   点 D 为斜边 AC 的中点。求斜边 AC 长度、中线 BD 及 △ABD 的面积。', 80 * s, 704 * s);

    // Printed Triangle Diagram on right side
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(745 * s, 755 * s); // A
    ctx.lineTo(745 * s, 965 * s); // B
    ctx.lineTo(985 * s, 965 * s); // C
    ctx.closePath();
    ctx.stroke();
    // Right angle mark
    ctx.lineWidth = 1.6 * s;
    ctx.strokeRect(745 * s, 945 * s, 20 * s, 20 * s);
    // Median BD
    ctx.setLineDash([6 * s, 4 * s]);
    ctx.beginPath();
    ctx.moveTo(745 * s, 965 * s);
    ctx.lineTo(865 * s, 860 * s);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `600 ${Math.round(18 * s)}px Georgia, serif`;
    ctx.fillText('A', 725 * s, 752 * s);
    ctx.fillText('B', 725 * s, 982 * s);
    ctx.fillText('C', 992 * s, 982 * s);
    ctx.fillText('D', 874 * s, 852 * s);
    ctx.font = `400 ${Math.round(16 * s)}px Georgia, serif`;
    ctx.fillText('6 cm', 694 * s, 868 * s);
    ctx.fillText('8 cm', 852 * s, 992 * s);

    // Question 3
    ctx.font = `500 ${Math.round(21 * s)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText('3. 设等差数列 {aₙ} 的前 n 项和为 Sₙ，已知 a₃ = 7，S₅ = 35，', 80 * s, 1068 * s);
    ctx.fillText('   求数列 {aₙ} 的通项公式，并证明：1/(a₁a₂) + 1/(a₂a₃) + … + 1/(aₙaₙ₊₁) < 1/2。', 80 * s, 1104 * s);

    // Question 4 Multiple choice footer
    ctx.fillText('4. 若 log₂(x − 1) = 3，则实数 x 的值为（        ）', 80 * s, 1384 * s);
    ctx.fillText('   A. 7          B. 8          C. 9          D. 10', 80 * s, 1424 * s);

    // Printed footer
    ctx.strokeStyle = '#3F3F46';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(76 * s, 1490 * s);
    ctx.lineTo(1044 * s, 1490 * s);
    ctx.stroke();
    ctx.font = `400 ${Math.round(15 * s)}px "PingFang SC", sans-serif`;
    ctx.fillStyle = '#52525B';
    ctx.textAlign = 'center';
    ctx.fillText('第 1 页 · 共 4 页', width * 0.5, 1524 * s);
    ctx.textAlign = 'left';

    // === MESSY BLUE BALLPOINT HANDWRITING (student answers) ===
    ctx.save();
    ctx.fillStyle = '#1B49C8';
    ctx.strokeStyle = '#1B49C8';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Student name in blue
    ctx.font = `italic 500 ${Math.round(23 * s)}px "Bradley Hand", "Kaiti SC", "STKaiti", cursive`;
    ctx.fillText('林思远', 165 * s, 174 * s);

    // Problem 1 handwritten blue workings
    ctx.font = `italic 500 ${Math.round(24 * s)}px "Bradley Hand", "Kaiti SC", "Comic Sans MS", cursive`;
    ctx.fillText('解：由 f(2) = 4 - 4a + 3 = 1  =>  4a = 6,  a = 1.5', 112 * s, 408 * s);
    ctx.fillText('    对称轴 x = a = 1.5 ∈ [0, 4]，开口向上', 112 * s, 456 * s);
    ctx.fillText('    ∴ f_min = f(1.5) = 2.25 - 4.5 + 3 = 0.75', 112 * s, 504 * s);
    ctx.fillText('    f_max = f(4) = 16 - 12 + 3 = 7  (答：max=7, min=3/4)', 112 * s, 552 * s);

    // Messy blue underline & scratch-out
    ctx.lineWidth = 3.2 * s;
    ctx.beginPath();
    ctx.moveTo(114 * s, 566 * s);
    ctx.quadraticCurveTo(320 * s, 574 * s, 540 * s, 562 * s);
    ctx.stroke();

    // Problem 2 handwritten blue workings
    ctx.fillText('解：AC = √(6² + 8²) = √100 = 10 cm', 112 * s, 772 * s);
    ctx.fillText('    BD = 1/2 AC = 5 cm (直角三角形斜边中线)', 112 * s, 822 * s);
    ctx.fillText('    S_△ABC = 1/2 × 6 × 8 = 24 cm²', 112 * s, 872 * s);
    ctx.fillText('    S_△ABD = 1/2 × 24 = 12 cm²', 112 * s, 922 * s);
    // Blue scribbles on triangle diagram
    ctx.lineWidth = 2.8 * s;
    ctx.beginPath();
    ctx.moveTo(862 * s, 845 * s);
    ctx.lineTo(892 * s, 825 * s);
    ctx.stroke();
    ctx.fillText('10', 895 * s, 825 * s);

    // Problem 3 handwritten blue workings + messy scratch-out
    ctx.fillText('解：S₅ = 5a₃ = 35 (恒成立)，设公差 d = 2', 112 * s, 1170 * s);
    ctx.fillText('    aₙ = 2n + 1,   裂项：1/(aₙaₙ₊₁) = 1/2 (1/aₙ - 1/aₙ₊₁)', 112 * s, 1222 * s);
    ctx.fillText('    原式 = 1/2 (1/3 - 1/(2n+3)) < 1/6 < 1/2  证毕!', 112 * s, 1274 * s);
    // Blue choice letter in Q4 + circle around C. 9
    ctx.font = `italic 700 ${Math.round(28 * s)}px "Bradley Hand", cursive`;
    ctx.fillText('C', 575 * s, 1384 * s);
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.ellipse(396 * s, 1418 * s, 36 * s, 18 * s, -0.08, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // === LIGHT GRAPHITE PENCIL SCRATCH WORKINGS ===
    ctx.save();
    ctx.fillStyle = '#9D9E9F';
    ctx.strokeStyle = '#9A9B9D';
    ctx.font = `italic 400 ${Math.round(19 * s)}px "Bradley Hand", cursive`;
    ctx.fillText('草稿: 2a <= 2 => a <= 1 ? 检查条件!', 660 * s, 430 * s);
    ctx.fillText('草稿: 6²+8²=100', 112 * s, 968 * s);
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(656 * s, 444 * s);
    ctx.lineTo(950 * s, 440 * s);
    ctx.stroke();
    ctx.restore();

    // === RED TEACHER GRADING MARKS (score, checkmarks, cross-outs, comment) ===
    ctx.save();
    ctx.strokeStyle = '#DC2626';
    ctx.fillStyle = '#DC2626';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Score "86" top right with double red underline
    ctx.font = `italic 700 ${Math.round(58 * s)}px Georgia, serif`;
    ctx.fillText('86', 922 * s, 174 * s);
    ctx.lineWidth = 3.5 * s;
    ctx.beginPath();
    ctx.moveTo(914 * s, 184 * s);
    ctx.lineTo(1002 * s, 180 * s);
    ctx.moveTo(918 * s, 192 * s);
    ctx.lineTo(996 * s, 189 * s);
    ctx.stroke();

    // Red teacher cross-out & "-4" near center-left of Q1 (clearly visible on Original side of split curtain!)
    ctx.lineWidth = 5.5 * s;
    ctx.beginPath();
    ctx.moveTo(410 * s, 466 * s);
    ctx.lineTo(458 * s, 514 * s);
    ctx.moveTo(458 * s, 466 * s);
    ctx.lineTo(410 * s, 514 * s);
    ctx.stroke();
    ctx.font = `italic 700 ${Math.round(25 * s)}px "Bradley Hand", "Kaiti SC", cursive`;
    ctx.fillText('-4 漏检 a ≤ 1', 240 * s, 594 * s);

    // Vivid red teacher checkmark crossing the middle of Q2 (shows magic red-pen erasure right across split line!)
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.moveTo(456 * s, 845 * s);
    ctx.lineTo(498 * s, 892 * s);
    ctx.lineTo(605 * s, 775 * s);
    ctx.stroke();

    // Red teacher checkmark on Q3 spanning left-to-right
    ctx.beginPath();
    ctx.moveTo(435 * s, 1230 * s);
    ctx.lineTo(476 * s, 1278 * s);
    ctx.lineTo(582 * s, 1170 * s);
    ctx.stroke();

    // Red half-check on Q4
    ctx.lineWidth = 5 * s;
    ctx.beginPath();
    ctx.moveTo(740 * s, 1372 * s);
    ctx.lineTo(768 * s, 1405 * s);
    ctx.lineTo(832 * s, 1340 * s);
    ctx.stroke();
    ctx.restore();
  } else if (kind === 'stamped-contract') {
    // Formal Business Contract with Red Official Seal
    ctx.fillStyle = '#18181B';
    ctx.font = `700 ${Math.round(38 * s)}px "Songti SC", "STSong", "Noto Serif CJK SC", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText('技术服务与档案数字化合作协议', width * 0.5, 112 * s);

    ctx.font = `500 ${Math.round(16 * s)}px -apple-system, sans-serif`;
    ctx.fillStyle = '#52525B';
    ctx.fillText('TECHNICAL ARCHIVAL SERVICE AGREEMENT  ·  NO. CS-2026-0419', width * 0.5, 148 * s);

    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(90 * s, 174 * s);
    ctx.lineTo(1030 * s, 174 * s);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#18181B';
    ctx.font = `400 ${Math.round(21 * s)}px "Songti SC", "PingFang SC", "Microsoft YaHei", serif`;
    const paragraphs = [
      '甲方（委托方）：星辰档案科技有限公司',
      '乙方（服务方）：净扫台数字工作室（CleanScan Studio）',
      '签订日期：2026 年 04 月 19 日      签订地点：上海 · 徐汇',
      '',
      '第一条  本地化隐私与零上传承诺',
      '1.1 乙方交付的文档扫描与笔迹擦除引擎须 100% 运行于甲方终端本地内存，',
      '    严禁将任何合同扫描件、财务票据或试卷图像上传至外部云端服务器。',
      '1.2 所有导出的 300DPI A4 PDF 归档文件不得附带任何软件水印或追踪标识。',
      '',
      '第二条  官方红章保护与视觉保真标准',
      '2.1 系统在清除合同草稿中的蓝色批注与红色校对勾划时，应通过色彩饱和度',
      '    与环形空间密度算法，完整保留甲方加盖的朱红公章及印文细节。',
      '2.2 针对手机拍摄造成的透视畸变与台灯斜向阴影，应自动完成单应性矩阵',
      '    四点校正与局部光照均衡，输出白底黑字档案级扫描件。',
      '',
      '第三条  协议生效',
      '本协议一式两份，自双方加盖公章或合同专用章之日起正式生效。'
    ];

    let y = 232 * s;
    for (const p of paragraphs) {
      if (p.startsWith('第')) {
        ctx.font = `700 ${Math.round(22 * s)}px "Songti SC", "PingFang SC", serif`;
      } else {
        ctx.font = `400 ${Math.round(20.5 * s)}px "Songti SC", "PingFang SC", serif`;
      }
      if (p) ctx.fillText(p, 96 * s, y);
      y += p ? 44 * s : 24 * s;
    }

    // Signature block
    ctx.font = `600 ${Math.round(21 * s)}px "Songti SC", "PingFang SC", serif`;
    ctx.fillText('甲方（盖章）：星辰档案科技有限公司', 96 * s, 1188 * s);
    ctx.fillText('授权代表：______________________', 96 * s, 1244 * s);
    ctx.fillText('日    期：2026 年 04 月 19 日', 96 * s, 1300 * s);

    ctx.fillText('乙方（盖章）：净扫台数字工作室', 610 * s, 1188 * s);
    ctx.fillText('授权代表：______________________', 610 * s, 1244 * s);
    ctx.fillText('日    期：2026 年 04 月 19 日', 610 * s, 1300 * s);

    // Blue handwritten review notes & margin comments (SHOULD BE ERASED!)
    ctx.save();
    ctx.fillStyle = '#1D4ED8';
    ctx.strokeStyle = '#1D4ED8';
    ctx.font = `italic 500 ${Math.round(23 * s)}px "Bradley Hand", "Kaiti SC", cursive`;
    ctx.fillText('已核对法务意见 OK', 155 * s, 616 * s);
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(140 * s, 706 * s);
    ctx.lineTo(495 * s, 702 * s);
    ctx.stroke();
    ctx.fillText('重点条款：红章必须清晰!', 160 * s, 960 * s);
    ctx.fillText('陈志明', 225 * s, 1238 * s);
    ctx.restore();

    // Thin red reviewer tick in left-center margin (SHOULD BE ERASED while official seal stays!)
    ctx.save();
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 4.5 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(410 * s, 382 * s);
    ctx.lineTo(436 * s, 412 * s);
    ctx.lineTo(492 * s, 348 * s);
    ctx.stroke();
    ctx.restore();

    // === VIVID CRIMSON CIRCULAR OFFICIAL SEAL (MUST BE PRESERVED BY SEAL PROTECTION!) ===
    const sealX = 815 * s;
    const sealY = 1212 * s;
    const sealR = 114 * s;
    ctx.save();
    ctx.strokeStyle = 'rgba(214, 24, 30, 0.92)';
    ctx.fillStyle = 'rgba(214, 24, 30, 0.90)';

    // Thick outer circle + subtle inner hairline
    ctx.lineWidth = 8.5 * s;
    ctx.beginPath();
    ctx.arc(sealX, sealY, sealR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.arc(sealX, sealY, sealR - 11 * s, 0, Math.PI * 2);
    ctx.stroke();

    // Five-pointed central star
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? sealR * 0.34 : sealR * 0.14;
      const px = sealX + Math.cos(ang) * rr;
      const py = sealY + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Curved Chinese company name around top 200° arc of official seal
    const sealChars = '净扫台数字档案演示专用章'.split('');
    ctx.font = `700 ${Math.round(21 * s)}px "Songti SC", "STSong", "Microsoft YaHei", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const startAngle = -Math.PI * 1.06;
    const endAngle = Math.PI * 0.06;
    for (let i = 0; i < sealChars.length; i++) {
      const ang = startAngle + (i / (sealChars.length - 1)) * (endAngle - startAngle);
      ctx.save();
      ctx.translate(sealX + Math.cos(ang) * (sealR * 0.72), sealY + Math.sin(ang) * (sealR * 0.72));
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillText(sealChars[i], 0, 0);
      ctx.restore();
    }

    // Bottom stamp serial text
    ctx.font = `700 ${Math.round(16 * s)}px "Songti SC", serif`;
    ctx.fillText('合同专用章', sealX, sealY + sealR * 0.56);
    ctx.font = `600 ${Math.round(11.5 * s)}px monospace`;
    ctx.fillText('3101040268912', sealX, sealY + sealR * 0.76);
    ctx.restore();
  } else {
    // Physics Study Notes & Formula Workbook
    ctx.fillStyle = '#18181B';
    ctx.font = `700 ${Math.round(34 * s)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('高中物理 · 力学核心公式与典题笔记', width * 0.5, 96 * s);
    ctx.strokeStyle = '#18181B';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(80 * s, 126 * s);
    ctx.lineTo(1040 * s, 126 * s);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `500 ${Math.round(21 * s)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    const rows = [
      '1. 牛顿第二定律：F_合 = m · a    （加速度方向与合外力方向一致）',
      '2. 动能定理：W_总 = ΔE_k = ½mv₂² − ½mv₁²',
      '3. 动量定理：I = F · Δt = m v₂ − m v₁',
      '4. 万有引力与圆周运动：G(Mm)/r² = m v²/r = m ω² r = m (4π²/T²) r',
      '5. 机械能守恒条件：只有重力或系统内弹力做功，E_k1 + E_p1 = E_k2 + E_p2'
    ];
    let py = 200 * s;
    for (const row of rows) {
      ctx.fillText(row, 84 * s, py);
      py += 112 * s;
    }

    // Blue & Red study annotations (to show Notes Enhance preset keeps them while removing crease shadow!)
    ctx.fillStyle = '#1D4ED8';
    ctx.font = `italic 500 ${Math.round(23 * s)}px "Bradley Hand", "Kaiti SC", cursive`;
    ctx.fillText('★ 易错点：区分瞬间加速度与平均加速度！', 110 * s, 250 * s);
    ctx.fillText('★ 优先用动能定理处理变力做功与曲线运动', 110 * s, 362 * s);
    ctx.fillStyle = '#DC2626';
    ctx.fillText('高频考点：双星模型 T₁ = T₂, m₁r₁ = m₂r₂', 110 * s, 588 * s);
  }

  const imgData = ctx.getImageData(0, 0, width, height);
  const rgba: RGBAImage = {
    width,
    height,
    data: new Uint8ClampedArray(imgData.data)
  };

  applyRealisticLightingAndShadow(rgba, kind);

  if (kind === 'stamped-contract') {
    // Apply slight realistic camera perspective tilt on warm walnut desk
    const quad: QuadPoints = [
      { x: Math.round(44 * s), y: Math.round(32 * s) },
      { x: Math.round(1086 * s), y: Math.round(58 * s) },
      { x: Math.round(1062 * s), y: Math.round(1542 * s) },
      { x: Math.round(26 * s), y: Math.round(1514 * s) }
    ];
    const warped = unwarpPerspective(
      rgba,
      [
        { x: -42 * s, y: -30 * s },
        { x: width + 32 * s, y: -56 * s },
        { x: width + 56 * s, y: height + 40 * s },
        { x: -24 * s, y: height + 68 * s }
      ],
      'auto',
      { width, height }
    );
    for (let i = 0; i < warped.data.length; i += 4) {
      if (warped.data[i] === 255 && warped.data[i + 1] === 255 && warped.data[i + 2] === 255) {
        warped.data[i] = 44;
        warped.data[i + 1] = 42;
        warped.data[i + 2] = 40;
      }
    }
    return {
      kind,
      nameEn: 'Stamped Business Contract',
      nameZh: '红章商务合同（示例）',
      image: warped,
      recommendedQuad: quad
    };
  }

  return {
    kind,
    nameEn: kind === 'math-exam' ? 'Math Exam Sheet' : 'Physics Study Notes',
    nameZh: kind === 'math-exam' ? '高三数学周测卷（示例）' : '物理力学笔记（示例）',
    image: rgba
  };
}
