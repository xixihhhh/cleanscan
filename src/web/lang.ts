import { Locale } from './i18n.js';

export interface DetectInitialLangInput {
  /** URL query string, e.g. window.location.search */
  search?: string | null;
  /** Stored locale value from localStorage, if any */
  storedLocale?: string | null;
  /** Primary browser language, e.g. navigator.language */
  navigatorLanguage?: string | null;
  /** Fallback browser language list, e.g. navigator.languages */
  navigatorLanguages?: readonly string[] | null;
}

function normalizeExplicitLocale(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const lower = value.trim().toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-')) return 'zh';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  return null;
}

/**
 * Determine the initial UI language with strict priority:
 * 1. URL query parameter `?lang=zh|en`
 * 2. Persisted `localStorage` preference
 * 3. Browser `navigator.language` (`startsWith('zh') ? 'zh' : 'en'`)
 */
export function detectInitialLang(input: DetectInitialLangInput = {}): Locale {
  // 1. URL ?lang=zh|en
  if (input.search) {
    try {
      const params = new URLSearchParams(input.search);
      const fromQuery = normalizeExplicitLocale(params.get('lang'));
      if (fromQuery) return fromQuery;
    } catch {
      // Ignore malformed search query gracefully
    }
  }

  // 2. localStorage persisted preference
  const fromStorage = normalizeExplicitLocale(input.storedLocale);
  if (fromStorage) return fromStorage;

  // 3. Browser navigator.language / navigator.languages
  const navPrimary =
    (typeof input.navigatorLanguage === 'string' && input.navigatorLanguage.trim()) ||
    (Array.isArray(input.navigatorLanguages) && input.navigatorLanguages.length > 0
      ? input.navigatorLanguages[0]
      : '') ||
    '';

  return navPrimary.trim().toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

/** Convenience wrapper that reads live browser globals safely. */
export function detectBrowserInitialLang(storedLocale?: string | null): Locale {
  if (typeof window === 'undefined') {
    return detectInitialLang({ storedLocale });
  }
  return detectInitialLang({
    search: window.location.search,
    storedLocale,
    navigatorLanguage: typeof navigator !== 'undefined' ? navigator.language : null,
    navigatorLanguages: typeof navigator !== 'undefined' ? navigator.languages : null
  });
}
