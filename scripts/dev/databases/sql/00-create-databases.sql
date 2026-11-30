-- 00: Create the two databases.
-- Run by the postgres image's entrypoint (psql, ON_ERROR_STOP) on first start,
-- connected to the default "postgres" database. Hyphenated names need quotes.

CREATE DATABASE "data-wizard";
CREATE DATABASE "demo-warehouse";
