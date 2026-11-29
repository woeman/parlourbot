import "./cards.css";
import type { BotLevel } from '@/core/registry';
import { StaffPortrait } from '@/ui/art/StaffPortrait';
import { staffForBot } from '@/ui/art/paths';

/** Choose an opponent. Shows the bot's name, approximate rating (optional) and blurb, and the household staff's portraits. */
export function BotPicker({ bots, value, onChange, showRating = true }: {
  bots: BotLevel[]; value: string; onChange: (id: string) => void; showRating?: boolean;
}) {
  return (
    <div class="botpicker" role="radiogroup" aria-label="Opponent">
      {bots.map((b) => {
        const staff = staffForBot(b);
        return (
          <button type="button" role="radio" aria-checked={b.id === value} class={`botpicker__opt ${b.id === value ? 'is-on' : ''} ${staff ? 'botpicker__opt--staff' : ''}`} onClick={() => onChange(b.id)}>
            <strong>{b.name}</strong>
            {showRating && <span class="botpicker__rating">~{b.rating}</span>}
            <small>{b.blurb}</small>
            {staff && <StaffPortrait id={staff} size={36} class="botpicker__staff" label="" />}
          </button>
        );
      })}
    </div>
  );
}
