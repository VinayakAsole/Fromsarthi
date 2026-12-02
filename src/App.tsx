import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import type { AssistantHistoryEntry } from './components/AssistantPage'
import { AuthGate } from './components/AuthGate'
import {
  NotificationCenter,
  type AppNotification,
} from './components/NotificationCenter'
import { Onboarding } from './components/Onboarding'
import { SettingsModal } from './components/SettingsModal'
import { Sidebar, type NavTab } from './components/Sidebar'
import { SplashScreen } from './components/SplashScreen'
import { db } from './db/database'
import {
  buildRowFromSync,
  clearCloudVault,
  clearRememberedProfile,
  deleteCloudVaultDoc,
  fetchCloudVaultSync,
  getCurrentSessionUser,
  getRememberedProfile,
  logoutSession,
  pushCloudVaultRows,
  saveRememberedProfile,
  type AuthUser,
} from './services/authClient'
import { evaluateValidity } from './services/validityChecker'
import {
  decryptDocumentRecord,
  encryptDocumentRecord,
  parseAndVerifyEncryptedBackup,
  serializeEncryptedBackup,
} from './services/vaultCrypto'
import type { DocumentRecord } from './types'
import { triggerBlobDownload } from './utils/download'

const VaultPage = lazy(() =>
  import('./components/VaultPage').then((m) => ({ default: m.VaultPage }))
)
const ResizerPage = lazy(() =>
  import('./components/ResizerPage').then((m) => ({ default: m.ResizerPage }))
)
const ConverterPage = lazy(() =>
  import('./components/ConverterPage').then((m) => ({
    default: m.ConverterPage,
  }))
)
const AssistantPage = lazy(() =>
  import('./components/AssistantPage').then((m) => ({
    default: m.AssistantPage,
  }))
)

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function TabLoadingFallback() {
  return (
    <div
      className="rounded-[20px] border p-8 text-sm"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-hairline)',
        color: 'var(--text-muted)',
      }}
    >
      Loading view...
    </div>
  )
}

export function App() {
  const [showSplash, setShowSplash] = useState(true)
  const [showOnboarding, setShowOnboarding] = useState(
    () => localStorage.getItem('formsarthi_onboarded') !== '1'
  )

  const [authChecked, setAuthChecked] = useState(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null)
  const [docs, setDocs] = useState<DocumentRecord[]>([])

  const [activeTab, setActiveTab] = useState<NavTab>('vault')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [topBarHidden, setTopBarHidden] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [lockConfirmOpen, setLockConfirmOpen] = useState(false)
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('formsarthi_theme_v2')
    return saved === 'dark' ? 'dark' : 'light'
  })

  const [resizerDocId, setResizerDocId] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'offline'
  >('idle')
  const [assistantHistory, setAssistantHistory] = useState<
    AssistantHistoryEntry[]
  >([])

  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [toasts, setToasts] = useState<AppNotification[]>([])

  const notify = useCallback(
    (payload: Omit<AppNotification, 'id' | 'timestamp'>) => {
      const item: AppNotification = {
        ...payload,
        id: crypto.randomUUID(),
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      }
      setNotifications((prev) => [item, ...prev].slice(0, 20))
      setToasts((prev) => [item, ...prev].slice(0, 3))
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== item.id))
      }, 4500)
    },
    []
  )

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('formsarthi_theme_v2', theme)
  }, [theme])

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  useEffect(() => {
    let active = true
    getCurrentSessionUser()
      .then((u) => {
        if (!active) return
        setUser(u ?? getRememberedProfile())
      })
      .catch(() => {
        // Offline or backend waking up — keep remembered profile so user is not logged out
        if (active) setUser(getRememberedProfile())
      })
      .finally(() => {
        if (active) setAuthChecked(true)
      })
    return () => {
      active = false
    }
  }, [])

  const syncEncryptedVault = useCallback(async () => {
    if (!user || !vaultKey) return
    setSyncStatus('syncing')
    const localRows = await db.encryptedDocuments
      .where('ownerId')
      .equals(user.id)
      .toArray()
    const localById = new Map(localRows.map((r) => [r.id, r]))

    try {
      const remote = await fetchCloudVaultSync()
      const deletedMap = new Map(remote.deletedIds.map((d) => [d.id, d.updatedAt]))
      const remoteById = new Map(remote.docs.map((d) => [d.id, d]))

      // Apply remote deletions if newer than local copy
      for (const [docId, delAt] of deletedMap) {
        const localRow = localById.get(docId)
        if (localRow && delAt >= localRow.updatedAt) {
          await db.encryptedDocuments
            .where('id')
            .equals(docId)
            .and((r) => r.ownerId === user.id)
            .delete()
          localById.delete(docId)
        }
      }

      // Pull newer remote encrypted blobs and verify decryptability with MVK
      for (const item of remote.docs) {
        const localRow = localById.get(item.id)
        if (!localRow || item.updatedAt > localRow.updatedAt) {
          const row = buildRowFromSync(item, user.id)
          try {
            await decryptDocumentRecord(row, vaultKey)
            await db.encryptedDocuments.put(row)
            localById.set(item.id, row)
          } catch {
            // Ignore remote records not decryptable by this user's MVK
          }
        }
      }

      // Push local rows missing remotely or newer than remote
      const toPush = Array.from(localById.values()).filter((row) => {
        const remoteItem = remoteById.get(row.id)
        const delAt = deletedMap.get(row.id)
        if (delAt && delAt >= row.updatedAt) return false
        return !remoteItem || row.updatedAt > remoteItem.updatedAt
      })
      if (toPush.length > 0) {
        await pushCloudVaultRows(toPush)
      }
      setSyncStatus('synced')
    } catch {
      setSyncStatus('offline')
    }

    const finalRows = Array.from(localById.values())
    const decrypted: DocumentRecord[] = []
    for (const row of finalRows) {
      try {
        decrypted.push(await decryptDocumentRecord(row, vaultKey))
      } catch {
        // Skip corrupt/foreign rows
      }
    }
    setDocs(decrypted)
  }, [user, vaultKey])

  // Decrypt ONLY this user's records into RAM once vaultKey is unlocked, then sync cloud blobs
  useEffect(() => {
    if (!user || !vaultKey) return
    let cancelled = false

    db.encryptedDocuments
      .where('ownerId')
      .equals(user.id)
      .toArray()
      .then(async (rows) => {
        const decrypted: DocumentRecord[] = []
        for (const row of rows) {
          try {
            decrypted.push(await decryptDocumentRecord(row, vaultKey))
          } catch {
            // Skip records that cannot be decrypted by this key
          }
        }
        if (!cancelled) {
          setDocs(decrypted)
          void syncEncryptedVault()
        }
      })

    return () => {
      cancelled = true
    }
  }, [user, vaultKey, syncEncryptedVault])

  const saveEncryptedDoc = useCallback(
    async (doc: DocumentRecord) => {
      if (!user || !vaultKey) throw new Error('Vault is locked')
      const encryptedRow = await encryptDocumentRecord(doc, user.id, vaultKey)
      await db.encryptedDocuments.put(encryptedRow)
      setDocs((prev) => {
        const idx = prev.findIndex((d) => d.id === doc.id)
        if (idx >= 0) {
          const next = [...prev]
          next[idx] = doc
          return next
        }
        return [...prev, doc]
      })
      void pushCloudVaultRows([encryptedRow])
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('offline'))
    },
    [user, vaultKey]
  )

  const saveManyEncryptedDocs = useCallback(
    async (batch: DocumentRecord[]) => {
      if (!user || !vaultKey) throw new Error('Vault is locked')
      const rows = await Promise.all(
        batch.map((d) => encryptDocumentRecord(d, user.id, vaultKey))
      )
      await db.encryptedDocuments.bulkPut(rows)
      setDocs((prev) => {
        const map = new Map(prev.map((d) => [d.id, d]))
        for (const d of batch) map.set(d.id, d)
        return Array.from(map.values())
      })
      void pushCloudVaultRows(rows)
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('offline'))
    },
    [user, vaultKey]
  )

  const deleteEncryptedDoc = useCallback(
    async (docId: string) => {
      if (!user) return
      await db.encryptedDocuments
        .where('id')
        .equals(docId)
        .and((r) => r.ownerId === user.id)
        .delete()
      setDocs((prev) => prev.filter((d) => d.id !== docId))
      void deleteCloudVaultDoc(docId)
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('offline'))
    },
    [user]
  )

  const clearEncryptedVault = useCallback(async () => {
    if (!user) return
    await db.encryptedDocuments.where('ownerId').equals(user.id).delete()
    setDocs([])
    void clearCloudVault()
      .then(() => setSyncStatus('synced'))
      .catch(() => setSyncStatus('offline'))
  }, [user])

  const exportEncryptedBackup = useCallback(async () => {
    if (!user) throw new Error('Not signed in')
    const rows = await db.encryptedDocuments
      .where('ownerId')
      .equals(user.id)
      .toArray()
    if (rows.length === 0) {
      throw new Error('Your Vault has no documents to back up.')
    }
    const json = serializeEncryptedBackup(rows, user.username)
    const blob = new Blob([json], { type: 'application/json' })
    triggerBlobDownload(
      blob,
      `formsarthi_${user.username}_${new Date().toISOString().slice(0, 10)}.fsbackup`
    )
  }, [user])

  const importEncryptedBackup = useCallback(
    async (file: File) => {
      if (!user || !vaultKey) throw new Error('Vault is locked')
      const text = await file.text()
      const { rows, docs: restoredDocs } = await parseAndVerifyEncryptedBackup(
        text,
        user.id,
        vaultKey
      )
      await db.encryptedDocuments.bulkPut(rows)
      setDocs((prev) => {
        const map = new Map(prev.map((d) => [d.id, d]))
        for (const d of restoredDocs) map.set(d.id, d)
        return Array.from(map.values())
      })
      void pushCloudVaultRows(rows)
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('offline'))
    },
    [user, vaultKey]
  )

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null)
    }
  }, [installPrompt])

  const lockVault = useCallback(() => {
    setVaultKey(null)
    setDocs([])
    setAssistantHistory([])
    setResizerDocId(null)
    setNotifications([])
    setToasts([])
  }, [])

  // Auto-lock decrypted Vault RAM after 15 minutes of inactivity
  useEffect(() => {
    if (!user || !vaultKey) return
    const IDLE_LOCK_MS = 15 * 60 * 1000
    let lastActive = Date.now()
    let timer = window.setTimeout(lockVault, IDLE_LOCK_MS)

    const resetIdleTimer = () => {
      lastActive = Date.now()
      window.clearTimeout(timer)
      timer = window.setTimeout(lockVault, IDLE_LOCK_MS)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastActive >= IDLE_LOCK_MS) {
        lockVault()
      }
    }

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart']
    for (const ev of events) {
      window.addEventListener(ev, resetIdleTimer, { passive: true })
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      window.clearTimeout(timer)
      for (const ev of events) {
        window.removeEventListener(ev, resetIdleTimer)
      }
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [user, vaultKey, lockVault])

  const handleLogout = useCallback(async () => {
    clearRememberedProfile()
    setUser(null)
    setVaultKey(null)
    setDocs([])
    setAssistantHistory([])
    setResizerDocId(null)
    setNotifications([])
    setToasts([])
    await logoutSession()
  }, [])

  const handleAccountDeleted = useCallback(async () => {
    if (user) {
      await db.encryptedDocuments.where('ownerId').equals(user.id).delete()
    }
    clearRememberedProfile()
    setUser(null)
    setVaultKey(null)
    setDocs([])
    setAssistantHistory([])
    setResizerDocId(null)
    setNotifications([])
    setToasts([])
    setSyncStatus('idle')
  }, [user])

  const [referenceDate] = useState(() => new Date())

  const docAlertCount = docs.filter(
    (d) => evaluateValidity(d, referenceDate).status !== 'valid'
  ).length
  const totalNotificationCount = docAlertCount + notifications.length

  return (
    <>
      {showSplash && (
        <SplashScreen onFinished={() => setShowSplash(false)} />
      )}

      {!showSplash && showOnboarding && (
        <Onboarding
          onComplete={() => {
            localStorage.setItem('formsarthi_onboarded', '1')
            setShowOnboarding(false)
          }}
        />
      )}

      {!showSplash && !showOnboarding && authChecked && (!user || !vaultKey) && (
        <AuthGate
          key={user ? `locked-${user.id}` : 'logged-out'}
          lockedUser={user}
          onAuthenticated={({ user: authedUser, vaultKey: key }) => {
            saveRememberedProfile(authedUser)
            setUser(authedUser)
            setVaultKey(key)
          }}
          onLoggedOut={() => {
            clearRememberedProfile()
            setUser(null)
            setVaultKey(null)
            setDocs([])
          }}
        />
      )}

      {user && vaultKey && (
        <div className="min-h-screen flex">
          <Sidebar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
            topBarHidden={topBarHidden}
            onToggleTopBar={() => setTopBarHidden((h) => !h)}
            notificationCount={totalNotificationCount}
            onOpenNotifications={() => setNotifOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenTutorial={() => setShowOnboarding(true)}
            onLockVault={() => setLockConfirmOpen(true)}
            canInstallPwa={Boolean(installPrompt)}
            onInstallPwa={() => void handleInstallPwa()}
            username={user.username}
          />

          <main
            className={`flex-1 min-w-0 pb-20 md:pt-8 md:pb-10 px-4 sm:px-6 lg:px-8 transition-[padding] duration-200 ${
              topBarHidden ? 'pt-12' : 'pt-16'
            }`}
          >
            <div className="max-w-[1440px] mx-auto">
              <Suspense fallback={<TabLoadingFallback />}>
                {activeTab === 'vault' && (
                  <VaultPage
                    docs={docs}
                    referenceDate={referenceDate}
                    onNotify={notify}
                    onSaveDoc={saveEncryptedDoc}
                    onSaveManyDocs={saveManyEncryptedDocs}
                    onDeleteDoc={deleteEncryptedDoc}
                    onOpenInResizer={(id) => {
                      setResizerDocId(id)
                      setActiveTab('resizer')
                    }}
                  />
                )}

                {activeTab === 'resizer' && (
                  <ResizerPage
                    docs={docs}
                    selectedDocId={resizerDocId}
                    onSelectDocId={setResizerDocId}
                    referenceDate={referenceDate}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'convert' && (
                  <ConverterPage
                    docs={docs}
                    referenceDate={referenceDate}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'assistant' && (
                  <AssistantPage
                    docs={docs}
                    referenceDate={referenceDate}
                    history={assistantHistory}
                    onAddHistory={(entry) =>
                      setAssistantHistory((prev) => [entry, ...prev])
                    }
                    onClearHistory={() => setAssistantHistory([])}
                    onNotify={notify}
                  />
                )}
              </Suspense>
            </div>
          </main>

          <NotificationCenter
            open={notifOpen}
            onClose={() => setNotifOpen(false)}
            docs={docs}
            referenceDate={referenceDate}
            notifications={notifications}
            toasts={toasts}
            onDismissToast={(id) =>
              setToasts((prev) => prev.filter((t) => t.id !== id))
            }
            onDismissNotification={(id) =>
              setNotifications((prev) => prev.filter((n) => n.id !== id))
            }
            onClearNotifications={() => setNotifications([])}
            onGoToVault={() => setActiveTab('vault')}
          />

          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            theme={theme}
            onToggleTheme={setTheme}
            user={user}
            vaultKey={vaultKey}
            onUpdateUser={(updatedUser) => {
              saveRememberedProfile(updatedUser)
              setUser(updatedUser)
            }}
            onLockVault={() => setLockConfirmOpen(true)}
            onLogout={handleLogout}
            onAccountDeleted={handleAccountDeleted}
            onSyncNow={syncEncryptedVault}
            syncStatus={syncStatus}
            onExportBackup={exportEncryptedBackup}
            onImportBackup={importEncryptedBackup}
            onClearVault={clearEncryptedVault}
          />

          {lockConfirmOpen && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
              <div
                className="w-full max-w-sm rounded-2xl border p-5 flex flex-col gap-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div>
                  <h2 className="text-base font-medium">Lock Vault now?</h2>
                  <p
                    className="text-xs mt-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Your unlocked documents will be cleared from memory. You can
                    unlock again using your biometric passkey or password.
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setLockConfirmOpen(false)}
                    className="h-9 px-4 rounded-full text-xs border hover:bg-[var(--bg-raised)]"
                    style={{
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLockConfirmOpen(false)
                      lockVault()
                    }}
                    className="h-9 px-4 rounded-full text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-text)',
                    }}
                  >
                    Lock Vault
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}

export default App
