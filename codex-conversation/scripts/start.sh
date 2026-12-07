#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Usage: start.sh [--model MODEL] [--effort LEVEL] REPO PROMPT' >&2
  exit 2
}

codex_args=(exec)
# The final two arguments are the repository and prompt, even if they look like options.
while (( $# > 2 )); do
  if [[ $# -lt 4 || -z "$2" || "$2" == -* ]]; then
    usage
  fi

  case "$1" in
    --model)
      codex_args+=(--model "$2")
      ;;
    --effort)
      [[ "$2" =~ ^[a-z0-9_-]+$ ]] || usage
      codex_args+=(-c "model_reasoning_effort=\"$2\"")
      ;;
    *)
      usage
      ;;
  esac
  shift 2
done

if [[ $# -ne 2 || -z "$1" || -z "$2" ]]; then
  usage
fi

script_dir=$(dirname -- "${BASH_SOURCE[0]}")
codex_status=0
events=$(codex "${codex_args[@]}" --cd "$1" --sandbox workspace-write --json -- "$2" </dev/null) || codex_status=$?
jq_status=0
jq -rs --arg prior_thread_id '' --argjson codex_status "$codex_status" \
  -f "$script_dir/reply.jq" <<< "$events" || jq_status=$?

if (( codex_status != 0 )); then
  exit "$codex_status"
fi
exit "$jq_status"
