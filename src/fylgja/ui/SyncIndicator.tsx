import { CloudAlert, CloudCheck, CloudOff, RefreshCw } from 'lucide-react'
import { Link } from 'react-router'
import { useSyncState } from '../sync/SyncContext.tsx'
import { timeAgo } from './time.ts'

/** A small cloud in the header saying where sync stands; links to the sync settings. */
export function SyncIndicator() {
  const { status } = useSyncState()
  if (status.state === 'off') return null
  const last = 'lastSynced' in status && status.lastSynced ? timeAgo(status.lastSynced) : null
  const [Icon, label] =
    status.state === 'syncing'
      ? [RefreshCw, 'Syncing…']
      : status.state === 'offline'
        ? [CloudOff, 'Offline; will sync when back online']
        : status.state === 'error'
          ? [CloudAlert, `Sync failed: ${status.message}`]
          : [CloudCheck, last ? `Synced ${last}` : 'Sync on']
  return (
    <Link
      to="/settings#sync"
      title={label}
      aria-label={label}
      className={`rounded-md p-1.5 ${
        status.state === 'error' ? 'text-[var(--fg)]' : 'text-[var(--muted)] hover:text-[var(--fg)]'
      }`}
    >
      <Icon aria-hidden size={18} className={status.state === 'syncing' ? 'animate-spin' : ''} />
    </Link>
  )
}
