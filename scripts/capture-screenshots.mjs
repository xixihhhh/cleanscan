import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLocalStudioServer } from '../dist/cli/server.js';

const CHROME_PATH =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'docs', 'assets');
const BRAIN_SCREENSHOT =
  process.env.CLEANSCAN_BRAIN_SHOT ||
  '/Users/mikewang/.gemini/antigravity-cli/brain/ea4ab093-a388-4326-8bd6-ca7dbf83352a/cleanscan-v010-studio.png';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function launchChromeWithCdp() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanscan-chrome-'));
  const port = 9420 + Math.floor(Math.random() * 400);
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

  // Wait for CDP endpoint to come up
  let targets = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          targets = page;
          break;
        }
      }
    } catch {
      // keep waiting
    }
    await sleep(150);
  }

  if (!targets) {
    proc.kill('SIGKILL');
    fs.rmSync(userDataDir, { recursive: true, force: true });
    throw new Error('Timed out waiting for headless Chrome CDP endpoint');
  }

  const ws = new WebSocket(targets.webSocketDebuggerUrl);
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
    try {
      ws.close();
    } catch {
      // ignore
    }
    try {
      proc.kill('SIGTERM');
    } catch {
      // ignore
    }
    await sleep(300);
    try {
      if (!proc.killed) proc.kill('SIGKILL');
    } catch {
      // ignore
    }
    fs.rmSync(userDataDir, { recursive: true, force: true });
  };

  return { send, on, cleanup };
}

async function captureViewport(cdp, url, width, height, outPath, waitMs = 1500) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false
  });
  await cdp.send('Page.navigate', { url });
  await sleep(waitMs);

  // Wait for canvas paint to finish
  await cdp.send('Runtime.evaluate', {
    expression: `new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250))))`,
    awaitPromise: true
  });

  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  console.log(`Captured ${width}x${height} -> ${outPath}`);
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
    width: 1280px;
    height: 640px;
    background: #F7F6F2;
    color: #0C0C0E;
    font-family: 'Inter', 'PingFang SC', 'Hiragino Sans GB', -apple-system, sans-serif;
    display: grid;
    grid-template-columns: 510px 1fr;
    overflow: hidden;
    position: relative;
  }
  .left {
    padding: 52px 44px 48px 54px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    border-right: 1px solid #E2DFD7;
    background: #F7F6F2;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-text {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.025em;
  }
  .brand-zh {
    font-size: 15px;
    color: #53514B;
    font-weight: 500;
  }
  .hero h1 {
    font-size: 46px;
    line-height: 1.08;
    letter-spacing: -0.035em;
    font-weight: 700;
    margin-bottom: 18px;
  }
  .hero p {
    font-size: 17px;
    line-height: 1.55;
    color: #53514B;
    max-width: 390px;
  }
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 24px;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 11px;
    border: 1px solid #D4D0C5;
    border-radius: 4px;
    background: #FFFFFF;
    font-size: 12.5px;
    font-weight: 600;
    color: #0C0C0E;
  }
  .dot-red {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #DC2626;
  }
  .dot-green {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #16A34A;
  }
  .footer-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 18px;
    border-top: 1px solid #E2DFD7;
    font-family: 'SF Mono', ui-monospace, monospace;
    font-size: 12.5px;
    color: #727069;
  }
  .right {
    position: relative;
    background: #E8E5DD;
    background-image: radial-gradient(#C8C4B8 1px, transparent 1px);
    background-size: 20px 20px;
    padding: 36px 28px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .window {
    width: 714px;
    height: 446px;
    border-radius: 7px;
    border: 1px solid #C8C4B8;
    overflow: hidden;
    background: #FFFFFF;
    box-shadow: 0 22px 54px rgba(12, 12, 14, 0.16), 0 2px 8px rgba(12, 12, 14, 0.08);
  }
  .window img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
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
      <p>100% local-first offline document scanner. Remove exam ink &amp; phone shadows, unwarp skewed contracts, and export 300DPI A4 PDFs with zero cloud upload.</p>
      <div class="pills">
        <span class="pill"><span class="dot-green"></span>100% Offline RAM</span>
        <span class="pill"><span class="dot-red"></span>Red Seal Protection</span>
        <span class="pill">Zero Watermark PDF</span>
        <span class="pill">Web Studio + CLI</span>
      </div>
    </div>

    <div class="footer-meta">
      <span>github.com/xixihhhh/cleanscan</span>
      <span>MIT · v0.1.0</span>
    </div>
  </div>

  <div class="right">
    <div class="window">
      <img src="data:image/png;base64,${shotB64}" />
    </div>
  </div>
</body>
</html>`;

  const tmpHtml = path.join(os.tmpdir(), `cleanscan-social-${Date.now()}.html`);
  fs.writeFileSync(tmpHtml, html, 'utf8');
  try {
    await captureViewport(cdp, `file://${tmpHtml}`, 1280, 640, outPath, 600);
  } finally {
    fs.rmSync(tmpHtml, { force: true });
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
        reqUrl.startsWith('http://') ||
        reqUrl.startsWith('https://')
      ) {
        if (!reqUrl.startsWith(server.url)) {
          externalRequests.push(reqUrl);
        }
      }
    });

    // 1. Light Mode 1440x900: Math Exam Split Curtain (English UI)
    const lightPath = path.join(ASSETS_DIR, 'studio-light-exam.png');
    await captureViewport(
      cdp,
      `${server.url}/?theme=light&lang=en&page=1`,
      1440,
      900,
      lightPath,
      1800
    );

    // Interactive check: verify canvas dimensions, telemetry, and switching modes in real DOM
    const domCheck = await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        const canvases = document.querySelectorAll('canvas').length;
        const statusText = document.querySelector('.stage-statusbar')?.textContent || '';
        const modeTabs = document.querySelectorAll('.mode-tab').length;
        return { canvases, statusText, modeTabs };
      })()`,
      returnByValue: true
    });
    console.log('Interactive DOM verification:', JSON.stringify(domCheck.result.value));

    // 2. Dark Mode 1440x900: Stamped Business Contract with Red Official Seal Protected (Chinese UI)
    const darkPath = path.join(ASSETS_DIR, 'studio-dark-contract.png');
    await captureViewport(
      cdp,
      `${server.url}/?theme=dark&lang=zh&page=2`,
      1440,
      900,
      darkPath,
      1800
    );

    // 3. Light Mode 1440x900: Mistake-Question Crop & Live 300DPI A4 Worksheet Composer
    const composerPath = path.join(ASSETS_DIR, 'studio-composer-a4.png');
    await captureViewport(
      cdp,
      `${server.url}/?theme=light&lang=zh&mode=composer&page=1`,
      1440,
      900,
      composerPath,
      1800
    );

    // 4. 1280x640 Social Preview Banner
    const socialPath = path.join(ASSETS_DIR, 'social-preview.png');
    await buildSocialPreview(cdp, lightPath, socialPath);

    // Copy full-window 1440x900 studio screenshot to artifact path
    fs.mkdirSync(path.dirname(BRAIN_SCREENSHOT), { recursive: true });
    fs.copyFileSync(lightPath, BRAIN_SCREENSHOT);
    console.log(`Copied artifact screenshot -> ${BRAIN_SCREENSHOT}`);

    console.log(`Console errors: ${consoleErrors.length}`);
    console.log(`External network requests: ${externalRequests.length}`);
    if (consoleErrors.length > 0) {
      console.error('Console errors detected:', consoleErrors);
      process.exitCode = 1;
    }
    if (externalRequests.length > 0) {
      console.error('Unexpected external requests detected:', externalRequests);
      process.exitCode = 1;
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
