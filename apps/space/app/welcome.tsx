/**
 * Welcome screen.
 *
 * The photograph bleeds from the top edge with nothing layered over it. An
 * earlier pass framed it, textured it and drew a pulse line across it; four
 * competing layers is what made the screen feel crowded, not the image.
 *
 * The image is deliberately taller than the point where the scrim finishes
 * fading. If it stopped there, the last percent of the fade would still show
 * image and leave a visible horizontal seam.
 *
 * The frame is measured, not declared. Both a percentage height and a style
 * `aspectRatio` left the final size up to the layout engine, and on device it
 * resolved to something far taller than the asset — `cover` then scaled to fill
 * and cropped away everything but the subject's head. Computing the height from
 * the window and the asset's own ratio removes the ambiguity: the box always
 * matches the image, so there is nothing to crop.
 *
 * **The photograph is inside the screen, not behind it.** The screen paints the
 * canvas, and anything drawn before it is hidden under that paint — which is how
 * the photograph disappeared once the canvas moved to the screen's outer box. Inside,
 * with no inset and no padding, it bleeds to the edges, and the content pays its
 * own safe area because the screen no longer does.
 *
 * No ambient backdrop here, and no grid. The photograph already fills the top two
 * thirds, and a wash underneath competes instead of supporting; the scrim also ends
 * in solid canvas, so a grid starting below it drew a seam across the copy.
 *
 * The headline promises what the person came for. An earlier version led with
 * the Fitness ID — that the history belongs to them — which is a retention
 * argument sold to someone who has not yet had the problem. That promise now
 * lands where it decides something: accepting a gym's invitation.
 */

import { ProductLockup } from '@allfitone/react-native/brand'
import { Button } from '@allfitone/react-native/button'
import { GlassPanel } from '@allfitone/react-native/glass'
import { Scrim } from '@allfitone/react-native/gradient'
import { Screen } from '@allfitone/react-native/screen'
import { Text } from '@allfitone/react-native/text'
import { useTheme } from '@allfitone/react-native/theme'
import { InlineAlert } from '@allfitone/react-native/inline-alert'
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import welcomeHero from '../assets/images/welcome-backlit.webp'
import { erasedNotice } from '../src/client/erasure'
import { StatusBarOverPhoto } from '../src/components/over-photo'
import { useText } from '../src/i18n/use-text'

// The asset's own ratio, so the rendered box always matches the file.
const HERO_ASPECT = 1050 / 1546
// The scrim runs 6% taller than the image and finishes fading at 78% of itself,
// so it reaches the canvas colour well before the image ends. If it finished at
// the image's edge, the last percent of the fade would still show image and
// leave a visible seam.
const SCRIM_OVERHANG = 1.06
const SCRIM_COVERAGE = 0.78
// The bottom inset is the whole navigation bar on Android, so the panel needs air of
// its own; on iPhone the inset only holds the home indicator and hid the missing lift.
const FOOTER_LIFT = 16

export default function Welcome() {
  const theme = useTheme()
  const router = useRouter()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const all = useText()
  const text = all.access
  // Signing out could not reach the server: the session is gone here, not there (TECH-402).
  // Or the account is gone, and the notice says what was kept until when (TECH-398).
  const { signedOut, erased, keptUntil } = useLocalSearchParams<{
    signedOut?: string
    erased?: string
    keptUntil?: string
  }>()
  const erasure = erasedNotice({ erased, keptUntil }, all)

  const heroHeight = width / HERO_ASPECT
  const scrimHeight = heroHeight * SCRIM_OVERHANG

  return (
    <Screen edges={[]} padded={false} ambient={false}>
      <StatusBarOverPhoto />
      <Image
        source={welcomeHero}
        style={[styles.hero, { width, height: heroHeight }]}
        resizeMode="cover"
        accessible={false}
      />
      <Scrim height={scrimHeight} coverage={SCRIM_COVERAGE} />

      <View
        style={[
          styles.content,
          {
            paddingTop: insets.top + theme.semanticSpacing.screenTop,
            paddingBottom: insets.bottom + FOOTER_LIFT,
            paddingHorizontal: theme.semanticSpacing.panelInset,
          },
        ]}
      >
        {/* The product lockup, not the ecosystem one: DT-001 reserves "Allfit
            One" for the ecosystem and this is a Space surface. Always the
            dark-surface variant, because it sits on imagery where a
            theme-driven mark would go dark against a dark photograph. */}
        <ProductLockup
          product="space"
          surface="dark"
          height={26}
          accessibilityLabel="Allfit Space"
          style={styles.lockup}
        />

        <View style={styles.spacer} />

        <View style={styles.copy}>
          <Text role="display" size="4xl" uppercase accessibilityRole="header">
            {text.welcome.headline}
          </Text>
          <Text role="body" size="md" color="secondary">
            {text.welcome.subhead}
          </Text>
        </View>

        {signedOut === 'locally' ? (
          <InlineAlert
            tone="warning"
            message={all.profile.signedOutLocally}
            style={styles.notice}
          />
        ) : null}
        {erasure ? (
          <InlineAlert
            tone="info"
            title={erasure.title}
            message={erasure.message}
            style={styles.notice}
          />
        ) : null}

        <GlassPanel radius="panel" style={styles.actions}>
          <Button label={text.welcome.create} onPress={() => router.push('/create-account')} />
          <View style={styles.signIn}>
            <Text role="body" size="sm" color="secondary">
              {text.haveAccount}
            </Text>
            <Button
              label={text.signIn}
              variant="ghost"
              size="sm"
              accessibilityLabel={text.signInLabel}
              onPress={() => router.push('/sign-in')}
            />
          </View>
        </GlassPanel>
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
  },
  hero: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  lockup: {
    // The safe area alone leaves the mark level with the status bar, which reads
    // as chrome rather than as the product signing the screen.
    marginTop: 16,
  },
  spacer: {
    flex: 1,
  },
  copy: {
    gap: 12,
    marginBottom: 24,
  },
  // Without it a notice sits flush on the panel below.
  notice: { marginBottom: 12 },
  actions: {
    padding: 16,
    gap: 4,
  },
  signIn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
