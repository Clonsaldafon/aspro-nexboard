"""Separate shared tasks from board-local placements."""

from alembic import op

revision = "0001"
down_revision = None


def upgrade():
    op.execute("""
        CREATE TABLE users (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            email_normalized text NOT NULL UNIQUE,
            password_hash text NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE sessions (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id uuid NOT NULL REFERENCES users,
            secret_hash text NOT NULL UNIQUE,
            expires_at timestamptz NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX sessions_user ON sessions(user_id);
        CREATE TABLE personal_access_tokens (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id uuid NOT NULL REFERENCES users,
            name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 100),
            prefix text NOT NULL,
            secret_hash text NOT NULL UNIQUE,
            created_at timestamptz NOT NULL DEFAULT now(),
            expires_at timestamptz NOT NULL,
            revoked_at timestamptz
        );
        CREATE INDEX tokens_user ON personal_access_tokens(user_id);
        CREATE TABLE boards (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            owner_id uuid NOT NULL REFERENCES users,
            name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 100),
            layout_version bigint NOT NULL DEFAULT 1,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX boards_owner ON boards(owner_id);
        CREATE TABLE board_members (
            board_id uuid NOT NULL REFERENCES boards ON DELETE CASCADE,
            user_id uuid NOT NULL REFERENCES users,
            PRIMARY KEY (board_id,user_id)
        );
        CREATE INDEX members_user ON board_members(user_id,board_id);
        CREATE TABLE board_columns (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            board_id uuid NOT NULL REFERENCES boards ON DELETE CASCADE,
            name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 100),
            position int NOT NULL CHECK (position >= 0),
            UNIQUE (board_id,id),
            UNIQUE (board_id,position) DEFERRABLE INITIALLY DEFERRED
        );
        CREATE TABLE tasks (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            owner_id uuid NOT NULL REFERENCES users,
            number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
            title text NOT NULL CHECK (title = btrim(title) AND length(title) BETWEEN 1 AND 240),
            description text NOT NULL DEFAULT '' CHECK (length(description) <= 20000),
            priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
            due_date date,
            version bigint NOT NULL DEFAULT 1,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX tasks_owner ON tasks(owner_id,created_at);
        CREATE TABLE task_placements (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            task_id uuid NOT NULL REFERENCES tasks ON DELETE CASCADE,
            board_id uuid NOT NULL REFERENCES boards ON DELETE CASCADE,
            column_id uuid NOT NULL,
            position int NOT NULL CHECK (position >= 0),
            UNIQUE (task_id,board_id),
            UNIQUE (column_id,position) DEFERRABLE INITIALLY DEFERRED,
            FOREIGN KEY (board_id,column_id) REFERENCES board_columns(board_id,id)
                ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED
        );
        CREATE INDEX placements_board ON task_placements(board_id,task_id);
    """)


def downgrade():
    op.execute("""
        DROP TABLE task_placements, tasks, board_columns, board_members, boards,
                   personal_access_tokens, sessions, users
    """)
