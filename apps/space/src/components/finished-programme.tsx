/**
 * A programme that is over, at the top of Entrenamiento (TECH-428).
 *
 * It read as a free week, for ever: the person who had kept at it for eight weeks opened
 * the tab to nothing to do and no way on. Now the same photograph that headed the
 * programme says it is over, how much of it she did, and the two ways to go on.
 *
 * **Neither button takes anything.** «Repetir» opens the whole programme, which is where
 * every programme is taken (HU-SP-100, criterion 12), and «Elegir otro» the catalogue.
 * A gym's programme is not hers to start again, so it only offers the second.
 *
 * **What she did is said as it was**: every session, or how many of them. A programme
 * that ended untouched says neither, because a zero here would be a reproach.
 */

import { Badge } from '@allfitone/react-native/badge'
import { Button } from '@allfitone/react-native/button'
import { Scrim, SignalBlock } from '@allfitone/react-native/gradient'
import { IconButton } from '@allfitone/react-native/icon-button'
import { FoundationIcon } from '@allfitone/react-native/icons'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { Image } from 'expo-image'
import { StyleSheet, View } from 'react-native'

import { finishedFigures } from '../client/library'
import type { MyProgram } from '../client/programs'
import { useText } from '../i18n/use-text'
import { captionOverPhoto } from './over-photo'

/** The programme's band in the tab, tall enough for its words and its buttons. */
const HEIGHT = 300

export function FinishedProgramme({
  program,
  onRepeat,
  onChooseAnother,
  onMenu,
}: {
  readonly program: MyProgram
  readonly onRepeat: () => void
  readonly onChooseAnother: () => void
  readonly onMenu: () => void
}) {
  const theme = useTheme()
  const text = useText().training
  const words = text.today.finished
  const hers = program.managed_by === null

  return (
    <SignalBlock
      variant="surfaceDeep"
      style={[styles.card, { borderColor: theme.color.border.subtle }]}
    >
      {program.cover_url === null ? (
        <View style={styles.bare}>
          <FoundationIcon name="record" size="lg" color={theme.color.icon.accent} decorative />
        </View>
      ) : (
        <>
          <Image
            source={program.cover_url}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            transition={200}
          />
          <Scrim height={HEIGHT} coverage={0.999} onset={0.2} />
        </>
      )}

      <View style={styles.head}>
        <Badge label={words.badge} tone="success" variant="quiet" icon="record" />
        {hers ? (
          <IconButton
            icon="more"
            size="sm"
            accessibilityLabel={text.train.more(program.title)}
            onPress={onMenu}
          />
        ) : null}
      </View>

      <View style={styles.body}>
        <View style={styles.naming}>
          <Text role="display" size="3xl" uppercase numberOfLines={2} accessibilityRole="header">
            {program.title}
          </Text>
          <Text
            role="body"
            size="sm"
            color={program.cover_url === null ? 'secondary' : captionOverPhoto(theme)}
          >
            {finishedFigures(program, text)}
          </Text>
        </View>
        <View style={styles.actions}>
          {hers ? (
            <Button
              label={words.repeat}
              variant="secondary"
              accessibilityLabel={words.repeatNamed(program.title)}
              style={styles.action}
              onPress={onRepeat}
            />
          ) : null}
          <Button label={words.chooseAnother} style={styles.action} onPress={onChooseAnother} />
        </View>
      </View>
    </SignalBlock>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, overflow: 'hidden', minHeight: HEIGHT },
  bare: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
  },
  // At the foot, where the veil falls and the words are legible over any photograph.
  body: { flex: 1, justifyContent: 'flex-end', gap: 16, padding: 16 },
  naming: { gap: 4 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
})
