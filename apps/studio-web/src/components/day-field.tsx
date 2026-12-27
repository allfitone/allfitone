'use client'

/**
 * Studio's date field: the Design System's `DatePicker` with its words in
 * Spanish, over the `YYYY-MM-DD` text the screens and the API keep.
 *
 * It replaces the browser's `date` control, whose calendar follows the operating
 * system's language and look instead of the Design System's.
 *
 * Three things it settles so no form has to:
 *
 * - **Text that is not a day empties the value.** The picker alone keeps the
 *   last good day while it shows the error, so a form sent then would carry a
 *   day nobody can see on the screen.
 * - **Leaving the field untouched is not a change.** The picker reports its
 *   value on every blur, and a form may start a new command on a change.
 * - **`onEdit` fires on the first keystroke**, long before there is a day to
 *   report. It is where a form drops the error it shows, on this field or on the
 *   other end of the range: dropped on blur instead, it would move the button
 *   out from under the very press that caused the blur.
 */

import { DatePicker } from '@allfitone/react/components/date-picker'
import { es } from 'date-fns/locale'
import { type ReactNode, useState } from 'react'

import { calendarDayOf, dateOfCalendarDay, writtenDay } from '@/lib/calendar-day'

const FORMAT = 'DD/MM/AAAA'

export function DayField({
  id,
  label,
  value,
  onChange,
  onEdit,
  min,
  description,
  error,
}: {
  id: string
  label: string
  /** `YYYY-MM-DD`, or empty. */
  value: string
  onChange: (value: string) => void
  onEdit: () => void
  /** The first day that can be chosen, `YYYY-MM-DD`. */
  min?: string
  description?: ReactNode
  /** What the form has to say about this day. */
  error?: string | undefined
}) {
  const [unreadable, setUnreadable] = useState(false)

  const selected = dateOfCalendarDay(value)
  const first = min ? dateOfCalendarDay(min) : undefined
  const formError = unreadable ? undefined : error

  function change(next: string) {
    if (next !== value) onChange(next)
  }

  return (
    <DatePicker
      id={id}
      label={label}
      description={description}
      value={selected}
      onValueChange={(day) => change(day ? calendarDayOf(day) : '')}
      onInvalidChange={(invalid) => {
        setUnreadable(invalid)
        if (invalid) change('')
      }}
      onInput={onEdit}
      invalid={Boolean(formError)}
      errorMessage={
        formError ??
        (first && min
          ? `Escribe una fecha desde el ${writtenDay(min)}, en formato ${FORMAT}.`
          : `Escribe una fecha válida en formato ${FORMAT}.`)
      }
      {...(first
        ? {
            calendarProps: {
              disabled: { before: first },
              startMonth: first,
              defaultMonth: selected ?? first,
            },
          }
        : {})}
      locale={es}
      formatPattern="dd/MM/yyyy"
      formatHint={FORMAT}
      formatLabel="Formato"
      calendarLabel="Calendario"
      openCalendarLabel="Abrir calendario"
      clearLabel="Borrar fecha"
    />
  )
}
