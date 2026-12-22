// Small helpers that make busy screens easy: a numbered "what to do" strip and a "show more options" switch.
// Advanced fields carry the class "adv" and are hidden by "hide-adv" on a parent (see uh.css).

export function Steps({ items }: { items: string[] }) {
  return (
    <ol className="easy-steps" aria-label="Steps">
      {items.map((t, i) => <li key={t}><b>{i + 1}</b><span>{t}</span></li>)}
    </ol>
  );
}

export function MoreToggle({ more, onToggle, simple }: { more: boolean; onToggle: () => void; simple: string }) {
  return (
    <div className="row easy-more no-print" style={{ gap: 12, alignItems: "center", flexWrap: "wrap", margin: "0 0 14px" }}>
      <button className="btn" type="button" onClick={onToggle}>{more ? "Show the simple form" : "Show more options"}</button>
      <span className="muted">{more ? "All options are shown." : simple}</span>
    </div>
  );
}
