// The online leaderboards: private groups joined by a 6-letter code, a board for each game and the House Cup.
import { useEffect, useState } from 'preact/hooks';
import { useStore } from '@/core/store';
import { activeIdStore, profilesStore, type Profile } from '@/core/profiles';
import { getGame, type GameDef } from '@/core/registry';
import { tierAt } from '@/core/tiers';
import { onlineConfigured } from '@/core/online/config';
import { api, OnlineError } from '@/core/online/api';
import { createGroup, joinGroup, leaveGroup, linksStore, pushProfile } from '@/core/online/link';
import { headline, normaliseCode, overallOrder, type Board, type BoardPlayer, type GameLine } from '@/core/online/snapshot';
import { Segmented } from '@/ui/Segmented';
import { Avatar } from '@/ui/Avatar';
import { TierBadge, TierChip } from '@/ui/TierBadge';
import { fmtTime } from '@/ui/format';
import { Podrick } from '@/podrick/Podrick';

const RANK_NAMES = ['First', 'Second', 'Third'];
function Rank({ i }: { i: number }) {
  return <span class={`lb-rank lb-rank--${Math.min(i, 3)}`} aria-label={RANK_NAMES[i] ?? `${i + 1}th`}>{i + 1}</span>;
}
const asProfile = (p: BoardPlayer): Profile => ({ id: p.id, name: p.name, avatar: p.avatar ?? 0, colour: p.colour ?? '#777777', createdAt: 0 });
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** A join code passed in the link, e.g. #/leaderboard?join=ABCDEF */
export function joinCodeFromHash(hash = typeof location !== 'undefined' ? location.hash : ''): string | null {
  const q = hash.split('?')[1];
  return q ? normaliseCode(new URLSearchParams(q).get('join') ?? '') : null;
}

export function OnlineBoard() {
  const active = useStore(activeIdStore);
  const profiles = useStore(profilesStore);
  const links = useStore(linksStore);
  const me = profiles.find((p) => p.id === active) ?? null;
  const link = me ? links[me.id] : undefined;

  if (!onlineConfigured()) {
    return (
      <div class="podrick-says">
        <Podrick pose="sigh" size={84} />
        <div class="bubble">The telegraph to the outside world has not been connected in this copy of the house. Family on this device only, I'm afraid.</div>
      </div>
    );
  }
  if (!me) {
    return (
      <div class="podrick-says">
        <Podrick pose="point" size={84} />
        <div class="bubble">Choose who you are first.
          <div class="bubble__actions"><a class="btn btn--small btn--primary" href="#/profiles">Players</a></div>
        </div>
      </div>
    );
  }
  return link ? <GroupBoard me={me} /> : <JoinOrCreate me={me} />;
}

function JoinOrCreate({ me }: { me: Profile }) {
  const [code, setCode] = useState(joinCodeFromHash() ?? '');
  const [name, setName] = useState(`${me.name}'s lot`);
  const [busy, setBusy] = useState<'' | 'join' | 'create'>('');
  const [err, setErr] = useState('');
  const go = async (kind: 'join' | 'create') => {
    setErr('');
    const c = normaliseCode(code);
    if (kind === 'join' && !c) { setErr('A code is six letters and numbers, like K7QX2M.'); return; }
    setBusy(kind);
    try {
      if (kind === 'join') await joinGroup(me.id, c!);
      else await createGroup(me.id, name);
    } catch (e) { setErr(errText(e)); } finally { setBusy(''); }
  };
  return (
    <section class="panel online" aria-label="Join an online group">
      <div class="podrick-says">
        <Podrick pose="point" size={72} />
        <div class="bubble">Compare scores with people in other houses. Start a group and send them its code, or join one you've been given. Misery shared is misery ranked.</div>
      </div>
      <div class="online__forms">
        <form class="online__form" onSubmit={(e) => { e.preventDefault(); go('join'); }}>
          <h3>Join a group</h3>
          <label class="family__pick"><span>Group code</span>
            <input class="input online__code-input" value={code} maxLength={9} autocomplete="off" autocapitalize="characters" spellcheck={false}
              placeholder="K7QX2M" onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
          </label>
          <button class="btn btn--primary" type="submit" disabled={!!busy}>{busy === 'join' ? 'Joining…' : `Join as ${me.name}`}</button>
        </form>
        <form class="online__form" onSubmit={(e) => { e.preventDefault(); go('create'); }}>
          <h3>Start a group</h3>
          <label class="family__pick"><span>Group name</span>
            <input class="input" value={name} maxLength={40} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <button class="btn" type="submit" disabled={!!busy || !name.trim()}>{busy === 'create' ? 'Starting…' : 'Start it'}</button>
        </form>
      </div>
      {err && <p class="online__err" role="alert">{err}</p>}
      <p class="muted small">Only people with the code can see the group. It shows your player name, colour and game records, nothing else. No email, no sign-in. You can leave at any time and your line is deleted.</p>
    </section>
  );
}

type View = 'overall' | 'game';

function GroupBoard({ me }: { me: Profile }) {
  const links = useStore(linksStore);
  const link = links[me.id]!;
  const [board, setBoard] = useState<Board | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<View>('overall');
  const [copied, setCopied] = useState('');
  const [leaving, setLeaving] = useState(false);

  const refresh = async () => {
    setLoading(true);
    setErr('');
    try {
      await pushProfile(me.id).catch((e) => { if (!(e instanceof OnlineError) || e.offline) throw e; });
      const b = await api.board(link.code);
      if (!b) setErr('That group no longer exists. Leave it and start another.');
      setBoard(b);
    } catch (e) { setErr(errText(e)); } finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, [link.code, me.id]);

  const invite = () => `${location.href.split('#')[0]}#/leaderboard?join=${link.code}`;
  const copy = async (what: 'code' | 'link') => {
    const text = what === 'code' ? link.code : invite();
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 2000); }
    catch { setCopied(''); window.prompt?.('Copy this:', text); }
  };
  const share = async () => {
    const data = { title: 'Parlour Bot', text: `Join my Parlour Bot group "${link.groupName}". Code ${link.code}`, url: invite() };
    try { if (navigator.share) await navigator.share(data); else await copy('link'); } catch { /* cancelled */ }
  };
  const leave = async () => {
    try { await leaveGroup(me.id); } catch (e) { setErr(errText(e)); setLeaving(false); }
  };

  return (
    <section class="panel online" aria-label={`Online group ${link.groupName}`}>
      <div class="online__head">
        <div>
          <h3 class="online__group">{board?.name ?? link.groupName}</h3>
          <p class="muted small">Code <strong class="online__code">{link.code}</strong> · {board ? `${board.players.length} member${board.players.length === 1 ? '' : 's'}` : '…'}</p>
        </div>
        <div class="online__actions">
          <button class="btn btn--small" type="button" onClick={() => copy('code')}>{copied === 'code' ? 'Copied' : 'Copy code'}</button>
          <button class="btn btn--small" type="button" onClick={share}>{copied === 'link' ? 'Link copied' : 'Invite'}</button>
          <button class="btn btn--small" type="button" onClick={refresh} disabled={loading}>{loading ? 'Fetching…' : 'Refresh'}</button>
        </div>
      </div>
      {err && <p class="online__err" role="alert">{err}</p>}
      {board && (
        <>
          <Segmented<View> label="Online view" value={view} onChange={setView}
            options={[{ id: 'overall', label: 'House Cup' }, { id: 'game', label: 'Each game' }]} />
          {view === 'overall' ? <Cup board={board} meId={link.player} /> : <ByGame board={board} meId={link.player} />}
        </>
      )}
      <p class="muted small online__foot">
        Your scores upload after each game{link.lastPush ? `, last at ${new Date(link.lastPush).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}.{' '}
        {leaving
          ? <>Leave and delete your line? <button class="linklike" type="button" onClick={leave}>Yes, leave</button> · <button class="linklike" type="button" onClick={() => setLeaving(false)}>No</button></>
          : <button class="linklike" type="button" onClick={() => setLeaving(true)}>Leave this group</button>}
      </p>
    </section>
  );
}

function Cup({ board, meId }: { board: Board; meId: string }) {
  const rows = overallOrder(board.players);
  if (board.players.length < 2) {
    return (
      <div class="podrick-says">
        <Podrick pose="peek" size={72} />
        <div class="bubble">A group of one. Press Invite and send the code to someone. Anyone. I'm not fussy.</div>
      </div>
    );
  }
  return (
    <>
      <div class="table-scroll" tabIndex={0} role="region" aria-label="House Cup table">
        <table class="stat-table lb-table">
          <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">Cup</th><th scope="col">Firsts</th><th scope="col">House tier</th><th scope="col">Wins</th><th scope="col">Register</th></tr></thead>
          <tbody>
            {rows.map(({ p, cup }, i) => (
              <tr class={`${i === 0 ? 'is-leader' : ''} ${p.id === meId ? 'is-me' : ''}`}>
                <td><Rank i={i} /></td>
                <th scope="row"><span class="family__name"><Avatar profile={asProfile(p)} size={26} />{p.name}{p.id === meId ? ' (you)' : ''}</span></th>
                <td><strong>{cup.points}</strong></td>
                <td>{cup.firsts}</td>
                <td><TierChip tier={p.overall.house ?? 0} size={18} /></td>
                <td>{p.overall.wins ?? 0}</td>
                <td class="small">{p.overall.regName ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="muted small">The House Cup: in every game two or more of you have played, first place earns 10, then 7, 5, 4, 3, 2 and 1. Rated games rank by rating, the rest by service points. Being decent at many games beats grinding one.</p>
    </>
  );
}

function ByGame({ board, meId }: { board: Board; meId: string }) {
  const gameIds = [...new Set(board.players.flatMap((p) => Object.keys(p.games ?? {})))]
    .map((id) => getGame(id)).filter((g): g is GameDef => !!g).sort((a, b) => a.name.localeCompare(b.name));
  const [gid, setGid] = useState('');
  const [by, setBy] = useState('main');
  const g = gameIds.find((x) => x.id === gid) ?? gameIds[0];
  if (!g) return <p class="muted">Nobody here has finished a game yet. Admirable restraint.</p>;
  const rows = board.players.map((p) => ({ p, s: p.games?.[g.id] as Partial<GameLine> | undefined })).filter((x) => (x.s?.p ?? 0) > 0);
  const rated = rows.some((x) => x.s?.m === 'r');
  const timeKeys = orderKeys(g, [...new Set(rows.flatMap((x) => Object.keys(x.s?.bt ?? {})))]);
  const scoreKeys = orderKeys(g, [...new Set(rows.flatMap((x) => Object.keys(x.s?.sc ?? {})))]);
  const modes = [
    { id: 'main', label: rated ? 'Rating' : 'Service points' },
    { id: 'wins', label: 'Wins' },
    ...timeKeys.map((k) => ({ id: `t:${k}`, label: `Fastest${k === 'default' ? '' : ' ' + label(g, k)}` })),
    ...scoreKeys.map((k) => ({ id: `s:${k}`, label: `Best score${k === 'default' ? '' : ' ' + label(g, k)}` })),
  ];
  const mode = modes.find((m) => m.id === by) ?? modes[0];
  const val = (s: Partial<GameLine>): [number, string] => {
    if (mode.id.startsWith('t:')) { const v = s.bt?.[mode.id.slice(2)]; return [v == null ? Infinity : v, v == null ? '–' : fmtTime(v)]; }
    if (mode.id.startsWith('s:')) { const v = s.sc?.[mode.id.slice(2)]; return [v == null ? Infinity : -v, v == null ? '–' : v.toLocaleString()]; }
    if (mode.id === 'wins') return [-((s.w ?? 0) * 1000 + (s.p ? (s.w ?? 0) / s.p : 0)), String(s.w ?? 0)];
    return [-headline(s), `${s.v ?? 0}${s.pv ? '?' : ''}`];
  };
  const sorted = rows.slice().sort((a, b) => val(a.s!)[0] - val(b.s!)[0]);
  return (
    <div class="lb">
      <div class="lb__controls">
        <label class="family__pick"><span>Game</span>
          <select class="input" value={g.id} onChange={(e) => { setGid((e.target as HTMLSelectElement).value); setBy('main'); }}>
            {gameIds.map((x) => <option value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label class="family__pick"><span>Rank by</span>
          <select class="input" value={mode.id} onChange={(e) => setBy((e.target as HTMLSelectElement).value)}>
            {modes.map((m) => <option value={m.id}>{m.label}</option>)}
          </select>
        </label>
      </div>
      <ol class="lb__list">
        {sorted.map(({ p, s }, i) => (
          <li class={`lb__row ${i === 0 ? 'is-top' : ''} ${p.id === meId ? 'is-me' : ''}`}>
            <Rank i={i} />
            <Avatar profile={asProfile(p)} size={34} />
            <span class="lb__name">
              <strong class="lb__tier">{p.name}{p.id === meId ? ' (you)' : ''} <TierBadge tier={s!.t ?? 0} size={18} label={tierAt(s!.t ?? 0).name} /></strong>
              <span class="muted small">{tierAt(s!.t ?? 0).name} · {s!.p} played · {s!.p ? Math.round((100 * (s!.w ?? 0)) / s!.p!) : 0}% won{(s!.bs ?? 0) > 1 ? ` · best run ${s!.bs}` : ''}</span>
            </span>
            <span class="lb__val"><strong>{val(s!)[1]}</strong><span class="muted small">{mode.label.toLowerCase()}</span></span>
          </li>
        ))}
      </ol>
      {rated && mode.id === 'main' && <p class="muted small">A question mark means the rating is still provisional.</p>}
    </div>
  );
}

function label(def: GameDef, key: string): string {
  return def.difficulties?.find((x) => x.id === key)?.label ?? def.bots?.find((b) => b.id === key)?.name ?? key.replace(/[-_]/g, ' ');
}
function orderKeys(def: GameDef, keys: string[]): string[] {
  const order = def.difficulties?.map((d) => d.id) ?? [];
  return keys.slice().sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
}
