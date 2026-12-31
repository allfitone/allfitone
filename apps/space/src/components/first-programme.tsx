/**
 * Choosing a first programme, inside Entrenamiento — HU-SP-100.
 *
 * It was the first day of Inicio until TECH-455: Inicio now says «Elige tu programa» in
 * its line and this is where it leads, beside the other two ways to train, writing her
 * own and training off any plan.
 *
 * **It draws the catalogue here and does not send her to it.** «Ver todos» extends the
 * same list: taking the choice to another screen made somebody who only wanted to see
 * two more start again.
 *
 * **Only mounted when there is no programme**, so somebody who follows one does not have
 * twenty-four of them fetched behind their session.
 */

import { Button } from '@allfitone/react-native/button'
import { Text } from '@allfitone/react-native/text'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { catalogueList } from '../client/program-catalogue'
import type { ProgramCatalogue } from '../client/programs'
import { createSpaceProgramFlow } from '../client/programs-transport'
import { keepIfSame } from '../client/same-answer'
import { useText } from '../i18n/use-text'
import { CARD_TALL } from './home-card'
import { CardLoading } from './loading-shapes'
import { ProgramPoster } from './program-poster'
import { RetryAlert } from './retry-alert'
import { useRetry } from './use-retry'
import { CARD_GAP } from './week-carousel'

export function FirstProgramme({ disabled }: { readonly disabled: boolean }) {
  const router = useRouter()
  const text = useText().training
  const words = text.today
  const programs = useMemo(() => createSpaceProgramFlow(), [])
  const [catalogue, setCatalogue] = useState<ProgramCatalogue | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  /** Folded or extended, which is all «Ver todos» changes. */
  const [expanded, setExpanded] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()

  useFocusEffect(
    useCallback(() => {
      let active = true
      programs
        .readCatalogue()
        .then((read) => {
          if (!active) return
          setCatalogue((held) => keepIfSame(held, read))
          setFailed(false)
        })
        .catch(() => active && setFailed(true))
        .finally(settled)
      return () => {
        active = false
      }
      // `attempt` is only here so that «Reintentar» asks again.
    }, [programs, attempt, settled]),
  )

  const offered = useMemo(
    () => catalogue && catalogueList(catalogue.programs, catalogue.profile, expanded),
    [catalogue, expanded],
  )

  return (
    <>
      {/* The heading and «Ver todos» share a line: the list below is what extends. */}
      <View style={styles.heading}>
        <View style={styles.sectionHead}>
          <Text role="display" size="3xl" uppercase accessibilityRole="header" style={styles.title}>
            {words.chooseProgram}
          </Text>
          {offered && (expanded || offered.hidden > 0) ? (
            <Button
              label={expanded ? words.seeLess : words.seeAll}
              variant="ghost"
              size="sm"
              accessibilityLabel={expanded ? words.seeSuggested : words.seeAllPrograms}
              onPress={() => setExpanded(!expanded)}
            />
          ) : null}
        </View>
        {offered ? (
          <Text role="body" size="sm" color="secondary">
            {expanded ? words.catalogueExpanded : words.catalogueFolded}
          </Text>
        ) : null}
      </View>

      {failed ? (
        <RetryAlert message={text.programs.readFailed} onRetry={retry} retrying={retrying} />
      ) : offered === undefined ? (
        <CardLoading height={CARD_TALL} label={text.programs.loading} />
      ) : null}

      {offered && offered.cards.length > 0 ? (
        <View style={styles.posters}>
          {offered.cards.map((card) => (
            <ProgramPoster
              key={card.program.program_version_id}
              program={card.program}
              suggested={card.suggested}
              disabled={disabled}
              onPress={() => router.push(`/programs/${card.program.program_version_id}`)}
            />
          ))}
        </View>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  heading: { gap: 8 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexShrink: 1 },
  // What separates one card from the next in the carousel, only vertically.
  posters: { gap: CARD_GAP },
})
