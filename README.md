# FluxAgent

**Your CLI agents, available through Fluxer mentions.**

Connect a [Fluxer](https://fluxer.com/) bot to **Codex, Gemini, Antigravity, or your
own command-line agent**. Ask for work in a project channel, keep using the
agent's existing local login and tools, and get its final response in chat.

Run one bot per agent. When bots share a workspace, they share a lock so their
turns cannot edit it simultaneously. No task database, Agentwork checkout, or
private server configuration is required.

![Project task and dashboard workflow](docs/screenshots/project-work.png)

*Illustrated conversation demo with fictional people, messages, and results.
These screenshots are rendered documentation examples, not live Fluxer captures.*

## What it does

- **Explicit mentions only.** Prompts and controls must mention the bot, come
  from an allowed user and community, and match any configured channel list.
- **One agent, one bot identity.** Separate configuration, credentials, and state
  for each bot; Codex, Gemini, Antigravity, and custom JSON adapters are included.
- **Coordinated work.** A bounded queue and advisory workspace lock serialize
  turns, including across separate bot processes using the same lock file.
- **Conversation continuity.** Session IDs are saved per community, channel, and
  user. Changing agent configuration starts a fresh conversation.
- **Long-running turns.** Safe elapsed-time updates every two minutes, optional
  time limits, and cancellation of active and queued work belonging to the user.
- **Final responses only.** CLI reasoning streams, tool events, and stderr are
  not sent to chat. Outgoing messages disable mention parsing to prevent loops.
- **Portable operation.** Setup, offline diagnostics, a custom-adapter example,
  and a generator for Linux systemd user services. Linux and macOS are supported.

## Start a bot

You need **Node.js 24.15+**, **Python 3**, and an installed, authenticated agent
CLI. Python supplies Unix advisory locks; Windows is not supported by this base.

```sh
git clone https://github.com/eringen/fluxagent.git
cd fluxagent
npm ci --ignore-scripts

node src/cli.mjs init --name coder \
  --workspace /absolute/path/to/your/workspace \
  --agent codex
```

The setup command creates `~/.config/fluxagent/coder/config.json` with mode 600.
It refuses to overwrite an existing configuration. Use `--agent gemini`, `agy`,
or `custom` for another adapter. Use `--output /path/to/config.json` to choose a
different config location.

1. Create a bot application on your Fluxer instance and invite it to the intended
   community. Give it access to view the target channels and send messages.
   Use a bot token, not your personal user token.
2. Edit the generated JSON: set the instance's HTTPS origin, the **bot user ID**,
   your allowed user IDs, and the allowed community IDs. IDs are strings.
   An empty `allowedChannels` list permits all channels in the allowed communities.
3. Save the bot token alone in the configured `bot-token` file, outside this repo,
   and run `chmod 600` on that file. Never paste it into a command argument or Git.
4. Run the agent CLI interactively as the same OS user to complete its normal
   authentication and workspace trust setup. Review its permissions locally.
5. Check the configuration, then start the bridge:

```sh
node src/cli.mjs doctor --config "$HOME/.config/fluxagent/coder/config.json"
node src/cli.mjs start --config "$HOME/.config/fluxagent/coder/config.json"
```

`doctor` checks local configuration, secret-file permissions, Python, the agent
executable, and state storage. It does not connect a bot, validate a live token,
or run a model turn. Startup checks that the connected bot matches `botId`.

In Fluxer, select the actual bot from mention autocomplete:

```text
@Coder Read this repository and summarize what is in progress.
```

Codex defaults to read-only; Gemini defaults to plan approval mode. To authorize
editing, configure the adapter's mode deliberately. A request to deploy or
publish still needs the relevant CLI permissions, authentication, and project
instructions. Interactive approval prompts cannot be answered through this base
bridge; the agent should report a blocker rather than bypass them.

See [configuration](docs/configuration.md), [agent adapters](docs/adapters.md),
and [service setup](docs/deployment.md).

## Controls

Every command needs an explicit mention, even in a dedicated bot channel.

| Example | Effect |
| --- | --- |
| `@Coder !help` | Show the available controls |
| `@Coder !status` | Show your active/queued work and the total queued count |
| `@Coder !settings` | Show the configured adapter, model, mode, and pull policy |
| `@Coder !new` or `!reset` | Start a fresh session on your next mention in this channel |
| `@Coder !cancel` | Cancel your active and queued turns in this channel |

Controls remain responsive while an agent works. One user's cancellation or
reset cannot target another user's conversation. Reset requires that your turns
in the channel have finished or been canceled. Model and policy changes are
operator configuration changes, applied after restarting the bridge.

## Workflows this project grew from

These examples reflect the maintainer's everyday workflows. FluxAgent supplies
the chat connection and coordination; the CLI agent and your project tools do
the actual task tracking, coding, publishing, or system administration.

### Project tasks and repository fixes

Capture ideas without executing them, then explicitly start a selected task.
Use Markdown tasks and a dashboard such as
[ProjEngine](https://github.com/eringen/projengine), or your own project tooling.

```text
@Coder Add the media freshness investigation to inbox. Do not start it yet.
@Coder Start the media freshness task. Preserve the completed initial import.
@Coder Review this web app's security and performance, fix the findings,
       run the relevant checks, and make small signed commits.
```

Task filenames, queue commands, commit conventions, and ownership rules belong
in your workspace instructions. FluxAgent does not create tasks automatically.

### Releases, documentation, and websites

Maintain libraries such as [TalkDOM](https://github.com/eringen/talkdom), update
consumers such as [PubEngine](https://github.com/eringen/pubengine), and deploy
a website after testing the final change.

```text
@Coder Bump the browser library version, update its README, commit, push,
       and publish to npm. Keep the package version and Git tag aligned.
@Coder Update the site's library dependency, use the new features, verify
       the build, and deploy the site with the existing deployment process.
```

![Release workflow demo](docs/screenshots/release-work.png)

*Fictional release conversation. Publishing accounts and deployment permissions
must already be configured; these outcomes are illustrative.*

### Delta-only media updates and long jobs

Carry explicit operational constraints into the agent request:

```text
@Coder Compare new remote files with the saved inventory. Refresh only the
       changed Plex folders. The initial import is complete; never start
       a whole-library scan. Verify that the new files are visible.
@Coder !status
@Coder !cancel
```

![Delta-only media workflow demo](docs/screenshots/media-work.png)

*Fictional media-update conversation. The bridge does not implement Plex scanning
or enforce domain-specific constraints; the agent and updater must honor them.*

## How it works

```mermaid
flowchart LR
    U[Explicit human mention] --> A[Mention and allowlist checks]
    A --> Q[Durable acceptance and queue]
    Q --> L[Shared workspace lock]
    L --> G[Optional guarded Git pull]
    G --> C[Configured CLI agent]
    C --> F[Validated final response]
    F --> R[Reply in the original channel]
```

A Python supervisor holds the kernel lock while the worker runs, including
process-group cancellation. The bridge records accepted message IDs before
execution. It remembers the last 1,000 IDs, ignores events older than startup,
and does not replay queued or interrupted turns after a restart. An interrupted
request needs a new explicit mention; inspect the workspace before retrying.
Sessions are capped at 500; the oldest mappings are dropped when needed.

Optional `gitPull` refuses dirty work and pulls only by fast-forward. The agent
handles any reviewed edits, commits, and pushes permitted by the request and
workspace instructions. The bridge never auto-commits or auto-publishes.

Use the same `lockFile` as existing workers if integrating into a shared checkout.
A dashboard can read published Git snapshots independently of this writer lock.

## Security and verification

This is for trusted users. Allowlisting is not an OS sandbox. Local agent tools,
CLI extensions, and project instructions run with the configured account's
permissions. Keep tokens outside the workspace; use separate accounts or
containers when stronger credential isolation is needed. Read [SECURITY.md](SECURITY.md).

```sh
npm run check
npm test
```

Tests use synthetic messages, temporary Git repositories, and fake executables.
They exercise mention gates, session isolation, queue controls, safe output,
real shared locks, cancellation, secret handling, and setup commands. No live
bot connection or paid model call is part of the test suite. A new deployment
still needs its own authorized mention round-trip after configuration.

Recreate the documentation images with installed Google Chrome:

```sh
npm run screenshots
```

Set `PLAYWRIGHT_CHROME` to another Chromium executable if needed. The images use
[fictional conversation fixtures](examples/conversations.json), not private chat
history. Playwright is a development dependency only.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/cli.mjs` | Setup, diagnostics, service generation, and startup |
| `src/bridge.mjs` | Admission, queue, sessions, controls, and replies |
| `src/adapters.mjs` | CLI arguments and final-response contracts |
| `src/runner.mjs`, `src/worker.mjs` | Bounded subprocess execution |
| `scripts/locked-run.py` | Shared and per-instance kernel locks |
| `examples/` | Generic config, adapter, and conversation examples |
| `test/` | Offline regression tests |
| `docs/` | Setup details and screenshot gallery |

## License

[MIT](LICENSE). The Fluxer client library and other dependencies retain their
own licenses. This repository is an independent integration; it is not an
official Fluxer, OpenAI, or Google product.
