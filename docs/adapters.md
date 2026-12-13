# Agent adapters

Install and authenticate the selected CLI separately, as the service account.
FluxAgent uses argument arrays, never a shell command assembled from chat text.
Model names are optional and have no hardcoded defaults.

## Codex

```json
{"type":"codex","command":"codex","mode":"read-only","model":"YOUR_MODEL_ID"}
```

Omit `model` to inherit the CLI default. Modes are `read-only`, `workspace-write`,
and `auto-review`. The last maps to `--approve-for-me`; it depends on support in
your installed Codex version. No sandbox-bypass flag is added.

The adapter runs `codex exec --json`, sends the request on stdin, reads the final
answer from `--output-last-message`, and retains only `thread.started` metadata
from JSONL. Saved sessions use `exec resume`. It never sends the JSONL stream to
chat. Verify available flags using `codex exec --help`.

Reference: [Codex non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode).

## Gemini CLI

```json
{"type":"gemini","command":"gemini","mode":"plan"}
```

Modes are `plan`, `default`, and `auto_edit`, passed as `--approval-mode`.
The adapter supplies the request on stdin, asks for `--output-format json`,
reads only `response`, and resumes the returned `session_id` when available.
If a CLI version does not return a session ID, subsequent turns start fresh.
Approval mode is not equivalent to an OS sandbox; configure the CLI accordingly.

References: [headless output](https://geminicli.com/docs/cli/headless/) and
[CLI flags](https://geminicli.com/docs/cli/cli-reference/).

## Antigravity (`agy`)

```json
{"type":"agy","command":"agy"}
```

The compatibility adapter expects `--output-format json`, `--print=...`,
`--conversation ID`, and `--print-timeout 0`. It accepts only a successful JSON
envelope with `status: "SUCCESS"` and a string `response`; it retains the optional
`conversation_id`. Authentication, permissions, and installation remain under
your CLI's policy. No raw-text fallback or permission-bypass option is used.

Check these flags with your installed `agy --help`. Unlike the other adapters,
this CLI's prompt is passed as one argument, so it can be visible to local
process inspection. Use a separate OS account where that matters.

## Custom CLI protocol

```json
{
  "type":"custom",
  "command":"/absolute/path/to/node",
  "args":["/absolute/path/to/my-adapter.mjs"]
}
```

A custom adapter receives one JSON object on stdin:

```json
{
  "protocol":1,
  "prompt":"Bridge instructions and the current user request",
  "sessionId":null,
  "context":{"guild":"200","channel":"300","user":"100","message":"400"}
}
```

It must exit zero and write exactly one JSON result to stdout:

```json
{"response":"The agent's final answer only.","sessionId":"optional-session-id"}
```

Return `null` or omit `sessionId` for a stateless adapter. Session IDs must start
with a letter or digit and contain only letters, digits, dots, underscores,
colons, and hyphens (up to 200 characters). An `error` field, malformed output,
nonzero exit, missing response, or exceeded size limit fails the turn.

[custom-adapter.mjs](../examples/custom-adapter.mjs) is an offline protocol example.
Replace its response with an invocation of your CLI and a parser for that CLI's
explicit final-response field. Do not copy streaming reasoning, stderr, or tool
output into `response`. Wrapper programs are trusted code and must enforce this
contract; the bridge cannot determine whether arbitrary prose is a final answer.

No output fields beyond the final response and validated session ID reach chat.
Stderr is discarded, and failures return a fixed troubleshooting message. Test
an adapter locally without a bot before deploying it.
