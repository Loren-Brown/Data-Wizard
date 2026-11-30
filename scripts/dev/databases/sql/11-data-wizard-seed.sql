-- 11: data-wizard seed data: the default user, their preferences, and a
-- connection to the local demo warehouse.
-- DEMO_WAREHOUSE_ADDRESS is passed into the container by setup.sh, built from
-- DB_USER, DB_HOST, and DB_PORT in .env.

\connect "data-wizard"
\getenv demo_warehouse_address DEMO_WAREHOUSE_ADDRESS

-- Fixed UUID so the default user is the same after every reset.
\set loren_id '00000000-0000-4000-8000-000000000001'

INSERT INTO users (uuid, first_name, last_name, email)
VALUES (:'loren_id', 'Loren', 'Brown', 'loren.brown@data-wizard.demo');

INSERT INTO app_preferences (user_id, dark_mode, dev_mode)
VALUES (:'loren_id', true, false);

INSERT INTO warehouse_connections (user_id, name, environment, address)
VALUES (:'loren_id', 'Demo Warehouse', 'demo', :'demo_warehouse_address');
