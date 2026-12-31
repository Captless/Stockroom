import { useCallback, useEffect, useState } from 'react'
import { getSyncConfig } from '../data/repository'
import { formatDateTime } from '../domain/money'
import type { SyncDevice } from '../domain/types'
import { createSyncCode, attemptSync, disconnectSync, joinSync } from '../sync/client'
import { withFeedback } from '../lib/feedback'
import { Button, Input, Refresh, Sheet } from './ui'

type Busy = 'create' | 'join' | 'sync' | 'disconnect' | 'copy' | null
type Config = { code: string; deviceId: string; deviceCount?: number; lastSyncAt?: number; devices?: SyncDevice[] }

export function SyncSheet({ open, onClose, notify, syncing }: { open: boolean; onClose: () => void; notify: (message: string) => void; syncing: boolean }) {
  const [config, setConfig] = useState<Config | null>(null)
  const [entered, setEntered] = useState('')
  const [busy, setBusy] = useState<Busy>(null)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => { setConfig(await getSyncConfig() ?? null) }, [])
  useEffect(() => {
    if (!open) return
    setEntered(''); setBusy(null); setConfirm(false); setError('')
    void (async () => {
      await load()
      // Refresh the connected-device list from the room on open.
      try { await attemptSync() } catch { /* Keep last known state if offline. */ }
      await load()
    })()
  }, [open, load])

  async function run(action: Exclude<Busy, null>, work: () => Promise<void>) {
    setBusy(action); setError('')
    try { await withFeedback(work); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Sync failed…') }
    finally { setBusy(null) }
  }

  const doCreate = () => run('create', async () => {
    await createSyncCode()
    const result = await attemptSync()
    const suffix = result && result.deviceCount === 1 ? '' : 's'
    notify(result ? `Sync code created · ${result.deviceCount} device${suffix}…` : 'Sync code created…')
  })

  const doJoin = () => run('join', async () => {
    await joinSync(entered)
    const result = await attemptSync()
    const suffix = result && result.deviceCount === 1 ? '' : 's'
    notify(result ? `Synced ${result.deviceCount} device${suffix}…` : 'Sync code connected…')
  })

  const doSync = () => run('sync', async () => {
    const result = await attemptSync()
    const suffix = result && result.deviceCount === 1 ? '' : 's'
    notify(result ? `Synced ${result.deviceCount} device${suffix}…` : 'Sync is not set up…')
  })

  const doCopy = () => run('copy', async () => {
    if (!config) return
    await navigator.clipboard.writeText(config.code)
    notify('Sync code copied…')
  })

  const doDisconnect = () => {
    if (!confirm) { setConfirm(true); return }
    return run('disconnect', async () => {
      await disconnectSync()
      setConfirm(false)
      notify('Sync disconnected…')
    })
  }

  const isSyncing = syncing || busy === 'sync'
  const syncStatus = isSyncing ? 'syncing…' : config ? (config.lastSyncAt ? 'synced' : 'not synced') : 'sync off'

  return <Sheet open={open} onClose={onClose} title="Device sync">
    <div className="form">
      {!config ? (
        <>
          <p className="settings-lead">Sync across devices. Data is encrypted before it leaves this device.</p>
          <div className="settings-block">
            <div className="settings-actions"><Button loading={busy === 'create'} onClick={doCreate}>Create sync code</Button></div>
          </div>
          <p className="caption">or</p>
          <div className="settings-block">
            <Input id="sync-code" label="Sync code" value={entered} onChange={e => setEntered(e.target.value.toUpperCase())} placeholder="XXXX" autoCapitalize="characters" autoCorrect="off" spellCheck={false} style={{ textTransform: 'uppercase' }} />
            <div className="settings-actions"><Button loading={busy === 'join'} onClick={doJoin} disabled={!entered.trim()}>Connect</Button></div>
          </div>
        </>
      ) : (
        <>
          <div className="settings-block">
            <p className="caption">Your sync code</p>
            <div className="sync-code-row"><p className="sync-code">{config.code}</p><Button variant="text" loading={busy === 'copy'} onClick={doCopy}>Copy</Button></div>
            <div className="sync-control">
              <Button variant="text" onClick={doSync} disabled={isSyncing} aria-label={isSyncing ? 'Syncing…' : 'Sync now'} aria-busy={isSyncing}><Refresh spinning={isSyncing} /></Button>
              <p className="sync-status" aria-live="polite">{syncStatus}</p>
            </div>
          </div>
          {!!config.devices?.length && <div className="settings-block">
            <p className="caption">Connected devices</p>
            <ul className="sync-devices">{config.devices.map(d => <li key={d.deviceId} className="sync-device">
              <span className="truncate">{d.label ?? 'Device'}{d.deviceId === config.deviceId ? ' · This device' : ''}</span>
              <span className="sync-device-time">{d.savedAt ? formatDateTime(d.savedAt) : ''}</span>
            </li>)}</ul>
          </div>}
          <div className="settings-block">
            <p className="caption">Stops syncing this device. Local data stays.</p>
            <div className="settings-actions"><Button variant="text" onClick={doDisconnect}>{confirm ? 'Confirm disconnect' : 'Disconnect'}</Button></div>
          </div>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  </Sheet>
}
