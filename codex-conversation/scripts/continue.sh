#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo 'Usage: continue.sh [--model MODEL] [--effort LEVEL] THREAD_ID PROMPT' >&2
  exit 2
}

codex_args=(exec resume)
# The final two arguments are the thread ID and prompt, even if they look like options.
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
events=$(codex "${codex_args[@]}" --json -- "$1" "$2" </dev/null) || codex_status=$?
jq_status=0
jq -rs --arg prior_thread_id "$1" --argjson codex_status "$codex_status" \
  -f "$script_dir/reply.jq" <<< "$events" || jq_status=$?

if (( codex_status != 0 )); then
  exit "$codex_status"
fi
exit "$jq_status"
