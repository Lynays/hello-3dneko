import { useCallback } from 'react';
import { useUiStore } from '../stores/uiStore';
import { I18N, interpolate, translate, translateText, type I18nDict, type I18nKey } from './dict';

export function useI18n() {
  const lang = useUiStore((s) => s.lang);
  const dict: I18nDict = I18N[lang] || I18N.zh;

  const t = useCallback(
    (key: I18nKey, vars?: Record<string, string | number>): string => {
      const raw = translateText(lang, key);
      return vars ? interpolate(raw, vars) : raw;
    },
    [lang],
  );

  const tMap = useCallback(
    (key: 'stageNames' | 'statusNames' | 'ticketStatuses' | 'ngTplLabels' | 'ngKindLabels'): Record<string, string> => {
      const val = translate(lang, key);
      return typeof val === 'object' && val !== null ? (val as Record<string, string>) : {};
    },
    [lang],
  );

  return { lang, dict, t, tMap };
}
