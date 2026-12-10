---
name: opencode-conversation
description: Start a local OpenCode CLI conversation or send a follow-up to a saved OpenCode session, it returns the session ID and reply as plain text. Use when delegating a task or question to OpenCode from another agent or script.
---

# OpenCode conversation

Run the scripts with Bash. Replace the angle-bracketed placeholders in each example with actual values. Use the absolute path to this skill directory for `<skill-directory>`. Both scripts require an authenticated local `opencode` CLI (v2) and `jq` on `PATH`.

OpenCode runs with `--auto`: every permission not explicitly denied in the OpenCode config is approved, so the agent can edit files and run shell commands without asking. There is no sandbox.

## Start a conversation

Pass the repository path and prompt as separate arguments to [`start.sh`](scripts/start.sh). It starts a new OpenCode session in that directory.

```bash
bash "<skill-directory>/scripts/start.sh" "<repo-path>" "<prompt>"
```

Pass `.` as the repo path to use the current working directory.

```bash
bash "<skill-directory>/scripts/start.sh" . "<prompt>"
```

You can pass the content of a file as the prompt argument using command substitution. Useful if the prompt is big or you already have a file containing the prompt.

```bash
bash "<skill-directory>/scripts/start.sh" "<repo-path>" "$(<file)"
```

## Continue a conversation

Save the session ID reported by the first call (it starts with `ses_`). Pass that exact ID and the follow-up prompt as separate arguments to [`continue.sh`](scripts/continue.sh). OpenCode reuses the session's working directory, wherever `continue.sh` is called from.

```bash
bash "<skill-directory>/scripts/continue.sh" "<session-id>" "<follow-up-prompt>"
```

`continue.sh` fails with exit code 3 if the session does not exist, instead of letting OpenCode silently start a new, empty session.

A lost ID is recoverable: `opencode session list` prints the sessions of the current project, newest first, with their id, auto-generated title and last use.

## Read the result

Both commands emit the same plain-text format on stdout.

```text
opencode session id: <ID>
<First text reply from OpenCode>

<Next text reply, if any>
```

Read the ID from the first line and treat the rest of stdout as the reply. After a successful turn, the scripts return all of OpenCode's text replies in order, separated by a blank line.
On failure, stdout is empty and the error message goes to stderr. If a failed start created a session, stderr also includes an `opencode session id: <ID>` line that the caller can use to continue it. If OpenCode exits nonzero, the script returns that exit code; an error reported with a zero exit, or a turn with no text reply, returns 5.

Pass prompts as single arguments, preserving spaces and newlines. When building a subprocess call, pass an argument array directly.

## Pick the model and effort

Both scripts accept `--model PROVIDER/MODEL` and `--effort VARIANT` before their two required arguments. `--effort` requires `--model`. Some models have no efforts variants.

```bash
bash "<skill-directory>/scripts/start.sh" --model opencode/big-pickle --effort high "<repo-path>" "<prompt>"
bash "<skill-directory>/scripts/continue.sh" --model opencode/big-pickle --effort high "<session-id>" "<follow-up-prompt>"
```

The scripts translate these to OpenCode's `-m PROVIDER/MODEL#VARIANT`. With both flags omitted, OpenCode applies its normal configuration. If automation requires a specific model and effort, pass both flags on every call.

List the available models with:

```bash
opencode models
```

List the available models and their efforts with:

```bash
opencode api get /api/model | jq -r '.data[] |
  "\(.providerID)/\(.modelID): \([.variants[].id] | join(", ") // "(none)")"'
```

some models have no effort variants.

Supported variants depend on the model. An unsupported model or variant fails immediately with `Model unavailable` or `Variant unavailable` on stderr, so a wrong guess costs nothing.
