/**
 * The Android navigation bar: no gray band, and icons that follow the theme (TECH-374).
 *
 * React Native's edge-to-edge reads `android:enforceNavigationBarContrast` from the theme,
 * and Android's default is on, so the three-button bar sat on a gray scrim over every
 * screen. Turned off, the bar is transparent, but React Native no longer sets the colour
 * of its icons either. The activity sets it instead, at launch and whenever the system
 * theme changes: Expo keeps the activity alive across a `uiMode` change, so nothing else
 * reads the theme again.
 *
 * Space follows the system theme (`userInterfaceStyle: automatic`), so the system's mode
 * is the app's mode.
 */
const { AndroidConfig, withAndroidStyles, withMainActivity } = require('expo/config-plugins')

const MARKER = 'followSystemThemeInNavigationBar'

const IMPORTS = [
  'import android.content.res.Configuration',
  'import androidx.core.view.WindowInsetsControllerCompat',
]

const MEMBERS = `
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    ${MARKER}(newConfig)
  }

  // TECH-374: the bar is transparent, so its icons must contrast with the app's background.
  private fun ${MARKER}(configuration: Configuration) {
    val night = (configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
        Configuration.UI_MODE_NIGHT_YES
    WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightNavigationBars = !night
  }
`

function withoutContrastScrim(config) {
  return withAndroidStyles(config, (styles) => {
    styles.modResults = AndroidConfig.Styles.assignStylesValue(styles.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:enforceNavigationBarContrast',
      value: 'false',
      targetApi: '29',
    })
    return styles
  })
}

function withIconsThatFollowTheTheme(config) {
  return withMainActivity(config, (activity) => {
    if (activity.modResults.language !== 'kt') {
      throw new Error('android-navigation-bar expects a Kotlin MainActivity')
    }
    let source = activity.modResults.contents
    if (source.includes(MARKER)) return activity

    source = source.replace(
      'import android.os.Bundle',
      ['import android.os.Bundle', ...IMPORTS].join('\n'),
    )
    source = source.replace(
      'super.onCreate(null)',
      `super.onCreate(null)\n    ${MARKER}(resources.configuration)`,
    )
    // Before the class's closing brace, which is the file's last one.
    source = source.replace(/\}\s*$/, `${MEMBERS}}\n`)

    for (const expected of [...IMPORTS, `${MARKER}(resources.configuration)`]) {
      if (!source.includes(expected)) {
        throw new Error(`android-navigation-bar could not place: ${expected}`)
      }
    }
    activity.modResults.contents = source
    return activity
  })
}

module.exports = function withAndroidNavigationBar(config) {
  return withIconsThatFollowTheTheme(withoutContrastScrim(config))
}
