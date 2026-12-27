import os
import secrets
from ipaddress import IPv6Address
from pathlib import Path
from uuid import uuid4

import httpx
import psycopg
import pytest


@pytest.fixture
def db():
    with psycopg.connect(
        host="db",
        dbname=os.environ["POSTGRES_DB"],
        user=os.environ["POSTGRES_USER"],
        password=os.getenv("POSTGRES_PASSWORD")
        or Path("/run/nexboard/password").read_text().strip(),
    ) as conn:
        yield conn
        conn.rollback()


def client():
    return httpx.Client(
        base_url="http://api:8000/api/v1/",
        # Direct API tests simulate independent clients, as the proxy does in production.
        headers={
            "Origin": os.environ["PUBLIC_ORIGIN"],
            "X-Nexboard": "1",
            "X-Real-IP": str(IPv6Address(uuid4().int)),
        },
    )


def credentials():
    return {"email": f"{uuid4()}@example.org", "password": secrets.token_urlsafe()}


def account():
    with client() as c:
        assert c.post("auth/register", json=credentials()).status_code == 201
        yield c


alice = pytest.fixture(name="alice")(account)
bob = pytest.fixture(name="bob")(account)
