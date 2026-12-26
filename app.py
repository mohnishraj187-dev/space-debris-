import json, os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from api.analyze import FEATURES, analyze
from api.probability import handler as ProbabilityHandler
from api.events import dataset_events
from api.orbits import live_orbits
from api.telemetry import handler as TelemetryHandler

HTML=Path(__file__).with_name("index.html").read_text()
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/api/telemetry":
            return TelemetryHandler.do_GET(self)
        if self.path == "/api/probability":
            return ProbabilityHandler.do_GET(self)
        if self.path in ("/encounter.js", "/screen-worker.js", "/covariance.js", "/physics.js", "/priority-model.js", "/uncertainty.js", "/lifecycle.js", "/health-ui.js", "/telemetry-view.js"):
            body = Path(__file__).with_name(self.path[1:]).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path=="/api/events":
            body=json.dumps(dataset_events()).encode(); self.send_response(200); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body); return
        if self.path=="/api/orbits":
            body=json.dumps({"orbits":live_orbits(),"source":"CelesTrak public GP/TLE data","refresh_seconds":7200,"note":"Only objects with an exact NORAD ID have live propagated positions."}).encode(); self.send_response(200); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body); return
        self.send_response(200); self.send_header("Content-Type","text/html"); self.end_headers(); self.wfile.write(HTML.encode())
    def do_POST(self):
        if self.path == "/api/probability":
            return ProbabilityHandler.do_POST(self)
        if self.path!="/api/analyze": self.send_error(404); return
        try:
            n=int(self.headers.get("Content-Length",0)); x=json.loads(self.rfile.read(n)); out=analyze({k:float(x[k]) for k in FEATURES})
            body=json.dumps(out).encode(); self.send_response(200); self.send_header("Content-Type","application/json"); self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
        except Exception as e: self.send_error(400,str(e))
    def log_message(self,*args): pass

if __name__=="__main__":
    port=int(os.environ.get("PORT", "8000"))
    print(f"OrbitalGuard running on port {port}")
    HTTPServer(("0.0.0.0",port),Handler).serve_forever()
