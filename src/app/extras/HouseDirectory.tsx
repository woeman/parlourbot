import { IconBook, IconBracket, IconHanger, IconLadder, IconTrophy } from '@/ui/icons';

const ROOMS = [
  { href: '#/trophies', name: 'Trophy cabinet', tag: 'Dusty, mostly empty', Icon: IconTrophy },
  { href: '#/leaderboard', name: 'Leaderboard', tag: 'Who is ahead. Tactlessly', Icon: IconLadder },
  { href: '#/tournament', name: 'Tournament night', tag: 'Brackets and grudges', Icon: IconBracket },
  { href: '#/almanac', name: 'The Almanac', tag: 'Every game’s sad history', Icon: IconBook },
  { href: '#/wardrobe', name: 'Wardrobe', tag: 'Podrick’s outfits, card backs, boards', Icon: IconHanger },
];

/** Home: small brass door plates for the house-wide pages. */
export function HouseDirectory() {
  return (
    <nav class="house-dir" aria-label="Elsewhere in the house">
      {ROOMS.map(({ href, name, tag, Icon }) => (
        <a class="house-dir__plate" href={href}>
          <span class="house-dir__icon" aria-hidden="true"><Icon /></span>
          <span class="house-dir__text"><strong>{name}</strong><span>{tag}</span></span>
        </a>
      ))}
    </nav>
  );
}
