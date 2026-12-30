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

    def test_module_toggles_persist_and_preserve_data(self):
        # Simulate finishing setup with optional modules disabled
        _, data = self._request_json("GET", "/api/data")
        data["settings"]["setupComplete"] = True
        data["settings"]["retirementEnabled"] = False
        data["settings"]["propertiesEnabled"] = False
        data["settings"]["debtsEnabled"] = False
        status, saved = self._request_json("PUT", "/api/data", data)
        self.assertEqual(status, 200)
        self.assertFalse(saved["settings"]["retirementEnabled"])
        self.assertFalse(saved["settings"]["propertiesEnabled"])
        self.assertFalse(saved["settings"]["debtsEnabled"])

        # Re-enable all optional modules later and add property, debt & custom planner target
        saved["settings"]["retirementEnabled"] = True
        saved["settings"]["propertiesEnabled"] = True
        saved["settings"]["debtsEnabled"] = True
        saved["planner"]["targetYear"] = 2045
        saved["properties"] = [
            {
                "id": "prop-1",
                "name": "Primary Residence",
                "owner": "joint",
                "marketValue": 450000,
                "mortgageBalance": 250000,
                "interestRate": 4.25,
                "notes": "",
                "archived": False,
            }
        ]
        saved["debts"] = [
            {
                "id": "debt-1",
                "name": "Everyday Credit Card",
                "owner": "member_1",
                "type": "credit_card",
                "balance": 2500,
                "apr": 21.9,
                "archived": False,
            }
        ]
        status, updated = self._request_json("PUT", "/api/data", saved)
        self.assertEqual(status, 200)
        self.assertTrue(updated["settings"]["retirementEnabled"])
        self.assertTrue(updated["settings"]["propertiesEnabled"])
        self.assertTrue(updated["settings"]["debtsEnabled"])
        self.assertEqual(len(updated["properties"]), 1)
        self.assertEqual(len(updated["debts"]), 1)

        # Hide modules again and verify saved property, debt & planner data remain intact
        updated["settings"]["retirementEnabled"] = False
        updated["settings"]["propertiesEnabled"] = False
        updated["settings"]["debtsEnabled"] = False
        status, hidden = self._request_json("PUT", "/api/data", updated)
        self.assertEqual(status, 200)

        _, reloaded = self._request_json("GET", "/api/data")
        self.assertFalse(reloaded["settings"]["retirementEnabled"])
        self.assertFalse(reloaded["settings"]["propertiesEnabled"])
        self.assertFalse(reloaded["settings"]["debtsEnabled"])
        self.assertEqual(reloaded["planner"]["targetYear"], 2045)
        self.assertEqual(len(reloaded["properties"]), 1)
        self.assertEqual(reloaded["properties"][0]["name"], "Primary Residence")
        self.assertEqual(len(reloaded["debts"]), 1)
        self.assertEqual(reloaded["debts"][0]["name"], "Everyday Credit Card")

    def test_settings_ui_exposes_dashboard_module_toggles(self):
        with self._open(f"{self.base_url}/js/main.js") as resp:
            self.assertEqual(resp.status, 200)
            js = resp.read().decode("utf-8")
            self.assertIn("Dashboard Modules", js)
            self.assertIn("applyModuleToggle('retirementEnabled'", js)
            self.assertIn("applyModuleToggle('propertiesEnabled'", js)
            self.assertIn("applyModuleToggle('debtsEnabled'", js)
            self.assertIn("switchView(state.activeView)", js)

        with self._open(f"{self.base_url}/js/ui.js") as resp:
            self.assertEqual(resp.status, 200)
            ui_js = resp.read().decode("utf-8")
            self.assertIn("data?.settings?.debtsEnabled !== false", ui_js)

    def test_styles_keep_sidebar_workspace_and_custom_css_props_work(self):
        with self._open(f"{self.base_url}/css/styles.css") as resp:
            self.assertEqual(resp.status, 200)
            css = resp.read().decode("utf-8")
            self.assertIn(".app-sidebar {", css)
            self.assertIn("width: 216px;", css)
            self.assertIn(".app-shell.sidebar-collapsed .app-sidebar", css)
            self.assertIn("@media (max-width: 900px)", css)
            self.assertIn('.save-pill[data-state="idle"]', css)

        with self._open(f"{self.base_url}/js/ui.js") as resp:
            self.assertEqual(resp.status, 200)
            ui_js = resp.read().decode("utf-8")
            self.assertIn("node.style.setProperty(prop, String(pval))", ui_js)

    def test_hero_metrics_align_values_via_subgrid(self):
        with self._open(f"{self.base_url}/css/styles.css") as resp:
            self.assertEqual(resp.status, 200)
            css = resp.read().decode("utf-8")
            self.assertIn(".hero-metrics > .mini-stat", css)
            self.assertIn("grid-template-rows: subgrid;", css)

    def test_debt_strategy_engine_and_consolidated_ui_served(self):
        with self._open(f"{self.base_url}/js/calculations.js") as resp:
            self.assertEqual(resp.status, 200)
            calc_js = resp.read().decode("utf-8")
            self.assertIn("export function simulateDebtPayoff", calc_js)
            self.assertIn("export function computeDebtStrategies", calc_js)
            self.assertIn("export function formatOwnerLabel", calc_js)

        with self._open(f"{self.base_url}/js/charts.js") as resp:
            self.assertEqual(resp.status, 200)
            charts_js = resp.read().decode("utf-8")
            self.assertIn("export function renderDebtPaydownChart", charts_js)

        with self._open(f"{self.base_url}/js/ui.js") as resp:
            self.assertEqual(resp.status, 200)
            ui_js = resp.read().decode("utf-8")
            self.assertIn("Payoff Strategy Studio", ui_js)
            self.assertIn("Household Debt Split", ui_js)
            self.assertIn("Illustrative calculations only — not financial advice.", ui_js)
            self.assertIn("Credit Limit Utilisation", ui_js)
            self.assertNotIn("Recommended:", ui_js)
            self.assertNotIn("Joint's", ui_js)

    def test_sidebar_navigation_uses_consistent_one_word_labels_and_subtitle(self):
        with self._open(f"{self.base_url}/") as resp:
            self.assertEqual(resp.status, 200)
            html = resp.read().decode("utf-8")
            self.assertIn('id="app-sidebar"', html)
            self.assertIn('id="btn-sidebar-collapse"', html)
            self.assertIn('class="topbar-monogram"', html)
            self.assertIn('class="topbar-household-name"', html)
            self.assertIn("Wealth &amp; Planning", html)
            for label in (">Overview<", ">Accounts<", ">Properties<", ">Debts<", ">Retirement<", ">History<"):
                self.assertIn(label, html)

        with self._open(f"{self.base_url}/js/main.js") as resp:
            self.assertEqual(resp.status, 200)
            main_js = resp.read().decode("utf-8")
            self.assertIn("setText('brand-monogram', monogram);", main_js)
            self.assertIn("setText('brand-title', `${name} Personal Finance`);", main_js)
            self.assertIn("setText('brand-subtitle', 'Wealth & Planning');", main_js)
            self.assertIn("plannerLabel.textContent = 'Retirement';", main_js)

        with self._open(f"{self.base_url}/js/ui.js") as resp:
            self.assertEqual(resp.status, 200)
            ui_js = resp.read().decode("utf-8")
            self.assertIn("text: 'Wealth Overview'", ui_js)

    def test_retirement_bridge_planner_defaults_and_ui(self):
        _, data = self._request_json("GET", "/api/data")
        planner = data["planner"]
        self.assertEqual(planner["growthRate"], 6.0)
        self.assertEqual(planner["inflationRate"], 3.0)
        self.assertEqual(planner["stopContributingAge"], 55)
        self.assertEqual(planner["drawdownStartAge"], 57)
        self.assertEqual(planner["statePensionAge"], 67)
        self.assertTrue(planner["includeStatePension"])

        with self._open(f"{self.base_url}/js/calculations.js") as resp:
            self.assertEqual(resp.status, 200)
            calc_js = resp.read().decode("utf-8")
            self.assertIn("export function computeRetirementBridge", calc_js)
            self.assertIn("depletedAge", calc_js)
            self.assertIn("pensionPot", calc_js)
            self.assertIn("savingsPot", calc_js)

        with self._open(f"{self.base_url}/js/charts.js") as resp:
            self.assertEqual(resp.status, 200)
            charts_js = resp.read().decode("utf-8")
            self.assertIn("export function renderRetirementBridgeChart", charts_js)
            self.assertNotIn("Dashed line (no State Pension)", charts_js)

        with self._open(f"{self.base_url}/js/ui.js") as resp:
            self.assertEqual(resp.status, 200)
            ui_js = resp.read().decode("utf-8")
            self.assertIn("Retirement & Pension Bridge Planner", ui_js)
            self.assertIn("3. Pension Runs Out At", ui_js)
            self.assertIn("Include UK State Pension", ui_js)
            self.assertIn("Savings (ISA/GIA)", ui_js)
            self.assertIn("Advanced Assumptions", ui_js)


class AccessibilityAndUiBaselineTests(unittest.TestCase):
    """Static regression tests for WCAG 2.2 AA and UI design-engineering baseline."""

    @classmethod
    def setUpClass(cls):
        public_dir = Path(__file__).resolve().parent.parent / "public"
        cls.html = (public_dir / "index.html").read_text(encoding="utf-8")
        cls.css = (public_dir / "css" / "styles.css").read_text(encoding="utf-8")
        cls.main_js = (public_dir / "js" / "main.js").read_text(encoding="utf-8")
        cls.ui_js = (public_dir / "js" / "ui.js").read_text(encoding="utf-8")

    def test_wcag_landmarks_and_live_regions(self):
        self.assertIn('href="#main-content"', self.html)
        self.assertIn('id="main-content"', self.html)
        self.assertIn('role="tablist"', self.html)
        self.assertIn('role="tabpanel"', self.html)
        self.assertIn('role="alert"', self.html)
        self.assertIn('role="status"', self.html)
        self.assertIn('aria-live="polite"', self.html)
        self.assertIn("appShell.inert = blocked", self.main_js)

    def test_ui_design_engineering_and_motion_baseline(self):
        self.assertIn("--ease-out:", self.css)
        self.assertIn("min-height: 100dvh", self.css)
        self.assertNotIn("min-height: 100vh", self.css)
        self.assertIn("text-wrap: balance", self.css)
        self.assertIn("text-wrap: pretty", self.css)
        self.assertIn("overscroll-behavior: contain", self.css)
        self.assertIn("touch-action: manipulation", self.css)
        self.assertIn("@media (hover: hover) and (pointer: fine)", self.css)
        self.assertIn("prefers-reduced-motion: reduce", self.css)
        self.assertIn("scale(0.97)", self.css)
        self.assertNotIn("transition: all", self.css)

    def test_copy_and_theme_color_polish(self):
        self.assertNotIn("cash accounts`", self.ui_js)
        self.assertIn("Saving…", self.main_js)
        self.assertIn('meta[name="theme-color"]', self.main_js)


if __name__ == "__main__":
    unittest.main()
