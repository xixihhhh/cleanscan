export type Locale = 'zh' | 'en';

export interface Translations {
  brandName: string;
  brandSub: string;
  offlineBadge: string;
  offlineBadgeShort: string;
  offlineTooltip: string;
  privacyPopoverTitle: string;
  privacyNoUpload: string;
  privacyExternalLabel: string;
  privacyLocalAssetsLabel: string;
  privacyNetOnline: string;
  privacyNetOffline: string;
  privacyAirplaneTip: string;
  installAppBtn: string;
  pwaInstalledBadge: string;
  pwaModalTitle: string;
  pwaModalDesc: string;
  pwaSwActive: string;
  pwaSwPending: string;
  pwaInstallNow: string;
  pwaGuideChromeTitle: string;
  pwaGuideChromeDesc: string;
  pwaGuideSafariTitle: string;
  pwaGuideSafariDesc: string;
  pwaGuideZipTitle: string;
  pwaGuideZipDesc: string;
  pwaInstalledToast: string;
  modeCompare: string;
  modeCompareShort: string;
  modePerspective: string;
  modePerspectiveShort: string;
  modeComposer: string;
  modeComposerShort: string;
  exportPdf: string;
  exportPdfShort: string;
  exportZip: string;
  exportZipShort: string;
  exportZipFormat: string;
  exportZipIncludeCompare: string;
  exportAllZip: string;
  mobileTabCanvas: string;
  mobileTabControls: string;
  mobileTabPages: string;
  shortcutsTitle: string;
  shortcutsBtn: string;
  themeToggle: string;
  langToggle: string;
  // Filmstrip
  pagesHeading: string;
  dropOrUpload: string;
  dropHint: string;
  openFolder: string;
  reorderHint: string;
  localBatch: string;
  importFailed: string;
  pasteHint: string;
  pdfImportingLabel: string;
  pdfImportedToast: string;
  pdfImportErrorToast: string;
  heicDecodingLabel: string;
  heicImportedToast: string;
  webviewGuardTitle: string;
  webviewGuardMessage: string;
  webviewCopyLink: string;
  webviewCopied: string;
  webviewCopiedToast: string;
  demosHeading: string;
  demoExam: string;
  demoContract: string;
  demoNotes: string;
  batchApplyAll: string;
  batchAppliedToast: string;
  moveUp: string;
  moveDown: string;
  rotate90: string;
  duplicatePage: string;
  deletePage: string;
  // Compare stage
  labelOriginal: string;
  labelCleaned: string;
  viewSplit: string;
  viewSideBySide: string;
  viewCleaned: string;
  viewOriginal: string;
  resetSplit: string;
  zoomFit: string;
  brushLabel: string;
  brushNone: string;
  brushSealKeep: string;
  brushErase: string;
  brushRestore: string;
  brushSize: string;
  brushUndo: string;
  brushRedo: string;
  brushClear: string;
  brushHelpSeal: string;
  brushHelpErase: string;
  brushHelpRestore: string;
  // Telemetry
  metricSeals: string;
  metricErased: string;
  metricUniformity: string;
  metricLocalRam: string;
  // Perspective stage
  perspHint: string;
  perspAutoDetect: string;
  perspReset: string;
  perspApply: string;
  perspRevert: string;
  perspAspect: string;
  aspectAuto: string;
  aspectA4P: string;
  aspectA4L: string;
  aspectLetter: string;
  perspAppliedToast: string;
  perspRevertedToast: string;
  perspDetectedToast: string;
  perspFullFrameToast: string;
  perspConfidenceLabel: string;
  perspMethodSobel: string;
  perspMethodLum: string;
  perspMethodFull: string;
  // Composer stage
  composerTitle: string;
  composerHint: string;
  composerCropsCount: string;
  composerAutoSampleCrops: string;
  composerClearCrops: string;
  composerSheetTitle: string;
  composerColumns: string;
  composerCol1: string;
  composerCol2: string;
  composerDpi: string;
  composerPaperSize: string;
  composerAnswerGap: string;
  composerAnswerLined: string;
  composerAnswerBlank: string;
  composerDots: string;
  composerSpacing: string;
  composerHeaderBar: string;
  composerShowNumbers: string;
  composerExportPdf: string;
  composerExportPng: string;
  composerEmptyPreview: string;
  composerPageOf: string;
  // Inspector
  presetsHeading: string;
  presetExam: string;
  presetContract: string;
  presetNotes: string;
  presetBw: string;
  saveCustomPreset: string;
  customPresetSaved: string;
  customPresetName: string;
  inkHeading: string;
  eraseBlue: string;
  blueSens: string;
  eraseRed: string;
  redSens: string;
  erasePencil: string;
  pencilCutoff: string;
  inkThreshold: string;
  sealHeading: string;
  protectRedSeal: string;
  sealBoost: string;
  sealDetectedBadge: string;
  sealNoneBadge: string;
  paperHeading: string;
  removeShadow: string;
  shadowStrength: string;
  paperWhiten: string;
  crispness: string;
  monochrome: string;
  exportHeading: string;
  exportCurrentPng: string;
  exportCurrentJpg: string;
  exportAllPdf: string;
  exportRecipe: string;
  importRecipe: string;
  recipeImportedToast: string;
  recipeInvalidToast: string;
  exportedToast: string;
  noPagesTitle: string;
  noPagesDesc: string;
  // Shortcuts modal
  shortcutHoldSpace: string;
  shortcutModes: string;
  shortcutBrushSize: string;
  shortcutUndo: string;
  shortcutRedo: string;
  shortcutPages: string;
  shortcutExport: string;
  shortcutTheme: string;
  shortcutLang: string;
  shortcutModal: string;
  closeLabel: string;
}

export const DICTIONARY: Record<Locale, Translations> = {
  zh: {
    brandName: 'CleanScan',
    brandSub: '净扫台',
    offlineBadge: '本地处理',
    offlineBadgeShort: '本地',
    offlineTooltip: '查看浏览器观测到的外部请求',
    privacyPopoverTitle: '浏览器网络记录',
    privacyNoUpload: '未观测到联网上传',
    privacyExternalLabel: '浏览器观测到的外部请求：',
    privacyLocalAssetsLabel: '本地静态资源',
    privacyNetOnline: '当前在线',
    privacyNetOffline: '当前离线',
    privacyAirplaneTip: '文件在本机处理。这里仅统计浏览器记录的外部资源请求，无法测量上传流量。可在页面加载后断网试用。',
    installAppBtn: '安装离线桌面版',
    pwaInstalledBadge: '已作为离线应用运行',
    pwaModalTitle: '安装 CleanScan 净扫台离线桌面版',
    pwaModalDesc: '安装后将作为独立离线窗口运行，内置 Service Worker 本地缓存，彻底断开 Wi-Fi 也能秒开去手写与导出 PDF。',
    pwaSwActive: '离线缓存引擎已就绪（Cache-First）',
    pwaSwPending: '首次加载后自动缓存全部本地资源',
    pwaInstallNow: '立即安装到桌面 / 应用列表',
    pwaGuideChromeTitle: 'Chrome / Edge 桌面端',
    pwaGuideChromeDesc: '点击地址栏右侧的「安装 CleanScan」图标，或在菜单中选择「投放、保存和分享 → 安装网页应用」。',
    pwaGuideSafariTitle: 'Safari (macOS / iOS)',
    pwaGuideSafariDesc: 'macOS 点击「文件 → 添加到程序坞」；iOS 点击底部分享按钮选择「添加到主屏幕」。',
    pwaGuideZipTitle: '无网机房 / 本地 CLI',
    pwaGuideZipDesc: '也可以运行 npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan serve 或下载 Release 离线压缩包在局域网永久使用。',
    pwaInstalledToast: 'CleanScan 已成功安装为本地离线应用',
    modeCompare: '去手写对照',
    modeCompareShort: '去手写对照',
    modePerspective: '四点透视校正',
    modePerspectiveShort: '透视校正',
    modeComposer: '错题拼版 A4',
    modeComposerShort: '错题拼版',
    exportPdf: '导出 A4 PDF',
    exportPdfShort: '导出 PDF',
    exportZip: '批量导出 ZIP',
    exportZipShort: 'ZIP',
    exportZipFormat: '压缩包格式',
    exportZipIncludeCompare: '附带前后对比图',
    exportAllZip: '批量打包 ZIP',
    mobileTabCanvas: '画布',
    mobileTabControls: '参数',
    mobileTabPages: '页面',
    shortcutsTitle: '键盘快捷键',
    shortcutsBtn: '快捷键',
    themeToggle: '切换深浅主题',
    langToggle: 'EN',
    pagesHeading: '文档队列',
    dropOrUpload: '拖入图片 / HEIC / PDF 或点击添加',
    dropHint: '支持文件夹、PNG、JPG、WebP、HEIC 和 PDF',
    openFolder: '选择文件夹',
    reorderHint: '拖动排序，或按 Alt + ↑ ↓',
    localBatch: '正在处理',
    importFailed: '没有读到可用的图片或 PDF，请检查文件。',
    pasteHint: '也支持 Ctrl/Cmd + V 直接粘贴截图',
    pdfImportingLabel: '正在本地解析 PDF · 第 {cur} / {total} 页',
    pdfImportedToast: '已本地解析 PDF 共 {n} 页（2× 高清）',
    pdfImportErrorToast: 'PDF 文件无法解析或已加密，请确认后重试',
    heicDecodingLabel: '正在本地 WASM 解码 iPhone HEIC · {name}',
    heicImportedToast: '已本地解码 {n} 张 iPhone HEIC 照片（零上传）',
    webviewGuardTitle: '内置浏览器提示',
    webviewGuardMessage: '检测到微信 / 小红书 / QQ / 微博 / 飞书内置浏览器，可能拦截 PDF 导出或离线安装。请点右上角「···」选择「在浏览器打开」。',
    webviewCopyLink: '复制链接',
    webviewCopied: '已复制',
    webviewCopiedToast: '链接已复制，请粘贴到系统浏览器打开',
    demosHeading: '内置仿真样张',
    demoExam: '高三数学周测卷',
    demoContract: '红章商务合同',
    demoNotes: '物理力学笔记',
    batchApplyAll: '同步当前参数至全部页',
    batchAppliedToast: '已将当前扫描参数同步至全部页面',
    moveUp: '上移',
    moveDown: '下移',
    rotate90: '顺时针旋转 90°',
    duplicatePage: '复制此页',
    deletePage: '删除此页',
    labelOriginal: '原始拍摄',
    labelCleaned: '净扫输出',
    viewSplit: '拉帘对照',
    viewSideBySide: '左右并排',
    viewCleaned: '仅看结果',
    viewOriginal: '仅看原图',
    resetSplit: '居中拉帘',
    zoomFit: '适应画面',
    brushLabel: '局部修图笔刷',
    brushNone: '拉帘指针',
    brushSealKeep: '保护印章/文字',
    brushErase: '擦除笔迹',
    brushRestore: '还原原图',
    brushSize: '笔刷半径',
    brushUndo: '撤销笔迹',
    brushRedo: '重做笔迹',
    brushClear: '清空笔刷',
    brushHelpSeal: '在红章、签名或细线文字上涂抹，强制锁定不被擦除',
    brushHelpErase: '在残留手写、铅笔灰或污渍处涂抹，直接擦为纯白纸面',
    brushHelpRestore: '在需要恢复原始拍摄像素的区域涂抹',
    metricSeals: '保护红章',
    metricErased: '清除手写',
    metricUniformity: '光照均匀度',
    metricLocalRam: '纯本地内存',
    perspHint: '拖动四个朱红角点贴合纸张四角，或点击「自动检测四角」通过 Sobel 轮廓定位',
    perspAutoDetect: '自动检测四角',
    perspReset: '重置四角',
    perspApply: '应用透视校正',
    perspRevert: '还原未校正原图',
    perspAspect: '目标比例',
    aspectAuto: '自适应',
    aspectA4P: 'A4 竖版',
    aspectA4L: 'A4 横版',
    aspectLetter: '美标 Letter',
    perspAppliedToast: '已完成 3×3 单应性透视展平',
    perspRevertedToast: '已恢复原始未校正图像',
    perspDetectedToast: 'Sobel 轮廓已定位四角（置信度 {conf}%）',
    perspFullFrameToast: '纸张已铺满画面，保持全幅四角',
    perspConfidenceLabel: '轮廓置信度',
    perspMethodSobel: 'Sobel 边缘轮廓',
    perspMethodLum: '亮纸边界轮廓',
    perspMethodFull: '全幅无裁边',
    composerTitle: '错题框选与 300DPI A4 自动拼版',
    composerHint: '在左侧净扫试卷上拖拽框选错题区域，右侧实时排入可打印 A4 错题卷',
    composerCropsCount: '已选错题',
    composerAutoSampleCrops: '一键示例框选',
    composerClearCrops: '清空框选',
    composerSheetTitle: '错题卷页眉（ASCII）',
    composerColumns: '分栏排布',
    composerCol1: '单栏通宽',
    composerCol2: '双栏紧凑',
    composerDpi: '导出精度',
    composerPaperSize: '纸张尺寸',
    composerAnswerGap: '下方留白答题区',
    composerAnswerLined: '横线',
    composerAnswerBlank: '空白',
    composerDots: '点阵',
    composerSpacing: '间距',
    composerHeaderBar: '试卷抬眉 (姓名/日期/得分)',
    composerShowNumbers: '题号角标',
    composerExportPdf: '导出重练卷 PDF',
    composerExportPng: '导出当前页 PNG',
    composerEmptyPreview: '在左侧试卷上拖出矩形框，即可自动排版至 A4 错题页',
    composerPageOf: '第 {cur} / {total} 页',
    presetsHeading: '场景预设',
    presetExam: '试卷还原空白',
    presetContract: '合同保红章',
    presetNotes: '笔记去阴影',
    presetBw: '档案黑白',
    saveCustomPreset: '存为自定义预设',
    customPresetSaved: '已保存到本地浏览器',
    customPresetName: '我的预设',
    inkHeading: '手写笔迹分离',
    eraseBlue: '擦除蓝色水笔 / 圆珠笔',
    blueSens: '蓝色灵敏度',
    eraseRed: '擦除红色批改 / 勾叉分数',
    redSens: '红色灵敏度',
    erasePencil: '擦除浅灰铅笔草稿',
    pencilCutoff: '铅笔灰度上限',
    inkThreshold: '印刷黑字保护阈值',
    sealHeading: '公章与印鉴通道',
    protectRedSeal: '红章自动保护',
    sealBoost: '朱红印泥鲜度',
    sealDetectedBadge: '已自动锁定 {n} 枚红章',
    sealNoneBadge: '当前页未检出圆形红章',
    paperHeading: '纸张与光照均衡',
    removeShadow: '消除手机阴影与泛黄',
    shadowStrength: '去阴影强度',
    paperWhiten: '纸底增白',
    crispness: '印刷字迹锐化',
    monochrome: '黑白打印输出（保留红章）',
    exportHeading: '本地导出',
    exportCurrentPng: '当前页无损 PNG',
    exportCurrentJpg: '当前页高清 JPG',
    exportAllPdf: '全部页 A4 PDF',
    exportRecipe: '导出配方 JSON',
    importRecipe: '导入配方',
    recipeImportedToast: '已载入扫描参数配方',
    recipeInvalidToast: '配方 JSON 格式无效',
    exportedToast: '已本地导出：{name}',
    noPagesTitle: '拖入试卷、合同或文档照片',
    noPagesDesc: '所有图像仅在本地浏览器内存中处理，点击左侧「内置仿真样张」可立即体验。',
    shortcutHoldSpace: '按住对比未处理原图',
    shortcutModes: '切换 去手写 / 透视校正 / 错题拼版',
    shortcutBrushSize: '增大 / 减小修图笔刷半径',
    shortcutUndo: '撤销上一笔手动修图',
    shortcutRedo: '重做已撤销的修图笔迹',
    shortcutPages: '切换上一页 / 下一页',
    shortcutExport: '一键导出全部页 A4 PDF',
    shortcutTheme: '切换暖白纸面 / 纯黑暗房',
    shortcutLang: '切换 简体中文 / English',
    shortcutModal: '打开或关闭快捷键面板',
    closeLabel: '关闭'
  },
  en: {
    brandName: 'CleanScan',
    brandSub: 'Archival Studio',
    offlineBadge: 'Local processing',
    offlineBadgeShort: 'Local',
    offlineTooltip: 'View external resource requests observed by your browser.',
    privacyPopoverTitle: 'Browser network activity',
    privacyNoUpload: 'No online upload observed',
    privacyExternalLabel: 'External requests observed: ',
    privacyLocalAssetsLabel: 'Local App Assets',
    privacyNetOnline: 'Online',
    privacyNetOffline: 'Offline',
    privacyAirplaneTip: 'Files are processed locally. This count covers cross-origin resources reported by the browser. It cannot measure upload traffic. Try going offline after loading the app.',
    installAppBtn: 'Install Offline App',
    pwaInstalledBadge: 'Running as Offline App',
    pwaModalTitle: 'Install CleanScan Offline Desktop App',
    pwaModalDesc: 'Install CleanScan as a standalone offline PWA. Its cache-first Service Worker stores the entire studio locally so you can erase handwriting and export PDFs even in Airplane Mode.',
    pwaSwActive: 'Offline Service Worker active (Cache-First)',
    pwaSwPending: 'Caching local shell on first load',
    pwaInstallNow: 'Install to Desktop Now',
    pwaGuideChromeTitle: 'Chrome / Edge Desktop',
    pwaGuideChromeDesc: 'Click the Install icon on the right side of the address bar, or open Menu → Cast, save, and share → Install CleanScan.',
    pwaGuideSafariTitle: 'Safari (macOS / iOS)',
    pwaGuideSafariDesc: 'On macOS choose File → Add to Dock; on iOS tap Share → Add to Home Screen.',
    pwaGuideZipTitle: 'Air-Gapped Local Server / CLI',
    pwaGuideZipDesc: 'Run "npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan serve" or unzip the standalone offline archive from GitHub Releases.',
    pwaInstalledToast: 'CleanScan installed as an offline desktop app',
    modeCompare: 'Handwriting & Split',
    modeCompareShort: 'Erase & Split',
    modePerspective: '4-Corner Unwarp',
    modePerspectiveShort: '4-Corner',
    modeComposer: 'Mistake A4 Composer',
    modeComposerShort: 'A4 Composer',
    exportPdf: 'Export A4 PDF',
    exportPdfShort: 'PDF',
    exportZip: 'Batch ZIP',
    exportZipShort: 'ZIP',
    exportZipFormat: 'ZIP Format',
    exportZipIncludeCompare: 'Include Before/After Card',
    exportAllZip: 'Batch Export ZIP',
    mobileTabCanvas: 'Canvas',
    mobileTabControls: 'Controls',
    mobileTabPages: 'Pages',
    shortcutsTitle: 'Keyboard Shortcuts',
    shortcutsBtn: 'Keys',
    themeToggle: 'Toggle Light / Obsidian Theme',
    langToggle: '中文',
    pagesHeading: 'Document Queue',
    dropOrUpload: 'Drop or add images / HEIC / PDF',
    dropHint: 'Folders, PNG, JPG, WebP, HEIC and PDF',
    openFolder: 'Choose a folder',
    reorderHint: 'Drag to reorder or use Alt + ↑ ↓',
    localBatch: 'Processing',
    importFailed: 'No readable images or PDFs found. Check the files and try again.',
    pasteHint: 'Or press Ctrl/Cmd + V to paste',
    pdfImportingLabel: 'Rasterizing PDF locally · Page {cur} / {total}',
    pdfImportedToast: 'Imported {n} PDF page(s) locally at 2× scale',
    pdfImportErrorToast: 'Unable to parse PDF file (corrupted or encrypted)',
    heicDecodingLabel: 'Decoding iPhone HEIC locally via WASM · {name}',
    heicImportedToast: 'Decoded {n} iPhone HEIC photo(s) locally (zero upload)',
    webviewGuardTitle: 'In-App Browser',
    webviewGuardMessage: 'WeChat / Xiaohongshu / QQ / Weibo / Lark WebView may block local file exports or PWA install. Tap "···" → "Open in Browser".',
    webviewCopyLink: 'Copy Link',
    webviewCopied: 'Copied',
    webviewCopiedToast: 'Link copied — open it in Safari, Chrome, or Edge',
    demosHeading: 'Procedural Samples',
    demoExam: 'Math Exam Sheet',
    demoContract: 'Stamped Contract',
    demoNotes: 'Physics Notes',
    batchApplyAll: 'Sync Settings to All Pages',
    batchAppliedToast: 'Applied current scan parameters to all pages',
    moveUp: 'Move up',
    moveDown: 'Move down',
    rotate90: 'Rotate 90° CW',
    duplicatePage: 'Duplicate page',
    deletePage: 'Remove page',
    labelOriginal: 'ORIGINAL',
    labelCleaned: 'CLEANED',
    viewSplit: 'Curtain',
    viewSideBySide: 'Side by Side',
    viewCleaned: 'Cleaned',
    viewOriginal: 'Original',
    resetSplit: 'Center Split',
    zoomFit: 'Fit',
    brushLabel: 'Retouch Brushes',
    brushNone: 'Curtain Pointer',
    brushSealKeep: 'Protect Seal/Text',
    brushErase: 'Erase Mark',
    brushRestore: 'Restore Raw',
    brushSize: 'Radius',
    brushUndo: 'Undo Brush',
    brushRedo: 'Redo Brush',
    brushClear: 'Clear',
    brushHelpSeal: 'Paint over official seals, signatures, or fine printed text to lock them against erasure.',
    brushHelpErase: 'Paint over stubborn handwriting, smudges, or pencil marks to turn them pure paper white.',
    brushHelpRestore: 'Paint over delicate diagrams or lines to restore untouched original pixels.',
    metricSeals: 'Seals Protected',
    metricErased: 'Ink Erased',
    metricUniformity: 'Lighting Evenness',
    metricLocalRam: 'Local RAM Only',
    perspHint: 'Drag the four vermilion handles to the document corners, or click Auto-Detect Corners (Sobel contour finder).',
    perspAutoDetect: 'Auto-Detect Corners',
    perspReset: 'Reset Corners',
    perspApply: 'Apply Unwarp',
    perspRevert: 'Revert Raw Photo',
    perspAspect: 'Target Aspect',
    aspectAuto: 'Auto',
    aspectA4P: 'A4 Portrait',
    aspectA4L: 'A4 Landscape',
    aspectLetter: 'US Letter',
    perspAppliedToast: 'Applied 3×3 homography perspective unwarp',
    perspRevertedToast: 'Restored original raw capture',
    perspDetectedToast: 'Sobel contour locked 4 corners ({conf}% confidence)',
    perspFullFrameToast: 'Document fills frame — kept full-frame corners',
    perspConfidenceLabel: 'Confidence',
    perspMethodSobel: 'Sobel Edge Contour',
    perspMethodLum: 'Paper Boundary Contour',
    perspMethodFull: 'Full Frame',
    composerTitle: 'Mistake Region Cropper & 300DPI A4 Composer',
    composerHint: 'Drag boxes around wrong problems on the cleaned page to compose printable numbered A4 sheets.',
    composerCropsCount: 'Selected Crops',
    composerAutoSampleCrops: 'Auto-Select 3 Questions',
    composerClearCrops: 'Clear Boxes',
    composerSheetTitle: 'Worksheet Header (ASCII)',
    composerColumns: 'Columns',
    composerCol1: '1 Column',
    composerCol2: '2 Columns',
    composerDpi: 'Export DPI',
    composerPaperSize: 'Paper Size',
    composerAnswerGap: 'Answer space',
    composerAnswerLined: 'Ruled',
    composerAnswerBlank: 'Blank',
    composerDots: 'Dot grid',
    composerSpacing: 'Spacing',
    composerHeaderBar: 'Exam Header (Name/Date/Score)',
    composerShowNumbers: 'Numbers',
    composerExportPdf: 'Export Sheet PDF',
    composerExportPng: 'Export Sheet PNG',
    composerEmptyPreview: 'Draw one or more crop rectangles on the left page to compose printable A4 sheets.',
    composerPageOf: 'Page {cur} / {total}',
    presetsHeading: 'Archival Presets',
    presetExam: 'Blank Exam',
    presetContract: 'Contract + Seal',
    presetNotes: 'Notes Shadow Fix',
    presetBw: 'Archival B&W',
    saveCustomPreset: 'Save Custom Preset',
    customPresetSaved: 'Saved to localStorage',
    customPresetName: 'My Preset',
    inkHeading: 'Handwriting Channels',
    eraseBlue: 'Erase Blue Pen Ink',
    blueSens: 'Blue Sensitivity',
    eraseRed: 'Erase Red Pen / Grading',
    redSens: 'Red Sensitivity',
    erasePencil: 'Erase Pencil / Light Gray',
    pencilCutoff: 'Pencil Gray Cutoff',
    inkThreshold: 'Black Print Ink Threshold',
    sealHeading: 'Official Seal Protection',
    protectRedSeal: 'Protect Red Official Seal',
    sealBoost: 'Vermilion Vibrancy',
    sealDetectedBadge: '{n} official seal protected',
    sealNoneBadge: 'No circular red seal detected',
    paperHeading: 'Paper & Illumination',
    removeShadow: 'Remove Shadows & Cast',
    shadowStrength: 'Shadow Removal',
    paperWhiten: 'Paper Whitening',
    crispness: 'Print Crispness',
    monochrome: 'Monochrome Output (Keep Seals)',
    exportHeading: 'Local Export',
    exportCurrentPng: 'Page Lossless PNG',
    exportCurrentJpg: 'Page Print JPG',
    exportAllPdf: 'All Pages A4 PDF',
    exportRecipe: 'Export JSON Recipe',
    importRecipe: 'Import Recipe',
    recipeImportedToast: 'Loaded scan recipe parameters',
    recipeInvalidToast: 'Invalid scan recipe JSON file',
    exportedToast: 'Saved locally: {name}',
    noPagesTitle: 'Drop exam sheets, contracts, or scans',
    noPagesDesc: 'Everything processes locally in browser memory. Click a procedural sample on the left to start immediately.',
    shortcutHoldSpace: 'Hold to inspect raw original',
    shortcutModes: 'Switch Split / Perspective / A4 Composer',
    shortcutBrushSize: 'Decrease / increase retouch brush size',
    shortcutUndo: 'Undo last manual brush stroke',
    shortcutRedo: 'Redo undone manual brush stroke',
    shortcutPages: 'Previous / next page in filmstrip',
    shortcutExport: 'Export all pages as A4 PDF',
    shortcutTheme: 'Toggle Warm Alabaster / Pure Obsidian',
    shortcutLang: 'Toggle 简体中文 / English',
    shortcutModal: 'Open or close shortcuts reference',
    closeLabel: 'Close'
  }
};
