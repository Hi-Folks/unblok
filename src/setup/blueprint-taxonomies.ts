import { CliError } from "../errors.ts";

export interface BlueprintTaxonomyTerm {
  path: string;
  description?: string;
}

export interface BlueprintTaxonomyAssignment {
  component: string;
  term: string;
  required?: boolean;
  maxTerms?: number | null;
  validationScope?: "taxonomy" | "any_term";
}

export interface BlueprintStoryTaxonomy {
  slugs: string[];
  terms: string[];
  /** Replace the story's selection instead of adding to it. */
  replace: boolean;
}

export interface BlueprintTaxonomies {
  terms: BlueprintTaxonomyTerm[];
  assignments: BlueprintTaxonomyAssignment[];
  stories: BlueprintStoryTaxonomy[];
}

type Mapping = Record<string, unknown>;
const isObject = (value: unknown): value is Mapping =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function fail(message: string): never {
  throw new CliError(message, 2);
}

function nonEmpty(value: unknown, path: string): string {
  if (typeof value !== "string" || !value.trim())
    fail(`${path} must be a non-empty string.`);
  return value.trim();
}

/** Normalize `Products / Laptops` to `Products/Laptops` and reject empty segments. */
function termPath(value: unknown, path: string): string {
  const segments = nonEmpty(value, path)
    .split("/")
    .map((segment) => segment.trim());
  if (segments.some((segment) => !segment))
    fail(`${path} must not contain empty path segments.`);
  return segments.join("/");
}

function list(section: Mapping, key: string): unknown[] {
  const value = section[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.length)
    fail(`taxonomies.${key} must be a non-empty list.`);
  return value;
}

function only(item: Mapping, keys: string[], path: string) {
  const unsupported = Object.keys(item).filter((key) => !keys.includes(key));
  if (unsupported.length)
    fail(`${path} does not support: ${unsupported.join(", ")}.`);
}

export function compileTaxonomies(value: unknown): BlueprintTaxonomies {
  if (!isObject(value)) fail("taxonomies must be an object.");
  only(value, ["terms", "assign", "stories"], "taxonomies");

  const seenTerms = new Map<string, BlueprintTaxonomyTerm>();
  for (const [index, entry] of list(value, "terms").entries()) {
    const path = `taxonomies.terms[${index}]`;
    if (!isObject(entry)) fail(`${path} must be an object.`);
    only(entry, ["path", "description"], path);
    const term: BlueprintTaxonomyTerm = {
      path: termPath(entry.path, `${path}.path`),
      ...(entry.description === undefined
        ? {}
        : { description: nonEmpty(entry.description, `${path}.description`) }),
    };
    const previous = seenTerms.get(term.path);
    if (previous && previous.description !== term.description)
      fail(`Taxonomy term '${term.path}' is declared with different settings.`);
    seenTerms.set(term.path, term);
  }

  const seenAssignments = new Set<string>();
  const assignments = list(value, "assign").map((entry, index) => {
    const path = `taxonomies.assign[${index}]`;
    if (!isObject(entry)) fail(`${path} must be an object.`);
    only(
      entry,
      ["component", "term", "required", "max_terms", "validation_scope"],
      path,
    );
    const component = nonEmpty(entry.component, `${path}.component`);
    const term = termPath(String(entry.term ?? ""), `${path}.term`);
    if (entry.required !== undefined && typeof entry.required !== "boolean")
      fail(`${path}.required must be a boolean.`);
    if (
      entry.max_terms !== undefined &&
      entry.max_terms !== null &&
      (typeof entry.max_terms !== "number" ||
        !Number.isSafeInteger(entry.max_terms) ||
        entry.max_terms < 1)
    )
      fail(`${path}.max_terms must be a positive integer or null.`);
    if (
      entry.validation_scope !== undefined &&
      entry.validation_scope !== "taxonomy" &&
      entry.validation_scope !== "any_term"
    )
      fail(`${path}.validation_scope must be 'taxonomy' or 'any_term'.`);
    const key = `${component}\0${term}`;
    if (seenAssignments.has(key))
      fail(`Taxonomy '${term}' is assigned to '${component}' more than once.`);
    seenAssignments.add(key);
    return {
      component,
      term,
      ...(entry.required === undefined ? {} : { required: entry.required }),
      ...(entry.max_terms === undefined
        ? {}
        : { maxTerms: entry.max_terms as number | null }),
      ...(entry.validation_scope === undefined
        ? {}
        : {
            validationScope: entry.validation_scope as "taxonomy" | "any_term",
          }),
    };
  });

  const stories = list(value, "stories").map((entry, index) => {
    const path = `taxonomies.stories[${index}]`;
    if (!isObject(entry)) fail(`${path} must be an object.`);
    only(entry, ["slugs", "terms", "replace"], path);
    const strings = (items: unknown, field: string, map = nonEmpty) => {
      if (!Array.isArray(items) || !items.length)
        fail(`${path}.${field} must be a non-empty list.`);
      return [
        ...new Set(
          items.map((item, position) =>
            map(item, `${path}.${field}[${position}]`),
          ),
        ),
      ];
    };
    const slugs = strings(entry.slugs, "slugs");
    if (slugs.some((slug) => slug.includes("*") || slug.includes(",")))
      fail(`${path}.slugs must be exact full slugs without wildcards.`);
    if (entry.replace !== undefined && typeof entry.replace !== "boolean")
      fail(`${path}.replace must be a boolean.`);
    return {
      slugs,
      terms: strings(entry.terms, "terms", (item, at) =>
        termPath(typeof item === "number" ? String(item) : item, at),
      ),
      replace: entry.replace === true,
    };
  });
  const storySlugs = stories.flatMap((group) => group.slugs);
  const repeated = storySlugs.find(
    (slug, index) => storySlugs.indexOf(slug) !== index,
  );
  if (repeated)
    fail(
      `Story '${repeated}' appears in more than one taxonomies.stories entry; combine its terms in one entry.`,
    );

  return { terms: [...seenTerms.values()], assignments, stories };
}
