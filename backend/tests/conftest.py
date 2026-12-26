import os
import secrets
from uuid import uuid4

import httpx
import pytest


def client():
    return httpx.Client(
        base_url="http://api:8000/api/v1/",
        headers={"Origin": os.environ["PUBLIC_ORIGIN"], "X-Nexboard": "1"},
    )


def credentials():
    return {"email": f"{uuid4()}@example.org", "password": secrets.token_urlsafe()}


def account():
    with client() as c:
        assert c.post("auth/register", json=credentials()).status_code == 201
        yield c


alice = pytest.fixture(name="alice")(account)
bob = pytest.fixture(name="bob")(account)
