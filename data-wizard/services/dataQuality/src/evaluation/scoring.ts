/**
 * Turns the agent's findings into catalog issues and a 0–5 status. Pure
 * functions: no I/O.
 */
import { CATALOG_BY_ID } from "../prompts/catalog.ts";
import type { NewIssue } from "../types.ts";

/**
 * The missing-value tiers, lowest to highest; only the highest reported is
 * kept. These ids must exist in `prompts/catalog.yaml` (a unit test checks).
 */
export const MISSING_VALUE_TIERS = ["missing_values_minor", "missing_values_moderate", "missing_values_severe"] as const;

/** Highest possible column status. */
export const MAX_STATUS = 5;

/** One issue the agent reported for a column. */
export interface Finding {
  issueId: string;
  attributes: Record<string, unknown>;
}

/** Result of {@link toIssues}. */
export interface ScoredFindings {
  issues: NewIssue[];
  /** Ids the agent reported that are not in the catalog (dropped). */
  unknownIds: string[];
}

/**
 * Rounds to one decimal place.
 * @param value - Number to round.
 */
function oneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Maps findings to catalog issues: drops unknown ids and duplicates, keeps
 * only the highest missing-value tier, and takes names, descriptions, and
 * weights from the catalog.
 * @param findings - The agent's findings for one column.
 */
export function toIssues(findings: readonly Finding[]): ScoredFindings {
  const unknownIds: string[] = [];
  const byId = new Map<string, Finding>();
  for (const finding of findings) {
    if (!CATALOG_BY_ID.has(finding.issueId)) unknownIds.push(finding.issueId);
    else if (!byId.has(finding.issueId)) byId.set(finding.issueId, finding);
  }

  // The missing-value tiers are exclusive: keep only the highest one reported.
  const highestTier = [...MISSING_VALUE_TIERS].reverse().find((tier) => byId.has(tier));
  for (const tier of MISSING_VALUE_TIERS) if (tier !== highestTier) byId.delete(tier);

  const issues = [...byId.values()].flatMap((finding): NewIssue[] => {
    const entry = CATALOG_BY_ID.get(finding.issueId);
    if (!entry) return [];
    return [
      {
        issueId: entry.issueId,
        name: entry.name,
        description: entry.description,
        weight: entry.weight,
        attributes: finding.attributes,
      },
    ];
  });
  return { issues, unknownIds };
}

/**
 * A column's status: the sum of its active issue weights, capped at 5.
 * @param issues - Issues with weights and (optionally) statuses; non-active ones don't count.
 */
export function statusOf(issues: readonly { weight: number; status?: string }[]): number {
  const total = issues
    .filter((issue) => issue.status === undefined || issue.status === "active")
    .reduce((sum, issue) => sum + issue.weight, 0);
  return oneDecimal(Math.min(MAX_STATUS, total));
}
