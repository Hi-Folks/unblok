import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  StoryblokAssignedTaxonomyTerm,
  StoryblokTaxonomyAssignment,
  StoryblokTaxonomyTerm,
  TaxonomyAssignmentSettings,
  TaxonomyTermCreate,
} from "../storyblok/gateway.ts";
import {
  applySupportedBlueprint,
  compileSupportedBlueprint,
} from "./blueprint-apply.ts";
import { CliError } from "../errors.ts";
import { loadBlueprint } from "./blueprint-loader.ts";
import { compileTaxonomies } from "./blueprint-taxonomies.ts";
import { resolveBlueprint } from "./blueprint-validation.ts";

/** Stateful fake for the taxonomy endpoints, components, and stories. */
function fakeSpace(options: { failCreate?: string; failStory?: string } = {}) {
  const terms: StoryblokTaxonomyTerm[] = [];
  const assignments: StoryblokTaxonomyAssignment[] = [];
  const storyTerms = new Map<number, string[]>([
    [1, []],
    [2, []],
  ]);
  const writes: string[] = [];
  let next = 100;
  const tree = (id: string): StoryblokTaxonomyTerm => ({
    ...terms.find((term) => term.id === id)!,
    children: terms
      .filter((term) => term.parent_id === id)
      .map((term) => tree(term.id)),
  });
  const toAssigned = (id: string): StoryblokAssignedTaxonomyTerm => {
    const term = terms.find((item) => item.id === id)!;
    return {
      id,
      name: term.name,
      display_name: term.display_name,
      taxonomy_id: "100",
    };
  };
  const gateway = {
    listTaxonomies: async () => terms.filter((term) => !term.parent_id),
    getTaxonomyTerm: async (_space: number, id: string) => tree(id),
    createTaxonomyTerm: async (_space: number, input: TaxonomyTermCreate) => {
      if (input.display_name === options.failCreate)
        throw new CliError("Term limit reached.", 1, "CONFLICT");
      writes.push(`term ${input.display_name}`);
      const term: StoryblokTaxonomyTerm = {
        id: String(next++),
        name: input.display_name.toLowerCase(),
        display_name: input.display_name,
        description: input.description ?? null,
        parent_id: input.parent_id ?? null,
      };
      terms.push(term);
      return term;
    },
    listComponents: async () => [{ id: 7, name: "page", is_root: true }],
    listComponentTaxonomyTerms: async () => assignments,
    assignComponentTaxonomyTerm: async (
      _space: number,
      _component: number,
      id: string,
      settings: TaxonomyAssignmentSettings,
    ) => {
      writes.push(`assign ${id}`);
      const assignment: StoryblokTaxonomyAssignment = {
        id,
        name: "products",
        display_name: "Products",
        required: settings.required ?? false,
        max_terms: settings.max_terms ?? null,
        validation_scope: settings.validation_scope ?? "taxonomy",
        taxonomy_root_term_id: id,
      };
      assignments.push(assignment);
      return assignment;
    },
    updateComponentTaxonomyTerm: async () => {
      throw new Error("unexpected update");
    },
    findStoryBySlug: async (_space: number, slug: string) =>
      slug === "home"
        ? { id: 1, full_slug: "home" }
        : slug === "about"
          ? { id: 2, full_slug: "about" }
          : undefined,
    getStoryTaxonomyTerms: async (_space: number, storyId: number) =>
      (storyTerms.get(storyId) ?? []).map(toAssigned),
    setStoryTaxonomyTerms: async (
      _space: number,
      storyId: number,
      ids: string[],
    ) => {
      if (storyId === 1 && options.failStory === "home")
        throw new CliError(
          "Term is not allowed for this content type.",
          1,
          "INVALID_INPUT",
        );
      writes.push(`story ${storyId} ${ids.join(",")}`);
      storyTerms.set(storyId, ids);
      return ids.map(toAssigned);
    },
  };
  return { gateway, writes, storyTerms };
}

const blueprint = {
  version: 1,
  taxonomies: {
    terms: [{ path: "Products/Laptops" }, { path: "Products / Phones" }],
    assign: [{ component: "page", term: "Products", max_terms: 3 }],
    stories: [{ slugs: ["home", "about"], terms: ["Products/Laptops"] }],
  },
};

test("creates terms, assigns them, and repeats without writes", async () => {
  const { gateway, writes } = fakeSpace();
  const compiled = compileSupportedBlueprint(blueprint);
  const first = await applySupportedBlueprint(gateway as never, 42, compiled);
  expect(first.failed).toBe(false);
  expect(
    first.operations.map((item) => [item.operation, item.key, item.status]),
  ).toEqual([
    ["ensure-taxonomy-term", "Products/Laptops", "created"],
    ["ensure-taxonomy-term", "Products/Phones", "created"],
    ["assign-component-taxonomy", "page → Products", "created"],
    ["assign-story-taxonomy", "home", "updated"],
    ["assign-story-taxonomy", "about", "updated"],
  ]);
  expect(writes).toEqual([
    "term Products",
    "term Laptops",
    "term Phones",
    "assign 100",
    "story 1 101",
    "story 2 101",
  ]);
  const second = await applySupportedBlueprint(gateway as never, 42, compiled);
  expect(second.operations.every((item) => item.status === "unchanged")).toBe(
    true,
  );
  expect(second.summary).toMatchObject({ skipped: 5, completed: 0 });
  expect(second.operations[0]!.reason).toBe(
    "Taxonomy term already exists; it was not modified.",
  );
  expect(writes).toHaveLength(6);
});

test("adds to existing story terms unless replace is set", async () => {
  const { gateway, storyTerms } = fakeSpace();
  await applySupportedBlueprint(
    gateway as never,
    42,
    compileSupportedBlueprint(blueprint),
  );
  const replace = compileSupportedBlueprint({
    version: 1,
    taxonomies: {
      stories: [{ slugs: ["home"], terms: ["Products/Phones"], replace: true }],
    },
  });
  const add = compileSupportedBlueprint({
    version: 1,
    taxonomies: { stories: [{ slugs: ["about"], terms: ["Products/Phones"] }] },
  });
  await applySupportedBlueprint(gateway as never, 42, replace);
  await applySupportedBlueprint(gateway as never, 42, add);
  expect(storyTerms.get(1)).toEqual(["102"]);
  expect(storyTerms.get(2)).toEqual(["101", "102"]);
});

test("stops after a term failure and reports later work as not run", async () => {
  const { gateway, writes } = fakeSpace({ failCreate: "Phones" });
  const report = await applySupportedBlueprint(
    gateway as never,
    42,
    compileSupportedBlueprint(blueprint),
  );
  expect(
    report.operations.map((item) => [item.operation, item.key, item.status]),
  ).toEqual([
    ["ensure-taxonomy-term", "Products/Laptops", "created"],
    ["ensure-taxonomy-term", "Products/Phones", "failed"],
    ["assign-component-taxonomy", "page → Products", "not_run"],
    ["assign-story-taxonomy", "home", "not_run"],
    ["assign-story-taxonomy", "about", "not_run"],
  ]);
  expect(report.operations[1]!.reason).toBe("Term limit reached.");
  expect(report.recovery?.message).toBe(
    "Fix the failure and rerun with --space-id 42.",
  );
  expect(writes.some((item) => item.startsWith("story"))).toBe(false);
});

test("continues with other stories after a story failure", async () => {
  const { gateway } = fakeSpace({ failStory: "home" });
  const report = await applySupportedBlueprint(
    gateway as never,
    42,
    compileSupportedBlueprint(blueprint),
  );
  expect(report.failed).toBe(true);
  expect(report.operations.slice(-2)).toMatchObject([
    {
      key: "home",
      status: "failed",
      reason: "Term is not allowed for this content type.",
    },
    { key: "about", status: "updated" },
  ]);
});

test("rejects invalid taxonomy sections before any write", () => {
  const cases: Array<[unknown, string]> = [
    [{ extra: [] }, "does not support: extra"],
    [{ terms: [] }, "taxonomies.terms must be a non-empty list"],
    [{ terms: [{ path: "a//b" }] }, "empty path segments"],
    [
      { terms: [{ path: "a", description: "x" }, { path: "a" }] },
      "different settings",
    ],
    [
      { assign: [{ component: "page", term: "a", max_terms: 0 }] },
      "max_terms must be a positive integer or null",
    ],
    [
      { assign: [{ component: "page", term: "a", validation_scope: "all" }] },
      "validation_scope",
    ],
    [
      {
        assign: [
          { component: "page", term: "a" },
          { component: "page", term: "a" },
        ],
      },
      "more than once",
    ],
    [{ stories: [{ slugs: ["home/*"], terms: ["a"] }] }, "without wildcards"],
    [
      {
        stories: [
          { slugs: ["home"], terms: ["a"] },
          { slugs: ["home"], terms: ["b"] },
        ],
      },
      "more than one taxonomies.stories entry",
    ],
  ];
  for (const [section, message] of cases)
    expect(() => compileTaxonomies(section)).toThrow(message);
  expect(() =>
    compileSupportedBlueprint({ version: 1, taxonomies: { unknown: 1 } }),
  ).toThrow();
  expect(
    compileTaxonomies({
      assign: [{ component: "page", term: "products", max_terms: null }],
    }).assignments,
  ).toEqual([{ component: "page", term: "products", maxTerms: null }]);
});

test("appends taxonomy lists across extended files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "unblok-taxonomies-"));
  try {
    await writeFile(
      join(dir, "base.yaml"),
      "version: 1\ntaxonomies:\n  terms:\n    - path: Products\n",
    );
    await writeFile(
      join(dir, "main.yaml"),
      "version: 1\nextends: base.yaml\ntaxonomies:\n  terms:\n    - path: Topics\n",
    );
    const compiled = compileSupportedBlueprint(
      resolveBlueprint(await loadBlueprint(join(dir, "main.yaml"))),
    );
    expect(compiled.taxonomies.terms).toEqual([
      { path: "Products" },
      { path: "Topics" },
    ]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
