/**
 * CSV importer for legacy Financial_Dashboard.html backups & exporter for JSON/CSV backups.
 */

import { getAccountValue, getDebtMetrics, getPropertyMetrics, toNumber } from './calculations.js';

const LEGACY_ACCOUNT_MAP = {
  'alex workplace pension': { type: 'account', id: 'm1-pen-1', field: 'balance' },
  'alex personal pension': { type: 'account', id: 'm1-pen-2', field: 'balance' },
  'alex stocks & shares isa': { type: 'account', id: 'm1-isa-1', field: 'balance' },
  'alex general investment account': { type: 'account', id: 'm1-gia-1', field: 'balance' },
  'jordan workplace pension': { type: 'account', id: 'm2-pen-1', field: 'balance' },
  'jordan stocks & shares isa': { type: 'account', id: 'm2-isa-1', field: 'balance' },
  'jordan general investment account': { type: 'account', id: 'm2-gia-1', field: 'balance' },
  'jordan example share price (pence)': { type: 'account', id: 'm2-gia-shares', field: 'sharePrice' },
  'primary residence value': { type: 'property', id: 'prop-primary', field: 'marketValue' },
  'secondary property value': { type: 'property', id: 'prop-secondary', field: 'marketValue' },
  'primary residence mortgage': { type: 'property', id: 'prop-primary', field: 'mortgageBalance' },
  'secondary property mortgage': { type: 'property', id: 'prop-secondary', field: 'mortgageBalance' },
};

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let current = '';
  let inQuotes = false;

  const normalized = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"' && normalized[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current.trim());
      current = '';
    } else if (ch === '\n') {
      row.push(current.trim());
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current.trim());
    if (row.some((cell) => cell !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

function cleanNumericString(raw) {
  const cleaned = String(raw ?? '').replace(/[£$,\s]/g, '');
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

export function parseLegacyDashboardCSV(csvText, currentData) {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) {
    return { matched: [], unmatched: [], previewNetWorth: 0 };
  }

  const headerLower = rows[0].map((c) => c.toLowerCase());
  const isNewFormat =
    headerLower.includes('type') && headerLower.includes('name') && headerLower.includes('value');
  const startIdx =
    headerLower[0] === 'account' || headerLower[0] === 'type' || headerLower[0] === 'name'
      ? 1
      : 0;

  const accountById = new Map((currentData.accounts || []).map((a) => [a.id, a]));
  const propertyById = new Map((currentData.properties || []).map((p) => [p.id, p]));

  const matched = [];
  const unmatched = [];

  for (let i = startIdx; i < rows.length; i += 1) {
    const cols = rows[i];
    if (cols.length < 2) continue;

    if (isNewFormat) {
      const type = (cols[0] || '').toLowerCase();
      const owner = (cols[1] || '').toLowerCase();
      const name = cols[2] || '';
      const rawVal = cols[4] ?? cols[3] ?? '0';
      const val = cleanNumericString(rawVal);

      if (val === null) {
        unmatched.push({ label: name || cols.join(', '), rawValue: rawVal });
        continue;
      }

      if (type === 'property' || type === 'mortgage') {
        const prop = (currentData.properties || []).find(
          (p) => p.name.toLowerCase() === name.toLowerCase()
        );
        if (prop) {
          matched.push({
            label: name,
            targetType: 'property',
            id: prop.id,
            field: type === 'mortgage' ? 'mortgageBalance' : 'marketValue',
            value: val,
          });
          continue;
        }
      } else {
        const acc = (currentData.accounts || []).find(
          (a) =>
            a.name.toLowerCase() === name.toLowerCase() &&
            (!owner || a.owner.toLowerCase() === owner)
        );
        if (acc) {
          matched.push({
            label: `${acc.owner.toUpperCase()} · ${acc.name}`,
            targetType: 'account',
            id: acc.id,
            field: acc.valuationMode === 'shares' ? 'sharePrice' : 'balance',
            value: val,
          });
          continue;
        }
      }
      unmatched.push({ label: name, rawValue: rawVal });
      continue;
    }

    const label = cols[0];
    const rawValue = cols[1];
    const numeric = cleanNumericString(rawValue);
    const mapping = LEGACY_ACCOUNT_MAP[label.toLowerCase()];

    if (mapping && numeric !== null) {
      const exists =
        mapping.type === 'account' ? accountById.has(mapping.id) : propertyById.has(mapping.id);
      if (exists) {
        matched.push({
          label,
          targetType: mapping.type,
          id: mapping.id,
          field: mapping.field,
          value: numeric,
        });
        continue;
      }
    }

    // Fallback: try fuzzy match by account/property name
    if (numeric !== null) {
      const lower = label.toLowerCase();
      const acc = (currentData.accounts || []).find(
        (a) => `${a.owner} ${a.name}`.toLowerCase() === lower || a.name.toLowerCase() === lower
      );
      if (acc) {
        matched.push({
          label,
          targetType: 'account',
          id: acc.id,
          field: acc.valuationMode === 'shares' ? 'sharePrice' : 'balance',
          value: numeric,
        });
        continue;
      }
    }

    unmatched.push({ label, rawValue });
  }

  // Simulate preview net worth
  const simAccounts = (currentData.accounts || []).map((a) => ({ ...a }));
  const simProps = (currentData.properties || []).map((p) => ({ ...p }));

  for (const item of matched) {
    if (item.targetType === 'account') {
      const acc = simAccounts.find((a) => a.id === item.id);
      if (acc) acc[item.field] = item.value;
    } else {
      const prop = simProps.find((p) => p.id === item.id);
      if (prop) prop[item.field] = item.value;
    }
  }

  const accTotal = simAccounts
    .filter((a) => !a.archived)
    .reduce((sum, a) => sum + getAccountValue(a), 0);
  const propNet = simProps
    .filter((p) => !p.archived)
    .reduce((sum, p) => sum + getPropertyMetrics(p).netEquity, 0);
  const debtTotal = (currentData.debts || [])
    .filter((d) => !d.archived)
    .reduce((sum, d) => sum + getDebtMetrics(d).balance, 0);

  return {
    matched,
    unmatched,
    previewNetWorth: accTotal + propNet - debtTotal,
  };
}

function csvEscape(val) {
  const str = String(val ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportAccountsCSV(data) {
  const lines = [['Type', 'Owner', 'Name', 'Category', 'Value', 'Notes'].join(',')];

  for (const acc of data.accounts || []) {
    const val = acc.valuationMode === 'shares' ? toNumber(acc.sharePrice, 0) : getAccountValue(acc);
    const notes =
      acc.valuationMode === 'shares'
        ? `${acc.shares} shares @ ${acc.sharePrice} ${acc.priceUnit} (= £${getAccountValue(acc).toFixed(2)})`
        : acc.notes || '';
    lines.push(
      [
        'Account',
        acc.owner,
        acc.name,
        acc.category,
        val,
        notes,
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  for (const prop of data.properties || []) {
    lines.push(
      ['Property', prop.owner || 'joint', prop.name, 'realestate', prop.marketValue || 0, prop.notes || '']
        .map(csvEscape)
        .join(',')
    );
    lines.push(
      ['Mortgage', prop.owner || 'joint', prop.name, 'liability', prop.mortgageBalance || 0, '']
        .map(csvEscape)
        .join(',')
    );
  }

  for (const debt of data.debts || []) {
    const m = getDebtMetrics(debt);
    const notesParts = [
      `${m.apr.toFixed(2)}% APR`,
      `~£${m.indicativeMonthlyInterest.toFixed(2)}/mo interest`,
    ];
    if (debt.notes) notesParts.push(debt.notes);
    if (debt.archived) notesParts.push('Archived');
    lines.push(
      ['Debt', debt.owner || 'joint', debt.name, debt.debtType || 'credit_card', m.balance, notesParts.join(' · ')]
        .map(csvEscape)
        .join(',')
    );
  }

  const dateStr = new Date().toISOString().split('T')[0];
  triggerDownload(
    lines.join('\n'),
    `KR_Wealth_Accounts_${dateStr}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportFullJSON(data) {
  const dateStr = new Date().toISOString().split('T')[0];
  triggerDownload(
    JSON.stringify(data, null, 2),
    `KR_Wealth_Backup_${dateStr}.json`,
    'application/json;charset=utf-8;'
  );
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
