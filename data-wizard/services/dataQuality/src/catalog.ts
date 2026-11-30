/**
 * The catalog of detectable issues (the SPEC's "pre-defined list"). The agent
 * reports issues only by `issueId` plus attributes; names, descriptions, and
 * weights always come from here, so the model can't invent issues or weights.
 */

/** One detectable issue. */
export interface CatalogEntry {
  /** Stable id, stored as column_data_quality.issue_id. */
  issueId: string;
  /** Short name (problem_name). */
  name: string;
  /** What is wrong and why it matters (problem_description). */
  description: string;
  /** How much it adds to the column's 0–5 status. */
  weight: number;
  /** The SPEC check it answers, shown to the agent. */
  check: string;
  /** Attributes the agent should return. */
  attributes: readonly string[];
}

/** Every detectable issue, grouped by SPEC check. */
export const CATALOG: readonly CatalogEntry[] = [
  {
    issueId: "status_high_cardinality",
    name: "Too many states",
    description: "A status or state column has excessive cardinality, so it can't be grouped or filtered reliably.",
    weight: 1.0,
    check: "Status/state column: does it have excessive cardinality?",
    attributes: ["distinct", "rows"],
  },
  {
    issueId: "status_synonymous_values",
    name: "Duplicate states",
    description: "Several distinct values seem to mean the same state (for example Active, active, ACTIVE).",
    weight: 1.5,
    check: "Status/state column: do multiple unique states seem to mean the same thing?",
    attributes: ["groups"],
  },
  {
    issueId: "status_nonstandard",
    name: "Non-standard states",
    description: "The states are not industry standard and could be swapped for standard ones.",
    weight: 0.5,
    check: "Status/state column: are the states industry standard, and could they be swapped for standard states?",
    attributes: ["suggested", "mapping"],
  },
  {
    issueId: "email_invalid_format",
    name: "Invalid emails",
    description: "Some entries do not pass the standard email format check.",
    weight: 1.5,
    check: "Email column: do the entries pass the standard email regex?",
    attributes: ["invalidCount", "invalidRate", "examples"],
  },
  {
    issueId: "missing_values_minor",
    name: "Missing values (over 0.01%)",
    description: "A column that looks required has missing or empty entries above 0.01%.",
    weight: 0.5,
    check: "Likely required field: is the missing or empty rate above 0.01%?",
    attributes: ["missingCount", "missingRate"],
  },
  {
    issueId: "missing_values_moderate",
    name: "Missing values (over 0.1%)",
    description: "A column that looks required has missing or empty entries above 0.1%.",
    weight: 1.0,
    check: "Likely required field: is the missing or empty rate above 0.1%?",
    attributes: ["missingCount", "missingRate"],
  },
  {
    issueId: "missing_values_severe",
    name: "Missing values (over 1%)",
    description: "A column that looks required has missing or empty entries above 1%.",
    weight: 2.0,
    check: "Likely required field: is the missing or empty rate above 1%?",
    attributes: ["missingCount", "missingRate"],
  },
  {
    issueId: "should_split",
    name: "Should be split",
    description: "The column combines several values that belong in separate columns.",
    weight: 1.0,
    check: "Should the column be split into multiple columns?",
    attributes: ["separator", "suggestedColumns"],
  },
  {
    issueId: "date_nonstandard_format",
    name: "Non-standard date format",
    description: "Dates are not in an internationally standardized format such as ISO 8601.",
    weight: 1.0,
    check: "Date column: does it use an internationally standardized date format?",
    attributes: ["observedFormat", "suggested"],
  },
  {
    issueId: "date_missing_timezone",
    name: "Missing time zone",
    description: "Timestamps have no time-zone offset, so the moment they describe is ambiguous.",
    weight: 0.5,
    check: "Date column: does it need time-zone offset data?",
    attributes: ["type"],
  },
  {
    issueId: "money_not_two_decimals",
    name: "Money not 2 decimal places",
    description: "Currency amounts are not stored as numbers with 2 decimal places.",
    weight: 1.0,
    check: "Money column: does it use 2 decimal places for currency?",
    attributes: ["maxDecimals", "examples"],
  },
  {
    issueId: "money_missing_currency",
    name: "No currency column",
    description: "Amounts have no matching currency column, so their currency is unknown.",
    weight: 0.5,
    check: "Money column: does a currency type column exist?",
    attributes: [],
  },
  {
    issueId: "boolean_as_text",
    name: "Boolean stored as text",
    description: "True/false values are stored as strings instead of a boolean type.",
    weight: 1.0,
    check: "Boolean column: does the schema use a string instead of a bool type?",
    attributes: ["values"],
  },
  {
    issueId: "phone_nonstandard_format",
    name: "Non-standard phone numbers",
    description: "Phone numbers are not in an internationally standardized format such as E.164.",
    weight: 1.0,
    check: "Phone number column: does it use an internationally standardized phone number format?",
    attributes: ["examples", "suggested"],
  },
  {
    issueId: "should_be_own_table",
    name: "Should be its own table",
    description: "The column holds lists of values (like tags) that belong in their own table.",
    weight: 1.5,
    check: "Does this column represent data that should be in its own table, like tags?",
    attributes: ["separator", "examples"],
  },
];

/** Catalog entries by id. */
export const CATALOG_BY_ID: ReadonlyMap<string, CatalogEntry> = new Map(CATALOG.map((entry) => [entry.issueId, entry]));

/** The missing-value tiers, lowest to highest; only the highest reported is kept. */
export const MISSING_VALUE_TIERS = ["missing_values_minor", "missing_values_moderate", "missing_values_severe"] as const;

/** Highest possible column status. */
export const MAX_STATUS = 5;
