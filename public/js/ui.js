/**
 * Safe DOM helpers and view renderers for the 5-tab dashboard experience.
 */

import {
  CATEGORY_META,
  DEBT_TYPE_META,
  OWNER_META,
  addMonthsLabel,
  computeDebtStrategies,
  computeProjections,
  computeRetirementBridge,
  computeSummary,
  formatGBP,
  formatOwnerLabel,
  formatPercent,
  getAccountValue,
  getCurrencySymbol,
  getDebtMetrics,
  getEffectiveMinPayment,
  getOwnerList,
  getPropertyMetrics,
  toNumber,
} from './calculations.js';
import {
  renderAllocationDonut,
  renderDebtInterestChart,
  renderDebtPaydownChart,
  renderHistoryChart,
  renderProjectionChart,
  renderRetirementBridgeChart,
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

  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: 'Wealth Overview' }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'Combined household net worth across accounts, properties, and debts.',
          }),
        ]),
      ]),
    ])
  );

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
            text: 'Update Accounts',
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

  const debtsEnabled = data?.settings?.debtsEnabled !== false;
  const stripCards = debtsEnabled ? [...assetBucketCards, debtBucketCard] : [...assetBucketCards];
  const stripGridClass =
    stripCards.length > 5 ? 'grid-3' : stripCards.length === 4 ? 'grid-4' : 'grid-5';
  container.appendChild(
    el('div', { class: stripGridClass }, stripCards)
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
        formatOwnerLabel(ownerKey, 'Portfolio'),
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
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: 'Accounts & Portfolios' }),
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
          class: 'btn btn-primary btn-sm',
          text: '+ Add Account',
          onClick: () => actions.openAccountModal(null),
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
        ? formatOwnerLabel(key, 'Accounts')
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
 * VIEW 4: RETIREMENT & STATE PENSION BRIDGE PLANNER
 * ========================================================================== */
export function renderPlanner(container, state, actions) {
  container.replaceChildren();
  const { data } = state;
  const planner = data.planner || {};
  const currencySym = getCurrencySymbol();

  const plural = (count, singular, pluralWord) =>
    `${count} ${count === 1 ? singular : pluralWord || `${singular}s`}`;

  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', {
            class: 'serif-heading',
            style: { fontSize: '1.5rem' },
            text: 'Retirement & Pension Bridge Planner',
          }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'See how your pension grows until you stop contributing, funds the bridge to State Pension age, and lasts through retirement.',
          }),
        ]),
      ]),
    ])
  );

  const milestoneHost = el('div', { class: 'retirement-milestone-grid' });
  const chartTitleEl = el('h3', { class: 'card-title' });
  const chartSubEl = el('p', { class: 'card-subtitle' });
  const chartHost = el('div', { class: 'chart-wrap', style: { minHeight: '275px' } });
  const hoverReadoutEl = el('div', { class: 'retirement-hover-bar' });
  const coastNoteEl = el('div', { class: 'retirement-coast-note', hidden: true });
  const incomeMixHost = el('div', { class: 'card stack-md' });
  const tableBody = el('tbody');
  let tableExpanded = false;

  const tableContainer = el('div', { class: 'table-wrap', style: { maxHeight: '260px', overflowY: 'auto' }, hidden: true }, [
    el('table', { class: 'data-table' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', { text: 'Age (Year)' }),
          el('th', { class: 'text-right', text: 'Pot Balance' }),
          el('th', { class: 'text-right', text: 'Contribution' }),
          el('th', { class: 'text-right', text: 'Pot Draw' }),
          el('th', { class: 'text-right', text: 'State Pension' }),
        ]),
      ]),
      tableBody,
    ]),
  ]);

  const toggleTableBtn = el('button', {
    type: 'button',
    class: 'btn btn-secondary btn-sm',
    text: 'Show Age Table',
    onClick: () => {
      tableExpanded = !tableExpanded;
      tableContainer.hidden = !tableExpanded;
      toggleTableBtn.textContent = tableExpanded ? 'Hide Age Table' : 'Show Age Table';
    },
  });

  const effRateLabelEl = el('span', { class: 'muted num', style: { fontSize: '0.73rem' } });
  const advancedSummaryMetaEl = el('span', { class: 'retirement-advanced-meta num' });
  const spSliderWrap = el('div', { class: 'stack-sm' });

  const makePotBreakdown = (row) =>
    el('div', { class: 'milestone-breakdown' }, [
      el('div', { class: 'milestone-breakdown-row' }, [
        el('span', { text: 'Pensions' }),
        el('span', { class: 'num money-val', text: formatGBP(row.pensionPot) }),
      ]),
      el('div', { class: 'milestone-breakdown-row' }, [
        el('span', { text: 'Savings (ISA/GIA)' }),
        el('span', { class: 'num money-val', text: formatGBP(row.savingsPot) }),
      ]),
    ]);

  const refreshPlannerOutputs = () => {
    const m = computeRetirementBridge(state.data);
    const { main } = m;

    effRateLabelEl.textContent = `(${m.effectiveRatePct.toFixed(1)}% ${m.adjustForInflation ? 'real' : 'nominal'})`;
    advancedSummaryMetaEl.textContent = `${m.nominalGrowthPct.toFixed(1)}% growth · ${m.inflationPct.toFixed(1)}% infl. · ${m.adjustForInflation ? "Today's" : 'Future'} ${currencySym}`;

    if (m.coastYears > 0) {
      coastNoteEl.hidden = false;
      coastNoteEl.replaceChildren(
        'Coasting for ',
        el('strong', { text: plural(m.coastYears, 'year') }),
        ` (Age ${m.stopContributingAge}–${m.drawdownStartAge}) with no new contributions while the pot compounds.`
      );
    } else {
      coastNoteEl.hidden = true;
    }

    spSliderWrap.hidden = !m.includeStatePension;

    // 3 Chronological Milestone Cards
    const runsOutVal = main.depletedAge
      ? `Age ${main.depletedAge} (${main.depletedYear})`
      : `Age ${m.simEndAge}+`;
    const runsOutDanger = Boolean(main.depletedAge && main.depletedAge <= m.chartEndAge);
    const runsOutNote = runsOutDanger
      ? `Pot reaches ${currencySym}0 (${formatGBP(m.postStatePensionDraw)}/yr draw)`
      : main.depletedAge
        ? `Lasts past ${m.chartEndAge} (${formatGBP(main.atChartEnd.pot)} left at ${m.chartEndAge})`
        : `Self-sustaining (${formatGBP(main.atChartEnd.pot)} at ${m.chartEndAge})`;

    const showBreakdown = m.scope === 'investable';

    milestoneHost.replaceChildren(
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: `1. Pot at Age ${m.drawdownStartAge}` }),
        el('div', { class: 'mini-stat-value money-val text-warn', text: formatGBP(main.atDrawStart.pot) }),
        showBreakdown
          ? el('div', { class: 'mini-stat-note' }, [makePotBreakdown(main.atDrawStart)])
          : el('div', { class: 'mini-stat-note', text: 'When private pension drawdown begins' }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: `2. Pot at Age ${m.statePensionAge}` }),
        el('div', { class: 'mini-stat-value money-val text-good', text: formatGBP(main.atStateAge.pot) }),
        showBreakdown
          ? el('div', { class: 'mini-stat-note' }, [makePotBreakdown(main.atStateAge)])
          : el('div', {
              class: 'mini-stat-note money-val',
              text:
                m.bridgeYears > 0
                  ? `After ${plural(m.bridgeYears, 'year')} drawing ${formatGBP(m.targetAnnualIncome)}/yr`
                  : 'State Pension starts with drawdown',
            }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: '3. Pension Runs Out At' }),
        el('div', {
          class: `mini-stat-value num ${runsOutDanger ? 'text-danger' : 'text-good'}`,
          text: runsOutVal,
        }),
        el('div', { class: 'mini-stat-note money-val', text: runsOutNote }),
      ])
    );

    // Chart Header & SVG
    chartTitleEl.textContent = `Full Pension Journey (Age ${m.currentAge} → ${m.chartEndAge})`;
    chartSubEl.textContent = `1. Build pot → 2. Draw full income during bridge (${m.drawdownStartAge}–${m.statePensionAge}) → 3. Lower draw once State Pension starts`;
    renderRetirementBridgeChart(chartHost, m, { readoutEl: hoverReadoutEl });

    // Age-by-Age Table
    tableBody.replaceChildren(
      ...main.rows.map((row) => {
        const isMilestone = row.age === m.drawdownStartAge || row.age === m.statePensionAge;
        return el(
          'tr',
          { style: isMilestone ? { background: 'var(--bg-subtle)', fontWeight: '700' } : {} },
          [
            el('td', { class: 'num', text: `Age ${row.age} (${row.year})` }),
            el('td', { class: 'text-right money-val', text: formatGBP(row.pot) }),
            el('td', {
              class: 'text-right money-val text-good',
              text: row.contrib > 0 ? `+${formatGBP(row.contrib)}` : '—',
            }),
            el('td', {
              class: 'text-right money-val text-warn',
              text: row.potDraw > 0 ? `-${formatGBP(row.potDraw)}` : '—',
            }),
            el('td', {
              class: 'text-right money-val',
              text: row.stateInc > 0 ? formatGBP(row.stateInc) : '—',
            }),
          ]
        );
      })
    );

    // Income Mix Card
    const spInc = m.includeStatePension ? Math.min(m.targetAnnualIncome, m.statePensionAnnual) : 0;
    const postPotDraw = Math.max(0, m.targetAnnualIncome - spInc);
    const potPctPost = m.targetAnnualIncome > 0 ? (postPotDraw / m.targetAnnualIncome) * 100 : 0;
    const spPctPost = m.targetAnnualIncome > 0 ? (spInc / m.targetAnnualIncome) * 100 : 0;
    const bridgeEndAge = Math.max(m.drawdownStartAge, m.statePensionAge - 1);

    const potSourceLabel = m.scope === 'investable' ? 'Personal Pot' : 'Personal Pension';

    incomeMixHost.replaceChildren(
      makeCardHeader(
        `Where Your ${formatGBP(m.targetAnnualIncome)}/yr Income Comes From`,
        'How the annual draw on your personal pot changes once UK State Pension begins'
      ),
      el('div', { class: 'stack-md', style: { fontSize: '0.82rem' } }, [
        m.bridgeYears > 0
          ? el('div', { class: 'stack-sm' }, [
              el('div', { class: 'flex-between', style: { flexWrap: 'wrap', gap: '0.35rem' } }, [
                el('span', {
                  style: { fontWeight: '600' },
                  text: `Bridge Phase · Age ${m.drawdownStartAge}–${bridgeEndAge} (${plural(m.bridgeYears, 'year')})`,
                }),
                el('span', { class: 'secondary num money-val' }, [
                  el('strong', { class: 'text-warn', text: `${formatGBP(m.targetAnnualIncome)}/yr` }),
                  ` from ${potSourceLabel} (100%)`,
                ]),
              ]),
              el('div', { class: 'income-mix-bar' }, [
                el('div', { style: { width: '100%', height: '100%', background: 'var(--status-warn)' } }),
              ]),
            ])
          : null,
        el('div', { class: 'stack-sm' }, [
          el('div', { class: 'flex-between', style: { flexWrap: 'wrap', gap: '0.35rem' } }, [
            el('span', { style: { fontWeight: '600' }, text: `From Age ${m.statePensionAge} Onwards` }),
            el('span', { class: 'secondary num money-val' }, [
              el('strong', { class: 'text-warn', text: `${formatGBP(postPotDraw)}/yr` }),
              ` ${potSourceLabel} (${Math.round(potPctPost)}%)`,
              m.includeStatePension
                ? el('span', {}, [
                    ' + ',
                    el('strong', { class: 'text-good', text: `${formatGBP(spInc)}/yr` }),
                    ` State Pension (${Math.round(spPctPost)}%)`,
                  ])
                : null,
            ]),
          ]),
          el('div', { class: 'income-mix-bar' }, [
            potPctPost > 0
              ? el('div', { style: { width: `${potPctPost.toFixed(1)}%`, height: '100%', background: 'var(--status-warn)' } })
              : null,
            spPctPost > 0
              ? el('div', { style: { width: `${spPctPost.toFixed(1)}%`, height: '100%', background: 'var(--status-good)' } })
              : null,
          ]),
        ]),
      ])
    );
  };

  // Helper for compact age inputs (2x2 grid)
  const makeAgeInput = (label, key, fallback, min, max) => {
    const inp = el('input', {
      type: 'number',
      min,
      max,
      step: '1',
      value: Math.round(toNumber(planner[key], fallback)),
      class: 'input input-money',
      'aria-label': label,
    });
    inp.addEventListener('change', (e) => {
      const val = Math.min(max, Math.max(min, Math.round(toNumber(e.target.value, fallback))));
      inp.value = val;
      const patch = { [key]: val };
      if (key === 'drawdownStartAge') {
        const curAge = Math.round(toNumber(state.data.planner?.currentAge, 41));
        patch.targetYear = new Date().getFullYear() + Math.max(1, val - curAge);
      }
      actions.updatePlanner(patch, refreshPlannerOutputs);
    });
    return el('div', { class: 'field' }, [
      el('label', { class: 'field-label', text: label }),
      inp,
    ]);
  };

  // Helper for synchronized slider + numeric input
  const makeControl = ({ label, key, fallback, min, max, step, suffix = '', prefix = '', helper = '', extraLabelNode = null }) => {
    const initial = toNumber(planner[key], fallback);
    const numInput = el('input', {
      type: 'number',
      min,
      max,
      step,
      value: initial,
      class: `input input-money ${prefix ? 'input-has-prefix' : ''} ${suffix ? 'input-has-suffix' : ''}`,
      style: { width: '116px' },
    });
    const rangeInput = el('input', {
      type: 'range',
      min,
      max,
      step,
      value: Math.min(max, Math.max(min, initial)),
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
      el('div', { class: 'flex-between', style: { gap: '0.5rem' } }, [
        el('label', { class: 'field-label' }, [label, extraLabelNode ? ' ' : null, extraLabelNode]),
        el('div', { class: 'currency-input-wrap' }, [
          prefix ? el('span', { class: 'currency-prefix', text: prefix }) : null,
          numInput,
          suffix ? el('span', { class: 'currency-suffix', text: suffix }) : null,
        ]),
      ]),
      rangeInput,
      helper ? el('div', { class: 'retirement-helper-note', text: helper }) : null,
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
      'aria-pressed': String(planner.adjustForInflation !== false),
      text: `Today's ${currencySym} (Real)`,
      onClick: (e) => {
        inflationBtns.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        e.currentTarget.setAttribute('aria-pressed', 'true');
        actions.updatePlanner({ adjustForInflation: true }, refreshPlannerOutputs);
      },
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(planner.adjustForInflation === false),
      text: `Future ${currencySym} (Nominal)`,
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
    fallback: 10000,
    min: 0,
    max: 40000,
    step: 1000,
    prefix: currencySym,
  });
  const giaCtrl = makeControl({
    label: 'Annual GIA Contribution',
    key: 'annualGiaContribution',
    fallback: 0,
    min: 0,
    max: 100000,
    step: 1000,
    prefix: currencySym,
  });
  if (planner.scope !== 'investable') {
    isaCtrl.hidden = true;
    giaCtrl.hidden = true;
  }

  const spToggle = el('input', {
    type: 'checkbox',
    checked: planner.includeStatePension !== false,
  });
  spToggle.addEventListener('change', () => {
    actions.updatePlanner({ includeStatePension: spToggle.checked }, refreshPlannerOutputs);
  });

  spSliderWrap.appendChild(
    makeControl({
      label: 'Est. State Pension / yr',
      key: 'statePensionAnnual',
      fallback: 23946,
      min: 0,
      max: 35000,
      step: 500,
      prefix: currencySym,
      helper: `1 full record ~${currencySym}11,973/yr · Couple ~${currencySym}23,946/yr`,
    })
  );

  const advancedDetails = el('details', { class: 'retirement-advanced' }, [
    el('summary', { class: 'retirement-advanced-summary' }, [
      el('span', { class: 'retirement-advanced-title', text: 'Advanced Assumptions' }),
      advancedSummaryMetaEl,
    ]),
    el('div', { class: 'retirement-advanced-body stack-md' }, [
      el('div', { class: 'field' }, [el('span', { class: 'field-label', text: 'Purchasing Power' }), inflationBtns]),
      makeControl({
        label: 'Growth Rate',
        key: 'growthRate',
        fallback: 6.0,
        min: 1,
        max: 12,
        step: 0.5,
        suffix: '%',
        helper: 'Default 6.0%: pragmatic diversified portfolio net of fees',
      }),
      makeControl({
        label: 'Inflation Rate',
        key: 'inflationRate',
        fallback: 3.0,
        min: 0,
        max: 8,
        step: 0.5,
        suffix: '%',
        extraLabelNode: effRateLabelEl,
        helper: 'Default 3.0%: between BoE 2% target & 100-year UK average',
      }),
      spSliderWrap,
    ]),
  ]);

  const controlsPanel = el('div', { class: 'card stack-md' }, [
    makeCardHeader('Retirement Timeline', 'Set your key ages and annual contributions'),
    el('div', { class: 'retirement-age-grid' }, [
      makeAgeInput('Current Age', 'currentAge', 41, 18, 75),
      makeAgeInput('Stop Contributing', 'stopContributingAge', 55, 18, 75),
      makeAgeInput('Start Drawing Pension', 'drawdownStartAge', 57, 55, 75),
      makeAgeInput('State Pension Age', 'statePensionAge', 67, 65, 75),
    ]),
    coastNoteEl,
    el('div', { class: 'field' }, [el('span', { class: 'field-label', text: 'Portfolio Scope' }), scopeBtns]),
    makeControl({
      label: 'Annual Pension Addition',
      key: 'annualPensionContribution',
      fallback: 20000,
      min: 0,
      max: 120000,
      step: 2000,
      prefix: currencySym,
    }),
    isaCtrl,
    giaCtrl,
    makeControl({
      label: 'Target Retirement Income / yr',
      key: 'targetAnnualIncome',
      fallback: 45000,
      min: 15000,
      max: 200000,
      step: 2000,
      prefix: currencySym,
    }),
    el('label', { class: 'flex-between', style: { fontSize: '0.84rem', fontWeight: '600', cursor: 'pointer' } }, [
      el('span', { text: 'Include UK State Pension' }),
      spToggle,
    ]),
    advancedDetails,
    el('p', {
      class: 'debt-disclaimer',
      text: 'Illustrative projections only — not financial advice. Assumes constant returns, proportional drawdown across pensions and savings, and does not model income tax or market volatility.',
    }),
  ]);

  const chartCard = el('div', { class: 'card stack-md' }, [
    el('div', { class: 'card-header', style: { marginBottom: '0.35rem', flexWrap: 'wrap' } }, [
      el('div', {}, [chartTitleEl, chartSubEl]),
      toggleTableBtn,
    ]),
    chartHost,
    hoverReadoutEl,
    tableContainer,
  ]);

  const mainPanel = el('div', { class: 'stack-md' }, [
    milestoneHost,
    chartCard,
    incomeMixHost,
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
        ? el('p', { class: 'secondary', text: 'No snapshots saved yet. Click "Record snapshot" in the top bar to capture your first milestone.' })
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
 * VIEW 6: OTHER DEBTS & CREDIT CARDS (CONSOLIDATED TRACKER + DEBT STRATEGY)
 * ========================================================================== */
export function renderDebts(container, state, actions) {
  container.replaceChildren();
  const { data, ui } = state;
  const allDebts = data.debts || [];
  const visibleDebts = allDebts.filter((d) => !d.archived || ui.showArchivedDebts);
  const summary = computeSummary(data);
  const selectedStrategy = ['avalanche', 'hybrid', 'snowball'].includes(ui.debtStrategy)
    ? ui.debtStrategy
    : 'avalanche';
  const extraMonthly = Math.max(0, toNumber(ui.debtExtraMonthly, 0));
  const analyticsTab = ['paydown', 'interest', 'side-by-side'].includes(ui.debtAnalyticsTab)
    ? ui.debtAnalyticsTab
    : 'paydown';
  const currencySym = getCurrencySymbol();

  const plural = (count, singular, pluralWord) =>
    `${count} ${count === 1 ? singular : pluralWord || `${singular}s`}`;

  const strategyTitle = (key) =>
    key === 'hybrid' ? 'Hybrid' : key === 'snowball' ? 'Snowball' : 'Avalanche';

  // Header Toolbar (no redundant sort toggle — cards auto-order by selected strategy)
  container.appendChild(
    el('div', { class: 'toolbar' }, [
      el('div', { class: 'toolbar-left' }, [
        el('div', {}, [
          el('h2', { class: 'serif-heading', style: { fontSize: '1.5rem' }, text: 'Other Debts & Credit Cards' }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.84rem' },
            text: 'Track credit cards, personal loans, APR %, and model illustrative payoff strategies.',
          }),
        ]),
      ]),
      el('div', { class: 'toolbar-right' }, [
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

  let strategies = computeDebtStrategies(allDebts, extraMonthly);

  // Row 1: Top 4 KPI Summary Strip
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
    text: `${formatGBP(summary.totalMonthlyDebtInterest, { decimals: 2 })} / mo`,
  });
  const yearDailyIntEl = el('div', {
    class: 'mini-stat-note money-val',
    id: 'debt-kpi-annual-interest',
    text: `${formatGBP(summary.totalAnnualDebtInterest)}/yr · ~${formatGBP(summary.totalAnnualDebtInterest / 365, { decimals: 2 })}/day`,
  });
  const weightedAprEl = el('div', {
    class: 'mini-stat-value num',
    id: 'debt-kpi-weighted-apr',
    text: formatPercent(summary.weightedDebtApr, { decimals: 2 }),
  });
  const debtFreeValEl = el('div', {
    class: 'mini-stat-value money-val text-good',
    id: 'debt-kpi-debt-free',
    text: strategies.hasDebts ? strategies[selectedStrategy].debtFreeDate : 'Debt-free',
  });
  const debtFreeNoteEl = el('div', {
    class: 'mini-stat-note money-val',
    id: 'debt-kpi-debt-free-note',
    text: 'No active debt balances',
  });

  container.appendChild(
    el('div', { class: 'grid-4' }, [
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Total Other Debt' }),
        totalDebtEl,
        totalCountEl,
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Indicative Interest' }),
        monthIntEl,
        yearDailyIntEl,
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Weighted Average APR' }),
        weightedAprEl,
        el('div', { class: 'mini-stat-note', text: 'Balance-weighted across active debts' }),
      ]),
      el('div', { class: 'mini-stat' }, [
        el('div', { class: 'eyebrow', text: 'Projected Debt-Free' }),
        debtFreeValEl,
        debtFreeNoteEl,
      ]),
    ])
  );

  // Row 2: Compact Household Debt Split Strip
  const debtOwnerIds = getOwnerList(data);
  const splitBarEl = el('div', { class: 'stacked-bar', style: { height: '10px' } });
  const splitTilesHost = el('div', {
    class: `debt-split-grid${debtOwnerIds.length === 2 ? ' is-two' : ''}`,
  });

  const renderOwnershipSplit = (latestSummary) => {
    splitBarEl.replaceChildren();
    splitTilesHost.replaceChildren();
    debtOwnerIds.forEach((ownerKey) => {
      const meta = OWNER_META[ownerKey] || { label: ownerKey, colorVar: 'var(--owner-joint)' };
      const info = latestSummary.debtsByOwner[ownerKey] || {
        balance: 0,
        monthlyInterest: 0,
        annualInterest: 0,
        weightedApr: 0,
      };
      const sharePct = latestSummary.totalOtherDebts > 0 ? (info.balance / latestSummary.totalOtherDebts) * 100 : 0;

      if (sharePct > 0) {
        splitBarEl.appendChild(
          el('div', {
            class: 'stacked-seg',
            style: { width: `${sharePct}%`, background: meta.colorVar },
            title: `${formatOwnerLabel(ownerKey, 'Debts')}: ${formatGBP(info.balance)} (${formatPercent(sharePct, { decimals: 0 })})`,
          })
        );
      }

      splitTilesHost.appendChild(
        el('div', { class: 'debt-split-tile' }, [
          el('div', { class: 'flex-row', style: { minWidth: '0' } }, [
            el('span', { class: 'debt-split-dot', style: { background: meta.colorVar } }),
            el('div', { style: { minWidth: '0' } }, [
              el('div', { style: { fontWeight: '600' }, text: formatOwnerLabel(ownerKey, 'Debts') }),
              el('div', {
                class: 'muted money-val num',
                style: { fontSize: '0.73rem' },
                text: `${formatGBP(info.monthlyInterest, { decimals: 2 })}/mo · ${formatPercent(info.weightedApr, { decimals: 1 })} APR`,
              }),
            ]),
          ]),
          el('div', { style: { textAlign: 'right', flexShrink: '0' } }, [
            el('div', { class: 'money-val num', style: { fontWeight: '700' }, text: formatGBP(info.balance) }),
            el('div', { class: 'muted num', style: { fontSize: '0.73rem' }, text: formatPercent(sharePct, { decimals: 0 }) }),
          ]),
        ])
      );
    });
  };

  renderOwnershipSplit(summary);

  container.appendChild(
    el('div', { class: 'card stack-sm' }, [
      el('div', { class: 'flex-between', style: { flexWrap: 'wrap', gap: '0.5rem' } }, [
        el('div', { class: 'eyebrow', text: 'Household Debt Split' }),
        el('div', {
          class: 'muted',
          style: { fontSize: '0.76rem' },
          text: 'Share of balances, monthly interest burn & weighted APR by owner',
        }),
      ]),
      splitBarEl,
      splitTilesHost,
    ])
  );

  // Row 3: 2-Column Payoff Strategy Studio + Unified Analytics Card
  const summaryBoxHost = el('div', { class: 'debt-summary-box' });
  const estNoteEl = el('p', {
    class: 'muted',
    style: { fontSize: '0.74rem', lineHeight: '1.45' },
    hidden: !strategies.hasEstimatedMin,
    text: `* Accounts marked (est.) have no saved monthly payment; an illustrative minimum of 2.5% of balance (min ${currencySym}25) is used.`,
  });
  const strategyCardsHost = el('div', { class: 'strategy-cards-grid' });
  const analyticsBodyHost = el('div', { class: 'chart-wrap', style: { minHeight: '190px' } });
  const analyticsTitleEl = el('h3', { class: 'card-title' });
  const analyticsSubEl = el('p', { class: 'card-subtitle' });

  const extraNumInput = el('input', {
    type: 'number',
    min: '0',
    max: '10000',
    step: '25',
    value: extraMonthly,
    class: 'input input-money input-has-prefix',
    style: { width: '110px', paddingTop: '0.35rem', paddingBottom: '0.35rem' },
    'aria-label': 'Extra monthly overpayment amount',
  });
  const extraRangeInput = el('input', {
    type: 'range',
    min: '0',
    max: '1500',
    step: '25',
    value: Math.min(1500, extraMonthly),
    class: 'range-slider',
    'aria-label': 'Extra monthly overpayment slider',
  });

  const analyticsTabToggle = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Debt analytics view' }, [
    el('button', {
      type: 'button',
      'aria-pressed': String(analyticsTab === 'paydown'),
      text: 'Paydown Curve',
      onClick: () => actions.setDebtAnalyticsTab('paydown'),
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(analyticsTab === 'interest'),
      text: 'Interest Cost',
      onClick: () => actions.setDebtAnalyticsTab('interest'),
    }),
    el('button', {
      type: 'button',
      'aria-pressed': String(analyticsTab === 'side-by-side'),
      text: 'Side-by-Side',
      onClick: () => actions.setDebtAnalyticsTab('side-by-side'),
    }),
  ]);

  const cardAllocUpdaters = [];

  const renderStrategySection = () => {
    const curExtra = Math.max(0, toNumber(state.ui.debtExtraMonthly, 0));
    strategies = computeDebtStrategies(state.data.debts || [], curExtra);
    const activeSim = strategies[selectedStrategy];
    const savedVsMin = Math.max(0, strategies.baseline.totalInterest - activeSim.totalInterest);

    // Sync KPI #4 (Projected Debt-Free)
    if (!strategies.hasDebts) {
      debtFreeValEl.textContent = 'Debt-free';
      debtFreeNoteEl.textContent = 'No active debt balances';
    } else {
      debtFreeValEl.textContent = activeSim.debtFreeDate;
      debtFreeNoteEl.textContent = `${strategyTitle(selectedStrategy)}${
        savedVsMin >= 1
          ? ` · ${formatGBP(savedVsMin)} less interest`
          : ` · ${plural(activeSim.months, 'month')}`
      }`;
    }

    // Symmetrical Comparison Summary (covers Avalanche, Hybrid, Snowball)
    summaryBoxHost.replaceChildren();
    summaryBoxHost.appendChild(
      el('div', { style: { fontWeight: '700', color: 'var(--ink-primary)' }, text: 'Comparison Summary' })
    );
    if (!strategies.hasDebts) {
      summaryBoxHost.appendChild(
        el('p', {
          class: 'secondary',
          style: { marginTop: '0.35rem' },
          text: 'Add a credit card or loan below to compare Avalanche, Hybrid, and Snowball timelines.',
        })
      );
    } else {
      const hyDiff = Math.max(0, strategies.hybrid.totalInterest - strategies.avalanche.totalInterest);
      const snDiff = Math.max(0, strategies.snowball.totalInterest - strategies.avalanche.totalInterest);
      const interestLine = el('li', { class: 'num money-val' }, [
        el('strong', { text: 'Total interest: ' }),
        `Avalanche ${formatGBP(strategies.avalanche.totalInterest)} · Hybrid ${formatGBP(strategies.hybrid.totalInterest)}${
          hyDiff >= 1 ? ` (+${formatGBP(hyDiff)})` : ''
        } · Snowball ${formatGBP(strategies.snowball.totalInterest)}${snDiff >= 1 ? ` (+${formatGBP(snDiff)})` : ''}.`,
      ]);
      const firstWinLine = el('li', { class: 'num' }, [
        el('strong', { text: 'First debt cleared: ' }),
        `Snowball & Hybrid in month ${strategies.snowball.firstWinMonth} (${strategies.snowball.firstWinName}) vs. month ${strategies.avalanche.firstWinMonth} under Avalanche.`,
      ]);
      summaryBoxHost.appendChild(el('ul', { class: 'debt-summary-list' }, [interestLine, firstWinLine]));
    }

    estNoteEl.hidden = !strategies.hasEstimatedMin;

    // 3 Strategy Cards (clean: title + method, Debt-free + Total interest, zero extra badges)
    const stratDefs = [
      { key: 'avalanche', title: 'Avalanche', sub: 'Highest APR first', sim: strategies.avalanche },
      { key: 'hybrid', title: 'Hybrid', sub: 'One quick win, then highest APR', sim: strategies.hybrid },
      { key: 'snowball', title: 'Snowball', sub: 'Smallest balance first', sim: strategies.snowball },
    ];

    strategyCardsHost.replaceChildren(
      ...stratDefs.map((d) => {
        const isSel = selectedStrategy === d.key;
        const saved = Math.max(0, strategies.baseline.totalInterest - d.sim.totalInterest);
        const monthsSaved = Math.max(0, strategies.baseline.months - d.sim.months);
        return el(
          'button',
          {
            type: 'button',
            class: `strategy-card${isSel ? ' is-selected' : ''}`,
            'aria-pressed': String(isSel),
            onClick: () => actions.setDebtStrategy(d.key),
          },
          [
            el('div', {}, [
              el('div', { class: 'serif-heading', style: { fontSize: '1rem' }, text: d.title }),
              el('div', { class: 'muted', style: { fontSize: '0.75rem', marginTop: '0.15rem' }, text: d.sub }),
            ]),
            el('div', { class: 'strategy-card-metrics' }, [
              el('div', {}, [
                el('div', { class: 'muted', style: { fontSize: '0.72rem' }, text: 'Debt-free' }),
                el('div', {
                  class: 'strategy-metric-val num',
                  text: strategies.hasDebts ? d.sim.debtFreeDate : '—',
                }),
                el('div', {
                  class: 'text-good num',
                  style: { fontSize: '0.72rem' },
                  text: !strategies.hasDebts
                    ? 'No balances'
                    : monthsSaved > 0
                      ? `${plural(monthsSaved, 'month')} earlier`
                      : plural(d.sim.months, 'month'),
                }),
              ]),
              el('div', {}, [
                el('div', { class: 'muted', style: { fontSize: '0.72rem' }, text: 'Total interest' }),
                el('div', {
                  class: 'strategy-metric-val money-val num',
                  text: strategies.hasDebts ? formatGBP(d.sim.totalInterest) : formatGBP(0),
                }),
                el('div', {
                  class: 'text-good money-val num',
                  style: { fontSize: '0.72rem' },
                  text: !strategies.hasDebts ? '—' : saved >= 1 ? `${formatGBP(saved)} less` : 'Baseline',
                }),
              ]),
            ]),
          ]
        );
      })
    );

    // Unified Analytics Body
    if (analyticsTab === 'paydown') {
      analyticsTitleEl.textContent = 'Projected Balance Paydown';
      analyticsSubEl.textContent = 'Solid: selected strategy · Faded: other strategies · Dashed: minimums only';
      renderDebtPaydownChart(analyticsBodyHost, strategies, { selected: selectedStrategy });
    } else if (analyticsTab === 'interest') {
      analyticsTitleEl.textContent = 'Interest Cost & Debt Comparison';
      analyticsSubEl.textContent = 'Colour-coded by owner — spot high-APR interest drain at a glance';
      const subToggle = el('div', { class: 'flex-row', style: { justifyContent: 'flex-end', marginBottom: '0.5rem' } }, [
        el('div', { class: 'segmented' }, [
          el('button', {
            type: 'button',
            'aria-pressed': String(ui.debtChartMode !== 'balance'),
            text: `Annual Interest (${currencySym}/yr)`,
            onClick: () => actions.setDebtChartMode('interest'),
          }),
          el('button', {
            type: 'button',
            'aria-pressed': String(ui.debtChartMode === 'balance'),
            text: `Outstanding Balance (${currencySym})`,
            onClick: () => actions.setDebtChartMode('balance'),
          }),
        ]),
      ]);
      const barHost = el('div', { class: 'chart-wrap', style: { minHeight: '160px' } });
      analyticsBodyHost.replaceChildren(subToggle, barHost);
      renderDebtInterestChart(barHost, state.data.debts || [], {
        mode: ui.debtChartMode === 'balance' ? 'balance' : 'interest',
      });
    } else {
      analyticsTitleEl.textContent = 'Side-by-Side Strategy Comparison';
      analyticsSubEl.textContent = 'Estimated payoff date and projected interest per debt across all 3 strategies';
      analyticsBodyHost.replaceChildren();
      if (!strategies.hasDebts) {
        analyticsBodyHost.appendChild(
          el('div', { class: 'chart-empty', text: 'Add a debt balance to compare per-account payoff timelines.' })
        );
      } else {
        const activeList = (state.data.debts || []).filter((d) => !d.archived && toNumber(d.balance, 0) > 0);
        const rows = activeList.map((d) => {
          const av = strategies.avalanche.byId[d.id];
          const hy = strategies.hybrid.byId[d.id];
          const sn = strategies.snowball.byId[d.id];
          const fmtCell = (item) =>
            !item ? '—' : `${item.paidMonth ? addMonthsLabel(item.paidMonth) : '30+ yrs'} · ${formatGBP(item.totalInterest)}`;
          return el('tr', {}, [
            el('td', {}, [
              el('span', { style: { fontWeight: '600' }, text: d.name }),
              el('span', { class: 'muted', text: ` (${toNumber(d.apr, 0).toFixed(1)}%)` }),
            ]),
            el('td', { class: 'text-right num money-val', text: fmtCell(av) }),
            el('td', { class: 'text-right num money-val', text: fmtCell(hy) }),
            el('td', { class: 'text-right num money-val', text: fmtCell(sn) }),
          ]);
        });
        rows.push(
          el('tr', { style: { background: 'var(--bg-subtle)', fontWeight: '700' } }, [
            el('td', { text: 'Combined Total' }),
            el('td', {
              class: 'text-right num money-val',
              text: `${strategies.avalanche.debtFreeDate} · ${formatGBP(strategies.avalanche.totalInterest)}`,
            }),
            el('td', {
              class: 'text-right num money-val',
              text: `${strategies.hybrid.debtFreeDate} · ${formatGBP(strategies.hybrid.totalInterest)}`,
            }),
            el('td', {
              class: 'text-right num money-val',
              text: `${strategies.snowball.debtFreeDate} · ${formatGBP(strategies.snowball.totalInterest)}`,
            }),
          ])
        );
        analyticsBodyHost.appendChild(
          el('div', { class: 'table-wrap' }, [
            el('table', { class: 'data-table' }, [
              el('thead', {}, [
                el('tr', {}, [
                  el('th', { text: 'Debt Account' }),
                  el('th', { class: 'text-right', text: 'Avalanche' }),
                  el('th', { class: 'text-right', text: 'Hybrid' }),
                  el('th', { class: 'text-right', text: 'Snowball' }),
                ]),
              ]),
              el('tbody', {}, rows),
            ]),
          ])
        );
      }
    }

    cardAllocUpdaters.forEach((fn) => fn(strategies));
  };

  extraRangeInput.addEventListener('input', (e) => {
    const val = Math.max(0, toNumber(e.target.value, 0));
    extraNumInput.value = val;
    actions.setDebtExtraMonthly(val);
    renderStrategySection();
  });

  extraNumInput.addEventListener('change', (e) => {
    const val = Math.max(0, Math.min(10000, toNumber(e.target.value, 0)));
    extraNumInput.value = val;
    extraRangeInput.value = Math.min(1500, val);
    actions.setDebtExtraMonthly(val);
    renderStrategySection();
  });

  const studioControlsCard = el('div', { class: 'card stack-md' }, [
    el('div', {}, [
      el('h3', { class: 'card-title', text: 'Payoff Strategy Studio' }),
      el('p', { class: 'card-subtitle', text: 'Model extra monthly overpayments across strategies' }),
    ]),
    el('div', { class: 'stack-sm' }, [
      el('div', { class: 'flex-between', style: { gap: '0.5rem' } }, [
        el('label', { class: 'field-label', text: 'Extra Monthly Payment' }),
        el('div', { class: 'currency-input-wrap' }, [
          el('span', { class: 'currency-prefix', text: currencySym }),
          extraNumInput,
        ]),
      ]),
      extraRangeInput,
      el('div', { class: 'flex-between muted num', style: { fontSize: '0.73rem' } }, [
        el('span', { text: `${currencySym}0 (Minimums only)` }),
        el('span', { text: `${currencySym}750` }),
        el('span', { text: `${currencySym}1,500` }),
      ]),
    ]),
    summaryBoxHost,
    estNoteEl,
    el('p', {
      class: 'debt-disclaimer',
      text: 'Illustrative calculations only — not financial advice. Assumes constant APRs and timely minimum payments.',
    }),
  ]);

  const analyticsCard = el('div', { class: 'card stack-sm' }, [
    el('div', { class: 'card-header', style: { marginBottom: '0.5rem', flexWrap: 'wrap' } }, [
      el('div', {}, [analyticsTitleEl, analyticsSubEl]),
      analyticsTabToggle,
    ]),
    analyticsBodyHost,
  ]);

  container.appendChild(
    el('div', { class: 'grid-planner' }, [
      studioControlsCard,
      el('div', { class: 'stack-md' }, [strategyCardsHost, analyticsCard]),
    ])
  );

  const refreshDebtAggregates = () => {
    const latest = computeSummary(state.data);
    totalDebtEl.textContent = formatGBP(latest.totalOtherDebts);
    totalCountEl.textContent = `${latest.counts.debts} active card${latest.counts.debts === 1 ? '' : 's'} / loan${latest.counts.debts === 1 ? '' : 's'}`;
    monthIntEl.textContent = `${formatGBP(latest.totalMonthlyDebtInterest, { decimals: 2 })} / mo`;
    yearDailyIntEl.textContent = `${formatGBP(latest.totalAnnualDebtInterest)}/yr · ~${formatGBP(latest.totalAnnualDebtInterest / 365, { decimals: 2 })}/day`;
    weightedAprEl.textContent = formatPercent(latest.weightedDebtApr, { decimals: 2 });
    renderOwnershipSplit(latest);
    renderStrategySection();
  };

  // Row 4: Unified Cards & Loans List (auto-ordered by selected strategy)
  if (visibleDebts.length === 0) {
    container.appendChild(
      el('div', { class: 'card' }, [
        el('div', { class: 'flex-between', style: { flexWrap: 'wrap', gap: '1rem' } }, [
          el('div', {}, [
            el('h3', { class: 'card-title', text: 'No credit cards or other debts added yet' }),
            el('p', {
              class: 'card-subtitle',
              text: 'Add any credit card, personal loan, or car finance to see indicative monthly & annual interest and compare payoff strategies.',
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
    const activeSim = strategies[selectedStrategy];
    const orderedDebts = [...visibleDebts].sort((a, b) => {
      if (a.archived !== b.archived) return a.archived ? 1 : -1;
      const ra = activeSim.rankById[a.id] ?? 999;
      const rb = activeSim.rankById[b.id] ?? 999;
      if (ra !== rb) return ra - rb;
      return getDebtMetrics(b).indicativeAnnualInterest - getDebtMetrics(a).indicativeAnnualInterest;
    });

    const buildDebtCard = (debt) => {
      const m = getDebtMetrics(debt);
      const ownerMeta = OWNER_META[debt.owner] || OWNER_META.joint;
      const typeMeta = DEBT_TYPE_META[debt.debtType] || DEBT_TYPE_META.other;

      const rankBadge = el('span', { class: 'debt-rank-badge num', text: '—' });
      const aprBadge = el('span', {
        class: `apr-pill apr-pill-${m.severity}`,
        text: m.apr === 0 ? '0% Promo APR' : `${m.apr.toFixed(1)}% APR`,
      });
      const calloutBox = el('div', { class: `debt-interest-callout${m.apr === 0 ? ' is-zero' : ''}` });
      const paymentBreakdownHost = el('div', { class: 'stack-sm' });
      const allocFooterEl = el('div', { class: 'debt-alloc-footer' });

      const syncAllocFooter = (latestStrategies) => {
        const sim = latestStrategies[selectedStrategy];
        const rank = sim.rankById[debt.id];
        if (debt.archived || !rank) {
          rankBadge.hidden = true;
          allocFooterEl.hidden = true;
          return;
        }
        rankBadge.hidden = false;
        rankBadge.textContent = `#${rank}`;
        rankBadge.className = `debt-rank-badge num${rank === 1 ? ' is-top' : ''}`;

        const minInfo = getEffectiveMinPayment(debt);
        const alloc = sim.month1Alloc[debt.id] || minInfo.amount;
        const extra = Math.max(0, alloc - minInfo.amount);
        const simItem = sim.byId[debt.id];
        const clearedLabel = simItem?.paidMonth ? `Cleared ${addMonthsLabel(simItem.paidMonth)}` : '30+ yrs';

        allocFooterEl.hidden = false;
        allocFooterEl.replaceChildren(
          el('div', { class: 'num money-val' }, [
            el('span', { class: 'muted', text: `Month 1 target${minInfo.estimated ? ' (est. min)' : ''}: ` }),
            el('strong', { text: `${formatGBP(alloc)}/mo` }),
            extra >= 1
              ? el('span', { class: 'text-good', style: { fontWeight: '700', marginLeft: '0.35rem' }, text: `(+${formatGBP(extra)} extra)` })
              : null,
          ]),
          el('div', { class: 'num', style: { fontWeight: '600' }, text: clearedLabel })
        );
      };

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
              el('span', { class: 'secondary', text: 'Credit Limit Utilisation' }),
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
      syncAllocFooter(strategies);
      cardAllocUpdaters.push(syncAllocFooter);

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
              rankBadge,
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
              el('span', { class: 'currency-prefix', text: currencySym }),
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
        allocFooterEl,
      ]);
    };

    const activeCount = orderedDebts.filter((d) => !d.archived && toNumber(d.balance, 0) > 0).length;
    container.appendChild(
      el('div', { class: 'stack-sm' }, [
        el('div', {}, [
          el('h3', { class: 'serif-heading', style: { fontSize: '1.15rem' }, text: 'Your Cards & Loans' }),
          el('p', {
            class: 'secondary',
            style: { fontSize: '0.82rem' },
            text:
              activeCount > 0
                ? `Ordered by your selected ${strategyTitle(selectedStrategy)} strategy (#1–#${activeCount}) — edit balances or APRs inline to recalculate live.`
                : 'Manage archived or zero-balance cards and loans below.',
          }),
        ]),
        el('div', { class: 'grid-2' }, orderedDebts.map(buildDebtCard)),
      ])
    );
  }

  requestAnimationFrame(() => {
    renderStrategySection();
  });
}
