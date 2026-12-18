// Info button after a title. Its tooltip holds the instructions for that section; it opens on hover or focus.
export default function Info({ text }) {
  return <span className="info" tabIndex={0} role="note" aria-label={text} data-tip={text} />
}
