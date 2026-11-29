import {
  assignComponentTaxonomy,
  ensureTaxonomyTerm,
  getTaxonomy,
  listTaxonomies,
} from "../../actions/taxonomies/taxonomies.ts";
import type { Command, CommandContext } from "../../cli/command.ts";
import { dispatch } from "../../cli/dispatch.ts";
import { getStoryblokToken } from "../../config/environment.ts";
import { resolveSpaceId } from "../../config/space-id.ts";
import { CliError } from "../../errors.ts";
import { resourceGetCommand } from "../resource-get.ts";
import {
  isHelp,
  parseTaxonomyOptions,
  requireConfirmation,
} from "./options.ts";
import { formatTaxonomyList, formatTaxonomyTree } from "./presentation.ts";

const spaceHelp =
  "  --space-id <id>  Target space; defaults to STORYBLOK_SPACE_ID\n  --json           Emit machine-readable JSON\n  -h, --help       Show command help";

function connect(context: CommandContext, spaceIdOption?: string) {
  return {
    spaceId: resolveSpaceId({
      environment: context.environment,
      option: spaceIdOption,
    }),
    gateway: context.createGateway(getStoryblokToken(context.environment)),
  };
}

const listCommand: Command = {
  name: "list",
  description: "List taxonomies in a space",
  usage: "unblok taxonomy list [--search <text>] [--space-id <id>]",
  async run(args, context) {
    if (isHelp(args)) {
      context.output.text(
        `Usage: ${this.usage}\n\nList taxonomies (root taxonomy terms).\n\nOptions:\n  --search <text>  Filter taxonomies by name\n${spaceHelp}`,
      );
      return;
    }
    const { values } = parseTaxonomyOptions(args, { values: ["--search"] });
    const { spaceId, gateway } = connect(context, values["--space-id"]);
    const taxonomies = await context.output.activity(
      `Loading taxonomies from space ${spaceId}`,
      "Taxonomies loaded",
      () => listTaxonomies(gateway, { spaceId, search: values["--search"] }),
    );
    if (context.output.mode === "json") context.output.data(taxonomies);
    else if (!taxonomies.length) context.output.info("No taxonomies found.");
    else
      context.output.text(
        formatTaxonomyList(taxonomies, context.output.width?.()),
      );
  },
};

const createCommand: Command = {
  name: "create",
  description: "Create a taxonomy or nested terms by path",
  usage:
    "unblok taxonomy create --path <taxonomy/term/...> [--description <text>] [--space-id <id>] (--yes | --dry-run)",
  async run(args, context) {
    if (isHelp(args)) {
      context.output.text(
        `Usage: ${this.usage}\n\nCreate every missing level of a path, such as 'Products/Laptops/Gaming'. Existing terms are matched by technical or display name and left unchanged. New terms use the segment as display name; Storyblok generates the technical name.\n\nOptions:\n  --path <path>         Taxonomy and term names separated by '/'\n  --description <text>  Description for the last term when it is created\n  --yes                 Confirm creation\n  --dry-run             Show missing terms without creating them\n${spaceHelp}`,
      );
      return;
    }
    const { values, flags } = parseTaxonomyOptions(args, {
      values: ["--path", "--description"],
      flags: ["--yes", "--dry-run"],
    });
    if (!values["--path"])
      throw new CliError("Option '--path <taxonomy/term/...>' is required.", 2);
    const { dryRun } = requireConfirmation(flags, "create taxonomy terms");
    const { spaceId, gateway } = connect(context, values["--space-id"]);
    const result = await context.output.activity(
      "Checking taxonomy terms",
      "Taxonomy terms checked",
      () =>
        ensureTaxonomyTerm(gateway, {
          spaceId,
          path: values["--path"]!,
          description: values["--description"],
          dryRun,
        }),
    );
    if (context.output.mode === "json") {
      context.output.data(result);
      return;
    }
    const path = result.path.join("/");
    if (result.status === "unchanged")
      context.output.info(
        `Taxonomy term '${path}' already exists (ID ${result.term?.id}); skipped.`,
      );
    else if (result.status === "change")
      context.output.note(
        "Taxonomy plan",
        `Would create: ${result.missing.join(" → ")}\nUnder: ${result.existing.map((term) => term.display_name).join(" → ") || "space root"}\n\nNo changes were made.`,
      );
    else
      context.output.summary(
        "Taxonomy terms created",
        result.created
          .map((term) => `${term.display_name} (${term.name}, ID ${term.id})`)
          .join("\n"),
      );
  },
};

const assignCommand: Command = {
  name: "assign",
  description: "Assign a taxonomy or term to a content type",
  usage:
    "unblok taxonomy assign --component <name> --term <id-or-path> [--required | --optional] [--max-terms <n|none>] [--validation-scope <taxonomy|any_term>] [--space-id <id>] (--yes | --dry-run)",
  async run(args, context) {
    if (isHelp(args)) {
      context.output.text(
        `Usage: ${this.usage}\n\nAssign a taxonomy (root path) or a nested term to a content type block. If the assignment exists, only the settings you pass are compared and updated.\n\nOptions:\n  --component <name>          Content type technical name\n  --term <id-or-path>         Term ID or path, such as 'products' or 'products/laptops'\n  --required, --optional      Whether stories must select a term\n  --max-terms <n|none>        Maximum terms per story; 'none' clears the limit\n  --validation-scope <scope>  'taxonomy' (default) or 'any_term'\n  --yes                       Confirm the change\n  --dry-run                   Show the change without writing\n${spaceHelp}`,
      );
      return;
    }
    const { values, flags } = parseTaxonomyOptions(args, {
      values: ["--component", "--term", "--max-terms", "--validation-scope"],
      flags: ["--yes", "--dry-run", "--required", "--optional"],
    });
    if (!values["--component"] || !values["--term"])
      throw new CliError(
        "Options '--component <name>' and '--term <id-or-path>' are required.",
        2,
      );
    if (flags.has("--required") && flags.has("--optional"))
      throw new CliError("Use either '--required' or '--optional'.", 2);
    const maxTermsValue = values["--max-terms"];
    let maxTerms: number | null | undefined;
    if (maxTermsValue === "none") maxTerms = null;
    else if (maxTermsValue !== undefined) {
      if (!/^\d+$/.test(maxTermsValue) || Number(maxTermsValue) < 1)
        throw new CliError(
          "Option '--max-terms' must be a positive integer or 'none'.",
          2,
        );
      maxTerms = Number(maxTermsValue);
    }
    const scope = values["--validation-scope"];
    if (scope !== undefined && scope !== "taxonomy" && scope !== "any_term")
      throw new CliError(
        "Option '--validation-scope' must be 'taxonomy' or 'any_term'.",
        2,
      );
    const { dryRun } = requireConfirmation(flags, "assign the taxonomy");
    const { spaceId, gateway } = connect(context, values["--space-id"]);
    const result = await context.output.activity(
      "Checking taxonomy assignment",
      "Taxonomy assignment checked",
      () =>
        assignComponentTaxonomy(gateway, {
          spaceId,
          component: values["--component"]!,
          term: values["--term"]!,
          required: flags.has("--required")
            ? true
            : flags.has("--optional")
              ? false
              : undefined,
          maxTerms,
          validationScope: scope,
          dryRun,
        }),
    );
    if (context.output.mode === "json") {
      context.output.data(result);
      return;
    }
    const target = `term ${result.termId} on '${result.component.name}'`;
    const changes = Object.entries(result.changes)
      .map(([key, value]) => `${key}: ${value ?? "none"}`)
      .join(", ");
    const messages = {
      created: `Assigned ${target}${changes ? ` (${changes})` : ""}.`,
      updated: `Updated ${target}: ${changes}.`,
      unchanged: `Assignment of ${target} already matches; skipped.`,
      change: `Would ${result.assignment ? "update" : "assign"} ${target}${changes ? ` (${changes})` : ""}. No changes were made.`,
    };
    context.output.info(messages[result.status]);
  },
};

export const taxonomyCommand: Command = {
  name: "taxonomy",
  description: "Manage taxonomies and taxonomy terms",
  usage: "unblok taxonomy <command>",
  async run(args, context) {
    await dispatch(
      "unblok taxonomy",
      [
        listCommand,
        resourceGetCommand({
          resource: "taxonomy",
          description: "Get a taxonomy or term with its nested terms",
          lookup: getTaxonomy,
          render: (term) => ({
            title: term.display_name,
            details: formatTaxonomyTree(term),
          }),
        }),
        createCommand,
        assignCommand,
      ],
      args,
      context,
    );
  },
};
