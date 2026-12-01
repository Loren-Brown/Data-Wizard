-- 10: data-wizard schema. The app's own data: users, UI preferences,
-- warehouse connections, agent settings, data quality results, and transforms.

\connect "data-wizard"

CREATE TABLE users (
  uuid       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name  text NOT NULL,
  email      text NOT NULL
);
-- Emails are unique regardless of case, matching how the app looks users up.
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

-- One preferences row per user.
CREATE TABLE app_preferences (
  uuid      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   uuid NOT NULL UNIQUE REFERENCES users (uuid) ON DELETE CASCADE,
  dark_mode boolean NOT NULL DEFAULT false,
  dev_mode  boolean NOT NULL DEFAULT false
);

-- Any number of warehouse connections per user.
CREATE TABLE warehouse_connections (
  uuid        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
  name        text NOT NULL,
  environment text NOT NULL
    CONSTRAINT warehouse_connections_environment_check
    CHECK (environment IN ('demo', 'developer', 'test', 'production')),
  address     text NOT NULL
);
CREATE INDEX warehouse_connections_user_id_idx ON warehouse_connections (user_id);

-- One agent settings row per user: the chosen model and the user's OpenAI API
-- key. The key is encrypted by the users service (AES-256-GCM); only the
-- ciphertext, its IV, and a short hint (last 4 characters) are stored.
CREATE TABLE agent_settings (
  uuid               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL UNIQUE REFERENCES users (uuid) ON DELETE CASCADE,
  model              text NOT NULL,
  api_key_ciphertext bytea,
  api_key_iv         bytea,
  api_key_hint       text,
  updated_at         timestamptz NOT NULL DEFAULT now(),
  -- A key is stored with its IV, or not at all.
  CONSTRAINT agent_settings_api_key_check
    CHECK ((api_key_ciphertext IS NULL) = (api_key_iv IS NULL))
);

-- Data quality: one row per issue the data quality service found in a
-- warehouse column. issue_id is the service's catalog id; attributes hold
-- issue-specific details. A re-check marks the column's active issues 'stale'.
CREATE TABLE column_data_quality (
  uuid                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
  connection_id       uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  schema_name         text NOT NULL,
  table_name          text NOT NULL,
  column_name         text NOT NULL,
  issue_id            text NOT NULL,
  problem_name        text NOT NULL,
  problem_description text NOT NULL,
  issue_weight        numeric(3,1) NOT NULL
    CONSTRAINT column_data_quality_weight_check CHECK (issue_weight >= 0 AND issue_weight <= 5),
  attributes          jsonb NOT NULL DEFAULT '{}',
  status              text NOT NULL DEFAULT 'active'
    CONSTRAINT column_data_quality_status_check CHECK (status IN ('active', 'hidden', 'resolved', 'stale')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX column_data_quality_lookup_idx
  ON column_data_quality (connection_id, schema_name, table_name, column_name, status);

-- Data quality: when each column was last checked, so a column checked with
-- no issues (green) differs from one never checked.
CREATE TABLE column_quality_evaluation (
  connection_id uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  schema_name   text NOT NULL,
  table_name    text NOT NULL,
  column_name   text NOT NULL,
  user_id       uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
  evaluated_at  timestamptz NOT NULL,
  PRIMARY KEY (connection_id, schema_name, table_name, column_name)
);

-- Transforms: one row per fix (a change set). A change set holds one or more
-- virtual table versions. Status: draft -> applied -> rolled_back, or
-- draft -> discarded. Reset marks every change set of a connection disabled
-- (kept as history, ignored everywhere). Written only by the transform service.
CREATE TABLE transform_change_set (
  uuid           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
  connection_id  uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  -- What the user asked to fix (the column is null for a table fix).
  target_schema  text NOT NULL,
  target_table   text NOT NULL,
  target_column  text,
  -- Catalog ids of the data quality issues the fix addresses.
  issue_ids      text[] NOT NULL DEFAULT '{}',
  -- Plain-language description shown to the user (never SQL).
  summary        text NOT NULL,
  status         text NOT NULL DEFAULT 'draft'
    CONSTRAINT transform_change_set_status_check
    CHECK (status IN ('draft', 'applied', 'rolled_back', 'discarded')),
  disabled       boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  applied_at     timestamptz,
  rolled_back_at timestamptz,
  disabled_at    timestamptz,
  -- Timestamps match the status: applied_at once applied (kept after a
  -- rollback), rolled_back_at only when rolled back, disabled_at only when disabled.
  CONSTRAINT transform_change_set_applied_check
    CHECK ((applied_at IS NOT NULL) = (status IN ('applied', 'rolled_back'))),
  CONSTRAINT transform_change_set_rolled_back_check
    CHECK ((rolled_back_at IS NOT NULL) = (status = 'rolled_back')),
  CONSTRAINT transform_change_set_disabled_check
    CHECK ((disabled_at IS NOT NULL) = disabled)
);
-- At most one live draft per connection.
CREATE UNIQUE INDEX transform_change_set_one_draft_idx
  ON transform_change_set (connection_id) WHERE status = 'draft' AND NOT disabled;
-- Rollback and listing: the newest applied change sets of a connection.
CREATE INDEX transform_change_set_applied_idx
  ON transform_change_set (connection_id, status, applied_at DESC) WHERE NOT disabled;

-- Transforms: one row per virtual table in a change set. sql_template is the
-- agent's SELECT with {{ source() }}, {{ ref() }} and macro placeholders;
-- compiled_sql is the self-contained SELECT the warehouse service runs.
-- version counts up per (connection, schema, table) across all change sets.
CREATE TABLE virtual_table_version (
  uuid          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  change_set_id uuid NOT NULL REFERENCES transform_change_set (uuid) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES warehouse_connections (uuid) ON DELETE CASCADE,
  schema_name   text NOT NULL,
  -- Base name, without the _virtual postfix.
  table_name    text NOT NULL,
  -- replace: swaps out the original table of the same name; new: an added table.
  mode          text NOT NULL
    CONSTRAINT virtual_table_version_mode_check CHECK (mode IN ('replace', 'new')),
  version       integer NOT NULL
    CONSTRAINT virtual_table_version_version_check CHECK (version > 0),
  sql_template  text NOT NULL,
  compiled_sql  text NOT NULL,
  -- [{"name": "status", "type": "text"}, ...] from the warehouse check.
  columns       jsonb NOT NULL
    CONSTRAINT virtual_table_version_columns_check CHECK (jsonb_typeof(columns) = 'array'),
  -- Declared (not enforced) primary key: ["employee_id"].
  primary_key   jsonb NOT NULL DEFAULT '[]'
    CONSTRAINT virtual_table_version_primary_key_check CHECK (jsonb_typeof(primary_key) = 'array'),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT virtual_table_version_table_key UNIQUE (change_set_id, schema_name, table_name),
  CONSTRAINT virtual_table_version_version_key UNIQUE (connection_id, schema_name, table_name, version)
);
CREATE INDEX virtual_table_version_lookup_idx
  ON virtual_table_version (connection_id, schema_name, table_name, version DESC);
