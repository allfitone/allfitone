/**
 * What a page draws outside its own box.
 *
 * Comparing `scrollWidth` with the viewport is not enough, and proved it: both
 * landings clip what crosses the screen's edge, so the page measured the right
 * width while the menu button hung out of the navbar on most Android phones
 * (28 December 2026). This measures each control and each run of text against
 * the screen and against the nearest box a reader can see.
 *
 * Studio, Space and www each keep a copy: an app never imports another.
 */
import type { Page } from '@playwright/test'

/** Every phone width in steps of 4px, then the tablets and the laptops. */
export const LAYOUT_WIDTHS = [
  ...Array.from({ length: 48 }, (_, step) => 300 + step * 4),
  ...[540, 600, 640, 700, 768, 820, 912, 1024, 1100, 1180, 1280, 1440],
]

/** Names what leaves the screen or its box, with how far; empty when all fits. */
export async function escapedElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const screen = document.documentElement.clientWidth
    const escaped = new Set<string>()

    const hidden = (element: Element): boolean => {
      if (element.closest('[aria-hidden="true"], [inert]')) return true
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node)
        const box = node.getBoundingClientRect()
        if (style.visibility === 'hidden' || style.opacity === '0') return true
        // Text kept for screen readers alone.
        if (style.position === 'absolute' && box.width <= 1 && box.height <= 1) return true
      }
      return false
    }

    const frameOf = (element: Element): Element | null => {
      for (let node = element.parentElement; node; node = node.parentElement) {
        if (node === document.body) return null
        const style = getComputedStyle(node)
        const drawn =
          style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
          style.backgroundImage !== 'none' ||
          style.boxShadow !== 'none' ||
          parseFloat(style.borderRightWidth) > 0
        if ((drawn || style.overflowX !== 'visible') && node.clientWidth > 8) return node
      }
      return null
    }

    for (const element of document.querySelectorAll('body *')) {
      const control = element.matches('a, button, input, select, textarea')
      const text = [...element.childNodes].filter(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      )
      if (!control && text.length === 0) continue

      const boxes = control
        ? [element.getBoundingClientRect()]
        : text.flatMap((node) => {
            const range = document.createRange()
            range.selectNodeContents(node)
            return [...range.getClientRects()]
          })
      const seen = boxes.filter((box) => box.width > 1 && box.height > 1)
      if (seen.length === 0 || hidden(element)) continue

      const left = Math.min(...seen.map((box) => box.left))
      const right = Math.max(...seen.map((box) => box.right))
      const frame = frameOf(element)?.getBoundingClientRect()
      const name = (element.getAttribute('aria-label') ?? element.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 40)

      const offScreen = Math.round(Math.max(right - screen, -left))
      const offFrame = frame ? Math.round(Math.max(right - frame.right, frame.left - left)) : 0
      if (offScreen > 1) escaped.add(`«${name}» leaves the screen by ${String(offScreen)}px`)
      else if (offFrame > 1) escaped.add(`«${name}» leaves its box by ${String(offFrame)}px`)
    }
    return [...escaped]
  })
}

/** Titles whose accented capitals reach the line above, with the height they need. */
export async function crowdedTitles(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d')
    if (!pen) throw new Error('no canvas to measure the letters with')
    return [...document.querySelectorAll('main h1, main h2')].flatMap((title) => {
      const style = getComputedStyle(title)
      const accented = /[áéíóúñ]/i.test(title.textContent ?? '')
      if (style.textTransform !== 'uppercase' || !accented) return []
      pen.font = `${style.fontWeight} 1000px ${style.fontFamily}`
      // The accent over one line and the round foot of the letters above it.
      const ink =
        pen.measureText('Ú').actualBoundingBoxAscent + pen.measureText('S').actualBoundingBoxDescent
      const line = (parseFloat(style.lineHeight) / parseFloat(style.fontSize)) * 1000
      const name = (title.textContent ?? '').trim().slice(0, 40)
      return line < ink
        ? [`«${name}» has a line of ${line.toFixed(0)} and needs ${ink.toFixed(0)}`]
        : []
    })
  })
}
