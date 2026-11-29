import "./cards.css";
import type { BotLevel } from '@/core/registry';

/** Choose an opponent. Shows the bot's name, approximate rating (optional) and blurb. */
export function BotPicker({ bots, value, onChange, showRating = true }: {
  bots: BotLevel[]; value: string; onChange: (id: string) => void; showRating?: boolean;
}) {
  return (
    <div class="botpicker" role="radiogroup" aria-label="Opponent">
      {bots.map((b) => (
        <button type="button" role="radio" aria-checked={b.id === value} class={`botpicker__opt ${b.id === value ? 'is-on' : ''}`} onClick={() => onChange(b.id)}>
          <strong>{b.name}</strong>
          {showRating && <span class="botpicker__rating">~{b.rating}</span>}
          <small>{b.blurb}</small>
        </button>
      ))}
    </div>
  );
}
