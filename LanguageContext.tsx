import React, { createContext, useContext } from 'react';
import { getTranslations, type Translations } from './i18n';

const LanguageContext = createContext<Translations>(getTranslations('sk'));

export function LanguageProvider({ lang, children }: { lang: string; children: React.ReactNode }) {
  return (
    <LanguageContext.Provider value={getTranslations(lang)}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useT(): Translations {
  return useContext(LanguageContext);
}
