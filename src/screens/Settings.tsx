import { APP_VERSION } from '../version'
import { Chevron, ListRow, ListSection } from '../components/ui'
import { SYNC_ENABLED } from '../sync/config'

export function Settings({ onSync, onBackup, onClear }: { onSync: () => void; onBackup: () => void; onClear: () => void }) {
  return <div className="settings-page">
    <div className="page-head"><div className="sheet-title"><h1>Settings</h1><span className="sheet-meta">v{APP_VERSION}</span></div></div>
    <ListSection title="Data" empty="">
      <ListRow primary="Backup & restore" secondary="Export or import a file" trailing={<Chevron />} onClick={onBackup} />
      {SYNC_ENABLED && <ListRow primary="Device sync" secondary="Keep data across devices" trailing={<Chevron />} onClick={onSync} />}
      <ListRow primary="Clear data" secondary="Remove all local products and orders" trailing={<Chevron />} tone="danger" onClick={onClear} />
    </ListSection>
  </div>
}
