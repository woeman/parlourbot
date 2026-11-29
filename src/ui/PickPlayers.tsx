import { useStore } from '@/core/store';
import { activeIdStore, profilesStore } from '@/core/profiles';
import { Avatar } from './Avatar';

/**
 * Choose which family members sit in each seat for a pass-and-play game.
 *
 *   const [seats, setSeats] = useState(() => defaultSeats(2));
 *   <PickPlayers seats={seats} onChange={setSeats} labels={['White', 'Black']} />
 *   ...when the game ends:
 *   if (seats[0] && seats[1]) ctx.recordHeadToHead({ players: [seats[0], seats[1]], winner: seats[winnerSeat] ?? 'draw' });
 *
 * Each seat holds a profile id or null (a guest, not recorded). A profile can't sit in two seats.
 */
export function PickPlayers({ seats, onChange, labels, allowGuest = true, label = 'Who is playing?' }: {
  seats: (string | null)[];
  onChange: (seats: (string | null)[]) => void;
  /** seat names, e.g. ['White', 'Black'] or ['Player 1', 'Player 2'] */
  labels?: string[];
  /** offer a "Guest" choice (not recorded) */
  allowGuest?: boolean;
  label?: string;
}) {
  const profiles = useStore(profilesStore);
  const set = (i: number, id: string | null) => {
    const next = seats.slice();
    // swap if that profile already sits elsewhere
    const j = id ? next.indexOf(id) : -1;
    if (j >= 0 && j !== i) next[j] = next[i];
    next[i] = id;
    onChange(next);
  };
  return (
    <fieldset class="pick-players">
      <legend>{label}</legend>
      {seats.map((sid, i) => (
        <div class="pick-players__seat" role="group" aria-label={labels?.[i] ?? `Player ${i + 1}`}>
          <span class="pick-players__label">{labels?.[i] ?? `Player ${i + 1}`}</span>
          <div class="pick-players__chips">
            {profiles.map((p) => (
              <button type="button" class="pick-chip" aria-pressed={sid === p.id} onClick={() => set(i, p.id)} title={p.name}>
                <Avatar profile={p} size={26} />
                <span>{p.name}</span>
              </button>
            ))}
            {allowGuest && (
              <button type="button" class="pick-chip" aria-pressed={sid === null} onClick={() => set(i, null)}>
                <Avatar profile={null} size={26} />
                <span>Guest</span>
              </button>
            )}
          </div>
        </div>
      ))}
    </fieldset>
  );
}

/** Sensible starting seats: the active player first, then the other family members in order. */
export function defaultSeats(n = 2): (string | null)[] {
  const active = activeIdStore.get();
  const ids = profilesStore.get().map((p) => p.id);
  const order = active ? [active, ...ids.filter((x) => x !== active)] : ids;
  return Array.from({ length: n }, (_, i) => order[i] ?? null);
}

/** Both seats filled by different family members: worth a head-to-head record. */
export function seatsRecordable(seats: (string | null)[]): seats is [string, string] {
  return seats.length === 2 && !!seats[0] && !!seats[1] && seats[0] !== seats[1];
}
