import type { createManagementApiClient } from "@storyblok/management-api-client";

type SpaceClient = ReturnType<typeof createManagementApiClient<true>>;

/** A taxonomy term. A root term (parent_id null) is a taxonomy. IDs are strings. */
export interface StoryblokTaxonomyTerm {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  parent_id: string | null;
  children?: StoryblokTaxonomyTerm[];
  terms_count?: number;
}

/** A taxonomy term assigned to a content type block. */
export interface StoryblokTaxonomyAssignment {
  id: string;
  name: string;
  display_name: string;
  required: boolean;
  max_terms: number | null;
  validation_scope: "taxonomy" | "any_term";
  taxonomy_root_term_id: string;
}

/** A taxonomy term selected on a story. */
export interface StoryblokAssignedTaxonomyTerm {
  id: string;
  name: string;
  display_name: string;
  taxonomy_id: string;
}

export interface TaxonomyTermCreate {
  display_name: string;
  name?: string;
  description?: string;
  parent_id?: string;
}

export interface TaxonomyAssignmentSettings {
  required?: boolean;
  max_terms?: number | null;
  validation_scope?: "taxonomy" | "any_term";
}

export interface TaxonomyGatewayMethods {
  listTaxonomies(
    spaceId: number,
    options?: { search?: string },
  ): Promise<StoryblokTaxonomyTerm[]>;
  getTaxonomyTerm(
    spaceId: number,
    termId: string,
  ): Promise<StoryblokTaxonomyTerm>;
  createTaxonomyTerm(
    spaceId: number,
    term: TaxonomyTermCreate,
  ): Promise<StoryblokTaxonomyTerm>;
  listComponentTaxonomyTerms(
    spaceId: number,
    componentId: number,
  ): Promise<StoryblokTaxonomyAssignment[]>;
  assignComponentTaxonomyTerm(
    spaceId: number,
    componentId: number,
    termId: string,
    settings: TaxonomyAssignmentSettings,
  ): Promise<StoryblokTaxonomyAssignment>;
  updateComponentTaxonomyTerm(
    spaceId: number,
    componentId: number,
    termId: string,
    settings: TaxonomyAssignmentSettings,
  ): Promise<StoryblokTaxonomyAssignment>;
  getStoryTaxonomyTerms(
    spaceId: number,
    storyId: number,
  ): Promise<StoryblokAssignedTaxonomyTerm[]>;
  setStoryTaxonomyTerms(
    spaceId: number,
    storyId: number,
    termIds: string[],
  ): Promise<StoryblokAssignedTaxonomyTerm[]>;
}

const PAGE_SIZE = 100;

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(`Invalid ${label} returned by Storyblok.`);
  return value as Record<string, unknown>;
}

/** Term IDs are large snowflakes; accept strings and only safe integer numbers. */
function termId(value: unknown, label: string): string {
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0)
    return String(value);
  throw new Error(`Invalid ${label} ID returned by Storyblok.`);
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string")
    throw new Error(`Invalid ${label} returned by Storyblok.`);
  return value;
}

/** Keep known fields only; drop author details and other user data. */
export function normalizeTaxonomyTerm(value: unknown): StoryblokTaxonomyTerm {
  const item = record(value, "taxonomy term");
  const term: StoryblokTaxonomyTerm = {
    id: termId(item.id, "taxonomy term"),
    name: text(item.name, "taxonomy term name"),
    display_name: text(item.display_name, "taxonomy term display name"),
    description: typeof item.description === "string" ? item.description : null,
    parent_id:
      item.parent_id === null || item.parent_id === undefined
        ? null
        : termId(item.parent_id, "parent taxonomy term"),
  };
  if (Array.isArray(item.children))
    term.children = item.children.map(normalizeTaxonomyTerm);
  if (typeof item.terms_count === "number") term.terms_count = item.terms_count;
  return term;
}

function normalizeAssignment(value: unknown): StoryblokTaxonomyAssignment {
  const item = record(value, "taxonomy assignment");
  return {
    id: termId(item.id, "taxonomy assignment"),
    name: text(item.name, "taxonomy assignment name"),
    display_name: text(item.display_name, "taxonomy assignment display name"),
    required: item.required === true,
    max_terms: typeof item.max_terms === "number" ? item.max_terms : null,
    validation_scope:
      item.validation_scope === "any_term" ? "any_term" : "taxonomy",
    taxonomy_root_term_id: termId(
      item.taxonomy_root_term_id ?? item.id,
      "taxonomy root term",
    ),
  };
}

function normalizeAssignedTerm(value: unknown): StoryblokAssignedTaxonomyTerm {
  const item = record(value, "assigned taxonomy term");
  return {
    id: termId(item.id, "assigned taxonomy term"),
    name: text(item.name, "assigned taxonomy term name"),
    display_name: text(
      item.display_name,
      "assigned taxonomy term display name",
    ),
    taxonomy_id: termId(item.taxonomy_id, "taxonomy"),
  };
}

function list<T>(
  value: unknown,
  label: string,
  map: (item: unknown) => T,
): T[] {
  if (!Array.isArray(value))
    throw new Error(`Invalid ${label} list returned by Storyblok.`);
  return value.map(map);
}

const json = { "Content-Type": "application/json" };

export function createTaxonomyMethods(
  clientForSpace: (spaceId: number) => SpaceClient,
): TaxonomyGatewayMethods {
  const base = (spaceId: number) => `/v1/spaces/${spaceId}`;
  return {
    async listTaxonomies(spaceId, options = {}) {
      const all: StoryblokTaxonomyTerm[] = [];
      const seen = new Set<string>();
      for (let page = 1; ; page++) {
        const response = await clientForSpace(spaceId).get<{
          taxonomy_terms?: unknown;
        }>(`${base(spaceId)}/taxonomy_terms`, {
          query: {
            page,
            per_page: PAGE_SIZE,
            sort_by: "display_name:asc",
            ...(options.search ? { search: options.search } : {}),
          },
        });
        const items = list(
          response.data.taxonomy_terms,
          "taxonomy",
          normalizeTaxonomyTerm,
        );
        for (const item of items) {
          if (seen.has(item.id))
            throw new Error("Repeated taxonomy in Storyblok list.");
          seen.add(item.id);
          all.push(item);
        }
        if (items.length < PAGE_SIZE) return all;
      }
    },
    async getTaxonomyTerm(spaceId, id) {
      const response = await clientForSpace(spaceId).get<{
        taxonomy_term?: unknown;
      }>(`${base(spaceId)}/taxonomy_terms/${encodeURIComponent(id)}`);
      return normalizeTaxonomyTerm(response.data.taxonomy_term);
    },
    async createTaxonomyTerm(spaceId, term) {
      const response = await clientForSpace(spaceId).post<{
        taxonomy_term?: unknown;
      }>(`${base(spaceId)}/taxonomy_terms`, {
        headers: json,
        body: { taxonomy_term: term },
      });
      return normalizeTaxonomyTerm(response.data.taxonomy_term);
    },
    async listComponentTaxonomyTerms(spaceId, componentId) {
      const response = await clientForSpace(spaceId).get<{
        taxonomy_terms?: unknown;
      }>(`${base(spaceId)}/components/${componentId}/taxonomy_terms`);
      return list(
        response.data.taxonomy_terms,
        "taxonomy assignment",
        normalizeAssignment,
      );
    },
    async assignComponentTaxonomyTerm(spaceId, componentId, id, settings) {
      const response = await clientForSpace(spaceId).post<{
        taxonomy_term?: unknown;
      }>(`${base(spaceId)}/components/${componentId}/taxonomy_terms`, {
        headers: json,
        body: { taxonomy_term_id: id, ...settings },
      });
      return normalizeAssignment(response.data.taxonomy_term);
    },
    async updateComponentTaxonomyTerm(spaceId, componentId, id, settings) {
      const response = await clientForSpace(spaceId).patch<{
        taxonomy_term?: unknown;
      }>(
        `${base(spaceId)}/components/${componentId}/taxonomy_terms/${encodeURIComponent(id)}`,
        { headers: json, body: settings },
      );
      return normalizeAssignment(response.data.taxonomy_term);
    },
    async getStoryTaxonomyTerms(spaceId, storyId) {
      const response = await clientForSpace(spaceId).get<{
        story?: { taxonomy_terms?: unknown };
      }>(`${base(spaceId)}/stories/${storyId}`, {
        query: { with_taxonomy_terms: 1 },
      });
      const terms = response.data.story?.taxonomy_terms;
      if (!Array.isArray(terms))
        throw new Error(
          "Storyblok did not return the story's taxonomy terms. Check that taxonomies are enabled for the space.",
        );
      return terms.map(normalizeAssignedTerm);
    },
    async setStoryTaxonomyTerms(spaceId, storyId, termIds) {
      const response = await clientForSpace(spaceId).put<{
        taxonomy_terms?: unknown;
      }>(`${base(spaceId)}/stories/${storyId}/assign_taxonomies`, {
        headers: json,
        body: { story: { taxonomy_term_ids: termIds } },
      });
      return list(
        response.data.taxonomy_terms,
        "assigned taxonomy term",
        normalizeAssignedTerm,
      );
    },
  };
}
