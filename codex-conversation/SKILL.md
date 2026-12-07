---
name: codex-conversation
description: Start a local Codex CLI conversation or send a follow-up to a saved Codex thread, it returns the thread ID and reply as plain text. Use when delegating a task or question to Codex from another agent or script.
---

# Codex conversation

Run the scripts with Bash. Replace the angle-bracketed placeholders in each example with actual values. Use the absolute path to this skill directory for `<skill-directory>`. Both scripts require an authenticated local `codex` CLI and `jq` on `PATH`.

## Start a conversation

Pass the repository path and prompt as separate arguments to [`start.sh`](scripts/start.sh). It starts a saved Codex thread with `workspace-write` access in that repository.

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

Save the thread ID reported by the first call. Pass that exact ID and the follow-up prompt as separate arguments to [`continue.sh`](scripts/continue.sh). Codex reuses the saved thread's working directory and sandbox.

```bash
bash "<skill-directory>/scripts/continue.sh" "<thread-id>" "<follow-up-prompt>"
```

## Read the result

Both commands emit the same plain-text format on stdout.

```text
codex thread id: <ID>
<First completed Codex message>

<Next completed Codex message, if any>
```

Read the ID from the first line and treat the rest of stdout as the reply. After a successful turn, the scripts return all completed agent messages in order, separated by a blank line.
On failure, stdout is empty and any Codex error message goes to stderr. If a failed start created a thread, stderr also includes a `codex thread id: <ID>` line that the caller can use to continue it. If the Codex process exits nonzero, the script returns that exit code.

Pass prompts as single arguments, preserving spaces and newlines. When building a subprocess call, pass an argument array directly.

## Pick the model and effort

Both scripts accept `--model MODEL` and `--effort LEVEL` before their two required arguments. Use either flag on its own or pass both.

```bash
bash "<skill-directory>/scripts/start.sh" --model gpt-6.2-sol --effort high "<repo-path>" "<prompt>"
bash "<skill-directory>/scripts/continue.sh" --model gpt-6.2-sol --effort high "<thread-id>" "<follow-up-prompt>"
```

The scripts pass `--model` directly to Codex and translate `--effort high` to `-c 'model_reasoning_effort="high"'`. With both flags omitted, Codex applies its normal configuration. If automation requires a specific model and effort, pass both flags on every call. [CLI options](https://learn.chatgpt.com/docs/cli/reference) · [Reasoning effort configuration](https://learn.chatgpt.com/docs/config-file/config-reference)

Supported effort levels depend on the model. Use the local Codex CLI to list the available models and their supported levels.

```bash
codex debug models | jq -r '
  .models[] | select(.visibility == "list")
  | [.slug, ([.supported_reasoning_levels[]?.effort] | join(", ")), .default_reasoning_level]
  | @tsv
'
```

The last column shows each model's default reasoning level. Never use the `ultra` effort.
