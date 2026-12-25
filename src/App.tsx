import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clearAllData, exportData, importData } from './data/repository'
import { useData } from './data/useData'
import { Button, Choice, Refresh, Sheet, Toast } from './components/ui'
import { SyncSheet } from './components/SyncSheet'
import { OrderDetailSheet } from './components/OrderDetailSheet'
import { OrderIssueSheet } from './components/OrderIssueSheet'
import { PaymentProofSheet } from './components/PaymentProofSheet'
import { readProofImage } from './domain/photo'
import type { Order } from './domain/types'
import { Inventory } from './screens/Inventory'
import { Settings } from './screens/Settings'
import { ToShip } from './screens/ToShip'
import { syncNow } from './sync/client'
import { SYNC_ENABLED } from './sync/config'
import { isOpenOrder } from './domain/orders'

type Tab = 'inventory' | 'to-ship' | 'settings'
const readTab = (): Tab => {
  const hash = location.hash.slice(1)
  return hash === 'settings' ? 'settings' : hash === 'to-ship' ? 'to-ship' : 'inventory'
}
type Panel = 'sync' | 'backup' | 'clear' | null

export default function App() {
  const [tab, setTab] = useState<Tab>(readTab)
  const [toast, setToast] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')
  const [confirmClear, setConfirmClear] = useState(false)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [error, setError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null)
  const [issueId, setIssueId] = useState<string | null>(null)
  const [paying, setPaying] = useState<Order | null>(null)
  const [pickedProof, setPickedProof] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadTargetRef = useRef<Order | null>(null)
  const data = useData()
  const openOrders = data ? data.orders.filter(isOpenOrder).length : 0
  const tabs: { value: Tab; label: string; badge?: number }[] = [
    { value: 'inventory', label: 'Inventory' },
    { value: 'to-ship', label: 'To ship', badge: openOrders },
    { value: 'settings', label: 'Settings' },
  ]
  const dataSignature = useMemo(() => {
    if (!data) return ''
    return data.products.map(p => `${p.id}:${p.updatedAt}`).sort().join(',')
  }, [data])
  const lastSignature = useRef('')

  async function resync() {
    if (syncing) return
    setSyncing(true)
    try { await syncNow() } catch {} finally { setSyncing(false) }
  }

  useEffect(() => {
    if (!SYNC_ENABLED) return
    void syncNow().catch(() => {})
    const onVisible = () => { if (document.visibilityState === 'visible') void syncNow().catch(() => {}) }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  useEffect(() => {
    if (!SYNC_ENABLED || !dataSignature || syncing || dataSignature === lastSignature.current) return
    lastSignature.current = dataSignature
    setSyncing(true)
    void syncNow().then(() => setSyncing(false)).catch(() => setSyncing(false))
  }, [dataSignature])

  useEffect(() => {
    const onHash = () => {
      setTab(readTab())
      setPanel(null)
      setError('')
      setConfirmClear(false)
    }
    addEventListener('hashchange', onHash)
    return () => removeEventListener('hashchange', onHash)
  }, [])
  const notify = useCallback((m: string) => { setToast(m); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setToast(null), 3500) }, [])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const detailOrder = data && detailId ? data.orders.find(o => o.id === detailId) ?? null : null
  const issueOrder = data && issueId ? data.orders.find(o => o.id === issueId) ?? null : null

  function openOrderFromInventory(id: string) {
    setDetailId(null)
    setFocusOrderId(id)
    if (readTab() !== 'to-ship') location.hash = '#to-ship'
  }

  function triggerUpload(order: Order) {
    setDetailId(null)
    setIssueId(null)
    setPaying(null)
    uploadTargetRef.current = order
    fileInputRef.current?.click()
  }

  async function onProofPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const target = uploadTargetRef.current
    e.target.value = ''
    if (!file || !target) return
    try {
      setPickedProof(await readProofImage(file))
      setPaying(target)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load image.')
    }
  }

  function closeAll() { setPanel(null); setError(''); setConfirmClear(false); setPendingFile(null); setConfirmReplace(false) }
  function openPanel(next: Exclude<Panel, null>) { setError(''); setConfirmClear(false); setPendingFile(null); setConfirmReplace(false); setPanel(next) }

  async function doExport() {
    const backup = await exportData()
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = `stockroom-${new Date().toISOString().slice(0, 10)}.json`; a.click()
    URL.revokeObjectURL(url); notify('Backup exported…')
  }
  async function doRestore() {
    if (!pendingFile) return
    if (mode === 'replace' && !confirmReplace) { setConfirmReplace(true); return }
    setError('')
    try { await importData(JSON.parse(await pendingFile.text()), mode); notify('Backup restored…'); closeAll() }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not restore backup.') }
  }
  async function doClear() {
    if (!confirmClear) { setConfirmClear(true); return }
    setError('')
    try { await clearAllData(); notify('Data cleared…'); closeAll() }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not clear data.') }
  }

  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <main id="main" className="app" tabIndex={-1}>
      <header className="app-bar">
        <span className="app-brand" translate="no">Stockroom</span>
        <nav className="nav" aria-label="Primary">
          {tabs.map(t => <a key={t.value} href={`#${t.value}`} aria-current={tab === t.value ? 'page' : undefined}>
            {t.label}
            {!!t.badge && <span className="nav-badge" aria-label={`${t.badge} open`}>{t.badge}</span>}
          </a>)}
        </nav>
        {SYNC_ENABLED && <div className="sync-control">
          <Button variant="text" onClick={resync} disabled={syncing} aria-label={syncing ? 'Syncing…' : 'Resync'} aria-busy={syncing}><Refresh spinning={syncing} /></Button>
          <span className="sync-status" aria-live="polite">{syncing ? 'syncing…' : data?.sync ? (data.sync.lastSyncAt ? 'synced' : 'not synced') : 'sync off'}</span>
        </div>}
      </header>
      {tab === 'inventory' && <Inventory notify={notify} onOpenOrder={openOrderFromInventory} />}
      {tab === 'to-ship' && <ToShip notify={notify} onOpenOrder={id => setDetailId(id)} onUploadProof={triggerUpload} onResolveOrder={order => setIssueId(order.id)} focusOrderId={focusOrderId} />}
      {tab === 'settings' && <Settings notify={notify} onSync={() => openPanel('sync')} onBackup={() => openPanel('backup')} onClear={() => openPanel('clear')} />}
    </main>
    <input
      ref={fileInputRef}
      className="sr-only"
      type="file"
      accept="image/*"
      tabIndex={-1}
      aria-label="Payment proof upload"
      onChange={e => void onProofPicked(e)}
    />
    <OrderDetailSheet
      order={detailOrder}
      products={data?.products ?? []}
      onClose={() => setDetailId(null)}
      notify={notify}
      onUploadProof={triggerUpload}
      onResolve={order => { setDetailId(null); setIssueId(order.id) }}
    />
    <PaymentProofSheet
      order={paying}
      proof={pickedProof}
      onClose={() => setPaying(null)}
      notify={notify}
      onRetake={() => { if (paying) triggerUpload(paying) }}
    />
    <OrderIssueSheet
      order={issueOrder}
      products={data?.products ?? []}
      onClose={() => setIssueId(null)}
      notify={notify}
    />
    <Toast message={toast} />
    {SYNC_ENABLED && <SyncSheet open={panel === 'sync'} onClose={closeAll} notify={notify} syncing={syncing} />}
    <Sheet open={panel === 'backup'} onClose={closeAll} title="Backup & restore">
      <div className="form">
        <p className="settings-lead">Export a copy, or restore from a file.</p>
        <div className="settings-block">
          <div className="settings-actions"><Button variant="text" onClick={doExport}>Export backup</Button></div>
          <Choice label="Restore mode" value={mode} options={[{ value: 'merge', label: 'Merge' }, { value: 'replace', label: 'Replace' }]} onChange={v => { setMode(v); setConfirmReplace(false) }} />
          <p className="caption">{mode === 'merge' ? 'Merge adds products and orders.' : 'Replace clears products and orders first.'}</p>
          <div className="field"><label htmlFor="backup-file">Backup file (.json)</label><input id="backup-file" className="control" type="file" accept="application/json,.json" onChange={e => { setPendingFile(e.target.files?.[0] ?? null); setConfirmReplace(false); setError('') }} /></div>
          <div className="settings-actions"><Button onClick={doRestore} disabled={!pendingFile}>{confirmReplace ? 'Confirm replace' : 'Restore backup'}</Button></div>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </div>
    </Sheet>
    <Sheet open={panel === 'clear'} onClose={closeAll} title="Clear data">
      <div className="form">
        <p className="settings-lead">This permanently deletes all products and orders. Cannot be undone.</p>
        <div className="settings-block">
          <div className="settings-actions"><Button variant="text" onClick={doClear}>{confirmClear ? 'Confirm clear data' : 'Clear data'}</Button></div>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </div>
    </Sheet>
  </>
}
