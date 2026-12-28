/**
 * Safe DOM helpers and view renderers for the 5-tab dashboard experience.
 */

import {
  CATEGORY_META,
  DEBT_TYPE_META,
  OWNER_META,
  computeProjections,
  computeSummary,
  formatGBP,
  formatPercent,
  getAccountValue,
  getCurrencySymbol,
  getDebtMetrics,
  getOwnerList,
  getPropertyMetrics,
  toNumber,
} from './calculations.js';
import {
  renderAllocationDonut,
  renderDebtInterestChart,
  renderHistoryChart,
  renderProjectionChart,
} from './charts.js';

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined || val === null) continue;
    if (key === 'class') node.className = val;
    else if (key === 'text') node.textContent = val;
    else if (key === 'style' && typeof val === 'object') {
      for (const [prop, pval] of Object.entries(val)) {
        if (prop.startsWith('--')) node.style.setProperty(prop, String(pval));
        else node.style[prop] = pval;
      }
    }
    else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (typeof val === 'boolean') {
      if (val) node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(val));
    }
  }
  const items = Array.isArray(children) ? children : [children];
  for (const child of items) {
    if (child === null || child === undefined) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function makeCardHeader(title, subtitle, rightNode = null) {
  return el('div', { class: 'card-header' }, [
    el('div', {}, [
      el('h3', { class: 'card-title', text: title }),
      subtitle ? el('p', { class: 'card-subtitle', text: subtitle }) : null,
    ]),
    rightNode,
  ]);
}

function makeBarRow(label, valueText, pct, colorVar) {
  const clamped = Math.max(0, Math.min(100, pct));
  return el('div', {}, [
    el('div', { class: 'bar-row-head' }, [
      el('span', { style: { fontWeight: '600', color: 'var(--ink-secondary)' }, text: label }),
      el('span', { class: 'money-val num', style: { fontWeight: '700' }, text: valueText }),
    ]),
    el('div', { class: 'bar-track' }, [
      el('div', {
        class: 'bar-fill',
        style: { width: `${clamped.toFixed(1)}%`, background: colorVar },
      }),
    ]),
  ]);
}

function formatIsoDate(isoStr) {
  if (!isoStr) return 'Just now';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/* ============================================================================
 * VIEW 1: OVERVIEW
 * ========================================================================== */
export function renderOverview(container, state, actions) {
  container.replaceChildren();
  const { data } = state;
  const summary = computeSummary(data);
  const projection = computeProjections(data);
  const snapshots = [...(data.snapshots || [])].sort((a, b) => a.date.localeCompare(b.date));

  // First-run welcome banner
  if (summary.netWorth === 0 && snapshots.length === 0) {
    container.appendChild(
      el('div', { class: 'welcome-banner' }, [
        el('div', {}, [
          el('h2', {
            class: 'serif-heading',
            style: { fontSize: '1.2rem' },
            text: 'Welcome to your new Private Wealth Dashboard',
          }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.88rem', marginTop: '0.25rem' },
            text: 'All 13 accounts and both properties from your previous dashboard are ready. Import your existing CSV backup or enter today’s balances to begin.',
          }),
        ]),
        el('div', { class: 'flex-row', style: { flexWrap: 'wrap' } }, [
          el('button', {
            type: 'button',
            class: 'btn btn-secondary',
            text: 'Import Existing CSV',
            onClick: () => actions.openSettings('import'),
          }),
          el('button', {
            type: 'button',
            class: 'btn btn-primary',
            text: 'Update Portfolios',
            onClick: () => actions.switchView('portfolios'),
          }),
        ]),
      ])
    );
  }

  // Hero Net Worth Card
  const deltaNode = summary.snapshotDelta
    ? el('span', {
        class: `delta-pill money-val ${summary.snapshotDelta.amount >= 0 ? 'is-up' : 'is-down'}`,
        text: `${formatGBP(summary.snapshotDelta.amount, { signed: true })}${
          summary.snapshotDelta.pct !== null
            ? ` (${formatPercent(summary.snapshotDelta.pct, { signed: true })})`
            : ''
        } ${summary.snapshotDelta.label}`,
      })
    : snapshots.length > 0
      ? el('span', {
          class: 'delta-pill',
          text: `Baseline snapshot recorded (${snapshots[snapshots.length - 1].date})`,
        })
      : el('span', {
          class: 'delta-pill',
          text: 'Record your first snapshot to track growth over time',
        });

  container.appendChild(
    el('div', { class: 'hero-card' }, [
      el('div', {}, [
        el('div', { class: 'eyebrow', text: 'Combined Household Net Worth' }),
        el('div', { class: 'hero-amount money-val', id: 'overview-net-worth', text: formatGBP(summary.netWorth) }),
        el('div', { class: 'hero-meta-row' }, [
          el('span', {
            class: 'secondary',
            style: { fontSize: '0.82rem' },
            text: `Updated ${formatIsoDate(data.lastModified)}`,
          }),
          deltaNode,
        ]),
      ]),
      el('div', { class: 'hero-metrics' }, [
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: 'Total Assets' }),
          el('div', { class: 'mini-stat-value money-val', text: formatGBP(summary.totalAssets) }),
          el('div', { class: 'mini-stat-note', text: 'Accounts + gross property' }),
        ]),
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: summary.totalOtherDebts > 0 ? 'Total Liabilities' : 'Mortgages' }),
          el('div', { class: 'mini-stat-value money-val text-danger', text: formatGBP(summary.totalLiabilities) }),
          el('div', {
            class: 'mini-stat-note money-val',
            text:
              summary.totalOtherDebts > 0
                ? `Mortgages ${formatGBP(summary.totalMortgages)} · Other ${formatGBP(summary.totalOtherDebts)}`
                : summary.realEstateGross > 0
                  ? `${formatPercent(summary.weightedLtvPct)} weighted LTV`
                  : 'No mortgage debt',
          }),
        ]),
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: 'Investable Wealth' }),
          el('div', { class: 'mini-stat-value money-val', text: formatGBP(summary.investableWealth) }),
          el('div', { class: 'mini-stat-note', text: 'Excludes property equity' }),
        ]),
      ]),
    ])
  );

  // Wealth Buckets Strip (4 Asset Buckets + Debts Excl. Property, plus Cash only if > £0)
  const assetBucketDefs = [
    { key: 'realestate', value: summary.realEstateNet, note: `${summary.counts.realestate} properties (net)` },
    { key: 'pension', value: summary.totalPensions, note: `${summary.counts.pension} pension pots` },
    { key: 'isa', value: summary.totalIsas, note: `${summary.counts.isa} tax-free ISAs` },
    { key: 'gia', value: summary.totalGias, note: `${summary.counts.gia} investment accounts` },
  ];
  if (summary.totalCash > 0) {
    assetBucketDefs.push({
      key: 'cash',
      value: summary.totalCash,
      note: `${summary.counts.cash} cash account${summary.counts.cash === 1 ? '' : 's'}`,
    });
  }

  const positiveSum = assetBucketDefs.reduce((s, b) => s + Math.max(0, b.value), 0);

  const assetBucketCards = assetBucketDefs.map((b) => {
    const meta = CATEGORY_META[b.key];
    const sharePct = positiveSum > 0 && b.value > 0 ? (b.value / positiveSum) * 100 : 0;
    return el('div', { class: 'bucket-card', style: { '--bucket-color': meta.colorVar } }, [
      el('div', { class: 'eyebrow', text: meta.label }),
      el('div', { class: 'bucket-value money-val', text: formatGBP(b.value) }),
      el('div', { class: 'bucket-footer' }, [
        el('span', { text: b.note }),
        el('span', { class: 'num', style: { fontWeight: '700' }, text: formatPercent(sharePct, { decimals: 0 }) }),
      ]),
    ]);
  });

  const hasDebt = summary.totalOtherDebts > 0;
  const debtCountLabel =
    summary.counts.debts > 0
      ? `${summary.counts.debts} card${summary.counts.debts === 1 ? '' : 's'}/loan${summary.counts.debts === 1 ? '' : 's'}`
      : '0 active';
  const monthlyBurnLabel = hasDebt
    ? `~${formatGBP(summary.totalMonthlyDebtInterest, {
        decimals: summary.totalMonthlyDebtInterest > 0 && summary.totalMonthlyDebtInterest < 10 ? 2 : 0,
      })}/mo interest`
    : 'Debt-free';

  const debtBucketCard = el(
    'div',
    {
      class: `bucket-card bucket-card-clickable${hasDebt ? ' bucket-card-debt' : ''}`,
      style: { '--bucket-color': hasDebt ? 'var(--bucket-debt)' : 'var(--status-good)' },
      role: 'button',
      tabindex: '0',
      'aria-label': 'Debts excluding property — open Debts tab',
      onClick: () => actions.switchView('debts'),
      onKeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          actions.switchView('debts');
        }
      },
    },
    [
      el('div', { class: 'eyebrow', text: 'Debts (Excl. Property)' }),
      el('div', {
        class: `bucket-value money-val ${hasDebt ? 'text-danger' : 'text-good'}`,
        text: hasDebt ? `-${formatGBP(summary.totalOtherDebts)}` : formatGBP(0),
      }),
      el('div', { class: 'bucket-footer' }, [
        el('span', { text: debtCountLabel }),
        el('span', {
          class: `money-val num ${hasDebt ? 'text-danger' : 'text-good'}`,
          style: { fontWeight: '700' },
          text: monthlyBurnLabel,
        }),
      ]),
    ]
  );

  const stripCards = [...assetBucketCards, debtBucketCard];
  container.appendChild(
    el('div', { class: stripCards.length > 5 ? 'grid-3' : 'grid-5' }, stripCards)
  );

  // Analytics Row: Donut + Liquidity & Ownership
  const donutHost = el('div', { class: 'chart-wrap' });
  const donutCard = el('div', { class: 'card' }, [
    makeCardHeader('Asset Allocation', 'Share of total household net wealth'),
    donutHost,
  ]);

  const liqTotal = Math.max(
    1,
    Math.max(0, summary.liquidity.accessibleNow) +
      Math.max(0, summary.liquidity.lockedPensions) +
      Math.max(0, summary.liquidity.illiquidProperty)
  );
  const accessPct = (Math.max(0, summary.liquidity.accessibleNow) / liqTotal) * 100;
  const penPct = (Math.max(0, summary.liquidity.lockedPensions) / liqTotal) * 100;
  const propPct = (Math.max(0, summary.liquidity.illiquidProperty) / liqTotal) * 100;

  const ownerIds = getOwnerList(data);
  const individualOwnerIds = ownerIds.filter((id) => id !== 'joint');
  const ownerDenom = Math.max(
    1,
    ownerIds.reduce((sum, oid) => sum + Math.max(0, summary.byOwner[oid]?.total || 0), 0)
  );

  const accessAndOwnershipCard = el('div', { class: 'card stack-md' }, [
    makeCardHeader('Accessibility & Ownership', 'Liquid bridge vs retirement-locked vs property equity'),
    el('div', { class: 'stack-sm' }, [
      el('div', { class: 'stacked-bar', title: 'Liquidity distribution' }, [
        el('div', { class: 'stacked-seg', style: { width: `${accessPct}%`, background: 'var(--bucket-isa)' } }),
        el('div', { class: 'stacked-seg', style: { width: `${penPct}%`, background: 'var(--bucket-pension)' } }),
        el('div', { class: 'stacked-seg', style: { width: `${propPct}%`, background: 'var(--bucket-realestate)' } }),
      ]),
      el('div', { class: 'grid-3', style: { gap: '0.65rem', marginTop: '0.35rem' } }, [
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: 'Accessible Now' }),
          el('div', { class: 'mini-stat-value money-val', style: { fontSize: '1.05rem' }, text: formatGBP(summary.liquidity.accessibleNow) }),
          el('div', { class: 'mini-stat-note', text: 'Cash + ISAs + GIAs' }),
        ]),
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: 'Pension Locked' }),
          el('div', { class: 'mini-stat-value money-val', style: { fontSize: '1.05rem' }, text: formatGBP(summary.liquidity.lockedPensions) }),
          el('div', { class: 'mini-stat-note', text: 'Long-term retirement' }),
        ]),
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: 'Property Equity' }),
          el('div', { class: 'mini-stat-value money-val', style: { fontSize: '1.05rem' }, text: formatGBP(summary.liquidity.illiquidProperty) }),
          el('div', { class: 'mini-stat-note', text: 'Net of mortgages' }),
        ]),
      ]),
    ]),
    el('div', { style: { borderTop: '1px solid var(--border-hairline)', paddingTop: '1rem' }, class: 'bar-group' }, [
      el('div', { class: 'eyebrow', text: 'Ownership Split' }),
      ...ownerIds.map((oid) => {
        const meta = OWNER_META[oid] || { label: oid, colorVar: 'var(--owner-joint)' };
        const ownerTotal = summary.byOwner[oid]?.total || 0;
        const pct = (Math.max(0, ownerTotal) / ownerDenom) * 100;
        return makeBarRow(
          `${meta.label} Holdings`,
          `${formatGBP(ownerTotal)} (${formatPercent(pct, { decimals: 0 })})`,
          pct,
          meta.colorVar
        );
      }),
    ]),
  ]);

  container.appendChild(el('div', { class: 'grid-2' }, [donutCard, accessAndOwnershipCard]));

  // Individual Portfolios (dynamic for 1, 2, or more members)
  const buildMemberCard = (ownerKey) => {
    const meta = OWNER_META[ownerKey] || { label: ownerKey, colorVar: 'var(--owner-1)' };
    const dataOwner = summary.byOwner[ownerKey] || { total: 0, pension: 0, isa: 0, gia: 0, cash: 0, otherDebts: 0 };
    const ownerDebt = summary.debtsByOwner[ownerKey] || { balance: 0, monthlyInterest: 0 };
    const grossOwnerAssets = Math.max(1, dataOwner.pension + dataOwner.isa + dataOwner.gia + dataOwner.cash);
    return el('div', { class: 'card' }, [
      makeCardHeader(
        `${meta.label}'s Portfolio`,
        dataOwner.otherDebts > 0
          ? 'Net of personal cards & loans'
          : 'Individual pensions, ISAs, investments & cash',
        el('div', { style: { textAlign: 'right' } }, [
          el('div', { class: 'eyebrow', text: dataOwner.otherDebts > 0 ? 'Net Holdings' : 'Total' }),
          el('div', { class: 'serif-heading money-val', style: { fontSize: '1.35rem' }, text: formatGBP(dataOwner.total) }),
        ])
      ),
      el('div', { class: 'bar-group' }, [
        makeBarRow('Pensions', formatGBP(dataOwner.pension), (dataOwner.pension / grossOwnerAssets) * 100, CATEGORY_META.pension.colorVar),
        makeBarRow('ISAs (Tax-Free)', formatGBP(dataOwner.isa), (dataOwner.isa / grossOwnerAssets) * 100, CATEGORY_META.isa.colorVar),
        makeBarRow('General Investments', formatGBP(dataOwner.gia), (dataOwner.gia / grossOwnerAssets) * 100, CATEGORY_META.gia.colorVar),
        dataOwner.cash > 0
          ? makeBarRow('Cash & Savings', formatGBP(dataOwner.cash), (dataOwner.cash / grossOwnerAssets) * 100, CATEGORY_META.cash.colorVar)
          : null,
        dataOwner.otherDebts > 0
          ? el('div', {
              class: 'flex-between',
              style: {
                marginTop: '0.35rem',
                paddingTop: '0.6rem',
                borderTop: '1px dashed var(--border-hairline)',
                fontSize: '0.84rem',
              },
            }, [
              el('span', { class: 'text-danger', style: { fontWeight: '600' }, text: 'Credit Cards & Loans' }),
              el('span', {
                class: 'text-danger money-val num',
                style: { fontWeight: '700' },
                text: `-${formatGBP(ownerDebt.balance)} (~${formatGBP(ownerDebt.monthlyInterest, { decimals: 2 })}/mo interest)`,
              }),
            ])
          : null,
      ]),
    ]);
  };

  const portfolioCards = (individualOwnerIds.length > 0 ? individualOwnerIds : ownerIds).map(buildMemberCard);
  container.appendChild(
    el('div', { class: portfolioCards.length === 1 ? 'stack-md' : 'grid-2' }, portfolioCards)
  );

  if (summary.totalOtherDebts > 0) {
    container.appendChild(
      el('div', { class: 'card stack-md' }, [
        makeCardHeader(
          'Other Debts & Interest Burn',
          `${summary.counts.debts} active credit card${summary.counts.debts === 1 ? '' : 's'} / loan${summary.counts.debts === 1 ? '' : 's'} · Weighted ${formatPercent(summary.weightedDebtApr)} APR`,
          el('button', {
            type: 'button',
            class: 'btn btn-secondary btn-sm',
            text: 'Open Debts',
            onClick: () => actions.switchView('debts'),
          })
        ),
        el('div', { class: 'grid-4' }, [
          el('div', { class: 'mini-stat' }, [
            el('div', { class: 'eyebrow', text: 'Total Other Debt' }),
            el('div', { class: 'mini-stat-value money-val text-danger', text: formatGBP(summary.totalOtherDebts) }),
            el('div', { class: 'mini-stat-note', text: 'Deducted from Net Worth' }),
          ]),
          el('div', { class: 'mini-stat' }, [
            el('div', { class: 'eyebrow', text: 'Indicative Interest / Mo' }),
            el('div', { class: 'mini-stat-value money-val text-warn', text: formatGBP(summary.totalMonthlyDebtInterest, { decimals: 2 }) }),
            el('div', { class: 'mini-stat-note money-val', text: `${formatGBP(summary.totalAnnualDebtInterest)} / year` }),
          ]),
          ...ownerIds.slice(0, 2).map((oid) => {
            const meta = OWNER_META[oid] || { label: oid };
            const dInfo = summary.debtsByOwner[oid] || { balance: 0, monthlyInterest: 0 };
            return el('div', { class: 'mini-stat' }, [
              el('div', { class: 'eyebrow', text: `${meta.label} Debts` }),
              el('div', { class: 'mini-stat-value money-val', text: formatGBP(dInfo.balance) }),
              el('div', { class: 'mini-stat-note money-val', text: `${formatGBP(dInfo.monthlyInterest, { decimals: 2 })}/mo interest` }),
            ]);
          }),
        ]),
      ])
    );
  }

  // Bottom Row: Retirement Planner Teaser + Recent History Trend
  const plannerTeaser = el('div', { class: 'card stack-md' }, [
    makeCardHeader(
      `${projection.targetYear} Horizon Outlook`,
      `${projection.scope === 'pensions' ? 'Pensions only' : 'All investable wealth'} · ${
        projection.adjustForInflation ? "Today's purchasing power" : `Nominal ${getCurrencySymbol()}`
      }`,
      el('button', {
        type: 'button',
        class: 'btn btn-secondary btn-sm',
        text: `Open ${projection.targetYear} Planner`,
        onClick: () => actions.switchView('planner'),
      })
    ),
    el('div', { class: 'grid-3', style: { gap: '0.75rem' } }, [
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Current Pot Only' }),
        el('div', { class: 'mini-stat-value money-val', text: formatGBP(projection.targetYearStats.baseTotal) }),
        el('div', { class: 'mini-stat-note', text: `${getCurrencySymbol()}0 added annually` }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'With Planned Savings' }),
        el('div', { class: 'mini-stat-value money-val text-good', text: formatGBP(projection.targetYearStats.plannedTotal) }),
        el('div', {
          class: 'mini-stat-note money-val',
          text: `${formatGBP(projection.targetYearStats.contributionGain, { signed: true })} boost`,
        }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Est. Annual Income' }),
        el('div', { class: 'mini-stat-value money-val', text: formatGBP(projection.targetYearStats.estimatedAnnualIncome) }),
        el('div', {
          class: 'mini-stat-note money-val',
          text: `${formatGBP(projection.targetYearStats.estimatedMonthlyIncome)} / month`,
        }),
      ]),
    ]),
  ]);

  const miniHistoryHost = el('div', { class: 'chart-wrap', style: { minHeight: '190px' } });
  const historyCard = el('div', { class: 'card' }, [
    makeCardHeader(
      'Net Worth Trajectory',
      snapshots.length > 0 ? `${snapshots.length} recorded snapshot${snapshots.length === 1 ? '' : 's'}` : 'Start your timeline',
      el('button', {
        type: 'button',
        class: 'btn btn-secondary btn-sm',
        text: 'View History',
        onClick: () => actions.switchView('history'),
      })
    ),
    miniHistoryHost,
  ]);

  const retirementEnabled = data?.settings?.retirementEnabled !== false;
  container.appendChild(
    retirementEnabled
      ? el('div', { class: 'grid-2' }, [plannerTeaser, historyCard])
      : historyCard
  );

  requestAnimationFrame(() => {
    renderAllocationDonut(donutHost, summary.allocationSlices, summary.netWorth);
    renderHistoryChart(miniHistoryHost, snapshots, { mode: 'total', height: 205 });
  });
}

/* ============================================================================
 * VIEW 2: PORTFOLIOS (ACCOUNT BALANCES & MANAGER)
 * ========================================================================== */
export function renderPortfolios(container, state, actions) {
  container.replaceChildren();
  const { data, ui } = state;
  const accounts = data.accounts || [];

  const filtered = accounts.filter((acc) => {
    if (!ui.showArchivedAccounts && acc.archived) return false;
    if (ui.portfolioSearch) {
      const q = ui.portfolioSearch.toLowerCase();
      const hay = `${acc.name} ${acc.provider || ''} ${acc.owner} ${acc.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Toolbar
  const groupToggle = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Group accounts by' }, [
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.portfolioGroupBy === 'owner'),
      text: 'By Owner',
      onClick: () => actions.setPortfolioGroupBy('owner'),
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.portfolioGroupBy === 'category'),
      text: 'By Wrapper',
      onClick: () => actions.setPortfolioGroupBy('category'),
    }),
  ]);

  const searchInput = el('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Filter accounts...',
    value: ui.portfolioSearch,
    style: { width: '210px' },
    onInput: (e) => actions.setPortfolioSearch(e.target.value),
  });

  const archivedToggle = el('button', {
    type: 'button',
    class: 'btn btn-ghost btn-sm',
    'aria-pressed': String(ui.showArchivedAccounts),
    text: ui.showArchivedAccounts ? 'Showing Archived' : 'Show Archived',
    onClick: () => actions.toggleShowArchivedAccounts(),
  });

  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: 'Portfolios & Accounts' }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'Update balances inline — changes save automatically to your local JSON file.',
          }),
        ]),
      ]),
      el('div', { class: 'toolbar-right' }, [
        groupToggle,
        searchInput,
        archivedToggle,
        el('button', {
          type: 'button',
          class: 'btn btn-secondary btn-sm',
          text: '+ Add Account',
          onClick: () => actions.openAccountModal(null),
        }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: 'Save & Log Snapshot',
          onClick: () => actions.openSnapshotModal(),
        }),
      ]),
    ])
  );

  if (filtered.length === 0) {
    container.appendChild(
      el('div', { class: 'card' }, [
        el('p', { class: 'secondary', text: 'No accounts match your filter. Add a new account or clear the search.' }),
      ])
    );
    return;
  }

  const groupKeys =
    ui.portfolioGroupBy === 'owner'
      ? getOwnerList(data)
      : ['pension', 'isa', 'gia', 'cash'];

  for (const key of groupKeys) {
    const groupAccounts = filtered.filter((a) =>
      ui.portfolioGroupBy === 'owner' ? a.owner === key : a.category === key
    );
    if (groupAccounts.length === 0) continue;

    const groupTotal = groupAccounts
      .filter((a) => !a.archived)
      .reduce((sum, a) => sum + getAccountValue(a), 0);

    const groupLabel =
      ui.portfolioGroupBy === 'owner'
        ? `${OWNER_META[key]?.label || key}'s Accounts`
        : CATEGORY_META[key]?.label || key;

    const groupSubtotalEl = el('div', {
      class: 'serif-heading money-val',
      style: { fontSize: '1.25rem' },
      'data-group-subtotal': key,
      text: formatGBP(groupTotal),
    });

    const rows = groupAccounts.map((acc) => {
      const catMeta = CATEGORY_META[acc.category] || CATEGORY_META.gia;
      const ownerMeta = OWNER_META[acc.owner] || OWNER_META.joint;
      const currentVal = getAccountValue(acc);

      const liveValueNode = el('div', {
        class: 'money-val num',
        style: { fontWeight: '700', fontSize: '0.92rem', textAlign: 'right' },
        text: formatGBP(currentVal),
      });

      let inputControl;
      if (acc.valuationMode === 'shares') {
        const priceInput = el('input', {
          type: 'number',
          step: '0.01',
          min: '0',
          class: 'input input-money input-has-suffix',
          value: toNumber(acc.sharePrice, 0),
          'aria-label': `${acc.name} share price`,
          onInput: (e) => {
            const val = Math.max(0, toNumber(e.target.value, 0));
            actions.updateAccountInline(acc.id, { sharePrice: val }, () => {
              liveValueNode.textContent = formatGBP(getAccountValue(acc));
              updateGroupSubtotal(container, filtered, ui.portfolioGroupBy, key);
            });
          },
        });
        inputControl = el('div', { class: 'stack-sm' }, [
          el('div', { class: 'currency-input-wrap' }, [
            priceInput,
            el('span', { class: 'currency-suffix', text: acc.priceUnit === 'pence' ? 'pence' : '£/sh' }),
          ]),
          el('div', { class: 'flex-between', style: { fontSize: '0.76rem' } }, [
            el('span', { class: 'muted num', text: `${toNumber(acc.shares, 0).toLocaleString('en-GB', { maximumFractionDigits: 4 })} sh` }),
            liveValueNode,
          ]),
        ]);
      } else {
        const balInput = el('input', {
          type: 'number',
          step: '1',
          min: '0',
          class: 'input input-money input-has-prefix',
          value: toNumber(acc.balance, 0),
          'aria-label': `${acc.name} balance`,
          onInput: (e) => {
            const val = Math.max(0, toNumber(e.target.value, 0));
            actions.updateAccountInline(acc.id, { balance: val }, () => {
              updateGroupSubtotal(container, filtered, ui.portfolioGroupBy, key);
            });
          },
        });
        inputControl = el('div', { class: 'currency-input-wrap' }, [
          el('span', { class: 'currency-prefix', text: '£' }),
          balInput,
        ]);
      }

      return el('div', { class: `account-row${acc.archived ? ' is-archived' : ''}` }, [
        el('div', {}, [
          el('div', { style: { fontWeight: '600', fontSize: '0.95rem' }, text: acc.name }),
          el('div', { class: 'muted', style: { fontSize: '0.78rem' } }, [
            acc.provider || '',
            acc.notes ? ` · ${acc.notes}` : '',
            acc.archived ? ' · Archived' : '',
          ]),
        ]),
        el('div', { class: 'flex-row' }, [
          el('span', { class: `badge badge-${acc.category}`, text: catMeta.shortLabel }),
          ui.portfolioGroupBy === 'category'
            ? el('span', { class: 'badge', text: ownerMeta.label })
            : null,
        ]),
        inputControl,
        el('div', { class: 'flex-row', style: { justifyContent: 'flex-end' } }, [
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            text: 'Edit',
            onClick: () => actions.openAccountModal(acc),
          }),
        ]),
      ]);
    });

    container.appendChild(
      el('div', { class: 'group-card' }, [
        el('div', { class: 'group-card-head' }, [
          el('div', {}, [
            el('h3', { class: 'card-title', text: groupLabel }),
            el('div', { class: 'card-subtitle', text: `${groupAccounts.length} account${groupAccounts.length === 1 ? '' : 's'}` }),
          ]),
          groupSubtotalEl,
        ]),
        el('div', { class: 'account-list' }, rows),
      ])
    );
  }
}

function updateGroupSubtotal(container, accounts, groupBy, key) {
  const subtotalEl = container.querySelector(`[data-group-subtotal="${key}"]`);
  if (!subtotalEl) return;
  const total = accounts
    .filter((a) => !a.archived && (groupBy === 'owner' ? a.owner === key : a.category === key))
    .reduce((sum, a) => sum + getAccountValue(a), 0);
  subtotalEl.textContent = formatGBP(total);
}

/* ============================================================================
 * VIEW 3: PROPERTIES & MORTGAGES
 * ========================================================================== */
export function renderProperties(container, state, actions) {
  container.replaceChildren();
  const { data } = state;
  const summary = computeSummary(data);
  const properties = (data.properties || []).filter((p) => !p.archived || state.ui.showArchivedProps);

  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: 'Properties & Mortgages' }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'Track market valuations, remaining mortgage balances, net equity, and loan-to-value.',
          }),
        ]),
      ]),
      el('div', { class: 'toolbar-right' }, [
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          'aria-pressed': String(state.ui.showArchivedProps),
          text: state.ui.showArchivedProps ? 'Showing Archived' : 'Show Archived',
          onClick: () => actions.toggleShowArchivedProps(),
        }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: '+ Add Property',
          onClick: () => actions.openPropertyModal(null),
        }),
      ]),
    ])
  );

  const summaryHeader = el('div', { class: 'grid-4' }, [
    el('div', { class: 'mini-stat' }, [
      el('div', { class: 'eyebrow', text: 'Total Property Value' }),
      el('div', { class: 'mini-stat-value money-val', id: 'prop-sum-gross', text: formatGBP(summary.realEstateGross) }),
    ]),
    el('div', { class: 'mini-stat' }, [
      el('div', { class: 'eyebrow', text: 'Total Mortgages' }),
      el('div', { class: 'mini-stat-value money-val text-danger', id: 'prop-sum-debt', text: formatGBP(summary.totalMortgages) }),
    ]),
    el('div', { class: 'mini-stat' }, [
      el('div', { class: 'eyebrow', text: 'Combined Net Equity' }),
      el('div', { class: 'mini-stat-value money-val text-good', id: 'prop-sum-net', text: formatGBP(summary.realEstateNet) }),
    ]),
    el('div', { class: 'mini-stat' }, [
      el('div', { class: 'eyebrow', text: 'Weighted Average LTV' }),
      el('div', { class: 'mini-stat-value num', id: 'prop-sum-ltv', text: formatPercent(summary.weightedLtvPct) }),
    ]),
  ]);
  container.appendChild(summaryHeader);

  const refreshPropertySummary = () => {
    const latest = computeSummary(state.data);
    const grossEl = container.querySelector('#prop-sum-gross');
    const debtEl = container.querySelector('#prop-sum-debt');
    const netEl = container.querySelector('#prop-sum-net');
    const ltvEl = container.querySelector('#prop-sum-ltv');
    if (grossEl) grossEl.textContent = formatGBP(latest.realEstateGross);
    if (debtEl) debtEl.textContent = formatGBP(latest.totalMortgages);
    if (netEl) netEl.textContent = formatGBP(latest.realEstateNet);
    if (ltvEl) ltvEl.textContent = formatPercent(latest.weightedLtvPct);
  };

  const cards = properties.map((prop) => {
    const metrics = getPropertyMetrics(prop);
    const equityValNode = el('span', {
      class: `serif-heading money-val ${metrics.netEquity >= 0 ? 'text-good' : 'text-danger'}`,
      style: { fontSize: '1.35rem' },
      text: formatGBP(metrics.netEquity),
    });
    const ltvBadge = el('span', {
      class: 'badge num',
      text: `${formatPercent(metrics.ltvPct)} LTV`,
    });
    const equityFill = el('div', {
      class: 'stacked-seg',
      style: {
        width: `${metrics.marketValue > 0 ? Math.max(0, 100 - metrics.ltvPct) : 0}%`,
        background: 'var(--bucket-realestate)',
      },
    });
    const debtFill = el('div', {
      class: 'stacked-seg',
      style: {
        width: `${metrics.marketValue > 0 ? Math.min(100, metrics.ltvPct) : 0}%`,
        background: 'var(--bucket-debt)',
      },
    });

    const syncCardMetrics = () => {
      const m = getPropertyMetrics(prop);
      equityValNode.textContent = formatGBP(m.netEquity);
      equityValNode.className = `serif-heading money-val ${m.netEquity >= 0 ? 'text-good' : 'text-danger'}`;
      ltvBadge.textContent = `${formatPercent(m.ltvPct)} LTV`;
      equityFill.style.width = `${m.marketValue > 0 ? Math.max(0, 100 - m.ltvPct) : 0}%`;
      debtFill.style.width = `${m.marketValue > 0 ? Math.min(100, m.ltvPct) : 0}%`;
      refreshPropertySummary();
    };

    const valInput = el('input', {
      type: 'number',
      step: '500',
      min: '0',
      class: 'input input-money input-has-prefix',
      value: toNumber(prop.marketValue, 0),
      'aria-label': `${prop.name} market value`,
      onInput: (e) => {
        actions.updatePropertyInline(prop.id, { marketValue: Math.max(0, toNumber(e.target.value, 0)) }, syncCardMetrics);
      },
    });

    const debtInput = el('input', {
      type: 'number',
      step: '500',
      min: '0',
      class: 'input input-money input-has-prefix',
      value: toNumber(prop.mortgageBalance, 0),
      'aria-label': `${prop.name} mortgage balance`,
      onInput: (e) => {
        actions.updatePropertyInline(prop.id, { mortgageBalance: Math.max(0, toNumber(e.target.value, 0)) }, syncCardMetrics);
      },
    });

    return el('div', { class: `property-card${prop.archived ? ' is-archived' : ''}` }, [
      el('div', { class: 'flex-between' }, [
        el('div', {}, [
          el('div', { class: 'flex-row' }, [
            el('h3', { class: 'card-title', text: prop.name }),
            el('span', { class: 'badge badge-realestate', text: OWNER_META[prop.owner]?.label || 'Joint' }),
            prop.interestRate ? el('span', { class: 'badge num', text: `${prop.interestRate}% rate` }) : null,
          ]),
          prop.notes ? el('p', { class: 'card-subtitle', text: prop.notes }) : null,
        ]),
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          text: 'Edit',
          onClick: () => actions.openPropertyModal(prop),
        }),
      ]),
      el('div', { class: 'grid-2' }, [
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', text: 'Estimated Market Value' }),
          el('div', { class: 'currency-input-wrap' }, [
            el('span', { class: 'currency-prefix', text: '£' }),
            valInput,
          ]),
        ]),
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', text: 'Mortgage Remaining' }),
          el('div', { class: 'currency-input-wrap' }, [
            el('span', { class: 'currency-prefix', text: '£' }),
            debtInput,
          ]),
        ]),
      ]),
      el('div', { class: 'stack-sm' }, [
        el('div', { class: 'flex-between' }, [
          el('div', {}, [
            el('span', { class: 'eyebrow', text: 'Net Equity · ' }),
            equityValNode,
          ]),
          ltvBadge,
        ]),
        el('div', { class: 'stacked-bar', title: 'Equity vs Mortgage' }, [equityFill, debtFill]),
      ]),
    ]);
  });

  container.appendChild(el('div', { class: 'grid-2' }, cards));
}

/* ============================================================================
 * VIEW 4: RETIREMENT & PENSION PLANNER
 * ========================================================================== */
export function renderPlanner(container, state, actions) {
  container.replaceChildren();
  const { data } = state;
  const planner = data.planner;

  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: `${planner.targetYear || 2040} Retirement & Pension Planner` }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'Model pension growth, annual ISA & pension contributions, inflation, and sustainable retirement income.',
          }),
        ]),
      ]),
    ])
  );

  const kpiHost = el('div', { class: 'grid-4' });
  const chartHost = el('div', { class: 'chart-wrap', style: { minHeight: '320px' } });
  const tableBody = el('tbody');
  let tableExpanded = false;
  const tableContainer = el('div', { class: 'table-wrap', hidden: true }, [
    el('table', { class: 'data-table' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', { text: 'Year' }),
          el('th', { class: 'text-right', text: 'Current Pot Only' }),
          el('th', { class: 'text-right', text: 'With Contributions' }),
          el('th', { class: 'text-right', text: 'Contribution Boost' }),
          el('th', { class: 'text-right', text: 'Est. Income / yr' }),
        ]),
      ]),
      tableBody,
    ]),
  ]);

  const toggleTableBtn = el('button', {
    type: 'button',
    class: 'btn btn-secondary btn-sm',
    text: 'Show Year-by-Year Table',
    onClick: () => {
      tableExpanded = !tableExpanded;
      tableContainer.hidden = !tableExpanded;
      toggleTableBtn.textContent = tableExpanded ? 'Hide Year-by-Year Table' : 'Show Year-by-Year Table';
    },
  });

  const refreshPlannerOutputs = () => {
    const proj = computeProjections(state.data);
    const stats = proj.targetYearStats;

    kpiHost.replaceChildren(
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: `${proj.targetYear} Current Pot Only` }),
        el('div', { class: 'mini-stat-value money-val', text: formatGBP(stats.baseTotal) }),
        el('div', { class: 'mini-stat-note', text: `${proj.effectiveRatePct.toFixed(1)}% effective return` }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: `${proj.targetYear} With Contributions` }),
        el('div', { class: 'mini-stat-value money-val text-good', text: formatGBP(stats.plannedTotal) }),
        el('div', { class: 'mini-stat-note money-val', text: `${formatGBP(stats.contributionGain, { signed: true })} from savings` }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Est. Annual Income' }),
        el('div', { class: 'mini-stat-value money-val', text: formatGBP(stats.estimatedAnnualIncome) }),
        el('div', { class: 'mini-stat-note money-val', text: `${formatGBP(stats.estimatedMonthlyIncome)} / month (${planner.safeWithdrawalRate}% SWR)` }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Income Goal Funded' }),
        el('div', {
          class: `mini-stat-value num ${stats.goalFundedPct >= 100 ? 'text-good' : 'text-warn'}`,
          text: formatPercent(stats.goalFundedPct, { decimals: 0 }),
        }),
        el('div', { class: 'mini-stat-note money-val', text: `Target: ${formatGBP(planner.targetAnnualIncome)}/yr` }),
      ])
    );

    renderProjectionChart(chartHost, proj, { height: 320 });

    tableBody.replaceChildren(
      ...proj.series.map((row) =>
        el('tr', {}, [
          el('td', { class: 'num', style: { fontWeight: row.year === proj.targetYear ? '700' : '500' }, text: String(row.year) }),
          el('td', { class: 'text-right money-val', text: formatGBP(row.baseTotal) }),
          el('td', { class: 'text-right money-val', style: { fontWeight: '700' }, text: formatGBP(row.plannedTotal) }),
          el('td', { class: 'text-right money-val text-good', text: formatGBP(row.contributionGain, { signed: true }) }),
          el('td', { class: 'text-right money-val', text: formatGBP(row.estimatedAnnualIncome) }),
        ])
      )
    );
  };

  // Helper for synchronized slider + numeric input
  const makeControl = ({ label, key, min, max, step, suffix = '', prefix = '' }) => {
    const numInput = el('input', {
      type: 'number',
      min,
      max,
      step,
      value: toNumber(planner[key], 0),
      class: `input input-money ${prefix ? 'input-has-prefix' : ''} ${suffix ? 'input-has-suffix' : ''}`,
      style: { width: '126px' },
    });
    const rangeInput = el('input', {
      type: 'range',
      min,
      max,
      step,
      value: toNumber(planner[key], 0),
    });

    const applyVal = (raw) => {
      const val = Math.min(max, Math.max(min, toNumber(raw, min)));
      numInput.value = val;
      rangeInput.value = val;
      actions.updatePlanner({ [key]: val }, refreshPlannerOutputs);
    };

    numInput.addEventListener('input', (e) => applyVal(e.target.value));
    rangeInput.addEventListener('input', (e) => applyVal(e.target.value));

    return el('div', { class: 'stack-sm' }, [
      el('div', { class: 'flex-between' }, [
        el('label', { class: 'field-label', text: label }),
        el('div', { class: 'currency-input-wrap' }, [
          prefix ? el('span', { class: 'currency-prefix', text: prefix }) : null,
          numInput,
          suffix ? el('span', { class: 'currency-suffix', text: suffix }) : null,
        ]),
      ]),
      rangeInput,
    ]);
  };

  const scopeBtns = el('div', { class: 'segmented' }, [
    el('button', {
      type: 'button',
      'aria-pressed': String(planner.scope !== 'investable'),
      text: 'Pensions Only',
      onClick: (e) => {
        scopeBtns.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        isaCtrl.hidden = true;
        giaCtrl.hidden = true;
        actions.updatePlanner({ scope: 'pensions' }, refreshPlannerOutputs);
      },
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(planner.scope === 'investable'),
      text: 'Pensions + ISAs + GIAs',
      onClick: (e) => {
        scopeBtns.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        isaCtrl.hidden = false;
        giaCtrl.hidden = false;
        actions.updatePlanner({ scope: 'investable' }, refreshPlannerOutputs);
      },
    }),
  ]);

  const inflationBtns = el('div', { class: 'segmented' }, [
    el('button', {
      type: 'button',
      'aria-pressed': String(Boolean(planner.adjustForInflation)),
      text: "Today's £ (Real)",
      onClick: (e) => {
        inflationBtns.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        actions.updatePlanner({ adjustForInflation: true }, refreshPlannerOutputs);
      },
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(!planner.adjustForInflation),
      text: 'Future £ (Nominal)',
      onClick: (e) => {
        inflationBtns.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        actions.updatePlanner({ adjustForInflation: false }, refreshPlannerOutputs);
      },
    }),
  ]);

  const isaCtrl = makeControl({
    label: 'Annual ISA Contribution',
    key: 'annualIsaContribution',
    min: 0,
    max: 40000,
    step: 1000,
    prefix: '£',
  });
  const giaCtrl = makeControl({
    label: 'Annual GIA Contribution',
    key: 'annualGiaContribution',
    min: 0,
    max: 100000,
    step: 1000,
    prefix: '£',
  });
  if (planner.scope !== 'investable') {
    isaCtrl.hidden = true;
    giaCtrl.hidden = true;
  }

  const controlsPanel = el('div', { class: 'card stack-md' }, [
    makeCardHeader('Assumptions', 'Adjust sliders to test scenarios'),
    el('div', { class: 'field' }, [el('span', { class: 'field-label', text: 'Portfolio Scope' }), scopeBtns]),
    el('div', { class: 'field' }, [el('span', { class: 'field-label', text: 'Purchasing Power' }), inflationBtns]),
    makeControl({ label: 'Target Year', key: 'targetYear', min: 2028, max: 2050, step: 1 }),
    makeControl({ label: 'Annual Growth Rate', key: 'growthRate', min: 2, max: 12, step: 0.5, suffix: '%' }),
    makeControl({ label: 'Inflation Rate', key: 'inflationRate', min: 0, max: 6, step: 0.5, suffix: '%' }),
    makeControl({ label: 'Annual Pension Addition', key: 'annualPensionContribution', min: 0, max: 120000, step: 2500, prefix: '£' }),
    isaCtrl,
    giaCtrl,
    makeControl({ label: 'Safe Withdrawal Rate', key: 'safeWithdrawalRate', min: 2.5, max: 5.5, step: 0.25, suffix: '%' }),
    makeControl({ label: 'Target Retirement Income / yr', key: 'targetAnnualIncome', min: 20000, max: 200000, step: 2500, prefix: '£' }),
  ]);

  const mainPanel = el('div', { class: 'stack-md' }, [
    kpiHost,
    el('div', { class: 'card stack-md' }, [
      makeCardHeader(
        'Projected Trajectory',
        'Solid emerald: with planned contributions · Dashed slate: current pot compounding alone',
        toggleTableBtn
      ),
      chartHost,
      tableContainer,
    ]),
  ]);

  container.appendChild(el('div', { class: 'grid-planner' }, [controlsPanel, mainPanel]));

  requestAnimationFrame(refreshPlannerOutputs);
}

/* ============================================================================
 * VIEW 5: HISTORY & SNAPSHOTS
 * ========================================================================== */
export function renderHistory(container, state, actions) {
  container.replaceChildren();
  const { data, ui } = state;
  const snapshots = [...(data.snapshots || [])].sort((a, b) => a.date.localeCompare(b.date));

  const modeToggle = el('div', { class: 'segmented' }, [
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.historyChartMode === 'total'),
      text: 'Total Net Worth',
      onClick: () => actions.setHistoryChartMode('total'),
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.historyChartMode === 'stacked'),
      text: 'Category Breakdown',
      onClick: () => actions.setHistoryChartMode('stacked'),
    }),
  ]);

  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: 'Wealth Timeline & Snapshots' }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'Log monthly or quarterly check-ins to track long-term compounding.',
          }),
        ]),
      ]),
      el('div', { class: 'toolbar-right' }, [
        modeToggle,
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: '+ Record Snapshot',
          onClick: () => actions.openSnapshotModal(),
        }),
      ]),
    ])
  );

  const chartHost = el('div', { class: 'chart-wrap', style: { minHeight: '275px' } });
  container.appendChild(
    el('div', { class: 'card' }, [
      makeCardHeader(
        ui.historyChartMode === 'stacked' ? 'Historical Asset Composition' : 'Historical Net Worth',
        `${snapshots.length} saved check-in${snapshots.length === 1 ? '' : 's'}`
      ),
      chartHost,
    ])
  );

  // Table (newest first)
  const desc = [...snapshots].reverse();
  const rows = desc.map((snap, idx) => {
    const prev = idx < desc.length - 1 ? desc[idx + 1] : null;
    const diff = prev ? snap.netWorth - prev.netWorth : null;
    const pct = prev && prev.netWorth ? (diff / Math.abs(prev.netWorth)) * 100 : null;

    return el('tr', {}, [
      el('td', { class: 'num', style: { fontWeight: '600' }, text: snap.date }),
      el('td', { class: 'text-right money-val', style: { fontWeight: '700' }, text: formatGBP(snap.netWorth) }),
      el('td', {
        class: `text-right money-val ${diff === null ? 'muted' : diff >= 0 ? 'text-good' : 'text-danger'}`,
        text:
          diff === null
            ? '—'
            : `${formatGBP(diff, { signed: true })}${pct !== null ? ` (${formatPercent(pct, { signed: true })})` : ''}`,
      }),
      el('td', { class: 'text-right money-val', text: formatGBP(snap.buckets?.realestate || 0) }),
      el('td', { class: 'text-right money-val', text: formatGBP(snap.buckets?.pension || 0) }),
      el('td', { class: 'text-right money-val', text: formatGBP(snap.buckets?.isa || 0) }),
      el('td', { class: 'text-right money-val', text: formatGBP((snap.buckets?.gia || 0) + (snap.buckets?.cash || 0)) }),
      el('td', { class: 'secondary', style: { maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis' }, text: snap.note || '—' }),
      el('td', { class: 'text-right' }, [
        el('div', { class: 'flex-row', style: { justifyContent: 'flex-end' } }, [
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            text: 'Details',
            onClick: () => actions.openSnapshotDetail(snap),
          }),
          el('button', {
            type: 'button',
            class: 'btn btn-danger btn-sm',
            text: 'Delete',
            onClick: () => actions.deleteSnapshot(snap.id),
          }),
        ]),
      ]),
    ]);
  });

  container.appendChild(
    el('div', { class: 'card' }, [
      makeCardHeader('Recorded Snapshots', 'Full breakdown saved with each check-in'),
      desc.length === 0
        ? el('p', { class: 'secondary', text: 'No snapshots saved yet. Click "+ Record Snapshot" above to capture your first milestone.' })
        : el('div', { class: 'table-wrap' }, [
            el('table', { class: 'data-table' }, [
              el('thead', {}, [
                el('tr', {}, [
                  el('th', { text: 'Date' }),
                  el('th', { class: 'text-right', text: 'Net Worth' }),
                  el('th', { class: 'text-right', text: 'Change' }),
                  el('th', { class: 'text-right', text: 'Property Net' }),
                  el('th', { class: 'text-right', text: 'Pensions' }),
                  el('th', { class: 'text-right', text: 'ISAs' }),
                  el('th', { class: 'text-right', text: 'GIA & Cash' }),
                  el('th', { text: 'Notes' }),
                  el('th', { class: 'text-right', text: 'Actions' }),
                ]),
              ]),
              el('tbody', {}, rows),
            ]),
          ]),
    ])
  );

  requestAnimationFrame(() => {
    renderHistoryChart(chartHost, snapshots, { mode: ui.historyChartMode, height: 275 });
  });
}

/* ============================================================================
 * VIEW 6: OTHER DEBTS & CREDIT CARDS
 * ========================================================================== */
export function renderDebts(container, state, actions) {
  container.replaceChildren();
  const { data, ui } = state;
  const allDebts = data.debts || [];
  const visibleDebts = allDebts.filter((d) => !d.archived || ui.showArchivedDebts);
  const summary = computeSummary(data);

  const sortToggle = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Sort debts by' }, [
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.debtSortMode === 'owner'),
      text: 'By Owner',
      onClick: () => actions.setDebtSortMode('owner'),
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.debtSortMode === 'interest'),
      text: 'Highest Interest First',
      onClick: () => actions.setDebtSortMode('interest'),
    }),
  ]);

  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: 'Other Debts & Credit Cards' }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'Track credit cards, personal loans, APR %, and indicative interest cost for each of us.',
          }),
        ]),
      ]),
      el('div', { class: 'toolbar-right' }, [
        sortToggle,
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          'aria-pressed': String(ui.showArchivedDebts),
          text: ui.showArchivedDebts ? 'Showing Archived' : 'Show Archived',
          onClick: () => actions.toggleShowArchivedDebts(),
        }),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: '+ Add Debt',
          onClick: () => actions.openDebtModal(null),
        }),
      ]),
    ])
  );

  // Top 4 KPI Summary Strip
  const totalDebtEl = el('div', {
    class: 'mini-stat-value money-val text-danger',
    id: 'debt-kpi-total',
    text: formatGBP(summary.totalOtherDebts),
  });
  const totalCountEl = el('div', {
    class: 'mini-stat-note',
    id: 'debt-kpi-count',
    text: `${summary.counts.debts} active card${summary.counts.debts === 1 ? '' : 's'} / loan${summary.counts.debts === 1 ? '' : 's'}`,
  });
  const monthIntEl = el('div', {
    class: 'mini-stat-value money-val text-warn',
    id: 'debt-kpi-monthly-interest',
    text: formatGBP(summary.totalMonthlyDebtInterest, { decimals: 2 }),
  });
  const yearIntEl = el('div', {
    class: 'mini-stat-value money-val text-danger',
    id: 'debt-kpi-annual-interest',
    text: formatGBP(summary.totalAnnualDebtInterest),
  });
  const dailyIntEl = el('div', {
    class: 'mini-stat-note money-val',
    id: 'debt-kpi-daily-interest',
    text: `~${formatGBP(summary.totalAnnualDebtInterest / 365, { decimals: 2 })} / day`,
  });
  const weightedAprEl = el('div', {
    class: 'mini-stat-value num',
    id: 'debt-kpi-weighted-apr',
    text: formatPercent(summary.weightedDebtApr, { decimals: 2 }),
  });

  container.appendChild(
    el('div', { class: 'grid-4' }, [
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Total Other Debt' }),
        totalDebtEl,
        totalCountEl,
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Indicative Interest / Month' }),
        monthIntEl,
        el('div', { class: 'mini-stat-note', text: 'Estimated monthly interest burn' }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Indicative Interest / Year' }),
        yearIntEl,
        dailyIntEl,
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Weighted Average APR' }),
        weightedAprEl,
        el('div', { class: 'mini-stat-note', text: 'Balance-weighted across active debts' }),
      ]),
    ])
  );

  // Per-Person Breakdown (dynamic for configured household members)
  const debtOwnerIds = getOwnerList(data);
  const personCards = debtOwnerIds.map((ownerKey) => {
    const meta = OWNER_META[ownerKey] || { label: ownerKey, colorVar: 'var(--owner-joint)' };
    const info = summary.debtsByOwner[ownerKey] || { balance: 0, monthlyInterest: 0, annualInterest: 0, weightedApr: 0 };
    const sharePct = summary.totalOtherDebts > 0 ? (info.balance / summary.totalOtherDebts) * 100 : 0;

    const balEl = el('div', {
      class: 'serif-heading money-val',
      style: { fontSize: '1.35rem' },
      'data-debt-owner-bal': ownerKey,
      text: formatGBP(info.balance),
    });
    const shareEl = el('span', {
      class: 'badge num',
      'data-debt-owner-share': ownerKey,
      text: `${formatPercent(sharePct, { decimals: 0 })} of debt`,
    });
    const moEl = el('span', {
      class: 'money-val num text-warn',
      style: { fontWeight: '700' },
      'data-debt-owner-mo': ownerKey,
      text: `${formatGBP(info.monthlyInterest, { decimals: 2 })} / mo`,
    });
    const yrEl = el('span', {
      class: 'money-val num',
      style: { fontWeight: '600' },
      'data-debt-owner-yr': ownerKey,
      text: `${formatGBP(info.annualInterest)} / yr`,
    });
    const aprEl = el('span', {
      class: 'num',
      style: { fontWeight: '600' },
      'data-debt-owner-apr': ownerKey,
      text: formatPercent(info.weightedApr, { decimals: 1 }),
    });
    const barEl = el('div', {
      class: 'bar-fill',
      'data-debt-owner-bar': ownerKey,
      style: { width: `${sharePct}%`, background: meta.colorVar },
    });

    return el('div', { class: 'debt-person-card', style: { '--person-color': meta.colorVar } }, [
      el('div', { class: 'flex-between' }, [
        el('div', {}, [
          el('div', { class: 'eyebrow', text: `${meta.label}'s Debts` }),
          balEl,
        ]),
        shareEl,
      ]),
      el('div', { class: 'bar-track' }, [barEl]),
      el('div', { class: 'stack-sm', style: { fontSize: '0.82rem' } }, [
        el('div', { class: 'flex-between' }, [
          el('span', { class: 'secondary', text: 'Indicative Monthly Interest' }),
          moEl,
        ]),
        el('div', { class: 'flex-between' }, [
          el('span', { class: 'secondary', text: 'Indicative Annual Interest' }),
          yrEl,
        ]),
        el('div', { class: 'flex-between' }, [
          el('span', { class: 'secondary', text: 'Weighted APR' }),
          aprEl,
        ]),
      ]),
    ]);
  });

  container.appendChild(el('div', { class: debtOwnerIds.length === 2 ? 'grid-2' : 'grid-3' }, personCards));

  // Visual Debt & Interest Chart Card
  const chartHost = el('div', { class: 'chart-wrap', style: { minHeight: '160px' } });
  const chartModeToggle = el('div', { class: 'segmented' }, [
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.debtChartMode !== 'balance'),
      text: 'Annual Interest (£/yr)',
      onClick: () => actions.setDebtChartMode('interest'),
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(ui.debtChartMode === 'balance'),
      text: 'Outstanding Balance (£)',
      onClick: () => actions.setDebtChartMode('balance'),
    }),
  ]);

  container.appendChild(
    el('div', { class: 'card' }, [
      makeCardHeader(
        'Interest Cost & Debt Comparison',
        'Colour-coded by owner — spot high-APR interest drain at a glance',
        chartModeToggle
      ),
      chartHost,
    ])
  );

  const refreshDebtAggregates = () => {
    const latest = computeSummary(state.data);
    totalDebtEl.textContent = formatGBP(latest.totalOtherDebts);
    totalCountEl.textContent = `${latest.counts.debts} active card${latest.counts.debts === 1 ? '' : 's'} / loan${latest.counts.debts === 1 ? '' : 's'}`;
    monthIntEl.textContent = formatGBP(latest.totalMonthlyDebtInterest, { decimals: 2 });
    yearIntEl.textContent = formatGBP(latest.totalAnnualDebtInterest);
    dailyIntEl.textContent = `~${formatGBP(latest.totalAnnualDebtInterest / 365, { decimals: 2 })} / day`;
    weightedAprEl.textContent = formatPercent(latest.weightedDebtApr, { decimals: 2 });

    debtOwnerIds.forEach((ownerKey) => {
      const info = latest.debtsByOwner[ownerKey] || { balance: 0, monthlyInterest: 0, annualInterest: 0, weightedApr: 0 };
      const pct = latest.totalOtherDebts > 0 ? (info.balance / latest.totalOtherDebts) * 100 : 0;
      const b = container.querySelector(`[data-debt-owner-bal="${ownerKey}"]`);
      const s = container.querySelector(`[data-debt-owner-share="${ownerKey}"]`);
      const m = container.querySelector(`[data-debt-owner-mo="${ownerKey}"]`);
      const y = container.querySelector(`[data-debt-owner-yr="${ownerKey}"]`);
      const a = container.querySelector(`[data-debt-owner-apr="${ownerKey}"]`);
      const bar = container.querySelector(`[data-debt-owner-bar="${ownerKey}"]`);
      if (b) b.textContent = formatGBP(info.balance);
      if (s) s.textContent = `${formatPercent(pct, { decimals: 0 })} of debt`;
      if (m) m.textContent = `${formatGBP(info.monthlyInterest, { decimals: 2 })} / mo`;
      if (y) y.textContent = `${formatGBP(info.annualInterest)} / yr`;
      if (a) a.textContent = formatPercent(info.weightedApr, { decimals: 1 });
      if (bar) bar.style.width = `${pct}%`;
    });

    renderDebtInterestChart(chartHost, state.data.debts || [], {
      mode: ui.debtChartMode === 'balance' ? 'balance' : 'interest',
    });
  };

  // Debt Cards List
  if (visibleDebts.length === 0) {
    container.appendChild(
      el('div', { class: 'card' }, [
        el('div', { class: 'flex-between', style: { flexWrap: 'wrap', gap: '1rem' } }, [
          el('div', {}, [
            el('h3', { class: 'card-title', text: 'No credit cards or other debts added yet' }),
            el('p', {
              class: 'card-subtitle',
              text: 'Add any credit card, personal loan, or car finance to see indicative monthly & annual interest by household member.',
            }),
          ]),
          el('button', {
            type: 'button',
            class: 'btn btn-primary btn-sm',
            text: '+ Add Your First Card / Loan',
            onClick: () => actions.openDebtModal(null),
          }),
        ]),
      ])
    );
  } else {
    const buildDebtCard = (debt) => {
      const m = getDebtMetrics(debt);
      const ownerMeta = OWNER_META[debt.owner] || OWNER_META.joint;
      const typeMeta = DEBT_TYPE_META[debt.debtType] || DEBT_TYPE_META.other;

      const aprBadge = el('span', {
        class: `apr-pill apr-pill-${m.severity}`,
        text: m.apr === 0 ? '0% Promo APR' : `${m.apr.toFixed(1)}% APR`,
      });

      const calloutBox = el('div', { class: `debt-interest-callout${m.apr === 0 ? ' is-zero' : ''}` });
      const paymentBreakdownHost = el('div', { class: 'stack-sm' });

      const syncCardMetrics = () => {
        const latest = getDebtMetrics(debt);
        aprBadge.className = `apr-pill apr-pill-${latest.severity}`;
        aprBadge.textContent = latest.apr === 0 ? '0% Promo APR' : `${latest.apr.toFixed(1)}% APR`;
        calloutBox.className = `debt-interest-callout${latest.apr === 0 ? ' is-zero' : ''}`;

        calloutBox.replaceChildren(
          el('div', {}, [
            el('div', { class: 'eyebrow', text: 'Indicative Interest Cost' }),
            el('div', {
              class: `money-val num ${latest.apr === 0 ? 'text-good' : 'text-danger'}`,
              style: { fontSize: '1.15rem', fontWeight: '700' },
              text: `${formatGBP(latest.indicativeMonthlyInterest, { decimals: 2 })} / mo`,
            }),
          ]),
          el('div', { style: { textAlign: 'right' } }, [
            el('div', {
              class: 'money-val num',
              style: { fontWeight: '700', fontSize: '0.92rem' },
              text: `${formatGBP(latest.indicativeAnnualInterest)} / year`,
            }),
            el('div', {
              class: 'muted money-val',
              style: { fontSize: '0.75rem' },
              text: `~${formatGBP(latest.dailyInterest, { decimals: 2 })} / day`,
            }),
          ])
        );

        paymentBreakdownHost.replaceChildren();
        if (latest.utilizationPct !== null) {
          paymentBreakdownHost.appendChild(
            el('div', { class: 'flex-between', style: { fontSize: '0.78rem' } }, [
              el('span', { class: 'secondary', text: 'Credit Limit Utilization' }),
              el('span', {
                class: `num money-val ${latest.utilizationPct > 75 ? 'text-danger' : latest.utilizationPct > 30 ? 'text-warn' : 'text-good'}`,
                style: { fontWeight: '700' },
                text: `${formatPercent(latest.utilizationPct, { decimals: 0 })} of ${formatGBP(latest.creditLimit)}`,
              }),
            ])
          );
        }

        if (latest.monthlyPayment !== null && latest.monthlyPayment > 0 && latest.balance > 0) {
          const intPct = latest.interestShareOfPaymentPct;
          const prinPct = Math.max(0, 100 - intPct);
          const payoffLabel = !latest.coversInterest
            ? 'Payment does not cover monthly interest'
            : latest.monthsToPayoff === 1
              ? '1 month to pay off'
              : `${latest.monthsToPayoff} months (~${(latest.monthsToPayoff / 12).toFixed(1)} yrs) to clear`;

          paymentBreakdownHost.appendChild(
            el('div', { class: 'stack-sm', style: { marginTop: '0.2rem' } }, [
              el('div', { class: 'flex-between', style: { fontSize: '0.78rem' } }, [
                el('span', { class: 'secondary money-val', text: `Payment ${formatGBP(latest.monthlyPayment)}/mo split` }),
                el('span', {
                  class: `num ${latest.coversInterest ? 'secondary' : 'text-danger'}`,
                  style: { fontWeight: '600' },
                  text: payoffLabel,
                }),
              ]),
              el('div', { class: 'stacked-bar', style: { height: '9px' }, title: 'Interest vs Principal split' }, [
                el('div', { class: 'stacked-seg', style: { width: `${intPct}%`, background: 'var(--bucket-debt)' } }),
                el('div', { class: 'stacked-seg', style: { width: `${prinPct}%`, background: 'var(--status-good)' } }),
              ]),
              el('div', { class: 'flex-between', style: { fontSize: '0.73rem' } }, [
                el('span', { class: 'text-danger money-val', text: `Interest: ${formatGBP(latest.indicativeMonthlyInterest, { decimals: 2 })} (${Math.round(intPct)}%)` }),
                el('span', { class: 'text-good money-val', text: `Principal: ${formatGBP(latest.principalPerMonth, { decimals: 2 })}` }),
              ]),
            ])
          );
        }
      };

      syncCardMetrics();

      const balInput = el('input', {
        type: 'number',
        step: '1',
        min: '0',
        class: 'input input-money input-has-prefix',
        value: toNumber(debt.balance, 0),
        'aria-label': `${debt.name} outstanding balance`,
        onInput: (e) => {
          actions.updateDebtInline(
            debt.id,
            { balance: Math.max(0, toNumber(e.target.value, 0)) },
            () => {
              syncCardMetrics();
              refreshDebtAggregates();
            }
          );
        },
      });

      const aprInput = el('input', {
        type: 'number',
        step: '0.1',
        min: '0',
        max: '200',
        class: 'input input-money input-has-suffix',
        value: toNumber(debt.apr, 0),
        'aria-label': `${debt.name} APR percent`,
        onInput: (e) => {
          actions.updateDebtInline(
            debt.id,
            { apr: Math.max(0, toNumber(e.target.value, 0)) },
            () => {
              syncCardMetrics();
              refreshDebtAggregates();
            }
          );
        },
      });

      return el('div', { class: `debt-card${debt.archived ? ' is-archived' : ''}` }, [
        el('div', { class: 'flex-between' }, [
          el('div', {}, [
            el('div', { class: 'flex-row', style: { flexWrap: 'wrap' } }, [
              el('h3', { class: 'card-title', text: debt.name }),
              el('span', { class: 'badge', text: ownerMeta.label }),
              el('span', { class: 'badge', text: typeMeta.label }),
              aprBadge,
              debt.promoEndDate ? el('span', { class: 'badge num', text: `0% ends ${debt.promoEndDate}` }) : null,
              debt.archived ? el('span', { class: 'badge', text: 'Archived' }) : null,
            ]),
            debt.provider || debt.notes
              ? el('p', {
                  class: 'card-subtitle',
                  text: [debt.provider, debt.notes].filter(Boolean).join(' · '),
                })
              : null,
          ]),
          el('button', {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            text: 'Edit',
            onClick: () => actions.openDebtModal(debt),
          }),
        ]),
        el('div', { class: 'grid-2' }, [
          el('div', { class: 'field' }, [
            el('label', { class: 'field-label', text: 'Outstanding Balance' }),
            el('div', { class: 'currency-input-wrap' }, [
              el('span', { class: 'currency-prefix', text: '£' }),
              balInput,
            ]),
          ]),
          el('div', { class: 'field' }, [
            el('label', { class: 'field-label', text: 'APR (%)' }),
            el('div', { class: 'currency-input-wrap' }, [
              aprInput,
              el('span', { class: 'currency-suffix', text: '% APR' }),
            ]),
          ]),
        ]),
        calloutBox,
        paymentBreakdownHost,
      ]);
    };

    if (ui.debtSortMode === 'interest') {
      const sorted = [...visibleDebts].sort(
        (a, b) => getDebtMetrics(b).indicativeAnnualInterest - getDebtMetrics(a).indicativeAnnualInterest
      );
      container.appendChild(el('div', { class: 'grid-2' }, sorted.map(buildDebtCard)));
    } else {
      for (const ownerKey of debtOwnerIds) {
        const ownerDebts = visibleDebts.filter((d) => d.owner === ownerKey);
        if (ownerDebts.length === 0) continue;
        container.appendChild(
          el('div', { class: 'stack-sm' }, [
            el('div', { class: 'eyebrow', text: `${OWNER_META[ownerKey].label}'s Cards & Loans (${ownerDebts.length})` }),
            el('div', { class: 'grid-2' }, ownerDebts.map(buildDebtCard)),
          ])
        );
      }
    }
  }

  requestAnimationFrame(() => {
    renderDebtInterestChart(chartHost, allDebts, {
      mode: ui.debtChartMode === 'balance' ? 'balance' : 'interest',
    });
  });
}
