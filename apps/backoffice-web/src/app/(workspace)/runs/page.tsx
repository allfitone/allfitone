import type { Metadata } from 'next'

import { AssistantRunsPanel } from '@/components/assistant-runs'

export const metadata: Metadata = {
  title: 'Ejecuciones de Spot | Allfit Backoffice',
}

export default function RunsPage() {
  return <AssistantRunsPanel />
}
