<div align="center">

<img src="docs/assets/social-preview.png" alt="CleanScan 净扫台离线文档扫描工作台" width="100%" />

# CleanScan · 净扫台

**100% 纯本地离线可安装 PWA 文档扫描与试卷去手写工作台 —— 自动检测纸张四角、擦除试卷笔迹、拉平阴影合同、精准保护红章。**

*零云端上传 · 零水印 · 支持一键安装离线桌面版 PWA · 开源免费的扫描全能王 / 试卷宝替代方案*

[![在线离线工作台](https://img.shields.io/badge/安装离线_PWA-xixihhhh.github.io%2Fcleanscan-0C0C0E?style=flat-square)](https://xixihhhh.github.io/cleanscan/)
[![CI](https://img.shields.io/github/actions/workflow/status/xixihhhh/cleanscan/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/xixihhhh/cleanscan/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/xixihhhh/cleanscan?style=flat-square&color=DC2626)](https://github.com/xixihhhh/cleanscan/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-53514B?style=flat-square)](LICENSE)

[**打开 / 安装离线 PWA 工作台 →**](https://xixihhhh.github.io/cleanscan/) · [**English README**](README.md) · [**命令行批量处理**](#命令行-cli-与本地离线服务)

<br />

<img src="docs/assets/demo.gif" alt="CleanScan 净扫台实机交互演示 — 拉帘去手写、手动修图笔刷撤销重做、Sobel 四角自动检测与红章保护" width="100%" />

*实机交互录屏：拉动试卷去手写对照帘 → 使用「擦除笔迹」手动笔刷涂抹与撤销/重做 → 切换红章合同并点击「自动检测四角」（Sobel 轮廓定位）一键展平 → 暗黑模式拉帘展示红章无损保护。*

</div>

---

## 为什么做净扫台（CleanScan）？

家长想把孩子做过的试卷还原成空白卷重练、上班族想把盖有公章的纸质合同拍成干净的 PDF 归档——不该被迫把隐私文件上传到商业云端，也不该为了去水印而按月付费。

**净扫台（CleanScan）** 用纯 TypeScript 实现了真正的像素级计算机视觉引擎：
- **网页工作台（GitHub Pages / 离线包）**：所有像素算法 100% 在本地浏览器内存中完成，断网可用，浏览器开发者工具可验证 **0 外部网络请求**。
- **跨平台 CLI（零配置 Release 直跑）**：无原生 C++ 编译依赖，直接通过 `npx -y --package <release-tgz> cleanscan` 在 macOS / Linux / Windows 上批量去手写、拼版 A4 错题卷与启动本地离线服务。

---

## 真实效果预览

### 1. 实时拉帘对照 —— 试卷去手写与手机斜向阴影消除

![净扫台浅色档案工作台 — 试卷去手写](docs/assets/studio-light-exam.png)

*左侧：带斜向手机阴影、泛黄纸底、蓝色水笔解答、浅灰铅笔草稿与红色教师批改痕迹的试卷照片；右侧：白底黑字 300DPI 空白档案打印件。*

### 2. 公章自动识别保护 —— 暗黑模式下的红章商务合同

![净扫台暗黑工作台 — 合同保红章](docs/assets/studio-dark-contract.png)

*蓝色批注、右上角红色审阅勾划、桌面透视倾斜与台灯角落阴影全部消除，而圆形朱红公章（`★ 净扫台数字档案演示专用章`）通过环形空间几何密度算法自动锁定保护，鲜明锐利。*

### 3. 错题框选与 300DPI A4 自动拼版

![净扫台错题拼版 A4](docs/assets/studio-composer-a4.png)

*在多页净扫试卷上拖拽框选错题区域，自动按页边距、编号角标（`01 / 02 / 03`）与留白答题空间排入标准 ISO A4 错题卷，一键导出无水印 PDF 或高清 PNG。*

---

## 核心像素级视觉引擎（非假 CSS 滤镜）

引擎位于 `src/engine/`，所有核心步骤均直接运算 RGBA 像素缓冲并通过完整的 Vitest 像素级断言验证：

| 模块 | 核心算法 | 解决的实际痛点 |
| --- | --- | --- |
| **`illumination.ts`** | 多尺度最大白度形态学膨胀（`lum - 0.65 * chroma`）+ 双遍可分离盒式滤波 + 除法光照归一化 `255 * src / bg` | 彻底消除手机斜向黑影、书脊折痕影与暖黄灯光偏色，同时避免红章颜色污染背景估计 |
| **`handwriting.ts`** | HSV + 感知亮度/彩度墨水分离 + 2px 印刷黑字保护环 + 连通域四象限/12扇区环形公章检测 | 独立开关擦除 **蓝笔**、**红笔批改**、**浅灰铅笔**，无损保留印刷黑字与 **朱红公章** |
| **`quad-detect.ts`** | 多通道 3×3 Sobel 边缘梯度 + 凸包轮廓 + $O(k^2)$ 最大面积内接四边形角点拟合 + 边法向支持度打分 | 一键 **自动检测四角**，深色桌面、木纹桌面乃至同亮度彩色桌垫都能精准锁住倾斜纸边 |
| **`brush-history.ts`** | 不可变笔刷历史栈（`擦除笔迹` / `保护印章/文字` / 撤销与重做） | 画布实时涂抹修图，支持 `Ctrl/Cmd + Z` 撤销与 `Ctrl/Cmd + Shift + Z` 重做 |
| **`perspective.ts`** | 部分主元高斯消元 3×3 平面单应性矩阵求解 + 双线性逆向像素重采样 | 将歪斜拍摄的合同或试卷一键展平为方正 `自适应` / `A4 竖版` / `A4 横版` / `Letter` 平面 |
| **`composer.ts`** | 多页错题裁剪 + 自动流式/双栏排版 + 内置纯 TS 点阵标号渲染 | 支持 `A4 / B5 / 16K` 纸张、`0% / 30% / 50%` 点阵、横线或空白答题区与 `NAME / DATE / SCORE` 试卷抬眉 |
| **`pdf.ts`** | 纯 JS `%PDF-1.4` 二进制生成器，内置本地 Flate 压缩（支持 JPEG `/DCTDecode` 与无损 `/DeviceRGB`） | 导出精确物理尺寸的 `A4 / B5 / 16K` 多页无水印 PDF |
| **`zip-export.ts`** | 零依赖纯 TS ZIP 打包引擎（STORE + RFC 1951 DEFLATE + CRC-32 + UTF-8）与前后对比图生成器 | 一键把全部净扫页面（`01_page.png` / `.jpg`）与可选前后对比卡片打包为 `.zip`，直发打印店或插入 Word/WPS |
| **`heic.ts`** | 按需懒加载本地 `libheif-js` WASM 解码器（独立 chunk、零外部 CDN） | iPhone 隔空投送的 `.HEIC` / `.HEIF` 试卷与合同照片在本地浏览器内存直接解码 |
| **`pdf-import.ts`** | 本地打包 `pdfjs-dist` Web Worker（零外部 CDN，已写入 `sw.js` 离线预缓存）+ 2× 高清白底逐页光栅化 | 直接拖入多页扫描版试卷或合同 `.pdf`，按页导入文档队列，整本批量擦除手写后再导出纯净 A4 PDF |

---

## 桌面与移动端工作台交互能力（v0.5.0）

- **纯本地批量打包导出 ZIP（直发打印店 / Word / WPS）**：零外部依赖纯 TS ZIP 打包引擎（STORE/DEFLATE + CRC-32 + UTF-8 中文文件名），一键把全部净扫页面导出为 `01_page.png` / `.jpg` 压缩包，并可勾选附带前后对比卡片 PNG；Web 顶栏、右侧导出区与 CLI（`--zip <out.zip> --compare-card`）全面支持。
- **错题重练卷增强模式**：在错题拼版工作台支持 **`A4 / B5 / 16K`** 三种试卷纸张、每题下方 **`0% / 30% / 50%` 点阵、横线或空白答题区**、以及可开关的 **试卷抬眉（姓名 / 日期 / 得分）**，右侧实时预览并精确写入导出 PDF。
- **iPhone `.HEIC` 本地 WASM 解码 + 多页 `.pdf` 导入（零外部 CDN）**：支持直接拖入 iPhone 隔空投送的 `.HEIC`/`.HEIF` 照片（按需懒加载本地 WASM）与扫描版整本 `.pdf`（内置本地 `pdfjs-dist` Worker 以 **2× 高清比例**逐页解析并预缓存于 `sw.js`）。
- **微信/小红书内置浏览器拦截提示 & 系统文件关联**：自动识别微信/小红书/QQ/微博/飞书 WebView 并引导「在浏览器打开」，支持 PWA `file_handlers` 系统直开与全面屏 iPhone `viewport-fit=cover` 安全区适配。
- 在顶栏查看浏览器观测到的外部资源请求次数。该数字不能测量上传流量，文件在本机处理。
- **浏览器语言自动识别**：严格按 `URL ?lang=zh|en` → `localStorage` → `navigator.language` 顺序自动切换，小红书/微信等中文环境打开即显示 100% 简体中文，海外浏览器自动进入英文界面。
- **手机端 `390×844` 专属响应式体验**：`< 900px` 自动切换为底部三栏分段导航（**画布** | **参数** | **页面**），保留顺滑触控拉帘对照与顶部一键导出 PDF 按钮，0 横向溢出。
- **真正可安装的离线桌面版 PWA**：点击顶部「安装离线桌面版」，内置 Cache-First Service Worker (`sw.js`) 与 `manifest.webmanifest`，飞行模式下也能离线秒开。
- **Sobel 纸张四角自动检测**：在「四点透视校正」中一键点击「自动检测四角」，通过多通道 Sobel 轮廓算法自动贴合歪斜纸边并实时显示置信度，随后 3×3 单应性展平。
- **批量文档队列**：支持多图与多页 PDF 拖拽导入、`Ctrl/Cmd + V` 剪贴板直接粘贴、上下排序、90° 旋转、复制、以及一键「同步当前参数至全部页」。
- **交互式手动修图笔刷（含撤销/重做）**：在主画布上直接使用 **擦除笔迹**（消除顽固污渍或铅笔残影）、**保护印章/文字**（锁定任意红章、签名或细线印刷文字不被擦除）与 **还原原图**，支持笔刷实时预览圈以及完整 **撤销 (`Ctrl/Cmd + Z`) / 重做 (`Ctrl/Cmd + Shift + Z`)**。
- **场景预设与配方复用**：内置 `试卷还原空白`、`合同保红章`、`笔记去阴影`、`档案黑白` 4 套预设，支持 `localStorage` 保存自定义预设，并可导出/导入与 CLI 通用的 JSON 配方文件。
- **完整快捷键系统**：按 `?` 打开快捷键面板（`Space` 按住对比原图、`1/2/3` 切工作模式、`[`/`]` 调笔刷、`Ctrl/Cmd+E` 导出 PDF、`T` 切深浅主题、`L` 切中英文）。

---

## 整本试卷与答题模板

拖入文件夹或点「选择文件夹」。子目录也会读取，第 2 页排在第 10 页之前。首次导入会移除两张欢迎样例。拖动缩略图，或聚焦后按 Alt + ↑/↓ 调整顺序，按 Delete 移出队列。手机上也能用上下按钮。选好预设后同步到全部页，点击导出整本 A4 PDF。浏览器导入大图时将长边限制到 2200 像素，PDF 无损保存处理后的像素。

错题拼版支持空白、默认 5 毫米点阵和 8 毫米横线，间距可调为 2 至 12 毫米。预览、PNG 与 PDF 共用所选 150 或 300 DPI 的页面。

```sh
# 例子中的试卷目录包含三张 PNG 或 JPEG
cleanscan scan ./exam --order 3,1,2 --preset exam --pdf exam.pdf -o ./clean
cleanscan compose ./questions --answer-style dot-grid --answer-spacing 6 --answer-space 50 --dpi 300 --png-dir ./sheets -o practice.pdf
```

## 命令行 CLI 与本地离线服务

需要 Node.js `>= 20`，直接从 GitHub Release 离线包免安装运行（零 404，无需 npm 源）：

```bash
# 生成内置高仿真样张并演示清洗、2 页 A4 PDF 与批量 ZIP 导出
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan demo -o ./demo-out --pdf ./demo-out/demo.pdf --zip ./demo-out/demo.zip

# 批量擦除整个目录的试卷手写与阴影，输出空白 A4 PDF + 直发打印店的 ZIP（附前后对比图）
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan scan ./raw-exams -o ./clean-exams --preset exam --pdf blank-exam.pdf --zip cleaned.zip --compare-card

# 批量处理拍摄的合同：自动识别纸边展平 + 保护红章 + 导出归档 PDF
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan scan ./contracts -o ./clean-contracts \
  --preset contract --protect-seal --auto-unwarp --pdf archive.pdf

# 将多张错题截图直接排成 B5 / 16K / A4 错题重练卷（带 30% 横线答题区与试卷抬眉）
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan compose q1.png q2.png q3.png -o practice-b5.pdf \
  --paper B5 --dpi 300 --columns 1 --answer-space 30 --answer-style lined --header-bar --title "MATH REVIEW"

# 在本机启动 100% 离线的网页工作台服务
npx -y --package https://github.com/xixihhhh/cleanscan/releases/download/v0.5.0/cleanscan-cli-v0.5.0.tgz cleanscan serve --port 4173
```

---

## 本地开发与验证

```bash
git clone https://github.com/xixihhhh/cleanscan.git
cd cleanscan
npm install

npm run dev        # 启动本地开发工作台
npm run typecheck  # 严格 TypeScript 类型检查（Web + CLI）
npm test           # 运行全部计算机视觉、多页 PDF 导入、隐私审计、语言检测与 CLI 测试
npm run build      # 编译 CLI (dist/) 并构建静态离线工作台 (docs/ 含本地 pdf.js Worker 与 PWA sw.js)
```

## 隐私承诺

净扫台运行过程中 **不发起任何外部网络请求**：无云端 OCR 上传、无第三方字体 CDN、无埋点统计。文档像素始终留在你自己的设备内存中。

## 开源协议

MIT © [xixihhhh](https://github.com/xixihhhh)
