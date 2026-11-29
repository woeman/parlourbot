# Parlour Bot art prompts for ChatGPT

Paste these into ChatGPT (image generation) one at a time, in order. Until you add art, the app uses
drawn placeholders, so nothing breaks if a file is missing.

**How to get a consistent Podrick:** run prompt 1 first. When you like the character sheet, keep that
chat open and run prompts 2 to 9 in the same chat, or upload the character sheet image with each one and
say "use this character sheet as the reference".

**Where files go:** save each image with the exact file name shown into the folder shown (inside the
`parlourbot` project). Then rebuild (`npm run build`) or tell Claude and it will do it.

| # | What | Save as | Format |
|---|------|---------|--------|
| 1 | Podrick character sheet (reference only, not used in the app) | `art-source/podrick-sheet.png` | PNG |
| 2 | Podrick, standing politely (idle) | `public/art/podrick/idle.png` | PNG, transparent, square |
| 3 | Podrick, waving hello | `public/art/podrick/wave.png` | PNG, transparent, square |
| 4 | Podrick, pointing | `public/art/podrick/point.png` | PNG, transparent, square |
| 5 | Podrick, thinking | `public/art/podrick/think.png` | PNG, transparent, square |
| 6 | Podrick, cheering | `public/art/podrick/cheer.png` | PNG, transparent, square |
| 7 | Podrick, oops / surprised | `public/art/podrick/oops.png` | PNG, transparent, square |
| 8 | Podrick, bowing | `public/art/podrick/bow.png` | PNG, transparent, square |
| 9 | Podrick, dozing | `public/art/podrick/sleep.png` | PNG, transparent, square |
| 10 | Home screen: the games room | `public/art/home.jpg` | JPG, wide 16:9 |
| 11 | Puzzle Box background | `public/art/rooms/puzzle.jpg` | JPG, wide 16:9 |
| 12 | Card Table background | `public/art/rooms/cards.jpg` | JPG, wide 16:9 |
| 13 | Board Games Club background | `public/art/rooms/board.jpg` | JPG, wide 16:9 |
| 14 | Word Room background | `public/art/rooms/word.jpg` | JPG, wide 16:9 |

Tip: for the PNGs, if ChatGPT gives you a white background instead of transparent, reply
"make the background fully transparent and export as PNG". Square images around 1024×1024 are ideal;
the app shrinks them. Wide backgrounds around 1792×1024 are ideal.

---

## 1. Podrick character sheet

```
Create a character reference sheet for an original cartoon mascot named Podrick: a cute, plump grey city pigeon who works as a gentle, slightly old-fashioned butler in a cosy Victorian games room. Design: round soft body in dove grey with lighter belly, two dark grey bars across each folded wing like a real rock pigeon, a shimmering iridescent green-to-purple neck, a small round head, large friendly orange-ringed eyes with dark pupils and a little white highlight, a short dark beak with a pale cere at its base, small coral-pink feet. Outfit: a neat burgundy waistcoat with three small brass buttons and a tiny watch chain, a crisp white shirt front, a navy blue bow tie, and a tiny round gold monocle over his left eye with a thin gold chain. Personality: polite, warm, gently funny, a little proud of his monocle. Show him in a clean turnaround: front view, three-quarter view, side view and back view, all the same size, standing on a plain light background, plus a row of six small head close-ups showing expressions: happy, delighted, thinking, surprised, sleepy, proud. Style: polished modern storybook illustration, soft cel shading, clean confident outlines, warm gentle lighting, appealing to children and grandparents alike. Consistent proportions across every view. No text, no letters, no labels, no watermark anywhere in the image.
```

## 2. Podrick: idle

```
Using the Podrick character sheet as the exact reference (same proportions, colours, waistcoat, navy bow tie and gold monocle), draw Podrick the pigeon butler standing politely facing the viewer, wings neatly folded, a small contented smile in his eyes, feet together. Full body, centred, filling most of a square frame with a little margin. Polished storybook illustration, soft cel shading, clean outlines. Fully transparent background, PNG. No text, no letters, no shadow box, no background scenery.
```

## 3. Podrick: wave

```
Using the Podrick character sheet as the exact reference, draw Podrick the pigeon butler waving hello with one wing raised high, head tilted cheerfully, eyes happy and crinkled. Full body, centred in a square frame with a little margin. Same polished storybook style, soft cel shading, clean outlines. Fully transparent background, PNG. No text, no letters, no background.
```

## 4. Podrick: point

```
Using the Podrick character sheet as the exact reference, draw Podrick the pigeon butler pointing helpfully to the right of the frame with one wing extended like a gesturing hand, looking toward where he points, attentive and kind, like a butler showing a guest the way. Full body, centred in a square frame, leaving space on the right. Same storybook style. Fully transparent background, PNG. No text, no letters, no background.
```

## 5. Podrick: think

```
Using the Podrick character sheet as the exact reference, draw Podrick the pigeon butler thinking hard: one wing tip touching his beak, eyes looking up and to the side, one brow feather raised, monocle glinting. Full body, centred in a square frame. Same storybook style. Fully transparent background, PNG. No text, no letters, no question marks, no background.
```

## 6. Podrick: cheer

```
Using the Podrick character sheet as the exact reference, draw Podrick the pigeon butler celebrating with both wings thrown up in delight, a little hop so his feet just leave the ground, eyes closed with joy, a few small light feathers fluttering around him. Full body, centred in a square frame. Same storybook style. Fully transparent background, PNG. No text, no letters, no confetti shapes that look like letters, no background.
```

## 7. Podrick: oops

```
Using the Podrick character sheet as the exact reference, draw Podrick the pigeon butler gently surprised and a little flustered: eyes wide, monocle popping slightly off his eye on its chain, both wings raised at his sides, leaning back a touch. Comic but kind, not scared. Full body, centred in a square frame. Same storybook style. Fully transparent background, PNG. No text, no letters, no background.
```

## 8. Podrick: bow

```
Using the Podrick character sheet as the exact reference, draw Podrick the pigeon butler making a formal, gracious bow: one wing across his waistcoat, the other extended to the side, head lowered, eyes closed with a polite smile, the monocle chain swinging forward. Full body, centred in a square frame. Same storybook style. Fully transparent background, PNG. No text, no letters, no background.
```

## 9. Podrick: sleep

```
Using the Podrick character sheet as the exact reference, draw Podrick the pigeon butler dozing while standing, head drooping onto his chest, eyes peacefully closed, monocle hanging loose on its chain, wings folded, looking content. Full body, centred in a square frame. Same storybook style. Fully transparent background, PNG. No text, no letters, no "Z" symbols, no background.
```

## 10. Home screen: the games room

```
A wide illustration of a cosy, elegant Victorian-Edwardian family games room in the evening, viewed from a comfortable middle distance. Warm walnut wood panelling, a crackling fireplace with a brass fender, deep green and burgundy armchairs, a tall bookcase, a grandfather clock, a tall window with rain outside and soft lamplight inside. Around the room: a card table covered in green felt with a fanned deck, a polished chess table with pieces mid-game, a backgammon board, a stack of puzzle books with a fountain pen, and a wooden rack of letter tiles shown blank. Rich but uncluttered, inviting, slightly magical, squeaky clean. Leave the lower-left third of the image calmer and darker so a character and a speech bubble can sit over it. Polished storybook illustration, soft cel shading, warm golden lighting. No people, no animals, no text, no letters, no numbers, no logos, no watermark.
```

## 11. Puzzle Box background

```
A wide, calm background for a puzzle room: a study desk viewed from above at a slight angle, covered in clean cream paper with faint ruled lines, a fountain pen, a sharpened pencil, a brass paperweight, a small inkwell and a cup of tea at the edges, leaving the large centre area plain and uncluttered paper. Soft daylight, gentle shadows, light airy colours, quiet and tidy. Storybook illustration style matching a cosy Victorian games room. No text, no letters, no numbers, no puzzle grids with numbers, no watermark.
```

## 12. Card Table background

```
A wide, calm background for a card room: looking down onto a rich green baize card table with a polished mahogany rim and brass corner fittings, soft pool of lamplight in the centre fading to darker edges, a few poker chips and a closed deck of cards resting near the rim, the big central area left as plain smooth felt. Warm, classic, gentlemen's-club atmosphere but friendly. Storybook illustration style. No text, no letters, no numbers, no card faces with symbols, no watermark.
```

## 13. Board Games Club background

```
A wide, calm background for a board games club: a beautifully polished walnut tabletop with visible warm wood grain filling most of the frame, softly lit by a green-shaded banker's lamp at one edge, with a few wooden game pieces, two dice and a folded chessboard resting at the far edges, leaving the large centre area plain polished wood. Rich, warm, cosy, squeaky clean. Storybook illustration style. No text, no letters, no numbers, no watermark.
```

## 14. Word Room background

```
A wide, calm background for a word-game library corner: a dark green leather writing surface with gold tooled border, framed by the edges of old leather-bound books, a brass reading lamp, a magnifying glass and a small wooden tile rack holding blank wooden tiles, leaving the large centre area plain green leather. Warm lamplight, scholarly and cosy. Storybook illustration style. No text, no letters, no numbers on tiles or books, no titles on book spines, no watermark.
```
