# MovieLens Latest Small (ml-latest-small)

Movie ratings and free-text tags from [MovieLens](https://movielens.org), a movie recommendation service run by the GroupLens Research group at the University of Minnesota. The data comes from 610 users rating 9,742 movies between 1996 and 2018. Data Wizard loads it into the `movie` schema of the `demo-warehouse` database (see [scripts/dev/databases](../../scripts/dev/databases/README.md)).

## Source

- **Download:** <https://files.grouplens.org/datasets/movielens/ml-latest-small.zip>
- **Original README, with the license:** <https://files.grouplens.org/datasets/movielens/ml-latest-small-README.html>. A copy ships with the data as [README.txt](README.txt).

The CSV files are kept as downloaded.

## License

The data is **not** under an open or public-domain license. GroupLens publishes it under its own **research-use license**. In short:

| Condition | What it means |
|---|---|
| Research use only | Anyone may use the data for research. |
| No commercial use without permission | Commercial or revenue-bearing use needs prior permission from a faculty member of the GroupLens Research Project. |
| No endorsement | You may not state or imply that the University of Minnesota or GroupLens endorses your work. |
| Attribution | Publications that use the data must acknowledge it by citing the paper below. |
| Share-alike redistribution | You may redistribute the data, including changed versions, only under these same license conditions. |
| No warranty | The data and scripts come "as is". The University makes no guarantee that they are correct or fit for any purpose, and isn't liable for damages. |

**What this means for Data Wizard:** the data is fine as non-commercial demo and test data. The copy here keeps the original [README.txt](README.txt), so the license terms go wherever the data goes. If Data Wizard is ever used commercially, get permission from GroupLens or swap in a dataset with a more permissive license.

The full license text is in [LICENSE.md](LICENSE.md), copied word for word from the [original README](README.txt), which is the authoritative text. This section is only a summary.

### Citation

> F. Maxwell Harper and Joseph A. Konstan. 2015. The MovieLens Datasets: History and Context. ACM Transactions on Interactive Intelligent Systems (TiiS) 5, 4: 19:1–19:19. <https://doi.org/10.1145/2827872>

## Files

| File | Rows | Columns |
|---|---|---|
| `movies.csv` | 9,742 | `movieId`, `title`, `genres` |
| `ratings.csv` | 100,836 | `userId`, `movieId`, `rating`, `timestamp` |
| `tags.csv` | 3,683 | `userId`, `movieId`, `tag`, `timestamp` |
| `links.csv` | 9,742 | `movieId`, `imdbId`, `tmdbId` |

- `movieId` is the same across all four files. `userId` is the same across `ratings.csv` and `tags.csv`. User ids are anonymized, and there's no demographic data.
- `timestamp` is seconds since the Unix epoch (UTC).
- `genres` is a pipe-separated list, e.g. `Adventure|Animation|Children`.
- `imdbId` keeps its leading zeros. Some `tmdbId` values are empty and load as `NULL`.
- The files are UTF-8. Titles containing commas are double-quoted.
