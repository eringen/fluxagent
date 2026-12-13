# Running as a service

The base runs on Linux and macOS; the optional service generator targets Linux
systemd user services. Authenticate the CLI as the same OS account that will run
the service. Keep FluxAgent code separate from the agent's working repository.

## Linux user service

On the target host, after setup and a successful offline `doctor` check:

```sh
node src/cli.mjs service \
  --config "$HOME/.config/fluxagent/coder/config.json" \
  --name coder \
  --output /tmp/fluxagent-coder.service
```

This generates a unit using that machine's Node executable, repository path,
config path, and PATH. Review it, then install it:

```sh
mkdir -p "$HOME/.config/systemd/user"
install -m 600 /tmp/fluxagent-coder.service \
  "$HOME/.config/systemd/user/fluxagent-coder.service"
systemctl --user daemon-reload
systemctl --user enable --now fluxagent-coder.service
journalctl --user -u fluxagent-coder.service -f
```

The generated file does not contain the bot token, does not start a service, and
refuses to overwrite an existing output file. It sets `UMask=0077`,
`NoNewPrivileges=yes`, process-group cleanup, and a restart delay. It is not a
full filesystem or network sandbox. Add reviewed resource limits and account or
container isolation appropriate to the agent's intended tools. `NoNewPrivileges`
prevents privilege escalation through programs such as sudo in this service.

Long-term operation after logout may require user lingering:

```sh
loginctl enable-linger YOUR_SERVICE_USER
```

Whether that command needs administrator authorization depends on the host.
For macOS, run the bridge in the foreground or configure a separate launchd
service using your normal host-management process.

## Two agents in one workspace

Run `init --name reviewer --agent gemini` for a second bot. Give it a different
Fluxer bot account, token, and state directory. Use the same workspace and writer
lock as the first bot. Start it with a separately generated service unit.

The shared lock coordinates these bridge turns and participating external
workers; it does not make independent background writers safe. Instructions for
commits, task claims, and agent handoffs belong in the workspace. Do not start
unmanaged background processes that continue editing after their CLI turn exits.

## Verify a deployment

After startup, confirm the bridge reports that it is connected. From an allowed
user in an allowed channel, explicitly mention the bot with a small read-only
request, then confirm the final answer returns. Check that `!status` works only
with a mention and that ordinary conversation does not start a turn.

Use synthetic tests for rejected users and bot messages rather than impersonating
other users in a live community. Verify a shared-lock/cancellation scenario in a
disposable workspace before granting broader write access. The repository's
regression suite runs these scenarios without a real bot or paid model call.

## Update or recover

Stop the service, preserve its private configuration/state, pull the reviewed
repository revision, run `npm ci --ignore-scripts`, `npm run check`, and `npm test`,
then restart. Regenerate the unit if Node, PATH, or repository paths changed.
Keep the prior revision available for rollback; do not overwrite unrelated work.

A restart does not replay unfinished turns. Inspect the workspace before sending
a fresh mention for interrupted work. `!new` clears only the requesting user's
session mapping in the current channel; it does not restore files.

To stop a bot:

```sh
systemctl --user disable --now fluxagent-coder.service
```

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No connection | HTTPS discovery origin, bot token, instance availability, expected bot user ID |
| Mentions ignored | Real mention syntax, user/community/channel IDs as strings, message newer than startup |
| Waiting for workspace | Other participating worker holds the lock; `!status` remains available |
| Agent failed | CLI login, workspace trust, required flags, permission policy, optional Git pull, stdout limits |
| Git pull fails | Clean working copy, configured upstream, reachable remote, fast-forward history |
| State storage failed | Private file permissions, valid state JSON, free disk; preserve existing state |
| Duplicate instance | Another process already holds this bot's `stateDir/bridge.lock` |
| Need model change | Edit `agent.model` in config, then restart; next turn starts a fresh session |

Raw CLI diagnostics are not copied to chat or bridge logs. Reproduce the CLI
command locally in a private terminal when investigating an adapter error.
