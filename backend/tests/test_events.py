def test_expired_listener_cannot_receive_board_events(db, alice, bob):
    board = alice.post("boards", json={"name": "Shared"}).json()
    url = f"boards/{board['id']}"
    member = bob.get("me").json()
    alice.post(url + "/members", json={"email": member["email"]}).raise_for_status()
    with bob.stream("GET", "events", timeout=3) as response:
        lines = response.iter_lines()
        assert [next(lines) for _ in range(3)] == ["event: ready", "data: {}", ""]
        db.execute(
            "UPDATE sessions SET expires_at=now() WHERE user_id=%s", (member["id"],)
        )
        db.commit()
        alice.post(
            url + "/columns", headers={"If-Match": '"1"'}, json={"name": "Проверка"}
        ).raise_for_status()
        assert next(lines) == "event: reset"


def test_shared_board_event(alice, bob):
    board = alice.post("boards", json={"name": "Shared"}).json()
    url = f"boards/{board['id']}"
    with bob.stream("GET", "events", timeout=3) as response:
        assert response.status_code == 200
        lines = response.iter_lines()

        def event():
            return [next(lines) for _ in range(3)]

        assert event() == ["event: ready", "data: {}", ""]
        member = bob.get("me").json()
        alice.post(url + "/members", json={"email": member["email"]}).raise_for_status()
        assert event() == ["event: invalidate", "data: {}", ""]
        alice.post(
            url + "/columns", headers={"If-Match": '"1"'}, json={"name": "Проверка"}
        ).raise_for_status()
        assert event() == ["event: invalidate", "data: {}", ""]
        alice.delete(url + "/members/" + member["id"]).raise_for_status()
        assert event() == ["event: reset", "data: {}", ""]
