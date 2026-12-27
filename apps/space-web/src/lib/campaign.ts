import { useSyncExternalStore } from 'react'

import { campaignFrom, type Campaign } from './waitlist'

const CAMPAIGN_KEY = 'allfit-space.campaign'
const CAMPAIGN_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign'] as const
const NO_CAMPAIGN: Campaign = {}

let visitCampaign: Campaign | undefined

/**
 * The campaign the visit came from (`utm_*`), kept for the visit: a campaign link
 * usually opens the landing, and the person may join from the waitlist page.
 */
function readCampaignForVisit(): Campaign {
  if (visitCampaign !== undefined) return visitCampaign
  const fromLink = campaignFrom(new URLSearchParams(window.location.search))
  const linked = Object.keys(fromLink).length > 0
  try {
    if (linked) {
      const kept = new URLSearchParams(window.location.search)
      for (const name of [...kept.keys()]) {
        if (!(CAMPAIGN_PARAMS as readonly string[]).includes(name)) kept.delete(name)
      }
      window.sessionStorage.setItem(CAMPAIGN_KEY, kept.toString())
    }
    visitCampaign = linked
      ? fromLink
      : campaignFrom(new URLSearchParams(window.sessionStorage.getItem(CAMPAIGN_KEY) ?? ''))
  } catch {
    visitCampaign = fromLink
  }
  return visitCampaign
}

const noCampaign = () => NO_CAMPAIGN
const noUpdates = () => () => undefined

/** The server HTML has no campaign; the visit's appears right after hydration. */
export function useCampaign(): Campaign {
  return useSyncExternalStore(noUpdates, readCampaignForVisit, noCampaign)
}
