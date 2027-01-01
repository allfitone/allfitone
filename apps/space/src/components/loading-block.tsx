/**
 * What stands in for content on its way, moving only while its screen is looked at: the
 * design system's `Skeleton`, and the phone's own spinner for a tab.
 *
 * A tab is built shortly after launch but reads nothing until it is opened, so what it
 * shows while it waits is there, unseen, for as long as nobody goes in. It stands still
 * meanwhile.
 *
 * `endless-motion.test.ts` holds that no other file draws a `Skeleton`, and that no tab
 * has a spinner of its own.
 */

import { Skeleton, type SkeletonProps } from '@allfitone/react-native/skeleton'
import { useIsFocused } from 'expo-router'
import { ActivityIndicator, type ActivityIndicatorProps } from 'react-native'

export function LoadingBlock(props: Omit<SkeletonProps, 'reduceMotion'>) {
  const seen = useIsFocused()
  // Left undefined, the phone's own setting decides.
  return <Skeleton {...props} reduceMotion={seen ? undefined : true} />
}

export function LoadingSpinner(props: Omit<ActivityIndicatorProps, 'animating'>) {
  return <ActivityIndicator {...props} animating={useIsFocused()} />
}
