"""살암시민 개발 서버

- 정적 파일(index.html, app.js 등)을 그대로 보여주고
- /api/rent 요청이 오면 국토교통부 전월세 실거래가 API를 대신 호출해 동네별로 집계해 돌려줍니다.

API 키는 브라우저에 보내지 않고 이 서버에서만 씁니다. (기획서 6-4)
키는 salamsimin/.env 파일의 MOLIT_API_KEY 또는 같은 이름의 환경 변수에서 읽습니다.
키가 없으면 화면 확인용 "샘플 데이터"를 돌려줍니다.

실행:  python server.py        → http://localhost:5173
"""

import json
import os
import statistics
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", "5173"))
CACHE_DIR = ROOT / "cache"
CACHE_HOURS = 24
MONTHS = 6  # 최근 몇 개월 자료를 볼지

# ---------- 공공 API 정보 ----------
# 공공데이터포털 "국토교통부_○○ 전월세 실거래가 자료"
API_BASE = "https://apis.data.go.kr/1613000"
API_KINDS = {
    "apt": ("RTMSDataSvcAptRent", "getRTMSDataSvcAptRent", "아파트"),
    "rh": ("RTMSDataSvcRHRent", "getRTMSDataSvcRHRent", "연립다세대"),
    "sh": ("RTMSDataSvcSHRent", "getRTMSDataSvcSHRent", "단독/다가구"),
    "offi": ("RTMSDataSvcOffiRent", "getRTMSDataSvcOffiRent", "오피스텔"),
}
# 시군구 코드: 제주시 50110, 서귀포시 50130
REGIONS = {"50110": "제주시", "50130": "서귀포시"}

# 살암시민 집 유형 → 공공 API 종류
HOUSING_TO_KINDS = {
    "oneroom": ["offi", "rh"],  # 원룸·오피스텔 ≈ 오피스텔 + 연립다세대
    "apt": ["apt"],
    "stone": ["sh"],            # 제주 돌집·독채 ≈ 단독/다가구 (돌집만 따로 구분되지는 않음)
    # share(셰어하우스)는 공공 자료가 없음
}

# 동네 → 시군구 코드와 법정동 이름에 들어가는 글자
TOWN_AREAS = {
    "old-jeju": ("50110", ["일도", "이도", "삼도", "용담", "건입"]),
    "nohyeong": ("50110", ["노형", "연동"]),
    "aewol": ("50110", ["애월"]),
    "hallim": ("50110", ["한림"]),
    "hamdeok": ("50110", ["조천"]),   # 함덕리는 조천읍에 속함 → 조천읍 전체 기준
    "sehwa": ("50110", ["구좌"]),     # 세화리는 구좌읍에 속함 → 구좌읍 전체 기준
    "seongsan": ("50130", ["성산"]),
    "seogwipo": ("50130", ["서귀", "서홍", "동홍", "토평", "호근", "법환", "강정", "서호", "신효", "하효", "보목"]),
    "jungmun": ("50130", ["중문", "색달", "대포", "하원", "회수"]),
    "daejeong": ("50130", ["대정"]),
}

# 집계에서 뺄 마을. 바꾼 뒤에는 cache/rent.json 을 지워야 바로 반영됨
# 보성리·구억리: 영어교육도시 계약이 대부분이라 모슬포 쪽 월세보다 훨씬 비싸게 나옴
TOWN_EXCLUDES = {
    "daejeong": ["보성리", "구억리"],
}
TOWN_NOTES = {
    "daejeong": "대정·모슬포는 영어교육도시가 있는 보성리·구억리를 빼고 계산했어요",
}

FIELD_CANDIDATES = {
    "umd": ["umdNm", "법정동"],
    "rent": ["monthlyRent", "월세금액", "월세"],
    "deposit": ["deposit", "보증금액", "보증금"],
}


def load_key():
    key = os.environ.get("MOLIT_API_KEY", "").strip()
    env_file = ROOT / ".env"
    if not key and env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("MOLIT_API_KEY="):
                key = line.split("=", 1)[1].strip().strip('"').strip("'")
    return key


def recent_months(n=MONTHS):
    """지난달부터 거꾸로 n개월 (이번 달은 아직 신고가 덜 됐으므로 제외)"""
    y, m = date.today().year, date.today().month
    out = []
    for _ in range(n):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        out.append(f"{y}{m:02d}")
    return out


def to_number(text):
    if text is None:
        return None
    text = text.strip().replace(",", "")
    try:
        return float(text)
    except ValueError:
        return None


def pick(item, field):
    for name in FIELD_CANDIDATES[field]:
        el = item.find(name)
        if el is not None and el.text is not None:
            return el.text.strip()
    return None


def call_api(key, kind, lawd_cd, ymd):
    service, operation, _ = API_KINDS[kind]
    # 공공데이터포털은 "인코딩 키"(%가 들어 있음)와 "디코딩 키"를 줍니다. 둘 다 받을 수 있게 처리.
    key_param = key if "%" in key else urllib.parse.quote(key, safe="")
    rows, page, total = [], 1, None
    while True:
        query = urllib.parse.urlencode({"LAWD_CD": lawd_cd, "DEAL_YMD": ymd, "pageNo": page, "numOfRows": 1000})
        url = f"{API_BASE}/{service}/{operation}?serviceKey={key_param}&{query}"
        with urllib.request.urlopen(url, timeout=20) as resp:
            body = resp.read()
        try:
            root = ET.fromstring(body)
        except ET.ParseError:
            text = body[:200].decode("utf-8", "replace")
            if "KEY" in text.upper():
                raise RuntimeError("API 키 오류: " + text)
            raise RuntimeError("API 응답을 읽을 수 없음: " + text)
        code = (root.findtext(".//resultCode") or "").strip()
        if code and code not in ("00", "000"):
            msg = (root.findtext(".//resultMsg") or "").strip()
            raise RuntimeError(f"API 오류 {code}: {msg}")
        if root.tag == "OpenAPI_ServiceResponse":  # 키 오류 등은 이 형식으로 옴
            raise RuntimeError("API 키 오류: " + (root.findtext(".//returnAuthMsg") or "인증 실패"))
        for item in root.iter("item"):
            rows.append({
                "umd": pick(item, "umd") or "",
                "rent": to_number(pick(item, "rent")),
                "deposit": to_number(pick(item, "deposit")),
            })
        if total is None:
            total = int(to_number(root.findtext(".//totalCount")) or 0)
        if page * 1000 >= total:
            break
        page += 1
    return rows


def summarize(rows):
    """월세 계약(월세 > 0)만 모아 중앙값과 사분위 범위를 계산"""
    monthly = [r for r in rows if r["rent"] and r["rent"] > 0]
    if not monthly:
        return None
    rents = sorted(r["rent"] for r in monthly)
    deposits = sorted(r["deposit"] for r in monthly if r["deposit"] is not None)
    result = {
        "count": len(rents),
        "medianRent": round(statistics.median(rents)),
        "medianDeposit": round(statistics.median(deposits)) if deposits else None,
    }
    if len(rents) >= 4:
        q = statistics.quantiles(rents, n=4)
        result["rentRange"] = [round(q[0]), round(q[2])]
    return result


def build_live(key):
    months = recent_months()
    raw = {}  # (kind, lawd_cd) -> rows
    errors = []
    for kind in API_KINDS:
        for lawd_cd in REGIONS:
            rows = []
            for ymd in months:
                try:
                    rows.extend(call_api(key, kind, lawd_cd, ymd))
                except (urllib.error.URLError, RuntimeError, ET.ParseError, TimeoutError) as e:
                    errors.append(f"{API_KINDS[kind][2]} {REGIONS[lawd_cd]} {ymd}: {e}")
                    if "키" in str(e):  # 키 문제면 더 불러도 소용없음
                        raise RuntimeError(str(e))
            raw[(kind, lawd_cd)] = rows

    towns = {}
    for town_id, (lawd_cd, patterns) in TOWN_AREAS.items():
        excludes = TOWN_EXCLUDES.get(town_id, [])

        def in_town(r):
            return any(p in r["umd"] for p in patterns) and not any(p in r["umd"] for p in excludes)

        types = {}
        all_rows = []
        for htype, kinds in HOUSING_TO_KINDS.items():
            rows = [r for k in kinds for r in raw.get((k, lawd_cd), []) if in_town(r)]
            all_rows.extend(rows)
            types[htype] = summarize(rows)
        towns[town_id] = {"types": types, "all": summarize(all_rows), "note": TOWN_NOTES.get(town_id)}

    return {
        "source": "live",
        "provider": "국토교통부 전월세 실거래가 (공공데이터포털)",
        "months": [months[-1], months[0]],
        "updatedAt": time.strftime("%Y-%m-%d %H:%M"),
        "errors": errors[:10],
        "towns": towns,
    }


def build_sample():
    """API 키가 없을 때 화면 확인용. 실제 값이 아님."""
    base = {"oneroom": 40, "apt": 70, "stone": 55}
    towns = {}
    for i, town_id in enumerate(TOWN_AREAS):
        types = {}
        for j, (htype, rent) in enumerate(base.items()):
            r = rent + (i * 3 + j * 2) % 15 - 5
            types[htype] = {"count": 10 + i + j, "medianRent": r, "medianDeposit": 500, "rentRange": [r - 8, r + 10]}
        towns[town_id] = {"types": types, "all": {"count": 40 + i, "medianRent": base["oneroom"] + i % 10, "medianDeposit": 500}}
    return {
        "source": "sample",
        "provider": "샘플 데이터 (API 키 없음 · 실제 값 아님)",
        "months": None,
        "updatedAt": time.strftime("%Y-%m-%d %H:%M"),
        "errors": [],
        "towns": towns,
    }


_lock = threading.Lock()


def get_rent_data():
    key = load_key()
    if not key:
        return build_sample()
    CACHE_DIR.mkdir(exist_ok=True)
    cache_file = CACHE_DIR / "rent.json"
    with _lock:
        if cache_file.exists() and time.time() - cache_file.stat().st_mtime < CACHE_HOURS * 3600:
            return json.loads(cache_file.read_text(encoding="utf-8"))
        data = build_live(key)
        if not data["errors"]:  # 일부라도 실패했으면 저장하지 않고 다음에 다시 시도
            cache_file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return data


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # 개발 중에는 항상 새 파일 보기
        super().end_headers()

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/rent":
            return self.send_rent()
        # 키·캐시·서버 코드는 브라우저에 보여주지 않음
        if path.startswith("/.env") or path.startswith("/cache") or path.endswith(".py"):
            self.send_error(404)
            return
        return super().do_GET()

    def send_rent(self):
        try:
            payload, status = get_rent_data(), 200
        except Exception as e:  # 화면이 멈추지 않도록 오류도 JSON으로
            payload, status = {"source": "error", "message": str(e)}, 502
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        sys.stderr.write("[server] " + (fmt % args) + "\n")


if __name__ == "__main__":
    mode = "실거래가 API" if load_key() else "샘플 데이터 (API 키 없음)"
    print(f"살암시민 서버: http://localhost:{PORT}  · 집값 자료: {mode}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
