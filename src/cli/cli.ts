#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AnswerSpaceRatio,
  AnswerSpaceStyle,
  DEFAULT_SCAN_OPTIONS,
  PRESET_OPTIONS,
  PaperSizePreset,
  PdfPageInput,
  ScanOptions,
  ScanPresetId,
  ZipInputEntry,
  buildMultiPagePdf,
  comparePageNames,
  losslessPdfPage,
  orderPages,
  composeA4Worksheets,
  createZipArchive,
  detectDocumentQuad,
  formatBatchPageFilename,
  generateProceduralDemoPure,
  renderComparisonCard,
  runScanPipeline
} from '../engine/index.js';
import {
  encodeJpeg,
  encodePng,
  readImageFile,
  writeImageFile
} from './codec.js';
import { startLocalStudioServer } from './server.js';

const VERSION = '0.5.0';

function printHelp(): void {
  console.log(`CleanScan v${VERSION} — 100% Local-First Document Scanner & Handwriting Eraser

Usage:
  cleanscan scan <inputs...> -o <outDir> [options]
  cleanscan compose <inputs...> -o <worksheet.pdf> [options]
  cleanscan demo -o <outDir> [--pdf <demo.pdf>] [--zip <demo.zip>]
  cleanscan serve [--port 4173] [--host 127.0.0.1]

Scan Options:
  -o, --out <dir>            Output directory for cleaned images (default: ./cleanscan-out)
  --pdf <file.pdf>           Export the cleaned pages as one lossless A4 PDF
  --order <3,1,2>            1-based page order after expanding folders (natural numeric order)
  --zip <out.zip>            Package all cleaned pages into a print-ready local ZIP archive
  --compare-card             Include side-by-side Before/After comparison PNGs inside --zip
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
  -o, --out <file.pdf>       Target printable worksheet PDF path (default: ./worksheet.pdf)
  --paper <A4|B5|16K>        Paper size preset (default: A4)
  --dpi <150|300>            Output DPI (default: 150)
  --columns <1|2>            Layout columns per sheet (default: 1)
  --answer-space <0|30|50>   Blank/lined answer workspace % below each question (0, 30, or 50)
  --answer-style <style>     blank | dot-grid | ruled (default: ruled, legacy lined supported)
  --answer-spacing <mm>      2 to 12 mm (dot-grid 5, ruled 8)
  --order <3,1,2>            1-based order of the question images
  --png-dir <dir>            Also write the exact worksheet pages as PNG
  --header-bar               Render Exam Header Bar (NAME / DATE / SCORE) on Page 1
  --no-header-bar            Omit Exam Header Bar
  --title <text>             Header title on each sheet

Examples:
  cleanscan scan exam1.jpg exam2.jpg -o cleaned --preset exam --pdf blank-exam.pdf --zip cleaned.zip --compare-card
  cleanscan scan ./contracts -o cleaned --preset contract --protect-seal --pdf archive.pdf
  cleanscan compose q1.png q2.png -o practice.pdf --paper B5 --answer-space 30 --answer-style lined --header-bar
  cleanscan demo -o ./demo-out --pdf ./demo-out/cleanscan-demo.pdf --zip ./demo-out/cleanscan-demo.zip
  cleanscan serve --port 4173
`);
}

function collectInputFiles(inputs: string[]): string[] {
  const results: string[] = [];
  const exts = new Set(['.png', '.jpg', '.jpeg']);
  const walk = (folder: string) => {
    const entries = fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => comparePageNames(a.name, b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && exts.has(path.extname(entry.name).toLowerCase())) results.push(file);
    }
  };
  for (const input of inputs) {
    const resolved = path.resolve(input);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Input path not found: ${input}`);
    }
    const st = fs.statSync(resolved);
    if (st.isDirectory()) {
      walk(resolved);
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
    let zipPath: string | undefined;
    let jsonMode = false;

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '-o' || arg === '--out') outDir = rest[++i] ?? outDir;
      else if (arg === '--pdf') pdfPath = rest[++i];
      else if (arg === '--zip') zipPath = rest[++i];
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

    let exportedZip: string | null = null;
    let zipSize = 0;
    if (zipPath) {
      exportedZip = path.resolve(zipPath);
      const zipEntries: ZipInputEntry[] = [
        { name: '01_math_exam.png', data: encodePng(examResult.image) },
        { name: '02_stamped_contract.png', data: encodePng(contractResult.image) },
        {
          name: 'comparisons/01_math_exam_compare.png',
          data: encodePng(
            renderComparisonCard(examResult.unwarpedOriginal, examResult.image, {
              title: 'PAGE 01 MATH EXAM'
            })
          )
        },
        {
          name: 'comparisons/02_stamped_contract_compare.png',
          data: encodePng(
            renderComparisonCard(contractResult.unwarpedOriginal, contractResult.image, {
              title: 'PAGE 02 STAMPED CONTRACT'
            })
          )
        }
      ];
      const zipBytes = createZipArchive(zipEntries);
      fs.mkdirSync(path.dirname(exportedZip), { recursive: true });
      fs.writeFileSync(exportedZip, zipBytes);
      zipSize = zipBytes.length;
    }

    const summary = {
      outDir: absOut,
      pdf: finalPdf,
      pdfBytes: pdfBytes.length,
      zip: exportedZip,
      zipBytes: zipSize,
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
      if (exportedZip) {
        console.log(`  ZIP exported: ${exportedZip} (${zipSize} bytes)`);
      }
    }
    return 0;
  }

  if (command === 'compose') {
    const inputs: string[] = [];
    let outPdf = './worksheet.pdf';
    let dpi: 150 | 300 = 150;
    let columns: 1 | 2 = 1;
    let paperSize: PaperSizePreset = 'A4';
    let answerSpaceRatio: AnswerSpaceRatio | undefined;
    let answerSpaceStyle: AnswerSpaceStyle = 'ruled';
    let answerSpacingMm: number | undefined;
    let order: string | undefined;
    let pngDir: string | undefined;
    let showHeaderBar = false;
    let title = 'CLEANSCAN MISTAKE WORKSHEET';
    let jsonMode = false;

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '-o' || arg === '--out') outPdf = rest[++i] ?? outPdf;
      else if (arg === '--dpi') dpi = parseFloatFlag(rest[++i], '--dpi') >= 250 ? 300 : 150;
      else if (arg === '--columns') columns = parseFloatFlag(rest[++i], '--columns') >= 2 ? 2 : 1;
      else if (arg === '--paper') {
        const rawPaper = (rest[++i] ?? 'A4').toUpperCase();
        if (rawPaper === 'A4' || rawPaper === 'B5' || rawPaper === '16K') {
          paperSize = rawPaper;
        } else {
          throw new Error(`Unsupported paper size "${rawPaper}". Use: A4 | B5 | 16K`);
        }
      } else if (arg === '--answer-space') {
        const rawPct = parseFloatFlag(rest[++i], '--answer-space');
        if (rawPct === 0) answerSpaceRatio = 0;
        else if (rawPct === 30 || rawPct === 0.3) answerSpaceRatio = 0.3;
        else if (rawPct === 50 || rawPct === 0.5) answerSpaceRatio = 0.5;
        else throw new Error(`Invalid --answer-space "${rawPct}". Use: 0 | 30 | 50`);
      } else if (arg === '--answer-style') {
        const rawStyle = (rest[++i] ?? '').toLowerCase();
        if (rawStyle !== 'blank' && rawStyle !== 'dot-grid' && rawStyle !== 'ruled' && rawStyle !== 'lined') {
          throw new Error('Invalid --answer-style. Use blank, dot-grid or ruled.');
        }
        answerSpaceStyle = rawStyle;
      } else if (arg === '--answer-spacing' || arg === '--answer-spacing-mm') {
        answerSpacingMm = parseFloatFlag(rest[++i], arg);
      } else if (arg === '--order') {
        order = rest[++i] ?? '';
      } else if (arg === '--png-dir') {
        pngDir = rest[++i];
        if (!pngDir) throw new Error('Missing folder for --png-dir');
      } else if (arg === '--header-bar') showHeaderBar = true;
      else if (arg === '--no-header-bar') showHeaderBar = false;
      else if (arg === '--title') title = rest[++i] ?? title;
      else if (arg === '--json') jsonMode = true;
      else if (!arg.startsWith('-')) inputs.push(arg);
    }

    const files = orderPages(collectInputFiles(inputs), order);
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
      paperSize,
      columns,
      answerSpaceRatio,
      answerSpaceStyle,
      answerSpacingMm,
      showHeaderBar,
      headerTitle: title,
      showNumbers: true
    });

    const pdfPages = sheets.map(sheet => losslessPdfPage(sheet.image));
    if (pngDir) {
      for (const sheet of sheets) {
        const name = `worksheet-${String(sheet.pageNumber).padStart(3, '0')}.png`;
        writeImageFile(path.resolve(pngDir, name), sheet.image, 'png');
      }
    }
    const pdfBytes = buildMultiPagePdf(pdfPages, { title, paperSize });
    const absPdf = path.resolve(outPdf);
    fs.mkdirSync(path.dirname(absPdf), { recursive: true });
    fs.writeFileSync(absPdf, pdfBytes);

    if (jsonMode) {
      console.log(
        JSON.stringify(
          {
            pdf: absPdf,
            paperSize,
            pages: sheets.length,
            problems: problems.length,
            dpi,
            answerSpaceRatio: answerSpaceRatio ?? null,
            answerSpaceStyle,
            answerSpacingMm: answerSpacingMm ?? (answerSpaceStyle === 'dot-grid' ? 5 : answerSpaceStyle === 'lined' ? 7.5 : 8),
            showHeaderBar,
            bytes: pdfBytes.length
          },
          null,
          2
        )
      );
    } else {
      console.log(
        `Composed ${problems.length} crops onto ${sheets.length} ${paperSize} page(s) (${dpi} DPI) -> ${absPdf}`
      );
    }
    return 0;
  }

  if (command === 'scan') {
    const inputs: string[] = [];
    let outDir = './cleanscan-out';
    let order: string | undefined;
    let pdfPath: string | undefined;
    let zipPath: string | undefined;
    let includeCompareCard = false;
    let format: 'png' | 'jpeg' = 'png';
    let autoUnwarp = false;
    let jsonMode = false;
    let opts: ScanOptions = { ...DEFAULT_SCAN_OPTIONS };

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === '-o' || arg === '--out') outDir = rest[++i] ?? outDir;
      else if (arg === '--pdf') pdfPath = rest[++i];
      else if (arg === '--zip') zipPath = rest[++i];
      else if (arg === '--order') order = rest[++i] ?? '';
      else if (arg === '--compare-card') includeCompareCard = true;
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

    const files = orderPages(collectInputFiles(inputs), order);
    if (files.length === 0) {
      throw new Error('No input PNG/JPEG files found. Pass one or more image files or a directory.');
    }

    const absOut = path.resolve(outDir);
    fs.mkdirSync(absOut, { recursive: true });

    const pdfPages: PdfPageInput[] = [];
    const zipEntries: ZipInputEntry[] = [];
    const resultsSummary: Array<{
      input: string;
      output: string;
      stats: ReturnType<typeof runScanPipeline>['stats'];
    }> = [];

    const usedNames = new Set<string>();
    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      const img = readImageFile(file);
      const perPageOpts: ScanOptions = { ...opts };
      if (autoUnwarp) {
        perPageOpts.quad = detectDocumentQuad(img);
      }
      const res = runScanPipeline(img, perPageOpts);
      const base = path.basename(file, path.extname(file));
      const ext = format === 'jpeg' ? '.jpg' : '.png';
      let outputName = `${base}-clean${ext}`;
      let copy = 2;
      while (usedNames.has(outputName.toLowerCase())) outputName = `${base}-clean-${copy++}${ext}`;
      usedNames.add(outputName.toLowerCase());
      const outPath = path.join(absOut, outputName);
      writeImageFile(outPath, res.image, format);

      if (pdfPath) {
        pdfPages.push(losslessPdfPage(res.image));
      }

      if (zipPath) {
        const zipExt = format === 'jpeg' ? 'jpg' : 'png';
        const pageBytes = format === 'jpeg' ? encodeJpeg(res.image, 92) : encodePng(res.image);
        zipEntries.push({
          name: formatBatchPageFilename(idx + 1, base, zipExt),
          data: pageBytes
        });
        if (includeCompareCard) {
          const card = renderComparisonCard(res.unwarpedOriginal, res.image, {
            title: `PAGE ${String(idx + 1).padStart(2, '0')} BEFORE / AFTER`
          });
          zipEntries.push({
            name: `comparisons/${formatBatchPageFilename(idx + 1, `${base}_compare`, 'png')}`,
            data: encodePng(card)
          });
        }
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

    let exportedZip: string | undefined;
    let zipSize = 0;
    if (zipPath) {
      exportedZip = path.resolve(zipPath);
      const zipBytes = createZipArchive(zipEntries);
      fs.mkdirSync(path.dirname(exportedZip), { recursive: true });
      fs.writeFileSync(exportedZip, zipBytes);
      zipSize = zipBytes.length;
    }

    if (jsonMode) {
      console.log(
        JSON.stringify(
          {
            processed: resultsSummary.length,
            outDir: absOut,
            pdf: exportedPdf ?? null,
            pdfBytes: pdfSize,
            zip: exportedZip ?? null,
            zipBytes: zipSize,
            zipEntries: zipEntries.map((e) => e.name),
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
      if (exportedZip) {
        console.log(`✓ ZIP exported: ${exportedZip} (${zipEntries.length} files, ${zipSize} bytes)`);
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
