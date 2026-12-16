"""실거래가를 집계해 새 화면(../index.html)의 <script id="rent"> 안에 넣어요.

GitHub Pages에는 서버가 없어서, 집계한 값만 화면에 담아 둬요. 인증키는 이 컴퓨터의 .env에서만 읽어요.
한 달에 한 번쯤 다시 실행해요:  python export_rent.py
"""

import json
import re
import sys
import time
from pathlib import Path

from server import API_KINDS, REGIONS, TOWN_AREAS, TOWN_EXCLUDES, call_api, load_key, recent_months, summarize

PAGE = Path(__file__).resolve().parent.parent / "index.html"
MIN_COUNT = 5  # 이보다 적으면 중간값을 보여 주지 않아요


def fetch(key, kind, region, month):
    for wait in (2, 5, None):
        try:
            return call_api(key, kind, region, month)
        except Exception as e:
            if wait is None:
                # 오류 내용에 주소(키)가 섞일 수 있어서 종류만 알려요
                sys.exit(f"불러오지 못했어요: {API_KINDS[kind][2]} {REGIONS[region]} {month} ({type(e).__name__})")
            time.sleep(wait)


def main():
    key = load_key()
    if not key:
        sys.exit("salamsimin/.env에 MOLIT_API_KEY가 없어요.")
    months = recent_months()
    raw = {(k, r): [row for m in months for row in fetch(key, k, r, m)] for k in API_KINDS for r in REGIONS}
    towns = {}
    for town, (region, names) in TOWN_AREAS.items():
        out = TOWN_EXCLUDES.get(town, [])
        towns[town] = {}
        for kind in API_KINDS:
            rows = [r for r in raw[(kind, region)] if any(n in r["umd"] for n in names) and not any(n in r["umd"] for n in out)]
            s = summarize(rows)
            if s and s["count"] >= MIN_COUNT:
                towns[town][kind] = {"rent": s["medianRent"], "range": s["rentRange"], "deposit": s["medianDeposit"], "count": s["count"]}
            else:
                towns[town][kind] = {"count": s["count"] if s else 0}
    data = {"from": months[-1], "to": months[0], "checked": time.strftime("%Y-%m-%d"), "towns": towns}

    page = PAGE.read_bytes().decode("utf-8")
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    page, n = re.subn(r'(<script type="application/json" id="rent">).*?(</script>)', lambda m: m[1] + body + m[2], page, flags=re.S)
    if n != 1:
        sys.exit("index.html에서 rent 자리를 찾지 못했어요.")
    PAGE.write_bytes(page.encode("utf-8"))
    print(f"{months[-1]}~{months[0]} 집계를 넣었어요.")
    for t, kinds in towns.items():
        print(t, {k: (v.get("rent"), v["count"]) for k, v in kinds.items()})


if __name__ == "__main__":
    main()
