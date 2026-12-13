# Configuration

Start with `node src/cli.mjs init` or adapt [examples/config.json](../examples/config.json).
The JSON and token file must be private regular files with mode 600. All relative
paths resolve against the config file's directory. The workspace must already exist.

| Field | Meaning |
| --- | --- |
| `instance` | HTTPS origin used for Fluxer discovery, e.g. `https://chat.example.org` |
| `botId` | Expected bot user ID, as a string |
| `allowedUsers` | Nonempty list of users allowed to invoke this bot |
| `allowedGuilds` | Nonempty list of permitted communities |
| `allowedChannels` | Optional channel IDs; empty means all channels in those communities |
| `workspace` | Working directory and repository context for agent turns |
| `stateDir` | Private state directory outside the workspace, unique to this bot |
| `tokenFile` | File containing only the bot token, outside the workspace |
| `lockFile` | Optional shared writer lock outside the workspace |
| `agent` | Adapter configuration described in [adapters.md](adapters.md) |
| `gitPull` | `false` by default; clean fast-forward pull before each turn if enabled |
| `limits` | Optional limits listed below |

If omitted, the writer lock is derived from the canonical workspace path under
`~/.local/state/fluxagent/locks/`. Bots running as the same OS user against that
workspace therefore share the same default lock. To coordinate with an existing
worker or across accounts, explicitly configure the same accessible lock path.
All writers must participate; advisory locks cannot stop an unrelated editor.

The bridge also holds a nonblocking `bridge.lock` in `stateDir` for its lifetime.
A second instance using the same state directory refuses to start. Different
bots need distinct state directories and tokens, even when sharing a workspace.

| Limit | Default | Allowed range |
| --- | ---: | ---: |
| `maxQueued` | 5 | 1–50 queued turns, plus one active turn |
| `maxPrompt` | 24,000 | 100–100,000 characters |
| `maxResponse` | 64,000 | 100–1,000,000 characters |
| `maxOutput` | 2,097,152 | 1,024–16,777,216 stdout bytes per CLI turn |
| `progressSeconds` | 120 | 10–3,600 seconds |
| `timeoutSeconds` | 0 | 0–86,400 seconds; 0 means no time cutoff |

The timeout includes waiting for the shared lock. Progress is intentionally
coarse: elapsed time and queued/working status, never raw reasoning or tool data.
Replies are chunked conservatively below Fluxer's ordinary message limits;
Markdown code fences can span chunks. An instance with a smaller custom message
limit may need an adjusted chunk size in `src/policy.mjs`.

## State and retries

`sessions.json` is written atomically with mode 600. It contains session IDs,
configuration fingerprints, timestamps, and the last 1,000 handled message IDs;
it does not contain prompts or responses. Agent CLIs may keep their own local
conversation logs according to their configuration.

State corruption or persistence failure blocks new work. Preserve the file for
inspection; do not delete it while a bridge instance is active. If state must be
replaced, stop the service and move the old file aside first. The next process
ignores messages created before its startup, including old history.

Accepted requests are not a durable job queue. Restarting drops pending work
without replaying it. A job may have changed files before a crash or failed reply;
inspect those changes before explicitly requesting a retry. Final-reply delivery
and filesystem side effects do not form an atomic transaction.

For an expired CLI session, use `@Bot !new` in the same channel after its queued
and active turns finish. Changing `agent` settings or `workspace` also starts
fresh sessions through the configuration fingerprint.
