import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  buildMultiPagePdf, composeA4Worksheets, createSolidImage, losslessPdfPage,
  movePage, orderPages, type RGBAImage,
} from '../src/engine/index.js';
import { runCli } from '../src/cli/cli.js';
import { readImageFile, writeImageFile } from '../src/cli/codec.js';
import { readFolderEntry } from '../src/web/folder-drop.js';

function pdfImages(pdf: Uint8Array) {
  const str = Buffer.from(pdf).toString('latin1');
  return Array.from(str.matchAll(/\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g), m => {
    const start = m.index! + m[0].length;
    return inflateSync(pdf.subarray(start, start + Number(m[1])));
  });
}

describe('Booklet page order', () => {
  it('moves a page without replacing it and requires a complete index permutation', () => {
    const ids = ['a', 'b', 'c'];
    expect(movePage(ids, 0, 2)).toEqual(['b', 'c', 'a']);
    expect(movePage(ids, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(movePage(ids, -1, 0)).toBe(ids);
    expect(ids).toEqual(['a', 'b', 'c']);
    expect(orderPages(ids, '3,1,2')).toEqual(['c', 'a', 'b']);
    for (const order of ['0,2,3', '2,1', '1,1,2', '1,2,4', '1,2,1.5']) {
      expect(() => orderPages(ids, order)).toThrow('--order');
    }
  });

  it('reads all directory batches and subfolders before natural sorting', async () => {
    const file = (name: string) => ({ name, isFile: true, file: (cb: (file: File) => void) => cb(new File(['x'], name)) });
    const dir = (name: string, batches: unknown[][]) => ({
      name, isDirectory: true, createReader: () => ({
        readEntries: (cb: (entries: unknown[]) => void) => cb(batches.shift() ?? []),
      }),
    });
    const root = dir('exam', [[file('10.jpg')], [file('2.jpg'), file('.hidden')], [dir('part', [[file('extra.png')]])]]);
    expect((await readFolderEntry(root as unknown as FileSystemEntry)).map(f => f.name)).toEqual(['2.jpg', '10.jpg', 'extra.png']);
  });

  it('embeds exact RGB pixels in reordered A4 pages', () => {
    const pages = [25, 70, 245].map(v => losslessPdfPage(createSolidImage(24, 32, v, 41, 93)));
    const pdf = buildMultiPagePdf(movePage(pages, 2, 0));
    const text = Buffer.from(pdf).toString('latin1');
    expect(text).toContain('/Count 3');
    expect(text.match(/\/MediaBox \[0 0 595.28 841.89\]/g)).toHaveLength(3);
    expect(text).not.toContain('/DCTDecode');
    expect(pdfImages(pdf).map(data => [...data.subarray(0, 3)])).toEqual([[245, 41, 93], [25, 41, 93], [70, 41, 93]]);
  });

  it('scans nested CLI folders, preserves duplicate stems and exports PNG and PDF worksheets', async () => {
    const root = mkdtempSync(join(tmpdir(), 'booklet-'));
    try {
      const folder = join(root, 'exam');
      const out = join(root, 'out');
      for (const [index, file] of ['2.png', '10.png', 'unit/2.png'].entries()) {
        writeImageFile(join(folder, file), createSolidImage(110 + index, 160, 220, 220, 240));
      }
      const pdf = join(root, 'exam.pdf');
      expect(await runCli(['scan', folder, '--order', '3,1,2', '--preset', 'bw', '--pdf', pdf, '-o', out])).toBe(0);
      expect(pdfImages(readFileSync(pdf)).map(data => data.length / (160 * 3))).toEqual([112, 110, 111]);
      expect(readdirSync(out)).toHaveLength(3);
      const sheet = join(root, 'practice.pdf');
      await runCli(['compose', folder, '--answer-style', 'dot-grid', '--answer-spacing', '5',
        '--answer-space', '30', '--png-dir', out, '-o', sheet]);
      const img = readImageFile(join(out, 'worksheet-001.png'));
      const data = pdfImages(readFileSync(sheet))[0];
      expect(data.length).toBe(img.width * img.height * 3);
      const pos = data.indexOf(Buffer.from([214, 211, 205]));
      expect(pos).toBeGreaterThan(0);
      expect([...img.data.slice(pos / 3 * 4, pos / 3 * 4 + 4)]).toEqual([214, 211, 205, 255]);
      await expect(runCli(['compose', folder, '--answer-style', 'unknown'])).rejects.toThrow('--answer-style');
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

function rgb(img: RGBAImage, x: number, y: number) {
  const i = (y * img.width + x) * 4;
  return [...img.data.subarray(i, i + 3)];
}

describe('Physical answer templates', () => {
  for (const dpi of [150, 300] as const) {
    for (const style of ['dot-grid', 'ruled', 'blank'] as const) {
      it(`keeps ${style} inside 2-column answer bounds at ${dpi} dpi`, () => {
        const q = { id: 'one', image: createSolidImage(450, 240, 32, 56, 72) };
        const [sheet] = composeA4Worksheets([q, { ...q, id: 'two' }], {
          dpi, columns: 2, showHeaderBar: true, answerSpaceRatio: 0.5,
          answerSpaceStyle: style, answerSpacingMm: 4,
        });
        for (const placement of sheet.placements) {
          const box = placement.answerRect!;
          const pitch = 4 * dpi / 25.4;
          expect(box.y).toBeGreaterThan(placement.rect.y + placement.rect.height);
          expect(rgb(sheet.image, placement.rect.x, placement.rect.y)).toEqual([32, 56, 72]);
          for (let i = 0; i < 3; i++) {
            const x = box.x + Math.round(pitch / 2);
            const y = box.y + Math.round((i + 0.5) * pitch);
            expect(rgb(sheet.image, x, y)).toEqual(style === 'blank' ? [255, 255, 255] : [214, 211, 205]);
            expect(rgb(sheet.image, x + 8, y)).toEqual(style === 'ruled' ? [214, 211, 205] : [255, 255, 255]);
            expect(rgb(sheet.image, box.x - 1, y)).toEqual([255, 255, 255]);
          }
          expect(rgb(sheet.image, box.x, box.y + box.height)).toEqual([255, 255, 255]);
        }
      });
    }
  }
  it('rejects invalid pitch and supports explicit styles with default workspace height', () => {
    const q = { id: 'test', image: createSolidImage(120, 80) };
    for (const n of [NaN, -1, 0, 13]) {
      expect(() => composeA4Worksheets([q], { answerSpacingMm: n })).toThrow('spacing');
    }
    expect(composeA4Worksheets([q], { answerSpaceStyle: 'dot-grid' })[0].placements[0].answerRect).toBeDefined();
  });
});
