import { useEffect } from 'preact/hooks';
import { ROOMS, allGames } from '@/core/registry';
import { TopBar } from '@/ui/TopBar';
import { Podrick } from '@/podrick/Podrick';
import { ALMANAC } from './almanac-data';

/** Podrick's Almanac: a short, glum, accurate history of every game in the house. */
export function Almanac({ focus }: { focus?: string }) {
  const byId = new Map(ALMANAC.map((e) => [e.id, e]));
  useEffect(() => {
    if (focus) document.getElementById(`alm-${focus}`)?.scrollIntoView({ block: 'start' });
  }, [focus]);
  return (
    <div class="screen">
      <TopBar title="Podrick’s Almanac" backTo="" />
      <main class="content content--narrow">
        <div class="podrick-says">
          <Podrick pose="think" size={88} />
          <div class="bubble">Where every game came from, who was good at it, and who was ruined by it. Checked, cross-checked, and still depressing.</div>
        </div>
        <nav class="alm-index panel" aria-label="Games in the almanac">
          {ROOMS.map((r) => {
            const games = allGames().filter((g) => g.room === r.id && byId.has(g.id));
            if (!games.length) return null;
            return (
              <div class="alm-index__room">
                <strong>{r.name}</strong>
                <span>{games.map((g, i) => <>{i ? ' · ' : ''}<a href={`#/almanac/${g.id}`}>{g.name}</a></>)}</span>
              </div>
            );
          })}
        </nav>
        {ROOMS.map((r) => {
          const games = allGames().filter((g) => g.room === r.id && byId.has(g.id));
          if (!games.length) return null;
          return (
            <section class="alm-room" aria-labelledby={`almr-${r.id}`}>
              <h2 id={`almr-${r.id}`} class="alm-room__h">{r.name}</h2>
              {games.map((g) => {
                const e = byId.get(g.id)!;
                return (
                  <article class="panel alm-entry" id={`alm-${g.id}`} aria-labelledby={`almh-${g.id}`}>
                    <header class="alm-entry__head">
                      <span class="alm-entry__icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 64 64">${g.icon}</svg>` }} />
                      <div>
                        <h3 id={`almh-${g.id}`}>{g.name}</h3>
                        <em class="alm-entry__motto">{e.motto}</em>
                      </div>
                    </header>
                    <p class="alm-entry__text">{e.text}</p>
                    <footer class="alm-entry__foot">
                      <span class="muted small">Sources: {e.sources.join('; ')}</span>
                      {g.status === 'ready' ? <a class="btn btn--small" href={`#/play/${g.id}`}>Play {g.name}</a> : <span class="badge">Coming soon</span>}
                    </footer>
                  </article>
                );
              })}
            </section>
          );
        })}
      </main>
    </div>
  );
}
