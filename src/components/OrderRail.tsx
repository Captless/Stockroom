import type { CSSProperties } from 'react'
import { orderProgress, orderSteps } from '../domain/orders'
import type { Order } from '../domain/types'

const Check = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>

export function OrderRail({ order }: { order: Order }) {
  const steps = orderSteps(order)
  const progress = orderProgress(order)
  return <div className={`order-rail${order.status === 'cancelled' ? ' is-cancelled' : ''}`} role="img" aria-label={`Order progress: ${steps.map(step => `${step.label} ${step.done ? 'done' : 'pending'}`).join(', ')}`} style={{ '--rail-progress': `${progress}%` } as CSSProperties}>
    <span className="order-rail-track" aria-hidden="true"><span className="order-rail-fill" /></span>
    {steps.map((step, i) => <span key={step.key} className={`order-rail-step${step.done ? ' is-done' : ''}${step.current ? ' is-current' : ''}`}>
      <span className="rail-dot">{step.done ? <Check /> : i + 1}</span>
      <span className="rail-label">{step.label}</span>
    </span>)}
  </div>
}
