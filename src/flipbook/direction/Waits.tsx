const some = (n: number) => Array.from({ length: n }, (_, i) => i);

export const CardsWait = ({ label, wall }: { label: string; wall?: boolean }) => (
  <div className="fb-direction-wait" role="status" aria-label={label}>
    <div className={wall ? 'fb-wallpaper' : 'fb-idea-grid'} aria-hidden="true">
      {some(6).map((i) => (
        <div key={i} className="fb-idea">
          <i className="fb-sk" />
          <i className="fb-sk" />
        </div>
      ))}
    </div>
  </div>
);

export const RulesWait = ({ label }: { label: string }) => (
  <div className="fb-direction-wait" role="status" aria-label={label}>
    <div className="fb-rule-list" aria-hidden="true">
      {some(5).map((i) => (
        <article key={i}>
          <i className="fb-sk" />
          <i className="fb-sk" />
        </article>
      ))}
    </div>
  </div>
);
