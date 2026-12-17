import secrets, jwt
from argon2 import PasswordHasher
from fastapi import HTTPException
from .db import *

secret = os.getenv("JWT_SECRET") or secrets.token_hex(32)
hasher = PasswordHasher()
origin = os.getenv("ORIGIN", "http://localhost:3000")


def require(condition, msg="Forbidden", code=403):
    if not condition:
        raise HTTPException(code, msg)


def check(u, p):
    try:
        return hasher.verify(u["password"], p)
    except Exception:
        return False


def issue(c, id, response):
    nonce = secrets.token_hex(24)
    update(c, users, id, session=nonce)
    for key, ttl in [("access", 900), ("refresh", 604800)]:
        token = jwt.encode(
            dict(uid=id, kind=key, nonce=nonce, exp=time.time() + ttl),
            secret,
            algorithm="HS256",
        )
        response.set_cookie(
            key,
            token,
            httponly=True,
            samesite="strict",
            secure=origin.startswith("https"),
            max_age=ttl,
            path="/api/v1",
        )


def current(c, r, key="access"):
    try:
        data = jwt.decode(r.cookies.get(key, ""), secret, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Please sign in")
    u = one(c, users, data["uid"])
    require(
        data["kind"] == key and data["nonce"] == u["session"], "Session expired", 401
    )
    u["role"] = rows(c, ur, ur.c.user == u["id"])[0]["role"]
    return u


def public(u):
    return {k: v for k, v in u.items() if k not in ("password", "session")}


def create_user(c, name, email, password, role):
    id = add(c, users, name=name, email=email.lower(), password=hasher.hash(password))
    add(c, ur, user=id, role=role)
    return id
