import { createContext, useContext } from 'react'
import type { Lang } from './translations'

export interface I18nContextValue {
  lang: Lang
  setLang: (l: Lang) => void
  t: (key: string) => string
}

export const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (key: string) => key,
})

export function useTranslation() {
  return useContext(I18nContext)
}
