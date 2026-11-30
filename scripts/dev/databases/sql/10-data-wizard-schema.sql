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
