-- 20: demo-warehouse schemas and tables, one per example CSV.
-- Columns are the CSV headers in snake_case, in CSV order. Clean columns get
-- real types; messy columns stay text exactly as in the source, so the app has
-- real data-quality problems to find. See scripts/dev/databases/README.md.

\connect "demo-warehouse"

CREATE SCHEMA employee;
CREATE SCHEMA olympic;
CREATE SCHEMA movie;

-- messy-employee/Messy_Employee_dataset.csv
CREATE TABLE employee.messy_employee_dataset (
  employee_id       text,
  first_name        text,
  last_name         text,
  age               integer,  -- blank in some rows -> NULL
  department_region text,     -- department and region combined, e.g. "DevOps-California"
  status            text,
  join_date         text,     -- M/D/YYYY, kept as written
  salary            text,     -- contains 'N/A'
  email             text,
  phone             text,     -- negative numbers, kept as written
  performance_score text,
  remote_work       text      -- 'TRUE' / 'FALSE'
);

-- olympic-athletes-and-results/athlete_events.csv ('NA' = NULL)
CREATE TABLE olympic.athlete_events (
  id     integer,  -- athlete id; repeats once per event entered
  name   text,
  sex    text,
  age    integer,
  height integer,
  weight numeric,
  team   text,
  noc    text,
  games  text,
  year   integer,
  season text,
  city   text,
  sport  text,
  event  text,
  medal  text
);

-- olympic-athletes-and-results/noc_regions.csv ('NA' = NULL)
CREATE TABLE olympic.noc_regions (
  noc    text PRIMARY KEY,
  region text,
  notes  text
);

-- movies/movies.csv
CREATE TABLE movie.movies (
  movie_id integer PRIMARY KEY,
  title    text,
  genres   text  -- pipe-separated, e.g. "Comedy|Romance"
);

-- movies/ratings.csv
CREATE TABLE movie.ratings (
  user_id     integer,
  movie_id    integer,
  rating      numeric,
  "timestamp" bigint  -- Unix seconds
);

-- movies/tags.csv
CREATE TABLE movie.tags (
  user_id     integer,
  movie_id    integer,
  tag         text,
  "timestamp" bigint  -- Unix seconds
);

-- movies/links.csv
CREATE TABLE movie.links (
  movie_id integer PRIMARY KEY,
  imdb_id  text,     -- text to keep leading zeros, e.g. '0114709'
  tmdb_id  integer
);
