import { useLiveQuery } from 'dexie-react-hooks'
import { listProducts, getSyncConfig } from './repository'

export function useData() {
  return useLiveQuery(async () => ({
    products: await listProducts(),
    sync: await getSyncConfig(),
  }), [], null)
}
