import { expect, test } from "bun:test";
import type {
  StoryblokAssignedTaxonomyTerm,
  StoryblokTaxonomyAssignment,
  StoryblokTaxonomyTerm,
  TaxonomyAssignmentSettings,
  TaxonomyTermCreate,
} from "../../storyblok/gateway.ts";
import {
  assignComponentTaxonomy,
  type ComponentTaxonomyGateway,
  ensureTaxonomyTerm,
  getTaxonomy,
  parseTaxonomyPath,
  type StoryTaxonomyGateway,
  updateStoryTaxonomyTerms,
} from "./taxonomies.ts";

/** In-memory taxonomy store that mimics the documented endpoints. */
function store() {
  const terms: StoryblokTaxonomyTerm[] = [
    {
      id: "100",
      name: "products",
      display_name: "Products",
      description: null,
      parent_id: null,
    },
    {
      id: "101",
      name: "laptops",
      display_name: "Laptops",
      description: null,
      parent_id: "100",
    },
    {
      id: "200",
      name: "topics",
      display_name: "Topics",
      description: null,
      parent_id: null,
    },
  ];
  const created: TaxonomyTermCreate[] = [];
  const tree = (id: string): StoryblokTaxonomyTerm => {
    const term = terms.find((item) => item.id === id);
    if (!term) throw new Error("not found");
    return {
      ...term,
      children: terms
        .filter((item) => item.parent_id === id)
        .map((item) => tree(item.id)),
    };
  };
  let next = 300;
  return {
    terms,
    created,
    gateway: {
      listTaxonomies: async () => terms.filter((term) => !term.parent_id),
      getTaxonomyTerm: async (_space: number, id: string) => tree(id),
      createTaxonomyTerm: async (_space: number, input: TaxonomyTermCreate) => {
        created.push(input);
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
    },
  };
}

test("parses term paths and rejects empty segments", () => {
  expect(parseTaxonomyPath(" Products / Laptops ")).toEqual([
    "Products",
    "Laptops",
  ]);
  expect(() => parseTaxonomyPath("products//laptops")).toThrow(
    "without empty segments",
  );
});

test("gets a term by ID or by technical or display name path", async () => {
  const { gateway } = store();
  expect(
    (await getTaxonomy(gateway, { spaceId: 1, reference: "100" })).name,
  ).toBe("products");
  const byPath = await getTaxonomy(gateway, {
    spaceId: 1,
    reference: "Products/laptops",
  });
  expect(byPath.id).toBe("101");
  await expect(
    getTaxonomy(gateway, { spaceId: 1, reference: "products/phones" }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("creates missing levels in order and is idempotent", async () => {
  const { gateway, created } = store();
  const plan = await ensureTaxonomyTerm(gateway, {
    spaceId: 1,
    path: "products/Laptops/Gaming/Pro",
    dryRun: true,
  });
  expect(plan).toMatchObject({ status: "change", missing: ["Gaming", "Pro"] });
  expect(created).toEqual([]);

  const result = await ensureTaxonomyTerm(gateway, {
    spaceId: 1,
    path: "products/Laptops/Gaming/Pro",
    description: "Top tier",
  });
  expect(result.status).toBe("created");
  expect(created).toEqual([
    { display_name: "Gaming", parent_id: "101" },
    { display_name: "Pro", parent_id: "300", description: "Top tier" },
  ]);
  const again = await ensureTaxonomyTerm(gateway, {
    spaceId: 1,
    path: "products/laptops/gaming/pro",
  });
  expect(again).toMatchObject({ status: "unchanged", term: { id: "301" } });
  expect(created).toHaveLength(2);
});

test("creates a new taxonomy at the root", async () => {
  const { gateway, created } = store();
  const result = await ensureTaxonomyTerm(gateway, {
    spaceId: 1,
    path: "Regions/EMEA",
  });
  expect(result.status).toBe("created");
  expect(created).toEqual([
    { display_name: "Regions" },
    { display_name: "EMEA", parent_id: "300" },
  ]);
});

test("stops on ambiguous names", async () => {
  const { gateway, terms } = store();
  terms.push({
    id: "102",
    name: "laptops-2",
    display_name: "laptops",
    description: null,
    parent_id: "100",
  });
  // Technical name wins over display name.
  expect(
    (await getTaxonomy(gateway, { spaceId: 1, reference: "products/laptops" }))
      .id,
  ).toBe("101");
  terms.push({
    id: "103",
    name: "laptops",
    display_name: "Other",
    description: null,
    parent_id: "100",
  });
  await expect(
    getTaxonomy(gateway, { spaceId: 1, reference: "products/laptops" }),
  ).rejects.toMatchObject({ code: "AMBIGUOUS" });
});

function componentGateway(assignments: StoryblokTaxonomyAssignment[]) {
  const { gateway } = store();
  const writes: Array<[string, string, TaxonomyAssignmentSettings]> = [];
  const assignment = (
    id: string,
    settings: TaxonomyAssignmentSettings,
  ): StoryblokTaxonomyAssignment => ({
    id,
    name: "products",
    display_name: "Products",
    required: settings.required ?? false,
    max_terms: settings.max_terms ?? null,
    validation_scope: settings.validation_scope ?? "taxonomy",
    taxonomy_root_term_id: "100",
  });
  const full: ComponentTaxonomyGateway = {
    ...gateway,
    listComponents: async () =>
      [
        { id: 7, name: "article", is_root: true },
        { id: 8, name: "article-teaser", is_root: false },
        { id: 9, name: "teaser", is_root: false },
      ] as never,
    listComponentTaxonomyTerms: async () => assignments,
    assignComponentTaxonomyTerm: async (_space, _component, id, settings) => {
      writes.push(["POST", id, settings]);
      return assignment(id, settings);
    },
    updateComponentTaxonomyTerm: async (_space, _component, id, settings) => {
      writes.push(["PATCH", id, settings]);
      return assignment(id, settings);
    },
  };
  return { gateway: full, writes };
}

test("assigns a taxonomy to a content type and reconciles settings", async () => {
  const fresh = componentGateway([]);
  const created = await assignComponentTaxonomy(fresh.gateway, {
    spaceId: 1,
    component: "article",
    term: "products",
    required: true,
    maxTerms: 3,
  });
  expect(created).toMatchObject({
    status: "created",
    component: { id: 7, name: "article" },
    termId: "100",
  });
  expect(fresh.writes).toEqual([
    ["POST", "100", { required: true, max_terms: 3 }],
  ]);

  const existing = componentGateway([
    {
      id: "100",
      name: "products",
      display_name: "Products",
      required: true,
      max_terms: 3,
      validation_scope: "taxonomy",
      taxonomy_root_term_id: "100",
    },
  ]);
  expect(
    (
      await assignComponentTaxonomy(existing.gateway, {
        spaceId: 1,
        component: "article",
        term: "100",
        required: true,
      })
    ).status,
  ).toBe("unchanged");
  const updated = await assignComponentTaxonomy(existing.gateway, {
    spaceId: 1,
    component: "article",
    term: "products",
    required: true,
    maxTerms: null,
  });
  expect(updated.status).toBe("updated");
  expect(existing.writes).toEqual([["PATCH", "100", { max_terms: null }]]);
});

test("refuses nestable blocks and unknown components before writing", async () => {
  const { gateway, writes } = componentGateway([]);
  await expect(
    assignComponentTaxonomy(gateway, {
      spaceId: 1,
      component: "teaser",
      term: "products",
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  await expect(
    assignComponentTaxonomy(gateway, {
      spaceId: 1,
      component: "missing",
      term: "products",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(
    assignComponentTaxonomy(gateway, {
      spaceId: 1,
      component: "article",
      term: "products",
      maxTerms: 0,
    }),
  ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect(writes).toEqual([]);
});

function storyGateway(initial: string[]) {
  const { gateway } = store();
  let current = initial;
  const writes: string[][] = [];
  const toAssigned = (id: string): StoryblokAssignedTaxonomyTerm => ({
    id,
    name: `term-${id}`,
    display_name: `Term ${id}`,
    taxonomy_id: id.startsWith("2") ? "200" : "100",
  });
  const full: StoryTaxonomyGateway = {
    ...gateway,
    findStoryBySlug: async (_space, slug) =>
      slug === "home" ? ({ id: 9, full_slug: "home" } as never) : undefined,
    getStoryTaxonomyTerms: async () => current.map(toAssigned),
    setStoryTaxonomyTerms: async (_space, _story, ids) => {
      writes.push(ids);
      current = ids;
      return ids.map(toAssigned);
    },
  };
  return { gateway: full, writes };
}

test("adds, removes, and sets story terms using the full selection", async () => {
  const { gateway, writes } = storyGateway(["200"]);
  const added = await updateStoryTaxonomyTerms(gateway, {
    spaceId: 1,
    slug: "home",
    terms: ["products/laptops"],
    mode: "add",
  });
  expect(added).toMatchObject({
    status: "updated",
    added: ["101"],
    removed: [],
    termIds: ["200", "101"],
  });
  expect(
    (
      await updateStoryTaxonomyTerms(gateway, {
        spaceId: 1,
        slug: "home",
        terms: ["101"],
        mode: "add",
      })
    ).status,
  ).toBe("unchanged");
  const removed = await updateStoryTaxonomyTerms(gateway, {
    spaceId: 1,
    slug: "home",
    terms: ["topics"],
    mode: "remove",
  });
  expect(removed).toMatchObject({ removed: ["200"], termIds: ["101"] });
  const plan = await updateStoryTaxonomyTerms(gateway, {
    spaceId: 1,
    slug: "home",
    terms: [],
    mode: "set",
    dryRun: true,
  });
  expect(plan).toMatchObject({ status: "change", removed: ["101"] });
  expect(writes).toEqual([["200", "101"], ["101"]]);
});

test("reports a missing story or term before writing", async () => {
  const { gateway, writes } = storyGateway([]);
  await expect(
    updateStoryTaxonomyTerms(gateway, {
      spaceId: 1,
      slug: "missing",
      terms: ["100"],
      mode: "add",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(
    updateStoryTaxonomyTerms(gateway, {
      spaceId: 1,
      slug: "home",
      terms: ["products/phones"],
      mode: "add",
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(writes).toEqual([]);
});
