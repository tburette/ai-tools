---
name: work-through-list
description: Carry out an existing list of items end to end, one at a time - for each item create a plan, get an independent reviewer to critique the plan, implement it, get the reviewer to critique the implementation, verify, commit, and mark the item done. Use for a checklist, backlog, or list of findings on any subject.
---

## Get the list

- The list comes from the user's message, or from a file they identify. Add no tracking file of your own.
- Read the whole list before starting, then take the first unfinished unblocked item. One item at a time, in order.
- If the list comes from a file that has a per-item marker (e.g. a Markdown checklist `- [ ]`), you may update that marker but make no other change to the file. When the file is tracked in the same repository, the marker update belongs in the item's commit; otherwise update it once the item is finished.
- Report progress in your replies.
- If an item is unfinished when a session resumes, re-read the list and reconcile its markers, your earlier replies, and matching commits before continuing. Re-check anything still uncertain.

## Before the loop

If in a git repository, warn if there are changes in the working dir or staged changes.

## The loop

For each item:

1. **Investigate and decide.** Read the code or content the item is about. Decide what action or change is warranted; items are often a starting point, not a specification. 
2. **Write the plan**: what you found, what you intend to change, which files, how you will verify.
3. **Independent review of the plan.** Send the plan to a fresh reviewer conversation and ask what is wrong, what is missing, what should not be done at all, and what could be improved. By default use the skill `codex-conversation` to launch the independent review (if you are codex use a subagent instead, if you're not sure what you ar use the skill). If no change is warranted, have the reviewer challenge that conclusion
4. **Merge the reviewer feedback.** Adopt what holds. Push back on what does not — scope creep, exotic cases, speculation, or anything that contradicts the user's instructions or the repository's own guidance. The smallest coherent change wins.
5. **Implement** the merged plan. Include the necessary callers, tests, and documentation; leave unrelated work and unrelated cleanup alone.
6. **Independent review of the changes.** In the same reviewer conversation, present the actual diff (or the changed files) plus what you pushed back on and why, and ask for a review of the implementation.
7. **Finish the fixes** the second review justifies, pushing back where you disagree.
8. **Verify.** Run the project's own documented checks and read their output; a successful edit is not verification. Failures block the commit: fix them, or report immediately exactly what could not be run or could not pass.
9. **Remove temporary files** that were created while working on this item and are no longer needed.
9. **Commit and mark done.** If in a Git repository commit the changes related to this item's changes (no pre-existing changes, scratch files, logs, ..). One commit per item, split into multiple commits only when the changes genuinely hold separate concerns. If the list of items is in a file containing status markers for each item : update the item in that file. Include the file in the commit if it is part of the git repository.Count the item as done only once the commit succeeds.

Repeat until no unfinished unblocked item remains.

## After the loop

When done, give a report of the work done. 
Give a brief overview of the work done for each item in a table format. Do not output that table if the list of items is very large. 
Mention the items that couldn't be completed and the reason : require authorization still to complete, nothing to do, another problem.

You may report important information not related directly to an item.

## Reviewer mechanics

The reviewer is a separate conversation with its own context.

Codex through the `codex-conversation` skill is the default way to run the reviewer: start a fresh conversation for each new item. Continue that conversation to review the changes made after the implementation. If you are codex use a sub agent. If you are not Codex and `codex-conversation` is not available, then just report that problem and stop.

Each prompt should contain: an explicit instruction that the reviewer must not modify files (read-only review), the item as written, the repository path if any, your plan or your diff, and the questions you want answered. Rank the answer by importance and ask for brevity — a reviewer that restates your plan wastes a round.

Quote the exact lines under discussion; the reviewer cannot see your scratch files, logs, or test output unless you paste them. Long reviewer runs belong in a background process; read the result when it finishes. The codex wrapper grants write access, so "read-only" is an instruction to the reviewer, not something enforced.
Reviewer feedback is advice. The user's instructions and the repository's `AGENTS.md` files outrank it, and so does your own evidence from the codebase.

## Boundaries

Run the whole list without stopping for approval, unless the user asked for checkpoints.
If an item needs authorization that only the user can give to be implemented, the response depends on whether the user stated that the work should be done interactively (eg. user asked to stop for approval) or not:
if interactive : stop and ask the user
if not interactive : mention the need for authorization, pause the work on the current item requiring approval, keep working on other items. When you stop, if there are items still requiring authorization : say so.
Commit locally; never push, publish, or deploy unless the user explicitly asked.
Write commit messages in the repository's existing style and follow its attribution conventions rather than imposing your own.
If an item is blocked, finish what is safe, report the blocker precisely, and continue with the remaining items if they are independent.
