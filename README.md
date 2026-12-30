# Net Wealth Dashboard — v2.0

A private, local-first personal finance, net worth, debt payoff, and retirement planning dashboard built for individuals and households — focused on long-term wealth rather than day-to-day expense tracking.

All data stays on your own computer in `data/wealth-data.json`. There is no build step, no `pip install`, no external database, no cloud account, and no personal data pre-loaded.

> **Disclaimer:** Retirement projections, State Pension bridge estimates, and debt payoff calculations are illustrative and for personal planning purposes only. This software does **not** provide financial, tax, or investment advice.

---

## Screenshots

*Screenshots show Dark Mode using fictional placeholder data (**Vicky & Maya**). Light Mode is also available via the theme toggle in the sidebar footer.*

![Dashboard Overview (Dark Mode)](docs/screenshots/overview-dark.png)

<details>
<summary><strong>View more screenshots (Retirement, Properties &amp; Debts)</strong></summary>

### Retirement &amp; Pension Bridge Planner
![Retirement &amp; Pension Bridge Planner (Dark Mode)](docs/screenshots/planner-dark.png)

### Properties &amp; Mortgages
![Properties &amp; Mortgages (Dark Mode)](docs/screenshots/properties-dark.png)

### Debts &amp; Debt Strategy *(Optional Module)*
![Other Debts &amp; Debt Strategy (Dark Mode)](docs/screenshots/debts-dark.png)

</details>

---

## What's Included in v2.0

### Overview
- **Combined Net Worth summary:** Headline net worth with latest snapshot delta, alongside **Total Assets**, **Total Liabilities**, and **Investable Wealth** (excluding property equity).
- **Wealth bucket cards:** Live totals and portfolio shares across **Real Estate Equity**, **Pensions**, **ISAs (Tax-Free)**, **General Investments**, **Cash & Savings**, and **Other Debts** (with indicative monthly interest burn).
- **Asset Allocation & Accessibility:** Interactive allocation donut chart plus an **Accessibility & Ownership** breakdown comparing **Accessible Now** (cash, ISAs, GIAs), **Pension Locked**, and **Property Equity**.

### Accounts
- Organise household accounts across **Pensions**, **ISAs**, **General Investments (GIA)**, and **Cash & Savings**, assigned to any household member or a **Joint** bucket.
- Supports both **direct balances** and **share-based valuations** (`shares × share price`, in pence/GBX or whole currency units).
- Fast inline balance updates, owner filtering, notes, and non-destructive archiving.

### Properties *(Optional Module)*
- Track estimated market values, remaining mortgage balances, interest rates, net equity, and weighted average Loan-to-Value (**LTV**) across one or more properties.
- Inline value/mortgage updates and archiving, with the ability to hide the tab anytime under **Settings → Dashboard Modules** without deleting saved data.

### Debts &amp; Debt Strategy *(Optional Module)*
- Track credit cards, personal loans, car finance, overdrafts, buy-now-pay-later plans, and other debts with APR %, credit limits, monthly payments, and 0% promotional end dates.
- **Household Debt Split:** Stacked ownership bar showing each member's share of balances, monthly interest burn, and balance-weighted APR.
- **Payoff Strategy Studio:** Deterministic month-by-month amortisation comparing three strategies live as you adjust extra monthly overpayments:
  - **Avalanche:** Highest APR first (lowest total interest).
  - **Hybrid:** Smallest balance first for one quick win, then highest APR.
  - **Snowball:** Smallest balance first (earliest first payoff).
- **Interactive analytics:** Switch between the multi-strategy **Paydown Curve** (with a minimums-only dashed baseline), **Interest Cost** comparison bars, and a **Side-by-Side** per-account table, while debt cards automatically order `#1–#N` with Month 1 payment allocations and projected debt-free dates.
- Can be toggled on or off anytime under **Settings → Dashboard Modules** without deleting saved data.

### Retirement &amp; Pension Bridge Planner *(Optional Module)*
- **Full-life timeline controls:** Set **Current Age**, **Stop Contributing**, **Start Drawing Pension** (e.g. UK age 57), and **State Pension Age** (e.g. 67), automatically highlighting any coasting years between stopping contributions and starting drawdown.
- **Portfolio scope & contributions:** Toggle between **Pensions Only** and **Pensions + ISAs + GIAs**, with interactive sliders for annual pension, ISA, and GIA contributions plus target annual retirement income.
- **Collapsible Advanced Assumptions:** Customise **Growth Rate** (`6.0%` default), **Inflation Rate** (`3.0%` default), optional **UK State Pension** inclusion and annual amount, and **Today's £ (Real)** vs. **Future £ (Nominal)** purchasing power.
- **Chronological milestones & depletion age:** Three aligned milestone cards show **1. Pot at Drawdown Start**, **2. Pot at State Pension Age**, and **3. Pension Runs Out At** (simulated to age 110). When `Pensions + ISAs + GIAs` is selected, milestone cards also display a **Pensions vs. Savings (ISA/GIA)** breakdown.
- **Journey chart, income mix & table:** Interactive single-line **Full Pension Journey** chart with hover inspection, stacked **Income Mix** bars comparing the bridge phase against State Pension age onwards, and a toggleable **Age-by-Age** projection table.
- Can be toggled on or off anytime under **Settings → Dashboard Modules** without deleting saved data.

### History
- Record point-in-time wealth snapshots with optional check-in notes (**Record snapshot** in the top bar).
- Switch between **Total Net Worth** and **Category Breakdown** historical charts, review period-on-period changes, and inspect full per-snapshot breakdowns.

### Workspace Navigation, Privacy &amp; Accessibility
- **Collapsible Left Sidebar workspace:** Clean `216px` vertical navigation rail (`Overview`, `Accounts`, `Properties`, `Debts`, `Retirement`, `History`) that collapses to a `64px` icon rail (persisted across reloads) and adapts automatically for narrow/mobile viewports.
- **Calm top bar & transient save status:** Displays only the active view's high-frequency actions (**Hide £** and **Record snapshot**) alongside a transient auto-save status indicator that stays invisible while browsing and appears only while saving or if the local server is unreachable.
- **Light & Dark themes:** Switch seamlessly from the sidebar footer toggle.
- **Instant privacy blur:** Press **`P`** (when not typing in a field) or click **Hide** in the top bar to blur all monetary values on screen.
- **Optional PIN lock:** Enable or update a local 4–8 digit PIN screen under **Settings**, and click the **Lock** icon in the sidebar footer anytime.
- **Keyboard & accessibility support:** WCAG 2.2 AA contrast and landmarks, skip-to-content link, and WAI-ARIA tab navigation.

---

## Quick Start

### Prerequisites
- **Python 3.9 or later** (standard library only — no third-party packages required).
  - Verify with `python3 --version` in Terminal.
  - On macOS, if `python3` is not installed, run `xcode-select --install` or download it from [python.org](https://www.python.org/downloads/).
- **A modern web browser** (Safari, Chrome, Edge, or Firefox).
- **Not required:** No Node.js, no npm, no build step, no external database, and no internet connection.

### Run Locally (macOS, Linux, or Windows)

```bash
git clone https://github.com/ramesh-builds/net-wealth-dashboard.git
cd net-wealth-dashboard
python3 WealthDashboard.py --open
```

On Windows, run `py WealthDashboard.py --open`. The dashboard opens at **`http://127.0.0.1:8765`**.

### Optional macOS Launchers
- **Manual launch:** Double-click **`Start Wealth Dashboard.command`** in Finder.
- **Always-on background service:** Double-click **`Enable Auto-Start.command`** to register a local `launchd` service (`com.wealthdashboard.app`) that starts at login. Double-click **`Disable Auto-Start.command`** anytime to stop and remove it.

### Command-Line Options

| Option / Variable | Default | Description |
| --- | --- | --- |
| `--port <PORT>` | `8765` (or `$PORT`) | Local port on `127.0.0.1`. Useful if another service already uses `8765`. |
| `--open` | Off | Automatically opens the dashboard in your default browser once started. |
| `--data-file <PATH>` | `data/wealth-data.json` | Custom path for storing your JSON data file and rolling `backups/` folder. |
| `WEALTH_DATA_FILE` | *(unset)* | Environment variable alternative to `--data-file` (e.g. for iCloud Drive). |

---

## First-Time Setup Wizard &amp; Demo Mode

When `data/wealth-data.json` does not exist yet, the dashboard opens a guided 4-step Setup Wizard:

1. **Household:** Name your household, select your currency (`GBP`, `USD`, `EUR`, `INR`, `CAD`, or `AUD`), add members (solo, couple, or multi-member), optionally include a **Joint** bucket, and optionally enable a local PIN lock.
2. **Retirement (Optional):** Enable or disable the Retirement Planner module and configure initial retirement assumptions.
3. **Accounts:** Add your pensions, ISAs, general investments, or cash accounts (or leave balances at `0` to fill in later).
4. **Properties &amp; Debts (Optional):** Enable or disable the **Properties & Mortgages** and **Debts & Debt Strategy** modules, and add properties now or later.

Want to explore first? Click **Try with Demo Data** in the top-right of the wizard to load a complete fictional household immediately.

---

## Data Storage, Backups &amp; Portability

- **Live data file:** `data/wealth-data.json` (excluded from Git via `.gitignore`), written atomically via temporary file + `fsync` + rename to protect against corruption.
- **Automatic rolling backups:** Saved automatically to `data/backups/wealth-data-YYYYMMDD-HHMMSS.json` (up to 30 rolling copies, throttled to at most one automatic backup per 60 seconds unless forced).
- **Manual export & restore:** Under **Settings**, you can **Export JSON Backup**, **Restore JSON Backup**, **Export Accounts CSV**, or import a legacy `Wealth_Dashboard_Backup_*.csv` file.
- **Reference schema:** See [`config.example.json`](config.example.json) for the household configuration schema (reference only — not auto-loaded on startup).

### Optional: Sync Data via iCloud Drive or Another Synced Folder

```bash
WEALTH_DATA_FILE="$HOME/Library/Mobile Documents/com~apple~CloudDocs/Wealth/wealth-data.json" python3 WealthDashboard.py --open
```

---

## Security &amp; Privacy

- **Localhost only:** The server binds exclusively to `127.0.0.1` — it is never exposed to your local network or the internet.
- **No external calls:** All calculations, SVG charts, and exports run locally in your browser with zero telemetry or third-party requests.
- **PIN lock scope:** The optional PIN lock stores a local SHA-256 hash as a **casual UI privacy screen**, **not encryption-at-rest**. `data/wealth-data.json` is stored as plain JSON on disk; use OS-level full-disk encryption (such as FileVault on macOS or BitLocker on Windows) to protect files at rest.

---

## Project Structure

```text
.
├── WealthDashboard.py              # Local Python HTTP server, atomic JSON store & rolling backups
├── public/
│   ├── index.html                  # App shell, Setup Wizard, PIN overlay & modals
│   ├── css/styles.css              # Light & Dark themes, responsive layout & motion
│   └── js/
│       ├── api.js                  # Local REST API client (/api/data, /api/health, /api/backups)
│       ├── calculations.js         # Net worth, Debt Strategy amortisation & Retirement Bridge engine
│       ├── charts.js               # Pure SVG charts (allocation, history, debt paydown, retirement)
│       ├── csv-import.js           # CSV/JSON export and legacy CSV importer
│       ├── main.js                 # App state, Setup Wizard, Settings, keyboard shortcuts & events
│       └── ui.js                   # View renderers for all 6 tabs
├── tests/test_server.py            # Server, persistence & UI baseline regression tests
├── docs/screenshots/               # Dark Mode README screenshots (fictional data)
├── config.example.json             # Reference household configuration schema
├── Start Wealth Dashboard.command  # macOS manual launcher
├── Enable Auto-Start.command       # macOS launchd auto-start installer
├── Disable Auto-Start.command      # macOS launchd auto-start remover
└── LICENSE
```

## Running Tests

```bash
python3 -m unittest discover -s tests -v
```

---

## Troubleshooting &amp; Resetting

- **Re-run the Setup Wizard:** Stop the server, move or delete `data/wealth-data.json` (back it up first if needed), and restart the server.
- **Port `8765` already in use:** Start on another port with `python3 WealthDashboard.py --port 8766 --open`.
- **macOS `.command` files blocked or not executable:** Run `chmod +x *.command` in Terminal, or right-click the file in Finder and choose **Open**.

---

## Roadmap

Ideas tracked for future releases (follow progress or suggest features in [Issues](https://github.com/ramesh-builds/net-wealth-dashboard/issues)):

- [ ] **Multi-currency investments** ([#1](https://github.com/ramesh-builds/net-wealth-dashboard/issues/1)): Track individual accounts and holdings in different currencies with conversion into the household base currency.
- [ ] **Custom property ownership splits** ([#2](https://github.com/ramesh-builds/net-wealth-dashboard/issues/2)): Assign properties and mortgages across household members using custom percentage splits (e.g. 60/40).
- [ ] **Edit household details in Settings** ([#3](https://github.com/ramesh-builds/net-wealth-dashboard/issues/3)): Add or rename household members and change base currency after initial setup.
- [ ] **Fast monthly check-in mode** ([#4](https://github.com/ramesh-builds/net-wealth-dashboard/issues/4)): Compact single-screen table to update all balances and save a snapshot in ~60 seconds.
- [ ] **Printable / PDF summary report** ([#6](https://github.com/ramesh-builds/net-wealth-dashboard/issues/6)): Clean quarterly or annual net worth summary for saving or sharing.
- [ ] **Contributions vs. market growth** ([#7](https://github.com/ramesh-builds/net-wealth-dashboard/issues/7)): Optional cost-basis tracking to separate new contributions from investment returns.
- [ ] **Password-encrypted backups** ([#8](https://github.com/ramesh-builds/net-wealth-dashboard/issues/8)): Optional AES-GCM encrypted JSON backup export and import.

---

## License

Released under the [MIT License](LICENSE). If you fork this repository, ensure `data/` and any personal backup files remain excluded by `.gitignore`.
