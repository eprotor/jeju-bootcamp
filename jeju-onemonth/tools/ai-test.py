"""살암시민 AI 테스트 서버: 대화창(#/chat)과 추천 카드 (내 컴퓨터에서만 써요)

  python tools/ai-test.py serve        테스트 서버를 열어요: http://127.0.0.1:8127/
  python tools/ai-test.py wait         화면에서 온 요청을 하나 기다렸다가 보여 줘요 (AI 역할이 써요)
  python tools/ai-test.py answer <id>  표준 입력으로 받은 답(JSON)을 화면에 돌려줘요 (AI 역할이 써요)
  python tools/ai-test.py stop         AI 역할에게 그만하라고 알려요

서버는 화면 파일을 그대로 보여 주되, config.js만 "연결함" 설정으로 바꿔서 내보내요.
그래서 GitHub에 올라간 config.js는 "연결 안 함"인 채로 둘 수 있어요. API 키는 쓰지 않아요.
"""
import json, os, sys, time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOX = os.path.join(ROOT, ".ai-test")              # .gitignore에 있어요
INBOX, WORK, OUTBOX, STOP = (os.path.join(BOX, n) for n in ("inbox", "working", "outbox", "stop"))
PORT, WAIT = 8127, 170                            # 화면은 170초까지 답을 기다려요
CONFIG = """// 테스트 서버가 만들어 주는 설정이에요. 파일로는 없어요.
window.SALAM_AI = { on: true, endpoint: "/recommend", model: "local-subagent", systemPrompt: "prompts/system-prompt.md", timeoutMs: %d };
""" % ((WAIT + 5) * 1000)


def ready():
    for d in (INBOX, WORK, OUTBOX):
        os.makedirs(d, exist_ok=True)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (time.strftime("%H:%M:%S"), fmt % args))

    def send(self, code, body, kind="application/json; charset=utf-8"):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def end_headers(self):
        if not self.path.startswith("/recommend"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.split("?")[0] == "/config.js":
            return self.send(200, CONFIG, "text/javascript; charset=utf-8")
        if self.path.startswith("/.ai-test") or self.path.startswith("/salamsimin/.env"):
            return self.send(404, "{}")
        super().do_GET()

    def do_POST(self):
        if self.path != "/recommend":
            return self.send(404, "{}")
        body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8")
        try:
            json.loads(body)
        except ValueError:
            return self.send(400, "{}")
        rid = "%d" % (time.time() * 1000)
        with open(os.path.join(INBOX, rid + ".json"), "w", encoding="utf-8") as f:
            f.write(body)
        out, end = os.path.join(OUTBOX, rid + ".json"), time.time() + WAIT
        while time.time() < end:
            if os.path.exists(out):
                with open(out, encoding="utf-8") as f:
                    return self.send(200, f.read())
            time.sleep(0.3)
        for d in (INBOX, WORK):  # 답이 늦으면 요청을 거둬요
            try:
                os.remove(os.path.join(d, rid + ".json"))
            except OSError:
                pass
        self.send(504, '{"error":"AI 역할이 제때 답하지 못했어요"}')


def serve():
    ready()
    for d in (INBOX, WORK, OUTBOX):  # 지난번에 남은 요청을 치워요
        for n in os.listdir(d):
            os.remove(os.path.join(d, n))
    if os.path.exists(STOP):
        os.remove(STOP)
    print("살암시민 AI 테스트 서버: 대화창 http://127.0.0.1:%d/#/chat · 추천 카드 http://127.0.0.1:%d/#/want/1" % (PORT, PORT), flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=ROOT)).serve_forever()


def wait(seconds=100):
    ready()
    end = time.time() + seconds
    while time.time() < end:
        if os.path.exists(STOP):
            return print("STOP")
        names = sorted(n for n in os.listdir(INBOX) if n.endswith(".json"))
        if names:
            os.replace(os.path.join(INBOX, names[0]), os.path.join(WORK, names[0]))
            with open(os.path.join(WORK, names[0]), encoding="utf-8") as f:
                req = json.load(f)
            print("ID " + names[0][:-5])
            return print(json.dumps(req.get("request"), ensure_ascii=False))
        time.sleep(0.5)
    print("NONE")


def answer(rid):
    ready()
    data = json.loads(sys.stdin.read())  # JSON이 아니면 여기서 멈춰요
    tmp = os.path.join(OUTBOX, rid + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, os.path.join(OUTBOX, rid + ".json"))
    print("보냈어요:", rid)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")
    cmd = sys.argv[1] if len(sys.argv) > 1 else "serve"
    if cmd == "serve":
        serve()
    elif cmd == "wait":
        wait()
    elif cmd == "answer":
        answer(sys.argv[2])
    elif cmd == "stop":
        ready()
        open(STOP, "w").close()
        print("그만하라고 알렸어요")
