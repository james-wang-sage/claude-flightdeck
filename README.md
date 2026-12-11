# Flightdeck

[![Release](https://img.shields.io/github/v/release/scasella/claude-flightdeck)](https://github.com/scasella/claude-flightdeck/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Claude Code 2.1.339+](https://img.shields.io/badge/Claude%20Code-2.1.339%2B%20mod-d97757.svg)](https://claude.com/blog/claude-code-mods)
[![Listed on statuslin.es](https://img.shields.io/badge/listed%20on-statuslin.es-c96442)](https://statuslin.es/mods/flightdeck)

> **This fork** (`james-wang-sage/claude-flightdeck`) carries local changes on top of upstream `scasella/claude-flightdeck`: mid-turn messages in the session log, a full-height log pane, no connectors between panels, no legend row under the header, the last request's ttft on the usage line, a prompt-cache panel above the log, swimlanes capped at five, the advisor's model and consults on the main box's title row, Advisor/Gate labels by default, Claude Code's status line hidden while the pane is drawn, every tool call in the session log (a run of ordinary ones folded into one counted line), 200 log lines that scroll inside the pane, slash commands and task notices named in the log, a background panel for shells and monitors, the weekly window aligned under the context gauge with the cost after it, agents always as one row each (no cards, no `maxCards`), and the status line off by default. The ctx gauge, and the status line when turned on, measure context against the model's full window (1M on Opus 5.5), never the smaller auto-compact window that `used_percentage` uses: 267k of context reads 27%, not 67%. The personal status line `~/.claude/statusline-command.sh` uses the same measure, so the two agree. See the commits after `626cc0b`.
>
> - **Install this fork on a new machine**: clone it to `~/projects/claude-flightdeck` (add `upstream` too: `git remote add upstream https://github.com/scasella/claude-flightdeck`, and wire the pre-push check: `git config core.hooksPath .githooks`), then `claude plugin marketplace add ~/projects/claude-flightdeck` and `claude plugin install flightdeck@claude-flightdeck`. The marketplace is that directory, so the clone is the one working copy: no second git clone under `~/.claude/plugins/marketplaces/`, and `~/.claude` holds only the installed copy in `plugins/cache/`. Don't install from the GitHub marketplace (`marketplace add james-wang-sage/claude-flightdeck`): Claude Code would keep its own clone in `~/.claude`. Set any options in `/config` afterwards.
> - **Ship a change**: stage it (`git add <files>`), write the commit message to a file, then `bin/ship.sh <message-file>`: it takes the next `-jw.N` itself (give a version first to pick one). `SHIP_SKIP_CI=1` skips the CI wait when the Actions queue is backed up. It sets the version, runs `bin/check.sh`, commits, pushes, waits for CI on that commit, updates the installed plugin, checks it matches the repo and removes the older versions from the plugin cache; finish with `/reload-plugins`. An unchanged version reads as "already at the latest version", so the script refuses one.
> - **Update in place, never reinstall**: `claude plugin marketplace remove` and `claude plugin uninstall` (even with `--keep-data`) delete the plugin's `/config` options from `~/.claude/settings.json` (`pluginConfigs`). If a reinstall is unavoidable, save `jq '.pluginConfigs["flightdeck@claude-flightdeck"]' ~/.claude/settings.json` first and write it back after.
> - **Merge upstream**: `git fetch upstream && git merge upstream/main`, then set the version to the new upstream release plus `-jw.1` and rerun the tests.
> - **CI**: `bin/check.sh` runs CI's checks locally, every Claude Code in the `ci.yml` matrix plus `tsc` against the types its `types: true` engine writes (about 30 s once the engines are cached in `~/.cache/flightdeck-ci/`). `git config core.hooksPath .githooks` runs it before every push. CI itself ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on push and PR; GitHub Actions must be enabled for this fork; run it by hand with `gh workflow run CI -R james-wang-sage/claude-flightdeck`.

**A Claude Code mod that puts a live agent dashboard in your terminal**: context and cost, an advisor timeline, every permission check, and your subagents as cards or swimlanes. Every number comes from a real session event, and nothing leaves your machine.

<p align="center">
  <img src="docs/media/demo.gif" alt="Flightdeck during a live session: five audit subagents fan out as cards, switch to swimlanes and finish, while the permission gate fills with checks" width="520">
</p>

<p align="center">
  <a href="#install">Install</a> · <a href="#what-you-see">What you see</a> · <a href="#what-it-can-reach">What it can reach</a> · <a href="#configure">Configure</a> · <a href="#troubleshooting">Troubleshooting</a> · <a href="CHANGELOG.md">What's new</a>
</p>

## Install

Inside Claude Code (2.1.339 or later):

```
/plugin marketplace add scasella/claude-flightdeck
/plugin install flightdeck@claude-flightdeck
/reload-plugins
/flightdeck
```

<details>
<summary><strong>From the terminal, or from a clone</strong></summary>

```sh
claude plugin marketplace add scasella/claude-flightdeck
claude plugin install flightdeck@claude-flightdeck
```

Or load it straight from a clone, for one session:

```sh
git clone https://github.com/scasella/claude-flightdeck
claude --plugin-dir ./claude-flightdeck
```

</details>

The installer may say config options aren't set; the defaults are fine, and [`/config`](#configure) changes them.

Mods are an early-access Claude Code feature and their API can change between releases. If something breaks, see [Troubleshooting](#troubleshooting).

## What you see

https://github.com/user-attachments/assets/9ad0fcc3-c81c-427a-a743-f7b6c49f5885

<p align="center">
  <img src="docs/media/docked-session.png" alt="Claude Code in fullscreen with the Flightdeck pane docked beside the transcript" width="820">
</p>

| Docked beside the transcript | Inline above the prompt |
| --- | --- |
| <img src="docs/media/docked-pane.png" alt="The docked pane: main model vitals, architect timeline, permission gate, five agents as swimlanes, last-turn receipt and session log" width="380"> | <img src="docs/media/inline-mini.png" alt="The inline mini layout: the model, context gauge, session cost and architect consults; the permission gate strip and totals; the last turn's duration, agents, edits, errors and cost" width="420"><br><br>On the main screen, without fullscreen, the pane is a summary of at most 8 rows; up to 3 agents join it when the session has subagents. |

| Panel | Shows | From |
| --- | --- | --- |
| **main** | model, effort, permission mode, request count; a context gauge with compactions (⟲, or ⟲~ when [estimated](#what-is-inferred-not-measured)), measured against the compaction window when the session compacts in a smaller one than the model's (`autoCompactWindow`, or Claude Code's own), its warnings at 80% and 90% of the point it compacts at (`autoCompactThreshold`, about 367K of a 400K window, or where an auto-compaction was [seen](#what-is-inferred-not-measured) to run when lower); cost and the first two rate-limit windows when your plan reports them, with the time to each reset (↻) from 56 columns, red once a window's use passes its budget so far (1/7 of a week a day, the whole of the current day counted) and amber from 90% of that (80% and 90% used when its reset is unknown); the last main-loop request's time to first token | `turn.step`, `session.measure`, `session.compact`, `$.session.usage()` (at each main-loop request, and its local `summary` breakdown, once per model, for the compaction window); the permission mode from `classic.UserPromptSubmit` and `agent.spawn` |
| **architect** | consults on a timeline, whether one is running, how long the last took; optionally the moment of each consult; the first line of a subagent architect's advice | a spawn of a matching agent type, or a matching server tool in the assistant's rows |
| **gate** | one cell per permission check: green allowed without asking, blue decided by the auto-mode classifier or you and then run, amber pending, red ✗ denied, dim if made inside a subagent. Totals, and a drill-down per tool family with credentials masked | `tool.check`, settled by the `tool.call` around it |
| **agents** | one row per agent, the newest five: status glyph, task, a lane on one shared time axis, a running clock. Its hotkey (1–5) expands it: full task, type, model, status, steps, live context and output tokens, tool calls, answer. The panel hides 5 s after the last agent ends | `agent.spawn`, `turn.step`, `tool.call`, `turn.complete` |
| **background** | shells run in the background and monitors, the newest five: what each does, how long it has run, a monitor's events and time left; the main box's `idle` counts them; an ended one stays, marked done or stopped, the panel hiding 5 s after the last ends and coming back with the next | a `Bash` call's `backgroundTaskId`, a `Monitor` call, their task notifications, `TaskStop` |
| **loops** | model loops that match no card: workflow agents, compactions, memory forks | `turn.step` ids no card claims |
| **receipt** | the running turn, or the last one: duration, agents, edits, errors, cost added | `turn.start`, `turn.complete` |
| **log** | prompts, spawns, completions, consults, edits, errors and denials; filtered to one agent while you view its transcript | all of the above |

Each log line names who it is about, in a column as wide as the longest fixed name:

| Name | Lines | When |
| --- | --- | --- |
| `you` | your prompt, and a message you send mid-turn | a turn opens with text you typed |
| `engine` | `task notification`, `agent message from …` | a turn opens with text the engine injects in a tag: a background agent's report, a background command ending, a scheduled wake-up |
| the architect's label (`advisor`) | the moment of a consult, then `advice: …` | each consult |
| a subagent's name, cut to the column | `spawned · <type>`, `resumed`, `done · <time>`, `hit max_tokens`, and its tool calls | a subagent runs |
| `gate` | `denied by rule · …` | a permission rule refuses a call |
| `main` | `context compacted`, and the main model's tool calls | a compaction; any call |

A tool call is one line when it is an edit, fails (`✗`; in colour except under `mono`) or is refused (`denied`); successive ordinary calls share one dim line counted by tool (`Bash ×9 · Read ×2`). A session that runs no subagent, no background task and no consult shows only `you` and `main`.

Connectors animate only while work flows: a turn is running, an agent is running, or a consult is open. Panels with nothing to show take no room, so a session without subagents shows just the main box and the log.

### Colour means attention

Under `mono`, the default, brightness says how much a thing asks of you:

- **Grey** is the resting state: everything you need not act on, the pane's frames, labels and figures.
- **Near-white** asks for a glance: your own messages in the session log, and a clock still running.
- **Colour** asks for more: green while the main loop is working; amber, then red, for a context near its
  compaction or a rate-limit window ahead of its budget. An error in the session log stays grey, marked
  `✗`: the main loop works around a failure itself, so there is nothing for you to do.

A mark that only tells one item from another (the advisor moment that fired, a gate verdict) uses a
shape or a shade of grey, never white or colour.

## Use

| Command | Does |
| --- | --- |
| `/flightdeck` | open the pane |
| `/flightdeck close` | close it |
| `/flightdeck reset` | clear agents, checks, consults, log and the turn (cost, rate limits and compactions stay) |
| `/flightdeck layout auto\|compact\|wide\|mini` | override the layout for this session |

Focus the pane with `ctrl+x tab`, then:

| Key | Does |
| --- | --- |
| `1`, `2`, … | expand an agent card or lane: its full task, last 3 tool calls, start of its answer |
| `f` `s` `o` | open the gate's file / shell / other drill-down: the last 5 checks and their verdicts |

`/clear` resets the pane along with the conversation.

## Where it runs

- **Fullscreen terminal:** docked beside the transcript; two columns from 110 columns wide.
- **Main-screen terminal:** inline above the prompt, as the 8-row summary.
- **Desktop app, VS Code, mobile:** the same panels, plus the agents drawn as an SVG time axis. VS Code and mobile can't animate, so connectors and clocks are static there. (The VS Code extension may show no pane at all yet: see [Troubleshooting](#troubleshooting).)

With `openOnStart`, the pane opens by itself when a session starts, in terminals at least 144 columns wide; below that, `/flightdeck` opens it. Colours come from your Claude Code theme, so light, dark and colour-blind themes all read.

## What it can reach

Flightdeck only watches. Every hook passes its event on unchanged: it never denies, rewrites or delays a tool call, a prompt or a subagent.

| It sees | Through |
| --- | --- |
| every tool call's name and input, and whether it failed | `tool.call` |
| every permission verdict | `tool.check` |
| subagent spawns, their model requests and token usage, and their final answers | `agent.spawn`, `turn.step`, `turn.complete` |
| your prompts' first 70 characters, for the log | `turn.start` |
| context, cost and rate-limit readings | `session.measure`, `$.session.usage()` |
| the context breakdown `/context` shows (its categories, memory-file paths, MCP tools, agents and skills), estimated locally once per model; it keeps only the compaction window from it | `$.session.usage({ breakdown: 'summary' })` |
| advisor tool calls in the assistant's responses (their content is encrypted) | `session.append` |

What it keeps: short summaries (a tool name plus a path or command, the start of each prompt, an agent's task and answer, the architect's advice, all with credentials masked) in session state. The session log, the agent cards, the permission checks, the architect's consults and the turn receipt are also kept with the conversation (`lasts: "transcript"`): Claude Code writes them into the session's transcript file, so a resume or a fork brings them back, a rewind puts back what stood then, and `/clear` or `/flightdeck reset` starts without them. It makes **no** network requests, runs no processes, reads and writes no files, stores nothing across sessions, and calls no model. `claude plugin validate .` prints exactly what it hooks and calls.

## What is inferred, not measured

- **`interrupted` agents.** A card still running when the session's process ended comes back from a resume as `interrupted`, ended at its last step (at its spawn if it took none): the agent did not outlive the process, but when it stopped is not reported.
- **Architect moments.** "Before a plan" means no edits yet this turn, "error repeats" means 2+ main-loop errors in a row, "before done" means edits were made. They are labelled `(inferred)`; turn them off with `moments: false`.
- **Compactions under the built-in guard.** Where Claude Code's guard keeps `session.compact` from Flightdeck (see [Troubleshooting](#troubleshooting)), the count is estimated. Claude Code reports no context fill until the first response after a new session, a `/clear` or a compaction. So a main-loop request that finds no fill after a response came back counts as a compaction. The main box shows `⟲~1`, with `(estimated)` when there's room, and the log says `context compacted (estimated)`. A rewind to your first prompt reads the same way, so it counts too. Wherever `session.compact` runs, its count replaces the estimate.
- **Server-side advice is encrypted.** For a server tool such as Claude Code's `advisor`, the pane counts and times the consult but cannot show what it said.
- **Per-agent context is the latest request's whole input** (uncached + cache read + cache write). It is labelled `ctx`, not cost: the API has no per-agent cost.
- **Other loops** can't tell a workflow agent from a compaction fork; both are model loops no card claims.
- **A stopped agent's background tasks.** Stopping an agent (TaskStop) kills the shells and monitors it started, and no notice comes for them: they are marked `stopped` at the time of the stop.
- **A background agent's first step** can arrive before its card exists, so its usage may show one step late.
- **Context against the compaction window.** When the session compacts in a smaller window than the model's, the gauge, `tokens/window` and the status line's `ctx N%` measure against that window, so they read higher than Claude Code's own status-line percentage (and claude-hud's), which measure against the model's window. Auto-compaction runs a little before 100%, at its threshold inside that window.
- **Where the context compacts, when the host reports it wrong.** The warning colours are measured from the threshold the context breakdown reports (`autoCompactThreshold`), or from where an auto-compaction of the main loop was seen to run (`session.compact`'s `tokensBefore`) when that is lower. Claude Code 2.1.339 reports 967K for an Opus 1M session that compacts at about 365K, so until Flightdeck has seen one auto-compaction in that window the colours come too late. The point seen is kept per model window in the plugin's store and used by later sessions; the log says which applies (`ctx compacts at 365k as seen (host reports 967k)`). Under the built-in guard, which keeps `session.compact` from Flightdeck, nothing is learnt.
- **Time to first token.** `ttft` is timed at Flightdeck's own `turn.step` hook, so it includes everything beneath it: other plugins' hooks, the engine, the network and any retry. When the model's thinking isn't streamed, the first piece arrives after it, so `ttft` includes the thinking. Measured, not inferred, but not the API's own figure. There is no output rate: the reported tokens include thinking, so a rate over the visible stream isn't a real speed.

## Configure

In `/config`, or under `pluginConfigs[<id>].options` in your user `settings.json`, where `<id>` is how Claude Code loaded the plugin: `flightdeck@claude-flightdeck` when installed from the marketplace, `flightdeck` (or `flightdeck@inline`) with `--plugin-dir`. An entry under another key, or in project settings (`.claude/settings.json`), is ignored without a warning. From a terminal, `claude plugin configure flightdeck@claude-flightdeck` lists the options and which are unset, and saves them with `--values-stdin`.

| Option | Default | Meaning |
| --- | --- | --- |
| `architectPattern` | `Advisor` | case-insensitive regex for agent types and server tools that count as the architect |
| `matchDescriptions` | `true` | also match agent descriptions, not just type names |
| `architectLabel` | `Advisor` | the architect's name in the pane |
| `gateLabel` | `Gate` | the permission panel's name |
| `panels` | `main,architect,gate,agents,loops,background,receipt,cache,log` | which panels show, in order; `gate` also needs `gatePanel` |
| `gatePanel` | `false` | show the gate (permissions) panel; off, `panels` listing `gate` does not bring it back |
| `layout` | `auto` | `mini`, `compact`, `wide`, or `auto` (mini inline, wide from 110 columns docked) |
| `paneColumns` | `66` | columns the docked pane asks for, 40 or more. Claude Code caps the dock at 45% of the terminal, and a width you dragged it to, in this session or an earlier one, wins. The wide layout starts at 110, so it needs a terminal of about 245 columns, or `layout: wide` |
| `motion` | `while-active` | `off` keeps connectors still |
| `moments` | `true` | show the inferred consult moments |
| `palette` | `mono` | `mono` draws the pane in the theme's grey, your own lines in the session log near-white, a log error grey with its `✗`, a nearly full context or week in colour; `theme` colours each panel from your theme; `pastel` uses fixed colours tuned for dark terminals |
| `openOnStart` | `true` | ask to open the pane when a session starts |
| `statusLine` | `false` | context, running agents, consults and denials in the status line |

## Troubleshooting

**The pane doesn't appear.**
- Check `claude --version` is 2.1.339 or later, then run `/reload-plugins` and `/flightdeck`. On an older version the transcript says `flightdeck: hooks module did not load: …`.
- Below 144 columns, Claude Code won't seat a pane nobody asked for; `/flightdeck` opens it at any width.
- Look in the transcript for a dim line starting `flightdeck:`. It names the hook that failed or the reason the pane was refused. Please [open an issue](https://github.com/scasella/claude-flightdeck/issues) with it.
- If the pane shows only `draw failed (…)`, its drawing hook threw; include that line in the issue too.

**Nothing shows in the VS Code extension.** In one report its 2.1.296 build ran Flightdeck's hooks but showed no pane, and none for another mod either ([#5](https://github.com/scasella/claude-flightdeck/issues/5)). Run `claude` in VS Code's integrated terminal instead, then `/flightdeck`: an integrated terminal is usually narrower than the 144 columns the pane needs to open by itself.

**Under a Team or Enterprise login, the permission mode is missing or stale, and compactions are estimated.** On a machine with managed settings, or in a session on a Team or Enterprise `/login`, Claude Code loads a built-in guard, `cc-plugin-sec-default`, that never runs a user-installed plugin's hooks on `classic.*` events or `session.compact` (see "Know which hooks of a user's mod don't run" in [Manage mods for your organization](https://code.claude.com/docs/en/plugins/mods/admin)). No other event a user's plugin can hook carries the permission mode except a subagent's start. So the main box shows no mode until a subagent starts, and then the mode as it was at that start. Until then, in auto mode the gate credits the calls the classifier cleared to `you`. Compactions are counted from the context Claude Code reports at each request instead, so the main box marks them `⟲~` and the log says `context compacted (estimated)` (see [What is inferred, not measured](#what-is-inferred-not-measured)). On 2.1.299 or later, `/plugin` shows a note naming those two hooks. The rest of the pane works. An administrator can let the hooks run by installing Flightdeck as one of the organization's own mods ([#23](https://github.com/scasella/claude-flightdeck/issues/23)).

**Options seem ignored.** Check the key in your user `settings.json`: `pluginConfigs["flightdeck@claude-flightdeck"]` when installed, `pluginConfigs["flightdeck"]` with `--plugin-dir`. See [Configure](#configure).

**Colours look wrong.** Set `palette` to `pastel` in `/config`.

**It's too much motion.** Set `motion` to `off`.

**Counters look stale after an update.** Run `/flightdeck reset`.

## How it works

| File | Holds |
| --- | --- |
| [`hooks/register.tsx`](hooks/register.tsx) | the event hooks, state access, and one function per panel |
| [`hooks/core.ts`](hooks/core.ts) | every reducer, formatter and layout rule as pure functions, so behaviour is testable directly |
| [`hooks/rail.tsx`](hooks/rail.tsx), [`hooks/elapsed.tsx`](hooks/elapsed.tsx) | surface modules: animated connectors and live clocks that redraw only themselves, on the surface's own frame clock |
| [`types/index.d.ts`](types/index.d.ts) | the state contract |
| [`tests/`](tests) | 65 tests: pure behaviour, plus drawings mounted on every surface at 24–120 columns, with every width from 24 to 40 checked for anything that spills past its box |

State lives in `$.state` atoms. Every read is merged over defaults, so a missing or older field never breaks the pane; an update that changes the state's shape may still reset its counters once. New to mods? Start with [Claude Code mods](https://claude.com/blog/claude-code-mods) and [Getting started with Claude Code mods](https://claude.dev/blog/getting-started-with-claude-code-mods/).

## Related projects

Flightdeck works alongside these, and owes ideas to them:

- [claude-hud](https://github.com/jarrodwatts/claude-hud): context, limits, tools and agents in your status line. Use both: that's the status line, this is the pane.
- [zoetrope](https://github.com/furkankly/zoetrope): a Claude Code or Codex session as a live flow graph.
- [ccusage](https://github.com/ccusage/ccusage): cost reports from your session logs.
- [awesome-claude-code-mods](https://github.com/karanb192/awesome-claude-code-mods): the index of Claude Code mods.

## Develop

```sh
claude --plugin-dir .            # load it; edits hot-reload
claude plugin validate .
claude plugin test .
npx -p typescript tsc -p .       # after the first load, which writes .claude-plugin/types/
```

`bin/check.sh` runs validate and the tests on the Claude Code pinned in `ci.yml` (2.1.339, the only version this supports), then `tsc` against its types. It checks the git index, not the working tree: stage first. `git config core.hooksPath .githooks` runs it before each push. A change that needs a newer Claude Code moves the pin here and in `ci.yml` together. `bin/ship.sh <version> <msg-file>` releases.

**The API reference** is `.claude-plugin/types/claude-code/index.d.ts`, written when Claude Code loads the mod; the running Claude Code's own copy is the `plugin-authoring` skill's `types/claude-code.d.ts`, under `/private/tmp/claude-<uid>/bundled-skills/<version>/*/plugin-authoring/`. Grep it before assuming what the host draws or accepts: left out, a pane's `backgroundColor` is the host's grey, not the terminal's.

### Testing notes

What the test kit (`claude-code/testing`) does not show at first sight:

- **No `console.log` output.** To see a value, fail on it: `expect(value).toEqual(['DBG'])` prints it in the report.
- **`ui.drawn()` is the element tree, not text.** Assert with `ui.find` / `ui.findAll`.
- **`find({ text })` matches every element whose text contains the match, the Boxes around a Text included.** Pass `type: 'Text'` when counting or reading a colour, and add no wrapper Box around a log line's Text.
- **The mock clock starts at 0, and `$.clock` and `$.state` are not there.** Advance with `clock.advance()` from `engine(on)`.
- **A test for a fix fails without the fix.** `bin/bites.sh <fixed file>...` runs the tests with those files at HEAD, restores them, and lists what failed.
- **Every hook is registered before the test first calls `$`.** A later `on(...)` throws; to vary a result, branch inside the handler registered at the start.
- **A live clock is an `els.Client` element, not a Text.** `find({ text })` misses it: find it by its key and read `props.props.color`.
- **The default palette is `mono`**, and it gives uncoloured text `color: 'inactive'`. A test of a colour sets `{ options: { palette: 'theme' } }` or expects the mono grey.
- **What the host reports can differ between sessions.** A headless `claude -p` run and an interactive one can get different figures (2.1.339: the compaction threshold was 400K/367K for Haiku headless, 1M/967K for Opus interactive). Reproduce with the same model and session kind; to log from a mod, `$.fs.write` a file, since the status line is hidden while the pane is open.

### Ground rules

- **Colour means attention.** Grey rests, near-white asks for a glance, colour asks for more (see [Colour means attention](#colour-means-attention)). A mark that only distinguishes uses a shape or a grey.
- **A test's title states only what it asserts.**
- **Real data only.** Every number on the pane comes from a session event. If something is inferred, label it in the pane and in [What is inferred](#what-is-inferred-not-measured). Before deriving a figure, search the API reference for a field that reports it, and check it against what the session really does: the breakdown's `autoCompactThreshold` replaced `rawMaxTokens`, and a compaction seen below it overrides it.
- **Watch, don't act.** Hooks pass their events on unchanged; Flightdeck never denies, rewrites or delays anything.
- **Behaviour in `hooks/core.ts`.** Reducers and layout rules are pure functions with tests. `register.tsx` wires them to events and draws.
- **Narrow panes.** Check a drawing change at 24, 40, 64 and 120 columns; a test checks every width from 24 to 40 for anything that spills past its box.
- **One line, several colours: a row, not nested Texts.** Draw it with `line()` in `register.tsx`, pieces a gap apart: the desktop app wraps the pieces of a Text that nests Texts, and collapses runs of spaces.
- **No secrets in state.** Anything stored from a tool input, a prompt, an agent or the architect goes through `redact()` first, before any cut, and each of its patterns runs in time linear in its input.

Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
