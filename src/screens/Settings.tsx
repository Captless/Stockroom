import { useState } from 'react'
import { APP_VERSION } from '../version'
import { Chevron, ListRow, ListSection } from '../components/ui'
import { PaymentDetailsSheet } from '../components/PaymentDetailsSheet'
import { SYNC_ENABLED } from '../sync/config'

export function Settings({ notify, onSync, onBackup, onClear }: { notify: (m: string) => void; onSync: () => void; onBackup: () => void; onClear: () => void }) {
  const [paymentOpen, setPaymentOpen] = useState(false)
  return <div className="settings-page">
    <div className="page-head"><div className="sheet-title"><h1>Settings</h1><span className="sheet-meta">v{APP_VERSION}</span></div></div>
    <ListSection title="Data" empty="">
      <ListRow primary="Backup & restore" secondary="Export or import a file" trailing={<Chevron />} onClick={onBackup} />
      <ListRow primary="Payment details" secondary="QR and bank account for buyers" trailing={<Chevron />} onClick={() => setPaymentOpen(true)} />
      {SYNC_ENABLED && <ListRow primary="Device sync" secondary="Keep data across devices" trailing={<Chevron />} onClick={onSync} />}
      <ListRow primary="Clear data" secondary="Remove all local products and orders" trailing={<Chevron />} tone="danger" onClick={onClear} />
    </ListSection>
    <PaymentDetailsSheet open={paymentOpen} onClose={() => setPaymentOpen(false)} notify={notify} />
  </div>
}
