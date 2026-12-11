/** «1 serie», «3 series»: a count and the word that agrees with it, for the Spanish dictionary. */
export const plural = (value: number, one: string, many: string): string =>
  `${String(value)} ${value === 1 ? one : many}`
