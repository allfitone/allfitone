/**
 * «Importar historial» — the file (ADR-044).
 *
 * One screen from «I have nothing» to «import this»: how to get the file out of Hevy,
 * the file once it is here, and what it holds, each taking the place of the one before.
 * Nothing enters the history on this screen; the one button below does that, and it is
 * live only when there is something new to bring.
 *
 * **The file arrives two ways.** Shared from Hevy's own export, which opens this screen
 * with it already in hand; or chosen here from the phone's files, for whoever saved it
 * first. Both end in the same summary.
 *
 * **Nothing is reviewed before importing.** The summary says how many exercises the
 * catalogue knows and how many keep the name they had; saying what those are waits for
 * afterwards, on the import's own screen.
 *
 * The device's zone goes with the file because Hevy's times carry none: «7:16» is read
 * as 7:16 where the person is now, which is right for nearly everybody.
 */

import { Button } from '@allfitone/react-native/button'
import { ContentRow } from '@allfitone/react-native/content-row'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '../../src/client'
import {
  MAX_FILE_CHARACTERS,
  importButton,
  importStatusLine,
  importTitle,
  refusalFor,
  type HistoryImport,
  type Refusal,
} from '../../src/client/history-import'
import {
  historyImports,
  pickHistoryFile,
  runImport,
  type HistoryFile,
} from '../../src/client/history-import-transport'
import { hasSharedFile, readSharedFile } from '../../src/client/shared-file'
import { deviceTimezone } from '../../src/client/timezone'
import { RowCard } from '../../src/components/gym-ui'
import {
  FileRow,
  ImportHeader,
  ImportSteps,
  ImportSummary,
  type ChosenFile,
} from '../../src/components/history-import-ui'
import { useLocale, useText } from '../../src/i18n/use-text'

type Stage =
  | { readonly kind: 'idle' }
  | { readonly kind: 'reading'; readonly file: ChosenFile }
  | { readonly kind: 'refused'; readonly refusal: Refusal }
  | { readonly kind: 'staged'; readonly document: HistoryImport; readonly file: ChosenFile }

export default function HistoryImportStart() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const locale = useLocale()
  const text = useText()
  const words = text.historyImport
  const [imports, setImports] = useState<readonly HistoryImport[]>([])
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })
  // One file at a time: a second tap while the first is being read does nothing.
  const busy = useRef(false)

  const open = useCallback(
    (importId: string, replace: boolean) => {
      const to = { pathname: '/history-import/[importId]' as const, params: { importId } }
      if (replace) router.replace(to)
      else router.push(to)
    },
    [router],
  )

  useFocusEffect(
    useCallback(() => {
      let active = true
      historyImports
        .list()
        .then((found) => {
          if (!active) return
          // An import left half way goes on by itself, and its screen is where to be.
          const underWay = found.find((one) => one.status === 'committing')
          if (underWay) open(underWay.id, true)
          else setImports(found)
        })
        .catch(() => {
          if (active) setImports([])
        })
      return () => {
        active = false
      }
    }, [open]),
  )

  const take = useCallback(
    async (read: () => Promise<HistoryFile | null>) => {
      if (busy.current) return
      busy.current = true
      try {
        let file: HistoryFile | null
        try {
          file = await read()
        } catch {
          setStage({ kind: 'refused', refusal: words.refusal.notOpened })
          return
        }
        if (file === null) return
        if (file.content.length > MAX_FILE_CHARACTERS) {
          setStage({ kind: 'refused', refusal: words.refusal.tooLarge })
          return
        }
        const chosen = { name: file.name, size: file.size }
        setStage({ kind: 'reading', file: chosen })
        try {
          const document = await historyImports.stage(file.content, deviceTimezone())
          // The same file again is the import it already made: that one is what to show.
          if (document.status === 'staged') setStage({ kind: 'staged', document, file: chosen })
          else open(document.id, true)
        } catch (error) {
          setStage({
            kind: 'refused',
            refusal:
              error instanceof ApiError && error.failure === 'validation-failed'
                ? refusalFor(error.issues[0], words)
                : words.refusal.notSent,
          })
        }
      } finally {
        busy.current = false
      }
    },
    [open, words],
  )

  const choose = () => void take(pickHistoryFile)

  // Shared from the other app's own export: it is read the moment the screen is up.
  useFocusEffect(
    useCallback(() => {
      if (hasSharedFile()) void take(readSharedFile)
    }, [take]),
  )

  const staged = stage.kind === 'staged' ? stage : null
  const confirm = staged?.document.preview
    ? importButton(staged.document.preview, words, locale)
    : null
  // A file that could not be read, or that brings nothing new, asks for another one.
  const another = stage.kind === 'refused' || (staged !== null && confirm === null)

  const start = () => {
    if (!staged) return
    runImport(staged.document)
    open(staged.document.id, true)
  }

  return (
    <Screen edges={['top']} padded={false}>
      <ImportHeader title={words.title} stage={1} onBack={() => router.back()} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {staged ? (
          <ImportSummary document={staged.document} file={staged.file} />
        ) : (
          <>
            <Text role="body" size="md" color="secondary">
              {words.intro}
            </Text>
            <ImportSteps />

            {stage.kind === 'reading' ? (
              <FileRow file={stage.file} source={null} reading />
            ) : stage.kind === 'refused' ? (
              <InlineAlert
                tone="warning"
                title={stage.refusal.title}
                message={stage.refusal.body}
              />
            ) : (
              <View
                style={[
                  styles.choose,
                  {
                    borderColor: theme.color.border.default,
                    borderRadius: theme.semanticRadius.card,
                  },
                ]}
              >
                <ContentRow
                  tone="plain"
                  icon="download"
                  iconTone="quiet"
                  name={words.file.ask}
                  caption={words.file.choose}
                  onPress={choose}
                />
              </View>
            )}

            {stage.kind === 'idle' && imports.length > 0 ? (
              <View style={styles.earlier}>
                <Text role="control" size="sm" color="muted">
                  {words.earlier}
                </Text>
                <RowCard>
                  {imports.map((item) => (
                    <ContentRow
                      key={item.id}
                      icon="history"
                      {...(item.status === 'staged' ? {} : { iconTone: 'quiet' as const })}
                      name={importTitle(item, words, text.common)}
                      caption={importStatusLine(item, words, locale)}
                      onPress={() => open(item.id, false)}
                    />
                  ))}
                </RowCard>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + 14, borderTopColor: theme.color.border.subtle },
        ]}
      >
        {another ? (
          <Button label={words.file.another} variant="secondary" onPress={choose} />
        ) : (
          <Button
            label={confirm ?? words.summary.confirm}
            disabled={confirm === null}
            onPress={start}
          />
        )}
        {confirm ? (
          <Text role="body" size="xs" color="muted" align="center">
            {words.summary.undoable}
          </Text>
        ) : null}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingBottom: 24, gap: 20 },
  choose: { borderWidth: 1, borderStyle: 'dashed' },
  earlier: { gap: 10, paddingTop: 4 },
  footer: {
    paddingHorizontal: 24,
    paddingTop: 14,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
