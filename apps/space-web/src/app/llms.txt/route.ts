import { llmsText } from '@/lib/llms'

export const dynamic = 'force-static'

/** The charset is stated: without it a browser garbles the Spanish text. */
export function GET() {
  return new Response(llmsText(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
