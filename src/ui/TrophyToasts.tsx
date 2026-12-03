import { useEffect } from 'preact/hooks';
import { useStore } from '@/core/store';
import { trophyToastStore, dismissToast, type TrophyToast } from '@/core/trophies';
import { profilesStore } from '@/core/profiles';
import { go } from '@/app/router';
import { playSound } from './sound';
import { TrophyMedal } from './TrophyMedal';
import { Podrick } from '@/podrick/Podrick';
import { TierToastList } from './TierToasts';
import { tierToastStore } from '@/core/tierWatch';
import { registerToastStore } from '@/core/register';
import { RegisterToastList } from '@/app/extras/RegisterPanel';

/** Little brass plaques that slide in when someone unlocks a trophy. Mounted once in App. */
export function TrophyToasts() {
  const q = useStore(trophyToastStore);
  const tiers = useStore(tierToastStore);
  const regs = useStore(registerToastStore);
  if (!q.length && !tiers.length && !regs.length) return null;
  return (
    <div class="trophy-toasts" aria-live="polite">
      <RegisterToastList />
      <TierToastList />
      {q.slice(-2).map((t) => <Toast key={t.id} t={t} />)}
    </div>
  );
}

function Toast({ t }: { t: TrophyToast }) {
  const who = useStore(profilesStore).find((p) => p.id === t.profileId);
  useEffect(() => {
    playSound('ui-fanfare');
    const h = setTimeout(() => dismissToast(t.id), 7000);
    return () => clearTimeout(h);
  }, [t.id]);
  return (
    <button class="trophy-toast" onClick={() => { dismissToast(t.id); go('trophies'); }} aria-label={`Trophy unlocked${who ? ` for ${who.name}` : ''}: ${t.trophy.title}. ${t.trophy.line}`}>
      <Podrick pose="trophy" size={52} label="" animate={false} />
      <span class="trophy-toast__text">
        <span class="trophy-toast__kicker">Trophy{who ? ` for ${who.name}` : ''}{t.more ? ` (+${t.more} more)` : ''}</span>
        <strong>{t.trophy.title}</strong>
        <span class="trophy-toast__line">{t.trophy.line}</span>
      </span>
      <TrophyMedal trophy={t.trophy} unlocked size={48} />
    </button>
  );
}
