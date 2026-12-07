import { useState, useCallback, type ReactNode } from 'react'
import { I18nContext } from './useTranslation'
import translations, { type Lang } from './translations'

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('formsarthi_lang')
    if (saved === 'mr' || saved === 'hi') return saved
    return 'en'
  })

  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    localStorage.setItem('formsarthi_lang', l)
    document.documentElement.lang = l === 'en' ? 'en' : l === 'mr' ? 'mr' : 'hi'
  }, [])

  const t = useCallback(
    (key: string): string => {
      const entry = translations[key]
      if (!entry) return key
      return entry[lang] ?? entry.en ?? key
    },
    [lang]
  )

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  )
}
