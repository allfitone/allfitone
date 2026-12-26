/**
 * «Ejercicios de Hevy» — saying what an imported name is, afterwards (ADR-044 §3).
 *
 * The names the catalogue did not know entered with the name they had, and their sets
 * lost nothing. This is where the person says what each one is, whenever she wants: one
 * answer covers every session that carries the name, and the ones still to enter. The
 * most trained come first, because those are the answers that move the most.
 *
 * Tapping one opens the exercise picker in its substitute mode — one tap is the whole
 * answer — and the answer comes back through the picker's mailbox, as it does for a
 * routine. It is saved at once: there is no «Guardar» for a list answered a row at a
 * time. A name answered stays on screen for this visit, with what it is now and a way
 * to change it; the next visit lists only what is still unanswered.
 */

import { ContentRow } from '@allfitone/react-native/content-row'
import { Empty } from '@allfitone/react-native/empty'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  declareAlreadyIn,
  declareReplacing,
  takeExercisePick,
} from '../../src/client/exercise-pick'
import {
  nameKey,
  namesSource,
  trainedLine,
  type ImportedName,
  type PickedMovement,
} from '../../src/client/history-import'
import { historyImports } from '../../src/client/history-import-transport'
import { RowCard } from '../../src/components/gym-ui'
import { ImportHeader } from '../../src/components/history-import-ui'
import { intlLocale } from '../../src/i18n'
import { useLocale, useText } from '../../src/i18n/use-text'

export default function ImportedNames() {
  const router = useRouter()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const locale = useLocale()
  const words = useText().historyImport
  const [names, setNames] = useState<readonly ImportedName[] | undefined>(undefined)
  const [answers, setAnswers] = useState<ReadonlyMap<string, PickedMovement>>(new Map())
  const [failure, setFailure] = useState<string | undefined>(undefined)
  // Which name the picker was opened for; the answer arrives when this screen is back.
  const picking = useRef<ImportedName | undefined>(undefined)
  const loaded = useRef(false)

  const answer = useCallback(
    async (name: ImportedName, movement: PickedMovement) => {
      setFailure(undefined)
      try {
        await historyImports.assignName(name, movement)
        setAnswers((current) => new Map(current).set(nameKey(name), movement))
      } catch {
        setFailure(words.names.assignFailed)
      }
    },
    [words],
  )

  useFocusEffect(
    useCallback(() => {
      const pickedFor = picking.current
      picking.current = undefined
      declareReplacing(undefined)
      const [picked] = takeExercisePick()
      if (pickedFor !== undefined && picked) void answer(pickedFor, picked)
      // Read once: reading again would drop the names answered on this visit.
      if (loaded.current) return
      loaded.current = true
      historyImports
        .names()
        .then(setNames)
        .catch(() => setFailure(words.names.loadFailed))
    }, [answer, words]),
  )

  const pick = (name: ImportedName) => {
    picking.current = name
    declareAlreadyIn([])
    declareReplacing(0, name.source_name)
    router.push('/routines/exercises')
  }

  const source = namesSource(names ?? [])
  const count = names?.length ?? 0

  return (
    <Screen edges={['top']} padded={false}>
      <ImportHeader
        title={source ? words.names.title(source) : words.names.titleMixed}
        onBack={() => router.back()}
      />

      {names === undefined && !failure ? (
        <ActivityIndicator color={theme.color.icon.accent} style={styles.loading} />
      ) : null}

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {failure ? <InlineAlert message={failure} /> : null}

        {names !== undefined && count === 0 ? (
          <Empty icon="check" title={words.names.none.title} body={words.names.none.body} />
        ) : null}

        {names !== undefined && count > 0 ? (
          <>
            <Text role="body" size="md" color="secondary">
              {source ? words.names.intro(source) : words.names.introMixed}
            </Text>
            <View style={styles.list}>
              <Text role="control" size="sm" color="muted">
                {words.names.count(count, count.toLocaleString(intlLocale(locale)))}
              </Text>
              <RowCard>
                {names.map((name) => {
                  const answered = answers.get(nameKey(name))
                  return (
                    <ContentRow
                      key={nameKey(name)}
                      name={name.source_name}
                      caption={trainedLine(name, words, locale)}
                      {...(answered ? { note: answered.name } : {})}
                      trailing={{
                        kind: 'button',
                        variant: 'secondary',
                        label: answered ? words.names.change : words.names.choose,
                        accessibilityLabel: answered
                          ? words.names.changeLabel(name.source_name)
                          : words.names.chooseLabel(name.source_name),
                        onPress: () => pick(name),
                      }}
                    />
                  )
                })}
              </RowCard>
            </View>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  loading: { marginTop: 48 },
  content: { paddingHorizontal: 24, gap: 20 },
  list: { gap: 10 },
})
