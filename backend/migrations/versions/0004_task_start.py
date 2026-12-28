"""Allow tasks to have a shared start date without backfilling existing rows."""

from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade():
    op.execute("""
        ALTER TABLE tasks ADD COLUMN start_date date,
            ADD CONSTRAINT tasks_date_order CHECK (start_date <= due_date)
    """)


def downgrade():
    op.execute("ALTER TABLE tasks DROP COLUMN start_date")
