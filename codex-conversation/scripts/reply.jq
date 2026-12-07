def last_error:
  [ .[]
    | if .type == "turn.failed" then .error.message
      elif .type == "error" then .message
      else empty
      end
    | strings
    | select(length > 0) ] | last;

def fail($started_thread_id; $message; $status):
  (if $prior_thread_id == "" and ($started_thread_id | type) == "string" and $started_thread_id != "" then
     "codex thread id: \($started_thread_id)\n"
   else
     ""
   end)
  + $message + "\n"
  | halt_error($status);

([.[] | select(.type == "thread.started") | .thread_id] | last) as $started_thread_id
| if $codex_status != 0 then
    fail($started_thread_id; last_error // "Codex exited with status \($codex_status)"; $codex_status)
  elif any(.[]; .type == "turn.completed") then
    ($started_thread_id // $prior_thread_id) as $thread_id
    | [.[] | select(.type == "item.completed" and .item.type == "agent_message") | .item.text] as $messages
    | if $thread_id == "" or $messages[-1] == null then
        fail($started_thread_id; "Codex did not return a thread ID and an agent message"; 5)
      else
        ($messages | join("\n\n")) as $reply
        | "codex thread id: \($thread_id)", $reply
      end
  else
    fail($started_thread_id; last_error // "Codex turn did not complete"; 5)
  end
