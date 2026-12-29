# Net Wealth Dashboard (v0.2)

A private, local-first personal finance, net worth, and retirement planning dashboard for tracking household savings, ISAs, general investments, pensions, properties, mortgages, and debts — without day-to-day expense tracking.

All data stays on your computer in `data/wealth-data.json`. There is no build step, no external database, and no personal data pre-loaded.

> **Disclaimer:** Retirement projections, withdrawal estimates, and indicative debt interest calculations are for personal planning and informational purposes only. This software does **not** provide financial, tax, or investment advice.

## Screenshots

*Screenshots show Dark Mode using fictional placeholder data (**Vicky & Maya**). Light mode is also available via the theme toggle in the header.*

![Dashboard Overview (Dark Mode)](docs/screenshots/overview-dark.png)

<details>
<summary><strong>View more screenshots (Retirement, Properties &amp; Debt Strategy)</strong></summary>

### Retirement & Pension Bridge Planner
![Retirement & Pension Bridge Planner (Dark Mode)](docs/screenshots/planner-dark.png)

### Properties & Mortgages
![Properties & Mortgages (Dark Mode)](docs/screenshots/properties-dark.png)

### Debts & Debt Strategy
![Other Debts & Debt Strategy (Dark Mode)](docs/screenshots/debts-dark.png)

</details>

## Prerequisites

- **Python 3.9 or later** (standard library only — **no `pip install` packages needed**).
  - Verify with `python3 --version` in Terminal.
  - On macOS, if `python3` isn't installed yet, run `xcode-select --install` or install from [python.org](https://www.python.org/downloads/).
- **A modern web browser** (Safari, Chrome, Edge, or Firefox).
- **Operating system:**
  - **macOS, Linux, or Windows:** Run `python3 WealthDashboard.py --open` (on Windows, `py WealthDashboard.py --open`).
  - **macOS only:** The double-click `.command` launchers (`Start Wealth Dashboard.command`, `Enable Auto-Start.command`, `Disable Auto-Start.command`) use `bash` and macOS `launchd` (and expect `/usr/bin/python3`).
- **Not required:** No Node.js, no build step, no external database, and no internet connection.

## Quick Start

1. **Manual Start:** Double-click **`Start Wealth Dashboard.command`** in Finder, or run:
   ```bash
   python3 WealthDashboard.py --open
   ```
   *(If another instance is already using port `8765`, pass `--port 8766`.)*
2. **Optional Always-On Auto-Start (macOS):** Double-click **`Enable Auto-Start.command`** to run the local server in the background at login (`com.wealthdashboard.app`). Run **`Disable Auto-Start.command`** to stop and remove it.
3. On your first visit, complete the **4-step Setup Wizard** — or click **Try with Demo Data** to explore the dashboard immediately with fictional placeholder balances.

## First-Time Setup Wizard

When `data/wealth-data.json` does not exist yet (`settings.setupComplete: false`), the dashboard opens a one-time wizard:

1. **Household:** Name your household, choose your currency (`GBP`, `USD`, `EUR`, `INR`, `CAD`, or `AUD`), add/remove members (solo, couple, or more), optionally include a **Joint** bucket, and optionally enable a local PIN lock screen.
2. **Retirement (Optional):** Toggle the **Retirement Planner** module on/off. If you don't have a retirement target, leave it unchecked to hide the Planner tab and Overview teaser; otherwise set your target year, target annual income, expected growth rate, inflation rate, and safe withdrawal rate.
3. **Accounts:** Add your pensions, ISAs/tax-free savings, general investments (GIA), or cash accounts, assigned to any member you created (leave balances at `0` to fill in later).
4. **Properties (Optional):** Toggle the **Properties & Mortgages** module on/off. Uncheck it to hide the Properties tab, or add properties and mortgages now (or later).

Once you click **Finish Setup & Open Dashboard**, all labels, charts, owner cards, dropdowns, currency formatting, and the planner tab adapt automatically to your setup.

## Where Your Data Lives

- **Live data file:** `data/wealth-data.json` (gitignored)
- **Automatic backups:** `data/backups/wealth-data-YYYYMMDD-HHMMSS.json` (up to 30 rolling backups)
- **Manual exports:** Use **Settings → Export JSON Backup** or **Export Accounts CSV** anytime.
- **Sample config reference:** See [`config.example.json`](config.example.json) for the household configuration schema (reference only — not auto-loaded on startup; `config.json` is gitignored).

### Optional: Store Data in a Synced Folder (e.g. iCloud Drive)

```bash
WEALTH_DATA_FILE="$HOME/Library/Mobile Documents/com~apple~CloudDocs/Wealth/wealth-data.json" python3 WealthDashboard.py --open
```

## Security & Privacy Notes

- The local server binds exclusively to **`127.0.0.1`** (your machine only — never exposed on your local network).
- The optional **PIN lock** is a **casual UI privacy screen** (SHA-256 hash stored locally), **not encryption-at-rest**. `data/wealth-data.json` is stored as plain JSON on disk. Use OS-level full-disk encryption (e.g. FileVault on macOS or BitLocker on Windows) to protect data at rest.
- Press **`P`** (when not typing in a field) or click **Hide** in the header to blur all monetary figures on screen.
- Click **Dark / Light** to switch between Dark and Light themes.
- Click **Lock** to re-lock the dashboard (when PIN lock is enabled).

## Resetting & Troubleshooting

- **Re-run the Setup Wizard:** Stop the server, move or delete `data/wealth-data.json` (back it up first if needed), and restart the server.
- **macOS `.command` files blocked or not executable:** Run `chmod +x *.command` in Terminal, or right-click the file in Finder and choose **Open**.
- **Port already in use:** Pass a different port with `python3 WealthDashboard.py --port 8766 --open`.

## Project Structure

```text
.
├── WealthDashboard.py            # Local HTTP server & atomic JSON persistence
├── public/
│   ├── index.html                # App shell, Setup Wizard & modals
│   ├── css/styles.css            # Light & Dark themes
│   └── js/                       # Pure calculations, SVG charts, UI & state
├── tests/test_server.py          # Server & persistence unit tests
├── docs/screenshots/             # Dark Mode README screenshots (fictional data)
├── config.example.json           # Reference household config schema
├── Start Wealth Dashboard.command
├── Enable Auto-Start.command
├── Disable Auto-Start.command
└── LICENSE
```

## Retirement & State Pension Bridge Planner (Retirement Tab)

The **Retirement** tab models your full-life pension journey from today through retirement, the pre-State Pension bridge, and age 67+ (illustrative projections only — not financial advice):

- **Full-life timeline controls:** Set **Current Age**, **Stop Contributing Age** (automatically showing any coasting years before drawdown), **Start Drawing Pension Age** (e.g. UK age 57), and **State Pension Age** (e.g. 67), alongside **Portfolio Scope** (`Pensions Only` vs. `Pensions + ISAs + GIAs`) and **Today's £ (Real) / Future £ (Nominal)** purchasing power.
- **Pragmatic defaults with inflation built in:** Editable **Pension Growth Rate** (`6.0%` default for a diversified portfolio net of fees) and **Inflation Rate** (`3.0%` default sitting between the Bank of England 2% target and 100-year UK averages), applied consistently across contributions, drawdown, and State Pension.
- **Optional UK State Pension toggle:** Include or exclude estimated State Pension (solo or couple) to see how annual drawdown from your personal pension drops once State Pension begins — with a dashed *without State Pension* comparison line on the chart.
- **Chronological milestones & depletion age:** Three aligned milestone cards show **1. Pot at Drawdown Start**, **2. Pot at State Pension Age**, and **3. Pension Runs Out At** (the exact Age & Year the pot is projected to reach £0, simulated to age 110, plus a direct `£0 at Age XX` marker on the chart).
- **Income mix & age-by-age table:** Stacked income bars compare 100% personal pension draw during the bridge years against your personal + State Pension split from State Pension age onwards, paired with a toggleable Age-by-Age table.

## Debt Strategy (Debts Tab)

The **Debts** tab combines everyday credit card and loan tracking with an interactive, client-side **Debt Strategy** studio (illustrative calculations only — not financial advice):

- **Three payoff strategies compared live:** **Avalanche** (highest APR first), **Hybrid** (smallest balance first for one quick win, then highest APR), and **Snowball** (smallest balance first), computed via a deterministic month-by-month amortisation loop.
- **Extra monthly payment modelling:** Adjust overpayments via slider or numeric input to see projected debt-free dates, total interest paid, and interest difference compared with minimum payments alone.
- **Unified analytics & paydown curve:** Toggle between the multi-strategy **Paydown Curve** (with a minimums-only baseline), owner-coloured **Interest Cost** comparison bars, and a **Side-by-Side** per-account payoff table.
- **Household Debt Split & auto-ordered cards:** View balances, monthly interest burn, and weighted APR by household member on a compact stacked ownership bar, while your inline-editable cards and loans automatically order (`#1–#N`) by the active strategy with Month 1 target allocations and estimated payoff dates.

## Roadmap

Planned ideas for future releases (follow or suggest ideas in [Issues](https://github.com/ramesh-builds/net-wealth-dashboard/issues)):

- [ ] **Multi-currency investments:** Track individual accounts and holdings in different currencies with automatic conversion into the household base currency.
- [ ] **Custom property ownership splits:** Assign properties and mortgages across household members using custom percentage allocations (e.g. 60/40, 50/50).
- [ ] **Edit household details in Settings:** Add/rename household members and change base currency after initial setup (toggling Retirement Planner and Properties modules is already available in **Settings → Dashboard Modules**).
- [ ] **Fast monthly check-in mode:** Compact single-screen table to update all balances and save a snapshot in ~60 seconds.
- [x] **Debt payoff planner (Debt Strategy):** Avalanche, Hybrid, and Snowball comparison inside the **Debts** tab showing projected interest, debt-free dates, paydown curve, and Month 1 payment allocations with extra monthly overpayments.
- [ ] **Printable / PDF summary report:** Clean quarterly or annual net worth report for saving or sharing.
- [ ] **Contributions vs. growth tracking:** Optional cost-basis field to separate new savings from investment returns.
- [ ] **Password-encrypted backups:** Optional AES-GCM encrypted JSON backup export/import.

## Running Tests

```bash
python3 -m unittest discover -s tests -v
```

## License

Released under the [MIT License](LICENSE). Before publishing your own fork, double-check that `data/` and any personal backups remain excluded by `.gitignore`.
