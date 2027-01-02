/**
 * Reading again once an exercise added to the session is on the server.
 *
 * It is asked from an effect that runs on every save, so what it must not do is ask twice
 * for one list, lose an answer because a set was ticked meanwhile, or keep an old one.
 */
import { describe, expect, test } from 'bun:test'

import { createSavedRead } from './saved-read'

function server() {
  const asked: { resolve: (value: string) => void; reject: (cause: unknown) => void }[] = []
  const given: string[] = []
  const reader = createSavedRead(
    () => new Promise<string>((resolve, reject) => asked.push({ resolve, reject })),
    (value) => given.push(value),
  )
  return { asked, given, reader }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('what is read again once the session is saved', () => {
  test('T-SPC-UNIT-1112 each list is asked once, and a save in between loses no answer', async () => {
    const { asked, given, reader } = server()
    reader.saved('')
    reader.saved('press')
    reader.saved('press')
    expect(asked).toHaveLength(1)
    asked[0]?.resolve('press')
    await settle()
    expect(given).toEqual(['press'])
    reader.saved('press')
    expect(asked).toHaveLength(1)
    reader.saved('press,curl')
    expect(asked).toHaveLength(2)
  })

  test('T-SPC-UNIT-1113 an answer for a list already left behind is dropped', async () => {
    const { asked, given, reader } = server()
    reader.saved('press')
    reader.saved('press,curl')
    asked[1]?.resolve('both')
    await settle()
    asked[0]?.resolve('one')
    await settle()
    expect(given).toEqual(['both'])
  })

  test('T-SPC-UNIT-1114 a failure is asked again with the next save, and nothing after leaving', async () => {
    const { asked, given, reader } = server()
    reader.saved('press')
    asked[0]?.reject(new Error('no signal'))
    await settle()
    reader.saved('press')
    expect(asked).toHaveLength(2)
    reader.stop()
    asked[1]?.resolve('late')
    await settle()
    reader.saved('press,curl')
    expect(given).toEqual([])
    expect(asked).toHaveLength(2)
  })
})
