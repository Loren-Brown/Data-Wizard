/** Tests for the issue catalog and scoring (data quality plan cases 1–5). */
import { describe, expect, test } from "bun:test";
import { CATALOG, CATALOG_BY_ID } from "../../../src/prompts/catalog.ts";
import { statusOf, toIssues } from "../../../src/evaluation/scoring.ts";

describe("catalog", () => {
  test("1. ids are unique; every entry has a name, description, check, and a weight from 0 to 5", () => {
    expect(new Set(CATALOG.map((entry) => entry.issueId)).size).toBe(CATALOG.length);
    for (const entry of CATALOG) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.description.length).toBeGreaterThan(0);
      expect(entry.check.length).toBeGreaterThan(0);
      expect(entry.weight).toBeGreaterThanOrEqual(0);
      expect(entry.weight).toBeLessThanOrEqual(5);
    }
  });

  test("1. every SPEC check is covered", () => {
    for (const id of [
      "status_high_cardinality", "status_synonymous_values", "status_nonstandard", "email_invalid_format",
      "missing_values_minor", "missing_values_moderate", "missing_values_severe", "should_split",
      "date_nonstandard_format", "date_missing_timezone", "money_not_two_decimals", "money_missing_currency",
      "boolean_as_text", "phone_nonstandard_format", "should_be_own_table",
    ]) {
      expect(CATALOG_BY_ID.has(id)).toBe(true);
    }
  });
});

describe("scoring", () => {
  test("2. status is the sum of active weights, capped at 5 and rounded to one decimal", () => {
    expect(statusOf([])).toBe(0);
    expect(statusOf([{ weight: 1.5 }, { weight: 0.5 }])).toBe(2);
    expect(statusOf([{ weight: 2 }, { weight: 2 }, { weight: 1.5 }, { weight: 1 }])).toBe(5);
    expect(statusOf([{ weight: 0.1 }, { weight: 0.2 }])).toBe(0.3);
  });

  test("2. only active issues count", () => {
    expect(statusOf([
      { weight: 2, status: "active" },
      { weight: 2, status: "stale" },
      { weight: 1, status: "hidden" },
      { weight: 1, status: "resolved" },
    ])).toBe(2);
  });

  test("4. missing-value tiers are exclusive: only the highest is kept", () => {
    const { issues } = toIssues([
      { issueId: "missing_values_minor", attributes: {} },
      { issueId: "missing_values_severe", attributes: { missingRate: 0.03 } },
      { issueId: "missing_values_moderate", attributes: {} },
    ]);
    expect(issues.map((issue) => issue.issueId)).toEqual(["missing_values_severe"]);
  });

  test("5. names, descriptions, and weights come from the catalog; attributes from the finding", () => {
    const { issues } = toIssues([{ issueId: "boolean_as_text", attributes: { values: ["TRUE", "FALSE"] } }]);
    const entry = CATALOG_BY_ID.get("boolean_as_text");
    expect(issues).toEqual([
      {
        issueId: "boolean_as_text",
        name: entry?.name ?? "",
        description: entry?.description ?? "",
        weight: entry?.weight ?? -1,
        attributes: { values: ["TRUE", "FALSE"] },
      },
    ]);
  });

  test("5. unknown ids are dropped and reported; duplicates are kept once", () => {
    const result = toIssues([
      { issueId: "made_up_issue", attributes: {} },
      { issueId: "should_split", attributes: { separator: "-" } },
      { issueId: "should_split", attributes: { separator: "," } },
    ]);
    expect(result.unknownIds).toEqual(["made_up_issue"]);
    expect(result.issues.map((issue) => [issue.issueId, issue.attributes])).toEqual([["should_split", { separator: "-" }]]);
  });
});
