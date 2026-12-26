from conftest import client, credentials


def test_login_logout():
    with client() as c:
        assert c.get("me").status_code == 401
        data = credentials()
        assert (
            c.post(
                "auth/register", json=data, headers={"Origin": "http://wrong.local"}
            ).status_code
            == 403
        )
        assert (
            c.post("auth/register", json=data, headers={"X-Nexboard": ""}).status_code
            == 403
        )
        result = c.post("auth/register", json=data)
        assert result.status_code == 201
        assert "HttpOnly" in result.headers["set-cookie"]
        assert c.get("me").json() == result.json()
        assert (
            c.get("me", headers={"Authorization": "Bearer invalid"}).status_code == 401
        )
        old = dict(c.cookies)
        assert c.post("auth/logout").status_code == 204
        c.cookies.update(old)
        assert c.get("me").status_code == 401
        data["email"] = data["email"].upper()
        assert c.post("auth/register", json=data).status_code == 409
        assert (
            c.post(
                "auth/login", json=data | {"password": credentials()["password"]}
            ).status_code
            == 401
        )
        assert c.post("auth/login", json=data).json() == result.json()
