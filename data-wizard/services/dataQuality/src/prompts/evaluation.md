Evaluate the data quality of table "{{schema}}"."{{table}}".

Table columns (context; some checks need other columns, such as a currency column):
{{tableColumns}}

Check only these columns: {{checkColumns}}

{{sample}}

Steps:
1. Run query 1 and query 2 together, in one turn, with getData (call both tools at once).
2. Only if the sample and those results can't decide a check, run at most one more getData query (for example, a count of values failing a pattern).
3. Answer. Do not call getTableSchema: the schema is above.

Query 1 (rows, nulls, blanks, distinct values per column):
{{aggregateQuery}}

Query 2 (most common values per column, with counts):
{{topValuesQuery}}

Checks. First decide what kind of data each column holds, then apply a check only when it fits (the email check only applies to an email column). Missing-value checks apply only to columns that are likely required; report only the highest missing-value level. Report issues by these ids only:
{{checks}}

Reply with JSON only. Put columns with issues in "columns" and every other checked column in "clean". Attributes are name/value pairs; each value is JSON text (rates as fractions, at most 3 example values). Example:
{{exampleReply}}
