/** The slow light behind a page's opening, under a film grain. Decoration only. */
export function Ambient() {
  return (
    <div className="ambient" aria-hidden="true">
      <span className="ambient__a" />
      <span className="ambient__b" />
      <span className="ambient__c" />
      <span className="ambient__grain" />
    </div>
  )
}

/** A product name inside a title takes the cyan alone. */
export function highlighted(text: string, name: string) {
  const at = text.indexOf(name)
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <span className="tone-cyan">{name}</span>
      {text.slice(at + name.length)}
    </>
  )
}
