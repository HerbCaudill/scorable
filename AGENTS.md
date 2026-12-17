# Scorable

An app for keeping score during word games.

## Quick reference

| Command          | Purpose                              |
| ---------------- | ------------------------------------ |
| `pnpm dev`       | Start dev server                     |
| `pnpm test`      | Run Vitest tests                     |
| `pnpm test:pw`   | Run Playwright tests                 |
| `pnpm test:pwa`  | Run real service-worker update tests |
| `pnpm storybook` | Component development                |
| `pnpm build`     | Production build                     |
| `pnpm format`    | Format code (Prettier)               |

## Project structure

```
src/
├── App.tsx              # Root component with screen routing
├── components/          # React components
│   ├── ui/             # shadcn/ui primitives (button, input, select, dialog, alert-dialog, dropdown-menu, sonner)
│   ├── HomeScreen.tsx  # Welcome screen, past games, resume/new game
│   ├── PlayerSetupScreen.tsx  # Player selection (2-4 players)
│   ├── PlayerSetup.tsx # Player name input with autocomplete
│   ├── GameScreen.tsx  # Main gameplay: board, timers, scoring, history
│   ├── ScrabbleBoard.tsx  # 15x15 interactive board with multipliers
│   ├── EndGameScreen.tsx  # End game flow with rack input and adjustments
│   ├── MoveHistoryList.tsx  # Move history with edit support via long-press
│   ├── PastGameScreen.tsx  # View completed games
│   ├── TileBagScreen.tsx  # Display remaining tiles (also UnplayedTilesScreen)
│   ├── StatisticsScreen.tsx  # Game statistics and analytics
│   ├── Timer.tsx       # Player timer with visual progress
│   ├── Tile.tsx        # Individual tile display
│   ├── ConfirmDialog.tsx  # Confirmation dialogs for pass/end game
│   ├── RackTileInput.tsx  # Keyboard input for rack tiles (error displays Tile component)
│   ├── MobileKeyboard.tsx  # On-screen keyboard for mobile devices
│   ├── BlankLetterDialog.tsx  # Dialog for selecting blank tile letter
│   ├── BackButton.tsx  # Navigation back button
│   ├── Header.tsx     # Reusable header with back button, title, and right content
│   ├── UpdateNotice.tsx  # Silent service-worker updates with a fallback button (timing in updateTiming.ts)
│   ├── SwipeToDelete.tsx  # Swipe gesture component for deleting items
│   └── Histogram.tsx   # Histogram visualization component
├── lib/                # Business logic & types
│   ├── types.ts        # All type definitions (Game, Move, Player, GameMove with challenges, etc.)
│   ├── automergeTypes.ts  # Automerge-specific type definitions
│   ├── gameStore.ts    # Zustand store with persistence
│   ├── localStore.ts   # LocalStorage utilities
│   ├── calculateMoveScore.ts  # Scoring with multipliers & bingo bonus
│   ├── calculateEndGameAdjustments.ts  # End game score adjustments
│   ├── validateMove.ts # Move validation rules
│   ├── validateRackTiles.ts  # Validate rack tiles against remaining tiles
│   ├── checkTileOveruse.ts  # Detect when tiles exceed available supply
│   ├── parseGcg.ts     # Parse GCG (game notation) files
│   ├── gcgData.ts      # GCG game data utilities
│   ├── tileValues.ts   # Standard Scrabble letter values
│   ├── constants.ts    # Tile distribution and game constants
│   ├── repo.ts         # Automerge-repo setup for local-first sync
│   ├── wordList.ts     # Word validation and dictionary
│   ├── useGame.ts      # React hook for game state
│   ├── useGameId.ts    # React hook for game ID management
│   ├── useRoute.ts     # React hook for routing
│   ├── useLongPress.ts # React hook for long-press gestures
│   ├── boardLayout.ts  # Board layout constants and utilities
│   ├── boardStateToMove.ts  # Convert board state to move
│   ├── createEmptyBoard.ts  # Create empty board state
│   ├── createTestGame.ts  # Test game creation utilities
│   ├── getPlayerScore.ts  # Calculate player score
│   ├── getPlayerScoreFromDoc.ts  # Get player score from Automerge doc
│   ├── getMoveScoresFromDoc.ts  # Get move scores from Automerge doc
│   ├── getPlayerMoveHistory.ts  # Get player move history
│   ├── getRemainingTileCount.ts  # Count remaining tiles
│   ├── getRemainingTiles.ts  # Get remaining tiles
│   ├── getPlayedTiles.ts  # Get played tiles from board
│   ├── getScoresWithWinner.ts  # Calculate scores with winner
│   ├── getSortedTileEntries.ts  # Sort tile entries
│   ├── getSquareType.ts  # Get square type for position
│   ├── getTileValue.ts # Get point value for tile
│   ├── getWordsFromMove.ts  # Extract words from move
│   ├── isBlankTile.ts  # Check if tile is blank
│   ├── formatDate.ts   # Date formatting utilities
│   ├── cx.ts          # Classname concatenation utility
│   └── utils.ts       # General utilities
├── stories/            # Storybook files for component development
└── index.css           # Tailwind config, custom colors, fonts
e2e/                    # Playwright end-to-end tests
├── tests/              # Test specs (game-flow, scoring, persistence, etc.)
├── pages/              # Page objects for test abstraction
├── fixtures/           # Test fixtures and helpers
└── games/              # GCG game files for score verification
spec/                   # Specification and wireframes
```

## Tech stack

- **React 19** + **TypeScript** + **Vite**
- **Zustand** for state management (persists to localStorage)
- **Automerge** for local-first sync and sharing via URL
- **Tailwind CSS 4** + **shadcn/ui** (Radix primitives)
- **Vitest** for unit testing, **Playwright** for e2e, **Storybook** for components

## Key types (`src/lib/types.ts`)

```typescript
type Position = { row: number; col: number } // 0-14
type Move = Array<Position & { tile: string }>
type Adjustment = { rackTiles: string[]; deduction: number; bonus: number }
type FailedChallenge = { words: string[] } // Valid words that were challenged
type SuccessfulChallenge = { words: string[] } // Invalid words successfully challenged
type GameMove = {
  playerIndex: number
  tilesPlaced: Move
  adjustment?: Adjustment
  failedChallenge?: FailedChallenge
  successfulChallenge?: SuccessfulChallenge
}
type BoardState = Array<Array<string | null>> // 15x15 grid
type GameStatus = "setup" | "playing" | "paused" | "finished"
type Player = { name: string; timeRemainingMs: number; color: string }
type TimerEvent = { type: "start" | "pause" | "switch"; timestamp: number; playerIndex: number }
type Game = {
  players: Player[]
  currentPlayerIndex: number
  board: BoardState
  moves: GameMove[]
  timerEvents: TimerEvent[]
  status: GameStatus
  createdAt: number
  updatedAt: number
}
```

## State management (`src/lib/gameStore.ts`)

Zustand store with actions:

- `startGame(playerNames)` / `endGame()` / `pauseGame()` / `resumeGame()`
- `commitMove(move)` - validates, scores, updates board, advances turn
- `editMove(moveIndex, move)` - correct a previous move
- `startTimer()` / `stopTimer()` / `updatePlayerTime()`
- `applyEndGameAdjustments(racks)` - calculate final score adjustments
- Player records persisted for autocomplete

## Scoring logic (`src/lib/calculateMoveScore.ts`)

- Letter multipliers: DL (2x), TL (3x)
- Word multipliers: DW (2x), TW (3x)
- Multipliers only apply to newly placed tiles
- Cross words scored automatically
- 50-point bingo bonus for 7-tile moves
- Blank tiles (space) = 0 points, displayed in yellow (text-yellow-600) to distinguish from regular tiles

## Blank tiles

Blank tiles are represented as:

- `" "` (space) for unassigned blanks (user hasn't chosen a letter yet)
- Lowercase letters (a-z) for assigned blanks representing that letter

In GCG files, lowercase letters in words indicate blank tiles playing as that letter (e.g., `SCAMsTER` has a blank playing as 'S'). The import code preserves these lowercase letters, so imported games display blanks correctly.

Display-wise, blank tiles show their letter in yellow (`text-yellow-600`) to distinguish them from regular tiles.

## Board interaction (`src/components/ScrabbleBoard.tsx`)

- Click to place cursor, type letters to place tiles
- Arrow keys change direction, Backspace removes tiles
- Space key places blank tile, Enter commits move
- Teal = current move tiles, Amber = existing tiles
- Visual multiplier indicators (dots, bulls-eye for center)

## Move validation rules (`src/lib/validateMove.ts`)

1. First move must include center square (7,7)
2. All tiles must be in a single line (horizontal OR vertical)
3. Subsequent moves must connect to existing tiles
4. No gaps allowed in words

## Move correction

Long-press on a move in the history to edit it. The board shows the state before that move, allowing tile placement corrections. Blank tiles added during correction trigger the same `BlankLetterDialog` as during normal move entry.

## Navigation and ending games

- **Back** button (top left): Always visible. Stops timer and returns to home. Game stays "active" and can be resumed.
- **End** button (bottom): Only shows when tiles remaining <= threshold. Goes to EndGameScreen for rack entry and final adjustments. Game becomes "finished" and appears in Past games.
- **Undo/Redo** buttons (top right): Navigate through game history.

The threshold for showing "End" is `(playerCount - 1) * 7` tiles (e.g., 7 tiles for 2 players).

## End game flow

When a player goes out or the game ends normally:

1. Enter remaining tiles on each player's rack
2. System validates racks against remaining tiles
3. Final adjustments: player who went out gets sum of opponents' rack values

## Shadow styling pattern

The app uses a consistent 3D "press-down" shadow effect for interactive elements. The key rule is:

**Shadow color should match the element's border color** (or a darker shade of the background for borderless elements).

Examples:

- **Buttons**: Shadow is a darker variant of the background color (e.g., teal-600 bg → teal-700 shadow)
- **Player panels**: Shadow uses `darkenColor(player.color)` to match the player's border color
- **Outline buttons**: Shadow uses neutral-300 to match the default border color
- **Cards with borders**: Shadow uses the same CSS variable as the border (e.g., `border-neutral-300` + `shadow-[..._var(--color-neutral-300)]`)

Active/pressed state removes the shadow and translates the element down by the shadow height (simulating a button press).

## App updates

`UpdateNotice`, mounted once in `App.tsx`, installs new versions silently: when the page is hidden, or when the app starts or returns after 10 minutes away and nobody has touched it yet. It saves committed games (`repo.flush()`) before activating the worker and again before reloading. If an update finds no quiet moment for an hour, a small "Update now" button appears in the lower left.

A reload must never lose work in progress. Any screen state that a reload would not restore exactly – tiles placed but not committed, a move correction, end-game rack entry, player setup – must call `usePreventReload(hasDraft)`, which the update flow honors through `beforeunload`. Committed moves and timer events live in the Automerge document and the route lives in the URL hash, so those survive a reload.

For work a reload would lose that should not make closing the tab ask "Leave site?", use `useHoldUpdates(held, message)` instead; the message is what the fallback button shows. Nothing uses it yet. `UpdateNotice` follows the service worker registration directly rather than relying only on vite-plugin-pwa's callbacks, which miss updates another window activates quickly and updates to a first visit. It passes a no-op `onNeedReload`, because without one vite-plugin-pwa reloads every window the moment a new worker takes control.

`pnpm test:pwa` builds the app and exercises real service-worker updates in `e2e/pwa/` on a production preview, on a port derived from the checkout path (override with `PW_PWA_PORT`).

## Custom CSS animations

The app defines custom animations in `src/index.css`:

- `animate-highlight-fade`: 1.5s fade out effect for highlighting new elements
- `animate-blink`: 1s step-end blinking cursor for focused input fields (used in `RackTileInput`)

## Z-index layering

The app uses the following z-index hierarchy (Tailwind classes):

| z-index        | Usage                                                      |
| -------------- | ---------------------------------------------------------- |
| `z-0` - `z-30` | Board elements (tiles, cursor, highlights)                 |
| `z-60`         | Footer button containers (Timer, Pass, Tiles, End, Delete) |
| `z-70`         | Mobile keyboard                                            |
| `z-75`         | App update notice                                          |
| `z-80`         | Dialog overlays and content (must be above all other UI)   |

When adding new fixed/absolute positioned elements, be mindful of this hierarchy to ensure proper layering.

## Testing

- **Unit tests**: `src/lib/*.test.ts` - scoring, validation, end game adjustments
- **E2E tests**: `e2e/tests/*.test.ts` - game flow, persistence, score verification against GCG files

Run `pnpm test` for unit tests, `pnpm test:pw` for Playwright.

## Debugging

For detailed Automerge/automerge-repo logging, add to localStorage: key `DEBUG`, value `automerge*`.
