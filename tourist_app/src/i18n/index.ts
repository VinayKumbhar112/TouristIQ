import { en, type TranslationDict } from './en';
import { mr } from './mr';
import { hi } from './hi';
import type { SupportedLanguage } from '../types/models';
import { useAppStore } from '../store/useAppStore';

const DICTS: Record<SupportedLanguage, TranslationDict> = {
  en,
  mr,
  hi,
};

export function getTranslations(lang: SupportedLanguage): TranslationDict {
  return DICTS[lang] ?? en;
}

export function useTranslation() {
  const language = useAppStore((s) => s.language);
  return {
    language,
    t: getTranslations(language),
  };
}
