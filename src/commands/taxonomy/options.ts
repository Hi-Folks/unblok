import { CliError } from "../../errors.ts";

export interface ParsedTaxonomyOptions {
  values: Record<string, string>;
  lists: Record<string, string[]>;
  flags: Set<string>;
}

/** Parse `--key value`, `--key=value`, repeatable options, and boolean flags. */
export function parseTaxonomyOptions(
  args: string[],
  spec: { values?: string[]; lists?: string[]; flags?: string[] },
): ParsedTaxonomyOptions {
  const values: Record<string, string> = {};
  const lists: Record<string, string[]> = {};
  const flags = new Set<string>();
  const valueKeys = new Set(["--space-id", ...(spec.values ?? [])]);
  const listKeys = new Set(spec.lists ?? []);
  const flagKeys = new Set(spec.flags ?? []);
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (flagKeys.has(arg)) {
      flags.add(arg);
      continue;
    }
    const equal = arg.indexOf("=");
    const key = equal < 0 ? arg : arg.slice(0, equal);
    if (!valueKeys.has(key) && !listKeys.has(key))
      throw new CliError(`Unknown argument '${arg}'.`, 2);
    const value = equal < 0 ? args[++index] : arg.slice(equal + 1);
    if (!value?.trim() || value.startsWith("--"))
      throw new CliError(`Option '${key}' requires a value.`, 2);
    if (listKeys.has(key)) (lists[key] ??= []).push(value.trim());
    else {
      if (values[key] !== undefined)
        throw new CliError(`Option '${key}' can only be provided once.`, 2);
      values[key] = value.trim();
    }
  }
  return { values, lists, flags };
}

/** Writes need either --yes or --dry-run, never both. */
export function requireConfirmation(
  flags: Set<string>,
  action: string,
): { dryRun: boolean } {
  const yes = flags.has("--yes");
  const dryRun = flags.has("--dry-run");
  if (yes && dryRun)
    throw new CliError("Use either '--yes' or '--dry-run', not both.", 2);
  if (!yes && !dryRun)
    throw new CliError(
      `Refusing to ${action} without '--yes'. Use '--dry-run' to preview.`,
      2,
    );
  return { dryRun };
}

export function isHelp(args: string[]): boolean {
  return args.includes("--help") || args.includes("-h");
}
