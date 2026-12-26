import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLocalStudioServer } from '../dist/cli/server.js';

const CHROME_PATH =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FFMPEG_PATH = '/opt/homebrew/bin/ffmpeg';
const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'docs', 'assets');
const BRAIN_SCREENSHOT =
  process.env.CLEANSCAN_BRAIN_SHOT ||
  '/Users/mikewang/.gemini/antigravity-cli/brain/ea7a5c0c-518d-4422-adad-f0af3ddb38b7/cleanscan-v020-pwa.png';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function launchChromeWithCdp() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanscan-v020-chrome-'));
  const port = 9440 + Math.floor(Math.random() * 350);
  const proc = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--use-mock-keychain',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-default-apps',
      '--disable-extensions',
      '--disable-sync',
      '--hide-scrollbars',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1440,900',
      'about:blank'
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let target = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          target = page;
          break;
        }
      }
    } catch {
      // waiting
    }
    await sleep(150);
  }

  if (!target) {
    proc.kill('SIGKILL');
    fs.rmSync(userDataDir, { recursive: true, force: true });
    throw new Error('Timed out waiting for headless Chrome CDP');
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const on = (event, fn) => {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push(fn);
  };

  const cleanup = async () => {
    try { ws.close(); } catch { /* ignore */ }
    try { proc.kill('SIGTERM'); } catch { /* ignore */ }
    await sleep(300);
    try { if (!proc.killed) proc.kill('SIGKILL'); } catch { /* ignore */ }
    fs.rmSync(userDataDir, { recursive: true, force: true });
  };

  return { send, on, cleanup };
}

async function waitPaint(cdp, delayMs = 80) {
  await cdp.send('Runtime.evaluate', {
    expression: `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, ${delayMs}))))`,
    awaitPromise: true
  });
}

async function snap(cdp, outPath) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
}

async function evalJs(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true
  });
  if (res.exceptionDetails) {
    throw new Error(`JS error: ${res.exceptionDetails.text}`);
  }
  return res.result?.value;
}

async function renderPwaIcon(cdp, size, outPath) {
  const html = `<!doctype html>
<html>
<head><meta charset="utf-8" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${size}px; height: ${size}px; overflow: hidden; background: #0C0C0E; }
</style>
</head>
<body>
  <svg width="${size}" height="${size}" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="512" height="512" rx="96" fill="#0C0C0E"/>
    <rect x="28" y="28" width="456" height="456" rx="72" stroke="#F7F6F2" stroke-opacity="0.16" stroke-width="6"/>
    <!-- Swiss registration crop brackets -->
    <path d="M118 192V118H192M394 192V118H320M118 320V394H192M394 320V394H320" stroke="#F7F6F2" stroke-width="30" stroke-linecap="square"/>
    <!-- Razor archival vermilion scan baseline -->
    <line x1="98" y1="256" x2="414" y2="256" stroke="#DC2626" stroke-width="26"/>
    <!-- Single vermilion seal registration dot -->
    <circle cx="344" cy="336" r="28" fill="#DC2626"/>
  </svg>
</body>
</html>`;

  const tmp = path.join(os.tmpdir(), `cleanscan-icon-${size}-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: size,
      height: size,
      deviceScaleFactor: 1,
      mobile: false
    });
    await cdp.send('Page.navigate', { url: `file://${tmp}` });
    await sleep(250);
    await waitPaint(cdp, 60);
    await snap(cdp, outPath);
    console.log(`Generated PWA icon ${size}x${size} -> ${outPath}`);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

async function buildSocialPreview(cdp, studioShotPath, outPath) {
  const shotB64 = fs.readFileSync(studioShotPath).toString('base64');
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1280px; height: 640px;
    background: #F7F6F2; color: #0C0C0E;
    font-family: 'Inter', 'PingFang SC', 'Hiragino Sans GB', -apple-system, sans-serif;
    display: grid; grid-template-columns: 510px 1fr; overflow: hidden;
  }
  .left {
    padding: 50px 44px 46px 54px;
    display: flex; flex-direction: column; justify-content: space-between;
    border-right: 1px solid #E2DFD7; background: #F7F6F2;
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-text { font-size: 20px; font-weight: 700; letter-spacing: -0.025em; }
  .brand-zh { font-size: 15px; color: #53514B; font-weight: 500; }
  .hero h1 { font-size: 46px; line-height: 1.08; letter-spacing: -0.035em; font-weight: 700; margin-bottom: 18px; }
  .hero p { font-size: 16.5px; line-height: 1.55; color: #53514B; max-width: 396px; }
  .pills { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 22px; }
  .pill {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 6px 11px; border: 1px solid #D4D0C5; border-radius: 4px;
    background: #FFFFFF; font-size: 12px; font-weight: 600; color: #0C0C0E;
  }
  .dot-red { width: 7px; height: 7px; border-radius: 50%; background: #DC2626; }
  .dot-green { width: 7px; height: 7px; border-radius: 50%; background: #16A34A; }
  .footer-meta {
    display: flex; align-items: center; justify-content: space-between;
    padding-top: 18px; border-top: 1px solid #E2DFD7;
    font-family: 'SF Mono', ui-monospace, monospace; font-size: 12.5px; color: #727069;
  }
  .right {
    position: relative; background: #E8E5DD;
    background-image: radial-gradient(#C8C4B8 1px, transparent 1px);
    background-size: 20px 20px; padding: 36px 28px;
    display: flex; align-items: center; justify-content: center;
  }
  .window {
    width: 714px; height: 446px; border-radius: 7px; border: 1px solid #C8C4B8;
    overflow: hidden; background: #FFFFFF;
    box-shadow: 0 22px 54px rgba(12, 12, 14, 0.16), 0 2px 8px rgba(12, 12, 14, 0.08);
  }
  .window img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
</head>
<body>
  <div class="left">
    <div class="brand">
      <svg width="32" height="32" viewBox="0 0 28 28" fill="none">
        <rect x="1" y="1" width="26" height="26" rx="3" stroke="#0C0C0E" stroke-opacity="0.18" stroke-width="1"/>
        <path d="M6.5 10.5V6.5H10.5M21.5 10.5V6.5H17.5M6.5 17.5V21.5H10.5M21.5 17.5V21.5H17.5" stroke="#0C0C0E" stroke-width="1.8" stroke-linecap="square"/>
        <line x1="5.5" y1="14" x2="22.5" y2="14" stroke="#DC2626" stroke-width="1.6"/>
        <circle cx="19" cy="18.25" r="1.7" fill="#DC2626"/>
      </svg>
      <span class="brand-text">CleanScan</span>
      <span class="brand-zh">净扫台</span>
    </div>
    <div class="hero">
      <h1>Erase Handwriting.<br/>Keep Official Seals.</h1>
      <p>100% offline installable PWA document scanner. Auto-detect corners with Sobel contour vision, erase exam ink &amp; shadows, and export 300DPI A4 PDFs with zero upload.</p>
      <div class="pills">
        <span class="pill"><span class="dot-green"></span>Offline Installable PWA</span>
        <span class="pill"><span class="dot-red"></span>Red Seal Protection</span>
        <span class="pill">Sobel Auto-Corners</span>
        <span class="pill">Manual Brush + Undo/Redo</span>
      </div>
    </div>
    <div class="footer-meta">
      <span>github.com/xixihhhh/cleanscan</span>
      <span>MIT · v0.2.0</span>
    </div>
  </div>
  <div class="right">
    <div class="window"><img src="data:image/png;base64,${shotB64}" /></div>
  </div>
</body>
</html>`;

  const tmp = path.join(os.tmpdir(), `cleanscan-social-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 640,
      deviceScaleFactor: 1,
      mobile: false
    });
    await cdp.send('Page.navigate', { url: `file://${tmp}` });
    await sleep(450);
    await waitPaint(cdp, 80);
    await snap(cdp, outPath);
    console.log(`Generated social preview -> ${outPath}`);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

async function mouseDrag(cdp, x0, y0, x1, y1, steps = 8) {
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: x0,
    y: y0,
    button: 'none'
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: x0,
    y: y0,
    button: 'left',
    buttons: 1,
    clickCount: 1
  });
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: x0 + (x1 - x0) * t,
      y: y0 + (y1 - y0) * t,
      button: 'left',
      buttons: 1
    });
    await sleep(25);
  }
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: x1,
    y: y1,
    button: 'left',
    buttons: 0,
    clickCount: 1
  });
}

async function clickSelector(cdp, selector) {
  const pt = await evalJs(
    cdp,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`
  );
  if (!pt) throw new Error(`Element not found: ${selector}`);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: pt.x,
    y: pt.y,
    button: 'left',
    buttons: 1,
    clickCount: 1
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: pt.x,
    y: pt.y,
    button: 'left',
    buttons: 0,
    clickCount: 1
  });
}

async function captureDemoGif(cdp, serverUrl, outGifPath) {
  const framesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanscan-gif-frames-'));
  let frameIdx = 0;

  const pushFrame = async (repeat = 1) => {
    await waitPaint(cdp, 65);
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false
    });
    const buf = Buffer.from(data, 'base64');
    for (let r = 0; r < repeat; r++) {
      const fName = path.join(framesDir, `frame-${String(frameIdx++).padStart(4, '0')}.png`);
      fs.writeFileSync(fName, buf);
    }
  };

  try {
    // Capture at native 1440x900 desktop studio viewport, then downscale crisply in FFmpeg to 1120x700
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });

    // Scene 1: Warm Alabaster Light Mode — Math Exam Split Curtain
    await cdp.send('Page.navigate', { url: `${serverUrl}/?theme=light&lang=en&page=1` });
    await sleep(1600);
    await pushFrame(6); // Hold crisp intro view

    const frameRect = await evalJs(
      cdp,
      `(() => {
        const r = document.querySelector('.curtain-frame').getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      })()`
    );

    // Smoothly slide curtain across the handwritten Math Exam (0.53 -> 0.16 -> 0.84 -> 0.48)
    const curtainStops = [0.42, 0.30, 0.18, 0.14, 0.24, 0.38, 0.54, 0.70, 0.84, 0.72, 0.54];
    const cy = frameRect.top + frameRect.height * 0.5;
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: frameRect.left + frameRect.width * 0.53,
      y: cy,
      button: 'left',
      buttons: 1,
      clickCount: 1
    });
    for (const frac of curtainStops) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: frameRect.left + frameRect.width * frac,
        y: cy,
        button: 'left',
        buttons: 1
      });
      await pushFrame(frac === 0.14 || frac === 0.84 ? 4 : 2);
    }
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: frameRect.left + frameRect.width * 0.54,
      y: cy,
      button: 'left',
      buttons: 0,
      clickCount: 1
    });
    await pushFrame(3);

    // Scene 2: Manual Erase Mark Brush + Undo/Redo live interaction
    await clickSelector(cdp, '[data-testid="brush-erase-btn"]');
    await pushFrame(3);
    await mouseDrag(
      cdp,
      frameRect.left + frameRect.width * 0.62,
      frameRect.top + frameRect.height * 0.35,
      frameRect.left + frameRect.width * 0.84,
      frameRect.top + frameRect.height * 0.39,
      6
    );
    await pushFrame(5);
    await clickSelector(cdp, '[data-testid="brush-undo-btn"]');
    await pushFrame(4);
    await clickSelector(cdp, '[data-testid="brush-redo-btn"]');
    await pushFrame(4);
    // Toggle Erase Mark off so Curtain Pointer is active again for Scene 4!
    await clickSelector(cdp, '[data-testid="brush-erase-btn"]');
    await sleep(100);

    // Scene 3: Switch to Stamped Business Contract (Page 2) + 4-Corner Unwarp + Auto-Detect Corners
    await evalJs(
      cdp,
      `(() => {
        const cards = document.querySelectorAll('.page-card');
        if (cards[1]) cards[1].click();
      })()`
    );
    await sleep(400);
    await pushFrame(3);

    // Open 4-Corner Unwarp tab (2nd mode tab)
    await evalJs(
      cdp,
      `(() => {
        const tabs = document.querySelectorAll('.mode-tab');
        if (tabs[1]) tabs[1].click();
      })()`
    );
    await sleep(350);
    // Reset corners to full-frame first so Auto-Detect Corners visibly snaps onto the skewed contract!
    await evalJs(
      cdp,
      `(() => {
        const btns = Array.from(document.querySelectorAll('.stage-toolbar button'));
        const reset = btns.find(b => /Reset/i.test(b.textContent || ''));
        if (reset) reset.click();
      })()`
    );
    await pushFrame(5);

    // Click 1-click Auto-Detect Corners (Sobel contour finder)
    await clickSelector(cdp, '[data-testid="auto-detect-corners-btn"]');
    await sleep(350);
    await pushFrame(8); // Hold to show Sobel confidence badge & tightly snapped vermilion corners

    // Click Apply Unwarp -> returns to split curtain on flattened contract
    await evalJs(
      cdp,
      `(() => {
        const btn = document.querySelector('.stage-toolbar .primary-cta');
        if (btn) btn.click();
      })()`
    );
    await sleep(450);

    // Toggle to Obsidian Dark Mode (key 't') to showcase red official seal protection
    await evalJs(
      cdp,
      `(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }));
      })()`
    );
    await sleep(300);
    await pushFrame(5);

    // Slide curtain across stamped contract showing crimson seal preserved while blue/red notes vanish
    const rect2 = await evalJs(
      cdp,
      `(() => {
        const r = document.querySelector('.curtain-frame').getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      })()`
    );
    const cy2 = rect2.top + rect2.height * 0.55;
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: rect2.left + rect2.width * 0.54,
      y: cy2,
      button: 'left',
      buttons: 1,
      clickCount: 1
    });
    for (const frac of [0.38, 0.22, 0.15, 0.32, 0.50, 0.72, 0.85, 0.46]) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: rect2.left + rect2.width * frac,
        y: cy2,
        button: 'left',
        buttons: 1
      });
      await pushFrame(frac === 0.15 || frac === 0.46 ? 6 : 2);
    }
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: rect2.left + rect2.width * 0.46,
      y: cy2,
      button: 'left',
      buttons: 0,
      clickCount: 1
    });
    await pushFrame(8);

    // Encode crisp 2-pass palettegen/paletteuse GIF via FFmpeg
    const palettePath = path.join(framesDir, 'palette.png');
    const inputPattern = path.join(framesDir, 'frame-%04d.png');

    const encodeGif = (width, colors, dither) => {
      execFileSync(
        FFMPEG_PATH,
        [
          '-y',
          '-framerate',
          '10',
          '-i',
          inputPattern,
          '-vf',
          `scale=${width}:-1:flags=lanczos,palettegen=max_colors=${colors}:stats_mode=diff`,
          palettePath
        ],
        { stdio: 'pipe' }
      );
      execFileSync(
        FFMPEG_PATH,
        [
          '-y',
          '-framerate',
          '10',
          '-i',
          inputPattern,
          '-i',
          palettePath,
          '-lavfi',
          `scale=${width}:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=${dither}:diff_mode=rectangle`,
          '-loop',
          '0',
          outGifPath
        ],
        { stdio: 'pipe' }
      );
      return fs.statSync(outGifPath).size;
    };

    let size = encodeGif(1120, 160, 'sierra2_4a');
    if (size >= 1580000) {
      size = encodeGif(1040, 128, 'bayer:bayer_scale=3');
    }
    if (size >= 1580000) {
      size = encodeGif(960, 112, 'bayer:bayer_scale=3');
    }

    // Also save 2 keyframe PNGs in tmp for visual inspection if desired
    console.log(
      `Encoded ${frameIdx} frames -> ${outGifPath} (${(size / 1024).toFixed(1)} KB)`
    );
    if (size >= 1600000) {
      throw new Error(`demo.gif exceeded 1.6MB limit: ${size} bytes`);
    }
  } finally {
    fs.rmSync(framesDir, { recursive: true, force: true });
  }
}

async function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  const server = await startLocalStudioServer({ port: 0 });
  const cdp = await launchChromeWithCdp();
  const consoleErrors = [];
  const externalRequests = [];

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    cdp.on('Runtime.exceptionThrown', (params) => {
      consoleErrors.push(params.exceptionDetails?.text || 'Uncaught exception');
    });
    cdp.on('Network.requestWillBeSent', (params) => {
      const reqUrl = params.request?.url || '';
      if (
        (reqUrl.startsWith('http://') || reqUrl.startsWith('https://')) &&
        !reqUrl.startsWith(server.url)
      ) {
        externalRequests.push(reqUrl);
      }
    });

    // 1. Bespoke PWA icons (zero AI-slop gradients!)
    await renderPwaIcon(cdp, 192, path.join(ASSETS_DIR, 'icon-192.png'));
    await renderPwaIcon(cdp, 512, path.join(ASSETS_DIR, 'icon-512.png'));

    // 2. Capture refreshed 1440x900 Light Mode Exam + verify PWA/UI/topbar layout
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    await cdp.send('Page.navigate', { url: `${server.url}/?theme=light&lang=en&page=1` });
    await sleep(1800);
    await waitPaint(cdp, 150);

    const qa = await evalJs(
      cdp,
      `(() => {
        const topBar = document.querySelector('.top-bar')?.getBoundingClientRect();
        const installBtn = document.querySelector('[data-testid="pwa-install-btn"]')?.getBoundingClientRect();
        const exportBtn = document.querySelector('.top-bar .primary-cta')?.getBoundingClientRect();
        const manifestLink = document.querySelector('link[rel="manifest"]')?.getAttribute('href');
        const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content');
        const jsonLd = document.querySelector('script[type="application/ld+json"]')?.textContent || '';
        return {
          topBarHeight: topBar?.height,
          installBtnVisible: Boolean(installBtn && installBtn.width > 40 && installBtn.right <= 1440),
          exportBtnInsideViewport: Boolean(exportBtn && exportBtn.right <= 1440),
          horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
          manifestLink,
          ogImage,
          hasSoftwareAppLd: jsonLd.includes('SoftwareApplication') && jsonLd.includes('0.2.0')
        };
      })()`
    );
    console.log('Live DOM & PWA QA:', JSON.stringify(qa));
    if (!qa.installBtnVisible || !qa.exportBtnInsideViewport || qa.horizontalOverflow || !qa.hasSoftwareAppLd) {
      throw new Error(`UI/PWA QA check failed: ${JSON.stringify(qa)}`);
    }

    const lightPath = path.join(ASSETS_DIR, 'studio-light-exam.png');
    await snap(cdp, lightPath);
    fs.mkdirSync(path.dirname(BRAIN_SCREENSHOT), { recursive: true });
    fs.copyFileSync(lightPath, BRAIN_SCREENSHOT);
    console.log(`Captured 1440x900 -> ${lightPath} & ${BRAIN_SCREENSHOT}`);

    // Verify Install Offline App button & Service Worker registration
    const swRegs = await evalJs(
      cdp,
      `(async () => {
        if (!('serviceWorker' in navigator)) return 0;
        const regs = await navigator.serviceWorker.getRegistrations();
        return regs.length;
      })()`
    );
    console.log('Active Service Worker registrations:', swRegs);
    if (swRegs < 1) {
      throw new Error('Expected at least 1 active Service Worker registration');
    }

    await clickSelector(cdp, '[data-testid="pwa-install-btn"]');
    await sleep(300);
    const modalOpen = await evalJs(cdp, `Boolean(document.querySelector('.modal-card'))`);
    console.log('Install button click -> fallback modal open:', modalOpen);
    if (modalOpen) {
      await evalJs(cdp, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(150);
    }

    // 3. Refreshed Dark Mode Contract (ZH)
    await cdp.send('Page.navigate', { url: `${server.url}/?theme=dark&lang=zh&page=2` });
    await sleep(1600);
    await waitPaint(cdp, 150);
    const darkPath = path.join(ASSETS_DIR, 'studio-dark-contract.png');
    await snap(cdp, darkPath);
    console.log(`Captured 1440x900 -> ${darkPath}`);

    // 4. Refreshed Composer A4 (ZH)
    await cdp.send('Page.navigate', { url: `${server.url}/?theme=light&lang=zh&mode=composer&page=1` });
    await sleep(1600);
    await waitPaint(cdp, 150);
    const composerPath = path.join(ASSETS_DIR, 'studio-composer-a4.png');
    await snap(cdp, composerPath);
    console.log(`Captured 1440x900 -> ${composerPath}`);

    // 5. Refreshed 1280x640 Social Preview (v0.2.0)
    await buildSocialPreview(cdp, lightPath, path.join(ASSETS_DIR, 'social-preview.png'));

    // 6. REAL Animated demo.gif (<1.6MB, 2-pass FFmpeg palettegen/paletteuse)
    await captureDemoGif(cdp, server.url, path.join(ASSETS_DIR, 'demo.gif'));

    // 7. Verify PWA static endpoints on local server
    for (const p of ['/manifest.webmanifest', '/sw.js', '/robots.txt', '/sitemap.xml', '/llms.txt', '/assets/icon-192.png', '/assets/icon-512.png', '/assets/demo.gif']) {
      const r = await fetch(`${server.url}${p}`);
      if (r.status !== 200) throw new Error(`Expected 200 for ${p}, got ${r.status}`);
    }
    console.log('All local PWA/SEO/GIF HTTP 200 endpoints verified.');

    console.log(`Console errors: ${consoleErrors.length}`);
    console.log(`External network requests: ${externalRequests.length}`);
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors: ${consoleErrors.join('; ')}`);
    }
    if (externalRequests.length > 0) {
      throw new Error(`External requests detected: ${externalRequests.join('; ')}`);
    }
  } finally {
    await cdp.cleanup();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
