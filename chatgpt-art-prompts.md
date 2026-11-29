# Parlour Bot art prompts for ChatGPT

**Style: gloomy, satirical-sad Victorian storybook.** Muted sepia and ink, crosshatching, dry comedy.
Podrick is still cute, just weary and put-upon.

Paste these into ChatGPT (image generation) in order, all in the same chat. Until you add art, the app
uses its own drawn placeholders, so nothing breaks if a file is missing.

**Status (29 Nov):** Will's idle, gesture and smug Podrick images are in the app. **Still to make:** 3 wave, 5 think, 7 oops, 8 bow, 9 sleep, and the five backgrounds (10–14). Until a pose exists the app borrows the closest finished one.

**Reference for the remaining poses:** upload `art-source/podrick-idle-original.png` (and the gesture/smug images) with each prompt and say "use this exact character as the reference, same style and rendering".

**Consistency (original advice):** send the opening message, then prompt 1. When you like the character sheet, keep using
that chat for prompts 2 to 9. If ChatGPT drifts, upload the sheet image with the prompt and say
"use this character sheet as the exact reference".

**Where files go:** save each image with the exact name shown, into the folder shown inside the
`parlourbot` project (or just drop them in the project thread and Claude will place them).

| # | What | Save as | Format |
|---|------|---------|--------|
| 1 | ✅ Not needed now: use your three finished Podrick images as the reference | `art-source/podrick-sheet.png` | PNG |
| 2 | ✅ Done: Podrick, standing (idle) | `public/art/podrick/idle.png` | PNG, transparent, square |
| 3 | Podrick, waving | `public/art/podrick/wave.png` | PNG, transparent, square |
| 4 | ✅ Done (your "gesture" image): Podrick, pointing | `public/art/podrick/point.png` | PNG, transparent, square |
| 5 | Podrick, thinking | `public/art/podrick/think.png` | PNG, transparent, square |
| 6 | ✅ Done (your "smug" image): Podrick, cheering (reluctantly) | `public/art/podrick/cheer.png` | PNG, transparent, square |
| 7 | Podrick, oops | `public/art/podrick/oops.png` | PNG, transparent, square |
| 8 | Podrick, bowing | `public/art/podrick/bow.png` | PNG, transparent, square |
| 9 | Podrick, dozing | `public/art/podrick/sleep.png` | PNG, transparent, square |
| 10 | Home screen: the games room | `public/art/home.jpg` | JPG, 16:9 |
| 11 | Puzzle Box background | `public/art/rooms/puzzle.jpg` | JPG, 16:9 |
| 12 | Card Table background | `public/art/rooms/cards.jpg` | JPG, 16:9 |
| 13 | Board Games Club background | `public/art/rooms/board.jpg` | JPG, 16:9 |
| 14 | Word Room background | `public/art/rooms/word.jpg` | JPG, 16:9 |

If a pose comes back on a white or paper background, reply "make the background fully transparent and
export as PNG".

---

## Opening message (send first)

```
I'm making artwork for a family games app called Parlour Bot, set in a gloomy old Victorian house. Its host is an original mascot, Podrick, a long-suffering pigeon butler. I'll send a series of image requests. There is no reference image yet: the first request creates the character sheet, and that sheet is the reference for everything after it. Keep Podrick exactly the same in every image (proportions, colours, waistcoat, bow tie, monocle). Use one consistent style throughout: a melancholy, darkly comic gothic storybook illustration, fine pen-and-ink linework with crosshatched shading, a muted palette of sepia, charcoal, faded ink and dusty accents, aged paper texture, long shadows, gentle dry humour rather than horror. It should feel gloomy and witty but still charming and suitable for children. Never put any text, letters, numbers, signatures or watermarks in the images. Podrick poses: square, fully transparent background, PNG. Backgrounds: wide 16:9.
```

## 1. Character sheet

```
Create a character reference sheet for Podrick: a small, plump, rather put-upon grey city pigeon who serves as the butler of a draughty, gloomy Victorian house. He is cute and appealing, with a weary, long-suffering air. Design: round soft dove-grey body with a paler belly, two dark bars across each folded wing like a real rock pigeon, a faintly iridescent neck in dusky green and violet, a small round head, large orange-ringed eyes with heavy, drooping eyelids and a faintly worried brow, a short dark beak with a pale cere, thin coral-pink feet. Outfit: a slightly rumpled dusty-claret waistcoat with three tarnished brass buttons and a sagging watch chain, a once-white shirt front, a dark navy bow tie a little askew, and a tiny round tarnished brass monocle over his left eye on a thin chain. Personality: impeccably polite, dryly sarcastic, quietly expecting the worst. Show front, three-quarter, side and back views at the same size on a plain aged-paper background, plus a row of six head close-ups: resigned, faintly pleased, deep in thought, startled, exhausted, quietly proud. Fine pen-and-ink linework, crosshatched shading, muted sepia and charcoal palette with dusty colour accents. No text, labels or letters.
```

## 2. Idle

```
Using the character sheet as the exact reference, draw Podrick standing to attention facing the viewer, wings folded behind his back, heavy-lidded eyes, the expression of a butler who has seen everything and approved of none of it. Full body, centred, filling most of a square frame. Same ink-and-crosshatch style and muted palette. Fully transparent background, PNG.
```

## 3. Wave

```
Using the character sheet as the exact reference, draw Podrick giving a small, dutiful wave with one wing, as if greeting guests he suspects will track mud on the carpet, a polite but tired half-smile. Full body, centred, square frame. Same style. Fully transparent background, PNG.
```

## 4. Point

```
Using the character sheet as the exact reference, draw Podrick pointing to the right with one wing held out stiffly like a gesturing hand, looking where he points with weary patience, like a butler showing a guest the way for the fourth time. Full body, square frame, leave space on the right. Same style. Fully transparent background, PNG.
```

## 5. Think

```
Using the character sheet as the exact reference, draw Podrick deep in gloomy thought: one wing tip under his beak, eyes turned up to the side, brow furrowed, monocle glinting faintly, as though weighing which of several bad outcomes is likeliest. Full body, square frame. No question marks. Same style. Fully transparent background, PNG.
```

## 6. Cheer

```
Using the character sheet as the exact reference, draw Podrick celebrating with enormous reluctance: both wings raised in a limp, half-hearted hooray, a single small feather drifting down beside him, eyes rolled slightly upward, the very picture of restrained British enthusiasm. Full body, square frame. Same style. Fully transparent background, PNG.
```

## 7. Oops

```
Using the character sheet as the exact reference, draw Podrick startled: eyes wide, monocle popped off and dangling on its chain, feathers slightly ruffled, wings raised at his sides, with the look of someone whose worst prediction has just come true. Comic, not frightening. Full body, square frame. Same style. Fully transparent background, PNG.
```

## 8. Bow

```
Using the character sheet as the exact reference, draw Podrick making a deep, formal, slightly creaky bow: one wing across his waistcoat, the other extended to the side, head lowered, eyes closed, monocle chain swinging forward. Dignified but faintly weary. Full body, square frame. Same style. Fully transparent background, PNG.
```

## 9. Sleep

```
Using the character sheet as the exact reference, draw Podrick asleep on his feet, head slumped onto his chest, beak slightly open, monocle hanging loose on its chain, bow tie fully askew, an expression of total defeat that is also rather peaceful. Full body, square frame. No "Z" symbols. Same style. Fully transparent background, PNG.
```

## 10. Home: the games room

```
A wide 16:9 illustration of a gloomy, faded Victorian games room on a rainy evening. Tall narrow rooms, slightly crooked walls, peeling striped wallpaper, dark wood panelling, a cold fireplace with a few embers, a single gas lamp giving a weak pool of light, a tall rain-streaked window with a grey sky and a bare tree outside, a cobweb in a high corner, a crooked portrait of a stern pigeon ancestor. Around the room: a worn green baize card table with a deck of cards, a chess table mid-game, a backgammon board, a stack of puzzle books beside an inkwell and quill, and a wooden rack of blank letter tiles. Melancholy, darkly comic, oddly cosy. Fine pen-and-ink linework with crosshatched shading, muted sepia, charcoal and dusty green-claret palette, aged paper texture. Keep the lower-left third darker and plainer so a character and speech bubble can sit over it. No people, no animals, no text, letters or numbers.
```

## 11. Puzzle Box background

```
A wide 16:9 calm background: an old writing desk seen from above at a slight angle, covered with foxed, slightly stained cream paper with faint ruled lines, an inkwell with a small spill, a quill and a stub of pencil, a candle burned almost to nothing, a cold cup of tea at the edge, leaving the large centre area as plain paper. Dim grey daylight, long shadows. Pen-and-ink crosshatching, muted sepia palette. No text, letters, numbers or puzzle grids.
```

## 12. Card Table background

```
A wide 16:9 calm background: looking down onto a faded, slightly threadbare dark green baize card table with a scuffed mahogany rim and tarnished brass corners, lit by a single flickering gaslight that leaves the edges in gloom, a few old chips and a closed, dog-eared deck near the rim, the centre left as plain felt. Melancholy and atmospheric. Pen-and-ink crosshatching, muted palette. No card faces, no text, letters or numbers.
```

## 13. Board Games Club background

```
A wide 16:9 calm background: a dark, scuffed old walnut tabletop with deep grain and a few ancient ring marks, lit by one dim lamp at the edge, a couple of worn wooden game pieces, two old dice and a folded chessboard at the far edges, the centre left as plain wood. A faint draught seems to stir the dust. Pen-and-ink crosshatching, muted sepia and brown palette. No text, letters or numbers.
```

## 14. Word Room background

```
A wide 16:9 calm background: a cracked oxblood leather writing surface with a faded gold tooled border in a dim, dusty library, framed by the edges of tottering old leather-bound books, a guttering candle, a magnifying glass and a small wooden rack of blank tiles, the centre left as plain leather. Gloomy, scholarly, faintly absurd. Pen-and-ink crosshatching, muted palette. No titles on book spines, nothing written on the tiles, no text, letters or numbers.
```
