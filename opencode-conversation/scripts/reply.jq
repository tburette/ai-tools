# Input: `opencode run --format json` stdout, read as raw lines (jq -nR).
# Args:  $prior  session ID passed to continue.sh ("" for start.sh)
#        $status opencode exit status
[inputs | fromjson? | objects] as $ev
| ([$ev[] | .sessionID | strings | select(length > 0)] | first) as $sid
| ([$ev[] | select(.type == "error") | (.error.message // "unknown error") | tostring] | last) as $err
| [$ev[] | select(.type == "text") | .part.text | strings | select(length > 0)] as $texts
| if $status != 0 or $err != null then
    (if $prior == "" and $sid != null then "opencode session id: \($sid)\n" else "" end)
    + ($err // "opencode exited with status \($status)") + "\n"
    | halt_error(if $status != 0 then $status else 5 end)
  elif ($sid // $prior) == "" or ($texts | length) == 0 then
    "opencode did not return a session ID and a text reply\n" | halt_error(5)
  else
    "opencode session id: \($sid // $prior)", ($texts | join("\n\n"))
  end
