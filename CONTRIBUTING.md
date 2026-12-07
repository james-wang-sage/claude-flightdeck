# Contributing

Issues and pull requests are welcome.

## Set up

```sh
git clone https://github.com/scasella/claude-flightdeck
cd claude-flightdeck
claude --plugin-dir .
```

Edits to `hooks/` hot-reload in that session when Claude's turn ends.

## Before a pull request

```sh
claude plugin validate .
claude plugin test .
npx -p typescript tsc -p .
```

All three must pass. The type check needs `.claude-plugin/types/`, which Claude Code writes the first time it loads the mod.

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same three checks on every pull request and on each push to `main`. It also runs validate and the tests on the oldest Claude Code the README names, 2.1.289, where a prop or event that version lacks fails. To run that leg locally:

```sh
npx -y @anthropic-ai/claude-code@2.1.289 plugin test .
```

If a change needs a newer Claude Code, raise the floor in the README and in `ci.yml` together.

`bin/check.sh` runs all of it locally, on every engine of the `ci.yml` matrix, with `tsc` against the types of its `types: true` engine: the API types a newer local Claude Code writes contain what the older engines lack, so the three commands above can pass here and fail in CI. `git config core.hooksPath .githooks` runs it before each push.

## Testing the mod

What the test kit (`claude-code/testing`) does not show at first sight:

- **No `console.log` output.** To see a value, fail on it: `expect(value).toEqual(['DBG'])` prints it in the report.
- **`ui.drawn()` is the element tree, not text.** Assert with `ui.find` / `ui.findAll`.
- **`find({ text })` matches every element whose text contains the match, the Boxes around a Text included.** Pass `type: 'Text'` when counting or reading a colour, and add no wrapper Box around a log line's Text (a spacer beside it is fine).
- **The mock clock starts at 0, and `$.clock` and `$.state` are not there.** Advance with `clock.advance()` from `engine(on)`.
- **An API newer than the oldest CI engine** (`$.settings`, `ui.panes`, the `StatusLine` site): reach it through a cast, and let its test return early where the engine lacks it.
- **A test for a fix fails without the fix.** `bin/bites.sh <fixed file>...` runs the tests with those files at HEAD, restores them, and lists what failed: a narrow-pane test whose title was too short to need the fix passed both ways.
- **Every hook is registered before the test first calls `$`.** A later `on(...)` throws; to vary a result, branch inside the handler registered at the start (on the command, the id).
- **A live clock is an `els.Client` element, not a Text.** `find({ text })` misses it: find it by its key and read `props.props.color`.
- **The default palette is `mono`**, and it gives uncoloured text `color: 'inactive'`. A test of a colour sets `{ options: { palette: 'theme' } }` or expects the mono grey.
- **The API reference** is `.claude-plugin/types/claude-code/index.d.ts`, written by `bin/check.sh` (or by Claude Code loading the mod) for the `ci.yml` types engine; the `plugin-authoring` skill's `types/claude-code.d.ts`, under `/private/tmp/claude-<uid>/bundled-skills/<version>/*/plugin-authoring/`, is the running Claude Code's. Grep it before assuming what the host draws or accepts: left out, a pane's `backgroundColor` is the host's grey, not the terminal's.

## Ground rules

- **Colour means attention.** Grey rests, near-white asks for a glance, colour asks for more: README "Colour means attention". A mark that only distinguishes uses a shape or a grey.
- **A test's title states only what it asserts.** A claim in the title with no `expect` behind it reads as covered when it is not.
- **Real data only.** Every number on the pane must come from a session event. If something is inferred, label it in the pane and in the README's "What is inferred" section. Before deriving a figure, search `claude-code.d.ts` for a field that reports it: the compaction point was taken from `rawMaxTokens` (400K) while the breakdown's `autoCompactThreshold` gave the real one (367K).
- **Watch, don't act.** Hooks pass their events on unchanged; Flightdeck never denies, rewrites or delays anything.
- **Behaviour in `hooks/core.ts`.** Reducers and layout rules are pure functions with tests. `register.tsx` wires them to events and draws.
- **Narrow panes.** Check a drawing change at 24, 40, 64 and 120 columns. The pane draws at its real width down to 24, the narrowest dock Claude Code seats, and a test checks every width from 24 to 40 for anything that spills past its box.
- **One line, several colours: a row, not nested Texts.** Draw it with `line()` in `register.tsx`, pieces a gap apart. The desktop app wraps the pieces of a Text that nests Texts, and collapses runs of spaces, so a gap belongs to the Box, not the text. A test checks this on every surface.
- **No secrets in state.** Anything stored from a tool input, a prompt, an agent or the architect goes through `redact()` first, before any cut, and each of its patterns runs in time linear in its input.

When you report a bug, include `claude --version` and any dim `flightdeck:` line from the transcript.
