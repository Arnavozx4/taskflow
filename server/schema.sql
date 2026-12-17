BEGIN;
CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 username text NOT NULL UNIQUE CONSTRAINT users_username_format CHECK(username ~ '^[a-z0-9_.-]{3,30}$'),
 password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
-- Preserve account IDs, task ownership, password hashes and sessions.
DO $upgrade$
DECLARE
 old_user record;
 candidate text;
BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='users' AND column_name='email') THEN
  ALTER TABLE users RENAME COLUMN email TO username;
  FOR old_user IN SELECT id,username FROM users ORDER BY created_at,id LOOP
   candidate := lower(split_part(old_user.username,'@',1));
   IF candidate !~ '^[a-z0-9_.-]{3,30}$' OR EXISTS(SELECT 1 FROM users WHERE username=candidate) THEN
    candidate := 'user_' || left(replace(old_user.id::text,'-',''),24);
   END IF;
   UPDATE users SET username=candidate WHERE id=old_user.id;
  END LOOP;
  ALTER TABLE users ADD CONSTRAINT users_username_format CHECK(username ~ '^[a-z0-9_.-]{3,30}$');
 END IF;
END $upgrade$;
CREATE TABLE IF NOT EXISTS sessions (
 digest text PRIMARY KEY,
 owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 expires timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=4000),
 priority text NOT NULL CHECK(priority IN ('High','Medium','Low')),
 deadline date,
 done boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tasks_deadline ON tasks(owner,deadline,id);
CREATE INDEX IF NOT EXISTS tasks_status ON tasks(owner,done);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS due_at timestamptz;
CREATE INDEX IF NOT EXISTS tasks_active_deadlines ON tasks(owner,due_at) WHERE NOT done AND due_at IS NOT NULL;
COMMIT;
