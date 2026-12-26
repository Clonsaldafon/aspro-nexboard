def test_members_email_scope(alice, bob):
    alice_email = alice.get("me").json()["email"]
    member = bob.get("me").json()
    board = alice.post("boards", json={"name": "Team"}).json()
    path = f"boards/{board['id']}"
    assert board["is_shared"] is False
    members_url = path + "/members"
    assert bob.get(members_url).status_code == 404
    invited = alice.post(members_url, json={"email": member["email"]})
    assert invited.status_code == 201
    assert invited.json() == {**member, "role": "member"}
    for client in (alice, bob):
        members = client.get(members_url).json()
        assert {m["email"] for m in members} == {alice_email, member["email"]}
        snapshot = client.get(path).json()
        assert snapshot["is_shared"] is True
        assert alice_email not in str(snapshot) and member["email"] not in str(snapshot)
    assert alice.delete(f"{members_url}/{member['id']}").status_code == 204
    after = bob.get(members_url)
    assert after.status_code == 404 and alice_email not in after.text


def test_visible_placements_and_sharing_follow_access(alice, bob):
    a, b = [alice.post("boards", json={"name": name}).json() for name in ("A", "B")]
    member = bob.get("me").json()
    task = alice.post("tasks", json={"title": "Общий заголовок"}).json()
    for board in (a, b):
        alice.post(
            f"boards/{board['id']}/placements",
            json={
                "task_id": task["id"],
                "column_id": board["columns"][0]["id"],
                "layout_version": 1,
            },
        ).raise_for_status()

    def count(client):
        snapshot = client.get(f"boards/{a['id']}").json()
        return snapshot["columns"][0]["cards"][0]["visible_board_count"]

    assert count(alice) == 2
    for board, expected in ((a, 1), (b, 2)):
        alice.post(
            f"boards/{board['id']}/members", json={"email": member["email"]}
        ).raise_for_status()
        assert count(bob) == expected
    alice.delete(f"boards/{b['id']}/members/{member['id']}").raise_for_status()
    assert count(bob) == 1
    assert {row["name"]: row["is_shared"] for row in alice.get("boards").json()} == {
        "A": True,
        "B": False,
    }


def test_reorder_preserves_column_colors_and_rejects_stale_order(alice):
    board = alice.post("boards", json={"name": "Цвета"}).json()
    path = f"boards/{board['id']}"
    board = alice.post(
        path + "/columns", json={"name": "Проверка"}, headers={"If-Match": '"1"'}
    ).json()
    colors = {col["id"]: col["color_index"] for col in board["columns"]}
    assert list(colors.values()) == [0, 1, 2, 3]
    ids = list(colors)
    target = path + "/columns/" + ids[-1]
    headers = {"If-Match": '"2"'}
    assert (
        alice.patch(
            target, json={"before_column_id": ids[0]}, headers=headers
        ).status_code
        == 200
    )
    assert (
        alice.patch(
            target, json={"before_column_id": None}, headers=headers
        ).status_code
        == 409
    )
    cols = alice.get(path).json()["columns"]
    assert [c["id"] for c in cols] == [ids[-1], *ids[:-1]]
    assert [c["position"] for c in cols] == list(range(4))
    assert {c["id"]: c["color_index"] for c in cols} == colors
