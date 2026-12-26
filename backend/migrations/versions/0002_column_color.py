"""Preserve each column's existing palette index independently of display order."""

from alembic import op

revision = "0002"
down_revision = "0001"


def upgrade():
    op.execute("""
        ALTER TABLE board_columns ADD COLUMN color_index smallint NOT NULL DEFAULT 0
            CHECK (color_index BETWEEN 0 AND 3);
        UPDATE board_columns SET color_index = position % 4;
    """)


def downgrade():
    op.execute("ALTER TABLE board_columns DROP COLUMN color_index")
