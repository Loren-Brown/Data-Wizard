CREATE TABLE IF NOT EXISTS users (
  id          serial  PRIMARY KEY,
  first_name  text    NOT NULL,
  last_name   text    NOT NULL,
  email       text    NOT NULL UNIQUE,
  dark_mode   boolean NOT NULL DEFAULT false,
  dev_mode    boolean NOT NULL DEFAULT false
);

-- Existing volumes created before these columns existed still get them on the next apply.
ALTER TABLE users ADD COLUMN IF NOT EXISTS dark_mode boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS dev_mode boolean NOT NULL DEFAULT false;
