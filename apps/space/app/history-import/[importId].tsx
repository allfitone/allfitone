/**
 * One import (ADR-044): going in, and what came of it.
 *
 * **Importing** is not this screen's work. The app keeps the import going
 * (`history-import-runner.ts`); this screen reads how far it is, so leaving it changes
 * nothing, and an import left half way — the app closed, the connection lost — goes on
 * by itself the moment it is opened again. A lost connection is said, with a way to try
 * now, and never as an end.
 *
 * **Imported**, it says what she won: how much came and since when, her best marks
 * among it, and how many exercises entered with the name they had. Saying what those
 * are is offered, never asked.
 *
 * **Waiting**, for a file read on an earlier visit, it is the same summary the file's
 * screen shows, with the same one button.
 *
 * **It can always be undone**, half way or done. Undoing annuls what entered as any
 * annulment does; the same file can then be imported again.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentRow } from '@allfitone/react-native/content-row'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Note } from '@allfitone/react-native/note'
import { Screen } from '@allfitone/react-native/screen'
import { Sheet } from '@allfitone/react-native/sheet'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  doneBody,
  importButton,
  markLine,
  sourceName,
  toReviewLine,
  type HistoryImport,
} from '../../src/client/history-import'
import {
  forgetImport,
  historyImports,
  importRunner,
  runImport,
} from '../../src/client/history-import-transport'
import { RowCard } from '../../src/components/gym-ui'
import {
  ImportHeader,
  ImportProgress,
  ImportSummary,
  IssueLines,
  type ImportStage,
} from '../../src/components/history-import-ui'
import { intlLocale } from '../../src/i18n'
import { useLocale, useText } from '../../src/i18n/use-text'
import { useUnits } from '../../src/units/use-units'

type Shown = 'loading' | 'summary' | 'progress' | 'done' | 'undone' | 'expired'

const STAGES: Partial<Record<Shown, ImportStage>> = { summary: 1, progress: 2, done: 3 }

export default function HistoryImportDetail() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const locale = useLocale()
  const text = useText()
  const words = text.historyImport
  const { mass } = useUnits()
  const { importId } = useLocalSearchParams<{ importId: string }>()
  const run = useSyncExternalStore(
    importRunner.subscribe,
    importRunner.current,
    importRunner.current,
  )
  const mine = run?.importId === importId ? run : undefined
  const [read, setRead] = useState<HistoryImport | undefined>(undefined)
  const [visits, setVisits] = useState(0)
  const [toReview, setToReview] = useState(0)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const [undoing, setUndoing] = useState(false)
  const [working, setWorking] = useState(false)

  // While it is going the run knows more than the last read.
  const document = mine?.document ?? read
  const going = mine !== undefined && mine.phase !== 'done'
  const view: Shown = !document
    ? 'loading'
    : going || document.status === 'committing'
      ? 'progress'
      : document.status === 'staged'
        ? 'summary'
        : document.status === 'committed'
          ? 'done'
          : document.status
  // It will not go on by itself: the connection is out, or a part was refused.
  const halted = view === 'progress' && mine?.phase !== 'running'

  useFocusEffect(
    useCallback(() => {
      let active = true
      setVisits((count) => count + 1)
      historyImports
        .read(importId)
        .then((found) => {
          if (!active) return
          setRead(found)
          setFailure(undefined)
          // Left half way, it goes on the moment it is looked at again.
          if (found.status === 'committing') runImport(found)
        })
        .catch(() => {
          if (active) setFailure(words.unreadable)
        })
      return () => {
        active = false
      }
    }, [importId, words]),
  )

  // Asked again on each visit: coming back from naming them, fewer are left.
  useEffect(() => {
    if (view !== 'done') return
    let active = true
    historyImports
      .names()
      .then((names) => {
        if (active) setToReview(names.length)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [view, visits])

  const undo = async () => {
    if (!document) return
    setWorking(true)
    setFailure(undefined)
    // Stopped first, so no part enters while its import is being taken back; what the
    // run knew stays on screen meanwhile.
    if (mine) {
      setRead(document)
      forgetImport()
    }
    try {
      setRead(await historyImports.undo(document.id))
    } catch {
      setFailure(words.undo.failed)
      historyImports
        .read(document.id)
        .then(setRead)
        .catch(() => undefined)
    } finally {
      setUndoing(false)
      setWorking(false)
    }
  }

  const source = sourceName(document?.source) ?? words.anotherApp
  const figure = (value: number) => value.toLocaleString(intlLocale(locale))
  const confirm =
    view === 'summary' && document?.preview ? importButton(document.preview, words, locale) : null
  const review = toReviewLine(toReview, words, locale)
  const stage = STAGES[view]
  const again = () => router.replace('/history-import')

  return (
    <Screen edges={['top']} padded={false}>
      <ImportHeader
        title={view === 'progress' ? words.progress.title(source) : words.title}
        {...(stage === undefined ? {} : { stage })}
        onBack={() => router.back()}
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {failure ? <InlineAlert message={failure} /> : null}

        {view === 'loading' && !failure ? (
          <ActivityIndicator color={theme.color.icon.accent} style={styles.loading} />
        ) : null}

        {view === 'summary' && document ? <ImportSummary document={document} file={null} /> : null}

        {view === 'progress' && document ? (
          <>
            <ImportProgress document={document} />
            {halted ? (
              <InlineAlert
                tone="warning"
                title={
                  mine?.phase === 'waiting'
                    ? words.progress.cut.title
                    : words.progress.stopped.title
                }
                message={
                  mine?.phase === 'waiting' ? words.progress.cut.body : words.progress.stopped.body
                }
              />
            ) : (
              <Note icon="info">{words.progress.keepUsing}</Note>
            )}
          </>
        ) : null}

        {view === 'done' && document ? (
          <>
            <View style={styles.headline}>
              <Text role="display" size="4xl" uppercase accessibilityRole="header">
                {document.imported_count === 0 ? words.done.nothingNewTitle : words.done.headline}
              </Text>
              <Text role="body" size="md" color="secondary">
                {doneBody(document, words, locale)}
              </Text>
              <IssueLines document={document} />
            </View>

            {document.highlights.length > 0 ? (
              <View style={styles.section}>
                <Text role="control" size="sm" color="muted">
                  {words.done.marks}
                </Text>
                <RowCard>
                  {document.highlights.map((mark) => (
                    <ContentRow
                      key={mark.movement.id}
                      icon="record"
                      name={mark.movement.name}
                      caption={markLine(mark, mass, words, text.common, locale)}
                    />
                  ))}
                </RowCard>
              </View>
            ) : null}

            {review ? (
              <ContentRow
                icon="edit"
                iconTone="quiet"
                name={review}
                caption={words.done.toReviewCaption(toReview, source)}
                onPress={() => router.push('/history-import/names')}
              />
            ) : null}
          </>
        ) : null}

        {(view === 'undone' || view === 'expired') && document ? (
          <View style={styles.headline}>
            <Text role="control" size="2xl" accessibilityRole="header">
              {words[view].title}
            </Text>
            <Text role="body" size="md" color="secondary">
              {words[view].body}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {view === 'loading' || (view === 'progress' && !halted) ? null : (
        <View
          style={[
            styles.footer,
            { paddingBottom: insets.bottom + 14, borderTopColor: theme.color.border.subtle },
          ]}
        >
          {view === 'summary' && document ? (
            confirm ? (
              <>
                <Button
                  label={confirm}
                  onPress={() => {
                    runImport(document)
                  }}
                />
                <Text role="body" size="xs" color="muted" align="center">
                  {words.summary.undoable}
                </Text>
              </>
            ) : (
              <Button label={words.file.another} variant="secondary" onPress={again} />
            )
          ) : null}

          {view === 'progress' && document ? (
            <>
              <Button
                label={words.progress.continueNow}
                onPress={() => {
                  runImport(document)
                }}
              />
              <Button label={words.done.undo} variant="ghost" onPress={() => setUndoing(true)} />
            </>
          ) : null}

          {view === 'done' ? (
            <>
              <Button label={words.done.seeHistory} onPress={() => router.push('/history')} />
              <Button label={words.done.undo} variant="ghost" onPress={() => setUndoing(true)} />
            </>
          ) : null}

          {view === 'undone' || view === 'expired' ? (
            <Button label={words[view].again} onPress={again} />
          ) : null}
        </View>
      )}

      <Sheet visible={undoing} onDismiss={() => setUndoing(false)} title={words.undo.title}>
        <View style={styles.sheet}>
          <Text role="body" size="sm" color="secondary">
            {view === 'progress'
              ? words.undo.halfway(
                  document?.imported_count ?? 0,
                  figure(document?.imported_count ?? 0),
                )
              : words.undo.committed(
                  document?.imported_count ?? 0,
                  figure(document?.imported_count ?? 0),
                )}
          </Text>
          <Button
            label={words.undo.confirm}
            variant="danger"
            loading={working}
            onPress={() => void undo()}
          />
          <Button label={words.undo.keep} variant="secondary" onPress={() => setUndoing(false)} />
        </View>
      </Sheet>
    </Screen>
  )
}

const styles = StyleSheet.create({
  loading: { marginTop: 48 },
  content: { paddingHorizontal: 24, paddingBottom: 24, gap: 22 },
  headline: { gap: 10 },
  section: { gap: 10 },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 14,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheet: { gap: 14 },
})
