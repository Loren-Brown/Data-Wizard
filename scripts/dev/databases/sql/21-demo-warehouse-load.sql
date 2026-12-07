-- 21: Load the example CSVs into demo-warehouse.
-- setup.sh (and compose.yaml) mount the repo's datasets/ folder read-only at /datasets.
-- Server-side COPY: an unquoted empty field becomes NULL by default.

\connect "demo-warehouse"

COPY employee.messy_employee_dataset
  FROM '/datasets/messy-employee/Messy_Employee_dataset.csv' WITH (FORMAT csv, HEADER true);

-- The Olympic files use NA for missing values.
COPY olympic.athlete_events
  FROM '/datasets/olympic-athletes-and-results/athlete_events.csv'
  WITH (FORMAT csv, HEADER true, NULL 'NA');

-- noc_regions.csv has bare carriage-return line endings; COPY accepts them.
COPY olympic.noc_regions
  FROM '/datasets/olympic-athletes-and-results/noc_regions.csv'
  WITH (FORMAT csv, HEADER true, NULL 'NA');
-- With NULL 'NA', empty notes load as ''; make them NULL like every other table.
UPDATE olympic.noc_regions SET notes = NULL WHERE notes = '';

COPY movie.movies  FROM '/datasets/movies/movies.csv'  WITH (FORMAT csv, HEADER true);
COPY movie.ratings FROM '/datasets/movies/ratings.csv' WITH (FORMAT csv, HEADER true);
COPY movie.tags    FROM '/datasets/movies/tags.csv'    WITH (FORMAT csv, HEADER true);
COPY movie.links   FROM '/datasets/movies/links.csv'   WITH (FORMAT csv, HEADER true);

ANALYZE;
