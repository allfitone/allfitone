/**
 * Where a file shared from another app lands: `allfitspace://expo-sharing` (ADR-044).
 *
 * It only notes that a file is waiting. The opening screen then decides as always —
 * sign in, finish the onboarding, or Hoy — and once she is in the import screen takes
 * the file, because a history can only be brought by a person who already exists.
 */

import { useRouter } from 'expo-router'
import { useEffect } from 'react'

import { holdSharedFile } from '../src/client/shared-file'

export default function SharedFileLink() {
  const router = useRouter()

  useEffect(() => {
    holdSharedFile()
    router.replace('/')
  }, [router])

  return null
}
