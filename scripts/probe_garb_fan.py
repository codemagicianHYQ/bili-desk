import json
import os
import ssl
import urllib.request
from pathlib import Path

MID = "1513591470"
COOKIE_PATH = Path(os.environ["TEMP"]) / "bili-cookies.dat"
UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36"


def load_cookie() -> str:
    data = json.loads(COOKIE_PATH.read_text(encoding="utf-8-sig"))
    return "; ".join(f"{k}={v}" for k, v in data.items() if v)


def get(url: str, cookie: str):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Cookie": cookie,
            "Referer": f"https://space.bilibili.com/{MID}",
        },
    )
    with urllib.request.urlopen(req, context=ssl.create_default_context(), timeout=12) as res:
        return json.loads(res.read().decode("utf-8", "replace"))


def brief(obj, depth=0):
    if depth > 3:
        return "..."
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k in {"properties", "item", "fan", "index", "card_bg"} or "img" in k or "bg" in k or "image" in k:
                out[k] = brief(v, depth + 1)
            elif isinstance(v, (str, int, float, bool)) or v is None:
                if isinstance(v, str) and ("http" in v or v.endswith((".jpg", ".png", ".webp"))):
                    out[k] = v
            elif isinstance(v, dict):
                nested = brief(v, depth + 1)
                if nested:
                    out[k] = nested
        return out
    if isinstance(obj, list):
        return [brief(x, depth + 1) for x in obj[:4]]
    return obj


def main() -> None:
    cookie = load_cookie()
    for part in ("space_bg", "skin"):
        payload = get(
            f"https://api.bilibili.com/x/garb/user/equip?part={part}&mid={MID}",
            cookie,
        )
        print(part, json.dumps(brief(payload.get("data")), ensure_ascii=False, indent=2)[:4000])


if __name__ == "__main__":
    main()
