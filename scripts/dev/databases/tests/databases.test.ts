/**
 * Tests for the local Postgres databases (plan cases 1–17).
 *
 * Run `scripts/dev/databases/setup.sh` first, then:
 *   bun test scripts/dev/databases/tests
 *
 * The connection settings come from the same files setup.sh uses: shell
 * environment, then `.env`, then `.env.example`. The setup.sh tests re-run it
 * (with --if-missing, then plain), so the whole suite takes about a minute.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { existsSync } from "node:fs";
import { join } from "node:path";

const DATABASES_DIR = join(import.meta.dir, "..");
const SETUP_SCRIPT = join(DATABASES_DIR, "setup.sh");

// Same precedence as setup.sh: values already set are kept.
for (const file of [".env", ".env.example"]) {
  const path = join(DATABASES_DIR, file);
  if (existsSync(path)) process.loadEnvFile(path);
}

/**
 * Returns a required env value.
 * @param name - Variable name.
 * @throws When the variable is unset.
 */
function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; check scripts/dev/databases/.env.example`);
  return value;
}

const HOST = env("DB_HOST");
const PORT = Number(env("DB_PORT"));
const USER = env("DB_USER");
const PASSWORD = env("DB_PASSWORD");

/** Fixed UUID of the seeded default user. */
const LOREN_ID = "00000000-0000-4000-8000-000000000001";

/**
 * Opens a connection to one database.
 * @param database - Database name.
 * @param password - Password to send; omit to connect without one.
 */
function connect(database: string, password?: string): SQL {
  return new SQL({ hostname: HOST, port: PORT, username: USER, password, database, max: 1 });
}

/**
 * Awaits a promise expected to reject and returns the error.
 * @param promise - Promise that should reject.
 * @throws When it resolves instead.
 */
async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("Expected the query to fail, but it succeeded");
}

/** Thrown inside a transaction to roll it back on purpose. */
class Rollback extends Error {}

/**
 * Runs queries in a transaction that is always rolled back, so tests never
 * change the seeded data.
 * @param db - Connection to use.
 * @param body - Queries to run.
 */
async function inRollback(db: SQL, body: (tx: SQL) => Promise<void>): Promise<void> {
  try {
    await db.begin(async (tx) => {
      await body(tx as unknown as SQL);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

/**
 * Runs setup.sh and returns its exit code and output.
 * @param extraEnv - Environment overrides for the run.
 * @param args - Arguments for setup.sh, e.g. ["--if-missing"].
 */
function runSetup(extraEnv: Record<string, string> = {}, args: string[] = []): { exitCode: number; output: string } {
  const result = Bun.spawnSync(["bash", SETUP_SCRIPT, ...args], {
    env: { ...process.env, ...extraEnv },
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: result.exitCode,
    output: result.stdout.toString() + result.stderr.toString(),
  };
}

let app: SQL;
let warehouse: SQL;

beforeAll(async () => {
  app = connect("data-wizard", PASSWORD);
  warehouse = connect("demo-warehouse", PASSWORD);
  try {
    await app`SELECT 1`;
  } catch (error) {
    throw new Error(
      `Cannot reach Postgres at ${HOST}:${PORT}. Run scripts/dev/databases/setup.sh first. (${String(error)})`,
    );
  }
});

afterAll(async () => {
  await app.close();
  await warehouse.close();
});

/**
 * Lists a table's columns and types, in column order.
 * @param db - Connection to the table's database.
 * @param schema - Schema name.
 * @param table - Table name.
 */
async function columns(db: SQL, schema: string, table: string): Promise<[string, string][]> {
  const rows: { column_name: string; data_type: string }[] = await db`
    SELECT column_name, data_type FROM information_schema.columns
    WHERE table_schema = ${schema} AND table_name = ${table}
    ORDER BY ordinal_position`;
  return rows.map((row) => [row.column_name, row.data_type]);
}

/**
 * Runs a single-value query and returns that value.
 * @param db - Connection.
 * @param query - SQL text returning one row with one column named `value`.
 */
async function scalar(db: SQL, query: string): Promise<unknown> {
  const rows: { value: unknown }[] = await db.unsafe(query);
  return rows[0]?.value;
}

describe("container and access", () => {
  test("1. accepts connections as admin with password 'password' and with no password", async () => {
    expect(await scalar(app, "SELECT current_user AS value")).toBe(USER);
    const noPassword = connect("data-wizard");
    try {
      expect(await scalar(noPassword, "SELECT 1 AS value")).toBe(1);
    } finally {
      await noPassword.close();
    }
  });

  test("2. both databases exist", async () => {
    const rows: { datname: string }[] = await app`
      SELECT datname FROM pg_database WHERE datname IN ('data-wizard', 'demo-warehouse') ORDER BY datname`;
    expect(rows.map((row) => row.datname)).toEqual(["data-wizard", "demo-warehouse"]);
  });
});

describe("data-wizard schema", () => {
  test("5. tables have exactly the spec's columns and types", async () => {
    expect(await columns(app, "public", "users")).toEqual([
      ["uuid", "uuid"],
      ["first_name", "text"],
      ["last_name", "text"],
      ["email", "text"],
    ]);
    expect(await columns(app, "public", "app_preferences")).toEqual([
      ["uuid", "uuid"],
      ["user_id", "uuid"],
      ["dark_mode", "boolean"],
      ["dev_mode", "boolean"],
    ]);
    expect(await columns(app, "public", "warehouse_connections")).toEqual([
      ["uuid", "uuid"],
      ["user_id", "uuid"],
      ["name", "text"],
      ["environment", "text"],
      ["address", "text"],
    ]);
    expect(await columns(app, "public", "agent_settings")).toEqual([
      ["uuid", "uuid"],
      ["user_id", "uuid"],
      ["model", "text"],
      ["api_key_ciphertext", "bytea"],
      ["api_key_iv", "bytea"],
      ["api_key_hint", "text"],
      ["updated_at", "timestamp with time zone"],
    ]);
    expect(await columns(app, "public", "column_data_quality")).toEqual([
      ["uuid", "uuid"],
      ["user_id", "uuid"],
      ["connection_id", "uuid"],
      ["schema_name", "text"],
      ["table_name", "text"],
      ["column_name", "text"],
      ["issue_id", "text"],
      ["problem_name", "text"],
      ["problem_description", "text"],
      ["issue_weight", "numeric"],
      ["attributes", "jsonb"],
      ["status", "text"],
      ["created_at", "timestamp with time zone"],
      ["updated_at", "timestamp with time zone"],
    ]);
    expect(await columns(app, "public", "column_quality_evaluation")).toEqual([
      ["connection_id", "uuid"],
      ["schema_name", "text"],
      ["table_name", "text"],
      ["column_name", "text"],
      ["user_id", "uuid"],
      ["evaluated_at", "timestamp with time zone"],
    ]);
    expect(await columns(app, "public", "transform_change_set")).toEqual([
      ["uuid", "uuid"],
      ["user_id", "uuid"],
      ["connection_id", "uuid"],
      ["target_schema", "text"],
      ["target_table", "text"],
      ["target_column", "text"],
      ["issue_ids", "ARRAY"],
      ["summary", "text"],
      ["status", "text"],
      ["disabled", "boolean"],
      ["created_at", "timestamp with time zone"],
      ["applied_at", "timestamp with time zone"],
      ["rolled_back_at", "timestamp with time zone"],
      ["disabled_at", "timestamp with time zone"],
    ]);
    expect(await columns(app, "public", "virtual_table_version")).toEqual([
      ["uuid", "uuid"],
      ["change_set_id", "uuid"],
      ["connection_id", "uuid"],
      ["schema_name", "text"],
      ["table_name", "text"],
      ["mode", "text"],
      ["version", "integer"],
      ["sql_template", "text"],
      ["compiled_sql", "text"],
      ["columns", "jsonb"],
      ["primary_key", "jsonb"],
      ["created_at", "timestamp with time zone"],
    ]);
  });

  test("6. a user inserted without a uuid gets one generated", async () => {
    await inRollback(app, async (tx) => {
      const [row]: { uuid: string }[] = await tx`
        INSERT INTO users (first_name, last_name, email)
        VALUES ('Test', 'User', 'test.user@data-wizard.demo') RETURNING uuid`;
      expect(row?.uuid).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  test("7. a duplicate email is rejected, ignoring case", async () => {
    const error = await rejection(app`
      INSERT INTO users (first_name, last_name, email)
      VALUES ('Copy', 'Cat', 'LOREN.BROWN@data-wizard.demo')`);
    expect(error.message).toMatch(/duplicate key/i);
  });

  test("8. a second preferences row for the same user is rejected", async () => {
    const error = await rejection(app`
      INSERT INTO app_preferences (user_id, dark_mode, dev_mode) VALUES (${LOREN_ID}, false, true)`);
    expect(error.message).toMatch(/duplicate key/i);
  });

  test("8a. an environment outside demo/developer/test/production is rejected", async () => {
    const error = await rejection(app`
      INSERT INTO warehouse_connections (user_id, name, environment, address)
      VALUES (${LOREN_ID}, 'Bad', 'staging', 'postgresql://example')`);
    expect(error.message).toMatch(/check constraint/i);
  });

  test("8b. a second agent_settings row for the same user is rejected", async () => {
    await inRollback(app, async (tx) => {
      // Start from no settings, whatever the live database holds (rolled back afterwards).
      await tx`DELETE FROM agent_settings WHERE user_id = ${LOREN_ID}`;
      await tx`INSERT INTO agent_settings (user_id, model) VALUES (${LOREN_ID}, 'gpt-5')`;
      const error = await rejection(tx`INSERT INTO agent_settings (user_id, model) VALUES (${LOREN_ID}, 'gpt-5-mini')`);
      expect(error.message).toMatch(/duplicate key/i);
    });
  });

  test("8c. an agent key ciphertext without an IV (or the reverse) is rejected", async () => {
    const withoutIv = await rejection(app`
      INSERT INTO agent_settings (user_id, model, api_key_ciphertext) VALUES (${LOREN_ID}, 'gpt-5', '\\x00'::bytea)`);
    expect(withoutIv.message).toMatch(/check constraint/i);
    const withoutCiphertext = await rejection(app`
      INSERT INTO agent_settings (user_id, model, api_key_iv) VALUES (${LOREN_ID}, 'gpt-5', '\\x00'::bytea)`);
    expect(withoutCiphertext.message).toMatch(/check constraint/i);
  });

  test("9. deleting a user deletes their preferences and connections", async () => {
    await inRollback(app, async (tx) => {
      await tx`DELETE FROM users WHERE uuid = ${LOREN_ID}`;
      const [prefs]: { count: number }[] = await tx`
        SELECT count(*)::int AS count FROM app_preferences WHERE user_id = ${LOREN_ID}`;
      const [conns]: { count: number }[] = await tx`
        SELECT count(*)::int AS count FROM warehouse_connections WHERE user_id = ${LOREN_ID}`;
      expect(prefs?.count).toBe(0);
      expect(conns?.count).toBe(0);
    });
  });

  test("9a. deleting a user deletes their agent settings", async () => {
    await inRollback(app, async (tx) => {
      // Start from no settings, whatever the live database holds (rolled back afterwards).
      await tx`DELETE FROM agent_settings WHERE user_id = ${LOREN_ID}`;
      await tx`INSERT INTO agent_settings (user_id, model) VALUES (${LOREN_ID}, 'gpt-5')`;
      await tx`DELETE FROM users WHERE uuid = ${LOREN_ID}`;
      const [settings]: { count: number }[] = await tx`
        SELECT count(*)::int AS count FROM agent_settings WHERE user_id = ${LOREN_ID}`;
      expect(settings?.count).toBe(0);
    });
  });
});

describe("data quality tables", () => {
  /**
   * Inserts one quality issue for Loren's demo connection.
   * @param tx - Connection or transaction.
   * @param weight - Issue weight.
   * @param status - Issue status.
   */
  function insertIssue(tx: SQL, weight: number, status = "active") {
    return tx`
      INSERT INTO column_data_quality
        (user_id, connection_id, schema_name, table_name, column_name, issue_id, problem_name, problem_description, issue_weight, status)
      SELECT ${LOREN_ID}, uuid, 'movie', 'ratings', 'rating', 'boolean_as_text', 'Boolean stored as text', 'x', ${weight}, ${status}
      FROM warehouse_connections WHERE user_id = ${LOREN_ID} LIMIT 1`;
  }

  test("9b. an issue weight outside 0–5 and an unknown status are rejected; stale is allowed", async () => {
    await inRollback(app, async (tx) => {
      await insertIssue(tx, 2.5, "stale");
    });
    expect((await rejection(insertIssue(app, 5.5))).message).toMatch(/check constraint/i);
    expect((await rejection(insertIssue(app, 1, "deleted"))).message).toMatch(/check constraint/i);
  });

  test("9c. one evaluation marker per column", async () => {
    await inRollback(app, async (tx) => {
      // Start from no marker, whatever the live database holds (rolled back afterwards).
      await tx`DELETE FROM column_quality_evaluation WHERE user_id = ${LOREN_ID}`;
      const insert = () => tx`
        INSERT INTO column_quality_evaluation (connection_id, schema_name, table_name, column_name, user_id, evaluated_at)
        SELECT uuid, 'movie', 'ratings', 'rating', ${LOREN_ID}, now() FROM warehouse_connections WHERE user_id = ${LOREN_ID} LIMIT 1`;
      await insert();
      expect((await rejection(insert())).message).toMatch(/duplicate key/i);
    });
  });

  test("9d. deleting a connection deletes its quality issues and evaluation markers", async () => {
    await inRollback(app, async (tx) => {
      await tx`DELETE FROM column_quality_evaluation WHERE user_id = ${LOREN_ID}`;
      await insertIssue(tx, 1);
      await tx`
        INSERT INTO column_quality_evaluation (connection_id, schema_name, table_name, column_name, user_id, evaluated_at)
        SELECT uuid, 'movie', 'ratings', 'rating', ${LOREN_ID}, now() FROM warehouse_connections WHERE user_id = ${LOREN_ID}`;
      await tx`DELETE FROM warehouse_connections WHERE user_id = ${LOREN_ID}`;
      const [issues]: { count: number }[] = await tx`SELECT count(*)::int AS count FROM column_data_quality`;
      const [marks]: { count: number }[] = await tx`SELECT count(*)::int AS count FROM column_quality_evaluation`;
      expect(issues?.count).toBe(0);
      expect(marks?.count).toBe(0);
    });
  });
});

describe("data-wizard seed", () => {
  test("10. Loren Brown exists with dark mode on and dev mode off", async () => {
    const rows: Record<string, unknown>[] = await app`
      SELECT u.uuid, u.first_name, u.last_name, u.email, p.dark_mode, p.dev_mode
      FROM users u JOIN app_preferences p ON p.user_id = u.uuid`;
    expect(rows).toEqual([
      {
        uuid: LOREN_ID,
        first_name: "Loren",
        last_name: "Brown",
        email: "loren.brown@data-wizard.demo",
        dark_mode: true,
        dev_mode: false,
      },
    ]);
  });

  test("10a. Loren has one 'demo' connection to demo-warehouse", async () => {
    const rows: Record<string, unknown>[] = await app`
      SELECT name, environment, address FROM warehouse_connections WHERE user_id = ${LOREN_ID}`;
    expect(rows).toEqual([
      {
        name: "Demo Warehouse",
        environment: "demo",
        address: `postgresql://${USER}@${HOST}:${String(PORT)}/demo-warehouse`,
      },
    ]);
  });
});

describe("demo-warehouse", () => {
  test("11. the three schemas hold the seven tables", async () => {
    const rows: { name: string }[] = await warehouse`
      SELECT table_schema || '.' || table_name AS name FROM information_schema.tables
      WHERE table_schema IN ('olympic', 'employee', 'movie') ORDER BY name`;
    expect(rows.map((row) => row.name)).toEqual([
      "employee.messy_employee_dataset",
      "movie.links",
      "movie.movies",
      "movie.ratings",
      "movie.tags",
      "olympic.athlete_events",
      "olympic.noc_regions",
    ]);
  });

  test.each([
    ["employee.messy_employee_dataset", 1020],
    ["olympic.athlete_events", 271116],
    ["olympic.noc_regions", 230],
    ["movie.movies", 9742],
    ["movie.ratings", 100836],
    ["movie.tags", 3683],
    ["movie.links", 9742],
  ])("12. %s has every CSV row (%d)", async (table, expected) => {
    expect(await scalar(warehouse, `SELECT count(*)::int AS value FROM ${table}`)).toBe(expected);
  });

  test("13. noc_regions loaded despite its bare carriage-return line endings", async () => {
    const rows: Record<string, unknown>[] = await warehouse`
      SELECT noc, region, notes FROM olympic.noc_regions WHERE noc IN ('AFG', 'AHO') ORDER BY noc`;
    expect(rows).toEqual([
      { noc: "AFG", region: "Afghanistan", notes: null },
      { noc: "AHO", region: "Curacao", notes: "Netherlands Antilles" },
    ]);
  });

  test("14. Olympic NA values are NULL", async () => {
    const counts = await scalar(
      warehouse,
      `SELECT json_build_object(
         'medal', (SELECT count(*) FROM olympic.athlete_events WHERE medal IS NULL),
         'age', (SELECT count(*) FROM olympic.athlete_events WHERE age IS NULL),
         'region', (SELECT count(*) FROM olympic.noc_regions WHERE region IS NULL),
         'na_text', (SELECT count(*) FROM olympic.athlete_events WHERE medal = 'NA')
       ) AS value`,
    );
    expect(counts).toEqual({ medal: 231333, age: 9474, region: 3, na_text: 0 });
  });

  test("15. employee mess is preserved as text", async () => {
    const summary = await scalar(
      warehouse,
      `SELECT json_build_object(
         'null_ages', (SELECT count(*) FROM employee.messy_employee_dataset WHERE age IS NULL),
         'na_salaries', (SELECT count(*) FROM employee.messy_employee_dataset WHERE salary = 'N/A'),
         'slash_dates', (SELECT count(*) FROM employee.messy_employee_dataset
                         WHERE join_date ~ '^\\d{1,2}/\\d{1,2}/\\d{4}$'),
         'negative_phones', (SELECT count(*) FROM employee.messy_employee_dataset WHERE phone LIKE '-%')
       ) AS value`,
    );
    expect(summary).toMatchObject({ null_ages: 211, slash_dates: 1020 });
    const { na_salaries, negative_phones } = summary as Record<string, number>;
    expect(na_salaries).toBeGreaterThan(0);
    expect(negative_phones).toBeGreaterThan(0);
    expect(await columns(warehouse, "employee", "messy_employee_dataset")).toContainEqual([
      "salary",
      "text",
    ]);
    const [first]: Record<string, unknown>[] = await warehouse`
      SELECT employee_id, join_date, phone FROM employee.messy_employee_dataset
      WHERE employee_id = 'EMP1000'`;
    expect(first).toEqual({ employee_id: "EMP1000", join_date: "4/2/2021", phone: "-1651623197" });
  });

  test("16. imdb ids keep leading zeros and missing tmdb ids are NULL", async () => {
    expect(await scalar(warehouse, "SELECT imdb_id AS value FROM movie.links WHERE movie_id = 1")).toBe(
      "0114709",
    );
    expect(
      await scalar(warehouse, "SELECT count(*)::int AS value FROM movie.links WHERE tmdb_id IS NULL"),
    ).toBe(8);
  });

  test("17. quotes and apostrophes load intact", async () => {
    expect(
      await scalar(
        warehouse,
        `SELECT count(*)::int AS value FROM olympic.athlete_events
         WHERE event = 'Basketball Men''s Basketball'`,
      ),
    ).toBeGreaterThan(0);
    expect(
      await scalar(warehouse, "SELECT title AS value FROM movie.movies WHERE movie_id = 11"),
    ).toBe("American President, The (1995)");
  });
});

describe("setup.sh", () => {
  test("4. without docker on PATH it exits non-zero with a clear message", () => {
    const { exitCode, output } = runSetup({ PATH: "/usr/bin:/bin" });
    expect(exitCode).not.toBe(0);
    expect(output).toMatch(/docker/i);
  });

  test(
    "3a. --if-missing leaves a running container and its data alone",
    async () => {
      await app`
        INSERT INTO users (first_name, last_name, email)
        VALUES ('Keep', 'Me', 'keep.me@data-wizard.demo')`;

      const { exitCode, output } = runSetup({}, ["--if-missing"]);
      expect(exitCode, output).toBe(0);

      const kept: { email: string }[] = await app`SELECT email FROM users WHERE email = 'keep.me@data-wizard.demo'`;
      expect(kept).toHaveLength(1);
    },
    60_000,
  );

  test(
    "3b. --if-missing starts a stopped container, keeping its data",
    async () => {
      await app.close();
      await warehouse.close();
      const stop = Bun.spawnSync(["docker", "stop", env("DB_CONTAINER_NAME")], { stdout: "pipe", stderr: "pipe" });
      expect(stop.exitCode, stop.stderr.toString()).toBe(0);

      const { exitCode, output } = runSetup({}, ["--if-missing"]);
      expect(exitCode, output).toBe(0);

      app = connect("data-wizard", PASSWORD);
      warehouse = connect("demo-warehouse", PASSWORD);
      const kept: { email: string }[] = await app`SELECT email FROM users WHERE email = 'keep.me@data-wizard.demo'`;
      expect(kept).toHaveLength(1);
    },
    120_000,
  );

  test(
    "3. re-running setup.sh resets everything",
    async () => {
      await app`
        INSERT INTO users (first_name, last_name, email)
        VALUES ('Marker', 'Row', 'marker@data-wizard.demo')`;
      await app.close();
      await warehouse.close();

      const { exitCode, output } = runSetup();
      expect(exitCode, output).toBe(0);

      app = connect("data-wizard", PASSWORD);
      warehouse = connect("demo-warehouse", PASSWORD);
      const emails: { email: string }[] = await app`SELECT email FROM users ORDER BY email`;
      expect(emails.map((row) => row.email)).toEqual(["loren.brown@data-wizard.demo"]);
    },
    180_000,
  );
});

describe("transform tables (transform service plan)", () => {
  /** Change set fields a test may set. */
  interface ChangeSetFields {
    status?: string;
    appliedAt?: string | null;
    rolledBackAt?: string | null;
    disabled?: boolean;
  }

  /**
   * Inserts a change set for Loren's first connection and returns its uuid.
   * @param tx - Connection or transaction.
   * @param fields - Status, timestamps, and disabled flag.
   */
  async function insertChangeSet(tx: SQL, fields: ChangeSetFields = {}): Promise<string> {
    const status = fields.status ?? "draft";
    const appliedAt = fields.appliedAt === undefined ? (status === "applied" || status === "rolled_back" ? new Date() : null) : fields.appliedAt;
    const rolledBackAt = fields.rolledBackAt === undefined ? (status === "rolled_back" ? new Date() : null) : fields.rolledBackAt;
    const disabled = fields.disabled ?? false;
    const [row]: { uuid: string }[] = await tx`
      INSERT INTO transform_change_set
        (user_id, connection_id, target_schema, target_table, summary, status, applied_at, rolled_back_at, disabled, disabled_at)
      SELECT ${LOREN_ID}, uuid, 'employee', 'messy', 'Normalize status', ${status}, ${appliedAt}, ${rolledBackAt}, ${disabled},
        ${disabled ? new Date() : null}
      FROM warehouse_connections WHERE user_id = ${LOREN_ID} ORDER BY uuid LIMIT 1
      RETURNING uuid`;
    if (!row) throw new Error("Loren has no warehouse connection");
    return row.uuid;
  }

  /**
   * Inserts a virtual table version into a change set.
   * @param tx - Connection or transaction.
   * @param changeSetId - Change set uuid.
   * @param version - Version number.
   * @param overrides - Column overrides (mode, table name, columns JSON).
   * @param overrides.mode - replace or new.
   * @param overrides.table - Base table name.
   * @param overrides.columns - columns jsonb text.
   */
  function insertVersion(
    tx: SQL,
    changeSetId: string,
    version: number,
    overrides: { mode?: string; table?: string; columns?: string } = {},
  ) {
    return tx`
      INSERT INTO virtual_table_version
        (change_set_id, connection_id, schema_name, table_name, mode, version, sql_template, compiled_sql, columns)
      SELECT ${changeSetId}, connection_id, 'employee', ${overrides.table ?? "messy"}, ${overrides.mode ?? "replace"}, ${version},
        'SELECT 1', 'SELECT 1', ${overrides.columns ?? "[]"}::text::jsonb
      FROM transform_change_set WHERE uuid = ${changeSetId}`;
  }

  /** The plan's current-state query: per table, the draft if included, else the newest applied version. */
  function currentState(tx: SQL, includeDraft: boolean) {
    return tx`
      SELECT DISTINCT ON (v.schema_name, v.table_name) v.table_name, v.version, c.status AS change_set_status
      FROM virtual_table_version v
      JOIN transform_change_set c ON c.uuid = v.change_set_id
      WHERE v.connection_id = (SELECT uuid FROM warehouse_connections WHERE user_id = ${LOREN_ID} ORDER BY uuid LIMIT 1)
        AND NOT c.disabled
        AND (c.status = 'applied' OR (c.status = 'draft' AND ${includeDraft}))
      ORDER BY v.schema_name, v.table_name, (c.status = 'draft') DESC, v.version DESC` as Promise<
      { table_name: string; version: number; change_set_status: string }[]
    >;
  }

  test("9e. a second live draft for a connection is rejected; allowed once the first is disabled", async () => {
    await inRollback(app, async (tx) => {
      await insertChangeSet(tx);
      expect((await rejection(insertChangeSet(tx))).message).toMatch(/transform_change_set_one_draft_idx/);
    });
    await inRollback(app, async (tx) => {
      await insertChangeSet(tx, { disabled: true });
      await insertChangeSet(tx);
    });
  });

  test.each([
    ["an unknown status", { status: "deleted" }, "transform_change_set_status_check"],
    ["applied without applied_at", { status: "applied", appliedAt: null }, "transform_change_set_applied_check"],
    ["a draft with applied_at", { status: "draft", appliedAt: "2026-11-30T00:00:00Z" }, "transform_change_set_applied_check"],
    ["rolled back without rolled_back_at", { status: "rolled_back", rolledBackAt: null }, "transform_change_set_rolled_back_check"],
  ] as const)("9f. a change set with %s is rejected", async (_label, fields, constraint) => {
    await inRollback(app, async (tx) => {
      expect((await rejection(insertChangeSet(tx, fields))).message).toContain(constraint);
    });
  });

  test("9f. disabled without disabled_at is rejected", async () => {
    await inRollback(app, async (tx) => {
      const id = await insertChangeSet(tx);
      expect((await rejection(tx`UPDATE transform_change_set SET disabled = true WHERE uuid = ${id}`)).message).toContain(
        "transform_change_set_disabled_check",
      );
    });
  });

  test.each([
    ["an unknown mode", { mode: "merge" }, "virtual_table_version_mode_check"],
    ["columns that aren't an array", { columns: '{"a": 1}' }, "virtual_table_version_columns_check"],
  ] as const)("9g. a version with %s is rejected", async (_label, overrides, constraint) => {
    await inRollback(app, async (tx) => {
      const id = await insertChangeSet(tx);
      expect((await rejection(insertVersion(tx, id, 1, overrides))).message).toContain(constraint);
    });
  });

  test("9g. version 0 is rejected", async () => {
    await inRollback(app, async (tx) => {
      const id = await insertChangeSet(tx);
      expect((await rejection(insertVersion(tx, id, 0))).message).toContain("virtual_table_version_version_check");
    });
  });

  test("9h. a table twice in one change set, or a reused version number, is rejected", async () => {
    await inRollback(app, async (tx) => {
      const id = await insertChangeSet(tx);
      await insertVersion(tx, id, 1);
      expect((await rejection(insertVersion(tx, id, 2))).message).toContain("virtual_table_version_table_key");
    });
    await inRollback(app, async (tx) => {
      const first = await insertChangeSet(tx, { status: "applied" });
      await insertVersion(tx, first, 1);
      const second = await insertChangeSet(tx);
      expect((await rejection(insertVersion(tx, second, 1))).message).toContain("virtual_table_version_version_key");
    });
  });

  test("9i. deleting a change set, a connection, or a user deletes its transforms", async () => {
    await inRollback(app, async (tx) => {
      const id = await insertChangeSet(tx);
      await insertVersion(tx, id, 1);
      await tx`DELETE FROM transform_change_set WHERE uuid = ${id}`;
      const [left]: { count: number }[] = await tx`SELECT count(*)::int AS count FROM virtual_table_version WHERE change_set_id = ${id}`;
      expect(left?.count).toBe(0);
    });
    await inRollback(app, async (tx) => {
      const id = await insertChangeSet(tx);
      await insertVersion(tx, id, 1);
      await tx`DELETE FROM warehouse_connections WHERE uuid = (SELECT connection_id FROM transform_change_set WHERE uuid = ${id})`;
      const [left]: { count: number }[] = await tx`SELECT count(*)::int AS count FROM transform_change_set WHERE uuid = ${id}`;
      expect(left?.count).toBe(0);
    });
    await inRollback(app, async (tx) => {
      const id = await insertChangeSet(tx);
      await tx`DELETE FROM users WHERE uuid = ${LOREN_ID}`;
      const [left]: { count: number }[] = await tx`SELECT count(*)::int AS count FROM transform_change_set WHERE uuid = ${id}`;
      expect(left?.count).toBe(0);
    });
  });

  test("9j. the current-state query: draft over applied, newest applied, rolled back and disabled ignored", async () => {
    await inRollback(app, async (tx) => {
      // Start from no transforms for Loren (rolled back afterwards).
      await tx`DELETE FROM transform_change_set WHERE user_id = ${LOREN_ID}`;
      const v1 = await insertChangeSet(tx, { status: "applied" });
      await insertVersion(tx, v1, 1);
      const v2 = await insertChangeSet(tx, { status: "applied" });
      await insertVersion(tx, v2, 2);
      const rolledBack = await insertChangeSet(tx, { status: "rolled_back" });
      await insertVersion(tx, rolledBack, 3);
      const disabled = await insertChangeSet(tx, { status: "applied", disabled: true });
      await insertVersion(tx, disabled, 4);
      const draft = await insertChangeSet(tx);
      await insertVersion(tx, draft, 5);
      await insertVersion(tx, draft, 1, { mode: "new", table: "employee_skills" });

      expect((await currentState(tx, false)).map((row) => [row.table_name, row.version, row.change_set_status])).toEqual([
        ["messy", 2, "applied"],
      ]);
      expect((await currentState(tx, true)).map((row) => [row.table_name, row.version, row.change_set_status])).toEqual([
        ["employee_skills", 1, "draft"],
        ["messy", 5, "draft"],
      ]);
    });
  });
});
