import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useTranslation } from '../i18n/useTranslation'
import {
  queryWithGeminiFallback,
  type QueryResponse,
} from '../services/queryEngine'
import { evaluateValidity, formatIsoToIndian } from '../services/validityChecker'
import type { DocumentRecord } from '../types'
import { AssistantPet, type CopyBurstTarget } from './AssistantPet'
import type { AppNotification } from './NotificationCenter'
import { StatusBadge } from './StatusBadge'

export interface AssistantHistoryEntry {
  question: string
  response: QueryResponse
}

interface AssistantPageProps {
  docs: DocumentRecord[]
  referenceDate: Date
  history: AssistantHistoryEntry[]
  onAddHistory: (entry: AssistantHistoryEntry) => void
  onClearHistory: () => void
  onGoToVault?: () => void
  onOpenVaultUpload?: () => void
  onNotify: (n: Omit<AppNotification, 'id' | 'timestamp'>) => void
}

interface SpeechRecognitionAlternativeLike {
  transcript: string
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike
  isFinal?: boolean
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>
}
interface SpeechRecognitionErrorEventLike {
  error?: string
}
interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: SpeechRecognitionEventLike) => void) | null
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechCtor = new () => SpeechRecognitionLike

function getSpeechRecognitionCtor(): SpeechCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechCtor
    webkitSpeechRecognition?: SpeechCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

const SAMPLE_PROMPT_KEYS = [
  'assistant.prompt_1',
  'assistant.prompt_2',
  'assistant.prompt_3',
  'assistant.prompt_4',
]

const VOICE_LANGS = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'mr-IN', label: 'Marathi (mr-IN)' },
  { code: 'hi-IN', label: 'Hindi (hi-IN)' },
]

export function AssistantPage({
  docs,
  referenceDate,
  history,
  onAddHistory,
  onClearHistory,
  onGoToVault,
  onOpenVaultUpload,
  onNotify,
}: AssistantPageProps) {
  const { lang, t } = useTranslation()
  const [query, setQuery] = useState('')
  const [voiceOverride, setVoiceOverride] = useState<string | null>(null)
  const voiceLang =
    voiceOverride ?? (lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN')
  const [listening, setListening] = useState(false)
  const [loading, setLoading] = useState(false)
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null)
  const [expandedIdx, setExpandedIdx] = useState<Record<number, boolean>>({})
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [askBurstNonce, setAskBurstNonce] = useState(0)
  const [copyBurst, setCopyBurst] = useState<CopyBurstTarget | null>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const inputFormRef = useRef<HTMLFormElement>(null)
  const askButtonRef = useRef<HTMLButtonElement>(null)
  const quickPromptsRef = useRef<HTMLDivElement>(null)

  const deadlineTips = useMemo(() => {
    const tips: string[] = []
    for (const d of docs) {
      const ev = evaluateValidity(d, referenceDate)
      if (ev.status === 'expiring_soon') {
        const expText = d.expiryDate ? formatIsoToIndian(d.expiryDate) : 'soon'
        tips.push(`${d.title} expires ${expText} — check Vault!`)
      } else if (ev.status === 'expired') {
        const expText = d.expiryDate ? formatIsoToIndian(d.expiryDate) : ''
        tips.push(
          `${d.title} expired${expText ? ` (${expText})` : ''} — upload renewed copy in Vault!`
        )
      }
    }
    return tips
  }, [docs, referenceDate])

  useEffect(() => {
    return () => {
      recRef.current?.stop()
      window.speechSynthesis?.cancel()
    }
  }, [])

  const speakText = (text: string, entryIdx: number | null = null) => {
    if (!('speechSynthesis' in window)) {
      onNotify({
        type: 'warning',
        title: 'Voice output unavailable',
        message: 'Text-to-speech is not supported in this browser.',
      })
      return
    }
    if (entryIdx !== null && speakingIdx === entryIdx) {
      window.speechSynthesis.cancel()
      setSpeakingIdx(null)
      return
    }

    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = voiceLang
    const voices = window.speechSynthesis.getVoices()
    const baseLang = voiceLang.split('-')[0]
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === voiceLang.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(baseLang.toLowerCase()))
    if (matchedVoice) utter.voice = matchedVoice

    utter.onend = () => setSpeakingIdx(null)
    utter.onerror = () => setSpeakingIdx(null)
    setSpeakingIdx(entryIdx)
    window.speechSynthesis.speak(utter)
  }

  const runQuery = async (text: string, fromVoice = false) => {
    const trimmed = text.trim()
    if (!trimmed) return
    setAskBurstNonce((n) => n + 1)
    setLoading(true)
    setQuery('')
    try {
      const recentTurns = history.slice(0, 4).map((h) => ({
        question: h.question,
        summary: h.response.summary,
        matchedDocTitles: Array.from(
          new Set(h.response.items.map((i) => i.docTitle))
        ),
      }))
      const res = await queryWithGeminiFallback(
        trimmed,
        docs,
        referenceDate,
        recentTurns
      )
      onAddHistory({ question: trimmed, response: res })
      if (fromVoice && res.summary) {
        speakText(res.summary, 0)
      }
      if (res.items.some((i) => i.blocked)) {
        onNotify({
          type: 'warning',
          title: 'Expired certificate referenced',
          message: res.summary,
        })
      }
    } catch (err) {
      onNotify({
        type: 'error',
        title: 'Assistant lookup error',
        message: err instanceof Error ? err.message : 'Query failed',
      })
    } finally {
      setLoading(false)
    }
  }

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop()
      setListening(false)
      return
    }

    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) {
      onNotify({
        type: 'warning',
        title: 'Voice input unavailable',
        message: 'Voice input is not supported in this browser. Type your query below.',
      })
      return
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      setSpeakingIdx(null)
    }

    const rec = new Ctor()
    rec.lang = voiceLang
    rec.interimResults = true
    rec.maxAlternatives = 1

    rec.onresult = (event) => {
      const result = event.results?.[event.results.length - 1]
      const transcript = result?.[0]?.transcript ?? ''
      if (!transcript) return
      if (result.isFinal === false) {
        setQuery(transcript)
      } else {
        setListening(false)
        void runQuery(transcript, true)
      }
    }
    rec.onerror = (event) => {
      setListening(false)
      const code = event?.error
      if (code === 'aborted') return
      const msg =
        code === 'not-allowed' || code === 'service-not-allowed'
          ? 'Microphone permission denied. Allow mic access in browser settings.'
          : code === 'no-speech'
          ? 'No speech detected. Try speaking clearly closer to the microphone.'
          : code === 'audio-capture'
          ? 'No microphone found on this device.'
          : 'Could not hear voice input. Check microphone permissions.'
      onNotify({
        type: 'warning',
        title: 'Microphone issue',
        message: msg,
      })
    }
    rec.onend = () => setListening(false)

    recRef.current = rec
    try {
      setListening(true)
      rec.start()
    } catch {
      setListening(false)
      onNotify({
        type: 'warning',
        title: 'Microphone busy',
        message: 'Could not start voice recognition. Try again.',
      })
    }
  }

  const copyValue = async (
    token: string,
    val: string,
    e?: React.MouseEvent<HTMLButtonElement>
  ) => {
    const rect = e?.currentTarget.getBoundingClientRect()
    try {
      await navigator.clipboard.writeText(val)
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = val
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
      } catch {
        onNotify({
          type: 'warning',
          title: 'Clipboard blocked',
          message: 'Copy the highlighted value manually.',
        })
        return
      }
    }
    setCopiedId(token)
    if (rect) {
      setCopyBurst((prev) => ({
        x: rect.left + rect.width / 2,
        y: rect.top,
        nonce: (prev?.nonce ?? 0) + 1,
      }))
    }
    setTimeout(() => setCopiedId(null), 1600)
  }

  return (
    <div ref={stageRef} className="flex flex-col gap-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-medium leading-tight tracking-tight">
            {t('assistant.title')}
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            {t('assistant.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <select
            value={voiceLang}
            onChange={(e) => setVoiceOverride(e.target.value)}
            className="h-8 px-2.5 py-0 leading-normal rounded-lg text-xs border"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
            aria-label={t('assistant.voice_lang')}
          >
            {VOICE_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="h-9 px-3 rounded-lg text-xs border transition-colors hover:bg-[var(--bg-raised)]"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-muted)',
              }}
            >
              {t('notif.clear_all')}
            </button>
          )}
        </div>
      </div>

      {/* Floating Screen-Roaming Assistant Pet (Assistant Page Only) */}
      {(() => {
        const latest = history[0]?.response
        let externalMood: 'auto' | 'listening' | 'thinking' | 'happy' | 'alert' = 'auto'
        let alertMessage: string | null = null

        if (listening) {
          externalMood = 'listening'
        } else if (loading) {
          externalMood = 'thinking'
        } else if (latest) {
          if (
            latest.missingTarget ||
            latest.items.some((i) => i.blocked) ||
            latest.items.length === 0
          ) {
            externalMood = 'alert'
            alertMessage = latest.summary
          } else {
            externalMood = 'happy'
          }
        }

        return (
          <AssistantPet
            externalMood={externalMood}
            alertMessage={alertMessage}
            isWatchingInput={query.trim().length > 0}
            isSpeaking={speakingIdx !== null}
            askBurstNonce={askBurstNonce}
            copyBurst={copyBurst}
            deadlineTips={deadlineTips}
            stageRef={stageRef}
            inputFormRef={inputFormRef}
            askButtonRef={askButtonRef}
            quickPromptsRef={quickPromptsRef}
            onGoToVault={onGoToVault}
            onShortcutUploadDoc={onOpenVaultUpload}
            onShortcutCheckExpired={() => void runQuery('any expired documents?')}
            onShortcutClearChat={onClearHistory}
          />
        )
      })()}

      {/* Input Bar */}
      <form
        ref={inputFormRef}
        onSubmit={(e) => {
          e.preventDefault()
          void runQuery(query)
        }}
        className="rounded-2xl border p-3 flex items-center gap-2"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <button
          type="button"
          onClick={toggleMic}
          className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0 border transition-colors"
          style={{
            backgroundColor: listening
              ? 'var(--expired-bg)'
              : 'var(--bg-raised)',
            borderColor: listening
              ? 'var(--expired)'
              : 'var(--border-hairline)',
            color: listening ? 'var(--expired)' : 'var(--text-primary)',
          }}
          aria-label={listening ? 'Stop listening' : 'Start voice query'}
          title={listening ? 'Stop listening' : 'Voice query'}
        >
          {listening ? (
            <MicOff size={16} strokeWidth={1.5} />
          ) : (
            <Mic size={16} strokeWidth={1.5} />
          )}
        </button>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('assistant.placeholder')}
          className="flex-1 h-9 px-2 bg-transparent text-sm focus:outline-none"
          style={{ color: 'var(--text-primary)' }}
        />

        <button
          ref={askButtonRef}
          type="submit"
          disabled={loading || !query.trim()}
          className="h-9 px-4 rounded-lg text-sm font-medium flex items-center gap-1.5 shrink-0 disabled:opacity-45"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-text)',
          }}
        >
          <Send size={15} strokeWidth={1.5} />
          {loading ? 'Thinking...' : t('assistant.ask')}
        </button>
      </form>

      {/* Quick Prompts */}
      <div ref={quickPromptsRef} className="flex flex-wrap gap-2">
        {SAMPLE_PROMPT_KEYS.map((key) => {
          const text = t(key)
          return (
            <button
              key={key}
              type="button"
              onClick={() => void runQuery(text)}
              className="px-3 py-1.5 rounded-lg text-xs border transition-colors hover:bg-[var(--bg-raised)] text-left"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              {text}
            </button>
          )
        })}
      </div>

      {/* Results Feed */}
      <div className="flex flex-col gap-4">
        {history.map((entry, idx) => (
          <div
            key={idx}
            className="rounded-2xl border p-5 flex flex-col gap-4"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {entry.question}
                  </span>
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full border"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {entry.response.source === 'gemini' ? 'AI Assistant' : 'Instant Vault'}
                  </span>
                </div>
                <p className="text-sm font-medium mt-1">
                  {entry.response.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => speakText(entry.response.summary, idx)}
                className="p-2 rounded-lg border shrink-0 hover:bg-[var(--bg-raised)]"
                style={{
                  borderColor:
                    speakingIdx === idx
                      ? 'var(--accent)'
                      : 'var(--border-hairline)',
                  color:
                    speakingIdx === idx
                      ? 'var(--accent)'
                      : 'var(--text-secondary)',
                }}
                title={
                  speakingIdx === idx
                    ? 'Stop speaking'
                    : t('assistant.read_aloud')
                }
                aria-label={
                  speakingIdx === idx
                    ? 'Stop speaking'
                    : t('assistant.read_aloud')
                }
              >
                {speakingIdx === idx ? (
                  <VolumeX size={16} strokeWidth={1.5} />
                ) : (
                  <Volume2 size={16} strokeWidth={1.5} />
                )}
              </button>
            </div>

            {/* Highlighted Direct Answer(s) */}
            {entry.response.items.length > 0 && (
              <div className="flex flex-col gap-2">
                {entry.response.items.map((item, itemIdx) => {
                  const token = `${idx}-hi-${itemIdx}`
                  const isCopied = copiedId === token
                  return (
                    <div
                      key={token}
                      className="rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      style={{
                        backgroundColor: item.blocked
                          ? 'var(--expired-bg)'
                          : 'var(--bg-raised)',
                        borderColor: item.blocked
                          ? 'color-mix(in srgb, var(--expired) 45%, transparent)'
                          : 'var(--accent)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-xs font-medium"
                            style={{ color: 'var(--accent)' }}
                          >
                            {item.fieldLabel}
                          </span>
                          <span
                            className="text-xs"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            • {item.docTitle}
                          </span>
                          <StatusBadge status={item.validity.status} />
                        </div>
                        <div className="text-base font-medium font-mono-tabular mt-1 break-all">
                          {item.value}
                        </div>
                      </div>

                      {item.blocked ? (
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0"
                          style={{ color: 'var(--expired)' }}
                        >
                          <AlertTriangle size={14} strokeWidth={1.5} />
                          {t('assistant.copy_blocked')}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => void copyValue(token, item.value, e)}
                          className="h-9 px-3.5 rounded-lg text-xs font-medium flex items-center gap-1.5 shrink-0 transition-colors"
                          style={{
                            backgroundColor: isCopied
                              ? 'var(--valid-bg)'
                              : 'var(--accent)',
                            color: isCopied
                              ? 'var(--valid)'
                              : 'var(--accent-text)',
                          }}
                        >
                          {isCopied ? (
                            <>
                              <Check size={14} strokeWidth={1.5} />
                              {t('assistant.copied')}
                            </>
                          ) : (
                            <>
                              <Copy size={14} strokeWidth={1.5} />
                              {t('assistant.copy')}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* All Remaining Document Details (collapsed by default so only the proper answer shows) */}
            {entry.response.detailItems && entry.response.detailItems.length > 0 && (
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))
                  }
                  className="self-start inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {expandedIdx[idx] ? (
                    <>
                      <ChevronUp size={14} strokeWidth={1.75} />
                      Hide all document details ({entry.response.detailItems.length})
                    </>
                  ) : (
                    <>
                      <ChevronDown size={14} strokeWidth={1.75} />
                      Show all document details ({entry.response.detailItems.length})
                    </>
                  )}
                </button>

                {expandedIdx[idx] && (
                  <div
                    className="rounded-xl border divide-y"
                    style={{
                      backgroundColor: 'var(--bg-page)',
                      borderColor: 'var(--border-hairline)',
                    }}
                  >
                    {entry.response.detailItems.map((item, itemIdx) => {
                      const token = `${idx}-det-${itemIdx}`
                      const isCopied = copiedId === token
                      return (
                        <div
                          key={token}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                          style={{ borderColor: 'var(--border-hairline)' }}
                        >
                          <div className="min-w-0">
                            <span style={{ color: 'var(--text-muted)' }}>
                              {item.fieldLabel}
                            </span>
                            <div className="tabular-nums text-sm mt-0.5 break-all">
                              {item.value}
                            </div>
                          </div>

                          {item.blocked ? (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] shrink-0"
                              style={{ color: 'var(--expired)' }}
                            >
                              <AlertTriangle size={13} strokeWidth={1.5} />
                              Blocked
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => void copyValue(token, item.value, e)}
                              className="h-8 px-2.5 rounded-lg text-xs border flex items-center gap-1.5 shrink-0 transition-colors hover:bg-[var(--bg-raised)]"
                              style={{
                                borderColor: 'var(--border-hairline)',
                                color: isCopied
                                  ? 'var(--valid)'
                                  : 'var(--text-secondary)',
                              }}
                            >
                              {isCopied ? (
                                <>
                                  <Check size={13} strokeWidth={1.5} />
                                  {t('assistant.copied')}
                                </>
                              ) : (
                                <>
                                  <Copy size={13} strokeWidth={1.5} />
                                  {t('assistant.copy')}
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
