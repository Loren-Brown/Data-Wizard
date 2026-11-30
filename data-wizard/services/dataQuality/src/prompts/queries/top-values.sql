SELECT ranked.col AS "column",
  json_agg(json_build_object('value', ranked.val, 'count', ranked.n) ORDER BY ranked.n DESC) AS "top"
FROM (
  SELECT v.col, left(v.val, {{valueChars}}) AS val, count(*) AS n,
    row_number() OVER (PARTITION BY v.col ORDER BY count(*) DESC, v.val) AS rank
  FROM {{table}} AS t
    CROSS JOIN LATERAL (VALUES
      {{values}}
    ) AS v(col, val)
  WHERE v.val IS NOT NULL
  GROUP BY v.col, v.val
) AS ranked
WHERE rank <= {{topValues}}
GROUP BY ranked.col
