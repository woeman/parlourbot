import { ROOMS, allGames } from '@/core/registry';
import { trophyList } from '@/core/trophies';
import { Plate } from '@/ui/art/Art';
import { Corners, WaxSeal } from '@/ui/art/Ornaments';
import { STAFF, ROOM_HOST } from '@/ui/art/paths';

/** The Almanac's page about the house itself: facts about this app, in the house voice. Nothing invented. */
export function HouseHistory() {
  const games = allGames();
  const ready = games.filter((g) => g.status === 'ready').length;
  const coming = games.length - ready;
  const rooms = ROOMS.filter((r) => games.some((g) => g.room === r.id && g.status === 'ready')).length;
  const hosts = ROOMS.map((r) => `${STAFF[ROOM_HOST[r.id]].name} in ${r.name.replace(/^The /, 'the ')}`);
  return (
    <section class="alm-room" aria-labelledby="almr-house">
      <h2 id="almr-house" class="alm-room__h">The house itself</h2>
      <article class="panel alm-entry house-history" id="alm-house">
        <Corners />
        <header class="alm-entry__head">
          <div>
            <h3>Parlour Bot</h3>
            <em class="alm-entry__motto">Four rooms, one pigeon, no central heating.</em>
          </div>
        </header>
        <Plate id="house-history" class="plate--side" alt="The house, engraved" />
        <p class="alm-entry__text">
          Parlour Bot is a family games room that lives on this device. It needs no account and no signal: once opened,
          it works offline, and every record stays in the house. Like the damp.
        </p>
        <p class="house-history__p">
          It has {ready} games ready across {rooms} of its {ROOMS.length} rooms{coming ? `, and ${coming} more being built` : ''}. Puzzles are made fresh,
          each with exactly one answer. The daily papers are the same for the whole household, so arguments are fair.
        </p>
        <p class="house-history__p">
          Podrick, a pigeon butler, keeps the door and teaches every game. The rooms are minded by the staff: {hosts.join(', ')}.
          None of them asked for this.
        </p>
        <p class="house-history__p">
          Each player has a profile. Rated games use Glicko-2, one rating per game. The cabinet holds {trophyList().length} trophies.
          Backups are made in Settings, should the roof fall in.
        </p>
        <div class="house-history__seal"><WaxSeal size={52} label="The house seal" /></div>
      </article>
    </section>
  );
}
