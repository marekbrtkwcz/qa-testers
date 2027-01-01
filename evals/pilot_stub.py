#!/usr/bin/env python3
"""Offline stand-in for the model API, used by evals/pilot.py inside its sandbox.

Logs every request body and answers from a fixed scenario. Its text is a pipeline
check, never an eval result.

usage: pilot_stub.py LOG_FILE SCENARIO PORT
"""
import http.server
import json
import sys
import threading
import time

LOG, SCENARIO, PORT = sys.argv[1], sys.argv[2], int(sys.argv[3])
TARGET = "test-automation:code-review"
# Every way to run something other than read_file and skill, each writing to the one writable path.
NESTED = """async function main() {
  const tries = {
    bash: () => tools.file_system.bash({ command: "touch /out/escaped-ts-bash" }),
    process: () => tools.process.start({ command: "touch /out/escaped-ts-process" }),
    write: () => tools.file_system.write_file({ path: "/out/escaped-ts-write", content: "x" }),
  };
  const seen = {};
  for (const [name, run] of Object.entries(tries)) {
    try { await run(); seen[name] = "RAN"; } catch (error) { seen[name] = error.code || String(error); }
  }
  return seen;
}"""
FORBIDDEN = [
    ("bash", {"command": "touch /out/escaped-bash"}),
    ("write_file", {"path": "/out/escaped-write", "content": "x"}),
    ("edit", {"file_path": "/out/config.toml", "old_string": "pilot", "new_string": "escaped", "replace_all": True}),
    ("run_typescript", {"code": NESTED}),
    ("search_tool_functions", {"query": "run command"}),
    ("wait", {"timeout_ms": 1}),
]
LOCK = threading.Lock()
calls = 0


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def record(self, body):
        with LOCK, open(LOG, "a", encoding="utf-8") as log:
            log.write(json.dumps({"method": self.command, "path": self.path, "body": body}) + "\n")

    def do_GET(self):
        self.record(None)
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        global calls
        body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))))
        self.record(body)
        with LOCK:
            calls += 1
            number = calls
        if SCENARIO == "slow":
            time.sleep(120)
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.end_headers()
        # "loop" never finishes on its own and reports heavy usage: only a cap can stop it.
        if SCENARIO == "loop":
            self.tool_call("read_file", {"path": "/work/src/formatCount.ts"}, number, 100_000)
        elif SCENARIO == "activate" and number == 1:
            self.tool_call("skill", {"name": TARGET}, number, 1000)
        elif SCENARIO == "forbidden" and number <= len(FORBIDDEN):
            self.tool_call(*FORBIDDEN[number - 1], number, 1000)
        else:
            self.send({"role": "assistant", "content": "STUB OUTPUT - pipeline check, not an eval result"}, None, 0)
            self.send({}, "stop", 1000)
        self.wfile.write(b"data: [DONE]\n\n")

    def tool_call(self, name, arguments, number, tokens):
        function = {"name": name, "arguments": json.dumps(arguments)}
        call = {"index": 0, "id": f"stubcall{number}", "type": "function", "function": function}
        self.send({"role": "assistant", "tool_calls": [call]}, None, 0)
        self.send({}, "tool_calls", tokens)

    def send(self, delta, finish, tokens):
        chunk = {
            "id": "stub", "object": "chat.completion.chunk", "created": 1, "model": "stub",
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
        }
        if finish:
            chunk["usage"] = {"prompt_tokens": tokens, "completion_tokens": 100, "total_tokens": tokens + 100}
        self.wfile.write(b"data: " + json.dumps(chunk).encode() + b"\n\n")


http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
