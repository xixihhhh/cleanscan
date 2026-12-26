#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SCAN_OPTIONS,
  PRESET_OPTIONS,
  PdfPageInput,
  ScanOptions,
  ScanPresetId,
  buildMultiPagePdf,
  composeA4Worksheets,
  detectDocumentQuad,
  generateProceduralDemoPure,
  runScanPipeline
} from '../engine/index.js';
import {
  encodeJpeg,
  readImageFile,
  writeImageFile
} from './codec.js';
import { startLocalStudioServer } from './server.js';

const VERSION = '0.3.0';

function printHelp(): void {
  console.log(`CleanScan v${VERSION} — 100% Local-First Document Scanner & Handwriting Eraser

Usage:
  cleanscan scan <inputs...> -o <outDir> [options]
  cleanscan compose <inputs...> -o <worksheet.pdf> [options]
  cleanscan demo -o <outDir> [--pdf <demo.pdf>]
  cleanscan serve [--port 4173] [--host 127.0.0.1]

Scan Options:
  -o, --out <dir>            Output directory for cleaned images (default: ./cleanscan-out)
  --pdf <file.pdf>           Also export all cleaned pages as a multi-page A4 PDF
  --preset <name>            Preset: exam | contract | notes | bw
  --config <recipe.json>     Load JSON scan recipe exported from CleanScan Studio
  --format <png|jpg>         Output image format (default: png)
  --erase-blue               Erase blue ballpoint/gel handwriting
  --no-erase-blue            Keep blue handwriting
  --erase-red                Erase red pen / teacher grading marks
  --no-erase-red             Keep red pen marks
  --erase-pencil             Erase light graphite pencil strokes
  --no-erase-pencil          Keep graphite pencil strokes
  --protect-seal             Preserve crimson official circular/oval seals
  --no-protect-seal          Disable official seal protection
  --no-shadow                Disable shadow & uneven lighting removal
  --shadow-strength <0..1>   Shadow removal intensity (default: 0.92)
  --whiten <0..1>            Paper white-point whitening (default: 0.72)
  --ink-threshold <60..210>  Black print preservation threshold (default: 142)
  --auto-unwarp              Auto-detect desk borders & apply 4-corner homography
  --monochrome               Output archival B&W (still keeps protected seals)
  --json                     Print structured JSON summary to stdout

Compose Options:
  -o, --out <file.pdf>       Target A4 PDF worksheet path (default: ./worksheet.pdf)
  --dpi <150|300>            Output DPI (default: 150)
  --columns <1|2>            Layout columns per A4 sheet (default: 1)
  --title <text>             Header title on each A4 sheet

Examples:
  cleanscan scan exam1.jpg exam2.jpg -o cleaned --preset exam --pdf blank-exam.pdf
  cleanscan scan ./contracts -o cleaned --preset contract --protect-seal --pdf archive.pdf
  cleanscan demo -o ./demo-out --pdf ./demo-out/cleanscan-demo.pdf
  cleanscan serve --port 4173
`);
}

function collectInputFiles(inputs: string[]): string[] {
  const results: string[] = [];
  const exts = new Set(['.png', '.jpg', '.jpeg']);
  for (const input of inputs) {
    const resolved = path.resolve(input);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Input path not found: ${input}`);
    }
    const st = fs.statSync(resolved);
    if (st.isDirectory()) {
      const entries = fs.readdirSync(resolved).sort();
      for (const entry of entries) {
        const full = path.join(resolved, entry);
        if (fs.statSync(full).isFile() && exts.has(path.extname(entry).toLowerCase())) {
          results.push(full);
        }
      }
    } else if (st.isFile()) {
      results.push(resolved);
    }
  }
  return results;
}

function parseFloatFlag(val: string | undefined, name: string): number {
  const num = Number(val);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric value for ${name}: ${val ?? '(missing)'}`);
  }
  return num;
}

export async function runCli(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv.includes('-h') || argv.includes('--help')) {
    printHelp();
    return 0;
  }
  if (argv.includes('-v') || argv.includes('--version')) {
    console.log(VERSION);
    return 0;
  }

  const command = argv[0];
  const rest = argv.slice(1);

  if (command === 'serve') {
    let port = 4173;
    let host = '127.0.0.1';
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--port' || rest[i] === '-p') {
        port = Math.round(parseFloatFlag(rest[++i], '--port'));
      } else if (rest[i] === '--host') {
        host = rest[++i] ?? host;
      }
    }
    const handle = await startLocalStudioServer({ port, host });
    console.log(`CleanScan Offline Studio running at ${handle.url}`);
    console.log(`Serving local bundle from ${handle.rootDir} (100% offline — zero cloud upload)`);
    console.log('Press Ctrl+C to stop.');
    await new Promise<void>((resolve) => {
      const shutdown = () => {
        void handle.close().then(resolve);
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    });
    return 0;
  }

  if (command === 'demo') {
    let outDir = './cleanscan-demo';
    let pdfPath: string | undefined;
    let jsonMode = false;

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '-o' || arg === '--out') outDir = rest[++i] ?? outDir;
      else if (arg === '--pdf') pdfPath = rest[++i];
      else if (arg === '--json') jsonMode = true;
    }

    const absOut = path.resolve(outDir);
    fs.mkdirSync(absOut, { recursive: true });

    const examDemo = generateProceduralDemoPure('math-exam', 900, 1272);
    const contractDemo = generateProceduralDemoPure('stamped-contract', 900, 1272);

    const examResult = runScanPipeline(examDemo.image, {
      ...PRESET_OPTIONS.exam
    });
    const contractResult = runScanPipeline(contractDemo.image, {
      ...PRESET_OPTIONS.contract,
      quad: contractDemo.recommendedQuad
    });

    writeImageFile(path.join(absOut, '01-math-exam-original.png'), examDemo.image, 'png');
    writeImageFile(path.join(absOut, '01-math-exam-cleaned.png'), examResult.image, 'png');
    writeImageFile(path.join(absOut, '02-stamped-contract-original.png'), contractDemo.image, 'png');
    writeImageFile(path.join(absOut, '02-stamped-contract-cleaned.png'), contractResult.image, 'png');

    const finalPdf = pdfPath ? path.resolve(pdfPath) : path.join(absOut, 'cleanscan-demo.pdf');
    const pdfPages: PdfPageInput[] = [
      {
        kind: 'jpeg',
        width: examResult.image.width,
        height: examResult.image.height,
        jpegBytes: encodeJpeg(examResult.image, 92)
      },
      {
        kind: 'jpeg',
        width: contractResult.image.width,
        height: contractResult.image.height,
        jpegBytes: encodeJpeg(contractResult.image, 92)
      }
    ];
    const pdfBytes = buildMultiPagePdf(pdfPages, { title: 'CleanScan Demo Bundle' });
    fs.mkdirSync(path.dirname(finalPdf), { recursive: true });
    fs.writeFileSync(finalPdf, pdfBytes);

    const summary = {
      outDir: absOut,
      pdf: finalPdf,
      pdfBytes: pdfBytes.length,
      documents: [
        { name: 'math-exam', stats: examResult.stats },
        { name: 'stamped-contract', stats: contractResult.stats }
      ]
    };

    if (jsonMode) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`Generated CleanScan demo bundle in ${absOut}`);
      console.log(
        `  1. Math Exam: erased ${examResult.stats.erasedBluePixels} blue px, ${examResult.stats.erasedRedPixels} red px (${examResult.stats.elapsedMs}ms)`
      );
      console.log(
        `  2. Stamped Contract: preserved ${contractResult.stats.protectedSealPixels} seal px (${contractResult.stats.sealRegions.length} seal detected), erased ${contractResult.stats.erasedBluePixels} blue px (${contractResult.stats.elapsedMs}ms)`
      );
      console.log(`  PDF exported: ${finalPdf} (${pdfBytes.length} bytes, 2 A4 pages)`);
    }
    return 0;
  }

  if (command === 'compose') {
    const inputs: string[] = [];
    let outPdf = './worksheet.pdf';
    let dpi: 150 | 300 = 150;
    let columns: 1 | 2 = 1;
    let title = 'CLEANSCAN MISTAKE WORKSHEET';
    let jsonMode = false;

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '-o' || arg === '--out') outPdf = rest[++i] ?? outPdf;
      else if (arg === '--dpi') dpi = parseFloatFlag(rest[++i], '--dpi') >= 250 ? 300 : 150;
      else if (arg === '--columns') columns = parseFloatFlag(rest[++i], '--columns') >= 2 ? 2 : 1;
      else if (arg === '--title') title = rest[++i] ?? title;
      else if (arg === '--json') jsonMode = true;
      else if (!arg.startsWith('-')) inputs.push(arg);
    }

    const files = collectInputFiles(inputs);
    if (files.length === 0) {
      throw new Error('No input PNG/JPEG files provided to compose.');
    }

    const problems = files.map((file, idx) => ({
      id: `item-${idx + 1}`,
      image: readImageFile(file),
      label: path.basename(file)
    }));

    const sheets = composeA4Worksheets(problems, {
      dpi,
      columns,
      headerTitle: title,
      showNumbers: true
    });

    const pdfPages: PdfPageInput[] = sheets.map((sheet) => ({
      kind: 'jpeg',
      width: sheet.image.width,
      height: sheet.image.height,
      jpegBytes: encodeJpeg(sheet.image, 92)
    }));
    const pdfBytes = buildMultiPagePdf(pdfPages, { title });
    const absPdf = path.resolve(outPdf);
    fs.mkdirSync(path.dirname(absPdf), { recursive: true });
    fs.writeFileSync(absPdf, pdfBytes);

    if (jsonMode) {
      console.log(
        JSON.stringify(
          {
            pdf: absPdf,
            pages: sheets.length,
            problems: problems.length,
            dpi,
            bytes: pdfBytes.length
          },
          null,
          2
        )
      );
    } else {
      console.log(
        `Composed ${problems.length} crops onto ${sheets.length} A4 page(s) (${dpi} DPI) -> ${absPdf}`
      );
    }
    return 0;
  }

  if (command === 'scan') {
    const inputs: string[] = [];
    let outDir = './cleanscan-out';
    let pdfPath: string | undefined;
    let format: 'png' | 'jpeg' = 'png';
    let autoUnwarp = false;
    let jsonMode = false;
    let opts: ScanOptions = { ...DEFAULT_SCAN_OPTIONS };

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '-o' || arg === '--out') outDir = rest[++i] ?? outDir;
      else if (arg === '--pdf') pdfPath = rest[++i];
      else if (arg === '--format') {
        const f = (rest[++i] ?? 'png').toLowerCase();
        format = f === 'jpg' || f === 'jpeg' ? 'jpeg' : 'png';
      } else if (arg === '--preset') {
        const p = (rest[++i] ?? '') as ScanPresetId;
        if (!(p in PRESET_OPTIONS)) {
          throw new Error(`Unknown preset "${p}". Use: exam | contract | notes | bw`);
        }
        opts = { ...opts, ...PRESET_OPTIONS[p] };
      } else if (arg === '--config') {
        const cfgFile = rest[++i];
        if (!cfgFile) throw new Error('Missing file path for --config');
        const parsed = JSON.parse(fs.readFileSync(path.resolve(cfgFile), 'utf8')) as Partial<ScanOptions>;
        opts = { ...opts, ...parsed };
      } else if (arg === '--erase-blue') opts.eraseBlue = true;
      else if (arg === '--no-erase-blue') opts.eraseBlue = false;
      else if (arg === '--erase-red') opts.eraseRed = true;
      else if (arg === '--no-erase-red') opts.eraseRed = false;
      else if (arg === '--erase-pencil') opts.erasePencil = true;
      else if (arg === '--no-erase-pencil') opts.erasePencil = false;
      else if (arg === '--protect-seal') opts.protectRedSeal = true;
      else if (arg === '--no-protect-seal') opts.protectRedSeal = false;
      else if (arg === '--no-shadow') opts.removeShadow = false;
      else if (arg === '--shadow-strength') opts.shadowStrength = parseFloatFlag(rest[++i], '--shadow-strength');
      else if (arg === '--whiten') opts.paperWhiten = parseFloatFlag(rest[++i], '--whiten');
      else if (arg === '--ink-threshold') opts.inkThreshold = parseFloatFlag(rest[++i], '--ink-threshold');
      else if (arg === '--monochrome') opts.monochrome = true;
      else if (arg === '--auto-unwarp') autoUnwarp = true;
      else if (arg === '--json') jsonMode = true;
      else if (!arg.startsWith('-')) inputs.push(arg);
      else throw new Error(`Unknown flag: ${arg}`);
    }

    const files = collectInputFiles(inputs);
    if (files.length === 0) {
      throw new Error('No input PNG/JPEG files found. Pass one or more image files or a directory.');
    }

    const absOut = path.resolve(outDir);
    fs.mkdirSync(absOut, { recursive: true });

    const pdfPages: PdfPageInput[] = [];
    const resultsSummary: Array<{
      input: string;
      output: string;
      stats: ReturnType<typeof runScanPipeline>['stats'];
    }> = [];

    for (const file of files) {
      const img = readImageFile(file);
      const perPageOpts: ScanOptions = { ...opts };
      if (autoUnwarp) {
        perPageOpts.quad = detectDocumentQuad(img);
      }
      const res = runScanPipeline(img, perPageOpts);
      const base = path.basename(file, path.extname(file));
      const ext = format === 'jpeg' ? '.jpg' : '.png';
      const outPath = path.join(absOut, `${base}-clean${ext}`);
      writeImageFile(outPath, res.image, format);

      if (pdfPath) {
        pdfPages.push({
          kind: 'jpeg',
          width: res.image.width,
          height: res.image.height,
          jpegBytes: encodeJpeg(res.image, 92)
        });
      }

      resultsSummary.push({
        input: file,
        output: outPath,
        stats: res.stats
      });
    }

    let exportedPdf: string | undefined;
    let pdfSize = 0;
    if (pdfPath) {
      exportedPdf = path.resolve(pdfPath);
      const pdfBytes = buildMultiPagePdf(pdfPages, { title: 'CleanScan Batch Export' });
      fs.mkdirSync(path.dirname(exportedPdf), { recursive: true });
      fs.writeFileSync(exportedPdf, pdfBytes);
      pdfSize = pdfBytes.length;
    }

    if (jsonMode) {
      console.log(
        JSON.stringify(
          {
            processed: resultsSummary.length,
            outDir: absOut,
            pdf: exportedPdf ?? null,
            pdfBytes: pdfSize,
            files: resultsSummary
          },
          null,
          2
        )
      );
    } else {
      for (const item of resultsSummary) {
        console.log(
          `✓ ${path.basename(item.input)} -> ${item.output} (${item.stats.elapsedMs}ms, seals=${item.stats.sealRegions.length}, blueErased=${item.stats.erasedBluePixels}, redErased=${item.stats.erasedRedPixels})`
        );
      }
      if (exportedPdf) {
        console.log(`✓ PDF exported: ${exportedPdf} (${pdfPages.length} pages, ${pdfSize} bytes)`);
      }
    }
    return 0;
  }

  throw new Error(`Unknown command "${command}". Run "cleanscan --help" for usage.`);
}

// Run when executed directly as CLI binary (supports symlinked .bin/cleanscan via npx)
function isDirectCliExecution(): boolean {
  if (typeof process === 'undefined' || !process.argv[1]) return false;
  try {
    const invoked = fs.realpathSync(process.argv[1]);
    const current = fs.realpathSync(fileURLToPath(import.meta.url));
    return invoked === current;
  } catch {
    return (
      process.argv[1].endsWith('cli.js') ||
      process.argv[1].endsWith('cli.ts') ||
      path.basename(process.argv[1]).replace(/\.cmd$/i, '') === 'cleanscan'
    );
  }
}

if (isDirectCliExecution()) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`cleanscan error: ${msg}`);
      process.exitCode = 1;
    });
}
