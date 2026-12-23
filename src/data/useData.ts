import { useLiveQuery } from 'dexie-react-hooks'
import { getSyncConfig, listOrders, listProducts } from './repository'

export function useData() {
  return useLiveQuery(async () => ({
    products: await listProducts(),
    orders: await listOrders(),
    sync: await getSyncConfig(),
  }), [], null)
}
