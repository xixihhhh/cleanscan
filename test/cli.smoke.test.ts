import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decodeImageBuffer,
  encodeJpeg,
  encodePng,
  writeImageFile
} from '../src/cli/codec.js';
import { runCli } from '../src/cli/cli.js';
import { startLocalStudioServer } from '../src/cli/server.js';
import {
  createSolidImage,
  generateProceduralDemoPure
} from '../src/engine/index.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!;
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('CleanScan CLI, Codec & Offline Local Server', () => {
  it('round-trips lossless PNG and high-quality JPEG buffers accurately', () => {
    const src = createSolidImage(48, 48, 210, 42, 38, 255);
    const pngBytes = encodePng(src);
    const fromPng = decodeImageBuffer(pngBytes);
    expect(fromPng.width).toBe(48);
    expect(fromPng.height).toBe(48);
    expect(fromPng.data[0]).toBe(210);
    expect(fromPng.data[1]).toBe(42);
    expect(fromPng.data[2]).toBe(38);

    const jpgBytes = encodeJpeg(src, 94);
    const fromJpg = decodeImageBuffer(jpgBytes);
    expect(fromJpg.width).toBe(48);
    expect(Math.abs(fromJpg.data[0] - 210)).toBeLessThan(8);
  });

  it('returns exit code 0 for --help and --version', async () => {
    expect(await runCli(['--help'])).toBe(0);
    expect(await runCli(['--version'])).toBe(0);
  });

  it('executes "cleanscan demo" end-to-end and generates cleaned PNGs + 2-page PDF', async () => {
    const outDir = makeTempDir('cleanscan-demo-');
    const code = await runCli(['demo', '-o', outDir, '--json']);
    expect(code).toBe(0);

    expect(fs.existsSync(path.join(outDir, '01-math-exam-cleaned.png'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, '02-stamped-contract-cleaned.png'))).toBe(true);

    const pdfPath = path.join(outDir, 'cleanscan-demo.pdf');
    expect(fs.existsSync(pdfPath)).toBe(true);
    const pdfStr = fs.readFileSync(pdfPath).toString('latin1');
    expect(pdfStr.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfStr).toContain('/Count 2');
  });

  it('executes "cleanscan scan" on a batch directory with preset + multi-page PDF + batch ZIP & comparison cards', async () => {
    const inDir = makeTempDir('cleanscan-in-');
    const outDir = makeTempDir('cleanscan-out-');
    const pdfOut = path.join(outDir, 'batch.pdf');
    const zipOut = path.join(outDir, 'batch.zip');

    const exam = generateProceduralDemoPure('math-exam', 420, 594);
    const contract = generateProceduralDemoPure('stamped-contract', 420, 594);
    writeImageFile(path.join(inDir, '01-exam.png'), exam.image, 'png');
    writeImageFile(path.join(inDir, '02-contract.jpg'), contract.image, 'jpeg');

    const code = await runCli([
      'scan',
      inDir,
      '-o',
      outDir,
      '--preset',
      'contract',
      '--protect-seal',
      '--pdf',
      pdfOut,
      '--zip',
      zipOut,
      '--compare-card',
      '--json'
    ]);
    expect(code).toBe(0);

    expect(fs.existsSync(path.join(outDir, '01-exam-clean.png'))).toBe(true);
    expect(fs.existsSync(path.join(outDir, '02-contract-clean.png'))).toBe(true);
    expect(fs.existsSync(pdfOut)).toBe(true);
    expect(fs.existsSync(zipOut)).toBe(true);

    const pdfText = fs.readFileSync(pdfOut).toString('latin1');
    expect(pdfText).toContain('/Count 2');

    // Verify ZIP magic header & EOCD signature with 4 entries (2 pages + 2 comparison cards)
    const zipBuf = fs.readFileSync(zipOut);
    expect(zipBuf.readUInt32LE(0)).toBe(0x04034b50);
    const eocdPos = zipBuf.length - 22;
    expect(zipBuf.readUInt32LE(eocdPos)).toBe(0x06054b50);
    expect(zipBuf.readUInt16LE(eocdPos + 10)).toBe(4);
  });

  it('executes "cleanscan compose" with B5 paper size, 30% lined answer space & header bar', async () => {
    const workDir = makeTempDir('cleanscan-compose-');
    const c1 = path.join(workDir, 'q1.png');
    const c2 = path.join(workDir, 'q2.png');
    const outPdf = path.join(workDir, 'mistakes.pdf');

    writeImageFile(c1, createSolidImage(400, 180, 245, 245, 245, 255), 'png');
    writeImageFile(c2, createSolidImage(400, 180, 245, 245, 245, 255), 'png');

    const code = await runCli([
      'compose',
      c1,
      c2,
      '-o',
      outPdf,
      '--paper',
      'B5',
      '--dpi',
      '150',
      '--columns',
      '1',
      '--answer-space',
      '30',
      '--answer-style',
      'lined',
      '--header-bar',
      '--title',
      'MATH ERRORS',
      '--json'
    ]);
    expect(code).toBe(0);
    expect(fs.existsSync(outPdf)).toBe(true);
    const pdfText = fs.readFileSync(outPdf).toString('latin1');
    expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfText).toContain('/Title (MATH ERRORS)');
    expect(pdfText).toContain('/MediaBox [0 0 498.90 708.66]');
  });

  it('starts offline local server with X-CleanScan-Offline header and blocks path traversal', async () => {
    const staticDir = makeTempDir('cleanscan-web-');
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<html><body>CleanScan OK</body></html>');

    const srv = await startLocalStudioServer({ port: 0, rootDir: staticDir });
    try {
      const res = await fetch(srv.url);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-cleanscan-offline')).toBe('true');
      const body = await res.text();
      expect(body).toContain('CleanScan OK');

      const traversal = await fetch(`${srv.url}/..%2F..%2Fetc%2Fpasswd`);
      expect(traversal.status).toBe(403);
    } finally {
      await srv.close();
    }
  });
});
