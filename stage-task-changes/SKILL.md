---
name: stage-task-changes
description: Stage only Git changes from the current task. Decide whether to split the work into commits and stage only the first if splitting. Suggest two alternative commit messages and leave commit creation to the user.
---

# Stage task changes

Inspect the staged and unstaged diffs. Stage explicit paths or use `git add -p` for mixed files. Preserve existing staging and flag anything outside the proposed commit.

Keep supporting edits together. Split distinct changes by purpose and order them by dependency. Verify the staged diff and explain what you staged and why a split does or does not make sense.
