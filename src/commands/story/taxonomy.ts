import {
  type StoryTaxonomyMode,
  updateStoryTaxonomyTerms,
} from "../../actions/taxonomies/taxonomies.ts";
import type { Command } from "../../cli/command.ts";
import { dispatch } from "../../cli/dispatch.ts";
import { getStoryblokToken } from "../../config/environment.ts";
import { resolveSpaceId } from "../../config/space-id.ts";
import { CliError } from "../../errors.ts";
import {
  isHelp,
  parseTaxonomyOptions,
  requireConfirmation,
} from "../taxonomy/options.ts";

const descriptions: Record<StoryTaxonomyMode, string> = {
  set: "Replace the taxonomy terms selected on a story",
  add: "Add taxonomy terms to a story",
  remove: "Remove taxonomy terms from a story",
};

function command(mode: StoryTaxonomyMode): Command {
  return {
    name: mode,
    description: descriptions[mode],
    usage: `unblok story taxonomy ${mode} --slug <full-slug> ${mode === "set" ? "(--term <id-or-path>... | --clear)" : "--term <id-or-path>..."} [--space-id <id>] (--yes | --dry-run)`,
    async run(args, context) {
      if (isHelp(args)) {
        context.output.text(
          `Usage: ${this.usage}\n\n${descriptions[mode]}. Terms are IDs or paths such as 'products/laptops'. They must be assigned to the story's content type.\n\nOptions:\n  --slug <full-slug>   Exact story full slug\n  --term <id-or-path>  Taxonomy term; repeatable\n${mode === "set" ? "  --clear              Remove all terms from the story\n" : ""}  --yes                Confirm the change\n  --dry-run            Show the change without writing\n  --space-id <id>      Target space; defaults to STORYBLOK_SPACE_ID\n  --json               Emit machine-readable JSON\n  -h, --help           Show command help`,
        );
        return;
      }
      const { values, lists, flags } = parseTaxonomyOptions(args, {
        values: ["--slug"],
        lists: ["--term"],
        flags: ["--yes", "--dry-run", ...(mode === "set" ? ["--clear"] : [])],
      });
      const terms = lists["--term"] ?? [];
      if (!values["--slug"])
        throw new CliError("Option '--slug <full-slug>' is required.", 2);
      if (flags.has("--clear") && terms.length)
        throw new CliError("Use either '--term' or '--clear'.", 2);
      if (!terms.length && !flags.has("--clear"))
        throw new CliError(
          mode === "set"
            ? "Provide at least one '--term', or '--clear' to remove all terms."
            : "Provide at least one '--term'.",
          2,
        );
      const { dryRun } = requireConfirmation(
        flags,
        "change the story's taxonomy terms",
      );
      const spaceId = resolveSpaceId({
        environment: context.environment,
        option: values["--space-id"],
      });
      const gateway = context.createGateway(
        getStoryblokToken(context.environment),
      );
      const result = await context.output.activity(
        "Checking story taxonomy terms",
        "Story taxonomy terms checked",
        () =>
          updateStoryTaxonomyTerms(gateway, {
            spaceId,
            slug: values["--slug"]!,
            terms,
            mode,
            dryRun,
          }),
      );
      if (context.output.mode === "json") {
        context.output.data(result);
        return;
      }
      const story = `${result.slug} (ID ${result.storyId})`;
      if (result.status === "unchanged") {
        context.output.info(
          `Taxonomy terms on ${story} already match; skipped.`,
        );
        return;
      }
      const names = new Map(
        [...result.before, ...(result.after ?? [])].map((term) => [
          term.id,
          `${term.display_name} (${term.id})`,
        ]),
      );
      const label = (id: string) => names.get(id) ?? id;
      context.output.summary(
        result.status === "change"
          ? "Story taxonomy plan"
          : "Story taxonomy terms updated",
        [
          `Story    ${story}`,
          `Added    ${result.added.map(label).join(", ") || "none"}`,
          `Removed  ${result.removed.map(label).join(", ") || "none"}`,
          ...(result.status === "change" ? ["", "No changes were made."] : []),
        ].join("\n"),
      );
    },
  };
}

export const storyTaxonomyCommand: Command = {
  name: "taxonomy",
  description: "Set, add, or remove story taxonomy terms",
  async run(args, context) {
    await dispatch(
      "unblok story taxonomy",
      [command("set"), command("add"), command("remove")],
      args,
      context,
    );
  },
};
