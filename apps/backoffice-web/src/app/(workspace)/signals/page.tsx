import type { Metadata } from 'next'

import { SignalCensusPanel } from '@/components/signal-census'

export const metadata: Metadata = {
  title: 'Señales de Spot | Allfit Backoffice',
}

export default function SignalsPage() {
  return <SignalCensusPanel />
}
