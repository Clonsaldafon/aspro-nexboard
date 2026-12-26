from alembic import context
from sqlalchemy import create_engine

from app.db.config import settings


with create_engine(settings.database, hide_parameters=True).connect() as connection:
    context.configure(connection=connection)
    with context.begin_transaction():
        context.run_migrations()
