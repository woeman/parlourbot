# Checkers (English draughts / American checkers), as implemented

Checked against the World Checkers Draughts Federation (WCDF) rules of play and Wikipedia's
"English draughts" article.

- 8x8 board; play only on the 32 dark squares, numbered 1-32 in the standard way (Dark starts on 1-12,
  Light on 21-32). Each player's near-left corner is a dark square (the single corner).
- **Dark moves first** (in the official rules the darker colour, "Black" or "Red", always starts).
- Men move one square diagonally forward. Kings move one square diagonally in any direction.
  (No "flying kings": that belongs to other draughts variants.)
- **Captures are compulsory.** If any capture exists, a capture must be made. You may choose **any**
  capture: there is no obligation to take the longest or largest sequence.
- A capture jumps an adjacent enemy piece onto the empty square beyond. If the same piece can then
  jump again, it **must** continue until no jump remains (a piece cannot be jumped twice; captured
  pieces come off at the end of the move). Men only capture forwards; kings both ways.
- A man that reaches the far row is crowned king. **Crowning ends the move**, even if a king could
  have jumped on.
- A player with no pieces, or no legal move on their turn, loses.
- Draws:
  - by agreement (Offer draw; club bots accept only when they are not better and 20+ plies have been played);
  - **40-move rule** (our choice, applied automatically): 40 moves by each side (80 plies) with no
    capture and no man move is a draw. In WCDF play this is a claim the referee rules on; at home we
    simply declare it;
  - threefold repetition of the same position with the same player to move.
- Resigning loses (and leaving a rated game early counts as a loss).

Notation shown under the board: `11-15` for a move, `15x22x29` for a jump.
