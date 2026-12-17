import io
import json
import sys
import traceback
from pathlib import Path

SUPPORT = Path(__file__).resolve().parent
TOOLS = SUPPORT.parents[1] / "tools"


def run(request):
    stdin, stdout = sys.stdin, sys.stdout
    path = sys.path
    output = io.StringIO()
    try:
        sys.path = [str(SUPPORT), str(TOOLS), *path]
        sys.stdin = io.StringIO(request["input"])
        sys.stdout = output
        exec(compile(request["script"], "<test>", "exec"), {"__name__": "__main__"})
        return {"ok": True, "stdout": output.getvalue()}
    except BaseException:
        return {"ok": False, "error": traceback.format_exc()}
    finally:
        sys.stdin, sys.stdout = stdin, stdout
        sys.path = path


for line in sys.stdin:
    response = run(json.loads(line))
    sys.__stdout__.write(json.dumps(response) + "\n")
    sys.__stdout__.flush()
