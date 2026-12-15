import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { I18N, interpolate, translateText } from '../i18n/dict';

describe('Studio translations', () => {
  it('covers every legacy key and the new onboarding guidance in both languages', () => {
    const legacyPath = path.resolve(import.meta.dirname, '../../../frontend/js/core/i18n.js');
    const source = fs.readFileSync(legacyPath, 'utf-8');
    // Evaluate only the pure I18N object declaration safely
    const match = source.match(/export const I18N = (\{[\s\S]*?\n\});/);
    expect(match).not.toBeNull();
    const legacyI18n = vm.runInNewContext(`(${match![1]})`) as {
      zh: Record<string, unknown>;
      en: Record<string, unknown>;
    };

    const legacyZhKeys = Object.keys(legacyI18n.zh).sort();
    const legacyEnKeys = Object.keys(legacyI18n.en).sort();
    const reactZhKeys = Object.keys(I18N.zh).sort();
    const reactEnKeys = Object.keys(I18N.en).sort();

    const guideKeys = [
      'obGuideLeftTitle',
      'obGuideRightTitle',
      'obGuideLeft',
      'obGuideRight',
      'obSkipCaption',
      'presetModular',
    ];
    expect(reactZhKeys).toEqual([...legacyZhKeys, ...guideKeys].sort());
    expect(reactEnKeys).toEqual([...legacyEnKeys, ...guideKeys].sort());
    expect(reactZhKeys).toEqual(reactEnKeys);

    // Nested map key parity (stageNames, statusNames, ticketStatuses, ngTplLabels, ngKindLabels)
    for (const nestedKey of ['stageNames', 'statusNames', 'ticketStatuses', 'ngTplLabels', 'ngKindLabels'] as const) {
      expect(Object.keys(I18N.zh[nestedKey]).sort()).toEqual(
        Object.keys(legacyI18n.zh[nestedKey] as Record<string, string>).sort(),
      );
      expect(Object.keys(I18N.en[nestedKey]).sort()).toEqual(
        Object.keys(legacyI18n.en[nestedKey] as Record<string, string>).sort(),
      );
    }
  });

  it('translates and interpolates cleanly', () => {
    expect(translateText('zh', 'obPassed')).toBe('已通过');
    expect(translateText('en', 'obPassed')).toBe('Passed');
    expect(interpolate('Stage {id} ({n})', { id: 's1', n: 3 })).toBe('Stage s1 (3)');
  });
});
