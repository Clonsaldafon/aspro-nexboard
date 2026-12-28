import os
from urllib.parse import urlsplit

import httpx
from conftest import client, credentials


def test_mobile_cannot_cross_authentication_boundaries():
    with client() as web, client() as native:
        data = credentials()
        web.post("auth/register", json=data).raise_for_status()
        assert native.post("mobile/login", json=data).status_code == 403
        del native.headers["Origin"]
        assert (
            native.post(
                "mobile/login", json=data, headers={"X-Nexboard": ""}
            ).status_code
            == 403
        )
        login = native.post("mobile/login", json=data)
        assert login.status_code == 200
        assert "no-store" in login.headers.get("cache-control", "")
        assert not native.cookies
        token = login.json()["token"]
        name, cookie = next(iter(web.cookies.items()))
        native.headers["Authorization"] = "Mobile " + cookie
        assert native.get("me").status_code == 401
        native.headers["Authorization"] = "Bearer " + token
        assert native.get("me").status_code == 401
        native.headers["Authorization"] = "Mobile " + token
        assert native.get("me").status_code == 200
        assert native.post("tokens", json={"name": "denied"}).status_code in (401, 403)
        native.cookies.set(name, cookie)
        assert native.get("me").status_code == 401
        web.cookies.clear()
        web.cookies.set(name, token)
        assert web.get("me").status_code == 401
        web.cookies.set(name, "mobile:" + token)
        assert web.get("me").status_code == 401
        headers = {
            "Host": urlsplit(os.environ["PUBLIC_ORIGIN"]).netloc,
            "Authorization": "Mobile " + token,
        }
        assert httpx.post("http://web/mcp", headers=headers, json={}).status_code == 401


def test_mobile_logout_is_local_to_session():
    with client() as native, client() as web:
        data = credentials()
        web.post("auth/register", json=data).raise_for_status()
        del native.headers["Origin"]
        login = native.post("mobile/login", json=data)
        native.headers["Authorization"] = "Mobile " + login.json()["token"]
        with native.stream("GET", "events", timeout=4) as stream:
            lines = stream.iter_lines()
            assert [next(lines) for _ in range(3)] == ["event: ready", "data: {}", ""]
            assert native.post("auth/logout").status_code == 204
            assert [next(lines) for _ in range(3)] == ["event: reset", "data: {}", ""]
        assert native.get("me").status_code == 401
        assert web.get("me").status_code == 200


def test_login_rate_limit_is_shared():
    with client() as c:
        # Invalid body avoids invoking password hashing 30 times.
        for _ in range(30):
            assert c.post("auth/login", json={}).status_code == 422
        del c.headers["Origin"]
        assert c.post("mobile/login", json=credentials()).status_code == 429


def test_mobile_sharing_and_revocation_hide_placements_and_threads(alice):
    with client() as native:
        del native.headers["Origin"]
        login = native.post("mobile/register", json=credentials())
        assert login.status_code == 201
        member = login.json()["user"]
        native.headers["Authorization"] = "Mobile " + login.json()["token"]
        private = alice.post("boards", json={"name": "Private roadmap"}).json()
        shared = alice.post("boards", json={"name": "Sprint"}).json()
        url = f"boards/{shared['id']}"
        task = alice.post(
            "tasks",
            json={
                "title": "Shared item",
                "placement": {
                    "board_id": private["id"],
                    "column_id": private["columns"][0]["id"],
                },
            },
        ).json()
        detail = f"tasks/{task['id']}"
        added = alice.post(
            url + "/placements",
            json={
                "task_id": task["id"],
                "layout_version": shared["layout_version"],
                "column_id": shared["columns"][0]["id"],
            },
        ).json()
        thread = url + "/placements/" + added["placement"]["id"] + "/comments"
        assert native.get(url).status_code == 404
        assert native.get(detail).status_code == 404
        alice.post(url + "/members", json={"email": member["email"]}).raise_for_status()
        for path in ["boards", url, "tasks", detail]:
            response = native.get(path)
            assert response.status_code == 200
            assert private["id"] not in response.text
            assert private["name"] not in response.text
        assert len(native.get(detail).json()["placements"]) == 1
        native.post(thread, json={"body": "Hello"}).raise_for_status()
        assert alice.get(thread).json()[0]["body"] == "Hello"
        card = native.get(url).json()["columns"][0]["cards"][0]
        assert card["comment_count"] == 1
        with native.stream("GET", "events", timeout=4) as stream:
            lines = stream.iter_lines()
            assert [next(lines) for _ in range(3)] == ["event: ready", "data: {}", ""]
            alice.delete(url + "/members/" + member["id"]).raise_for_status()
            assert [next(lines) for _ in range(3)] == ["event: reset", "data: {}", ""]
        for path in [url, detail, thread]:
            assert native.get(path).status_code == 404
        assert native.post(thread, json={"body": "Denied"}).status_code == 404


def test_expired_mobile_session_loses_access_to_stream(db):
    with client() as native:
        del native.headers["Origin"]
        response = native.post("mobile/register", json=credentials())
        response.raise_for_status()
        session = response.json()
        native.headers["Authorization"] = "Mobile " + session["token"]
        with native.stream("GET", "events", timeout=20) as stream:
            lines = stream.iter_lines()
            assert [next(lines) for _ in range(3)] == ["event: ready", "data: {}", ""]
            db.execute(
                "UPDATE sessions SET expires_at=now() WHERE user_id=%s",
                (session["user"]["id"],),
            )
            db.commit()
            assert [next(lines) for _ in range(3)] == ["event: reset", "data: {}", ""]
        assert native.get("boards").status_code == 401
