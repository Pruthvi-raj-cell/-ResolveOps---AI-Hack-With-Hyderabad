from alembic import op
from backend.db import meta, pg

revision = "001"
down_revision = None


def upgrade():
    if pg:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    meta.create_all(op.get_bind())


def downgrade():
    meta.drop_all(op.get_bind())
