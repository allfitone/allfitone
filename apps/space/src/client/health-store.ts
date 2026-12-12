/**
 * The phone's own health app, by platform: what the «pronto» rows promise (TECH-372).
 *
 * Android offered «Apple Health», which does not exist there. Its counterpart is Google's
 * Health Connect; both are product names and stay untranslated.
 */

import type { PlatformOSType } from 'react-native'

export function healthStoreName(os: PlatformOSType): string {
  return os === 'android' ? 'Health Connect' : 'Apple Health'
}
