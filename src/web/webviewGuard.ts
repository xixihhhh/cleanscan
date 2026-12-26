export const IN_APP_WEBVIEW_RE = /MicroMessenger|XiaoHongShu|xhs|QQ\/|Weibo|Lark/i;

export type InAppWebViewKind =
  | 'wechat'
  | 'xhs'
  | 'qq'
  | 'weibo'
  | 'lark'
  | 'generic'
  | null;

export interface WebViewDetectionResult {
  isInApp: boolean;
  forcedByQuery: boolean;
  appKind: InAppWebViewKind;
}

/**
 * Detect Chinese & enterprise super-app embedded WebViews (WeChat, Xiaohongshu, QQ, Weibo, Lark)
 * that frequently intercept local Blob/PDF downloads or disable PWA installation,
 * plus `?webview=1` query trigger for deterministic verification.
 */
export function detectInAppWebView(
  userAgent?: string,
  search?: string
): WebViewDetectionResult {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const query =
    search ??
    (typeof window !== 'undefined' ? window.location.search : '');

  const forcedByQuery = new URLSearchParams(query).get('webview') === '1';
  const matchedUa = IN_APP_WEBVIEW_RE.test(ua);

  if (!matchedUa && !forcedByQuery) {
    return { isInApp: false, forcedByQuery: false, appKind: null };
  }

  let appKind: InAppWebViewKind = 'generic';
  if (/MicroMessenger/i.test(ua)) appKind = 'wechat';
  else if (/XiaoHongShu|xhs/i.test(ua)) appKind = 'xhs';
  else if (/QQ\//i.test(ua)) appKind = 'qq';
  else if (/Weibo/i.test(ua)) appKind = 'weibo';
  else if (/Lark/i.test(ua)) appKind = 'lark';

  return { isInApp: true, forcedByQuery, appKind };
}

export interface LaunchFileHandleLike {
  kind?: string;
  getFile: () => Promise<File>;
}

export interface LaunchParamsLike {
  files?: ReadonlyArray<LaunchFileHandleLike>;
}

export interface LaunchQueueLike {
  setConsumer: (
    consumer: (launchParams: LaunchParamsLike) => void | Promise<void>
  ) => void;
}

/**
 * Read File instances cleanly from PWA `window.launchQueue` LaunchParams.
 */
export async function extractLaunchQueueFiles(
  launchParams: LaunchParamsLike | null | undefined
): Promise<File[]> {
  if (!launchParams?.files || launchParams.files.length === 0) return [];
  const results = await Promise.all(
    launchParams.files.map(async (handle) => {
      if (!handle || typeof handle.getFile !== 'function') return null;
      try {
        return await handle.getFile();
      } catch {
        return null;
      }
    })
  );
  return results.filter((f): f is File => f !== null);
}
