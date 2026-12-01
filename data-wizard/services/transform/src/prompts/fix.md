Fix data quality issues in {{targetDescription}} of a Postgres warehouse by writing virtual tables: read-only SELECT queries over the original tables. Nothing is ever written to the warehouse.

Issues to fix (from the data quality service):
{{issues}}

Table "{{schema}}"."{{table}}" (original columns):
{{tableColumns}}

{{current}}

{{sample}}

Other tables you may read with source():
{{otherTables}}

Virtual tables you may read with ref():
{{virtualTables}}

How to write a virtual table:
1. Write one SELECT, without a semicolon. Never INSERT, UPDATE, DELETE, CREATE, or call functions that don't exist.
2. Read original tables only as {{ source('schema', 'table') }} and virtual tables only as {{ ref('schema', 'table') }}, never by their real names.
3. Instead of creating functions, call these macros. Each argument is a SQL expression in quotes, for example {{ text_to_boolean('t.remote_work') }}:
{{macros}}
4. Return "{{schema}}"."{{table}}" with mode "replace". Keep every original column with the same name, in the same order, unless an issue says to change or split it.
5. To move data into its own table (for example a list of tags), add a table with mode "new", a new lower_snake_case name that isn't an existing table, and a key column to join it back.
6. Casts must never fail on the data: use the macros, or CASE WHEN <pattern> THEN <cast> END.
7. Put each table's primary key columns in "primaryKey" ([] when it has none).
8. Test your SQL with getData first, using real quoted names (for example "{{schema}}"."{{table}}") instead of the placeholders. Keep testing to a few short queries.
9. "summary": one or two plain sentences for a non-technical user saying what changed. No SQL.

Reply with JSON only, in exactly this format:
{{exampleReply}}
