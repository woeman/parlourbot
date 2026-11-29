import { useState } from 'preact/hooks';
import { TopBar } from '@/ui/TopBar';
import { Podrick } from '@/podrick/Podrick';
import { Segmented } from '@/ui/Segmented';
import { eloExpected, eloUpdate } from '@/core/ratings';
import { Plate } from '@/ui/art/Art';
import { Divider } from '@/ui/art/Ornaments';
import { EloDiagram, GlickoDiagram } from '@/ui/art/RatingPlates';
import { TIERS, RATED_THRESHOLDS, POINT_THRESHOLDS, DEMOTION_GRACE } from '@/core/tiers';
import { TierBadge } from '@/ui/TierBadge';

export function Ratings() {
  return (
    <div class="screen">
      <TopBar title="How ratings work" backTo="" />
      <main class="content content--narrow">
        <div class="podrick-says">
          <Podrick pose="teach" size={96} />
          <div class="bubble">
            Ratings: your whole ability as one number. Brutal. Allow me to explain.
          </div>
        </div>

        <article class="panel prose">
          <h2>Elo: the clever idea</h2>
          <Plate id="ratings-elo" class="plate--side" alt="Arpad Elo's idea, engraved" caption="Expected score by rating difference" fallback={<EloDiagram />} />
          <p>
            Every player has a rating. Before a game, the difference between two ratings predicts the result. On Elo's scale,
            a player rated 400 points higher is expected to score about ten times as much as their opponent.
          </p>
          <p class="formula" aria-label="Your expected score equals 1 divided by, 1 plus 10 to the power of, their rating minus your rating, over 400">
            E = 1 ÷ (1 + 10<sup>(R<sub>them</sub> − R<sub>you</sub>) ÷ 400</sup>)
          </p>
          <p>
            After the game you gain or lose points according to how much you beat the prediction:
            <strong> new rating = old rating + K × (result − expected)</strong>, where a win counts 1, a draw ½ and a loss 0.
            K sets how quickly ratings move. Beat a stronger player and gain a lot. Beat a weaker one and the world shrugs.
          </p>
          <div class="example">
            <strong>A worked example.</strong> Ada (1600) plays Bertie (1400). Ada's expected score is 0.76. With K = 32,
            if Ada wins she gains 32 × (1 − 0.76) ≈ <strong>8</strong> points. If Bertie wins, he gains about <strong>24</strong>, and Ada loses the same.
          </div>

          <TryIt />

          <h2>Where it came from</h2>
          <p>
            Arpad Elo, a Hungarian-American physics professor and keen chess player, devised the system. The United States
            Chess Federation adopted it in 1960, replacing Kenneth Harkness's earlier system, now remembered mainly for being replaced. The world chess federation, FIDE, followed in 1970.
          </p>

          <Divider />
          <h2>Glicko: how sure are we?</h2>
          <Plate id="ratings-glicko" class="plate--side" alt="Rating deviation, engraved" caption="One rating, held with more or less certainty" fallback={<GlickoDiagram />} />
          <p>
            In 1995 the statistician Mark Glickman added a second number, the <em>rating deviation</em> (RD). It says how
            reliable a rating is. A newcomer starts with a large RD, so their rating moves quickly; it shrinks as they
            play, and grows again if they stay away. Absence makes the rating less certain.{" "}
            <strong>Glicko-2</strong> adds a third number, <em>volatility</em>, for players whose form swings like a loose shutter.
          </p>

          <h2>Why everyone uses them</h2>
          <p>
            They are simple, they need nothing but results, and they correct themselves: a rating that is too high soon
            falls, and one that is too low soon rises. Justice, of a sort. You will find them in chess, on Go servers, in
            online games and even in sports rankings.
          </p>

          <Divider />
          <h2>How Parlour Bot does it</h2>
          <Plate id="ratings-bots" class="plate--side" alt="The club members, waiting" />
          <p>
            In rated games you play against club members whose strength is known and, sadly, fixed. Each player starts at
            1500 with a wide RD of 350, and after every game Podrick updates your rating with Glicko-2. While your RD
            is above 110 your rating is marked <em>provisional</em>: a good guess, but not yet settled. About ten
            games usually settles it. Each game has its own rating, so being dreadful at one spoils nothing else.
          </p>

          <Divider />
          <h2 id="tiers">Ranks: from Scullery Hand to Grand Pigeon</h2>
          <p>
            Every game also gives you a rank below stairs, from Scullery Hand up to Grand Pigeon of the House.
            It is the same seven ranks in every game, so you can compare your Chess with your Sudoku. Unwise, but possible.
          </p>
          <ol class="tier-ladder">
            {TIERS.map((t, i) => (
              <li>
                <TierBadge tier={i} size={36} label={false} />
                <span class="tier-ladder__text">
                  <strong>{t.name}</strong>
                  <span>{i === 0 ? 'Where everyone starts' : `Rating ${RATED_THRESHOLDS[i].rating}+, or ${POINT_THRESHOLDS[i].toLocaleString()} service points`}</span>
                </span>
              </li>
            ))}
          </ol>
          <p>
            <strong>Rated games</strong> (against club members) rank you by your rating. The higher ranks also need
            enough games and a settled rating: Butler needs 5 games, Head Butler 10, Majordomo 20 and Grand Pigeon 30.
          </p>
          <p>
            <strong>Puzzles and patience games</strong> have no rating, so they earn <em>service points</em>: 10 for
            each win, up to 40 on the hardest level, plus points for daily puzzles, streaks and each level you clear.
            Majordomo needs a win on a hard level. Grand Pigeon needs a win on the hardest level and a ten-win streak
            (or a fortnight of daily puzzles in a row).
          </p>
          <p>
            Your <strong>house tier</strong> is your rank across the whole house: Footman needs one game at Footman,
            Butler needs three games at Butler or above, and so on up to six games at Grand Pigeon.
          </p>
          <p>
            Ranks rise as you improve. Puzzle ranks never fall. A rated rank is kept until your rating slips more than
            {' '}{DEMOTION_GRACE} points below it, and then it drops quietly, without a word from me. I am not a monster. Merely tired.
          </p>
        </article>
      </main>
    </div>
  );
}

function TryIt() {
  const [a, setA] = useState(1600);
  const [b, setB] = useState(1400);
  const [res, setRes] = useState<'1' | '0.5' | '0'>('1');
  const e = eloExpected(a, b);
  const score = Number(res);
  const delta = eloUpdate(a, b, score) - a;
  const sign = (n: number) => (Math.round(n) > 0 ? '+' : Math.round(n) < 0 ? '−' : '±');
  return (
    <section class="tryit" aria-labelledby="tryit-h">
      <h3 id="tryit-h">Try it yourself</h3>
      <label class="tryit__row">
        <span>You <output>{a}</output></span>
        <input type="range" min={800} max={2600} step={10} value={a} onInput={(ev) => setA(+(ev.target as HTMLInputElement).value)} aria-label="Your rating" />
      </label>
      <label class="tryit__row">
        <span>Opponent <output>{b}</output></span>
        <input type="range" min={800} max={2600} step={10} value={b} onInput={(ev) => setB(+(ev.target as HTMLInputElement).value)} aria-label="Opponent's rating" />
      </label>
      <div class="tryit__row tryit__row--seg">
        <span>Result</span>
        <Segmented label="Result" value={res} onChange={setRes} options={[{ id: '1', label: 'Win' }, { id: '0.5', label: 'Draw' }, { id: '0', label: 'Loss' }]} />
      </div>
      <div class="tryit__out" aria-live="polite">
        <div>
          <span class="muted">Expected score</span>
          <strong>{e.toFixed(2)}</strong>
          <span class="muted">{Math.round(e * 100)}% of the points, on average</span>
        </div>
        <div>
          <span class="muted">Rating change</span>
          <strong class={delta >= 0 ? 'up' : 'down'}>{sign(delta)}{Math.abs(Math.round(delta))}</strong>
          <span class="muted">new rating {Math.round(a + delta)} (K = 32)</span>
        </div>
      </div>
    </section>
  );
}
