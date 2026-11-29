import { useEffect } from 'preact/hooks';
import { useStore } from '@/core/store';
import { tierToastStore, dismissTierToast, type TierToast } from '@/core/tierWatch';
import { HOUSE_KEY, tierAt } from '@/core/tiers';
import { profilesStore } from '@/core/profiles';
import { getGame } from '@/core/registry';
import { go } from '@/app/router';
import { playSound } from './sound';
import { TierBadge } from './TierBadge';

/** Promotion notes, shown in the trophy toast stack (see TrophyToasts). */
export function TierToastList() {
  const q = useStore(tierToastStore);
  return <>{q.slice(-2).map((t) => <Toast key={t.id} t={t} />)}</>;
}


function Toast({ t }: { t: TierToast }) {
  const who = useStore(profilesStore).find((p) => p.id === t.profileId);
  const tier = tierAt(t.to);
  const where = t.key === HOUSE_KEY ? 'House tier' : getGame(t.key)?.name ?? t.key;
  useEffect(() => {
    playSound('chime');
    const h = setTimeout(() => dismissTierToast(t.id), 8000);
    return () => clearTimeout(h);
  }, [t.id]);
  return (
    <button class="tier-toast" onClick={() => { dismissTierToast(t.id); go('stats'); }}
      aria-label={`Promotion${who ? ` for ${who.name}` : ''}, ${where}: ${tier.name}. ${tier.line}`}>
      <TierBadge tier={t.to} size={46} label={false} />
      <span class="tier-toast__text">
        <span class="tier-toast__kicker">Promoted{who ? `: ${who.name}` : ''} · {where}</span>
        <strong>{tier.name}</strong>
        <span class="tier-toast__line">{tier.line}</span>
      </span>
    </button>
  );
}
