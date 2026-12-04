import { TopBar } from '@/ui/TopBar';
import { Podrick } from '@/podrick/Podrick';
import './release.css';

const REPO_NOTE = 'The full texts are in the source repository: LICENSE, ART-LICENSE.md, public/audio/AUDIO-LICENSE.md and THIRD-PARTY-NOTICES.md.';

/** Where each room's rules were checked. A summary of the RULES.md and SOURCES.md files beside each game. */
const RULE_SOURCES: { room: string; text: string }[] = [
  {
    room: 'The Puzzle Box',
    text: 'Wikipedia’s articles on Sudoku, Kakuro, Killer Sudoku, Nonograms, Numberlink, Hashiwokakero, Slitherlink, Minesweeper, Bulls and Cows, Mahjong solitaire and the daily five-letter word game; Nikoli’s published conventions; solving guides from KrazyDad, Angus Johnson, Dalhousie University, Grandmaster Puzzles, S. Gupta (TIFR) and the Nonograms Katana wiki.',
  },
  {
    room: 'The Card Table',
    text: 'pagat.com for Hearts, 500, Euchre, Rummy, Gin Rummy and Cribbage; cribbage.org; the Poker TDA Rules and Robert’s Rules of Poker; Wizard of Odds and Casino.org basic strategy for Blackjack; Wikipedia, Microsoft Solitaire help, GNOME Aisleriot and PySol for the patience games; Rosetta Code and Solitaire Laboratory for FreeCell deals.',
  },
  {
    room: 'The Board Games Club',
    text: 'The FIDE Laws of Chess and chessprogramming.org; the World Checkers Draughts Federation; the US Backgammon Federation and bkgm.com; the British and American Go Associations, Sensei’s Library and the Tromp-Taylor rules; pagat.com for dominoes; Wikipedia for Reversi, Kalah, Nine Men’s Morris, the five-dice game, four-in-a-row games and the naval guessing game; yucata.de; DataGenetics.',
  },
  {
    room: 'The Chess Academy',
    text: 'Wikipedia’s opening, trap and endgame articles, the Lichess opening explorer for names, and chessprogramming.org on KPK tables and retrograde analysis. Every position is also checked by the engine in the tests.',
  },
  {
    room: 'The Word Room',
    text: 'Wikipedia’s articles on the crossword tile game and its letter distribution, the published rules leaflet, and A. W. Appel and G. J. Jacobson (Communications of the ACM, 1988) for the move generator.',
  },
];

/** Licences and credits: the code, the art, the music, fonts, word lists, libraries, rule sources, the 3D model and the music. */
export function Credits() {
  return (
    <div class="screen">
      <TopBar title="Credits" backTo="settings" />
      <main class="content content--narrow stack">
        <div class="podrick-says">
          <Podrick pose="bow" size={88} />
          <div class="bubble">Everyone who helped, and the small print. I have read all of it. Nobody thanked me.</div>
        </div>

        <section class="panel cr-section" aria-labelledby="cr-code">
          <h2 id="cr-code">The code</h2>
          <p>
            Parlour Bot’s source code is released under the <strong>MIT licence</strong>, copyright © 2026 Parlour Bot contributors.
            Use it, change it, share it. Keep the notice.
          </p>
          <p class="muted small">{REPO_NOTE}</p>
        </section>

        <section class="panel cr-section" aria-labelledby="cr-art">
          <h2 id="cr-art">The artwork</h2>
          <p>
            Podrick, the household staff, the rooms, scenes, plates, trophies and every other picture were <strong>commissioned
            for Parlour Bot</strong>. All rights are reserved by the owner. The artwork is <strong>not</strong> covered by the MIT
            licence and may not be reused elsewhere without permission.
          </p>
          <p>
            The <strong>3D Podrick</strong> was made with Meshy, and the <strong>filmed Podrick</strong> with Google Veo from the house painting, both for Parlour Bot and reserved in the same way.
          </p>
          <p class="muted small">The ink drawings written as code (the placeholder Podrick, ornaments and icons) are part of the code, and MIT.</p>
        </section>

        <section class="panel cr-section" aria-labelledby="cr-music">
          <h2 id="cr-music">The music</h2>
          <p>
            The radio stations’ music was <strong>made with Suno</strong> for Parlour Bot. Like the artwork, it is <strong>all rights
            reserved</strong> by the owner, has its own licence, and is not covered by the MIT licence.
          </p>
          <p class="muted small">The rain, fire, clicks and chimes are synthesised in the app as it runs. No recordings were harmed.</p>
        </section>

        <section class="panel cr-section" aria-labelledby="cr-fonts">
          <h2 id="cr-fonts">Fonts</h2>
          <ul class="cr-list">
            <li><strong>IM Fell English SC</strong> by Igino Marini, SIL Open Font License 1.1.</li>
            <li><strong>Libre Caslon Text</strong> by Pablo Impallari, SIL Open Font License 1.1.</li>
            <li><strong>Cinzel Decorative</strong> by Natanael Gama, SIL Open Font License 1.1.</li>
          </ul>
          <p class="muted small" style={{ marginTop: '8px' }}>Both are served from the app itself via the Fontsource packages, so they work offline.</p>
        </section>

        <section class="panel cr-section" aria-labelledby="cr-words">
          <h2 id="cr-words">Word lists</h2>
          <ul class="cr-list">
            <li><strong>ENABLE</strong> (Enhanced North American Benchmark LExicon, Alan Beale and others): every word Crossings and Inkwell accept. Public domain.</li>
            <li>
              <strong>SCOWL</strong> 2020.12.07, copyright 2000–2018 Kevin Atkinson, used under its MIT-like permission notice: how common each word is,
              for Inkwell’s answers and the weaker Crossings bots. <a href="http://wordlist.aspell.net/" target="_blank" rel="noopener">wordlist.aspell.net</a>
            </li>
            <li>
              <strong>LDNOOBW</strong>, the “List of Dirty, Naughty, Obscene, and Otherwise Bad Words”, CC BY 4.0: used only to stop the bots and hints
              playing those words, and to keep them out of Inkwell’s answers.{' '}
              <a href="https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words" target="_blank" rel="noopener">github.com/LDNOOBW</a>
            </li>
          </ul>
        </section>

        <section class="panel cr-section" aria-labelledby="cr-libs">
          <h2 id="cr-libs">Software</h2>
          <ul class="cr-list">
            <li><strong>Preact</strong>, MIT licence.</li>
            <li><strong>three.js</strong> by the three.js authors, MIT licence, for the 3D Podrick.</li>
            <li><strong>Workbox</strong> by Google, MIT licence, for working offline.</li>
            <li>Built with <strong>Vite</strong> and <strong>TypeScript</strong>, tested with <strong>Vitest</strong>.</li>
            <li>Ratings use <strong>Glicko-2</strong>, the system published by Professor Mark Glickman.</li>
          </ul>
        </section>

        <section class="panel cr-section" aria-labelledby="cr-rules">
          <h2 id="cr-rules">Where the rules come from</h2>
          <p>Every game’s rules were checked against published sources. Each game’s RULES.md lists them, with any house rules marked.</p>
          <dl class="cr-rules">
            {RULE_SOURCES.map((r) => <><dt>{r.room}</dt><dd>{r.text}</dd></>)}
          </dl>
          <p class="muted small" style={{ marginTop: '8px' }}>
            Games with trademarked names appear here under original names. No endorsement by any trademark holder is implied, or likely.
          </p>
        </section>

        <p class="center"><a class="link-on-bg" href="#/changelog">What’s new in the house</a></p>
      </main>
    </div>
  );
}
