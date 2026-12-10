# Shared by start.sh and continue.sh. Sourced, not executed.
# Sets: model_arg (array), and leaves the two positional arguments in "$@".

usage() {
  echo "Usage: $(basename -- "$0") [--model PROVIDER/MODEL] [--effort VARIANT] $usage_args" >&2
  exit 2
}

parse_options() {
  local model='' effort=''
  # The final two arguments are positional, even if they look like options.
  while (( $# > 2 )); do
    [[ $# -ge 4 && -n "$2" && "$2" != -* ]] || usage
    case "$1" in
      --model)  model=$2 ;;
      --effort) [[ "$2" =~ ^[A-Za-z0-9._-]+$ ]] || usage; effort=$2 ;;
      *)        usage ;;
    esac
    shift 2
  done
  [[ $# -eq 2 && -n "$1" && -n "$2" ]] || usage

  if [[ -n "$effort" && -z "$model" ]]; then
    echo "$(basename -- "$0"): --effort requires --model (OpenCode selects the variant as PROVIDER/MODEL#VARIANT)" >&2
    exit 2
  fi
  model_arg=()
  [[ -z "$model" ]] || model_arg=(-m "$model${effort:+#$effort}")
  positional=("$1" "$2")
}

# run_opencode PRIOR_SESSION_ID ARGS...  -> prints the formatted reply, returns opencode's status
run_opencode() {
  local prior=$1; shift
  local events status=0 jq_status=0
  events=$(opencode run --format json --auto "$@" </dev/null) || status=$?
  jq -nRr --arg prior "$prior" --argjson status "$status" \
    -f "$script_dir/reply.jq" <<< "$events" || jq_status=$?
  (( status != 0 )) && return "$status"
  return "$jq_status"
}
