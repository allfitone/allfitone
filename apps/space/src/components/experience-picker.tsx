/**
 * Choosing how much somebody has trained (`HU-SP-012`, criterion 2): one card per level,
 * least to most, and the fixed notice under them.
 *
 * Shared by the onboarding and by the screen that edits the level later. It holds the
 * answer's drawing and nothing of the screen around it. Why the levels are cards is in
 * `level-card.tsx`, and why the notice is fixed in `app/onboarding/experience.tsx`.
 */

import { Note } from '@allfitone/react-native/note'
import { Text } from '@allfitone/react-native/text'
import { StyleSheet, View } from 'react-native'
import Animated, { type FadeInDown } from 'react-native-reanimated'

import {
  chooseLevel,
  experienceChoices,
  TRAINING_EXPERIENCE,
  type TrainingExperience,
} from '../client/experience-form'
import { useText } from '../i18n/use-text'
import { LevelCard } from './level-card'

export function ExperiencePicker({
  level,
  onChoose,
  pressable,
  entering,
}: {
  readonly level: TrainingExperience | undefined
  readonly onChoose: (level: TrainingExperience) => void
  readonly pressable: boolean
  /** One per level and one for the notice, in order; absent draws everything at once. */
  readonly entering?: readonly (FadeInDown | undefined)[] | undefined
}) {
  const text = useText().fitness.experience
  const notice = entering?.[TRAINING_EXPERIENCE.length]
  return (
    <>
      <View style={styles.cards} accessibilityRole="radiogroup">
        {experienceChoices(level, text).map((choice, index) => {
          const enter = entering?.[index]
          return (
            <LevelCard
              key={choice.entry.level}
              choice={choice}
              pressable={pressable}
              onPress={() => onChoose(chooseLevel(level, choice.entry.level))}
              {...(enter ? { entering: enter } : {})}
            />
          )
        })}
      </View>

      {/* Shown whether or not a level is chosen: whoever fears a label reads it first. */}
      <Animated.View {...(notice ? { entering: notice } : {})} style={styles.notice}>
        <Note>
          <Text role="body" size="xs" color="primary">
            {text.notALabelTitle}
          </Text>
          {text.notALabelBody}
        </Note>
      </Animated.View>
    </>
  )
}

const styles = StyleSheet.create({
  // Grows with what it holds and not the other way round: see `slot` in `level-card`.
  cards: { flexGrow: 1, gap: 10, marginBottom: 12 },
  notice: { marginTop: 2 },
})
