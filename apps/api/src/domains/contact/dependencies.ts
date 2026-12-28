import { createContactService, type ContactService } from './application/index.js'
import { createContactDatabase } from './infrastructure/index.js'

let cached: ContactService | undefined

export function contactService(): ContactService {
  cached ??= createContactService(createContactDatabase())
  return cached
}
