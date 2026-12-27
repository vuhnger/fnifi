# Working on Five Nights at Ifi

A browser horror game for one to seven players set in Ole-Johan Dahls hus. TypeScript, Three.js, a Node WebSocket server.

## Principles

1. Write the least code that solves the problem. Delete before you add, and add no abstraction before its second use.
2. Define every constant, rule, type and text once and import it everywhere else.
3. Move code that two modules need into a common module: `shared/` when the simulation uses it, otherwise the lowest folder both may import.
4. Keep each file to one responsibility and each function to one job. Split before `fallow` complains.
5. Export only what another module uses.
6. No comments. No Markdown files except this one and `README.md`.
7. Trunk based: small verified commits straight to `main`, rebased first.
8. Every request becomes a GitHub issue before anyone builds it, and the commit that finishes it says `Closes #n`.
9. Before you model a place, an object or a figure, find real pictures of it online, link them in the issue and compare your render with them. Never guess what something looks like, and never commit the pictures.

## Naming

Ordinary JavaScript conventions. Functions are verbs that say what they return or do (`findPath`, `createLamp`, `updateMonster`), values are nouns, booleans start with `is`, `has` or `can`, constants are `UPPER_CASE`. Name a thing after what it is in the program, never after a metaphor or a sentence. Single letters only for `x`, `y`, `z`, `u`, `v`, `i`, `j` and `dt`. Units belong in the name when they are not metres, seconds or radians.

## Where things live

| Folder | Responsibility | May import |
| --- | --- | --- |
| `shared/` | All game rules, the building, navigation, monsters and the simulation. No DOM, no Three.js, no I/O. | nothing |
| `server/` | Rooms, limits, static files and the socket. Runs `shared/` authoritatively for co-op. | `shared` |
| `src/audio/` | Synthesised sound, and the screams and eating cut from `public/assets/voices.wav`. | `shared`, `locales` |
| `src/render/` | Turns snapshots into pictures. | `shared`, `locales` |
| `src/game/` | The client loop: input, session, prediction, and passing state to audio and render. | `shared`, `locales`, `audio`, `render` |
| `src/ui/` | Menus and HUD. | `shared`, `locales`, `game`, `render` |
| `src/locales/` | Every text a player can read, one JSON file per language. | nothing |

Inside those folders, files are grouped by what they are about, with the same names everywhere: `map` (the building, its rooms and what stands outside), `monster`, `player`, `objects` (what players can use), `objectives`, `oddities` (everything strange that is not the monster) and `game` (rules, state and the simulation). `engine` holds the machinery of sound and rendering, `characters` the bodies players and monsters share, `game/fear` what a frightened player imagines and `game/cues` which sound an event makes. `tests/` follows the same names. `src/ui/` is split into `hud` and `menu`. The files directly in `tools/` are the ones you run; what they share is in `tools/support/`, and the pages in `tools/gallery/` show one thing at a time. Put a new file in the folder it is about, never loose next to them.

A rule change belongs in `shared/` and nowhere else. The client never decides an outcome: it sends actions and draws the snapshot. Balance numbers live in `shared/game/rules.ts`. The server validates every message with the schemas in `shared/game/protocol.ts`.

Coordinates are metres with x east, y up and z south. Yaw 0 faces south.

## Verifying

Run `pnpm check` before every push, and `pnpm playtest` when you touch input, movement, the menu or the building. New logic gets a test. Never weaken a test to make it pass.

`fallow` guards the import table above, dead code and duplication. SonarQube analyses `main`. Kodus reviews nothing by itself: put an important change in a pull request and comment `@kody review`.

## The game

- Realistic but wrong. Never cartoony, never a mask.
- The player must always know what to do next, and when a night is won.
- Never spoil or explain a threat or a surprise in text. No message says that something is coming, what it is, how it works or how to survive it: the player finds out by meeting it. Text is for the goal, the names of things that can be used, the state of teammates and short lines that only set the mood. This includes menus, settings and permission requests: name the switch and never hint at what the game does with it.
- Solo is winnable. Co-op needs people to split up and talk.
- It has to run smoothly in a bad browser on a bad laptop.
- All text in English, from `src/locales/`.
