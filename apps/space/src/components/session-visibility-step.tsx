/**
 * «Quién ve este entreno»: her gyms, one switch each (HU-SP-032, HU-SP-033, TECH-399).
 *
 * A gym she accepted reads her training history, and until now she could not keep one
 * session out of it. This is a step of the session's menu, like deleting: it opens in
 * the same sheet, and «Volver» takes her back to the menu.
 *
 * **A switch moves at once and turns back if the server says no.** Waiting for the
 * answer before moving it felt like a switch that did not work; one that stayed moved
 * after a refusal would say something untrue. A row is still while its own command is
 * out, so two taps cannot race.
 */

import { ContentRow } from '@allfitone/react-native/content-row'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Text } from '@allfitone/react-native/text'
import * as Haptics from 'expo-haptics'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { gyms } from '../client/gym-affiliation-transport'
import { gymsSeeing, type GymSeeing } from '../client/session-visibility'
import { sessionVisibility } from '../client/session-visibility-transport'
import { useText } from '../i18n/use-text'
import { RetryAlert } from './retry-alert'
import { useRetry } from './use-retry'

export function SessionVisibilityStep({ executionId }: { readonly executionId: string }) {
  const said = useText().session.finished
  const [rows, setRows] = useState<readonly GymSeeing[] | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const { attempt, retrying, retry, settled } = useRetry()
  const [changeFailed, setChangeFailed] = useState(false)
  const [moving, setMoving] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    let active = true
    Promise.all([gyms.list(), sessionVisibility.denials()])
      .then(([page, denials]) => {
        if (!active) return
        setRows(gymsSeeing(page.data, denials, executionId))
        setLoadFailed(false)
      })
      .catch(() => {
        if (active) setLoadFailed(true)
      })
      .finally(settled)
    return () => {
      active = false
    }
    // `attempt` is only here so that «Reintentar» asks again.
  }, [executionId, attempt, settled])

  const seesNow = (relationshipId: string, sees: boolean) =>
    setRows((held) =>
      held?.map((one) => (one.relationshipId === relationshipId ? { ...one, sees } : one)),
    )

  const flip = (row: GymSeeing, sees: boolean) => {
    void Haptics.selectionAsync()
    setChangeFailed(false)
    setMoving((held) => new Set(held).add(row.relationshipId))
    seesNow(row.relationshipId, sees)
    const change = sees ? sessionVisibility.show : sessionVisibility.hide
    change(executionId, row.relationshipId)
      .catch(() => {
        seesNow(row.relationshipId, !sees)
        setChangeFailed(true)
      })
      .finally(() =>
        setMoving((held) => {
          const next = new Set(held)
          next.delete(row.relationshipId)
          return next
        }),
      )
  }

  return (
    <View style={styles.step}>
      <Text role="body" size="md" color="secondary">
        {said.visibilityBody}
      </Text>
      {loadFailed ? (
        <RetryAlert message={said.visibilityLoadFailed} onRetry={retry} retrying={retrying} />
      ) : null}
      {changeFailed ? <InlineAlert message={said.visibilityChangeFailed} /> : null}
      {rows === undefined && !loadFailed ? <ActivityIndicator /> : null}
      {rows?.length === 0 ? (
        <Text role="body" size="sm" color="muted">
          {said.noGyms}
        </Text>
      ) : null}
      {rows?.map((row) => {
        const seen = row.sees ? said.sees : said.doesNotSee
        return (
          <ContentRow
            key={row.relationshipId}
            name={row.name}
            caption={row.ended ? said.endedGym(seen) : seen}
            size="sm"
            trailing={{
              kind: 'switch',
              value: row.sees,
              onChange: (next) => flip(row, next),
              disabled: moving.has(row.relationshipId),
            }}
          />
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  step: { gap: 12 },
})
