import { useStore } from '@/core/store';
import { allGames } from '@/core/registry';
import { activeIdStore, dataStore, profilesStore, readData, type ProfileData } from '@/core/profiles';
import { dailyDifficulty, dailyGames, didDaily, familyDailyStreak, personalDailyStreak, weekLedger } from '@/core/daily';
import { todayKey } from '@/core/rng';
import { Avatar } from '@/ui/Avatar';
import { GameVignette } from '@/ui/art/Art';
import { WaxSeal } from '@/ui/art/Ornaments';
import { useArtChain } from '@/ui/art/probe';
import { scenePath } from '@/ui/art/paths';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Home: today's daily puzzles, who has done them, streaks, and this week's ledger. */
export function TodayPanel() {
  const profiles = useStore(profilesStore);
  const active = useStore(activeIdStore);
  const activeData = useStore(dataStore);
  const today = todayKey();
  const datas: { id: string; data: ProfileData }[] = profiles.map((p) => ({ id: p.id, data: p.id === active ? activeData : readData(p.id) }));
  const byId = new Map(datas.map((x) => [x.id, x.data]));
  const games = dailyGames(allGames());
  const scene = useArtChain([scenePath('today')]);
  if (!games.length) return null;
  const mine = active ? byId.get(active) : undefined;
  const myStreak = mine ? personalDailyStreak(mine, today) : 0;
  const house = profiles.length > 1 ? familyDailyStreak(datas.map((d) => d.data), today) : 0;
  const doneCount = mine ? games.filter((g) => didDaily(mine, g.id, today)).length : 0;
  const ledger = weekLedger(datas).filter((r) => r.played || r.dailies);
  const dateLabel = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section class="panel today" aria-labelledby="today-h">
      <header class={`today__head ${scene ? 'has-scene' : ''}`}>
        {scene && <img class="today__scene" src={scene} alt="" aria-hidden="true" />}
        <div>
          <h2 id="today-h">Today’s papers</h2>
          <span class="muted small">{dateLabel} · one puzzle each, the same for the whole house</span>
        </div>
        <span class={`today__count-wrap ${doneCount === games.length ? 'is-sealed' : ''}`}>
          {doneCount === games.length && <WaxSeal size={58} />}
          <span class="today__count" aria-label={`${doneCount} of ${games.length} done`}>{doneCount}/{games.length}</span>
        </span>
      </header>
      <ul class="today__list">
        {games.map((g) => {
          const href = g.daily ? `#/play/${g.id}` : `#/play/${g.id}?daily=1`;
          const diffIds = (g.difficulties ?? []).map((d) => d.id).filter((x) => !/custom|practice|daily/.test(x));
          const dk = dailyDifficulty(diffIds, today);
          const dl = g.difficulties?.find((d) => d.id === dk)?.label;
          const meDone = mine ? didDaily(mine, g.id, today) : false;
          return (
            <li class={`today__item ${meDone ? 'is-done' : ''}`}>
              <a class="today__link" href={href} aria-label={`${g.name} daily${dl ? `, ${dl}` : ''}${meDone ? ', done' : ''}`}>
                <span class="today__icon" aria-hidden="true"><GameVignette game={g} /></span>
                <span class="today__name">
                  <strong>{g.name}</strong>
                  <span class="muted small">{meDone ? 'Done. Tomorrow, another.' : dl ? `Today: ${dl}` : 'Today’s word'}</span>
                </span>
              </a>
              <span class="today__who" aria-label="Done today by">
                {profiles.map((p) => {
                  const done = didDaily(byId.get(p.id)!, g.id, today);
                  return (
                    <span class={`today__dot ${done ? 'is-done' : ''}`} title={`${p.name}: ${done ? 'done' : 'not yet'}`}>
                      <Avatar profile={p} size={22} />
                      {done && <svg class="today__tick" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5l2.2 2.2L9.5 3.5" /></svg>}
                      <span class="sr-only">{p.name} {done ? 'done' : 'not yet'}</span>
                    </span>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ul>
      <div class="today__streaks">
        <span><strong>{plural(myStreak, 'day')}</strong> your streak</span>
        {profiles.length > 1 && <span><strong>{plural(house, 'day')}</strong> whole house, every member</span>}
      </div>
      {ledger.length > 0 && (
        <div class="today__ledger">
          <h3>This week’s ledger</h3>
          <ol>
            {ledger.slice(0, 6).map((r, i) => {
              const p = profiles.find((x) => x.id === r.id)!;
              return (
                <li class={i === 0 ? 'is-top' : ''}>
                  <span class="today__rank">{i + 1}</span>
                  <Avatar profile={p} size={24} />
                  <span class="today__lname">{p.name}</span>
                  <span class="muted small">{plural(r.wins, 'win')} · {r.dailies} {r.dailies === 1 ? 'daily' : 'dailies'}</span>
                  <strong class="today__pts">{r.points}</strong>
                </li>
              );
            })}
          </ol>
          <p class="muted small today__rule">3 points a win, 1 a draw, 2 a daily. Resets on Monday, like hope.</p>
        </div>
      )}
    </section>
  );
}
