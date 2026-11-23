INSERT INTO users (first_name, last_name, email, dark_mode, dev_mode)
VALUES ('Loren', 'Brown', 'loren.brown@realfakedomain.com', true, true)
ON CONFLICT (email) DO NOTHING;
