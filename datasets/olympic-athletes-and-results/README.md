# 120 Years of Olympic History: Athletes and Results

Results for athletes at the modern Olympic Games, from Athens 1896 to Rio 2016. Data Wizard loads it into the `olympic` schema of the `demo-warehouse` database (see [scripts/dev/databases](../../scripts/dev/databases/README.md)).

## Source and license

- **Original source:** [120 years of Olympic history: athletes and results](https://www.kaggle.com/datasets/heesoo37/120-years-of-olympic-history-athletes-and-results) on Kaggle
- **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/). Full text: [LICENSE.md](LICENSE.md)

The files are kept as downloaded, so they can be compared with the original.

## Files

| File | Rows | Columns |
|---|---|---|
| `athlete_events.csv` | 271,116 | `ID`, `Name`, `Sex`, `Age`, `Height`, `Weight`, `Team`, `NOC`, `Games`, `Year`, `Season`, `City`, `Sport`, `Event`, `Medal` |
| `noc_regions.csv` | 230 | `NOC`, `region`, `notes` |

- `athlete_events.csv` has one row per athlete per event. `NOC` joins to `noc_regions.csv`.
- Missing values are written as `NA`. The load script reads them as `NULL`.
- `noc_regions.csv` uses bare carriage-return (`\r`) line endings. Postgres `COPY` accepts them.
