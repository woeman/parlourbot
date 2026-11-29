import { useStore } from '@/core/store';
import { dataStore } from '@/core/profiles';
import { BOARD_STYLES, CARD_BACKS, chooseWardrobe, isUnlocked, wardrobeStore, type WardrobeItem } from '@/core/wardrobe';
import { trophyList } from '@/core/trophies';
import { PlayingCard } from '@/cards/PlayingCard';
import { TopBar } from '@/ui/TopBar';
import { Podrick } from '@/podrick/Podrick';
import { say } from '@/podrick/speech';

function needs(item: WardrobeItem): string {
  if (!item.unlock) return '';
  if ('count' in item.unlock) return `Unlock with ${item.unlock.count} trophies`;
  const id = item.unlock.trophy;
  const t = trophyList().find((x) => x.id === id);
  return t ? `Unlock: ${t.title}. ${t.how}` : 'Unlock with a trophy';
}

export function BoardSwatch() {
  // a corner of a board with two pieces, drawn only from the board tokens
  const sq = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++)
    sq.push(<rect x={8 + c * 16} y={8 + r * 16} width="16" height="16" fill={(r + c) % 2 ? 'var(--board-dark)' : 'var(--board-light)'} />);
  return (
    <svg viewBox="0 0 80 80" class="wr-board" aria-hidden="true">
      <rect x="1" y="1" width="78" height="78" rx="5" fill="var(--board-frame)" />
      <rect x="6.5" y="6.5" width="67" height="67" fill="none" stroke="var(--board-line)" stroke-width="1.2" />
      {sq}
      <circle cx="32" cy="32" r="6" fill="var(--piece-light)" stroke="var(--piece-rim)" stroke-width="1.2" />
      <circle cx="48" cy="48" r="6" fill="var(--piece-dark)" stroke="var(--piece-rim)" stroke-width="1.2" />
    </svg>
  );
}

export function Wardrobe() {
  const data = useStore(dataStore);
  const w = useStore(wardrobeStore);
  const tro = data.trophies ?? {};
  const pickBack = (it: WardrobeItem) => {
    if (!isUnlocked(it, tro)) return say(`${it.name} is locked. ${needs(it)}`, 'think');
    chooseWardrobe({ cardBack: it.id });
    say(`${it.name}. ${it.line}`, 'bow');
  };
  const pickBoard = (it: WardrobeItem) => {
    if (!isUnlocked(it, tro)) return say(`${it.name} is locked. ${needs(it)}`, 'think');
    chooseWardrobe({ boardStyle: it.id });
    say(`${it.name}. ${it.line}`, 'bow');
  };
  return (
    <div class="screen">
      <TopBar title="Wardrobe" backTo="" />
      <main class="content content--narrow">
        <div class="podrick-says">
          <Podrick pose="bow" size={88} />
          <div class="bubble">Card backs and boards, unlocked by trophies. Choose one. It changes nothing important. Few things do.</div>
        </div>
        <section class="panel wr-sec" aria-labelledby="wr-cards">
          <h2 id="wr-cards">Card backs</h2>
          <ul class="wr-grid">
            {CARD_BACKS.map((it) => {
              const open = isUnlocked(it, tro);
              const on = w.cardBack === it.id;
              return (
                <li>
                  <button class={`wr-item ${on ? 'is-on' : ''} ${open ? '' : 'is-locked'}`} aria-pressed={on} onClick={() => pickBack(it)}
                    aria-label={`${it.name}${open ? '' : ', locked'}${on ? ', in use' : ''}`}>
                    <span class="wr-item__art" data-card-back={it.id} style={{ '--card-w': '64px' }}><PlayingCard faceUp={false} label="" flipAnim={false} /></span>
                    <strong>{it.name}</strong>
                    <span class="wr-item__line">{open ? it.line : needs(it)}</span>
                    {on && <span class="badge">In use</span>}
                    {!open && <span class="wr-lock" aria-hidden="true">Locked</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <section class="panel wr-sec" aria-labelledby="wr-boards">
          <h2 id="wr-boards">Board styles</h2>
          <p class="muted small" style={{ marginTop: '0' }}>Board games adopt these as they are refitted. The joiner is slow.</p>
          <ul class="wr-grid">
            {BOARD_STYLES.map((it) => {
              const open = isUnlocked(it, tro);
              const on = w.boardStyle === it.id;
              return (
                <li>
                  <button class={`wr-item ${on ? 'is-on' : ''} ${open ? '' : 'is-locked'}`} aria-pressed={on} onClick={() => pickBoard(it)}
                    aria-label={`${it.name}${open ? '' : ', locked'}${on ? ', in use' : ''}`}>
                    <span class="wr-item__art" data-board-style={it.id}><BoardSwatch /></span>
                    <strong>{it.name}</strong>
                    <span class="wr-item__line">{open ? it.line : needs(it)}</span>
                    {on && <span class="badge">In use</span>}
                    {!open && <span class="wr-lock" aria-hidden="true">Locked</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
    </div>
  );
}
