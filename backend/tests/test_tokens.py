import hashlib
import re
from concurrent.futures import ThreadPoolExecutor
from time import monotonic

import httpx


def issue(client):
    response = client.post("tokens", json={"name": " Codex "})
    assert response.status_code == 201
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def test_pat_lifecycle(alice, bob, db):
    token = issue(alice)
    secret = token.pop("secret")
    assert bool(re.fullmatch(r"nb_[A-Za-z0-9_-]{43}", secret))
    assert token["name"] == "Codex" and len(token["prefix"]) == 10
    assert alice.get("tokens").json() == [token]
    assert not bob.get("tokens").json()
    path = "tokens/" + token["id"]
    assert bob.delete(path).status_code == 404
    row = db.execute(
        "SELECT secret_hash,expires_at-created_at FROM personal_access_tokens WHERE id=%s",
        (token["id"],),
    ).fetchone()
    assert row[0] == hashlib.sha256(secret.encode()).hexdigest()
    assert row[1].days == 30
    headers = {"Authorization": "Bearer " + secret}
    with httpx.Client(base_url=alice.base_url, headers=headers) as agent:
        assert agent.get("me").json() == alice.get("me").json()
        assert agent.get("tokens").status_code == 403
        assert agent.post("tokens", json={"name": "x"}).status_code == 403
        assert agent.delete(path).status_code == 403
        assert agent.post("tasks", json={"title": "Inbox"}).status_code == 201
        assert (
            agent.get("tasks", params={"scope": "inbox"}).json()["items"][0]["title"]
            == "Inbox"
        )
        assert agent.get("tasks", params={"unexpected": 1}).status_code == 422
        assert agent.get("me", headers={"Authorization": ""}).status_code == 401
    assert bob.get("me", headers=headers).json() == alice.get("me").json()
    assert alice.delete(path).status_code == 204
    assert alice.get("me", headers=headers).status_code == 401
    assert alice.get("tokens").json()[0]["revoked_at"]
    assert alice.get("me").status_code == 200


def test_expired_pat(alice, db):
    token = issue(alice)
    db.execute(
        "UPDATE personal_access_tokens SET expires_at=now() WHERE id=%s", (token["id"],)
    )
    db.commit()
    assert (
        alice.get(
            "boards", headers={"Authorization": "Bearer " + token["secret"]}
        ).status_code
        == 401
    )


def test_date_format(alice):
    h = {"Authorization": "Bearer " + issue(alice)["secret"]}
    for value in (86400, "86400", "2026-12-30T00:00:00", "2026-02-29"):
        result = alice.post(
            "tasks", headers=h, json={"title": "Date", "due_date": value}
        )
        assert result.status_code == 422


def test_pat_board_boundaries(alice, bob):
    board = alice.post("boards", json={"name": "Private"}).json()
    path = f"boards/{board['id']}"
    task = alice.post(
        "tasks",
        json={
            "title": "Private task",
            "placement": {
                "board_id": board["id"],
                "column_id": board["columns"][0]["id"],
            },
        },
    ).json()
    url = f"tasks/{task['id']}"
    h = {"Authorization": "Bearer " + issue(bob)["secret"]}
    assert bob.get(path, headers=h).status_code == 404
    assert bob.get(url, headers=h).status_code == 404
    member = alice.post(
        path + "/members", json={"email": bob.get("me").json()["email"]}
    )
    assert member.status_code == 201
    assert bob.get(path, headers=h).status_code == 200
    assert (
        bob.patch(url, json={"title": "Renamed", "version": 1}, headers=h).status_code
        == 200
    )
    assert bob.post("boards", json={"name": "Nope"}, headers=h).status_code == 403
    assert bob.get(path + "/members", headers=h).status_code == 403
    assert alice.delete(f"{path}/members/{member.json()['id']}").status_code == 204
    assert bob.get(url, headers=h).status_code == 404
    assert bob.get(path, headers=h).status_code == 404


def test_waiting_publication_loses_access_on_revocation(alice, bob, db):
    source = alice.post("boards", json={"name": "Shared"}).json()
    target = bob.post("boards", json={"name": "Target"}).json()
    members = f"boards/{source['id']}/members"
    peer = bob.get("me").json()
    alice.post(members, json={"email": peer["email"]}).raise_for_status()
    task = alice.post(
        "tasks",
        json={
            "title": "Lock",
            "placement": {
                "board_id": source["id"],
                "column_id": source["columns"][0]["id"],
            },
        },
    ).json()
    headers = {"Authorization": "Bearer " + issue(bob)["secret"]}
    db.execute("SELECT id FROM tasks WHERE id=%s FOR UPDATE", (task["id"],))
    with ThreadPoolExecutor(max_workers=1) as pool:
        waiting = pool.submit(
            bob.post,
            f"boards/{target['id']}/placements",
            headers=headers,
            json={
                "task_id": task["id"],
                "column_id": target["columns"][0]["id"],
                "layout_version": 1,
            },
        )
        try:
            deadline = monotonic() + 3
            while not db.execute("""SELECT EXISTS (
                SELECT FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))
            )""").fetchone()[0]:
                assert monotonic() < deadline, (
                    "Publication did not wait for the task lock"
                )
            alice.delete(members + "/" + peer["id"]).raise_for_status()
        finally:
            db.rollback()
        assert waiting.result().status_code == 404
