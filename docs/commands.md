# Command Reference

All examples use `bun run start` from a checkout. The published CLI is `unblok`. Add `--json` to data commands that support it for machine-readable output.

## Storyblok pipeline stages

```bash
bun run start pipeline list --space-id 123456 --json
bun run start pipeline get --ref "Go Live" --space-id 123456
bun run start pipeline get --ref 789012 --space-id 123456 --json
bun run start pipeline create --name "Go Live" --space-id 123456 --yes
```

The Pipelines app (`branches`) must be installed. Creation requires `--yes` and uses exact, case-sensitive stage names. The optional `--source` resolves an existing stage returned by the API by name. An existing target is skipped if its requested source matches; missing or ambiguous names and mismatched sources stop the operation. When no source is specified, Unblok leaves source selection to Storyblok and does not verify an existing stage's source. No deployment is triggered. The [pipeline YAML recipe](../examples/features/setup-pipeline.yaml) installs the app and creates `Go Live` without an explicit source. Storyblok documents the API as [branches](https://www.storyblok.com/docs/api/management/pipelines/create-a-branch).

`pipeline get` accepts a numeric ID or an exact, case-sensitive name. A numeric-only reference is interpreted as an ID. Name lookups must match exactly one stage. JSON output contains the ID, name and, when returned, source ID; URLs are not exposed.

## `skill install`

Install the Unblok skill in the current project:

```bash
unblok skill install --agent codex
unblok skill install --agent claude --json
```

The command downloads the skill and references from the GitHub tag matching the installed Unblok version. It installs to `.agents/skills/unblok` for Codex or `.claude/skills/unblok` for Claude Code, and refuses to overwrite an existing destination. A network connection is required; a Storyblok token is not. Start a new agent session after installation. With `--json`, success includes `status`, `agent`, `version` and the project-relative `path`. If the matching tag does not contain the skill or a download fails, the command reports an error. See the [installation guide](../README.md#use-unblok-with-an-ai-coding-agent) for manual installation and updating.

## Storyblok content releases

```bash
bun run start release list --space-id 123456 --json
bun run start release get --ref "Summer campaign" --space-id 123456
bun run start release get --ref 789012 --space-id 123456 --json
bun run start release publish --ref "Summer campaign" --space-id 123456 --yes
bun run start release create --name "Summer campaign" --space-id 123456 --yes
bun run start release create --name "Autumn campaign" --release-at "2027-10-01 09:00" --space-id 123456 --yes
bun run start release create --name "Demo campaign" --in-days 7 --space-id 123456 --yes
```

These commands manage Storyblok content releases, not npm or GitHub releases. The Releases app must be installed and enabled in the space. Unblok checks installed app slugs `releases_only` and `releases`; installation does not prove it is enabled. `STORYBLOK_SPACE_ID` supplies the space if `--space-id` is omitted.

`release list` returns releases from Storyblok. `release create` requires `--yes` and creates a release only when no release with the exact, case-sensitive name exists. `--release-at` optionally sets its scheduled date and time in Storyblok's `YYYY-MM-DD HH:mm` format; omit it for an unscheduled release. The value is sent unchanged. Storyblok says schedule times are stored in UTC and displayed using the account timezone; its API reference does not specify how timezone-free input is interpreted, so verify the resulting time in Storyblok before relying on it. See [Storyblok's scheduling guide](https://www.storyblok.com/faq/how-to-schedule-stories-for-releases).

`release get` retrieves a release by numeric ID or unique exact, case-sensitive name. Numeric-only references are interpreted as IDs. The Releases app must be installed, as with listing; missing and ambiguous names return errors.

`--in-days` accepts a whole number from 1 to 36500. On creation, Unblok adds that many 24-hour days to the current UTC time, rounds down to the minute, and sends the result as `release_at`. Use either `--in-days` or `--release-at`, not both. As with a fixed schedule, verify the displayed time in Storyblok because the API does not specify how it interprets timezone-free input.

An existing name is preserved and reported as `unchanged`; multiple matches cause an error. For a relative schedule, the existing schedule is preserved on reruns and is not compared to a newly calculated date. If a fixed schedule was requested, the existing `release_at` must exactly match the supplied value or the command reports a conflict; it never reschedules an existing release. Storyblok may return an equivalent time in a different format, which also produces a conflict. Leading and trailing spaces in the requested name are removed. JSON creation output contains `status` (`created` or `unchanged`) and `release`. Concurrent creations or incomplete API pagination could still result in duplicates; inspect releases after an uncertain failure. See [Storyblok's Releases guide](https://www.storyblok.com/docs/apps/releases).

`release publish` explicitly requests immediate publication of the selected release and requires `--yes`. It accepts the same ID or unique exact name as `release get`. Unblok checks the release's `released` status first and skips it if already published; it stops if that status is missing. It reports `published` only when the response or a follow-up read confirms publication. If publication cannot be confirmed, inspect the release in Storyblok before retrying: the request may still have taken effect. JSON output contains `status` and `releaseId`. The request sends the release's current name as well as `do_release` using [Storyblok's update-release endpoint](https://www.storyblok.com/docs/api/management/releases/update-a-release); another editor changing the name between the read and write could race this operation. The publishing integration is covered by mocks but has not been verified live.

The [release setup example](../examples/features/setup-releases.yaml) installs the Releases app and creates a release using `release_in_days: 7`; use `release_at` for a fixed date instead. `space setup plan` validates locally, while `space setup apply` performs the installation and creation.

For an explicit immediate publication, see [setup-publish-release.yaml](../examples/features/setup-publish-release.yaml). `releases.publish` accepts a list of `{ ref: <name-or-quoted-id> }` entries and runs after the other setup operations. Publication is not included in the main demo or campaign recipe. It is stopped if an earlier operation failed or if AI translation tasks were queued during that setup, even when app failures are configured to continue.

## `asset upload`

```bash
bun run start asset upload --file ./images/banner.png --space-id 123456 --yes
bun run start asset upload --file ./images/banner.png --folder "Demo/Images" --space-id 123456 --yes --json
```

The file path is relative to the current directory. Omit `--folder` to use the asset root; otherwise missing folders are created. `STORYBLOK_SPACE_ID` supplies the space when `--space-id` is omitted. A file with the same name in the target folder is read and compared: identical content is unchanged, while different content or multiple matching assets causes an error. The command does not replace existing assets. `--yes` confirms the upload and any folder creation. Folders already created remain if the upload fails. JSON output reports `created` or `unchanged` with the filename and optional folder.

Use `/` to separate nested folder names. For example, `--folder "Demo/Images"` creates `Demo` and its child `Images` if needed. Existing folders are reused on later runs; if a folder name is ambiguous within the same parent, the upload stops.

## `story folder create`

```bash
bun run start story folder create --path folder1/subfolder2 --space-id 123456 --yes
```

The command creates missing content folders in order and reuses existing folders. Each path segment becomes both the folder name and slug. `--yes` is required. JSON output includes the final `folderId`, overall `status` and paths created. It stops if a story occupies a requested folder path or a folder lookup is ambiguous. If a later segment fails, earlier created folders remain; review the result and rerun. Concurrent operations can still race.

## Story version history

```bash
unblok story versions --ref home --limit 25 --space-id YOUR_SPACE_ID --json
unblok story compare-versions --ref home --from VERSION_ID_1 --to VERSION_ID_2 --space-id YOUR_SPACE_ID --json
unblok story compare-versions --ref home --previous --space-id YOUR_SPACE_ID --json
```

`story versions` lists version IDs and available date, status, release and author metadata, without fetching content. It returns the first 25 in API order by default; `--limit` selects a different maximum. `story compare-versions` retrieves version content and reports added, removed and changed values as JSON Pointer paths. Arrays are compared by index, so a moved block may produce multiple changes. It compares the story's content only, not its metadata. Both selected versions must belong to the story and have content available. An empty changes list means their stored content matched.

Both commands are read-only and accept a numeric story ID or exact full slug; `--space-id` defaults to `STORYBLOK_SPACE_ID`. The comparison currently pages through the story's history with content enabled to locate the selected IDs, so it can involve multiple API calls and larger responses. The [current Storyblok versions endpoint](https://www.storyblok.com/docs/api/management/stories/get-story-versions-new) covers versions created after August 28, 2024; older history requires the legacy endpoint, which these commands do not query. Behavior is covered by mocked tests and has not yet been verified in a live space.

`--previous` compares the current draft with preceding history content without requiring version IDs. It sorts non-release history by creation timestamp, including workflow-stage-change snapshots. When the newest snapshot matches the current draft, it chooses the preceding entry; otherwise it chooses the newest entry. JSON reports the selected `from` ID, `to: "current"` and the `selection` used. A workflow-only change may have identical content. Missing or tied relevant timestamps and unavailable content produce an error. Because the selection uses stored-content equality rather than a guaranteed current-version identifier, check the selected ID if exact history is important; story content and history are read separately and can change between requests. `--previous` cannot be combined with `--from` or `--to`.

## `story compare-languages`

```bash
unblok story compare-languages --ref home --language de --language it --space-id YOUR_SPACE_ID --json
```

Compares the story's default and stored field-level values for fields marked translatable in its component schemas. `--ref` is an ID or exact full slug; repeat `--language` for each configured additional language. `--space-id` defaults to `STORYBLOK_SPACE_ID`. The command reads the story, components and space languages; it does not change content.

JSON includes the story identity, requested languages, per-field JSON Pointer paths, component and optional block UID, stored source values, translations and counts. Values are `present`, `empty` (null or a blank string) or `missing` (no stored key). `matchesSource` compares stored values only and is omitted if either key is missing. A missing value may fall back to the default, and an equal value is not proof that translation is needed. Nested blocks are included. Missing or ambiguous component definitions cause an error rather than an incomplete comparison. This does not compare folder-level stories or evaluate translation quality. See [Storyblok field-level translation](https://www.storyblok.com/docs/api/management/stories/internationalization-for-stories).

## `story list`

```bash
unblok story list --starts-with articles/ --tag campaign --space-id YOUR_SPACE_ID --json
unblok story list --text-search "product launch" --published --space-id YOUR_SPACE_ID
unblok story list --field 'category:in:news,events' --field 'featured:is:true' --space-id YOUR_SPACE_ID --json
```

Lists non-folder stories via the Management API, following all pages. `--search` matches names and slugs; `--text-search` also searches content. `--starts-with` selects a full-slug prefix, `--component` filters by a contained nestable block, and `--tag` filters by assigned tag. `--published` and `--unpublished` are mutually exclusive. Filters can be combined. `--space-id` defaults to `STORYBLOK_SPACE_ID`. JSON returns the story objects from the list endpoint, which does not include full content; use `story get` to inspect an individual story. The command is read-only. See the [Management API reference](https://www.storyblok.com/docs/api/management/stories/retrieve-multiple-stories) for filter behavior.

### Content field filters

Use `--field 'field:operator:value'` to filter fields in a story's content. Repeat `--field` to require **all** conditions; other story-list filters can be combined with them. Field names and values must match the space's component schema. Inspect it with `component get` and use `story get` to inspect actual content before constructing a query. Dotted paths such as `seo.description` and `body.0.name` select nested fields; the number identifies a block's array position. Filtering default story properties is not supported by `--field`.

| Operator                                   | Example                         | Meaning                                                                                              |
| ------------------------------------------ | ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `in`, `not_in`                             | `category:in:news,events`       | Match or exclude exact values; comma separates alternatives.                                         |
| `like`, `not_like`                         | `headline:like:*launch*`        | Match or exclude text, with `*` wildcards. Quote the expression in the shell.                        |
| `is`                                       | `featured:is:true`              | Test `true`, `false`, `empty`, `not_empty`, `empty_array`, `not_empty_array`, `null`, or `not_null`. |
| `in_array`, `all_in_array`                 | `topics:in_array:travel,food`   | Match any, or all, supplied values in an array field.                                                |
| `gt_int`, `lt_int`, `gt_float`, `lt_float` | `price:gt_float:10.5`           | Compare a numeric field.                                                                             |
| `gt_date`, `lt_date`                       | `date:gt_date:2026-11-12 10:30` | Compare dates in `YYYY-MM-DD HH:MM` format.                                                          |

Values are passed to Storyblok as strings; colons inside the value are preserved. Use one filter per field and operator, combining values with commas where supported. The Management API combines filters with AND and does not support the Content Delivery API's `__or` grouping or `any_in_array` operator; use `in_array` for matching any array value. See [Storyblok filter queries](https://www.storyblok.com/docs/api/content-delivery/v2/filter-queries) for field-type and operator behavior.

## `guide`

```bash
unblok guide
```

Choose a workflow in an interactive terminal. Dimensions coverage asks for a source folder and space ID, then runs the existing read-only coverage command. AI translation preparation lists configured languages, asks for a story ID and language code, and prints a translation command for you to review and run separately. Demo setup asks for an existing local YAML file and runs the existing local setup plan. It also points to bundled examples via `unblok space setup examples`.

The guide labels commands it runs as `Command (Running)` and commands it prepares as `Command (Review)`. It does not submit translations or apply setups. Coverage and language listing require a Storyblok token and access to the selected space; the local setup plan does not. Cancel a prompt to exit. `guide` requires an interactive terminal and does not support `--json`; use the underlying commands for automation. Printed arguments with special characters use POSIX shell quoting.

## `dimensions list`

```bash
unblok dimensions list --space-id YOUR_SPACE_ID --json
```

Read the configured Dimensions root folders, resolved to paths, IDs and AI translation codes. The JSON object has `apiVersion: "unblok/dimensions-folders-v1"` and a `folders` array. Unresolvable configured IDs fail rather than being omitted.

## `dimensions coverage`

```bash
unblok dimensions coverage --starts-with global/ --space-id YOUR_SPACE_ID
unblok dimensions coverage --starts-with global/articles/ --folder italy --folder germany --space-id YOUR_SPACE_ID --json
```

Report coverage of stories beneath a source folder path. The first path segment must be a configured Dimensions root folder. A trailing slash is optional; the selection includes descendants at all depths. Unblok discovers every other configured Dimensions root folder by default. Repeat `--folder` to select specific configured destination roots. The source folder cannot be a destination. This operation is read-only and fetches each source story to inspect its linked alternates; large selections require one request per story.

`linked` means Storyblok returned a linked alternate in that folder, regardless of its slug; `missing` means no linked alternate was returned, and does not rule out an unrelated story. Missing or invalid alternate data and multiple linked alternates in one folder cause an error rather than an incomplete report. No matching stories produces an empty report. JSON output uses `apiVersion: "unblok/dimensions-coverage-v1"`, with `startsWith`, `sourceFolder`, `folders` and a `stories` array. Each story has `id`, `fullSlug`, and `variants` containing a folder, status, and linked story identity when present. This reports links, not content differences; use `story compare-dimensions` to compare content.

Human output shows each story's result as it is checked, followed by the completed table. JSON output is emitted only after the full report is ready.

## `dimensions create-missing`

```bash
unblok dimensions create-missing --starts-with global/articles/ --folder italy --folder germany --space-id YOUR_SPACE_ID --plan
unblok dimensions create-missing --starts-with global/articles/ --folder italy --folder germany --space-id YOUR_SPACE_ID --yes --json
```

Use `--plan` to inspect linked and missing variants without writing. Use `--yes` to create missing links. Repeat `--folder` for configured destination roots, or omit it to select all configured roots except the source. The source path selects descendants, and the source root must be configured in Dimensions. Each source needs a group ID before a missing variant can be created. Existing linked variants remain unchanged; before each creation Unblok rechecks the source using the single-variant action. Storyblok may create intermediate folders. This does not publish or translate stories.

The report has `apiVersion: "unblok/missing-variants-v1"`; operations have `planned`, `created`, `unchanged`, `failed`, or `not_run` statuses. Execution stops on the first failure and includes structured error information. Earlier changes remain; inspect the destination before retrying an unconfirmed write. The YAML equivalent is [`setup-missing-dimension-variants.yaml`](../examples/features/setup-missing-dimension-variants.yaml). YAML plan validates locally and cannot enumerate live stories; apply resolves the selection in the target space.

Human output shows discovery and creation progress as each result arrives, followed by the report. JSON output remains a single report.

## `story create-variant`

```bash
unblok story create-variant --ref global/home --folder italy --space-id YOUR_SPACE_ID --yes --json
```

Duplicate the source story into one configured Dimensions root folder and link it using the source story's existing `group_id`. The operation requires the source to expose a group ID and valid alternates; it does not assign a new group to the source. An existing linked alternate in the destination is returned unchanged, and multiple linked alternates cause an error. The request matches the Dimensions UI's `auto_create_folders: true` and `same_path: true` options, so Storyblok may create intermediate folders and preserve the source path. The source is not translated or published by this command. The JSON result includes `status`, destination folder and story identity. If the API cannot confirm the created variant, inspect the destination before retrying. The updated request has not yet been verified live.

When Storyblok returns HTTP 422, recognized validation details for non-sensitive fields may be shown; other response details are omitted. Add `--verbose` for safe diagnostics about the failed duplication request and response shape. Diagnostics report selected field names and types, not values, URLs, headers or credentials; they may not explain the rejection. With `--json`, diagnostics appear inside the error object on stderr. Check whether the destination already contains a conflicting story. If the reason remains unclear, inspect the Storyblok UI's duplicate request and response without sharing credentials or sensitive content.

For YAML, use [setup-dimension-variants.yaml](../examples/features/setup-dimension-variants.yaml): `stories.create_variants` contains `{ story, folder }` entries. Folders must already be configured in Dimensions. Operations run after `stories.create` and stop on failure; confirmed earlier operations remain in the report.

## `story update-matching-blocks`

Preview updates to every `hero-section` whose `eyebrow` equals `Welcome`:

```bash
unblok story update-matching-blocks --ref global/home \
  --component hero-section --where 'eyebrow=Welcome' \
  --set 'text=Hello' --space-id YOUR_SPACE_ID --plan
```

Use `--yes` instead of `--plan` to save the target draft. Repeat `--set` for additional complete string field values. The condition is exact, case-sensitive equality against a direct field on the selected component. The CLI treats condition and replacement values as strings, including empty strings; use YAML or the library for non-string values. It traverses nested content, reports each matching block's JSON Pointer path, UID and changes, and preserves all other fields. `no_matches` means nothing matched, while `unchanged` means matches already had the requested values. Neither writes the story. JSON output provides the same statuses and details for automation.

The component, condition field and updated fields must exist in the schema, and each matched block must have the updated fields and a unique UID. The operation checks common scalar field types and does not replace nested component blocks. A real `hero-section` schema may define `headline` as nested blocks, not text; inspect your schema before selecting fields. Before writing, Unblok re-reads the story and stops if its content changed; a race remains possible between that check and the API write. The save is not published. If the response does not confirm the saved content, inspect the story before retrying.

YAML supports `stories.update_matching_blocks`; see [the example](../examples/features/setup-update-matching-blocks.yaml). YAML plan validates locally, without previewing live matches. CLI, YAML and library behavior have mock test coverage and have not yet been verified live.

## `story sync-block`

Preview a selected field from an existing source block into an existing target block:

```bash
unblok story sync-block --source global/home --target germany/home \
  --component hero-section --field image --plan --space-id YOUR_SPACE_ID
```

Review the before-and-after values, then rerun with `--yes` instead of `--plan` to save the target draft. Repeat `--field` to select more fields. Source and target can be IDs or exact full slugs. Both must contain one matching block of the named component; when there are several, use `--source-uid` and/or `--target-uid` to select them explicitly. Both fields must exist in the component schema and in both blocks. Entire selected values are copied, including nested objects; other target fields and the target block's UID are preserved. No story or block is created, and the target is not published.

The JSON result reports `planned`, `updated`, or `unchanged`, resolved story and block IDs, and before-and-after values. Applying reads the source and target again and stops if their content changed during the operation; another change can still occur between that check and the API write. A separate apply recomputes the plan rather than reusing a previous snapshot. Storyblok validates field values when saving. If Storyblok does not confirm the saved values, inspect the target before retrying. Live behavior has not yet been verified.

YAML supports `stories.sync_blocks`, as shown in [the hero image example](../examples/features/setup-sync-hero-image.yaml). YAML plan validates configuration locally; it does not retrieve live before-and-after values. Apply runs each declared synchronization and stops on failure; prior changes remain. Use the CLI's `--plan` to inspect the actual values first.

## `story merge`

```bash
unblok story merge --source global/home --target germany/home --space-id YOUR_SPACE_ID --yes --json
```

Send a Dimensions merge request from the source story into the target. Each reference can be a story ID or an exact full slug; IDs and slugs can be mixed. Both stories are resolved before the request and must be distinct. `--yes` is required. The target is modified according to Storyblok's Dimensions merge rules, including field-level configuration. The API request has been captured from the Storyblok UI but this command has not been verified live.

The result contains the resolved source and target. `submitted` means Storyblok accepted the request; it does not assert the resulting content. If a background task ID is returned, the result is `queued`. Inspect the target before retrying or proceeding with dependent changes. Merge is an explicit action and is not currently available in YAML.

## `story sync-path`

```bash
unblok story sync-path --source global/home --target italy/home --path /body/0/headline/0 --space-id YOUR_SPACE_ID --plan
```

Copy a component block or a complete field on a component from one draft story to another at the **same JSON Pointer path**. Array indices select positions in both stories, even if blocks have been reordered. A block path replaces the target block with the complete source block, including its nested blocks and UIDs. A field path replaces that complete field. Inspect the before and after values in `--plan`; replace it with `--yes` to apply. Use `--json` for the versioned report. This does not publish.

Both paths must exist. Field paths require matching parent component types; blocks are copied by position, not matched by UID. Reserved metadata cannot be selected directly, and duplicate or missing block UIDs in the resulting story stop the operation before writing. Unblok re-reads both drafts before saving and verifies the selected value afterward. If the write cannot be confirmed, inspect the target before retrying. The apply command computes its own plan; it does not lock the earlier preview.

YAML uses `stories.sync_paths` as in [setup-sync-story-path.yaml](../examples/features/setup-sync-story-path.yaml). YAML plan validates locally; it cannot preview live values. Use the CLI `--plan` first.

For examples of block, field and blocks-field selection, JSON output, and library use, see the [path synchronization guide](story-sync-path.md).

## `story compare-dimensions`

```bash
unblok story compare-dimensions --ref global/home \
  --space-id YOUR_SPACE_ID --json
```

Read-only comparison of the current draft content of one story with its linked alternate stories. Without `--folder`, Unblok discovers all configured Dimensions folders except the one containing the source. To select particular destinations instead, repeat `--folder`. The source is identified by ID or exact full slug; explicitly selected folder paths must exist, be root folders, and not contain the source. If no other Dimensions folder is configured, the command reports an error. The command uses the source story's Storyblok `alternates` rather than matching slugs, so renamed variants remain linked. `missing` means no linked alternate was returned for that folder; an unrelated story with a similar slug may still exist. Missing alternate data and multiple alternates in a folder produce errors rather than incomplete results.

JSON includes `apiVersion`, source identity and a result for each folder. For compared stories, `changes` contains JSON Pointer paths and `added`, `removed`, or `changed` values. The comparison covers raw stored content, including block IDs; arrays are compared by index, so moved blocks can produce multiple changes. Differences do not measure translation quality. This is folder-level content, distinct from `story compare-languages` for field-level translations. Comparison of linked variants and a changed hero field has been exercised in a test space.

## `story move`

```bash
unblok story move --slug home --folder global --space-id YOUR_SPACE_ID --yes --json
```

Moves one story selected by its exact current full slug into an existing folder selected by its full path. The command resolves the IDs internally; it does not create folders. It checks for an existing story or folder at the destination and fails on a conflict. `--yes` confirms the change, and `--json` returns `status`, `storyId`, `from` and the resulting `to` slug.

Moving changes the story's full slug, which can affect URLs and integrations that use paths. It does not explicitly publish the story. A repeat using the **new** full slug reports `unchanged` if the story is already in the folder. A repeat using the old slug reports `NOT_FOUND`: the command cannot safely infer which story was previously moved. If the API does not confirm the destination, inspect the story before retrying. Folder moves and bulk restructuring are not supported by this command.

For a YAML setup that organizes root content into country folders, see [the country-folder example](../examples/features/setup-country-folders.yaml). It installs Dimensions using app ID 24 (confirmed for the EU region), creates `global`, `uk`, `germany`, and `italy`, selects those folders through `apps.dimensions.folders`, then moves other root-level stories and folders into `global`. The folder selection replaces the existing selection, while preserving per-folder settings for retained folders; new folders start with an empty AI translation code. Folder paths are resolved at apply time. This configuration has been tested with mocks, so verify it in Storyblok. The `keep` list and destination remain at the root. On every apply it selects the root entries present at that time, so newly added root entries are also moved on a later run. It checks for destination collisions before moving, reports each confirmed move, and stops on the first failure. Plan shows the operation but cannot enumerate entries without contacting the space. Moving a folder is intended to carry its nested content; verify the resulting paths in Storyblok, since this behavior has only been tested with mocks. Full slugs change and can affect paths and integrations.

The country-folder example also uses `stories.copy` to create a root `site-config` from `global/site-config` after the move. Copies run after root organization and before `stories.create`; the source must already exist at that point. When a copy's root target and source already exist, root organization protects that target on subsequent runs. Existing target stories are preserved; copies are independent and are not automatically synchronized. A newly created copy contains the source's current draft content and is saved as a draft; story metadata and publication state are not copied. If the root `site-config` is required by a published site, publish it separately after reviewing it. This behavior has been tested with mocks.

## `story create`

```bash
bun run start story create --file examples/features/story-create.json --space-id 123456 --yes
```

The JSON file contains `name`, a full story `slug`, and a `content` object with a `component`; see the [example definition](../examples/features/story-create.json). A slug like `articles/news/welcome` creates `welcome` in the existing `articles/news` folder. The folder must already exist and resolve uniquely; create it with `story folder create` or declare `stories.ensure_folders` in YAML. Adjust component names and fields to match the target space. Missing component `_uid` values are generated. The command creates a draft and requires `--yes`; use `story publish` separately to publish it. An existing story with the same full slug is preserved without comparing its contents. `STORYBLOK_SPACE_ID` supplies the space when `--space-id` is omitted. With `--json`, the result has status `created` or `unchanged`. YAML asset directives are specific to YAML setup; use resolved asset objects in JSON content. See the [nested-story YAML example](../examples/features/setup-story-in-folder.yaml).

For example, after reviewing the draft in Storyblok, publish the example story with:

```bash
bun run start story publish --slug welcome --space-id 123456 --yes
```

If creation reported `unchanged`, review the existing story before publishing: the publish command publishes its current draft, including any pending edits.

To create a new story in an existing release, add `--release-id 123456` to `story create`. To edit a block in a release version, add the same option to `story block-update`. The CLI uses the release ID on the Management API request and does not publish the story. If the story already exists, creation skips it only when its returned release membership confirms that release; otherwise it reports a conflict.

In YAML, story creation and block updates can use `release: Campaign` instead of `release_id`. The name must match exactly one existing release or a release declared under `releases.create`; Unblok creates or finds declared releases before processing stories and resolves the ID during apply. Use either `release` or `release_id`, not both. Plan validates the configuration without looking up releases. See the [release story YAML example](../examples/features/setup-release-stories.yaml), and adapt its component fields to your space. Release-scoped behavior has been tested with mocks, not a live release.

## `story publish`

```bash
bun run start story publish --slug pages/welcome --space-id 123456 --yes
bun run start story publish --slug pages/welcome --space-id 123456 --yes --json
```

Publishes the current draft, including pending changes to an already published story. A story confirmed published with no pending changes is left unchanged. Provide one exact full slug without a leading or trailing slash; `STORYBLOK_SPACE_ID` supplies the space if `--space-id` is omitted. `--yes` is required. JSON output contains `status` (`published` or `unchanged`) and `storyId`. The command fails if the story cannot be found or its identity and publication state cannot be verified. It does not select individual languages or releases. Another editor may change the draft between the state check and publication.

## `space list`

List the spaces accessible to the authenticated user.

```bash
bun run start space list [options]
```

| Option                    | Description                                                               |
| ------------------------- | ------------------------------------------------------------------------- |
| `--search <text>`         | Filter spaces by name.                                                    |
| `--owned-only`            | Show only spaces owned by the authenticated user.                         |
| `--updated-before <days>` | Show spaces not updated within the given positive number of days.         |
| `--limit <n>`             | Show the N most recently created spaces after applying the other filters. |
| `--solo-only`             | Show owned spaces without collaborators. Implies `--owned-only`.          |

```bash
bun run start space list --search demo
bun run start space list --owned-only --updated-before 90
bun run start space list --solo-only
bun run start space list --limit 5
```

`--solo-only` requires one additional detail request per candidate space. Interactive terminals show progressive inspection results with bounded concurrency.

## `space get`

Retrieve details for one space. The ID must be a positive integer and may be positional, passed as an option, or read from `STORYBLOK_SPACE_ID`.

```bash
bun run start space get <space-id>
bun run start space get --space-id <space-id>
bun run start space get
```

Human output presents the plan, current role, content counts, domain, and creation date in a compact box. JSON output contains the complete API object.

## `space delete`

Delete one space after reviewing its details and confirming interactively:

```bash
bun run start space delete 123456
bun run start space delete
```

When the ID is omitted, the command prompts for it; it does not use the default space ID. Confirming deletion removes the space. Declining or cancelling leaves it unchanged. The command requires an interactive terminal and does not support `--json` or unattended deletion.

## `space duplicate`

Duplicate a source space into a new space.

```bash
bun run start space duplicate <source-space-id> <name> [options]
bun run start space duplicate <source-space-id> --name <name> [options]
```

| Option                | Description                                                |
| --------------------- | ---------------------------------------------------------- |
| `--name <name>`       | Provide the new name instead of the positional argument.   |
| `--in-org`            | Create the space inside the current organization.          |
| `--space-type <type>` | Set the organization space type when required by the plan. |
| `--assign-partner`    | Associate the current user's partner.                      |
| `--demo`              | Mark the new space as a demo space.                        |
| `--only-id`           | Print only the new space ID.                               |

```bash
bun run start space duplicate 123456 "Customer Demo"
bun run start space duplicate 123456 --name "Customer Demo" --in-org --demo
bun run start space duplicate 123456 "Customer Demo" --only-id
```

Storyblok duplicates content entries and components. Assets are not copied and continue referencing the source space. Duplication may continue asynchronously after the API returns.

## Space preview configuration

Retrieve the first preview token for use in scripts, set the default preview URL, and disable demo mode:

```bash
TOKEN=$(bun run start space token --space-id 123456 --only-token)
bun run start space preview-set "https://example.com/?token=${TOKEN}&path=" \
  --environment "Local Development=http://localhost:3000/?token=${TOKEN}&path=" \
  --space-id 123456
bun run start space demo-remove --space-id 123456
```

`space token` prints a sensitive credential; avoid displaying it in logs. `preview-set` accepts repeatable `--environment` (or `-e`) options. When present, these replace the additional environment list; when omitted, the list is preserved. URLs and tokens are not repeated in status output. All three commands use `STORYBLOK_SPACE_ID` when `--space-id` is omitted.

## Version 1 setup blueprints

Inspect a blokctl-style `version: 1` YAML file locally:

```bash
bun run start space setup plan --config path/to/demo-space.yaml
bun run start space setup plan --config path/to/demo-space.yaml --input 'space_name=Customer Demo'
bun run start space setup plan --config path/to/demo-space.yaml --json
```

The plan validates the supported blueprint shape and resolves declared string inputs from defaults or repeatable `--input name=value` overrides. It shows the resolved blueprint; runtime references such as `${{ space.preview_token }}` remain placeholders. Story content is application-specific and is not fully schema-validated. The plan does not read Storyblok state or make changes, and is not a remote diff. Unsupported sections are rejected by the schema. The `version: 1` format is separate from the existing `space-man/v1` format used by `space plan` and `space apply`.

| Option                       | `plan`                                                | `apply`                                                                    |
| ---------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------- |
| `--config <path>`            | Required YAML or JSON blueprint.                      | Required YAML or JSON blueprint.                                           |
| `--input <name=value>`       | Override a declared input; repeatable.                | Override a declared input; repeatable.                                     |
| `--space-id <id>`            | Not supported; the plan is local.                     | Use an existing space instead of duplicating.                              |
| `--yes`                      | Not needed.                                           | Required to authorize changes.                                             |
| `--continue-after-duplicate` | Not applicable.                                       | Skip the post-duplication prompt; required for noninteractive duplication. |
| `--json`                     | Emit the capability inventory and resolved blueprint. | Emit a per-operation report.                                               |

### Supported YAML sections

The bundled examples reference the local [JSON Schema](../space-setup.schema.json) for editor completion and validation. Add `# yaml-language-server: $schema=../space-setup.schema.json` at the top of a YAML file in `examples/`; adjust the relative path for files elsewhere. The CLI validates resolved blueprints against the same schema and performs additional runtime checks. The `ai` section supports explicit space AI and organization inheritance settings.

| Section                                                                                                                  | Fields and behavior                                                                                                                    | Example                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`, `template`, `execution`                                                                                       | Set `version: 1`; `template` holds descriptive metadata and `execution.mode` accepts `reconcile`.                                      | [Apps and tags](../examples/features/setup-apps-tags.yaml)                                                                                                                              |
| `extends`                                                                                                                | Merge a blueprint file or an ordered list of files before the current file.                                                            | [Modular customer demo](../examples/customer-demo/setup.yaml)                                                                                                                           |
| `inputs`                                                                                                                 | String values use `default` or `--input` and are referenced as `${{ inputs.name }}`.                                                   | [Duplicate](../examples/features/setup-duplicate.yaml)                                                                                                                                  |
| `space`                                                                                                                  | `name`, `duplicate_from`, `in_org`, `demo`, `readiness`, and `languages`.                                                              | [Duplicate](../examples/features/setup-duplicate.yaml), [configuration](../examples/features/setup-configure.yaml)                                                                      |
| `preview`, `demo_mode`                                                                                                   | Configure the default URL, named environments, and `demo_mode.remove`; preview URLs can reference `${{ space.preview_token }}`.        | [Configuration](../examples/features/setup-configure.yaml)                                                                                                                              |
| `apps`                                                                                                                   | Install slugs or `{ id: 123 }`; `continue_on_error` controls whether setup continues after an app failure.                             | [Configuration](../examples/features/setup-configure.yaml)                                                                                                                              |
| `ai_translation`                                                                                                         | Accept a specified `disclaimer_id`, then install AI Translations (app `29942`).                                                        | [AI Translations](../examples/customer-demo/steps/10-ai-translation.yaml)                                                                                                               |
| `experiments`                                                                                                            | Install Experiments, reconcile variants and test content, and optionally publish, activate, and push simulated results.                | [Experiment](../examples/features/setup-experiment.yaml)                                                                                                                                |
| `releases.create`                                                                                                        | Create content releases with fixed or relative schedules.                                                                              | [Releases](../examples/features/setup-releases.yaml)                                                                                                                                    |
| `pipelines.create`                                                                                                       | Create Pipeline stages using an optional existing source stage.                                                                        | [Pipeline](../examples/features/setup-pipeline.yaml)                                                                                                                                    |
| `ai`                                                                                                                     | Configure space AI and organization configuration inheritance using explicit booleans `enabled` and `inherit_org_configuration`.       | [Space AI](../examples/customer-demo/steps/09-space-ai.yaml)                                                                                                                            |
| `components.fields`                                                                                                      | Reconcile declared fields, including custom `field_type`, tabs, and rich-text `customize_toolbar`.                                     | [Component fields](../examples/features/setup-component-fields.yaml)                                                                                                                    |
| `assets.upload_directory`                                                                                                | Upload selected files from a local directory.                                                                                          | [Local assets](../examples/features/setup-assets.yaml)                                                                                                                                  |
| `assets.upload_url`                                                                                                      | Download and upload remote files; use `name` as a story asset reference.                                                               | [Remote asset](../examples/features/setup-remote-asset.yaml)                                                                                                                            |
| `stories.ensure_folders`, `stories.organize_root`, `stories.create`, `stories.translated_slugs`, `stories.update_blocks` | Ensure folders, move root content into a folder, create stories, reconcile translated slugs, and update selected blocks by story slug. | [Country folders](../examples/features/setup-country-folders.yaml), [Nested story](../examples/features/setup-story-in-folder.yaml), [Stories](../examples/features/setup-stories.yaml) |
| `workflow`                                                                                                               | Assign unstaged stories and exact story slugs to stages.                                                                               | [Workflow](../examples/features/setup-workflow.yaml)                                                                                                                                    |
| `tags`                                                                                                                   | Add tags to stories selected by exact full slug.                                                                                       | [Apps and tags](../examples/features/setup-apps-tags.yaml)                                                                                                                              |
| `taxonomies.terms`, `taxonomies.assign`, `taxonomies.stories`                                                            | Create term paths, assign taxonomies to content types, and add or replace story terms. Preview API; see [Taxonomies](#taxonomies).     | [Taxonomies](../examples/features/setup-taxonomies.yaml)                                                                                                                                |

These are YAML setup operations, not all standalone commands: in particular, space AI configuration is currently available through the setup runner. Unsupported fields are rejected before changes.

### Reusing smaller blueprints

The [modular customer demo](../examples/customer-demo/setup.yaml) combines the numbered files in [customer-demo/steps](../examples/customer-demo/steps/). Each file can also be planned or applied separately. For example, first create the space and note its ID, then use that ID for each subsequent step:

```bash
bun run start space setup apply --config examples/customer-demo/steps/01-space.yaml --input 'space_name=Customer Demo' --yes
bun run start space setup apply --config examples/customer-demo/steps/02-settings.yaml --space-id 123456 --yes
bun run start space setup apply --config examples/customer-demo/steps/05-assets.yaml --space-id 123456 --input 'asset_url=https://your-host.example/banner.png' --yes
```

Run files 03–08 with `--space-id` in order; the story, workflow, and tag steps depend on earlier steps and the source space's content. The modular blueprint also includes [space AI settings](../examples/customer-demo/steps/09-space-ai.yaml), AI Translations, the [experiment setup](../examples/features/setup-experiment.yaml), the [release setup](../examples/features/setup-releases.yaml), and the [Pipeline setup](../examples/features/setup-pipeline.yaml). Review the disclaimer IDs and terms before applying. The combined setup publishes the experiment variant, starts the experiment, pushes simulated results, creates a release scheduled seven days after creation, and creates a `Go Live` Pipeline stage without an explicit source. Verify Pipeline availability, its source and the scheduled time in Storyblok. To run it, use `--config examples/customer-demo/setup.yaml` and provide the same input overrides. The runner always executes resource operations in dependency order, regardless of the order of sections in YAML.

`extends` accepts one path or an array of paths, relative to the file declaring it. Included files are merged in order and then the including file is merged. Objects merge recursively, later scalar values and configuration lists replace earlier ones, and operation lists (apps, component fields, assets, stories, workflow assignments, tags, and taxonomy terms, assignments and story terms) are appended. A file shared through multiple paths is included once; cycles are rejected. Inputs are merged before substitution, so `--input` overrides work across files. Include paths are literal, not input expressions. Local asset source paths are relative to the file declaring them; use relative input values when interpolating paths in included fragments.

### Applying a blueprint

The executable subset supports space duplication, languages, preview URLs, demo mode removal, apps by slug or ID, component fields, asset uploads, stories, translated slugs, workflow assignments, and story tags. To create a space, copy [the duplication example](../examples/features/setup-duplicate.yaml), set its source space ID, and run:

```bash
bun run start space setup apply --config path/to/setup.yaml --input 'space_name=Customer Demo' --yes
```

For a combined example, see [customer-demo/setup.yaml](../examples/customer-demo/setup.yaml). It targets the showcase space and expects its components and stories to exist. Override `asset_url` with another reachable image URL if needed. You can also override `space_name`, `frontend_host`, and `review_stage`:

```bash
bun run start space setup plan --config examples/customer-demo/setup.yaml --input 'asset_url=https://your-host.example/banner.png'
bun run start space setup apply --config examples/customer-demo/setup.yaml --input 'asset_url=https://your-host.example/banner.png' --input 'space_name=Customer Demo' --yes
```

The command shows the created space and asks whether to continue, then polls until duplication completes. `space.readiness` controls the timeout and interval; defaults are 60 and 5 seconds. If you stop or readiness fails, the space remains in Storyblok and can be resumed using its ID. Noninteractive creation requires `--continue-after-duplicate` in addition to `--yes`.

To apply to an existing space without duplicating:

```bash
bun run start space setup apply --config examples/features/setup-apps-tags.yaml --space-id 123456 --yes
bun run start space setup apply --config examples/features/setup-configure.yaml --space-id 123456 --input 'frontend_host=example.com' --yes
bun run start space setup apply --config examples/features/setup-component-fields.yaml --space-id 123456 --yes
```

`--yes` is required. Preview token references are resolved only during preview configuration and are not printed. Named environments are merged with existing environments; matching names are updated. Languages are added by code without changing existing entries. App failures are reported and `continue_on_error` controls whether later operations run. Unsupported sections, runtime expressions outside preview, or tag selectors are rejected before any writes; the complete blokctl demo blueprint is not yet executable. Results are emitted as `unblok/blueprint-apply-v1` with `--json`, including per-operation reasons, `summary` counts, `not_run` entries after a stopping failure, and recovery guidance. Asset preparation failures are reported before a space is created.

Component fields run after app installation. Existing fields retain undeclared properties; a declared tab moves the field to that tab, and omitting `tab` preserves its current placement. Field type conflicts stop the apply. Install the relevant plugin before configuring a custom field.

### AI Translations

Review the current disclaimer and its ID in Storyblok, then explicitly accept it and install the app:

```bash
bun run start app ai-translation enable --space-id 123456 --disclaimer-id 35 --yes
bun run start space setup apply --config examples/customer-demo/steps/10-ai-translation.yaml --space-id 123456 --yes
```

The YAML example uses disclaimer ID `35` from a captured UI request; check that it is the right current disclaimer for your space. Enabling sends the captured `space.disclaimer_id` update first, then provisions app `29942`. If the space already lists the disclaimer as accepted or the app as installed, that step is skipped. If acceptance fails, the app is not installed. The operation uses the observed UI requests and has not been verified against a live space by the test suite. `--yes` authorizes accepting the specified disclaimer. Space AI settings are configured separately through the YAML `ai` section.

Asset directories are relative to the YAML file. `include` accepts filename patterns in the source directory (not recursive paths); each pattern must match. Use a path such as `target_folder: Demo/Images` to create or reuse nested target folders. An existing filename is reused only when its downloaded content matches the local file; ambiguous names or differing content stop the apply. [Example asset setup](../examples/features/setup-assets.yaml).

Use `assets.upload_url` to download remote files before applying changes. Each entry requires a `name`, HTTP(S) `url`, and `target_folder`; `filename` is optional if the URL path has a filename with an extension. Files are limited to 100 MiB and a 30-second download. Reference one in story content with `asset: { _ref: name }`. The same content comparison applies on repeat runs. See [the remote asset example](../examples/features/setup-remote-asset.yaml).

Stories can be created at the space root with nested component content and asset `_find` references; existing stories with the same full slug are left unchanged. Translated slugs require the Translatable Slugs app and an enabled language. Only declared translations are updated, and a leading slash is removed from story and translated slug selectors. See [the story example](../examples/features/setup-stories.yaml).

The [workflow example](../examples/features/setup-workflow.yaml) assigns unstaged stories first, then assigns exact story slugs to a named workflow and stage. If `stage_id` is null, the runner uses the default workflow's default stage, or its first stage by position. It checks workflow stages once and, when necessary, ensures the standard default stages Drafting, Reviewing, and Ready to Publish exist. Custom stages are not created automatically. Already matching stories are skipped; assignment failures are reported and stop later setup steps.

## `space plan`

Validate a versioned setup file and preview its declared operations. Planning is always read-only; remote comparison is optional.

```bash
bun run start space plan --config examples/features/demo-space.yaml
bun run start space plan --config examples/features/demo-space.yaml --json
bun run start space plan --config examples/features/demo-space.yaml --space-id 123456
```

| Option            | Description                                                     |
| ----------------- | --------------------------------------------------------------- |
| `--config <path>` | Required YAML or JSON setup document.                           |
| `--space-id <id>` | Read the target space and compare supported resources remotely. |

The v1 document uses `apiVersion: space-man/v1`, `kind: SpaceSetup`, a non-empty `metadata.name`, and a `resources` object. Supported collections and their required stable identities are:

| Collection    | Identity |
| ------------- | -------- |
| `languages`   | `code`   |
| `components`  | `name`   |
| `datasources` | `name`   |
| `stories`     | `path`   |
| `assets`      | `path`   |
| `tags`        | `name`   |

Each collection must be an array. Identities must be non-empty and unique within a collection; languages also require `name` and may declare `aiTranslationCode`. Additional item fields are preserved for future reconcilers.

Without `--space-id`, all operations have `planned` status and no token is required. With `--space-id`, the command requires `STORYBLOK_TOKEN` and compares languages and components as `create`, `update`, or `unchanged`; unsupported reconcilers remain `planned`. Component comparison uses exact field names but ignores API-generated properties inside field definitions. JSON output uses `space-man/plan-v1` and contains `config`, `operations`, and `summary` fields.

## `space apply`

Reconcile supported setup resources with a target space. Review `space plan` first; mutation requires explicit `--yes` confirmation.

```bash
bun run start space plan --config examples/features/demo-space.yaml --space-id 123456
bun run start space apply --config examples/features/demo-space.yaml --space-id 123456 --yes
bun run start space apply --config examples/features/demo-space.yaml --space-id 123456 --yes --json
```

| Option            | Description                                              |
| ----------------- | -------------------------------------------------------- |
| `--config <path>` | Required YAML or JSON setup document.                    |
| `--space-id <id>` | Target space; defaults to `STORYBLOK_SPACE_ID`.          |
| `--yes`           | Required acknowledgement that API mutations may be made. |

The first apply version supports languages and components. It creates missing declarations, updates differences, and skips matches. Assets, datasources, stories, and tags are reported as `unsupported` and remain untouched. Existing resources absent from the setup are never deleted.

The `space-man/apply-v1` report counts `created`, `updated`, `unchanged`, `unsupported`, and `failed` operations. Independent operations continue after a failure; any failure produces a non-zero exit code after the full report is emitted.

## `language list`

List the additional languages configured for a space.

```bash
bun run start language list
bun run start language list --space-id 123456 --json
```

`--space-id` defaults to `STORYBLOK_SPACE_ID`.

## `language add`

Idempotently ensure a language exists. Existing languages not named by the command are preserved; a matching language is updated only when its declared values differ.

```bash
bun run start language add it Italian
bun run start language add de German --ai-translation-code de --space-id 123456
```

| Option                         | Description                                              |
| ------------------------------ | -------------------------------------------------------- |
| `--space-id <id>`              | Target space; defaults to `STORYBLOK_SPACE_ID`.          |
| `--ai-translation-code <code>` | Optional language code used by Storyblok AI translation. |

## `component list`

List component schemas, optionally filtering by name.

```bash
bun run start component list --space-id 123456
bun run start component list --search page --json
```

Options are `--search <text>` and `--space-id <id>`; the space ID defaults to `STORYBLOK_SPACE_ID`.

## `component get`

Retrieve one component by numeric ID or exact technical name.

```bash
bun run start component get page
bun run start component get 123456 --space-id 987654 --json
```

## `component create`

Create a component from a YAML or JSON definition.

```bash
bun run start component create --file examples/features/page.component.yaml
```

Definitions use setup-style camel-case fields such as `displayName`, `isRoot`, `isNestable`, `previewField`, and `previewTemplate`. The `name` field is required; `schema` maps field names to Storyblok field definitions.

## `component update`

Update the declared properties of an existing component. Undeclared top-level properties are not sent.

```bash
bun run start component update page --file examples/features/page.component.yaml
```

Renaming is rejected because the installed API client cannot yet request safe reference updates in existing stories. Use the same `name` in the definition and target component.

## `component field-add`

Add a field to an existing component tab. The command creates the tab if needed and preserves existing schema fields. A matching field is skipped; a conflicting definition or tab is reported without an update.

```bash
bun run start component field-add --component article-page --field SEO \
  --type custom --field-type sb-ai-seo --tab SEO --space-id 123456
```

`--component`, `--field`, and `--tab` are required. `--type` defaults to `custom`, which requires `--field-type`. Optional flags include `--display-name`, `--required`, and `--translatable`. The target defaults to `STORYBLOK_SPACE_ID`. Install the plugin app before adding its custom field.

## Workflow stage assignment

To ensure the standard stages exist in the default workflow:

```bash
bun run start workflow ensure-default --space-id 123456 --yes
```

The command creates missing `Drafting`, `Reviewing`, and `Ready to Publish` stages and leaves existing stages unchanged. If no default workflow is visible, it attempts to create the first stage without a workflow ID, which Storyblok documents as targeting the default workflow, and verifies the result. Storyblok's workflow creation API does not document a way to create a default workflow explicitly; if initialization fails, inspect the space in the UI. The command may require permissions or a plan that permits workflow changes.

Inspect workflows and stages before selecting stories:

```bash
bun run start workflow list --space-id 123456
bun run start workflow stage list --workflow Default --space-id 123456
bun run start workflow stage get Reviewing --workflow Default --space-id 123456
```

Preview and then assign a stage to explicit story IDs or a filtered selection:

```bash
bun run start story workflow plan --stage Reviewing --story 123 --story 456 --space-id 123456
bun run start story workflow assign --stage Reviewing --story 123 --story 456 --space-id 123456 --yes
bun run start story workflow plan --stage Reviewing --starts-with articles/ --space-id 123456
bun run start story workflow plan --stage Reviewing --without-stage --space-id 123456
bun run start story workflow assign --stage Reviewing --without-stage --space-id 123456 --yes
```

Use `--stories-from <path>` for a whitespace- or comma-separated ID file, or `--search`, `--starts-with`, and `--component` filters. Explicit IDs cannot be combined with filters. Use `--workflow <name-or-id>` to disambiguate stage names. Assignment accepts `--due-date`, `--comment`, `--notify`, repeated `--user-id` and `--role-id`, `--release-id`, and `--concurrency` (1–10). It requires `--yes`; run the matching plan first. `--json` provides a versioned per-story report, and failures produce a non-zero exit code.

`--without-stage` selects stories with no workflow stage, including no per-language stages. It may be combined with selectors to narrow the result, but not with `--release-id`. If Storyblok omits stage data, the command fails instead of guessing. The assignment fetches the selection again, so review the plan immediately before applying.

## Stories and experiments

Use `unblok story get --ref <id-or-full-slug> --json` to inspect a story. `unblok story block-update --id <id> --uid <block-uid> --file <yaml-or-json> --yes` replaces existing fields on exactly one block and saves the story without publishing. Supply complete field values, including nested objects. See [the demo experiment guide](experiments.md) for a complete example.

`unblok app experiments enable --disclaimer-id <id> --yes` accepts the specified disclaimer and installs the Experiments app; review its terms and ID first. `unblok experiment list`, `get`, and `create` inspect or create experiments. `link-story` links an existing story to a draft experiment; `mapping-create` duplicates a story for a variant. `experiment results get` reads a snapshot and `experiment results push --id <id> --file <yaml-or-json> --yes` replaces it. Use `--help` for each command. Creation and mapping are not idempotent; inspect existing experiments and mappings before retrying. The experiment recipe was applied and activated in a live test space; the complete new-space customer demo still needs end-to-end verification.

## Story tag assignment

Preview tag additions, then apply them to exact story full slugs:

```bash
bun run start story tags plan --slug home --slug contact --tag Landing --tag Marketing --space-id 123456
bun run start story tags assign --slug home --slug contact --tag Landing --tag Marketing --space-id 123456 --yes
```

Repeat `--slug` and `--tag` (or `-t`) for multiple values. Existing tags are preserved and matching tags are skipped. Missing slugs stop the operation before writes. Assignment fetches stories again before updating; independent failures appear in the report and produce a non-zero exit code. `--json` emits a versioned report. The target defaults to `STORYBLOK_SPACE_ID`.

The human assignment summary identifies updated and unchanged stories, explains failures, and shows the counts for each outcome.

## Taxonomies

Taxonomies group stories into multilevel categories. A taxonomy is a root taxonomy term; every term nested under it is part of that taxonomy. Commands accept a term ID or a path such as `products/laptops`. Each segment matches a technical name first, then a display name; an ambiguous match stops the command. Term IDs are large numbers and are always handled as strings.

> Preview: the Management API taxonomy endpoints are not yet in the public documentation. These commands follow the preview documentation and have been tested against a live space.

> Token: assigning a taxonomy to a content type (`taxonomy assign` and `taxonomies.assign` in blueprints) requires a Management API scoped token with full access. Storyblok rejects personal access tokens on those endpoints with HTTP 403 ("This endpoint does not support this token type"). Other taxonomy commands work with either token type.

```bash
unblok taxonomy list [--search <text>]
unblok taxonomy get --ref products/laptops
unblok taxonomy create --path "Products/Laptops/Gaming" --dry-run
unblok taxonomy create --path "Products/Laptops/Gaming" --description "Gaming laptops" --yes
unblok taxonomy assign --component article --term products --required --max-terms 3 --yes
unblok story taxonomy add --slug blog/review --term products/laptops --yes
unblok story taxonomy remove --slug blog/review --term products/laptops --yes
unblok story taxonomy set --slug blog/review --term products/laptops/gaming --term topics/reviews --yes
unblok story taxonomy set --slug blog/review --clear --yes
```

- `taxonomy get` prints the term and its nested terms as a tree.
- `taxonomy create` creates every missing level of the path in order, using each segment as the display name; Storyblok generates the technical name. Existing terms are never modified, so repeat runs are skipped.
- `taxonomy assign` assigns a taxonomy (root path) or a nested term to a content type block. When the assignment exists, only the settings you pass (`--required`/`--optional`, `--max-terms <n|none>`, `--validation-scope <taxonomy|any_term>`) are compared and updated. Nestable blocks are rejected before any write.
- `story taxonomy add` and `remove` read the story's current terms and send the full selection, because Storyblok replaces the selection on every write. `set` replaces it directly. Terms must be assigned to the story's content type and stay within its `max_terms` limit; Storyblok rejects other selections.
- Every write requires `--yes`; use `--dry-run` instead to preview the change. `--json` emits the structured result.

The same operations are available in setup blueprints through the `taxonomies` section; see [the example](../examples/features/setup-taxonomies.yaml):

```yaml
taxonomies:
  terms:
    - path: Products/Laptops
    - path: Products/Phones
      description: Smartphones and accessories
  assign:
    - component: page
      term: Products
      max_terms: 3
  stories:
    - slugs: [home]
      terms: [Products/Laptops]
      replace: false # true replaces the story's selection
```

The runner creates terms and content type assignments after component fields, and assigns story terms after stories, workflows and tags. A failed term or assignment stops the setup; a failed story assignment is reported and the remaining stories continue. A story can appear in only one `taxonomies.stories` entry. Repeat runs skip existing terms, matching assignments and stories that already have the terms.

Not yet supported: updating or deleting terms, translations, and assigning a taxonomy to another space. The preview documentation and the API client disagree on whether deleting a term is permanent, so deletion is left out until it is verified against a live space.

## App provisioning

```bash
bun run start app list --space-id 123456
bun run start app install --slug import --space-id 123456
bun run start app install --by-slug=storyblok-gmbh@ai-seo --space-id 123456 --json
```

`app list` shows installed apps. `app install` resolves the exact slug against available apps and skips apps already installed. The target defaults to `STORYBLOK_SPACE_ID`. Installation can fail if the app is unavailable to the space or requires additional approval, permissions, or configuration.

App slugs in CLI commands and YAML `apps.install` are resolved using the target space's regional API; no app ID is hard-coded for a slug. Unblok infers the region from the space ID and falls back to EU when it cannot infer one. If the inferred region is incorrect, set `STORYBLOK_REGION` to `eu`, `us`, `ca`, `ap`, or `cn`; this overrides the region for all space-scoped operations in the command, including YAML setup. App availability may differ by region. An explicit numeric app ID in YAML is used as supplied.

For multiple apps, call the command in a shell loop; each invocation returns a non-zero exit code on failure:

```bash
for slug in releases_only storyblok-gmbh@ai-seo replace_asset export import backups; do
  bun run start app install --slug "$slug" --space-id "$SPACE_ID" || echo "Could not install $slug" >&2
done
```

## Common options

| Option         | Description                                      |
| -------------- | ------------------------------------------------ |
| `--json`       | Emit JSON without spinners or decorative output. |
| `-h`, `--help` | Show help without making an API request.         |

Errors are written to stderr. Invalid usage returns exit code `2`; configuration and API failures return exit code `1`.

## `story ai-translate`

Storyblok can return a background task instead of a completed translation. Unblok queues each requested language, reports its task ID, and does not wait for completion. A queued task is not proof that translation succeeded. Background tasks for the same story can overlap and may interfere; check each language in Storyblok afterward.

Translate a story's content using Storyblok AI and save it as a draft:

```bash
unblok story ai-translate --id 789012 --language de --language fr --space-id 123456 --yes
```

Use `--language en:en-us` when the AI language code and configured space language identifier differ. Set `--overwrite` only when existing translations should be replaced. The command reports each language and returns a nonzero exit code if any fail. Use `--json` for automation. Translation requests run again on retries, even when the returned content is unchanged. AI translation may incur usage charges.

Alternatively, use `--all-languages` in place of `--language` to select all additional languages configured in the space. Each must have an AI translation code; if any mapping is missing, no translation is attempted. An empty list also stops the command. The default language is not included.

Add `--review-stage 'Review translation' --workflow Default` to enable language-based stages on that workflow and assign each accepted language to its existing review stage. The assignment occurs immediately after Storyblok accepts the translation request: the background task can still be running or fail later. The report separates the translation task from the language's review assignment. If a review assignment fails, the already queued task is not undone; the command returns a nonzero exit code. The review stage must already exist; the workflow option disambiguates its name. The workflow update and language-scoped assignment are based on observed Storyblok UI requests and have not yet been tested live through Unblok.

The YAML equivalent is [setup-ai-translation-story.yaml](../examples/features/setup-ai-translation-story.yaml); replace its story ID and language codes. Use `story_slug` instead of `story_id` to resolve an exact full story slug in the target space at apply time. YAML stops on the first failed language and reports remaining operations as not run. This operation does not trigger automatically on workflow changes or publish the story. Background-task completion is not monitored.

For the space's configured additional languages, use `all_languages: true` instead of `languages` in a YAML entry. YAML reports queued tasks together for that story and continues without waiting for them to finish; later setup operations must not assume translations are complete.

The same entry can specify `review_stage: Review translation` and `workflow: Default` to enable language-based workflow stages and assign each accepted language to review. The stage must already exist.

## `workflow edit`

Update selected fields of an existing workflow:

```bash
unblok workflow edit --workflow Default --per-language-stages true --space-id 123456 --yes
unblok workflow edit --workflow 789012 --name "Editorial" --space-id 123456 --yes
unblok workflow edit --workflow Editorial --content-types article-page,default-page --space-id 123456 --yes
```

The workflow is selected by exact name or numeric ID. Renaming requires the ID so the same command can be repeated after the name changes. Only supplied fields are updated; `--content-types` replaces the list, and `--content-types=` clears it. Use `--per-language-stages false` to disable language-based stages. The operation checks the current state and verifies the update; matching settings return `unchanged`. `--yes` is required, and `--json` returns the result. Changes made by another editor between reading and updating can race this operation.

The [workflow edit recipe](../examples/features/setup-workflow-edit.yaml) provides the same operation in YAML. The standalone operation and `story ai-translate --review-stage` use the same workflow edit action. Workflow updates and language mode have not yet been verified live through Unblok.
