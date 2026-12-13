# Working on FluxAgent

Keep the bridge generic. Examples and tests use fictional identities, repositories,
and messages. Never add real bot tokens, private hostnames, chat history, or local
account configuration. Keep private deployment instructions outside this repo.

Read README.md and SECURITY.md before changing execution or authorization. Preserve
explicit mentions, allowlists, final-response-only output, subprocess limits,
shared writer locks, and per-user session/control isolation. Never run live bots
or paid agent turns as part of tests. Run npm run check and npm test.

Make small focused commits with short lowercase messages, sign commits with the
maintainer's configured key, and do not add co-author trailers.
