# FluxAgent

**Your CLI agents, available through Fluxer mentions.**

FluxAgent connects a Fluxer bot to a local command-line agent. Run a separate bot
for Codex, Gemini, Antigravity, or your own CLI adapter. Keep the workspace, agent
login, model selection, and execution policy on your machine.

The bridge accepts explicit mentions from configured people and communities,
serializes work, and sends only the final response back to the request channel.
It is independent of any project-management repository or private deployment.

Setup, adapter, and service documentation is being assembled with the tested base.

## Development

Requires Node.js 24.15+, Python 3, and Linux or macOS.

```sh
npm ci --ignore-scripts
npm run check
npm test
```

[MIT licensed](LICENSE). See [SECURITY.md](SECURITY.md) for execution boundaries.
