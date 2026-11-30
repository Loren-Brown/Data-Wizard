SELECT v.col AS "column",
  count(*) AS "rows",
  count(*) FILTER (WHERE v.val IS NULL) AS "nulls",
  count(*) FILTER (WHERE btrim(v.val) = '') AS "blanks",
  count(DISTINCT v.val) AS "distinct"
FROM {{table}} AS t
  CROSS JOIN LATERAL (VALUES
    {{values}}
  ) AS v(col, val)
GROUP BY v.col
