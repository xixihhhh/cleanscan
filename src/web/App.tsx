import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  Download,
  FileDown,
  Grid2x2,
  Keyboard,
  Layers,
  Moon,
  ScanLine,
  Sliders,
  SlidersHorizontal,
  Sun
} from 'lucide-react';
import {
  AspectPreset,
  BrushHistoryState,
  BrushStroke,
  CropBox,
  DEFAULT_SCAN_OPTIONS,
  PRESET_OPTIONS,
  PdfImportProgress,
  PdfPageInput,
  ProcessingStats,
  QuadDetectionResult,
  QuadPoints,
  RGBAImage,
  ScanOptions,
  ScanPresetId,
  ZipInputEntry,
  buildMultiPagePdf,
  clearBrushHistory,
  comparePageNames,
  losslessPdfPage,
  movePage,
  createBrushHistory,
  createZipArchive,
  decodeHeicFile,
  detectDocumentQuadAdvanced,
  formatBatchPageFilename,
  generateRealisticDemo,
  getHeicFallbackTip,
  hasHeicMagicBytes,
  isHeicFile,
  isPdfFile,
  pushBrushStroke,
  rasterizePdfFile,
  redoBrushStroke,
  renderComparisonCard,
  rotateImage90,
  runScanPipeline,
  undoBrushStroke
} from '../engine/index.js';
import { ComposeA4Options, ComposedSheet } from '../engine/composer.js';
import { droppedFiles } from './folder-drop.js';
import { DemoDocumentKind } from '../engine/samples.js';
import {
  fileToRgbaImage,
  rgbaToEncodedBytes,
  rgbaToThumbnailUrl,
  triggerDownload
} from './canvasUtils.js';
import { DICTIONARY, Locale } from './i18n.js';
import { detectBrowserInitialLang } from './lang.js';
import {
  PrivacyAuditCollector,
  PrivacyAuditSnapshot,
  createPrivacyAuditCollector
} from './privacyAudit.js';
import { BrandMark } from './components/BrandMark.js';
import { Filmstrip } from './components/Filmstrip.js';
import {
  ActiveBrushMode,
  CompareViewMode,
  CurtainViewer
} from './components/CurtainViewer.js';
import { PerspectiveOverlay } from './components/PerspectiveOverlay.js';
import { CropComposerStage } from './components/CropComposerStage.js';
import {
  CustomPresetItem,
  InspectorPanel
} from './components/InspectorPanel.js';
import { ShortcutsModal } from './components/ShortcutsModal.js';
import { PwaInstallModal } from './components/PwaInstallModal.js';
import { PrivacyAuditPopover } from './components/PrivacyAuditPopover.js';
import { WebViewGuardBanner } from './components/WebViewGuardBanner.js';
import {
  LaunchQueueLike,
  detectInAppWebView,
  extractLaunchQueueFiles
} from './webviewGuard.js';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type StudioMode = 'compare' | 'perspective' | 'composer';
type ThemeMode = 'light' | 'dark';
type MobileTab = 'canvas' | 'controls' | 'pages';

interface DocumentPage {
  id: string;
  name: string;
  demoKind?: DemoDocumentKind;
  rawImage: RGBAImage;
  draftQuad: QuadPoints;
  quadDetection: QuadDetectionResult | null;
  appliedQuad?: QuadPoints;
  aspectPreset: AspectPreset;
  options: ScanOptions;
  activePreset: ScanPresetId | string | null;
  brushHistory: BrushHistoryState;
  // Cached computed pipeline outputs
  unwarpedOriginal: RGBAImage;
  cleanedImage: RGBAImage;
  stats: ProcessingStats;
  thumbUrl: string;
}

const STORAGE_KEY = 'cleanscan_studio_prefs_v1';

interface PersistedPrefs {
  locale?: Locale;
  theme?: ThemeMode;
  customPresets?: CustomPresetItem[];
  composerOpts?: Partial<ComposeA4Options>;
}

function loadPersistedPrefs(): PersistedPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PersistedPrefs;
  } catch {
    return {};
  }
}

function savePersistedPrefs(prefs: PersistedPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode restrictions cleanly
  }
}

function fullImageQuad(w: number, h: number): QuadPoints {
  return [
    { x: 0, y: 0 },
    { x: w - 1, y: 0 },
    { x: w - 1, y: h - 1 },
    { x: 0, y: h - 1 }
  ];
}

function buildProcessedPage(
  id: string,
  name: string,
  rawImage: RGBAImage,
  options: ScanOptions,
  activePreset: ScanPresetId | string | null,
  draftQuad?: QuadPoints,
  appliedQuad?: QuadPoints,
  aspectPreset: AspectPreset = 'auto',
  brushStrokes: BrushStroke[] = [],
  demoKind?: DemoDocumentKind,
  quadDetection: QuadDetectionResult | null = null
): DocumentPage {
  const quad = draftQuad ?? fullImageQuad(rawImage.width, rawImage.height);
  const res = runScanPipeline(rawImage, {
    ...options,
    quad: appliedQuad,
    aspectPreset,
    brushStrokes
  });
  return {
    id,
    name,
    demoKind,
    rawImage,
    draftQuad: quad,
    quadDetection,
    appliedQuad,
    aspectPreset,
    options,
    activePreset,
    brushHistory: createBrushHistory(brushStrokes),
    unwarpedOriginal: res.unwarpedOriginal,
    cleanedImage: res.image,
    stats: res.stats,
    thumbUrl: rgbaToThumbnailUrl(res.image, 200)
  };
}

export const App: React.FC = () => {
  const initialPrefs = useMemo(() => {
    const prefs = loadPersistedPrefs();
    // Allow URL query override for headless screenshots & deep-linking (?theme=dark&lang=en&mode=composer&page=1)
    const params = new URLSearchParams(window.location.search);
    const qTheme = params.get('theme');
    return {
      ...prefs,
      hadStoredLocale: Boolean(prefs.locale),
      theme: (qTheme === 'dark' || qTheme === 'light'
        ? qTheme
        : prefs.theme ?? 'light') as ThemeMode,
      locale: detectBrowserInitialLang(prefs.locale)
    };
  }, []);

  const [locale, setLocale] = useState<Locale>(initialPrefs.locale);
  const persistLocaleRef = useRef<boolean>(initialPrefs.hadStoredLocale);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [mode, setMode] = useState<StudioMode>(() => {
    const m = new URLSearchParams(window.location.search).get('mode');
    if (m === 'perspective' || m === 'composer' || m === 'compare') return m;
    return 'compare';
  });
  const [mobileTab, setMobileTab] = useState<MobileTab>('canvas');

  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [splitPos, setSplitPos] = useState<number>(0.53);
  const [viewMode, setViewMode] = useState<CompareViewMode>('split');
  const [brushMode, setBrushMode] = useState<ActiveBrushMode>('none');
  const [brushRadius, setBrushRadius] = useState<number>(0.028);
  const [holdingSpace, setHoldingSpace] = useState<boolean>(false);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [showInstallModal, setShowInstallModal] = useState<boolean>(false);
  const [showPrivacyPopover, setShowPrivacyPopover] = useState<boolean>(false);
  const [pdfImportProgress, setPdfImportProgress] =
    useState<PdfImportProgress | null>(null);
  const [heicDecodingFile, setHeicDecodingFile] = useState<string | null>(null);
  const webviewInfo = useMemo(() => detectInAppWebView(), []);
  const [webviewDismissed, setWebviewDismissed] = useState<boolean>(false);
  const privacyCollectorRef = useRef<PrivacyAuditCollector | null>(null);
  const [privacySnapshot, setPrivacySnapshot] = useState<PrivacyAuditSnapshot>({
    uploadedBytes: 0,
    externalRequests: 0,
    sameOriginAssets: 0,
    externalUrls: [],
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    observerActive: false,
    lastUpdatedAt: Date.now()
  });
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone)
    );
  });
  const [swReady, setSwReady] = useState<boolean>(false);
  const [customPresets, setCustomPresets] = useState<CustomPresetItem[]>(
    initialPrefs.customPresets ?? []
  );
  const [crops, setCrops] = useState<CropBox[]>([]);
  const [zipFormat, setZipFormat] = useState<'png' | 'jpeg'>('png');
  const [zipIncludeCompare, setZipIncludeCompare] = useState<boolean>(true);
  const [composerOpts, setComposerOpts] = useState<Required<ComposeA4Options>>({
    dpi: initialPrefs.composerOpts?.dpi ?? 300,
    paperSize: initialPrefs.composerOpts?.paperSize ?? 'A4',
    columns: initialPrefs.composerOpts?.columns ?? 1,
    marginMm: initialPrefs.composerOpts?.marginMm ?? 14,
    answerSpaceMm: initialPrefs.composerOpts?.answerSpaceMm ?? 16,
    answerSpaceRatio: initialPrefs.composerOpts?.answerSpaceRatio ?? 0.3,
    answerSpaceStyle: initialPrefs.composerOpts?.answerSpaceStyle === 'lined'
      ? 'ruled' : initialPrefs.composerOpts?.answerSpaceStyle ?? 'ruled',
    answerSpacingMm: initialPrefs.composerOpts?.answerSpacingMm ?? 8,
    showHeaderBar: initialPrefs.composerOpts?.showHeaderBar ?? true,
    showNumbers: initialPrefs.composerOpts?.showNumbers ?? true,
    headerTitle: initialPrefs.composerOpts?.headerTitle ?? 'CLEANSCAN MISTAKE WORKSHEET'
  });
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const batchBusy = useRef(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const t = DICTIONARY[locale];

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  // Sync theme attribute & persist user preferences to localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    const nextPrefs: PersistedPrefs = { theme, customPresets, composerOpts };
    if (persistLocaleRef.current) {
      nextPrefs.locale = locale;
    }
    savePersistedPrefs(nextPrefs);
  }, [locale, theme, customPresets, composerOpts]);

  const toggleLocale = useCallback(() => {
    persistLocaleRef.current = true;
    setLocale((l) => (l === 'zh' ? 'en' : 'zh'));
  }, []);

  // Mount live PerformanceObserver-backed privacy audit collector
  useEffect(() => {
    const collector = createPrivacyAuditCollector();
    privacyCollectorRef.current = collector;
    setPrivacySnapshot(collector.getSnapshot());
    const unsub = collector.subscribe((snap) => setPrivacySnapshot(snap));
    return () => {
      unsub();
      collector.destroy();
      privacyCollectorRef.current = null;
    };
  }, []);

  // Listen to PWA install prompt & Service Worker readiness
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsPwaInstalled(true);
      setDeferredInstallPrompt(null);
      setShowInstallModal(false);
      notify(DICTIONARY[locale].pwaInstalledToast);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [locale, notify]);

  const handleInstallClick = useCallback(async () => {
    if (deferredInstallPrompt) {
      const promptEvent = deferredInstallPrompt;
      setDeferredInstallPrompt(null);
      try {
        await promptEvent.prompt();
        await promptEvent.userChoice;
        return;
      } catch {
        // Fall through to clean install guide modal
      }
    }
    setShowInstallModal(true);
  }, [deferredInstallPrompt]);

  // Boot with 2 preloaded high-res realistic procedural demos (Math Exam + Stamped Contract)
  useEffect(() => {
    const exam = generateRealisticDemo('math-exam', 1080, 1528);
    const contract = generateRealisticDemo('stamped-contract', 1080, 1528);

    const examPage = buildProcessedPage(
      'demo-exam-1',
      initialPrefs.locale === 'zh' ? exam.nameZh : exam.nameEn,
      exam.image,
      { ...DEFAULT_SCAN_OPTIONS, ...PRESET_OPTIONS.exam },
      'exam',
      undefined,
      undefined,
      'auto',
      [],
      'math-exam'
    );

    const contractPage = buildProcessedPage(
      'demo-contract-2',
      initialPrefs.locale === 'zh' ? contract.nameZh : contract.nameEn,
      contract.image,
      { ...DEFAULT_SCAN_OPTIONS, ...PRESET_OPTIONS.contract },
      'contract',
      contract.recommendedQuad,
      contract.recommendedQuad,
      'a4-portrait',
      [],
      'stamped-contract'
    );

    setPages([examPage, contractPage]);
    const requestedPage = new URLSearchParams(window.location.search).get('page');
    setActivePageId(requestedPage === '2' ? contractPage.id : examPage.id);

    // Pre-seed 2 clean mistake crops when opening directly in composer mode via query param
    if (new URLSearchParams(window.location.search).get('mode') === 'composer') {
      setCrops([
        { id: 'init-c1', pageId: examPage.id, x: 0.055, y: 0.178, width: 0.89, height: 0.21 },
        { id: 'init-c2', pageId: examPage.id, x: 0.055, y: 0.408, width: 0.89, height: 0.23 }
      ]);
    }
  }, [initialPrefs.locale]);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0] ?? null,
    [pages, activePageId]
  );

  // Re-run CV pipeline cleanly for a specific page
  const reprocessPage = useCallback(
    (
      pageId: string,
      updater: (p: DocumentPage) => {
        rawImage?: RGBAImage;
        options?: ScanOptions;
        activePreset?: ScanPresetId | string | null;
        draftQuad?: QuadPoints;
        quadDetection?: QuadDetectionResult | null;
        appliedQuad?: QuadPoints | undefined;
        hasExplicitAppliedQuad?: boolean;
        aspectPreset?: AspectPreset;
        brushHistory?: BrushHistoryState;
      }
    ) => {
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== pageId) return p;
          const next = updater(p);
          const rawImage = next.rawImage ?? p.rawImage;
          const options = next.options ?? p.options;
          const activePreset =
            next.activePreset !== undefined ? next.activePreset : p.activePreset;
          const draftQuad = next.draftQuad ?? p.draftQuad;
          const quadDetection =
            next.quadDetection !== undefined ? next.quadDetection : p.quadDetection;
          const appliedQuad = next.hasExplicitAppliedQuad
            ? next.appliedQuad
            : p.appliedQuad;
          const aspectPreset = next.aspectPreset ?? p.aspectPreset;
          const brushHistory = next.brushHistory ?? p.brushHistory;

          const res = runScanPipeline(rawImage, {
            ...options,
            quad: appliedQuad,
            aspectPreset,
            brushStrokes: brushHistory.strokes
          });
          return {
            ...p,
            rawImage,
            options,
            activePreset,
            draftQuad,
            quadDetection,
            appliedQuad,
            aspectPreset,
            brushHistory,
            unwarpedOriginal: res.unwarpedOriginal,
            cleanedImage: res.image,
            stats: res.stats,
            thumbUrl: rgbaToThumbnailUrl(res.image, 200)
          };
        })
      );
    },
    []
  );

  // Yield a frame between expensive operations so a long scan visibly advances.
  const showProgress = useCallback(async (current: number, total: number) => {
    setProgress({ current, total });
    await new Promise<void>(resolve => window.setTimeout(resolve, 20));
  }, []);

  const runBatch = useCallback(async (work: () => Promise<void>) => {
    if (batchBusy.current) return;
    batchBusy.current = true;
    try {
      await work();
    } catch {
      notify(locale === 'zh' ? '处理未完成，请检查文件或分批重试。' : 'Could not finish. Check your files or try a smaller batch.');
    } finally {
      batchBusy.current = false;
      setProgress(null);
    }
  }, [locale, notify]);

  const handleUploadFiles = useCallback(
    async (files: FileList | File[], ordered = false) => runBatch(async () => {
      const candidates = Array.from(files).filter(file =>
        file.type.startsWith('image/') || !file.type || file.type === 'application/octet-stream' ||
        isPdfFile(file) || isHeicFile(file)
      );
      if (!ordered) candidates.sort((a, b) => comparePageNames(a.webkitRelativePath || a.name, b.webkitRelativePath || b.name));
      if (candidates.length === 0) {
        notify(t.importFailed);
        return;
      }

      const added: DocumentPage[] = [];
      let pdfPagesAdded = 0;
      let heicPagesAdded = 0;
      const failedHeicNames: string[] = [];

      for (const [index, file] of candidates.entries()) {
        if (candidates.length > 1) await showProgress(index + 1, candidates.length);
        if (isPdfFile(file)) {
          try {
            setPdfImportProgress({
              currentPage: 1,
              totalPages: 1,
              fileName: file.name
            });
            const rasterized = await rasterizePdfFile(file, {
              scale: 2,
              onProgress: (prog) => {
                setPdfImportProgress({ ...prog, fileName: file.name });
              }
            });
            const baseName = file.name.replace(/\.pdf$/i, '') || 'PDF';
            for (const page of rasterized) {
              const detected = detectDocumentQuadAdvanced(page.image);
              const id = `pdf-${Date.now()}-${page.pageNumber}-${Math.random().toString(36).slice(2, 5)}`;
              const label =
                page.totalPages > 1
                  ? `${baseName} · P${String(page.pageNumber).padStart(2, '0')}`
                  : baseName;
              added.push(
                buildProcessedPage(
                  id,
                  label,
                  page.image,
                  { ...DEFAULT_SCAN_OPTIONS, ...PRESET_OPTIONS.contract },
                  'contract',
                  detected.quad,
                  undefined,
                  'auto',
                  [],
                  undefined,
                  detected
                )
              );
              pdfPagesAdded++;
            }
          } catch {
            notify(DICTIONARY[locale].pdfImportErrorToast);
          } finally {
            setPdfImportProgress(null);
          }
          continue;
        }

        // Sniff header magic bytes when MIME/extension may be missing (e.g. AirDrop HEIC)
        let isHeic = isHeicFile(file);
        if (!isHeic && (!file.type || file.type === 'application/octet-stream')) {
          try {
            const headBuf = await file.slice(0, 64).arrayBuffer();
            if (hasHeicMagicBytes(headBuf)) {
              isHeic = true;
            }
          } catch {
            // ignore header sniff error
          }
        }

        if (isHeic) {
          setHeicDecodingFile(file.name);
          try {
            let rgba: RGBAImage;
            try {
              const decoded = await decodeHeicFile(file, { maxDimension: 2200 });
              rgba = decoded.image;
            } catch {
              // Safari native HEIC fallback for 10-bit/HDR variants before surfacing tip
              rgba = await fileToRgbaImage(file);
            }
            const detected = detectDocumentQuadAdvanced(rgba);
            const id = `heic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            added.push(
              buildProcessedPage(
                id,
                file.name.replace(/\.[^.]+$/, '') || 'HEIC',
                rgba,
                { ...DEFAULT_SCAN_OPTIONS, ...PRESET_OPTIONS.contract },
                'contract',
                detected.quad,
                undefined,
                'auto',
                [],
                undefined,
                detected
              )
            );
            heicPagesAdded++;
          } catch {
            failedHeicNames.push(file.name);
          } finally {
            setHeicDecodingFile(null);
          }
          continue;
        }

        if (!file.type.startsWith('image/') && !/\.(?:png|jpe?g|webp|avif)$/i.test(file.name)) continue;

        try {
          const rgba = await fileToRgbaImage(file);
          const detected = detectDocumentQuadAdvanced(rgba);
          const id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          added.push(
            buildProcessedPage(
              id,
              file.name.replace(/\.[^.]+$/, ''),
              rgba,
              { ...DEFAULT_SCAN_OPTIONS, ...PRESET_OPTIONS.contract },
              'contract',
              detected.quad,
              undefined,
              'auto',
              [],
              undefined,
              detected
            )
          );
        } catch {
          // Skip undecodable files gracefully
        }
      }

      if (added.length > 0) {
        // The two welcome examples should never silently appear in the user's first booklet.
        const welcome = new Set(['demo-exam-1', 'demo-contract-2']);
        setPages((prev) => [...prev.filter(p => !welcome.has(p.id)), ...added]);
        setCrops(prev => prev.filter(c => !welcome.has(c.pageId)));
        setActivePageId(added[0].id);
        setMobileTab('canvas');
        if (pdfPagesAdded > 0 && pdfPagesAdded === added.length) {
          notify(
            DICTIONARY[locale].pdfImportedToast.replace(
              '{n}',
              String(pdfPagesAdded)
            )
          );
        } else if (heicPagesAdded > 0 && heicPagesAdded === added.length) {
          notify(
            DICTIONARY[locale].heicImportedToast.replace(
              '{n}',
              String(heicPagesAdded)
            )
          );
        } else {
          notify(
            `+${added.length} ${locale === 'zh' ? '页已载入本地内存' : 'page(s) loaded locally'}`
          );
        }
      } else if (failedHeicNames.length > 0) {
        notify(getHeicFallbackTip(locale, failedHeicNames));
      } else {
        notify(t.importFailed);
      }
    }),
    [locale, notify, runBatch, showProgress, t.importFailed]
  );

  const uploadFilesRef = useRef(handleUploadFiles);
  uploadFilesRef.current = handleUploadFiles;

  // PWA File Handling API (window.launchQueue): open OS-launched image / HEIC / PDF files directly
  useEffect(() => {
    const launchQueue = (
      window as Window & { launchQueue?: LaunchQueueLike }
    ).launchQueue;
    if (!launchQueue || typeof launchQueue.setConsumer !== 'function') return;

    launchQueue.setConsumer((launchParams) => {
      void extractLaunchQueueFiles(launchParams).then((files) => {
        if (files.length > 0) {
          void uploadFilesRef.current(files);
        }
      });
    });
  }, []);

  // Global clipboard image paste support (Ctrl/Cmd + V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imgs: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) imgs.push(file);
        }
      }
      if (imgs.length > 0) {
        e.preventDefault();
        void handleUploadFiles(imgs);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUploadFiles]);

  const handleLoadDemo = useCallback(
    (kind: DemoDocumentKind) => {
      const demo = generateRealisticDemo(kind, 1080, 1528);
      const presetId: ScanPresetId =
        kind === 'math-exam'
          ? 'exam'
          : kind === 'stamped-contract'
            ? 'contract'
            : 'notes';
      const id = `demo-${kind}-${Date.now()}`;
      const page = buildProcessedPage(
        id,
        locale === 'zh' ? demo.nameZh : demo.nameEn,
        demo.image,
        { ...DEFAULT_SCAN_OPTIONS, ...PRESET_OPTIONS[presetId] },
        presetId,
        demo.recommendedQuad,
        demo.recommendedQuad,
        kind === 'stamped-contract' ? 'a4-portrait' : 'auto',
        [],
        kind
      );
      setPages((prev) => [...prev, page]);
      setActivePageId(page.id);
      setMode('compare');
      setMobileTab('canvas');
    },
    [locale]
  );

  const handleExportCurrentImage = useCallback(
    async (format: 'png' | 'jpeg') => {
      if (!activePage) return;
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const ext = format === 'png' ? 'png' : 'jpg';
      const bytes = await rgbaToEncodedBytes(activePage.cleanedImage, mime, 0.93);
      const fname = `${activePage.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}-cleanscan.${ext}`;
      triggerDownload(bytes, fname, mime);
      notify(t.exportedToast.replace('{name}', fname));
    },
    [activePage, notify, t.exportedToast]
  );

  const exportPdf = useCallback((images: RGBAImage[], file: string, title: string, paperSize: ComposeA4Options['paperSize']) =>
    runBatch(async () => {
      if (!images.length) return;
      const inputs: PdfPageInput[] = [];
      for (const [index, image] of images.entries()) {
        await showProgress(index + 1, images.length);
        inputs.push(losslessPdfPage(image));
      }
      triggerDownload(buildMultiPagePdf(inputs, { title, paperSize }), file, 'application/pdf');
      notify(t.exportedToast.replace('{name}', file));
    }), [notify, runBatch, showProgress, t.exportedToast]);

  const handleExportAllPdf = useCallback(() => exportPdf(
    pages.map(page => page.cleanedImage), `cleanscan-archive-${pages.length}p.pdf`, 'CleanScan Archival Export', 'A4'
  ), [pages, exportPdf]);

  const handleExportAllZip = useCallback(async () => {
    if (pages.length === 0) return;
    const mime = zipFormat === 'png' ? 'image/png' : 'image/jpeg';
    const ext = zipFormat === 'png' ? 'png' : 'jpg';
    const entries: ZipInputEntry[] = [];

    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const pageBytes = await rgbaToEncodedBytes(p.cleanedImage, mime, 0.93);
      entries.push({
        name: formatBatchPageFilename(i + 1, p.name, ext),
        data: pageBytes
      });
      if (zipIncludeCompare) {
        const card = renderComparisonCard(p.unwarpedOriginal, p.cleanedImage, {
          title: `PAGE ${String(i + 1).padStart(2, '0')} BEFORE / AFTER`
        });
        const cardBytes = await rgbaToEncodedBytes(card, 'image/png');
        entries.push({
          name: `comparisons/${formatBatchPageFilename(i + 1, `${p.name}_compare`, 'png')}`,
          data: cardBytes
        });
      }
    }

    const zipBytes = createZipArchive(entries);
    const fname = `cleanscan-cleaned-${pages.length}p.zip`;
    triggerDownload(zipBytes, fname, 'application/zip');
    notify(t.exportedToast.replace('{name}', fname));
  }, [pages, zipFormat, zipIncludeCompare, notify, t.exportedToast]);

  const handleExportWorksheetPdf = (sheets: ComposedSheet[]) => exportPdf(
    sheets.map(sheet => sheet.image),
    `cleanscan-worksheet-${composerOpts.paperSize.toLowerCase()}-${sheets.length}p-${composerOpts.dpi}dpi.pdf`,
    composerOpts.headerTitle || 'CleanScan Mistake Worksheet',
    composerOpts.paperSize
  );

  const handleExportWorksheetPng = async (sheet: ComposedSheet) => {
    const pngBytes = await rgbaToEncodedBytes(sheet.image, 'image/png');
    const file = `cleanscan-worksheet-p${sheet.pageNumber}-${composerOpts.dpi}dpi.png`;
    triggerDownload(pngBytes, file, 'image/png');
    notify(t.exportedToast.replace('{name}', file));
  };

  const applyToAll = () => runBatch(async () => {
    if (!activePage) return;
    const updates = new Map<string, DocumentPage>();
    for (const [index, page] of pages.entries()) {
      await showProgress(index + 1, pages.length);
      if (page.id === activePage.id) continue;
      const res = runScanPipeline(page.rawImage, {
        ...activePage.options, quad: page.appliedQuad, aspectPreset: page.aspectPreset,
        brushStrokes: page.brushHistory.strokes
      });
      updates.set(page.id, {
        ...page, options: { ...activePage.options }, activePreset: activePage.activePreset,
        unwarpedOriginal: res.unwarpedOriginal, cleanedImage: res.image, stats: res.stats,
        thumbUrl: rgbaToThumbnailUrl(res.image, 200)
      });
    }
    setPages(prev => prev.map(page => updates.get(page.id) ?? page));
    notify(t.batchAppliedToast);
  });

  // Comprehensive Keyboard Shortcuts
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (batchBusy.current || isTypingTarget(e.target)) return;

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (showShortcuts) setShowShortcuts(false);
        if (showInstallModal) setShowInstallModal(false);
        return;
      }
      if (e.code === 'Space' && mode === 'compare') {
        e.preventDefault();
        setHoldingSpace(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && activePage) {
        if (e.shiftKey) {
          if (activePage.brushHistory.redoStack.length > 0) {
            e.preventDefault();
            reprocessPage(activePage.id, (p) => ({
              brushHistory: redoBrushStroke(p.brushHistory)
            }));
          }
        } else if (activePage.brushHistory.strokes.length > 0) {
          e.preventDefault();
          reprocessPage(activePage.id, (p) => ({
            brushHistory: undoBrushStroke(p.brushHistory)
          }));
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && activePage) {
        if (activePage.brushHistory.redoStack.length > 0) {
          e.preventDefault();
          reprocessPage(activePage.id, (p) => ({
            brushHistory: redoBrushStroke(p.brushHistory)
          }));
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        void handleExportAllPdf();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '1') setMode('compare');
      else if (e.key === '2') setMode('perspective');
      else if (e.key === '3') setMode('composer');
      else if (e.key === '[') setBrushRadius((r) => Math.max(0.01, Number((r - 0.005).toFixed(3))));
      else if (e.key === ']') setBrushRadius((r) => Math.min(0.07, Number((r + 0.005).toFixed(3))));
      else if (e.key.toLowerCase() === 't') setTheme((th) => (th === 'light' ? 'dark' : 'light'));
      else if (e.key.toLowerCase() === 'l') toggleLocale();
      else if (e.key === 'ArrowUp' && activePage && pages.length > 1) {
        e.preventDefault();
        const idx = pages.findIndex((p) => p.id === activePage.id);
        if (idx > 0) setActivePageId(pages[idx - 1].id);
      } else if (e.key === 'ArrowDown' && activePage && pages.length > 1) {
        e.preventDefault();
        const idx = pages.findIndex((p) => p.id === activePage.id);
        if (idx < pages.length - 1) setActivePageId(pages[idx + 1].id);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setHoldingSpace(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activePage, pages, mode, showShortcuts, showInstallModal, reprocessPage, handleExportAllPdf, toggleLocale]);

  const cleanedPagesMap = useMemo(() => {
    const m: Record<string, RGBAImage> = {};
    for (const p of pages) m[p.id] = p.cleanedImage;
    return m;
  }, [pages]);

  const totalErasedPct = useMemo(() => {
    if (!activePage) return '0.0%';
    const total = activePage.stats.width * activePage.stats.height;
    const erased =
      activePage.stats.erasedBluePixels +
      activePage.stats.erasedRedPixels +
      activePage.stats.erasedPencilPixels;
    return `${((erased / Math.max(1, total)) * 100).toFixed(2)}%`;
  }, [activePage]);

  return (
    <div className="studio-shell" aria-busy={Boolean(progress)}
      onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        void droppedFiles(event.dataTransfer).then(files => handleUploadFiles(files, true)).catch(() => notify(t.importFailed));
      }}>
      {webviewInfo.isInApp && !webviewDismissed && (
        <WebViewGuardBanner
          t={t}
          appKind={webviewInfo.appKind}
          onDismiss={() => setWebviewDismissed(true)}
          onCopied={() => notify(t.webviewCopiedToast)}
        />
      )}

      {/* Top Swiss Archival Bar */}
      <header className="top-bar">
        <div className="brand-group">
          <BrandMark size={26} />
          <div className="brand-title-wrap">
            <span className="brand-name">{t.brandName}</span>
            <span className="brand-sub">{t.brandSub}</span>
          </div>
        </div>

        <nav className="mode-tabs" aria-label="Studio workflows">
          <button
            type="button"
            className={`mode-tab ${mode === 'compare' ? 'active' : ''}`}
            onClick={() => setMode('compare')}
          >
            {mode === 'compare' && <span className="mode-tab-dot" />}
            <SlidersHorizontal size={13} />
            <span>{t.modeCompare}</span>
          </button>
          <button
            type="button"
            className={`mode-tab ${mode === 'perspective' ? 'active' : ''}`}
            onClick={() => setMode('perspective')}
          >
            {mode === 'perspective' && <span className="mode-tab-dot" />}
            <ScanLine size={13} />
            <span>{t.modePerspective}</span>
          </button>
          <button
            type="button"
            className={`mode-tab ${mode === 'composer' ? 'active' : ''}`}
            onClick={() => setMode('composer')}
          >
            {mode === 'composer' && <span className="mode-tab-dot" />}
            <Grid2x2 size={13} />
            <span>{t.modeComposer}</span>
          </button>
        </nav>

        <div className="top-actions">
          <div className="privacy-pill-anchor">
            <button
              type="button"
              className={`offline-pill offline-pill-btn ${showPrivacyPopover ? 'active' : ''}`}
              title={t.offlineTooltip}
              aria-expanded={showPrivacyPopover}
              aria-haspopup="dialog"
              data-testid="privacy-audit-btn"
              onClick={() => {
                privacyCollectorRef.current?.refresh();
                setShowPrivacyPopover((v) => !v);
              }}
            >
              <span className="offline-dot" />
              <span className="offline-label-desktop">{t.offlineBadge}</span>
              <span className="offline-label-mobile mono">
                {t.offlineBadgeShort}
              </span>
              <ChevronDown
                size={11}
                className="offline-chevron"
                style={{
                  transform: showPrivacyPopover ? 'rotate(180deg)' : 'none',
                  transition: 'transform 140ms ease'
                }}
              />
            </button>

            {showPrivacyPopover && (
              <PrivacyAuditPopover
                t={t}
                snapshot={privacySnapshot}
                swReady={swReady}
                onClose={() => setShowPrivacyPopover(false)}
              />
            )}
          </div>

          {!isPwaInstalled && (
            <button
              type="button"
              className="icon-btn install-btn desktop-only-btn"
              onClick={() => void handleInstallClick()}
              title={t.installAppBtn}
              data-testid="pwa-install-btn"
            >
              <Download size={13} />
              <span>{t.installAppBtn}</span>
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={toggleLocale}
            title="Switch Language"
            data-testid="lang-toggle-btn"
          >
            {t.langToggle}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
            title={t.themeToggle}
            aria-label={t.themeToggle}
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>

          <button
            type="button"
            className="icon-btn desktop-only-btn"
            onClick={() => setShowShortcuts(true)}
            title={t.shortcutsTitle}
          >
            <Keyboard size={14} />
            <span>{t.shortcutsBtn}</span>
          </button>

          <button
            type="button"
            className="secondary-btn desktop-only-btn"
            disabled={pages.length === 0}
            onClick={() => void handleExportAllZip()}
            data-testid="top-export-zip-btn"
            title={t.exportZip}
          >
            <Archive size={13} />
            <span>{t.exportZip}</span>
          </button>

          <button
            type="button"
            className="primary-cta"
            disabled={pages.length === 0 || Boolean(progress)}
            onClick={() => void handleExportAllPdf()}
            data-testid="top-export-pdf-btn"
          >
            <FileDown size={14} />
            <span className="cta-label-desktop">{t.exportPdf}</span>
            <span className="cta-label-mobile">{t.exportPdfShort}</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Workflow Mode Switcher (visible < 900px on Canvas tab) */}
      {mobileTab === 'canvas' && (
        <div className="mobile-mode-bar" aria-label="Mobile studio workflows">
          <button
            type="button"
            className={`mobile-mode-pill ${mode === 'compare' ? 'active' : ''}`}
            onClick={() => setMode('compare')}
          >
            {mode === 'compare' && <span className="mode-tab-dot" />}
            <span>{t.modeCompareShort}</span>
          </button>
          <button
            type="button"
            className={`mobile-mode-pill ${mode === 'perspective' ? 'active' : ''}`}
            onClick={() => setMode('perspective')}
          >
            {mode === 'perspective' && <span className="mode-tab-dot" />}
            <span>{t.modePerspectiveShort}</span>
          </button>
          <button
            type="button"
            className={`mobile-mode-pill ${mode === 'composer' ? 'active' : ''}`}
            onClick={() => setMode('composer')}
          >
            {mode === 'composer' && <span className="mode-tab-dot" />}
            <span>{t.modeComposerShort}</span>
          </button>
        </div>
      )}

      {/* Main 3-Column Studio Grid (switches cleanly to single active pane on < 900px) */}
      <main className="workspace-grid" data-mobile-tab={mobileTab}>
        {/* Left Batch Filmstrip */}
        <Filmstrip
          t={t}
          pages={pages.map((p) => ({
            id: p.id,
            name: p.name,
            width: p.cleanedImage.width,
            height: p.cleanedImage.height,
            thumbUrl: p.thumbUrl,
            sealCount: p.stats.sealRegions.length,
            elapsedMs: p.stats.elapsedMs
          }))}
          activePageId={activePage?.id ?? null}
          pdfImportProgress={pdfImportProgress}
          heicDecodingFile={heicDecodingFile}
          onSelectPage={(id) => {
            setActivePageId(id);
            setMobileTab('canvas');
          }}
          onUploadFiles={(files) => void handleUploadFiles(files)}
          onLoadDemo={handleLoadDemo}
          onMovePage={(id, dir) => {
            setPages((prev) => {
              const idx = prev.findIndex((p) => p.id === id);
              return movePage(prev, idx, idx + dir);
            });
          }}
          onRotatePage={(id) => {
            reprocessPage(id, (p) => {
              const rotated = rotateImage90(p.rawImage, 1);
              return {
                rawImage: rotated,
                draftQuad: fullImageQuad(rotated.width, rotated.height),
                quadDetection: null,
                appliedQuad: undefined,
                hasExplicitAppliedQuad: true,
                brushHistory: clearBrushHistory()
              };
            });
          }}
          onDuplicatePage={(id) => {
            const target = pages.find((p) => p.id === id);
            if (!target) return;
            const dupId = `page-dup-${Date.now()}`;
            const dup = buildProcessedPage(
              dupId,
              `${target.name} (2)`,
              target.rawImage,
              { ...target.options },
              target.activePreset,
              target.draftQuad,
              target.appliedQuad,
              target.aspectPreset,
              [...target.brushHistory.strokes],
              target.demoKind,
              target.quadDetection
            );
            setPages((prev) => [...prev, dup]);
            setActivePageId(dupId);
          }}
          onDeletePage={(id) => {
            if (activePageId === id) setActivePageId(pages.find(p => p.id !== id)?.id ?? null);
            setPages(prev => prev.filter(p => p.id !== id));
            setCrops((prev) => prev.filter((c) => c.pageId !== id));
          }}
          onSyncSettingsAll={() => void applyToAll()}
        />

        {/* Center Archival Lightbox Stage */}
        <section className="stage-column">
          {pdfImportProgress && (
            <div className="stage-pdf-banner">
              <span>
                {t.pdfImportingLabel
                  .replace('{cur}', String(pdfImportProgress.currentPage))
                  .replace('{total}', String(pdfImportProgress.totalPages))}
              </span>
              <span className="mono">
                {Math.round(
                  (pdfImportProgress.currentPage /
                    Math.max(1, pdfImportProgress.totalPages)) *
                    100
                )}
                %
              </span>
            </div>
          )}
          {!activePage ? (
            <div className="stage-viewport">
              <div style={{ textAlign: 'center', maxWidth: 340 }}>
                <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
                  {t.noPagesTitle}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  {t.noPagesDesc}
                </div>
              </div>
            </div>
          ) : mode === 'compare' ? (
            <CurtainViewer
              t={t}
              original={activePage.unwarpedOriginal}
              cleaned={activePage.cleanedImage}
              sealRegions={activePage.stats.sealRegions}
              splitPos={splitPos}
              onSplitPosChange={setSplitPos}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              brushMode={brushMode}
              onBrushModeChange={setBrushMode}
              brushRadius={brushRadius}
              onBrushRadiusChange={setBrushRadius}
              brushStrokesCount={activePage.brushHistory.strokes.length}
              canRedoBrush={activePage.brushHistory.redoStack.length > 0}
              onAddBrushStroke={(stroke) => {
                reprocessPage(activePage.id, (p) => ({
                  brushHistory: pushBrushStroke(p.brushHistory, stroke)
                }));
              }}
              onUndoBrush={() => {
                reprocessPage(activePage.id, (p) => ({
                  brushHistory: undoBrushStroke(p.brushHistory)
                }));
              }}
              onRedoBrush={() => {
                reprocessPage(activePage.id, (p) => ({
                  brushHistory: redoBrushStroke(p.brushHistory)
                }));
              }}
              onClearBrush={() => {
                reprocessPage(activePage.id, () => ({
                  brushHistory: clearBrushHistory()
                }));
              }}
              holdingOriginalPeek={holdingSpace}
            />
          ) : mode === 'perspective' ? (
            <PerspectiveOverlay
              t={t}
              rawImage={activePage.rawImage}
              quad={activePage.draftQuad}
              quadDetection={activePage.quadDetection}
              aspectPreset={activePage.aspectPreset}
              hasAppliedUnwarp={Boolean(activePage.appliedQuad)}
              onQuadChange={(quad) => {
                setPages((prev) =>
                  prev.map((p) =>
                    p.id === activePage.id ? { ...p, draftQuad: quad } : p
                  )
                );
              }}
              onAspectChange={(aspectPreset) => {
                setPages((prev) =>
                  prev.map((p) =>
                    p.id === activePage.id ? { ...p, aspectPreset } : p
                  )
                );
              }}
              onAutoDetect={() => {
                const detected = detectDocumentQuadAdvanced(activePage.rawImage);
                setPages((prev) =>
                  prev.map((p) =>
                    p.id === activePage.id
                      ? { ...p, draftQuad: detected.quad, quadDetection: detected }
                      : p
                  )
                );
                if (detected.method === 'full-frame') {
                  notify(t.perspFullFrameToast);
                } else {
                  notify(
                    t.perspDetectedToast.replace(
                      '{conf}',
                      String(Math.round(detected.confidence * 100))
                    )
                  );
                }
              }}
              onResetCorners={() => {
                const quad = fullImageQuad(
                  activePage.rawImage.width,
                  activePage.rawImage.height
                );
                setPages((prev) =>
                  prev.map((p) =>
                    p.id === activePage.id ? { ...p, draftQuad: quad } : p
                  )
                );
              }}
              onApplyUnwarp={() => {
                reprocessPage(activePage.id, (p) => ({
                  appliedQuad: p.draftQuad,
                  hasExplicitAppliedQuad: true
                }));
                notify(t.perspAppliedToast);
                setMode('compare');
              }}
              onRevertUnwarp={() => {
                reprocessPage(activePage.id, () => ({
                  appliedQuad: undefined,
                  hasExplicitAppliedQuad: true
                }));
                notify(t.perspRevertedToast);
              }}
            />
          ) : (
            <CropComposerStage
              t={t}
              activePageId={activePage.id}
              cleanedPagesMap={cleanedPagesMap}
              crops={crops}
              composerOpts={composerOpts}
              onComposerOptsChange={(patch) =>
                setComposerOpts((prev) => ({ ...prev, ...patch }))
              }
              onAddCrop={(crop) => setCrops((prev) => [...prev, crop])}
              onRemoveCrop={(id) =>
                setCrops((prev) => prev.filter((c) => c.id !== id))
              }
              onClearCrops={() => setCrops([])}
              onAutoSampleCrops={() => {
                const pid = activePage.id;
                setCrops([
                  { id: `auto-1-${Date.now()}`, pageId: pid, x: 0.06, y: 0.175, width: 0.88, height: 0.21 },
                  { id: `auto-2-${Date.now()}`, pageId: pid, x: 0.06, y: 0.405, width: 0.88, height: 0.23 },
                  { id: `auto-3-${Date.now()}`, pageId: pid, x: 0.06, y: 0.655, width: 0.88, height: 0.22 }
                ]);
              }}
              onExportWorksheetPdf={sheets => void handleExportWorksheetPdf(sheets)}
              onExportWorksheetPng={sheet => void handleExportWorksheetPng(sheet)}
            />
          )}

          {/* Bottom Telemetry Status Strip */}
          <div className="stage-statusbar">
            <div className="status-metrics mono">
              {activePage && (
                <>
                  <span className="status-chip">
                    {activePage.stats.width}×{activePage.stats.height} px
                  </span>
                  <span className="status-chip">
                    {activePage.stats.elapsedMs} ms
                  </span>
                  <span className="status-chip">
                    {t.metricErased}: {totalErasedPct}
                  </span>
                  <span className="status-chip status-desktop-only">
                    {t.metricUniformity}:{' '}
                    {Math.round(activePage.stats.illuminationUniformityBefore * 100)}% →{' '}
                    {Math.round(activePage.stats.illuminationUniformityAfter * 100)}%
                  </span>
                  {activePage.stats.sealRegions.length > 0 && (
                    <span className="status-chip" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                      <span className="seal-dot" />
                      {t.metricSeals}: {activePage.stats.sealRegions.length}
                    </span>
                  )}
                </>
              )}
            </div>
            <span className="status-desktop-only" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
              {t.metricLocalRam}
            </span>
          </div>
        </section>

        {/* Right Precision Inspector */}
        <InspectorPanel
          t={t}
          options={activePage?.options ?? DEFAULT_SCAN_OPTIONS}
          activePreset={activePage?.activePreset ?? null}
          customPresets={customPresets}
          stats={activePage?.stats ?? null}
          pageCount={pages.length}
          onChangeOptions={(patch) => {
            if (!activePage) return;
            reprocessPage(activePage.id, (p) => ({
              options: { ...p.options, ...patch },
              activePreset: null
            }));
          }}
          onApplyPreset={(presetId) => {
            if (!activePage) return;
            reprocessPage(activePage.id, (p) => ({
              options: { ...p.options, ...PRESET_OPTIONS[presetId] },
              activePreset: presetId
            }));
          }}
          onApplyCustomPreset={(cp) => {
            if (!activePage) return;
            reprocessPage(activePage.id, (p) => ({
              options: { ...p.options, ...cp.options },
              activePreset: cp.id
            }));
          }}
          onSaveCustomPreset={() => {
            if (!activePage) return;
            const nextNum = customPresets.length + 1;
            const nextPreset: CustomPresetItem = {
              id: `custom-${Date.now()}`,
              name: `${t.customPresetName} ${nextNum}`,
              options: { ...activePage.options }
            };
            setCustomPresets((prev) => [...prev.slice(-3), nextPreset]);
            notify(t.customPresetSaved);
          }}
          onExportPng={() => void handleExportCurrentImage('png')}
          onExportJpg={() => void handleExportCurrentImage('jpeg')}
          onExportAllPdf={() => void handleExportAllPdf()}
          onExportAllZip={() => void handleExportAllZip()}
          zipFormat={zipFormat}
          zipIncludeCompare={zipIncludeCompare}
          onChangeZipFormat={setZipFormat}
          onChangeZipIncludeCompare={setZipIncludeCompare}
          onExportRecipe={() => {
            if (!activePage) return;
            const json = JSON.stringify(activePage.options, null, 2);
            triggerDownload(json, 'cleanscan-recipe.json', 'application/json');
            notify(t.exportedToast.replace('{name}', 'cleanscan-recipe.json'));
          }}
          onImportRecipe={(file) => {
            if (!activePage) return;
            void file.text().then((txt) => {
              try {
                const parsed = JSON.parse(txt) as Partial<ScanOptions>;
                if (typeof parsed !== 'object' || parsed === null) {
                  throw new Error('Invalid JSON');
                }
                reprocessPage(activePage.id, (p) => ({
                  options: { ...p.options, ...parsed },
                  activePreset: null
                }));
                notify(t.recipeImportedToast);
              } catch {
                notify(t.recipeInvalidToast);
              }
            });
          }}
        />
      </main>

      {/* Mobile Fixed Bottom Segmented Navigation Bar (< 900px only) */}
      <nav
        className="mobile-bottom-nav"
        aria-label="Mobile workspace navigation"
        data-testid="mobile-bottom-nav"
      >
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'canvas' ? 'active' : ''}`}
          onClick={() => setMobileTab('canvas')}
          data-testid="mobile-nav-canvas"
        >
          <SlidersHorizontal size={16} />
          <span>{t.mobileTabCanvas}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'controls' ? 'active' : ''}`}
          onClick={() => setMobileTab('controls')}
          data-testid="mobile-nav-controls"
        >
          <Sliders size={16} />
          <span>{t.mobileTabControls}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${mobileTab === 'pages' ? 'active' : ''}`}
          onClick={() => setMobileTab('pages')}
          data-testid="mobile-nav-pages"
        >
          <span className="mobile-nav-icon-wrap">
            <Layers size={16} />
            <span className="mobile-nav-badge mono">{pages.length}</span>
          </span>
          <span>{t.mobileTabPages}</span>
        </button>
      </nav>

      {showShortcuts && (
        <ShortcutsModal t={t} onClose={() => setShowShortcuts(false)} />
      )}

      {showInstallModal && (
        <PwaInstallModal
          t={t}
          canNativeInstall={Boolean(deferredInstallPrompt)}
          isInstalled={isPwaInstalled}
          swReady={swReady}
          onNativeInstall={() => void handleInstallClick()}
          onClose={() => setShowInstallModal(false)}
        />
      )}

      {progress && (
        <div className="batch-progress" role="status">
          <span>{t.localBatch} · {progress.current} / {progress.total}</span>
          <progress max={progress.total} value={progress.current} aria-label={t.localBatch} />
        </div>
      )}
      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
};
