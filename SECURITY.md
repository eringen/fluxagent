# Security boundaries

A permitted mention authorizes a CLI invocation with the configured account's
filesystem and tool access. Use this for trusted users in private communities.
It is not a public multi-tenant agent service or an OS sandbox.

- Every request and control needs an explicit `<@bot-id>` or `<@!bot-id>` in its
  content. Users and communities must be allowlisted; channel restrictions are
  optional. DMs, bots, webhooks, implicit reply mentions, old events, and ordinary
  chat do not execute. Startup checks the authenticated bot's identity.
- Sessions and cancellation belong to one community/channel/user tuple. Different
  people do not share a resumed conversation. Authorized people in a channel can
  still read replies there; Fluxer channel permissions determine that visibility.
- Worker processes do not inherit `FLUXER_*` or `FLUXAGENT_*` environment variables,
  or receive token paths. Raw tool output, reasoning events, stdout logs, and
  stderr are never chat replies. Adapters must provide an explicit final response.
  The bridge redacts its exact token if it appears in a reply; that is not a
  general-purpose secret scanner.
- Keep config, bot tokens, and state outside Git and the agent workspace. Config
  and token files must be private regular files (600). State is atomically written
  with mode 600. An agent running under the same OS account can still read that
  account's files. Use separate service accounts or containers when credential
  isolation is required; environment filtering alone is not isolation.
- CLI permissions remain under the operator's control. Codex defaults to a
  read-only sandbox; Gemini defaults to plan approval mode. These are different
  mechanisms. Antigravity/custom adapters use their CLI's configured policy.
  The bridge never chooses a permission-bypass flag. Project instructions,
  extensions, MCP servers, and CLI hooks may execute code and need local review.
- Requests, output, queue length, and retained sessions are bounded. There is no
  default time cutoff; explicit cancellation or an operator-configured timeout
  stops the job's process group. The kernel lock is held through cancellation.
- Git pull is opt-in, takes the shared lock, refuses dirty files, and uses a
  fast-forward-only pull without hooks. No automatic reset, stash, commit, push,
  channel creation, attachment download, or bot-to-bot triggering is performed.
- The configured Fluxer discovery origin and its advertised endpoints are trusted
  with the bot token. Use an instance you control or trust and normal TLS checks.

Do not post credentials or exploit details in public issues. Report a suspected
vulnerability using GitHub's private reporting feature when available, or request
a private contact channel from the maintainer.
