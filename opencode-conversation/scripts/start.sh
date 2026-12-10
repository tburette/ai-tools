#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
usage_args='REPO PROMPT'
source "$script_dir/common.sh"
parse_options "$@"
repo=${positional[0]} prompt=${positional[1]}

# opencode run has no directory flag: the session is bound to the caller's cwd.
cd -- "$repo" || exit 2
run_opencode '' "${model_arg[@]}" -- "$prompt"
