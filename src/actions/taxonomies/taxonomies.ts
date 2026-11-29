import { CliError } from "../../errors.ts";
import type {
  StoryblokAssignedTaxonomyTerm,
  StoryblokGateway,
  StoryblokTaxonomyAssignment,
  StoryblokTaxonomyTerm,
  TaxonomyAssignmentSettings,
} from "../../storyblok/gateway.ts";
import { toUnblokError } from "../action-error.ts";

export type TaxonomyLookupGateway = Pick<
  StoryblokGateway,
  "listTaxonomies" | "getTaxonomyTerm"
>;
export type EnsureTaxonomyTermGateway = TaxonomyLookupGateway &
  Pick<StoryblokGateway, "createTaxonomyTerm">;
export type ComponentTaxonomyGateway = TaxonomyLookupGateway &
  Pick<
    StoryblokGateway,
    | "listComponents"
    | "listComponentTaxonomyTerms"
    | "assignComponentTaxonomyTerm"
    | "updateComponentTaxonomyTerm"
  >;
export type StoryTaxonomyGateway = TaxonomyLookupGateway &
  Pick<
    StoryblokGateway,
    "findStoryBySlug" | "getStoryTaxonomyTerms" | "setStoryTaxonomyTerms"
  >;

/** A resolved term with its path from the taxonomy root. */
export interface ResolvedTaxonomyTerm {
  term: StoryblokTaxonomyTerm;
  path: string[];
  taxonomyId: string;
}

function invalid(message: string): never {
  throw new CliError(message, 1, "INVALID_INPUT");
}

function checkSpaceId(spaceId: unknown): asserts spaceId is number {
  if (
    typeof spaceId !== "number" ||
    !Number.isSafeInteger(spaceId) ||
    spaceId <= 0
  )
    invalid("Provide a positive spaceId.");
}

/** Split `products/laptops` into segments; reject empty segments. */
export function parseTaxonomyPath(path: string): string[] {
  if (typeof path !== "string") invalid("Provide a taxonomy term path.");
  const segments = path.split("/").map((segment) => segment.trim());
  if (!segments.length || segments.some((segment) => !segment))
    invalid(
      `Invalid taxonomy term path '${path}'. Use 'taxonomy/term/...' without empty segments.`,
    );
  return segments;
}

/** Match by technical name first, then by display name. */
function matchTerm(
  candidates: StoryblokTaxonomyTerm[],
  segment: string,
  context: string,
): StoryblokTaxonomyTerm | undefined {
  for (const field of ["name", "display_name"] as const) {
    const matches = candidates.filter((term) => term[field] === segment);
    if (matches.length > 1)
      throw new CliError(
        `Multiple taxonomy terms named '${segment}' exist in ${context}.`,
        1,
        "AMBIGUOUS",
      );
    if (matches[0]) return matches[0];
  }
  return undefined;
}

async function childrenOf(
  gateway: TaxonomyLookupGateway,
  spaceId: number,
  term: StoryblokTaxonomyTerm,
): Promise<StoryblokTaxonomyTerm[]> {
  if (term.children) return term.children;
  const loaded = await gateway.getTaxonomyTerm(spaceId, term.id);
  term.children = loaded.children ?? [];
  return term.children;
}

async function findRoot(
  gateway: TaxonomyLookupGateway,
  spaceId: number,
  segment: string,
): Promise<StoryblokTaxonomyTerm | undefined> {
  const roots = await gateway.listTaxonomies(spaceId);
  return matchTerm(roots, segment, "the space");
}

/**
 * Walk a path such as `products/laptops`. Returns the deepest existing term
 * and the segments that do not exist yet.
 */
async function walkPath(
  gateway: TaxonomyLookupGateway,
  spaceId: number,
  segments: string[],
): Promise<{
  chain: StoryblokTaxonomyTerm[];
  missing: string[];
}> {
  const root = await findRoot(gateway, spaceId, segments[0]!);
  if (!root) return { chain: [], missing: segments };
  const tree = await gateway.getTaxonomyTerm(spaceId, root.id);
  const chain = [tree];
  for (let index = 1; index < segments.length; index++) {
    const parent = chain[chain.length - 1]!;
    const child = matchTerm(
      await childrenOf(gateway, spaceId, parent),
      segments[index]!,
      `'${segments.slice(0, index).join("/")}'`,
    );
    if (!child) return { chain, missing: segments.slice(index) };
    chain.push(child);
  }
  return { chain, missing: [] };
}

async function resolvePath(
  gateway: TaxonomyLookupGateway,
  spaceId: number,
  path: string,
): Promise<ResolvedTaxonomyTerm> {
  const segments = parseTaxonomyPath(path);
  const { chain, missing } = await walkPath(gateway, spaceId, segments);
  if (missing.length)
    throw new CliError(
      `Taxonomy term '${path}' was not found; '${missing[0]}' does not exist.`,
      1,
      "NOT_FOUND",
    );
  return {
    term: chain[chain.length - 1]!,
    path: chain.map((term) => term.name),
    taxonomyId: chain[0]!.id,
  };
}

export interface ListTaxonomiesInput {
  spaceId: number;
  search?: string;
}

/** List taxonomies (root terms) in a space. */
export async function listTaxonomies(
  gateway: Pick<StoryblokGateway, "listTaxonomies">,
  input: ListTaxonomiesInput,
): Promise<StoryblokTaxonomyTerm[]> {
  try {
    checkSpaceId(input?.spaceId);
    const search = input.search?.trim();
    return await gateway.listTaxonomies(
      input.spaceId,
      search ? { search } : {},
    );
  } catch (error) {
    throw toUnblokError(error);
  }
}

export interface GetTaxonomyInput {
  spaceId: number;
  /** A numeric term ID, or a path such as `products` or `products/laptops`. */
  reference: string;
}

/** Retrieve a taxonomy or nested term, including its children. */
export async function getTaxonomy(
  gateway: TaxonomyLookupGateway,
  input: GetTaxonomyInput,
): Promise<StoryblokTaxonomyTerm> {
  try {
    checkSpaceId(input?.spaceId);
    if (typeof input.reference !== "string" || !input.reference.trim())
      invalid("Provide a taxonomy term ID or path.");
    const reference = input.reference.trim();
    if (/^\d+$/.test(reference))
      return await gateway.getTaxonomyTerm(input.spaceId, reference);
    const resolved = await resolvePath(gateway, input.spaceId, reference);
    if (resolved.term.children) return resolved.term;
    return await gateway.getTaxonomyTerm(input.spaceId, resolved.term.id);
  } catch (error) {
    throw toUnblokError(error);
  }
}

export interface EnsureTaxonomyTermInput {
  spaceId: number;
  /** Path of display or technical names, e.g. `Products/Laptops/Gaming`. */
  path: string;
  /** Description for the last segment when it is created. */
  description?: string;
  /** Report what would be created without writing. */
  dryRun?: boolean;
}

export interface EnsureTaxonomyTermResult {
  status: "created" | "unchanged" | "change";
  path: string[];
  existing: StoryblokTaxonomyTerm[];
  created: StoryblokTaxonomyTerm[];
  missing: string[];
  term?: StoryblokTaxonomyTerm;
}

/**
 * Ensure every term in a path exists, creating missing levels in order.
 * Missing segments are created with the segment as display name; Storyblok
 * generates the technical name. Existing terms are never modified.
 */
export async function ensureTaxonomyTerm(
  gateway: EnsureTaxonomyTermGateway,
  input: EnsureTaxonomyTermInput,
): Promise<EnsureTaxonomyTermResult> {
  try {
    checkSpaceId(input?.spaceId);
    const segments = parseTaxonomyPath(input.path);
    if (
      input.description !== undefined &&
      (typeof input.description !== "string" || !input.description.trim())
    )
      invalid("Provide a non-empty description or omit it.");
    const { chain, missing } = await walkPath(gateway, input.spaceId, segments);
    const strip = ({ children: _children, ...term }: StoryblokTaxonomyTerm) =>
      term;
    const existing = chain.map(strip);
    if (!missing.length)
      return {
        status: "unchanged",
        path: segments,
        existing,
        created: [],
        missing: [],
        term: existing[existing.length - 1],
      };
    if (input.dryRun)
      return {
        status: "change",
        path: segments,
        existing,
        created: [],
        missing,
      };
    const created: StoryblokTaxonomyTerm[] = [];
    let parentId = chain[chain.length - 1]?.id;
    for (const [index, segment] of missing.entries()) {
      const last = index === missing.length - 1;
      const term = await gateway.createTaxonomyTerm(input.spaceId, {
        display_name: segment,
        ...(parentId === undefined ? {} : { parent_id: parentId }),
        ...(last && input.description
          ? { description: input.description.trim() }
          : {}),
      });
      if ((term.parent_id ?? undefined) !== parentId)
        throw new CliError(
          `Storyblok created '${segment}' under an unexpected parent.`,
          1,
          "CONFLICT",
        );
      created.push(strip(term));
      parentId = term.id;
    }
    return {
      status: "created",
      path: segments,
      existing,
      created,
      missing: [],
      term: created[created.length - 1],
    };
  } catch (error) {
    throw toUnblokError(error);
  }
}

export interface AssignComponentTaxonomyInput {
  spaceId: number;
  /** Technical name of a content type block. */
  component: string;
  /** Term ID or path; a root path assigns the whole taxonomy. */
  term: string;
  required?: boolean;
  /** Maximum terms per story; `null` clears the limit. */
  maxTerms?: number | null;
  validationScope?: "taxonomy" | "any_term";
  dryRun?: boolean;
}

export interface AssignComponentTaxonomyResult {
  status: "created" | "updated" | "unchanged" | "change";
  component: { id: number; name: string };
  termId: string;
  changes: TaxonomyAssignmentSettings;
  assignment?: StoryblokTaxonomyAssignment;
}

/**
 * Assign a taxonomy or term to a content type, or reconcile the settings of
 * an existing assignment. Only the settings provided are compared and sent.
 */
export async function assignComponentTaxonomy(
  gateway: ComponentTaxonomyGateway,
  input: AssignComponentTaxonomyInput,
): Promise<AssignComponentTaxonomyResult> {
  try {
    checkSpaceId(input?.spaceId);
    if (typeof input.component !== "string" || !input.component.trim())
      invalid("Provide a content type name.");
    if (typeof input.term !== "string" || !input.term.trim())
      invalid("Provide a taxonomy term ID or path.");
    if (input.required !== undefined && typeof input.required !== "boolean")
      invalid("'required' must be a boolean.");
    if (
      input.maxTerms !== undefined &&
      input.maxTerms !== null &&
      (!Number.isSafeInteger(input.maxTerms) || input.maxTerms < 1)
    )
      invalid("'maxTerms' must be a positive integer or null.");
    if (
      input.validationScope !== undefined &&
      input.validationScope !== "taxonomy" &&
      input.validationScope !== "any_term"
    )
      invalid("'validationScope' must be 'taxonomy' or 'any_term'.");
    const name = input.component.trim();
    const components = (
      await gateway.listComponents(input.spaceId, { search: name })
    ).filter((component) => component.name === name);
    if (!components.length)
      throw new CliError(`Component '${name}' was not found.`, 1, "NOT_FOUND");
    if (components.length > 1)
      throw new CliError(`Component '${name}' is ambiguous.`, 1, "AMBIGUOUS");
    const component = components[0]!;
    if (!component.is_root)
      invalid(
        `Component '${name}' is not a content type; taxonomies can only be assigned to content types.`,
      );
    const reference = input.term.trim();
    const termId = /^\d+$/.test(reference)
      ? reference
      : (await resolvePath(gateway, input.spaceId, reference)).term.id;
    const settings: TaxonomyAssignmentSettings = {
      ...(input.required === undefined ? {} : { required: input.required }),
      ...(input.maxTerms === undefined ? {} : { max_terms: input.maxTerms }),
      ...(input.validationScope === undefined
        ? {}
        : { validation_scope: input.validationScope }),
    };
    const current = (
      await gateway.listComponentTaxonomyTerms(input.spaceId, component.id)
    ).find((assignment) => assignment.id === termId);
    const summary = { id: component.id, name: component.name };
    if (!current) {
      if (input.dryRun)
        return {
          status: "change",
          component: summary,
          termId,
          changes: settings,
        };
      const assignment = await gateway.assignComponentTaxonomyTerm(
        input.spaceId,
        component.id,
        termId,
        settings,
      );
      return {
        status: "created",
        component: summary,
        termId,
        changes: settings,
        assignment,
      };
    }
    const changes: TaxonomyAssignmentSettings = {};
    if (
      settings.required !== undefined &&
      settings.required !== current.required
    )
      changes.required = settings.required;
    if (
      settings.max_terms !== undefined &&
      settings.max_terms !== current.max_terms
    )
      changes.max_terms = settings.max_terms;
    if (
      settings.validation_scope !== undefined &&
      settings.validation_scope !== current.validation_scope
    )
      changes.validation_scope = settings.validation_scope;
    if (!Object.keys(changes).length)
      return {
        status: "unchanged",
        component: summary,
        termId,
        changes,
        assignment: current,
      };
    if (input.dryRun)
      return {
        status: "change",
        component: summary,
        termId,
        changes,
        assignment: current,
      };
    const assignment = await gateway.updateComponentTaxonomyTerm(
      input.spaceId,
      component.id,
      termId,
      changes,
    );
    return {
      status: "updated",
      component: summary,
      termId,
      changes,
      assignment,
    };
  } catch (error) {
    throw toUnblokError(error);
  }
}

export type StoryTaxonomyMode = "set" | "add" | "remove";

export interface UpdateStoryTaxonomyInput {
  spaceId: number;
  /** Exact full slug of the story. */
  slug: string;
  /** Term IDs or paths. */
  terms: string[];
  /**
   * `set` replaces the selection, `add` keeps current terms, `remove` drops
   * the listed terms. Storyblok's endpoint always replaces the selection, so
   * `add` and `remove` read the current terms first.
   */
  mode: StoryTaxonomyMode;
  dryRun?: boolean;
}

export interface UpdateStoryTaxonomyResult {
  status: "updated" | "unchanged" | "change";
  storyId: number;
  slug: string;
  before: StoryblokAssignedTaxonomyTerm[];
  /** Term IDs after the change. */
  termIds: string[];
  added: string[];
  removed: string[];
  after?: StoryblokAssignedTaxonomyTerm[];
}

/** Set, add, or remove the taxonomy terms selected on a story. */
export async function updateStoryTaxonomyTerms(
  gateway: StoryTaxonomyGateway,
  input: UpdateStoryTaxonomyInput,
): Promise<UpdateStoryTaxonomyResult> {
  try {
    checkSpaceId(input?.spaceId);
    if (input.mode !== "set" && input.mode !== "add" && input.mode !== "remove")
      invalid("'mode' must be 'set', 'add', or 'remove'.");
    if (typeof input.slug !== "string" || !input.slug.trim())
      invalid("Provide the story's full slug.");
    if (!Array.isArray(input.terms))
      invalid("Provide taxonomy terms as an array.");
    if (input.mode !== "set" && !input.terms.length)
      invalid(`Provide at least one taxonomy term to ${input.mode}.`);
    const slug = input.slug.trim();
    const story = await gateway.findStoryBySlug(input.spaceId, slug);
    if (!story)
      throw new CliError(`Story '${slug}' was not found.`, 1, "NOT_FOUND");
    const ids: string[] = [];
    for (const reference of input.terms) {
      if (typeof reference !== "string" || !reference.trim())
        invalid("Taxonomy terms must be non-empty IDs or paths.");
      const value = reference.trim();
      ids.push(
        /^\d+$/.test(value)
          ? value
          : (await resolvePath(gateway, input.spaceId, value)).term.id,
      );
    }
    const requested = [...new Set(ids)];
    const before = await gateway.getStoryTaxonomyTerms(input.spaceId, story.id);
    const current = before.map((term) => term.id);
    const termIds =
      input.mode === "set"
        ? requested
        : input.mode === "add"
          ? [...current, ...requested.filter((id) => !current.includes(id))]
          : current.filter((id) => !requested.includes(id));
    const added = termIds.filter((id) => !current.includes(id));
    const removed = current.filter((id) => !termIds.includes(id));
    const base = {
      storyId: story.id,
      slug,
      before,
      termIds,
      added,
      removed,
    };
    if (!added.length && !removed.length)
      return { status: "unchanged", ...base };
    if (input.dryRun) return { status: "change", ...base };
    const after = await gateway.setStoryTaxonomyTerms(
      input.spaceId,
      story.id,
      termIds,
    );
    return { status: "updated", ...base, after };
  } catch (error) {
    throw toUnblokError(error);
  }
}
