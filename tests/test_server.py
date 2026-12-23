import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from WealthDashboard import create_server


class WealthServerTests(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.data_file = Path(self.tmp_dir.name) / "data" / "wealth-data.json"
        self.httpd, self.store = create_server(port=0, data_file=self.data_file)
        self.port = self.httpd.server_address[1]
        self.base_url = f"http://127.0.0.1:{self.port}"
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join(timeout=2)
        self.tmp_dir.cleanup()

    def _open(self, req):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(req, timeout=5)

    def _request_json(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        with self._open(req) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))

    def test_initial_schema_and_health(self):
        status, health = self._request_json("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertTrue(health["ok"])
        self.assertTrue(self.data_file.exists())

        status, data = self._request_json("GET", "/api/data")
        self.assertEqual(status, 200)
        self.assertEqual(data["household"]["name"], "My Household")
        self.assertFalse(data["settings"]["setupComplete"])
        self.assertEqual(data["accounts"], [])
        self.assertEqual(data["properties"], [])
        self.assertEqual(data["debts"], [])

    def test_put_persists_atomically_and_creates_backup(self):
        _, data = self._request_json("GET", "/api/data")
        data["household"]["name"] = "Taylor Household"
        data["settings"]["setupComplete"] = True
        data["accounts"] = [
            {
                "id": "acc-1",
                "name": "Workplace Pension",
                "provider": "Example Provider",
                "owner": "member_1",
                "category": "pension",
                "valuationMode": "balance",
                "balance": 125000,
                "shares": 0,
                "sharePrice": 0,
                "priceUnit": "GBP",
                "notes": "",
                "archived": False,
            }
        ]

        status, saved = self._request_json("PUT", "/api/data?backup=force", data)
        self.assertEqual(status, 200)
        self.assertEqual(saved["household"]["name"], "Taylor Household")
        self.assertTrue(saved["settings"]["setupComplete"])
        self.assertEqual(saved["accounts"][0]["balance"], 125000)

        _, reloaded = self._request_json("GET", "/api/data")
        self.assertEqual(reloaded["accounts"][0]["balance"], 125000)

        status, backups = self._request_json("GET", "/api/backups")
        self.assertEqual(status, 200)
        self.assertGreaterEqual(len(backups["backups"]), 1)

    def test_put_persists_debts_and_rejects_invalid_debts(self):
        _, data = self._request_json("GET", "/api/data")
        data["debts"] = [
            {
                "id": "debt-1",
                "name": "Example Credit Card",
                "provider": "Example Bank",
                "owner": "member_1",
                "debtType": "credit_card",
                "balance": 4500,
                "apr": 24.9,
            }
        ]
        status, saved = self._request_json("PUT", "/api/data", data)
        self.assertEqual(status, 200)
        self.assertEqual(len(saved["debts"]), 1)
        self.assertEqual(saved["debts"][0]["apr"], 24.9)

        _, reloaded = self._request_json("GET", "/api/data")
        self.assertEqual(reloaded["debts"][0]["name"], "Example Credit Card")

        bad_payload = dict(data, debts="not-a-list")
        req = urllib.request.Request(
            f"{self.base_url}/api/data",
            data=json.dumps(bad_payload).encode("utf-8"),
            method="PUT",
            headers={"Content-Type": "application/json"},
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._open(req)
        self.assertEqual(ctx.exception.code, 400)

    def test_put_rejects_invalid_payload(self):
        req = urllib.request.Request(
            f"{self.base_url}/api/data",
            data=json.dumps({"accounts": "not-a-list"}).encode("utf-8"),
            method="PUT",
            headers={"Content-Type": "application/json"},
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._open(req)
        self.assertEqual(ctx.exception.code, 400)

    def test_serves_static_index(self):
        with self._open(f"{self.base_url}/") as resp:
            self.assertEqual(resp.status, 200)
            html = resp.read().decode("utf-8")
            self.assertIn("Net Wealth Dashboard", html)
            self.assertIn("setup-overlay", html)


if __name__ == "__main__":
    unittest.main()
