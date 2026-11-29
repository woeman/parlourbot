import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getGame, type GameModule } from '@/core/registry';
import type { GameContext } from '@/core/context';
import { recordResult, getFlag, setFlag, getSave, putSave, activeIdStore, type ResultSummary } from '@/core/profiles';
import { useStore } from '@/core/store';
import { say, hush } from '@/podrick/speech';
import { Podrick, type PodrickPose } from '@/podrick/Podrick';
import { TopBar } from '@/ui/TopBar';
import { IconBulb, IconHelp } from '@/ui/icons';
import { Modal } from '@/ui/Modal';
import { TutorialRunner } from '@/tutorial/TutorialRunner';
import { tutorialBus } from '@/tutorial/bus';
import { fmtTime } from '@/ui/format';
import { go } from './router';
import { settingsStore } from '@/core/settings';

interface ResultState {
  title: string;
  body?: string;
  summary?: ResultSummary;
  pose?: PodrickPose;
  actions?: { label: string; primary?: boolean; onClick: () => void }[];
}

export function GameScreen({ gameId, startTutorial }: { gameId: string; startTutorial?: boolean }) {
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
      say(`Welcome to ${def!.name}! Shall I show you how it works? It only takes a minute.`, 'wave', {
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
      record: (r) => (tutorial ? { newBestTime: false, newBestScore: false, streak: 0 } : recordResult(gameId, r)),
      showResult: (o) => setResult(o),
      setHint: (fn) => { hintFn.current = fn; },
      emit: (event, data) => tutorialBus.emit(event, data),
      save: (state) => { if (!tutorial) putSave(gameId, state); },
      restore: <T,>() => (tutorial ? undefined : getSave<T>(gameId)),
      setToolbar: (n) => setToolbar(n),
    };
  }, [def, tutorial, mountKey, profileId]);

  if (!def) return <Missing />;
  const Game = mod?.default;

  const onHint = () => {
    const t = hintFn.current?.();
    if (t) say(t, 'think');
    else if (!hintFn.current) say('Hmm. No hints for this one, I am afraid. Trust your instincts!', 'think');
  };

  return (
    <div class="screen" data-room={def.room}>
      <TopBar
        title={def.name}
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
        {err && <p>Sorry, this game could not be loaded. {err}</p>}
        {!mod && !err && <p class="center" style={{ opacity: 0.7 }}>Setting up the table…</p>}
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
            if (completed) setTimeout(() => say('Splendid. You are ready for a proper game. Good luck!', 'cheer'), 50);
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
  if (s.newBestTime) lines.push('A new personal best time!');
  if (s.newBestScore) lines.push('A new personal best score!');
  if (s.streak > 1) lines.push(`Winning streak: ${s.streak}`);
  if (s.dailyStreak) lines.push(`Daily streak: ${s.dailyStreak} day${s.dailyStreak === 1 ? '' : 's'}`);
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
        <p>Podrick has searched every cupboard and cannot find that game.</p>
        <button class="btn btn--primary" onClick={() => go('')}>Back to the hall</button>
      </main>
    </div>
  );
}

export { fmtTime };
