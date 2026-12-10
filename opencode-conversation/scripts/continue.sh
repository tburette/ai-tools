#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
usage_args='SESSION_ID PROMPT'
source "$script_dir/common.sh"
parse_options "$@"
session=${positional[0]} prompt=${positional[1]}

# `opencode run -s` silently creates a new, empty session when the ID is unknown.
# Fail instead, so a mistyped ID never loses the conversation context.
if [[ "$session" != ses_* ]] || ! opencode session export "$session" >/dev/null 2>&1 </dev/null; then
  echo "Unknown OpenCode session: $session" >&2
  exit 3
fi

# The session keeps its own working directory; no cd needed.
run_opencode "$session" "${model_arg[@]}" -s "$session" -- "$prompt"
