---
name: wp-env-edit-page
description: Edit saved Gutenberg page content in a local WordPress wp-env installation using WP-CLI. Use for targeted markup changes on one page or repeated edits across selected pages.
---

# Edit a saved Gutenberg page

Follow the project's WP-CLI and Docker conventions. These examples assume `npm run wp --` wraps `wp-env run cli wp`. On multisite, group pages by site and pass that site’s full URL to WP-CLI with `--url`. Process multiple pages in the same invocation when practical. Resolve each target to a specific page ID and confirm its title and status. Include drafts when in scope and exclude trash and revisions by default.

## Export the original bytes

Set `site_url`, `page_id`, and a fresh host path `original_file`. Use a non-interactive shell, keep stderr separate, and check command success before using the file. PHP's `echo` preserves the stored ending, including any trailing newlines.

```bash
npm run --silent wp -- eval-file - "$page_id" --url="$site_url" > "$original_file" <<'PHP'
<?php
$page = get_post((int) $args[0]);
if (!$page || $page->post_type !== 'page') {
    WP_CLI::error('Expected a page.');
}
echo $page->post_content;
PHP
```

For a batch, save all originals in a durable host directory before writing. Record site URL, ID, status, and original hash so each file can be matched to its page.

## Prepare the change

For one page, edit a duplicate and review a unified diff. For example, changing a Cover from 100vh to 110vh updates both `"minHeight":100` in its block comment and `min-height:100vh` in its wrapper style. Preserve `"minHeightUnit":"vh"`, adjacent styles, and nested blocks. Use an editor-saved example when the markup is unfamiliar.

For repeated edits, inventory matches with `parse_blocks()`, walking `innerBlocks` with ancestor context as needed. Serialization uses `innerContent` and can normalize untouched block comments. Check the raw diff as well as the intended block-tree changes. A host-side PHP script can use the same `eval-file -` form above with input redirected from the script.

## Save and verify

Re-read each page immediately before writing (clear its post cache in a long-running PHP process). If its content differs from the original, re-evaluate. This check and the save are separate operations. Coordinate with any active editor before writing. With a new wrapper, verify stdin forwarding first by hashing the edited file on both sides. Continue only if both commands succeed and print the same digest.

```bash
sha256sum < "$edited_file"
npm run --silent wp -- eval 'echo hash("sha256", stream_get_contents(STDIN));' \
  --url="$site_url" < "$edited_file" > "$received_hash_file"
cat "$received_hash_file"
```

Save with `npm run --silent wp -- post update "$page_id" - --url="$site_url" < "$edited_file" > "$save_log"` using a fresh host log path, or call `wp_update_post(wp_slash(['ID' => $id, 'post_content' => $edited]), true)` from PHP. After **each** save, check the result and repeat the export into a fresh `verified_file`, keeping `original_file` intact. Run `cmp "$edited_file" "$verified_file"` before advancing the batch. On a mismatch, inspect the diff for save-filter rewrites or concurrent edits. After an ambiguous failure, matching the intended bytes confirms the content was saved. If the original bytes remain, check the error and any revision or hook side effects before retrying.

Check an example of each changed markup structure in Gutenberg for validation errors. For responsive changes, inspect the rendered result at narrow and wide viewports. Report the site, affected pages, and checks performed.
