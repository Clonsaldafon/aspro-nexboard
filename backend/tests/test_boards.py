def version(n):
    return {"If-Match": f'"{n}"'}


def test_column_order_and_permissions(alice, bob):
    assert alice.post("boards", json={"name": "  "}).status_code == 422
    result = alice.post("boards", json={"name": " Спринт "})
    assert result.status_code == 201
    board = result.json()
    url = f"boards/{board['id']}"
    assert board["name"] == "Спринт"
    assert [c["name"] for c in board["columns"]] == [
        "К выполнению",
        "В работе",
        "Готово",
    ]
    assert bob.get(url).status_code == 404
    member = bob.get("me").json()
    assert (
        alice.post(url + "/members", json={"email": member["email"]}).status_code == 201
    )
    assert bob.get(url).json()["role"] == "member"
    cols = url + "/columns"
    assert bob.post(cols, headers=version(1), json={"name": "X"}).status_code == 403
    response = alice.post(cols, headers=version(1), json={"name": "Проверка"})
    assert response.status_code == 201
    last = response.json()["columns"][-1]
    assert alice.post(cols, headers=version(1), json={"name": "Y"}).status_code == 409
    anchor = board["columns"][2]["id"]
    target = cols + "/" + last["id"]
    changed = alice.patch(
        target, headers=version(2), json={"before_column_id": anchor}
    ).json()
    assert changed["columns"][2]["name"] == "Проверка"
    assert alice.delete(target, headers=version(3)).status_code == 204
    assert (
        alice.patch(url, headers=version(4), json={"name": "Новая"}).status_code == 200
    )
    assert alice.delete(url, headers=version(5)).status_code == 204
    assert bob.get(url).status_code == 404
