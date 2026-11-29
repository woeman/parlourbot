import { useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { activeIdStore, dataStore, profilesStore } from '@/core/profiles';
import { TROPHY_GROUPS } from '@/core/achievements';
import { contextFor, trophyList, unlockedFor } from '@/core/trophies';
import { getGame } from '@/core/registry';
import { TopBar } from '@/ui/TopBar';
import { Avatar } from '@/ui/Avatar';
import { Segmented } from '@/ui/Segmented';
import { TrophyMedal } from '@/ui/TrophyMedal';
import { Podrick } from '@/podrick/Podrick';
import { Scene } from '@/ui/art/Art';

type Filter = 'all' | 'won' | 'locked';

export function Trophies() {
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  useStore(dataStore);
  const [who, setWho] = useState<string | null>(active);
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const p = profiles.find((x) => x.id === who) ?? profiles.find((x) => x.id === active)!;
  const list = trophyList();
  const got = unlockedFor(p.id);
  const ctx = contextFor(p.id);
  const n = list.filter((t) => got[t.id]).length;
  const pct = Math.round((100 * n) / Math.max(1, list.length));
  const line = n === 0 ? 'An empty cabinet. Restful. Win something and I shall polish it.'
    : pct < 15 ? 'A modest shelf. Modesty suits you.'
      : pct < 50 ? 'The cabinet fills. The dusting grows. Thank you.'
        : 'More brass than a regimental band. Insufferable.';

  return (
    <div class="screen">
      <TopBar title="Trophy cabinet" backTo="" />
      <main class="content content--narrow">
        {n ? (
          <div class="podrick-says">
            <Podrick pose="trophy" size={88} />
            <div class="bubble">{line}</div>
          </div>
        ) : (
          <Scene id="empty-trophies" class="empty-scene">
            <div class="podrick-says">
              <Podrick pose="peek" size={88} />
              <div class="bubble">{line}</div>
            </div>
          </Scene>
        )}
        {profiles.length > 1 && (
          <div class="who-row" role="group" aria-label="Choose player">
            {profiles.map((x) => (
              <button class="who-chip" aria-pressed={x.id === p.id} onClick={() => setWho(x.id)}>
                <Avatar profile={x} size={30} /><span>{x.name}</span>
              </button>
            ))}
          </div>
        )}
        <section class="panel tro-summary" aria-label="Summary">
          <div class="tro-summary__count"><strong>{n}</strong><span>of {list.length} trophies</span></div>
          <div class="tro-bar" role="progressbar" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={n} aria-label={`${n} of ${list.length} unlocked`}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <div class="tro-summary__foot">
            <Segmented<Filter> label="Show" value={filter} onChange={setFilter}
              options={[{ id: 'all', label: 'All' }, { id: 'won', label: 'Won' }, { id: 'locked', label: 'Locked' }]} />
            <a class="btn btn--small" href="#/wardrobe">Wardrobe: unlockables</a>
          </div>
        </section>
        {TROPHY_GROUPS.map((g) => {
          const all = list.filter((t) => t.group === g.id).filter((t) => filter === 'all' || (filter === 'won') === !!got[t.id])
            .sort((a, b) => (got[b.id] ? 1 : 0) - (got[a.id] ? 1 : 0) || (got[b.id] ?? 0) - (got[a.id] ?? 0));
          if (!all.length) return null;
          const LIMIT = 6;
          const open = expanded[g.id] || filter === 'won' || all.length <= LIMIT + 2;
          const items = open ? all : all.slice(0, LIMIT);
          const have = list.filter((t) => t.group === g.id && got[t.id]).length;
          const total = list.filter((t) => t.group === g.id).length;
          return (
            <section class="tro-group" aria-labelledby={`tg-${g.id}`}>
              <h2 id={`tg-${g.id}`}>{g.name} <span class="tro-group__n">{have}/{total}</span></h2>
              <ul class="tro-grid">
                {items.map((t) => {
                  const on = !!got[t.id];
                  const prog = !on && t.progress ? t.progress(ctx) : null;
                  const game = t.gameId ? getGame(t.gameId) : undefined;
                  return (
                    <li class={`tro-card ${on ? 'is-on' : 'is-off'}`}>
                      <TrophyMedal trophy={t} unlocked={on} size={52} />
                      <div class="tro-card__text">
                        <strong>{t.title}</strong>
                        <span class="tro-card__line">{on ? t.line : t.how}</span>
                        {on && <span class="tro-card__date">{new Date(got[t.id]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}{game ? ` · ${game.name}` : ''}</span>}
                        {prog && prog[1] > 1 && prog[0] > 0 && (
                          <span class="tro-prog" aria-label={`${prog[0]} of ${prog[1]}`}>
                            <span class="tro-bar tro-bar--small"><span style={{ width: `${Math.round((100 * prog[0]) / prog[1])}%` }} /></span>
                            <span class="tro-prog__n">{prog[0]}/{prog[1]}</span>
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {all.length > items.length && (
                <button class="btn btn--small tro-more" onClick={() => setExpanded({ ...expanded, [g.id]: true })}>Show all {all.length}</button>
              )}
            </section>
          );
        })}
      </main>
    </div>
  );
}
