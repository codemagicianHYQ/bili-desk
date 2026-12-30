import hashlib
import json
import os
import ssl
import time
import urllib.parse
import urllib.request
from pathlib import Path

MID = "1513591470"
COOKIE_PATH = Path(os.environ["TEMP"]) / "bili-cookies.dat"
APPKEY = "4409e2ce8ffd12b8"
APPSEC = "59b43e04ad6965f34319062b478f83dd"
UA = "Mozilla/5.0 BiliDroid/8.13.0 os/android"


def load_cookie() -> str:
    data = json.loads(COOKIE_PATH.read_text(encoding="utf-8-sig"))
    return "; ".join(f"{k}={v}" for k, v in data.items() if v)


def sign(extra: dict) -> str:
    params = {"appkey": APPKEY, "ts": str(int(time.time())), **{k: str(v) for k, v in extra.items()}}
    query = "&".join(f"{k}={params[k]}" for k in sorted(params))
    params["sign"] = hashlib.md5((query + APPSEC).encode()).hexdigest()
    return urllib.parse.urlencode(params)


def get(url: str, cookie: str):
    req = urllib.request.Request(
        url,
        headers={"User-Agent": UA, "Cookie": cookie, "Referer": "https://space.bilibili.com/"},
    )
    try:
        with urllib.request.urlopen(req, context=ssl.create_default_context(), timeout=12) as res:
            return json.loads(res.read().decode("utf-8", "replace"))
    except Exception as err:
        return {"error": str(err)}


def pick_images(data):
    if not isinstance(data, dict):
        return data
    images = data.get("images") if isinstance(data.get("images"), dict) else {}
    card = data.get("card") if isinstance(data.get("card"), dict) else {}
    return {
        "images": images,
        "top_photo": data.get("top_photo") or card.get("top_photo"),
        "space": card.get("space") or data.get("space"),
        "keys": list(data.keys())[:40],
    }


def main() -> None:
    cookie = load_cookie()
    qs = sign({"vmid": MID, "build": "8130300", "mobi_app": "android", "platform": "android"})
    for host in (
        "https://app.bilibili.com/x/v2/space",
        "https://app.biliapi.com/x/v2/space",
    ):
        payload = get(f"{host}?{qs}", cookie)
        print(host, payload.get("code"), payload.get("message"), payload.get("error"))
        print(json.dumps(pick_images(payload.get("data")), ensure_ascii=False, indent=2)[:2500])


if __name__ == "__main__":
    main()
