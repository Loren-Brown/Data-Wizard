# Messy Employee Dataset

A small, deliberately messy table of fictional employee records, made for practising data cleaning. Data Wizard loads it into the `employee` schema of the `demo-warehouse` database (see [scripts/dev/databases](../../scripts/dev/databases/README.md)). The mess is kept on purpose, so the app has real data-quality problems to find.

## Source and license

- **Original source:** [Messy Employee Dataset](https://www.kaggle.com/datasets/desolution01/messy-employee-dataset) on Kaggle
- **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/). Full text: [LICENSE.md](LICENSE.md)

The file is kept as downloaded, so it can be compared with the original.

## Files

| File | Rows | Columns |
|---|---|---|
| `Messy_Employee_dataset.csv` | 1,020 | `Employee_ID`, `First_Name`, `Last_Name`, `Age`, `Department_Region`, `Status`, `Join_Date`, `Salary`, `Email`, `Phone`, `Performance_Score`, `Remote_Work` |

Known problems in the data:
- `Age` is blank in 211 rows.
- `Salary` is `N/A` in 24 rows.
- `Department_Region` holds two values in one field, e.g. `DevOps-California`.
- `Join_Date` is written as `M/D/YYYY`, e.g. `4/2/2021`.
- `Phone` holds negative numbers, e.g. `-1651623197`.
- `Remote_Work` is `TRUE` or `FALSE` as text.
