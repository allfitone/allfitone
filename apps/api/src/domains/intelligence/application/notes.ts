/**
 * What the assistant said, read and answered by whoever it was said to (ADR-057, decisions
 * 8 and 12; HU-SP-129, HU-SP-133, HU-STUDIO-089): in Space a person's notes, her answer to
 * one, what the assistant knows about her and what she asks it to forget; in Studio what a
 * coach was told about one client, and seen, and whether it watches her for him at all
 * (HU-STUDIO-090).
 *
 * Everything that matters here is PostgreSQL's: whose a note is, what three answers in a
 * row mute, what forgetting keeps and who attends whom. This layer names the use cases for
 * each surface and adds nothing to them. Neither surface reaches the other's: Studio has
 * no way to her notes or to what she answered, nor Space to what her coach was told.
 */

import type { NotesDatabase } from '../domain/index.js'

export interface MyNotesService {
  listMyNotes: NotesDatabase['listMyNotes']
  deleteMyNote: NotesDatabase['deleteMyNote']
  reactToMyNote: NotesDatabase['reactToMyNote']
  readMyMemory: NotesDatabase['readMyMemory']
  forgetMyProposal: NotesDatabase['forgetMyProposal']
}

export interface ClientNoticesService {
  clientNotices: NotesDatabase['listClientNotices']
  acknowledgeClientNotice: NotesDatabase['acknowledgeClientNotice']
  clientState: NotesDatabase['readClientState']
}

export function createMyNotesService(database: NotesDatabase): MyNotesService {
  return {
    listMyNotes: (input) => database.listMyNotes(input),
    deleteMyNote: (input) => database.deleteMyNote(input),
    reactToMyNote: (input) => database.reactToMyNote(input),
    readMyMemory: (input) => database.readMyMemory(input),
    forgetMyProposal: (input) => database.forgetMyProposal(input),
  }
}

export function createClientNoticesService(database: NotesDatabase): ClientNoticesService {
  return {
    clientNotices: (input) => database.listClientNotices(input),
    acknowledgeClientNotice: (input) => database.acknowledgeClientNotice(input),
    clientState: (input) => database.readClientState(input),
  }
}
