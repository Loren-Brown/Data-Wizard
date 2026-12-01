/**
 * Prompt and reply limits that aren't environment settings. The environment
 * settings (timeout, fix attempts, sample size, SQL length) are in `.env.example`.
 */

/** Most tables one fix may return. */
export const MAX_TABLES_PER_FIX = 10;

/** Longest summary shown to the user. */
export const MAX_SUMMARY_CHARS = 500;

/** Longest base table name: Postgres names are 63 bytes, and `_virtual` is added. */
export const MAX_BASE_NAME_CHARS = 55;

/** Longest issue evidence (attributes JSON) shown in the prompt. */
export const MAX_EVIDENCE_CHARS = 300;
