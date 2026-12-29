/**
 * Pure financial calculations, formatters, and cryptographic helpers.
 */

export const CATEGORY_META = {
  realestate: {
    id: 'realestate',
    label: 'Real Estate Equity',
    shortLabel: 'Real Estate',
    colorVar: 'var(--bucket-realestate)',
    softVar: 'var(--bucket-realestate-soft)',
  },
  pension: {
    id: 'pension',
    label: 'Pensions',
    shortLabel: 'Pensions',
    colorVar: 'var(--bucket-pension)',
    softVar: 'var(--bucket-pension-soft)',
  },
  isa: {
    id: 'isa',
    label: 'ISAs (Tax-Free)',
    shortLabel: 'ISAs',
    colorVar: 'var(--bucket-isa)',
    softVar: 'var(--bucket-isa-soft)',
  },
  gia: {
    id: 'gia',
    label: 'General Investments',
    shortLabel: 'GIA',
    colorVar: 'var(--bucket-gia)',
    softVar: 'var(--bucket-gia-soft)',
  },
  cash: {
    id: 'cash',
    label: 'Cash & Savings',
    shortLabel: 'Cash',
    colorVar: 'var(--bucket-cash)',
    softVar: 'var(--bucket-cash-soft)',
  },
};

const OWNER_COLOR_VARS = [
  'var(--owner-1)',
  'var(--owner-2)',
  'var(--owner-3)',
  'var(--owner-4)',
  'var(--owner-joint)',
];

const CURRENCY_LOCALE = {
  GBP: 'en-GB',
  USD: 'en-US',
  EUR: 'de-DE',
  INR: 'en-IN',
  CAD: 'en-CA',
  AUD: 'en-AU',
};

let activeCurrencyCode = 'GBP';
let activeCurrencySymbol = '£';
let gbpFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  maximumFractionDigits: 0,
});
let gbpExactFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const OWNER_META = {
  member_1: { id: 'member_1', label: 'Person 1', colorVar: 'var(--owner-1)' },
  joint: { id: 'joint', label: 'Joint', colorVar: 'var(--owner-joint)' },
};

export function getCurrencyCode() {
  return activeCurrencyCode;
}

export function getCurrencySymbol() {
  return activeCurrencySymbol;
}

export function getOwnerList(data) {
  const members = Array.isArray(data?.household?.members) && data.household.members.length > 0
    ? data.household.members
    : Object.values(OWNER_META).map((m) => ({ id: m.id, name: m.label }));
  return members.map((m) => m.id);
}

export function syncHouseholdConfig(household) {
  const code = (household?.currency || 'GBP').toUpperCase();
  const locale = CURRENCY_LOCALE[code] || 'en-GB';
  activeCurrencyCode = code;
  try {
    gbpFormatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 0,
    });
    gbpExactFormatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const parts = gbpFormatter.formatToParts(0);
    activeCurrencySymbol = parts.find((p) => p.type === 'currency')?.value || code;
  } catch {
    activeCurrencySymbol = code;
  }

  for (const key of Object.keys(OWNER_META)) {
    delete OWNER_META[key];
  }

  const members = Array.isArray(household?.members) && household.members.length > 0
    ? household.members
    : [
        { id: 'member_1', name: 'Person 1' },
        { id: 'joint', name: 'Joint' },
      ];

  let nonJointIdx = 0;
  for (const m of members) {
    const id = String(m?.id || '').trim();
    if (!id) continue;
    const isJoint = id === 'joint';
    const colorVar = isJoint
      ? 'var(--owner-joint)'
      : OWNER_COLOR_VARS[nonJointIdx % (OWNER_COLOR_VARS.length - 1)];
    if (!isJoint) nonJointIdx += 1;
    OWNER_META[id] = {
      id,
      label: String(m?.name || id),
      colorVar,
    };
  }
}

export const DEBT_TYPE_META = {
  credit_card: { id: 'credit_card', label: 'Credit Card' },
  personal_loan: { id: 'personal_loan', label: 'Personal Loan' },
  car_finance: { id: 'car_finance', label: 'Car Finance' },
  overdraft: { id: 'overdraft', label: 'Overdraft' },
  bnpl: { id: 'bnpl', label: 'Buy Now Pay Later' },
  other: { id: 'other', label: 'Other Debt' },
};

export function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function formatGBP(amount, { decimals = 0, signed = false } = {}) {
  const num = toNumber(amount, 0);
  const absFormatted = (decimals > 0 ? gbpExactFormatter : gbpFormatter).format(Math.abs(num));
  if (num < 0) return `-${absFormatted}`;
  if (signed && num > 0) return `+${absFormatted}`;
  return absFormatted;
}

export function formatCompactGBP(amount) {
  const num = toNumber(amount, 0);
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);

  if (activeCurrencyCode === 'INR') {
    if (abs >= 10_000_000) {
      return `${sign}${activeCurrencySymbol}${(abs / 10_000_000).toFixed(abs >= 100_000_000 ? 1 : 2)}Cr`;
    }
    if (abs >= 100_000) {
      return `${sign}${activeCurrencySymbol}${(abs / 100_000).toFixed(abs >= 1_000_000 ? 0 : 1)}L`;
    }
    if (abs >= 1_000) {
      return `${sign}${activeCurrencySymbol}${(abs / 1_000).toFixed(0)}k`;
    }
    return formatGBP(num);
  }

  const decimalSep = activeCurrencyCode === 'EUR' ? ',' : '.';
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2).replace('.', decimalSep);
    return `${sign}${activeCurrencySymbol}${val}M`;
  }
  if (abs >= 1_000) {
    const val = (abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace('.', decimalSep);
    return `${sign}${activeCurrencySymbol}${val}k`;
  }
  return formatGBP(num);
}

export function formatPercent(pct, { decimals = 1, signed = false } = {}) {
  const num = toNumber(pct, 0);
  const prefix = signed && num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(decimals)}%`;
}

export function getAccountValue(account) {
  if (!account) return 0;
  if (account.valuationMode === 'shares') {
    const shares = Math.max(0, toNumber(account.shares, 0));
    const price = Math.max(0, toNumber(account.sharePrice, 0));
    const divisor = account.priceUnit === 'pence' ? 100 : 1;
    return (price / divisor) * shares;
  }
  return Math.max(0, toNumber(account.balance, 0));
}

export function getPropertyMetrics(property) {
  const marketValue = Math.max(0, toNumber(property?.marketValue, 0));
  const mortgageBalance = Math.max(0, toNumber(property?.mortgageBalance, 0));
  const netEquity = marketValue - mortgageBalance;
  const ltvPct = marketValue > 0 ? (mortgageBalance / marketValue) * 100 : 0;
  return { marketValue, mortgageBalance, netEquity, ltvPct };
}

export function getDebtMetrics(debt) {
  const balance = Math.max(0, toNumber(debt?.balance, 0));
  const apr = Math.max(0, toNumber(debt?.apr, 0));
  const monthlyRate = apr / 100 / 12;
  const indicativeMonthlyInterest = balance * monthlyRate;
  const indicativeAnnualInterest = balance * (apr / 100);
  const dailyInterest = indicativeAnnualInterest / 365;

  const creditLimit =
    debt?.creditLimit !== null && debt?.creditLimit !== '' && debt?.creditLimit !== undefined
      ? Math.max(0, toNumber(debt.creditLimit, 0))
      : null;
  const utilizationPct = creditLimit && creditLimit > 0 ? (balance / creditLimit) * 100 : null;

  const monthlyPayment =
    debt?.monthlyPayment !== null && debt?.monthlyPayment !== '' && debt?.monthlyPayment !== undefined
      ? Math.max(0, toNumber(debt.monthlyPayment, 0))
      : null;

  let interestShareOfPaymentPct = null;
  let principalPerMonth = null;
  let coversInterest = null;
  let monthsToPayoff = null;

  if (monthlyPayment !== null && monthlyPayment > 0 && balance > 0) {
    interestShareOfPaymentPct = Math.min(100, (indicativeMonthlyInterest / monthlyPayment) * 100);
    principalPerMonth = Math.max(0, monthlyPayment - indicativeMonthlyInterest);
    coversInterest = monthlyPayment > indicativeMonthlyInterest;
    if (!coversInterest) {
      monthsToPayoff = Infinity;
    } else if (monthlyRate === 0) {
      monthsToPayoff = Math.ceil(balance / monthlyPayment);
    } else {
      monthsToPayoff = Math.ceil(
        -Math.log(1 - (balance * monthlyRate) / monthlyPayment) / Math.log(1 + monthlyRate)
      );
    }
  }

  let severity = 'high';
  if (apr === 0) severity = 'zero';
  else if (apr < 10) severity = 'low';
  else if (apr < 20) severity = 'medium';

  return {
    balance,
    apr,
    monthlyRate,
    indicativeMonthlyInterest,
    indicativeAnnualInterest,
    dailyInterest,
    creditLimit,
    utilizationPct,
    monthlyPayment,
    interestShareOfPaymentPct,
    principalPerMonth,
    coversInterest,
    monthsToPayoff,
    severity,
  };
}

export function computeSummary(data) {
  const accounts = (data?.accounts || []).filter((a) => !a.archived);
  const properties = (data?.properties || []).filter((p) => !p.archived);
  const activeDebts = (data?.debts || []).filter((d) => !d.archived);

  let totalPensions = 0;
  let totalIsas = 0;
  let totalGias = 0;
  let totalCash = 0;

  const counts = {
    realestate: properties.length,
    pension: 0,
    isa: 0,
    gia: 0,
    cash: 0,
    debts: activeDebts.length,
  };

  const ownerIds = new Set(getOwnerList(data));
  for (const item of [...accounts, ...properties, ...activeDebts]) {
    if (item?.owner) ownerIds.add(item.owner);
  }
  if (ownerIds.size === 0) ownerIds.add('joint');

  const byOwner = {};
  const debtsByOwner = {};
  for (const oid of ownerIds) {
    byOwner[oid] = { total: 0, pension: 0, isa: 0, gia: 0, cash: 0, realEstateNet: 0, otherDebts: 0 };
    debtsByOwner[oid] = { balance: 0, monthlyInterest: 0, annualInterest: 0, weightedApr: 0, count: 0 };
    if (!OWNER_META[oid]) {
      OWNER_META[oid] = { id: oid, label: oid, colorVar: 'var(--owner-joint)' };
    }
  }

  for (const acc of accounts) {
    const val = getAccountValue(acc);
    const cat = ['pension', 'isa', 'gia', 'cash'].includes(acc.category) ? acc.category : 'gia';
    const owner = byOwner[acc.owner] ? acc.owner : 'joint';

    counts[cat] += 1;
    if (cat === 'pension') totalPensions += val;
    if (cat === 'isa') totalIsas += val;
    if (cat === 'gia') totalGias += val;
    if (cat === 'cash') totalCash += val;

    byOwner[owner][cat] += val;
    byOwner[owner].total += val;
  }

  let realEstateGross = 0;
  let totalMortgages = 0;
  let realEstateNet = 0;

  for (const prop of properties) {
    const metrics = getPropertyMetrics(prop);
    const owner = byOwner[prop.owner] ? prop.owner : 'joint';
    realEstateGross += metrics.marketValue;
    totalMortgages += metrics.mortgageBalance;
    realEstateNet += metrics.netEquity;
    byOwner[owner].realEstateNet += metrics.netEquity;
    byOwner[owner].total += metrics.netEquity;
  }

  let totalOtherDebts = 0;
  let totalMonthlyDebtInterest = 0;
  let totalAnnualDebtInterest = 0;

  for (const debt of activeDebts) {
    const m = getDebtMetrics(debt);
    const owner = byOwner[debt.owner] ? debt.owner : 'joint';
    totalOtherDebts += m.balance;
    totalMonthlyDebtInterest += m.indicativeMonthlyInterest;
    totalAnnualDebtInterest += m.indicativeAnnualInterest;

    debtsByOwner[owner].balance += m.balance;
    debtsByOwner[owner].monthlyInterest += m.indicativeMonthlyInterest;
    debtsByOwner[owner].annualInterest += m.indicativeAnnualInterest;
    debtsByOwner[owner].count += 1;

    byOwner[owner].otherDebts += m.balance;
    byOwner[owner].total -= m.balance;
  }

  for (const owner of Object.keys(debtsByOwner)) {
    const o = debtsByOwner[owner];
    o.weightedApr = o.balance > 0 ? (o.annualInterest / o.balance) * 100 : 0;
  }
  const weightedDebtApr =
    totalOtherDebts > 0 ? (totalAnnualDebtInterest / totalOtherDebts) * 100 : 0;

  const investableWealth = totalPensions + totalIsas + totalGias + totalCash;
  const totalAssets = investableWealth + realEstateGross;
  const totalLiabilities = totalMortgages + totalOtherDebts;
  const netWorth = totalAssets - totalLiabilities;

  const liquidity = {
    accessibleNow: totalCash + totalIsas + totalGias,
    taxFreeIsas: totalIsas,
    lockedPensions: totalPensions,
    illiquidProperty: realEstateNet,
  };

  const rawSlices = [
    { ...CATEGORY_META.realestate, value: realEstateNet },
    { ...CATEGORY_META.pension, value: totalPensions },
    { ...CATEGORY_META.isa, value: totalIsas },
    { ...CATEGORY_META.gia, value: totalGias },
    { ...CATEGORY_META.cash, value: totalCash },
  ];

  const positiveTotal = rawSlices.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const allocationSlices = rawSlices
    .filter((s) => s.value > 0)
    .map((s) => ({
      ...s,
      pct: positiveTotal > 0 ? (s.value / positiveTotal) * 100 : 0,
    }));

  const snapshots = [...(data?.snapshots || [])].sort((a, b) => a.date.localeCompare(b.date));
  let snapshotDelta = null;
  if (snapshots.length > 0) {
    const latest = snapshots[snapshots.length - 1];
    // Compare live netWorth against latest snapshot if changed; otherwise latest vs previous
    const diffLive = netWorth - toNumber(latest.netWorth, 0);
    if (Math.abs(diffLive) >= 1) {
      snapshotDelta = {
        amount: diffLive,
        pct: latest.netWorth ? (diffLive / Math.abs(latest.netWorth)) * 100 : null,
        referenceDate: latest.date,
        label: 'vs latest snapshot',
      };
    } else if (snapshots.length >= 2) {
      const prev = snapshots[snapshots.length - 2];
      const diffHist = toNumber(latest.netWorth, 0) - toNumber(prev.netWorth, 0);
      snapshotDelta = {
        amount: diffHist,
        pct: prev.netWorth ? (diffHist / Math.abs(prev.netWorth)) * 100 : null,
        referenceDate: prev.date,
        label: `vs ${prev.date}`,
      };
    }
  }

  return {
    totalPensions,
    totalIsas,
    totalGias,
    totalCash,
    investableWealth,
    realEstateGross,
    totalMortgages,
    realEstateNet,
    totalOtherDebts,
    totalMonthlyDebtInterest,
    totalAnnualDebtInterest,
    weightedDebtApr,
    debtsByOwner,
    weightedLtvPct: realEstateGross > 0 ? (totalMortgages / realEstateGross) * 100 : 0,
    totalAssets,
    totalLiabilities,
    netWorth,
    counts,
    byOwner,
    liquidity,
    allocationSlices,
    snapshotDelta,
  };
}

export function computeProjections(data, plannerOverrides = {}) {
  const summary = computeSummary(data);
  const planner = { ...(data?.planner || {}), ...plannerOverrides };

  const currentYear = new Date().getFullYear();
  const targetYear = Math.max(currentYear + 1, Math.round(toNumber(planner.targetYear, 2040)));
  const years = targetYear - currentYear;

  const nominalGrowth = toNumber(planner.growthRate, 6.0) / 100;
  const inflation = toNumber(planner.inflationRate, 2.5) / 100;
  const adjustForInflation = Boolean(planner.adjustForInflation);
  const effectiveRate = adjustForInflation
    ? (1 + nominalGrowth) / (1 + inflation) - 1
    : nominalGrowth;

  const scope = planner.scope === 'investable' ? 'investable' : 'pensions';
  const annualPen = Math.max(0, toNumber(planner.annualPensionContribution, 60000));
  const annualIsa = Math.max(0, toNumber(planner.annualIsaContribution, 20000));
  const annualGia = Math.max(0, toNumber(planner.annualGiaContribution, 0));
  const swr = Math.max(0.5, toNumber(planner.safeWithdrawalRate, 4.0)) / 100;
  const targetAnnualIncome = Math.max(0, toNumber(planner.targetAnnualIncome, 60000));

  let basePension = summary.totalPensions;
  let baseBridge = summary.totalIsas + summary.totalGias;
  let plannedPension = summary.totalPensions;
  let plannedBridge = summary.totalIsas + summary.totalGias;

  const series = [];

  for (let i = 0; i <= years; i += 1) {
    const year = currentYear + i;
    const baseTotal = scope === 'pensions' ? basePension : basePension + baseBridge;
    const plannedTotal = scope === 'pensions' ? plannedPension : plannedPension + plannedBridge;

    series.push({
      year,
      baseTotal,
      plannedTotal,
      plannedPension,
      plannedBridge: scope === 'pensions' ? 0 : plannedBridge,
      contributionGain: plannedTotal - baseTotal,
      estimatedAnnualIncome: plannedTotal * swr,
    });

    basePension = basePension * (1 + effectiveRate);
    baseBridge = baseBridge * (1 + effectiveRate);

    // Real-terms contributions stay constant in today's £ when inflation-adjusted
    plannedPension = plannedPension * (1 + effectiveRate) + annualPen;
    if (scope === 'investable') {
      plannedBridge = plannedBridge * (1 + effectiveRate) + annualIsa + annualGia;
    }
  }

  const finalPoint = series[series.length - 1];
  const requiredPot = swr > 0 ? targetAnnualIncome / swr : 0;
  const goalFundedPct = requiredPot > 0 ? (finalPoint.plannedTotal / requiredPot) * 100 : 0;

  return {
    currentYear,
    targetYear,
    years,
    scope,
    adjustForInflation,
    effectiveRatePct: effectiveRate * 100,
    requiredPot,
    series,
    targetYearStats: {
      baseTotal: finalPoint.baseTotal,
      plannedTotal: finalPoint.plannedTotal,
      plannedPension: finalPoint.plannedPension,
      plannedBridge: finalPoint.plannedBridge,
      contributionGain: finalPoint.contributionGain,
      estimatedAnnualIncome: finalPoint.estimatedAnnualIncome,
      estimatedMonthlyIncome: finalPoint.estimatedAnnualIncome / 12,
      goalFundedPct,
    },
  };
}

/**
 * Grammatically sound owner heading (e.g. "Joint Debts", "Vicky's Debts").
 */
export function formatOwnerLabel(ownerKey, noun, ownerMeta = OWNER_META) {
  const label = ownerMeta?.[ownerKey]?.label || ownerKey;
  if (ownerKey === 'joint' || String(label).toLowerCase() === 'joint') {
    return `${label} ${noun}`;
  }
  return `${label}'s ${noun}`;
}

/**
 * Effective monthly minimum payment for payoff simulation.
 * Falls back to max(25, 2.5% of balance) when no monthly payment is recorded.
 */
export function getEffectiveMinPayment(debt) {
  const balance = Math.max(0, toNumber(debt?.balance, 0));
  const saved = debt?.monthlyPayment;
  if (saved !== null && saved !== undefined && saved !== '' && toNumber(saved, 0) > 0) {
    return { amount: toNumber(saved, 0), estimated: false };
  }
  if (balance <= 0) return { amount: 0, estimated: false };
  return {
    amount: Math.min(balance, Math.max(25, Math.round(balance * 0.025))),
    estimated: true,
  };
}

export function addMonthsLabel(months, baseDate = new Date()) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
  d.setMonth(d.getMonth() + Math.max(0, Math.round(months)));
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}

/**
 * Deterministic month-by-month debt payoff simulation.
 * Modes: 'avalanche' (highest APR first), 'snowball' (smallest balance first),
 *        'hybrid' (smallest initial balance first for one quick win, then highest APR).
 */
export function simulateDebtPayoff(debts, extraMonthly = 0, mode = 'avalanche', baseDate = new Date()) {
  const extra = Math.max(0, toNumber(extraMonthly, 0));
  const items = (debts || [])
    .filter((d) => !d.archived && toNumber(d.balance, 0) > 0)
    .map((d) => {
      const balance = Math.max(0, toNumber(d.balance, 0));
      const apr = Math.max(0, toNumber(d.apr, 0));
      const minInfo = getEffectiveMinPayment({ ...d, balance });
      return {
        id: d.id,
        name: d.name || 'Unnamed Debt',
        owner: d.owner || 'joint',
        balance,
        apr,
        minPay: minInfo.amount,
        minEstimated: minInfo.estimated,
        rem: balance,
        paidMonth: null,
        totalInterest: 0,
      };
    });

  if (items.length === 0) {
    return {
      mode,
      months: 0,
      capped: false,
      debtFreeDate: 'Debt-free',
      totalInterest: 0,
      totalMin: 0,
      totalBudget: extra,
      firstWinMonth: 0,
      firstWinName: '',
      month1Alloc: {},
      payoffOrder: [],
      rankById: {},
      byId: {},
      trajectory: [{ month: 0, total: 0 }],
    };
  }

  const totalMin = items.reduce((s, d) => s + d.minPay, 0);
  const totalBudget = totalMin + extra;
  const smallestInitialId = [...items].sort((a, b) => a.balance - b.balance || b.apr - a.apr)[0]?.id;

  const orderActive = (active) => {
    if (mode === 'snowball') {
      return [...active].sort((a, b) => a.rem - b.rem || b.apr - a.apr);
    }
    if (mode === 'hybrid') {
      const quickWin = active.find((d) => d.id === smallestInitialId);
      const rest = active
        .filter((d) => d.id !== smallestInitialId)
        .sort((a, b) => b.apr - a.apr || a.rem - b.rem);
      return quickWin ? [quickWin, ...rest] : rest;
    }
    return [...active].sort((a, b) => b.apr - a.apr || a.rem - b.rem);
  };

  let month = 0;
  let totalInterest = 0;
  const maxMonths = 360;
  const trajectory = [{ month: 0, total: items.reduce((s, d) => s + d.rem, 0) }];
  const month1Alloc = {};

  while (items.some((d) => d.rem > 0.01) && month < maxMonths) {
    month += 1;
    for (const d of items) {
      if (d.rem > 0.01) {
        const interest = d.rem * (d.apr / 100 / 12);
        d.rem += interest;
        d.totalInterest += interest;
        totalInterest += interest;
      }
    }

    let pool = totalBudget;
    const paidThisMonth = {};

    for (const d of items) {
      if (d.rem <= 0.01) {
        paidThisMonth[d.id] = 0;
        continue;
      }
      const pay = Math.min(d.rem, d.minPay, pool);
      d.rem -= pay;
      pool -= pay;
      paidThisMonth[d.id] = pay;
      if (d.rem <= 0.01 && d.paidMonth === null) {
        d.rem = 0;
        d.paidMonth = month;
      }
    }

    const ordered = orderActive(items.filter((d) => d.rem > 0.01));
    for (const d of ordered) {
      if (pool <= 0.01) break;
      const extraPay = Math.min(d.rem, pool);
      d.rem -= extraPay;
      pool -= extraPay;
      paidThisMonth[d.id] = (paidThisMonth[d.id] || 0) + extraPay;
      if (d.rem <= 0.01 && d.paidMonth === null) {
        d.rem = 0;
        d.paidMonth = month;
      }
    }

    if (month === 1) {
      for (const d of items) {
        month1Alloc[d.id] = paidThisMonth[d.id] || 0;
      }
    }

    trajectory.push({ month, total: items.reduce((s, d) => s + d.rem, 0) });
  }

  const capped = items.some((d) => d.rem > 0.01);
  const payoffOrder = [...items].sort((a, b) => (a.paidMonth || 9999) - (b.paidMonth || 9999));
  const rankById = Object.fromEntries(payoffOrder.map((d, i) => [d.id, i + 1]));
  const byId = Object.fromEntries(items.map((d) => [d.id, d]));

  return {
    mode,
    months: month,
    capped,
    debtFreeDate: capped ? '30+ yrs' : addMonthsLabel(month, baseDate),
    totalInterest,
    totalMin,
    totalBudget,
    firstWinMonth: payoffOrder[0]?.paidMonth || month,
    firstWinName: payoffOrder[0]?.name || '',
    month1Alloc,
    payoffOrder,
    rankById,
    byId,
    trajectory,
  };
}

export function computeDebtStrategies(debts, extraMonthly = 0, baseDate = new Date()) {
  const activeDebts = (debts || []).filter((d) => !d.archived && toNumber(d.balance, 0) > 0);
  const baseline = simulateDebtPayoff(activeDebts, 0, 'avalanche', baseDate);
  const avalanche = simulateDebtPayoff(activeDebts, extraMonthly, 'avalanche', baseDate);
  const hybrid = simulateDebtPayoff(activeDebts, extraMonthly, 'hybrid', baseDate);
  const snowball = simulateDebtPayoff(activeDebts, extraMonthly, 'snowball', baseDate);

  return {
    hasDebts: activeDebts.length > 0,
    hasEstimatedMin: activeDebts.some((d) => getEffectiveMinPayment(d).estimated),
    baseline,
    avalanche,
    hybrid,
    snowball,
  };
}

/**
 * Full-life Retirement & State Pension Bridge projection (Current Age -> 110, chart to 90).
 * Models building pot, optional coasting (stopContributingAge < drawdownStartAge),
 * pre-State Pension bridge drawdown, post-State Pension drawdown, and exact depletion age/year.
 */
export function computeRetirementBridge(data, plannerOverrides = {}) {
  const summary = computeSummary(data);
  const planner = { ...(data?.planner || {}), ...plannerOverrides };

  const currentYear = new Date().getFullYear();
  const currentAge = Math.min(80, Math.max(18, Math.round(toNumber(planner.currentAge, 41))));
  const defaultDrawAge = Math.max(
    currentAge + 1,
    Math.min(75, Math.round(toNumber(planner.drawdownStartAge, 57)))
  );
  const drawdownStartAge = Math.min(80, Math.max(currentAge, defaultDrawAge));
  const stopContributingAge = Math.min(
    80,
    Math.max(currentAge, Math.round(toNumber(planner.stopContributingAge, Math.min(drawdownStartAge, 55))))
  );
  const statePensionAge = Math.min(
    80,
    Math.max(drawdownStartAge, Math.round(toNumber(planner.statePensionAge, 67)))
  );

  const nominalGrowth = Math.max(0, toNumber(planner.growthRate, 6.0)) / 100;
  const inflation = Math.max(0, toNumber(planner.inflationRate, 3.0)) / 100;
  const adjustForInflation = planner.adjustForInflation !== false;
  const effectiveRate = adjustForInflation
    ? (1 + nominalGrowth) / (1 + inflation) - 1
    : nominalGrowth;

  const scope = planner.scope === 'investable' ? 'investable' : 'pensions';
  const annualPen = Math.max(0, toNumber(planner.annualPensionContribution, 20000));
  const annualIsa = Math.max(0, toNumber(planner.annualIsaContribution, 10000));
  const annualGia = Math.max(0, toNumber(planner.annualGiaContribution, 0));
  const annualSavingsContribution = scope === 'investable' ? annualIsa + annualGia : 0;
  const annualContribution = annualPen + annualSavingsContribution;

  const targetAnnualIncome = Math.max(0, toNumber(planner.targetAnnualIncome, 45000));
  const includeStatePension = planner.includeStatePension !== false;
  const statePensionAnnual = Math.max(0, toNumber(planner.statePensionAnnual, 23946));

  const startingPensionPot = summary.totalPensions;
  const startingSavingsPot = scope === 'investable' ? summary.totalIsas + summary.totalGias : 0;
  const startingPot = startingPensionPot + startingSavingsPot;

  const chartEndAge = Math.max(90, statePensionAge + 10);
  const simEndAge = 110;

  const simulate = (useSP) => {
    const spBase = useSP ? statePensionAnnual : 0;
    let pensionPot = startingPensionPot;
    let savingsPot = startingSavingsPot;
    const rows = [];
    let depletedAge = null;
    let depletedYear = null;

    for (let age = currentAge; age <= simEndAge; age += 1) {
      const yearOffset = age - currentAge;
      const year = currentYear + yearOffset;
      const inflFactor = adjustForInflation ? 1 : Math.pow(1 + inflation, yearOffset);

      const isContributing = age < stopContributingAge;
      const isDrawing = age >= drawdownStartAge;
      const hasSP = age >= statePensionAge && useSP;

      const penContrib = isContributing ? annualPen * inflFactor : 0;
      const savContrib = isContributing ? annualSavingsContribution * inflFactor : 0;
      const contrib = penContrib + savContrib;
      const stateInc = hasSP ? spBase * inflFactor : 0;
      const targetNow = targetAnnualIncome * inflFactor;
      const potDraw = isDrawing ? Math.max(0, targetNow - stateInc) : 0;

      const safePen = Math.max(0, pensionPot);
      const safeSav = Math.max(0, savingsPot);
      const pot = safePen + safeSav;

      let phase = 'building';
      if (isDrawing && age < statePensionAge) phase = 'bridge';
      else if (isDrawing && age >= statePensionAge) phase = 'state-pension';
      else if (!isContributing && !isDrawing) phase = 'coasting';

      if (age <= chartEndAge) {
        rows.push({
          age,
          year,
          pot,
          pensionPot: safePen,
          savingsPot: safeSav,
          contrib,
          potDraw,
          stateInc,
          phase,
        });
      }

      const grownPension = pensionPot * (1 + effectiveRate) + penContrib;
      const grownSavings = savingsPot * (1 + effectiveRate) + savContrib;
      const grownTotal = grownPension + grownSavings;

      if (grownTotal <= potDraw) {
        pensionPot = 0;
        savingsPot = 0;
        if (isDrawing && depletedAge === null) {
          depletedAge = age + 1;
          depletedYear = year + 1;
        }
      } else if (grownTotal > 0 && potDraw > 0) {
        const penShare = grownPension / grownTotal;
        pensionPot = Math.max(0, grownPension - potDraw * penShare);
        savingsPot = Math.max(0, grownSavings - potDraw * (1 - penShare));
      } else {
        pensionPot = Math.max(0, grownPension);
        savingsPot = Math.max(0, grownSavings);
      }
    }

    const rowAt = (a) => rows.find((r) => r.age === a) || rows[rows.length - 1];
    return {
      rows,
      depletedAge,
      depletedYear,
      atStopContrib: rowAt(stopContributingAge),
      atDrawStart: rowAt(drawdownStartAge),
      atStateAge: rowAt(statePensionAge),
      atChartEnd: rows[rows.length - 1],
    };
  };

  const main = simulate(includeStatePension);
  const withoutStatePension = simulate(false);

  const bridgeYears = Math.max(0, statePensionAge - drawdownStartAge);
  const coastYears = Math.max(0, drawdownStartAge - stopContributingAge);
  const postStatePensionDraw = Math.max(
    0,
    targetAnnualIncome - (includeStatePension ? statePensionAnnual : 0)
  );

  return {
    currentYear,
    currentAge,
    stopContributingAge,
    drawdownStartAge,
    statePensionAge,
    chartEndAge,
    simEndAge,
    scope,
    adjustForInflation,
    nominalGrowthPct: nominalGrowth * 100,
    inflationPct: inflation * 100,
    effectiveRatePct: effectiveRate * 100,
    startingPot,
    startingPensionPot,
    startingSavingsPot,
    annualContribution,
    targetAnnualIncome,
    includeStatePension,
    statePensionAnnual,
    bridgeYears,
    coastYears,
    postStatePensionDraw,
    main,
    withoutStatePension,
  };
}

/**
 * Pure-JS fallback + SubtleCrypto SHA-256 hex digest for PIN verification.
 */
export async function sha256Hex(input) {
  const text = String(input ?? '');
  if (globalThis.crypto?.subtle && globalThis.TextEncoder) {
    const data = new TextEncoder().encode(text);
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return pureSha256(text);
}

function pureSha256(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  const words = [];
  const asciiBitLength = ascii.length * 8;

  let hash = [];
  const k = [];
  let primeCounter = 0;

  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash;
    hash = hash.slice(0, 8);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  let result = '';
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}
