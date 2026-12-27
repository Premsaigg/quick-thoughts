# A pretend Notion with one database and one task.
import json, time
from http.server import BaseHTTPRequestHandler, HTTPServer
class H(BaseHTTPRequestHandler):
    def do_POST(self):
        asked = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        ok = self.headers.get('Authorization') == 'Bearer made-up' and self.headers.get('Notion-Version')
        page = {'id': 'a', 'object': 'page', 'created_time': '2026-01-01T00:00:00Z', 'last_edited_time': '2026-01-01T00:00:00Z', 'properties': {
            'Name': {'type': 'title', 'title': [{'plain_text': 'Call the bank'}]}, 'Status': {'type': 'status', 'status': {'name': 'To do'}}, 'Due date': {'type': 'date', 'date': {'start': time.strftime('%Y-%m-%d')}}}}
        tasks = {'id': 't', 'object': 'data_source', 'title': [{'plain_text': 'Tasks'}], 'properties': {'Name': {'type': 'title', 'title': {}}, 'Due date': {'type': 'date', 'date': {}}, 'Minutes': {'type': 'number', 'number': {}},
            'Status': {'type': 'status', 'status': {'options': [{'id': '1', 'name': 'To do'}, {'id': '2', 'name': 'Done'}], 'groups': [{'option_ids': ['1']}, {'option_ids': []}, {'option_ids': ['2']}]}}}}
        found = [page] if not self.path.endswith('search') else [tasks] if b'data_source' in asked else []
        b = json.dumps({**page, 'results': found, 'has_more': False} if ok else {'message': 'no'}).encode()
        self.send_response(200 if ok else 401); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    do_GET = do_PATCH = do_POST
    def log_message(self, *a): pass
HTTPServer(('localhost', 8765), H).serve_forever()
