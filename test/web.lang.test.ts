import { describe, expect, it } from 'vitest';
import { detectInitialLang } from '../src/web/lang.js';

describe('detectInitialLang priority (URL -> localStorage -> navigator.language)', () => {
  it('prioritizes URL ?lang=zh|en over localStorage and navigator.language', () => {
    expect(
      detectInitialLang({
        search: '?lang=en',
        storedLocale: 'zh',
        navigatorLanguage: 'zh-CN'
      })
    ).toBe('en');

    expect(
      detectInitialLang({
        search: '?theme=dark&lang=zh',
        storedLocale: 'en',
        navigatorLanguage: 'en-US'
      })
    ).toBe('zh');

    expect(
      detectInitialLang({
        search: '?lang=ZH-CN',
        storedLocale: 'en',
        navigatorLanguage: 'en-GB'
      })
    ).toBe('zh');
  });

  it('uses localStorage preference when URL ?lang is absent or unrecognized', () => {
    expect(
      detectInitialLang({
        search: '',
        storedLocale: 'en',
        navigatorLanguage: 'zh-CN'
      })
    ).toBe('en');

    expect(
      detectInitialLang({
        search: '?lang=fr',
        storedLocale: 'zh',
        navigatorLanguage: 'en-US'
      })
    ).toBe('zh');
  });

  it('auto-detects Chinese from navigator.language for Xiaohongshu/WeChat/CN browsers', () => {
    expect(detectInitialLang({ navigatorLanguage: 'zh-CN' })).toBe('zh');
    expect(detectInitialLang({ navigatorLanguage: 'zh-TW' })).toBe('zh');
    expect(detectInitialLang({ navigatorLanguage: 'zh-Hans-CN' })).toBe('zh');
    expect(detectInitialLang({ navigatorLanguage: 'ZH' })).toBe('zh');
  });

  it('defaults global non-Chinese browsers cleanly to English', () => {
    expect(detectInitialLang({ navigatorLanguage: 'en-US' })).toBe('en');
    expect(detectInitialLang({ navigatorLanguage: 'en-GB' })).toBe('en');
    expect(detectInitialLang({ navigatorLanguage: 'ja-JP' })).toBe('en');
    expect(detectInitialLang({ navigatorLanguage: 'de-DE' })).toBe('en');
    expect(detectInitialLang({ navigatorLanguage: '' })).toBe('en');
    expect(detectInitialLang({})).toBe('en');
  });

  it('falls back to navigatorLanguages[0] when navigatorLanguage is empty', () => {
    expect(
      detectInitialLang({
        navigatorLanguage: '',
        navigatorLanguages: ['zh-HK', 'en-US']
      })
    ).toBe('zh');

    expect(
      detectInitialLang({
        navigatorLanguage: null,
        navigatorLanguages: ['fr-FR', 'zh-CN']
      })
    ).toBe('en');
  });
});
