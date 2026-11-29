import { useEffect } from 'preact/hooks';
import { useStore } from '@/core/store';
import { dataStore } from '@/core/profiles';
import { getGame } from '@/core/registry';
import { lastPromotionStore } from '@/core/tierWatch';
import { tierAt, tierOf } from '@/core/tiers';
import { TierBadge, TierProgress } from '@/ui/TierBadge';

/**
 * In the result dialog: the game's rank and the bar towards the next one, with the promotion note
 * if this result earned one. Shows only after a real ctx.record for this game (never in tutorials).
 */
export function ResultTier({ gameId }: { gameId: string }) {
  const last = useStore(lastPromotionStore);
  const data = useStore(dataStore);
  useEffect(() => () => lastPromotionStore.set(null), []);
  const def = getGame(gameId);
  if (!def || last?.gameId !== gameId) return null;
  const t = tierOf(def, data);
  const promo = last.promotion;
  return (
    <div class={`result-tier ${promo ? 'is-promoted' : ''}`}>
      <TierBadge tier={t.tier} size={44} label={false} />
      <div class="result-tier__text">
        <span class="result-tier__name">{promo ? 'Promoted: ' : 'Rank: '}<strong>{tierAt(t.tier).name}</strong></span>
        {promo && <span class="result-tier__promo">{tierAt(promo.to).line}</span>}
        <TierProgress info={t} compact />
      </div>
    </div>
  );
}
