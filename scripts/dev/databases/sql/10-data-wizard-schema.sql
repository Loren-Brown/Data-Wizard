-- 10: data-wizard schema. The app's own data: users, UI preferences,
-- warehouse connections, and agent settings. More tables (e.g. Trino configs) come in later plans.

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
