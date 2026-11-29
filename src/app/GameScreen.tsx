import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getGame, type GameModule } from '@/core/registry';
import type { GameContext } from '@/core/context';
import { recordResult, getFlag, setFlag, getSave, putSave, getStats, getDaily, activeIdStore, type ResultSummary } from '@/core/profiles';
import { useStore } from '@/core/store';
import { say, hush } from '@/podrick/speech';
import { Podrick, type PodrickPose } from '@/podrick/Podrick';
import { TopBar } from '@/ui/TopBar';
import { IconBulb, IconHelp } from '@/ui/icons';
import { Modal } from '@/ui/Modal';
import { TutorialRunner } from '@/tutorial/TutorialRunner';
import { tutorialBus, TUTORIAL_HINT_EVENT } from '@/tutorial/bus';
import { fmtTime } from '@/ui/format';
import { go } from './router';
import { settingsStore } from '@/core/settings';
import { recordHeadToHead } from '@/core/h2h';
import { todayKey } from '@/core/rng';

interface ResultState {
  title: string;
  body?: string;
  summary?: ResultSummary;
  pose?: PodrickPose;
  actions?: { label: string; primary?: boolean; onClick: () => void }[];
}

export function GameScreen({ gameId, startTutorial, daily = false }: { gameId: string; startTutorial?: boolean; daily?: boolean }) {
  const def = getGame(gameId);
  const [mod, setMod] = useState<GameModule | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tutorial, setTutorial] = useState(!!startTutorial);
  const [mountKey, setMountKey] = useState(0);
  const [toolbar, setToolbar] = useState<ComponentChildren>(null);
  const [result, setResult] = useState<ResultState | null>(null);
  const hintFn = useRef<(() => string | null) | null>(null);
  const profileId = useStore(activeIdStore);

  useEffect(() => {
    if (!def?.load) return;
    def.load().then(setMod).catch((e) => setErr(String(e)));
  }, [gameId]);

  // Offer the tutorial the first time
  useEffect(() => {
    if (!mod || tutorial) return;
    const key = `tut:${gameId}`;
    if (!getFlag(key)) {
      say(`${def!.name}. Shall I show you how to play? One minute. You won't get it back.`, 'wave', {
        actions: [
          { label: 'No thanks', onClick: () => { setFlag(key); hush(); } },
          { label: 'Show me how', primary: true, onClick: () => beginTutorial() },
        ],
      });
    }
    return () => hush();
  }, [mod]);

  const beginTutorial = () => {
    hush();
    setResult(null);
    setTutorial(true);
    setMountKey((k) => k + 1);
  };

  const ctx: GameContext | null = useMemo(() => {
    if (!def) return null;
    return {
      game: def,
      inTutorial: tutorial,
      say: (text, pose, opts) => {
        if (tutorial) return;
        // "Quiet" Podrick only speaks when it matters (hints and results still come through).
        if (settingsStore.get().chattiness === 'quiet' && !opts?.important) return;
        say(text, pose, opts);
      },
      daily: daily && !tutorial,
      record: (r) => (tutorial ? { newBestTime: false, newBestScore: false, streak: 0 }
        : recordResult(gameId, daily && !def.daily && !r.daily && r.outcome !== 'abandon' ? { ...r, daily: todayKey() } : r)),
      recordHeadToHead: (r) => { if (!tutorial) recordHeadToHead(gameId, r); },
      showResult: (o) => setResult(o),
      setHint: (fn) => { hintFn.current = fn; },
      emit: (event, data) => tutorialBus.emit(event, data),
      save: (state) => { if (!tutorial) putSave(gameId, state); },
      restore: <T,>() => (tutorial ? undefined : getSave<T>(gameId)),
      setToolbar: (n) => setToolbar(n),
      getStats: () => structuredClone(getStats(gameId)),
      getDaily: () => structuredClone(getDaily(gameId)),
    };
  }, [def, tutorial, mountKey, profileId, daily]);

  if (!def) return <Missing />;
  const Game = mod?.default;

  const onHint = () => {
    if (tutorial) {
      // never clobber the lesson bubble: the runner shows the hint inside the current step
      const t = hintFn.current?.();
      tutorialBus.emit(TUTORIAL_HINT_EVENT, t ?? 'Just follow the lesson for now. Hints come later, like regrets.');
      return;
    }
    const t = hintFn.current?.();
    if (t) say(t, 'think');
    else if (!hintFn.current) say('No hints for this one. You are on your own. As are we all.', 'think');
  };

  return (
    <div class="screen" data-room={def.room}>
      <TopBar
        title={daily && !tutorial ? `${def.name}: daily` : def.name}
        backTo={`room/${def.room}`}
        right={
          <>
            <button class="iconbtn" aria-label="Hint" title="Hint from Podrick" onClick={onHint} data-tut="hint"><IconBulb /></button>
            <button class="iconbtn" aria-label="How to play" title="How to play" onClick={beginTutorial}><IconHelp /></button>
          </>
        }
      />
      <main class="content">
        {toolbar && <div class="gamebar">{toolbar}</div>}
        {err && <p>Sorry, this game would not load. It is sulking. ({err})</p>}
        {!mod && !err && <p class="center" style={{ opacity: 0.7 }}>Setting up the table. Dusting it, too…</p>}
        {Game && ctx && <Game key={`${mountKey}-${profileId}`} ctx={ctx} />}
        {/* room for Podrick's bubble so it never covers the last row */}
        <div style={{ height: '120px' }} />
      </main>
      {tutorial && mod && (
        <TutorialRunner
          key={mountKey}
          script={mod.tutorial}
          onDone={(completed) => {
            setFlag(`tut:${gameId}`);
            setTutorial(false);
            setResult(null);
            setMountKey((k) => k + 1);
            if (completed) setTimeout(() => say('There. You now know everything I know. Sobering. On to a real game.', 'bow'), 50);
          }}
        />
      )}
      {result && (
        <Modal onClose={() => setResult(null)} label={result.title}>
          <div class="modal__podrick"><Podrick pose={result.pose ?? 'cheer'} size={110} /></div>
          <h2>{result.title}</h2>
          {result.body && <p class="center">{result.body}</p>}
          {result.summary && <SummaryLines s={result.summary} />}
          <div class="modal__actions">
            {(result.actions ?? [{ label: 'Close', primary: true, onClick: () => setResult(null) }]).map((a) => (
              <button class={`btn ${a.primary ? 'btn--primary' : ''}`} onClick={() => { setResult(null); a.onClick(); }}>{a.label}</button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function SummaryLines({ s }: { s: ResultSummary }) {
  const lines: string[] = [];
  if (s.newBestTime) lines.push('A new best time. I am briefly impressed.');
  if (s.newBestScore) lines.push('A new best score. Try not to gloat.');
  if (s.streak > 1) lines.push(`Winning streak: ${s.streak}. It won't last. Enjoy it.`);
  if (s.dailyStreak) lines.push(`Daily streak: ${s.dailyStreak} day${s.dailyStreak === 1 ? '' : 's'} in a row`);
  if (s.ratingAfter != null && s.ratingBefore != null) {
    const d = Math.round(s.ratingAfter - s.ratingBefore);
    lines.push(`Rating: ${Math.round(s.ratingAfter)} (${d >= 0 ? '+' : ''}${d})`);
  }
  if (!lines.length) return null;
  return <ul class="center" style={{ listStyle: 'none', padding: 0, margin: '8px 0' }}>{lines.map((l) => <li>{l}</li>)}</ul>;
}

function Missing() {
  return (
    <div class="screen">
      <TopBar title="Not found" backTo="" />
      <main class="content center">
        <Podrick pose="oops" size={120} />
        <p>I searched every cupboard and behind the piano. That game is not here. Possibly it never was.</p>
        <button class="btn btn--primary" onClick={() => go('')}>Back to the hall</button>
      </main>
    </div>
  );
}

export { fmtTime };
