import type { Metadata } from 'next'

import { AssistantFiguresPanel } from '@/components/assistant-figures'

export const metadata: Metadata = {
  title: 'Cifras de Spot | Allfit Backoffice',
}

export default function FiguresPage() {
  return <AssistantFiguresPanel />
}
