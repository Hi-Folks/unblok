import { afterEach, expect, test } from "bun:test";
import { createStoryblokGateway } from "./gateway.ts";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

function capture(respond: (request: Request) => Response) {
  const requests: Request[] = [];
  globalThis.fetch = (async (
    input: string | Request | URL,
    init?: RequestInit,
  ) => {
    const request =
      input instanceof Request
        ? new Request(input, init)
        : new Request(String(input), init);
    requests.push(request.clone() as Request);
    return respond(request);
  }) as typeof fetch;
  return requests;
}

const author = {
  id: 1,
  userid: "editor@example.com",
  friendly_name: "Editor",
  avatar: null,
};

test("lists taxonomies across pages and drops author details", async () => {
  const requests = capture((request) => {
    const page = Number(new URL(request.url).searchParams.get("page"));
    const items =
      page === 1
        ? Array.from({ length: 100 }, (_, index) => ({
            id: String(200948619034657 + index),
            name: `t${index}`,
            display_name: `T${index}`,
            parent_id: null,
            terms_count: index,
            last_author: author,
          }))
        : [
            {
              id: "300948619034657",
              name: "last",
              display_name: "Last",
              parent_id: null,
            },
          ];
    return Response.json({ taxonomy_terms: items });
  });
  const gateway = createStoryblokGateway("test-token", { region: "eu" });
  const result = await gateway.listTaxonomies(42, { search: "Prod" });
  expect(result).toHaveLength(101);
  expect(result[0]).toEqual({
    id: "200948619034657",
    name: "t0",
    display_name: "T0",
    description: null,
    parent_id: null,
    terms_count: 0,
  });
  const url = new URL(requests[0]!.url);
  expect(url.pathname).toBe("/v1/spaces/42/taxonomy_terms");
  expect(url.searchParams.get("search")).toBe("Prod");
  expect(url.searchParams.get("per_page")).toBe("100");
  expect(requests).toHaveLength(2);
});

test("keeps snowflake IDs as strings in nested terms", async () => {
  capture(() =>
    Response.json({
      taxonomy_term: {
        id: "200948619034657",
        name: "products",
        display_name: "Products",
        description: null,
        parent_id: null,
        last_author: author,
        associated_content: [],
        children: [
          {
            id: "200948619034658",
            name: "laptops",
            display_name: "Laptops",
            parent_id: "200948619034657",
            children: [],
          },
        ],
      },
    }),
  );
  const gateway = createStoryblokGateway("test-token", { region: "eu" });
  expect(await gateway.getTaxonomyTerm(42, "200948619034657")).toEqual({
    id: "200948619034657",
    name: "products",
    display_name: "Products",
    description: null,
    parent_id: null,
    children: [
      {
        id: "200948619034658",
        name: "laptops",
        display_name: "Laptops",
        description: null,
        parent_id: "200948619034657",
        children: [],
      },
    ],
  });
});

test("rejects numeric IDs that lost precision", async () => {
  capture(() =>
    Response.json({
      taxonomy_term: {
        id: 200948619034657123,
        name: "x",
        display_name: "X",
        parent_id: null,
      },
    }),
  );
  const gateway = createStoryblokGateway("test-token", { region: "eu" });
  await expect(gateway.getTaxonomyTerm(42, "1")).rejects.toThrow(
    "Invalid taxonomy term ID",
  );
});

test("sends documented payloads for writes", async () => {
  const requests = capture((request) => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/assign_taxonomies"))
      return Response.json({
        taxonomy_terms: [
          {
            id: "2",
            name: "laptops",
            display_name: "Laptops",
            taxonomy_id: "1",
          },
        ],
      });
    if (path.includes("/components/"))
      return Response.json({
        taxonomy_term: {
          id: "1",
          name: "products",
          display_name: "Products",
          required: true,
          max_terms: 3,
          validation_scope: "taxonomy",
          taxonomy_root_term_id: "1",
        },
      });
    return Response.json({
      taxonomy_term: {
        id: "2",
        name: "laptops",
        display_name: "Laptops",
        parent_id: "1",
      },
    });
  });
  const gateway = createStoryblokGateway("test-token", { region: "eu" });
  await gateway.createTaxonomyTerm(42, {
    display_name: "Laptops",
    parent_id: "1",
  });
  await gateway.assignComponentTaxonomyTerm(42, 7, "1", {
    required: true,
    max_terms: 3,
  });
  await gateway.updateComponentTaxonomyTerm(42, 7, "1", { max_terms: null });
  expect(await gateway.setStoryTaxonomyTerms(42, 9, ["2"])).toEqual([
    { id: "2", name: "laptops", display_name: "Laptops", taxonomy_id: "1" },
  ]);
  const summary = await Promise.all(
    requests.map(async (request) => [
      request.method,
      new URL(request.url).pathname,
      await request.json(),
    ]),
  );
  expect(summary).toEqual([
    [
      "POST",
      "/v1/spaces/42/taxonomy_terms",
      { taxonomy_term: { display_name: "Laptops", parent_id: "1" } },
    ],
    [
      "POST",
      "/v1/spaces/42/components/7/taxonomy_terms",
      { taxonomy_term_id: "1", required: true, max_terms: 3 },
    ],
    [
      "PATCH",
      "/v1/spaces/42/components/7/taxonomy_terms/1",
      { max_terms: null },
    ],
    [
      "PUT",
      "/v1/spaces/42/stories/9/assign_taxonomies",
      { story: { taxonomy_term_ids: ["2"] } },
    ],
  ]);
});

test("reads story terms with with_taxonomy_terms and explains a missing feature", async () => {
  let terms: unknown = [
    { id: "2", name: "laptops", display_name: "Laptops", taxonomy_id: "1" },
  ];
  const requests = capture(() =>
    Response.json({ story: { id: 9, taxonomy_terms: terms } }),
  );
  const gateway = createStoryblokGateway("test-token", { region: "eu" });
  expect(await gateway.getStoryTaxonomyTerms(42, 9)).toHaveLength(1);
  expect(
    new URL(requests[0]!.url).searchParams.get("with_taxonomy_terms"),
  ).toBe("1");
  terms = undefined;
  await expect(gateway.getStoryTaxonomyTerms(42, 9)).rejects.toThrow(
    "taxonomies are enabled",
  );
});
