"""Board-local discussion follows the placement, not the shared task."""

from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade():
    op.execute("""
        CREATE TABLE comments (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            placement_id uuid NOT NULL REFERENCES task_placements ON DELETE CASCADE,
            author_id uuid NOT NULL REFERENCES users,
            body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz,
            version integer NOT NULL DEFAULT 1 CHECK (version > 0)
        );
        CREATE INDEX comments_thread ON comments(placement_id,created_at,id);
    """)


def downgrade():
    op.execute("DROP TABLE comments")
