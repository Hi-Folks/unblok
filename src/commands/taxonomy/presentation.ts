import { formatColumns } from "../../cli/columns.ts";
import type { StoryblokTaxonomyTerm } from "../../storyblok/gateway.ts";

export function formatTaxonomyList(
  taxonomies: StoryblokTaxonomyTerm[],
  width?: number,
): string {
  return formatColumns(
    ["DISPLAY NAME", "NAME", "TERMS", "ID"],
    taxonomies.map((taxonomy) => [
      taxonomy.display_name,
      taxonomy.name,
      taxonomy.terms_count === undefined ? "—" : String(taxonomy.terms_count),
      taxonomy.id,
    ]),
    width,
    { wrapColumn: 0 },
  );
}

/** Render a term and its descendants as an indented tree. */
export function formatTaxonomyTree(term: StoryblokTaxonomyTerm): string {
  const lines: string[] = [];
  const label = (item: StoryblokTaxonomyTerm) =>
    `${item.display_name} (${item.name}, ID ${item.id})`;
  const walk = (items: StoryblokTaxonomyTerm[], prefix: string) => {
    items.forEach((item, index) => {
      const last = index === items.length - 1;
      lines.push(`${prefix}${last ? "└─ " : "├─ "}${label(item)}`);
      walk(item.children ?? [], `${prefix}${last ? "   " : "│  "}`);
    });
  };
  lines.push(label(term));
  if (term.description) lines.push(term.description);
  walk(term.children ?? [], "");
  if (!term.children?.length) lines.push("No nested terms.");
  return lines.join("\n");
}
