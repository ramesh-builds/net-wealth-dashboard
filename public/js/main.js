/**
 * Main application controller, state manager, modals, PIN lock, and shortcuts.
 */

import { fetchBackups, fetchHealth, loadWealthData, saveWealthData } from './api.js';
import {
  CATEGORY_META,
  OWNER_META,
  computeSummary,
  formatGBP,
  getAccountValue,
  getCurrencySymbol,
  getDebtMetrics,
  getOwnerList,
  getPropertyMetrics,
  sha256Hex,
  syncHouseholdConfig,
  toNumber,
} from './calculations.js';
import { exportAccountsCSV, exportFullJSON, parseLegacyDashboardCSV } from './csv-import.js';
import { el, renderDebts, renderHistory, renderOverview, renderPlanner, renderPortfolios, renderProperties } from './ui.js';

const state = {
  data: null,
  health: null,
  activeView: 'overview',
  unlocked: false,
  privacyBlur: false,
  ui: {
    portfolioGroupBy: 'owner',
    portfolioSearch: '',
    showArchivedAccounts: false,
    showArchivedProps: false,
    showArchivedDebts: false,
    debtSortMode: 'owner',
    debtChartMode: 'interest',
    debtStrategy: 'avalanche',
    debtExtraMonthly: 0,
    debtAnalyticsTab: 'paydown',
    historyChartMode: 'total',
  },
};

let saveTimer = null;
let resizeTimer = null;

function showToast(message) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const node = el('div', { class: 'toast', text: message });
  stack.appendChild(node);
  setTimeout(() => {
    node.remove();
  }, 3200);
}

let saveIdleTimer = null;

function setSaveStatus(status, label) {
  const pill = document.getElementById('save-pill');
  const text = document.getElementById('save-pill-text');
  if (!pill || !text) return;
  if (saveIdleTimer) {
    clearTimeout(saveIdleTimer);
    saveIdleTimer = null;
  }
  pill.setAttribute('data-state', status);
  text.textContent = label;
  if (status === 'saved') {
    saveIdleTimer = setTimeout(() => {
      pill.setAttribute('data-state', 'idle');
    }, 2200);
  }
}

function scheduleSave({ immediate = false, forceBackup = false } = {}) {
  if (!state.data) return;
  setSaveStatus('saving', 'Saving…');
  if (saveTimer) clearTimeout(saveTimer);

  const runSave = async () => {
    try {
      const saved = await saveWealthData(state.data, { forceBackup });
      state.data.lastModified = saved.lastModified;
      setSaveStatus('saved', 'Saved locally');
    } catch (err) {
      console.error('Failed to persist wealth data:', err);
      setSaveStatus('error', 'Saved in browser only');
      showToast('Server unreachable — changes kept in browser fallback');
    }
  };

  if (immediate) {
    void runSave();
  } else {
    saveTimer = setTimeout(runSave, 400);
  }
}

function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', normalized === 'dark' ? '#0c100f' : '#f6f4ef');
  }
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(normalized === 'dark'));
    btn.title = normalized === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme';
  }
}

function applyPrivacyBlur(enabled) {
  state.privacyBlur = Boolean(enabled);
  document.body.classList.toggle('privacy-blur', state.privacyBlur);
  const btn = document.getElementById('btn-privacy-toggle');
  const label = document.getElementById('privacy-toggle-label');
  const sym = getCurrencySymbol();
  if (btn) {
    btn.setAttribute('aria-pressed', String(state.privacyBlur));
  }
  if (label) {
    label.textContent = state.privacyBlur ? `Show ${sym}` : `Hide ${sym}`;
  }
}

function getMonogram(householdName) {
  const words = String(householdName || 'Net Wealth')
    .replace(/&/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return String(words[0] || 'NW').slice(0, 2).toUpperCase();
}

function populateOwnerSelect(selectId) {
  const select = document.getElementById(selectId);
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  const ids = getOwnerList(state.data);
  for (const oid of ids) {
    const opt = document.createElement('option');
    opt.value = oid;
    opt.textContent = OWNER_META[oid]?.label || oid;
    select.appendChild(opt);
  }
  if (previous && ids.includes(previous)) {
    select.value = previous;
  }
}

function syncBrandAndChrome() {
  if (!state.data) return;
  syncHouseholdConfig(state.data.household);

  const name = state.data.household?.name || 'My Household';
  const targetYear = state.data.planner?.targetYear || 2040;
  const monogram = getMonogram(name);

  document.title = `${name} — Net Wealth Dashboard`;

  const setText = (id, text) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  const retirementEnabled = state.data.settings?.retirementEnabled !== false;
  const propertiesEnabled = state.data.settings?.propertiesEnabled !== false;
  const debtsEnabled = state.data.settings?.debtsEnabled !== false;
  const plannerTab = document.getElementById('nav-tab-planner');
  const propertiesTab = document.querySelector('.nav-tab[data-view="properties"]');
  const debtsTab = document.querySelector('.nav-tab[data-view="debts"]');
  if (plannerTab) plannerTab.hidden = !retirementEnabled;
  if (propertiesTab) propertiesTab.hidden = !propertiesEnabled;
  if (debtsTab) debtsTab.hidden = !debtsEnabled;

  if (!retirementEnabled && state.activeView === 'planner') {
    state.activeView = 'overview';
  }
  if (!propertiesEnabled && state.activeView === 'properties') {
    state.activeView = 'overview';
  }
  if (!debtsEnabled && state.activeView === 'debts') {
    state.activeView = 'overview';
  }

  setText('lock-monogram', monogram);
  setText('brand-title', name);
  setText('brand-subtitle', 'Wealth & Planning');
  const plannerLabel = document.querySelector('#nav-tab-planner .nav-label');
  if (plannerLabel) plannerLabel.textContent = 'Retirement';
  setText('lock-subtitle', `Enter your PIN to view ${name}'s household wealth.`);

  populateOwnerSelect('acc-owner');
  populateOwnerSelect('prop-owner');
  populateOwnerSelect('debt-owner');

  const sym = getCurrencySymbol();
  const privacyLabel = document.getElementById('privacy-toggle-label');
  if (privacyLabel) {
    privacyLabel.textContent = state.privacyBlur ? `Show ${sym}` : `Hide ${sym}`;
  }
}

function syncOverlayInertState() {
  const appShell = document.getElementById('app-shell');
  const lockOverlay = document.getElementById('lock-overlay');
  const setupOverlay = document.getElementById('setup-overlay');
  if (!appShell) return;
  const blocked = Boolean(
    (lockOverlay && !lockOverlay.hidden) || (setupOverlay && !setupOverlay.hidden)
  );
  appShell.inert = blocked;
}

function updateLockUI() {
  const overlay = document.getElementById('lock-overlay');
  const lockBtn = document.getElementById('btn-lock');
  const pinEnabled = state.data?.settings?.pinEnabled !== false;

  if (!pinEnabled || state.unlocked) {
    document.body.classList.remove('is-locked');
    overlay.hidden = true;
  } else {
    document.body.classList.add('is-locked');
    overlay.hidden = false;
    const pinInput = document.getElementById('pin-unlock-input');
    if (pinInput) {
      pinInput.value = '';
      setTimeout(() => pinInput.focus(), 40);
    }
  }

  syncOverlayInertState();

  if (lockBtn) {
    lockBtn.hidden = !pinEnabled;
  }
}

function switchView(viewName) {
  state.activeView = viewName;
  const topTitle = document.getElementById('topbar-view-title');
  if (topTitle) {
    topTitle.textContent = viewName === 'overview' ? 'Overview' : '';
  }
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    const isActive = tab.dataset.view === viewName;
    tab.setAttribute('aria-selected', String(isActive));
    tab.setAttribute('tabindex', isActive ? '0' : '-1');
  });
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.hidden = sec.id !== `view-${viewName}`;
  });
  renderActiveView();
}

function renderActiveView() {
  if (!state.data) return;
  const host = document.getElementById(`view-${state.activeView}`);
  if (!host) return;

  if (state.activeView === 'overview') renderOverview(host, state, actions);
  else if (state.activeView === 'portfolios') renderPortfolios(host, state, actions);
  else if (state.activeView === 'properties') renderProperties(host, state, actions);
  else if (state.activeView === 'debts') renderDebts(host, state, actions);
  else if (state.activeView === 'planner') renderPlanner(host, state, actions);
  else if (state.activeView === 'history') renderHistory(host, state, actions);
}

const actions = {
  switchView,

  setPortfolioGroupBy(mode) {
    state.ui.portfolioGroupBy = mode;
    renderActiveView();
  },

  setPortfolioSearch(q) {
    state.ui.portfolioSearch = q;
    renderActiveView();
    const search = document.querySelector('#view-portfolios input[type="search"]');
    if (search) {
      search.focus();
      search.setSelectionRange(q.length, q.length);
    }
  },

  toggleShowArchivedAccounts() {
    state.ui.showArchivedAccounts = !state.ui.showArchivedAccounts;
    renderActiveView();
  },

  toggleShowArchivedProps() {
    state.ui.showArchivedProps = !state.ui.showArchivedProps;
    renderActiveView();
  },

  setDebtSortMode(mode) {
    state.ui.debtSortMode = mode;
    renderActiveView();
  },

  setDebtChartMode(mode) {
    state.ui.debtChartMode = mode;
    renderActiveView();
  },

  setDebtStrategy(strategy) {
    state.ui.debtStrategy = strategy;
    renderActiveView();
  },

  setDebtExtraMonthly(amount) {
    state.ui.debtExtraMonthly = Math.max(0, toNumber(amount, 0));
  },

  setDebtAnalyticsTab(tab) {
    state.ui.debtAnalyticsTab = tab;
    renderActiveView();
  },

  toggleShowArchivedDebts() {
    state.ui.showArchivedDebts = !state.ui.showArchivedDebts;
    renderActiveView();
  },

  setHistoryChartMode(mode) {
    state.ui.historyChartMode = mode;
    renderActiveView();
  },

  updateAccountInline(id, patch, afterUpdate) {
    const acc = (state.data.accounts || []).find((a) => a.id === id);
    if (!acc) return;
    Object.assign(acc, patch, { updatedAt: new Date().toISOString() });
    if (afterUpdate) afterUpdate();
    scheduleSave();
  },

  updatePropertyInline(id, patch, afterUpdate) {
    const prop = (state.data.properties || []).find((p) => p.id === id);
    if (!prop) return;
    Object.assign(prop, patch, { updatedAt: new Date().toISOString() });
    if (afterUpdate) afterUpdate();
    scheduleSave();
  },

  updateDebtInline(id, patch, afterUpdate) {
    const debt = (state.data.debts || []).find((d) => d.id === id);
    if (!debt) return;
    Object.assign(debt, patch, { updatedAt: new Date().toISOString() });
    if (afterUpdate) afterUpdate();
    scheduleSave();
  },

  updatePlanner(patch, afterUpdate) {
    state.data.planner = { ...(state.data.planner || {}), ...patch };
    if (afterUpdate) afterUpdate();
    scheduleSave();
  },

  openAccountModal(account) {
    const dlg = document.getElementById('dialog-account');
    const title = document.getElementById('dialog-account-title');
    const archiveBtn = document.getElementById('btn-acc-archive');
    const deleteBtn = document.getElementById('btn-acc-delete');

    const isEdit = Boolean(account);
    title.textContent = isEdit ? `Edit ${account.name}` : 'Add Account';
    document.getElementById('acc-id').value = account?.id || '';
    document.getElementById('acc-name').value = account?.name || '';
    document.getElementById('acc-provider').value = account?.provider || '';
    const defaultOwner = getOwnerList(state.data)[0] || 'joint';
    document.getElementById('acc-owner').value = account?.owner || defaultOwner;
    document.getElementById('acc-category').value = account?.category || 'isa';
    document.getElementById('acc-mode').value = account?.valuationMode || 'balance';
    document.getElementById('acc-balance').value = toNumber(account?.balance, 0);
    document.getElementById('acc-shares').value = toNumber(account?.shares, 0);
    document.getElementById('acc-share-price').value = toNumber(account?.sharePrice, 0);
    document.getElementById('acc-price-unit').value = account?.priceUnit || 'pence';
    document.getElementById('acc-notes').value = account?.notes || '';

    syncAccountModeFields();

    archiveBtn.hidden = !isEdit;
    deleteBtn.hidden = !isEdit;
    if (isEdit) {
      archiveBtn.textContent = account.archived ? 'Restore Account' : 'Archive';
      archiveBtn.onclick = () => {
        account.archived = !account.archived;
        account.updatedAt = new Date().toISOString();
        dlg.close();
        scheduleSave({ immediate: true });
        renderActiveView();
        showToast(account.archived ? `Archived ${account.name}` : `Restored ${account.name}`);
      };
      deleteBtn.onclick = () => {
        if (!window.confirm(`Delete "${account.name}" permanently?`)) return;
        state.data.accounts = state.data.accounts.filter((a) => a.id !== account.id);
        dlg.close();
        scheduleSave({ immediate: true, forceBackup: true });
        renderActiveView();
        showToast(`Deleted ${account.name}`);
      };
    }

    dlg.showModal();
  },

  openPropertyModal(property) {
    const dlg = document.getElementById('dialog-property');
    const title = document.getElementById('dialog-property-title');
    const archiveBtn = document.getElementById('btn-prop-archive');
    const deleteBtn = document.getElementById('btn-prop-delete');

    const isEdit = Boolean(property);
    title.textContent = isEdit ? `Edit ${property.name}` : 'Add Property';
    document.getElementById('prop-id').value = property?.id || '';
    document.getElementById('prop-name').value = property?.name || '';
    document.getElementById('prop-owner').value = property?.owner || 'joint';
    document.getElementById('prop-value').value = toNumber(property?.marketValue, 0);
    document.getElementById('prop-mortgage').value = toNumber(property?.mortgageBalance, 0);
    document.getElementById('prop-rate').value = property?.interestRate ?? '';
    document.getElementById('prop-notes').value = property?.notes || '';

    archiveBtn.hidden = !isEdit;
    deleteBtn.hidden = !isEdit;
    if (isEdit) {
      archiveBtn.textContent = property.archived ? 'Restore Property' : 'Archive';
      archiveBtn.onclick = () => {
        property.archived = !property.archived;
        property.updatedAt = new Date().toISOString();
        dlg.close();
        scheduleSave({ immediate: true });
        renderActiveView();
        showToast(property.archived ? `Archived ${property.name}` : `Restored ${property.name}`);
      };
      deleteBtn.onclick = () => {
        if (!window.confirm(`Delete "${property.name}" permanently?`)) return;
        state.data.properties = state.data.properties.filter((p) => p.id !== property.id);
        dlg.close();
        scheduleSave({ immediate: true, forceBackup: true });
        renderActiveView();
        showToast(`Deleted ${property.name}`);
      };
    }

    dlg.showModal();
  },

  openDebtModal(debt) {
    const dlg = document.getElementById('dialog-debt');
    const title = document.getElementById('dialog-debt-title');
    const archiveBtn = document.getElementById('btn-debt-archive');
    const deleteBtn = document.getElementById('btn-debt-delete');

    const isEdit = Boolean(debt);
    title.textContent = isEdit ? `Edit ${debt.name}` : 'Add Credit Card or Debt';
    document.getElementById('debt-id').value = debt?.id || '';
    document.getElementById('debt-name').value = debt?.name || '';
    document.getElementById('debt-provider').value = debt?.provider || '';
    const defaultOwner = getOwnerList(state.data)[0] || 'joint';
    document.getElementById('debt-owner').value = debt?.owner || defaultOwner;
    document.getElementById('debt-type').value = debt?.debtType || 'credit_card';
    document.getElementById('debt-balance').value = toNumber(debt?.balance, 0);
    document.getElementById('debt-apr').value = toNumber(debt?.apr, 0);
    document.getElementById('debt-limit').value = debt?.creditLimit ?? '';
    document.getElementById('debt-monthly-payment').value = debt?.monthlyPayment ?? '';
    document.getElementById('debt-promo-end').value = debt?.promoEndDate || '';
    document.getElementById('debt-notes').value = debt?.notes || '';

    syncDebtModalPreview();

    archiveBtn.hidden = !isEdit;
    deleteBtn.hidden = !isEdit;
    if (isEdit) {
      archiveBtn.textContent = debt.archived ? 'Restore Debt' : 'Archive';
      archiveBtn.onclick = () => {
        debt.archived = !debt.archived;
        debt.updatedAt = new Date().toISOString();
        dlg.close();
        scheduleSave({ immediate: true });
        renderActiveView();
        showToast(debt.archived ? `Archived ${debt.name}` : `Restored ${debt.name}`);
      };
      deleteBtn.onclick = () => {
        if (!window.confirm(`Delete "${debt.name}" permanently?`)) return;
        state.data.debts = (state.data.debts || []).filter((d) => d.id !== debt.id);
        dlg.close();
        scheduleSave({ immediate: true, forceBackup: true });
        renderActiveView();
        showToast(`Deleted ${debt.name}`);
      };
    }

    dlg.showModal();
  },

  openSnapshotModal() {
    const dlg = document.getElementById('dialog-snapshot');
    const preview = document.getElementById('snapshot-preview-box');
    const dateInput = document.getElementById('snap-date');
    const noteInput = document.getElementById('snap-note');
    const warn = document.getElementById('snap-overwrite-warning');

    const summary = computeSummary(state.data);
    const todayIso = new Date().toISOString().split('T')[0];
    dateInput.value = todayIso;
    noteInput.value = '';

    const updateWarn = () => {
      const exists = (state.data.snapshots || []).some((s) => s.date === dateInput.value);
      warn.hidden = !exists;
    };
    dateInput.oninput = updateWarn;
    updateWarn();

    preview.replaceChildren(
      el('div', { class: 'flex-between' }, [
        el('div', {}, [
          el('div', { class: 'eyebrow', text: 'Current Household Net Worth' }),
          el('div', { class: 'serif-heading money-val', style: { fontSize: '1.5rem' }, text: formatGBP(summary.netWorth) }),
        ]),
        el('div', { style: { textAlign: 'right', fontSize: '0.78rem' }, class: 'secondary money-val' }, [
          el('div', { text: `Pensions: ${formatGBP(summary.totalPensions)}` }),
          el('div', { text: `ISAs + GIA: ${formatGBP(summary.totalIsas + summary.totalGias)}` }),
          el('div', { text: `Property Net: ${formatGBP(summary.realEstateNet)}` }),
          summary.totalOtherDebts > 0
            ? el('div', { class: 'text-danger', text: `Other Debts: -${formatGBP(summary.totalOtherDebts)}` })
            : null,
        ]),
      ])
    );

    dlg.showModal();
  },

  openSnapshotDetail(snapshot) {
    const dlg = document.getElementById('dialog-snapshot-detail');
    const sub = document.getElementById('snapshot-detail-subtitle');
    const body = document.getElementById('snapshot-detail-body');

    sub.textContent = `${snapshot.date}${snapshot.note ? ` · ${snapshot.note}` : ''}`;
    body.replaceChildren(
      el('div', { class: 'grid-2' }, [
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: 'Net Worth' }),
          el('div', { class: 'mini-stat-value money-val', text: formatGBP(snapshot.netWorth) }),
        ]),
        el('div', { class: 'mini-stat' }, [
          el('div', { class: 'eyebrow', text: 'Total Assets / Debt' }),
          el('div', { class: 'mini-stat-value money-val', text: `${formatGBP(snapshot.totalAssets)} / ${formatGBP(snapshot.totalLiabilities)}` }),
        ]),
      ]),
      el('div', { class: 'table-wrap' }, [
        el('table', { class: 'data-table' }, [
          el('thead', {}, [
            el('tr', {}, [
              el('th', { text: 'Bucket' }),
              el('th', { class: 'text-right', text: 'Value' }),
            ]),
          ]),
          el('tbody', {}, [
            makeSnapRow('Real Estate Equity', snapshot.buckets?.realestate || 0),
            makeSnapRow('Pensions', snapshot.buckets?.pension || 0),
            makeSnapRow('ISAs (Tax-Free)', snapshot.buckets?.isa || 0),
            makeSnapRow('General Investments', snapshot.buckets?.gia || 0),
            makeSnapRow('Cash & Savings', snapshot.buckets?.cash || 0),
            snapshot.buckets?.otherDebts
              ? makeSnapRow('Other Debts (Deducted)', -Math.abs(snapshot.buckets.otherDebts))
              : null,
          ]),
        ]),
      ]),
      snapshot.accountValues && Object.keys(snapshot.accountValues).length > 0
        ? el('div', { class: 'stack-sm' }, [
            el('div', { class: 'eyebrow', text: 'Account Balances Captured' }),
            el('div', { class: 'table-wrap' }, [
              el('table', { class: 'data-table' }, [
                el('tbody', {}, Object.entries(snapshot.accountValues).map(([label, val]) => makeSnapRow(label, val))),
              ]),
            ]),
          ])
        : null
    );

    dlg.showModal();
  },

  deleteSnapshot(id) {
    if (!window.confirm('Delete this snapshot from your timeline?')) return;
    state.data.snapshots = (state.data.snapshots || []).filter((s) => s.id !== id);
    scheduleSave({ immediate: true, forceBackup: true });
    renderActiveView();
    showToast('Snapshot deleted');
  },

  async openSettings() {
    const dlg = document.getElementById('dialog-settings');
    const body = document.getElementById('settings-body');
    body.replaceChildren(el('p', { class: 'secondary', text: 'Loading local storage details...' }));
    dlg.showModal();

    let health = state.health;
    let backups = [];
    try {
      health = await fetchHealth();
      state.health = health;
      const res = await fetchBackups();
      backups = res.backups || [];
    } catch {
      // Offline fallback
    }

    renderSettingsContent(body, health, backups);
  },
};

function makeSnapRow(label, value) {
  return el('tr', {}, [
    el('td', { text: label }),
    el('td', { class: 'text-right money-val', style: { fontWeight: '600' }, text: formatGBP(value) }),
  ]);
}

function syncAccountModeFields() {
  const mode = document.getElementById('acc-mode').value;
  document.getElementById('acc-balance-group').hidden = mode === 'shares';
  document.getElementById('acc-shares-group').hidden = mode !== 'shares';
}

function syncDebtModalPreview() {
  const preview = document.getElementById('debt-modal-preview');
  if (!preview) return;
  const balance = Math.max(0, toNumber(document.getElementById('debt-balance').value, 0));
  const apr = Math.max(0, toNumber(document.getElementById('debt-apr').value, 0));
  const metrics = getDebtMetrics({ balance, apr });

  preview.className = `debt-interest-callout${metrics.apr === 0 ? ' is-zero' : ''}`;
  preview.replaceChildren(
    el('div', {}, [
      el('div', { class: 'eyebrow', text: 'Indicative Monthly Interest' }),
      el('div', {
        class: `money-val num ${metrics.apr === 0 ? 'text-good' : 'text-danger'}`,
        style: { fontSize: '1.15rem', fontWeight: '700' },
        text: `${formatGBP(metrics.indicativeMonthlyInterest, { decimals: 2 })} / mo`,
      }),
    ]),
    el('div', { style: { textAlign: 'right' } }, [
      el('div', { class: 'eyebrow', text: 'Indicative Annual Cost' }),
      el('div', {
        class: 'money-val num',
        style: { fontWeight: '700', fontSize: '1rem' },
        text: `${formatGBP(metrics.indicativeAnnualInterest)} / yr`,
      }),
    ])
  );
}

function renderSettingsContent(body, health, backups) {
  body.replaceChildren();

  // 0. Dashboard Modules (enable/disable optional tabs after initial setup)
  const retirementEnabled = state.data.settings?.retirementEnabled !== false;
  const propertiesEnabled = state.data.settings?.propertiesEnabled !== false;
  const debtsEnabled = state.data.settings?.debtsEnabled !== false;

  const retirementToggle = el('input', { type: 'checkbox', checked: retirementEnabled });
  const propertiesToggle = el('input', { type: 'checkbox', checked: propertiesEnabled });
  const debtsToggle = el('input', { type: 'checkbox', checked: debtsEnabled });

  const applyModuleToggle = (key, enabled, label) => {
    state.data.settings = { ...(state.data.settings || {}), [key]: enabled };
    if (key === 'propertiesEnabled' && !Array.isArray(state.data.properties)) {
      state.data.properties = [];
    }
    if (key === 'debtsEnabled' && !Array.isArray(state.data.debts)) {
      state.data.debts = [];
    }
    syncBrandAndChrome();
    switchView(state.activeView);
    scheduleSave({ immediate: true });
    showToast(`${label} ${enabled ? 'enabled' : 'hidden'}`);
  };

  retirementToggle.addEventListener('change', () => {
    applyModuleToggle('retirementEnabled', retirementToggle.checked, 'Retirement Planner');
  });
  propertiesToggle.addEventListener('change', () => {
    applyModuleToggle('propertiesEnabled', propertiesToggle.checked, 'Properties & Mortgages');
  });
  debtsToggle.addEventListener('change', () => {
    applyModuleToggle('debtsEnabled', debtsToggle.checked, 'Debts & Debt Strategy');
  });

  body.appendChild(
    el('div', { class: 'card stack-sm', style: { boxShadow: 'none' } }, [
      el('h3', { class: 'card-title', text: 'Dashboard Modules' }),
      el('p', {
        class: 'card-subtitle',
        text: 'Show or hide optional tabs anytime — disabling a module hides its tab without deleting your saved data.',
      }),
      el('label', { class: 'flex-row', style: { fontSize: '0.86rem', cursor: 'pointer' } }, [
        retirementToggle,
        el('span', { text: 'Retirement tab & target progress' }),
      ]),
      el('label', { class: 'flex-row', style: { fontSize: '0.86rem', cursor: 'pointer' } }, [
        propertiesToggle,
        el('span', { text: 'Properties & Mortgages tab' }),
      ]),
      el('label', { class: 'flex-row', style: { fontSize: '0.86rem', cursor: 'pointer' } }, [
        debtsToggle,
        el('span', { text: 'Debts & Debt Strategy tab' }),
      ]),
    ])
  );

  // 1. Import from existing Financial_Dashboard.html CSV
  const importPreviewHost = el('div', { class: 'stack-sm' });
  const csvInput = el('input', {
    type: 'file',
    accept: '.csv,text/csv',
    class: 'input',
  });

  csvInput.addEventListener('change', async () => {
    const file = csvInput.files?.[0];
    if (!file) return;
    const text = await file.text();
    const result = parseLegacyDashboardCSV(text, state.data);

    importPreviewHost.replaceChildren();
    if (result.matched.length === 0) {
      importPreviewHost.appendChild(
        el('p', {
          class: 'text-danger',
          style: { fontSize: '0.84rem', fontWeight: '600' },
          text: 'No matching accounts were found in that CSV file.',
        })
      );
      return;
    }

    const alsoSnapshot = el('input', { type: 'checkbox', checked: true });
    importPreviewHost.appendChild(
      el('div', { class: 'mini-stat stack-sm' }, [
        el('div', { class: 'flex-between' }, [
          el('span', {
            style: { fontWeight: '700', fontSize: '0.88rem' },
            text: `Matched ${result.matched.length} item${result.matched.length === 1 ? '' : 's'}`,
          }),
          el('span', {
            class: 'money-val',
            style: { fontWeight: '700', fontSize: '0.9rem' },
            text: `Preview Net Worth: ${formatGBP(result.previewNetWorth)}`,
          }),
        ]),
        el('div', { class: 'table-wrap', style: { maxHeight: '180px', overflowY: 'auto' } }, [
          el('table', { class: 'data-table' }, [
            el('tbody', {}, result.matched.map((m) =>
              el('tr', {}, [
                el('td', { text: m.label }),
                el('td', {
                  class: 'text-right money-val',
                  text: m.field === 'sharePrice' ? `${m.value} p` : formatGBP(m.value),
                }),
              ])
            )),
          ]),
        ]),
        el('label', { class: 'flex-row', style: { fontSize: '0.82rem', cursor: 'pointer' } }, [
          alsoSnapshot,
          el('span', { text: 'Also record this import as today’s snapshot' }),
        ]),
        el('button', {
          type: 'button',
          class: 'btn btn-primary btn-sm',
          text: 'Apply Imported Balances',
          onClick: () => {
            applyImportedMatches(result.matched, alsoSnapshot.checked);
            document.getElementById('dialog-settings').close();
          },
        }),
      ])
    );
  });

  body.appendChild(
    el('div', { class: 'card stack-sm', style: { boxShadow: 'none' } }, [
      el('h3', { class: 'card-title', text: 'Import from Previous Dashboard CSV' }),
      el('p', {
        class: 'card-subtitle',
        text: 'Select a Wealth_Dashboard_Backup_*.csv exported from Financial_Dashboard.html.',
      }),
      csvInput,
      importPreviewHost,
    ])
  );

  // 2. Backup & Restore
  const jsonRestoreInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
  });
  jsonRestoreInput.addEventListener('change', async () => {
    const file = jsonRestoreInput.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.properties)) {
        throw new Error('Missing accounts or properties arrays.');
      }
      if (!window.confirm('Replace current dashboard data with this JSON backup?')) return;
      state.data = parsed;
      applyTheme(state.data.settings?.theme || 'light');
      scheduleSave({ immediate: true, forceBackup: true });
      renderActiveView();
      document.getElementById('dialog-settings').close();
      showToast('Restored from JSON backup');
    } catch (err) {
      window.alert(`Could not restore JSON backup: ${err.message}`);
    }
  });

  body.appendChild(
    el('div', { class: 'card stack-sm', style: { boxShadow: 'none' } }, [
      el('h3', { class: 'card-title', text: 'Backups & Local JSON File' }),
      health
        ? el('div', { class: 'secondary', style: { fontSize: '0.82rem' } }, [
            el('div', { text: `Data file: ${health.dataFile}` }),
            el('div', { text: `Automatic rolling backups: ${backups.length} saved in backups/` }),
          ])
        : el('p', { class: 'secondary', style: { fontSize: '0.82rem' }, text: 'Server offline — using browser fallback storage.' }),
      el('div', { class: 'flex-row', style: { flexWrap: 'wrap', marginTop: '0.35rem' } }, [
        el('button', {
          type: 'button',
          class: 'btn btn-secondary btn-sm',
          text: 'Export JSON Backup',
          onClick: () => exportFullJSON(state.data),
        }),
        el('button', {
          type: 'button',
          class: 'btn btn-secondary btn-sm',
          text: 'Export Accounts CSV',
          onClick: () => exportAccountsCSV(state.data),
        }),
        el('button', {
          type: 'button',
          class: 'btn btn-ghost btn-sm',
          text: 'Restore JSON Backup',
          onClick: () => jsonRestoreInput.click(),
        }),
        jsonRestoreInput,
      ]),
    ])
  );

  // 3. Security & PIN
  const pinEnabled = state.data.settings?.pinEnabled !== false;
  const pinToggle = el('input', { type: 'checkbox', checked: pinEnabled });
  pinToggle.addEventListener('change', () => {
    state.data.settings = { ...(state.data.settings || {}), pinEnabled: pinToggle.checked };
    if (!pinToggle.checked) state.unlocked = true;
    scheduleSave({ immediate: true });
    updateLockUI();
    showToast(pinToggle.checked ? 'PIN lock enabled' : 'PIN lock disabled');
  });

  const curPinInput = el('input', { type: 'password', inputmode: 'numeric', class: 'input', placeholder: 'Current PIN' });
  const newPinInput = el('input', { type: 'password', inputmode: 'numeric', class: 'input', placeholder: 'New PIN (4-8 digits)' });
  const confirmPinInput = el('input', { type: 'password', inputmode: 'numeric', class: 'input', placeholder: 'Confirm New PIN' });
  const pinStatus = el('p', { style: { fontSize: '0.8rem', fontWeight: '600' }, hidden: true });

  const pinForm = el(
    'form',
    {
      class: 'stack-sm',
      onSubmit: async (e) => {
        e.preventDefault();
        pinStatus.hidden = false;
        const curHash = await sha256Hex(curPinInput.value);
        if (state.data.settings?.pinHash && curHash !== state.data.settings.pinHash) {
          pinStatus.className = 'text-danger';
          pinStatus.textContent = 'Current PIN does not match.';
          return;
        }
        if (newPinInput.value.length < 4) {
          pinStatus.className = 'text-danger';
          pinStatus.textContent = 'New PIN must be at least 4 characters.';
          return;
        }
        if (newPinInput.value !== confirmPinInput.value) {
          pinStatus.className = 'text-danger';
          pinStatus.textContent = 'New PIN confirmation does not match.';
          return;
        }
        state.data.settings = {
          ...(state.data.settings || {}),
          pinHash: await sha256Hex(newPinInput.value),
          pinEnabled: true,
        };
        pinToggle.checked = true;
        curPinInput.value = '';
        newPinInput.value = '';
        confirmPinInput.value = '';
        pinStatus.className = 'text-good';
        pinStatus.textContent = 'PIN updated and saved.';
        scheduleSave({ immediate: true });
        updateLockUI();
      },
    },
    [
      el('div', { class: 'grid-3' }, [curPinInput, newPinInput, confirmPinInput]),
      el('div', { class: 'flex-between' }, [
        pinStatus,
        el('button', { type: 'submit', class: 'btn btn-primary btn-sm', text: 'Update PIN' }),
      ]),
    ]
  );

  body.appendChild(
    el('div', { class: 'card stack-sm', style: { boxShadow: 'none' } }, [
      el('h3', { class: 'card-title', text: 'Security & Privacy' }),
      el('label', { class: 'flex-row', style: { fontSize: '0.86rem', cursor: 'pointer' } }, [
        pinToggle,
        el('span', { text: 'Require PIN on startup / lock' }),
      ]),
      pinForm,
    ])
  );
}

function applyImportedMatches(matched, recordSnap) {
  const nowIso = new Date().toISOString();
  for (const item of matched) {
    if (item.targetType === 'account') {
      const acc = (state.data.accounts || []).find((a) => a.id === item.id);
      if (acc) {
        acc[item.field] = item.value;
        acc.updatedAt = nowIso;
      }
    } else if (item.targetType === 'property') {
      const prop = (state.data.properties || []).find((p) => p.id === item.id);
      if (prop) {
        prop[item.field] = item.value;
        prop.updatedAt = nowIso;
      }
    }
  }

  if (recordSnap) {
    saveSnapshotEntry(new Date().toISOString().split('T')[0], 'Imported from legacy CSV');
  }

  scheduleSave({ immediate: true, forceBackup: true });
  renderActiveView();
  showToast(`Imported ${matched.length} balances`);
}

function saveSnapshotEntry(dateStr, noteStr) {
  const summary = computeSummary(state.data);
  const accountValues = {};
  for (const acc of (state.data.accounts || []).filter((a) => !a.archived)) {
    const ownerLabel = OWNER_META[acc.owner]?.label || acc.owner;
    accountValues[`${ownerLabel} · ${acc.name}`] = Math.round(getAccountValue(acc));
  }
  for (const prop of (state.data.properties || []).filter((p) => !p.archived)) {
    const m = getPropertyMetrics(prop);
    accountValues[`${prop.name} (Net Equity)`] = Math.round(m.netEquity);
  }
  for (const debt of (state.data.debts || []).filter((d) => !d.archived)) {
    const ownerLabel = OWNER_META[debt.owner]?.label || debt.owner;
    const m = getDebtMetrics(debt);
    accountValues[`${ownerLabel} · ${debt.name} (Debt @ ${m.apr.toFixed(1)}% APR)`] = -Math.round(m.balance);
  }

  const entry = {
    id: `snap-${dateStr}`,
    date: dateStr,
    note: noteStr || '',
    netWorth: Math.round(summary.netWorth),
    totalAssets: Math.round(summary.totalAssets),
    totalLiabilities: Math.round(summary.totalLiabilities),
    buckets: {
      realestate: Math.round(summary.realEstateNet),
      pension: Math.round(summary.totalPensions),
      isa: Math.round(summary.totalIsas),
      gia: Math.round(summary.totalGias),
      cash: Math.round(summary.totalCash),
      otherDebts: Math.round(summary.totalOtherDebts),
      annualDebtInterest: Math.round(summary.totalAnnualDebtInterest),
    },
    ownership: Object.fromEntries(
      getOwnerList(state.data).map((oid) => [oid, Math.round(summary.byOwner[oid]?.total || 0)])
    ),
    accountValues,
  };

  const list = state.data.snapshots || [];
  const existingIdx = list.findIndex((s) => s.date === dateStr);
  if (existingIdx >= 0) {
    list[existingIdx] = entry;
  } else {
    list.push(entry);
  }
  list.sort((a, b) => a.date.localeCompare(b.date));
  state.data.snapshots = list;
}

function wireEvents() {
  const setupDraft = {
    step: 1,
    householdName: 'My Household',
    currency: 'GBP',
    includeJoint: true,
    members: ['Person 1'],
    pinEnabled: false,
    pin: '',
    retirementEnabled: true,
    targetYear: 2040,
    targetAnnualIncome: 45000,
    growthRate: 6.0,
    inflationRate: 2.5,
    safeWithdrawalRate: 4.0,
    accounts: [
      { name: 'Workplace Pension', provider: '', ownerIdx: 0, category: 'pension', balance: 0 },
      { name: 'Savings / ISA', provider: '', ownerIdx: 0, category: 'isa', balance: 0 },
    ],
    propertiesEnabled: true,
    properties: [],
    debtsEnabled: true,
  };

  function getDraftOwners() {
    const list = setupDraft.members
      .map((name, idx) => ({ id: `member_${idx + 1}`, name: (name || '').trim() || `Person ${idx + 1}` }));
    if (setupDraft.includeJoint) {
      list.push({ id: 'joint', name: 'Joint' });
    }
    return list;
  }

  function renderSetupStep() {
    const body = document.getElementById('setup-step-body');
    const backBtn = document.getElementById('btn-setup-back');
    const nextBtn = document.getElementById('btn-setup-next');
    const finishBtn = document.getElementById('btn-setup-finish');
    if (!body) return;

    document.querySelectorAll('[data-setup-step-btn]').forEach((btn) => {
      const s = Number(btn.dataset.setupStepBtn);
      const active = s === setupDraft.step;
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('is-done', s < setupDraft.step);
      btn.setAttribute('aria-selected', String(active));
    });

    backBtn.disabled = setupDraft.step === 1;
    nextBtn.hidden = setupDraft.step === 4;
    finishBtn.hidden = setupDraft.step !== 4;
    body.replaceChildren();

    if (setupDraft.step === 1) {
      const membersList = el('div', { class: 'stack-sm' }, [
        ...setupDraft.members.map((mName, idx) =>
          el('div', { class: 'setup-row' }, [
            el('input', {
              class: 'input',
              type: 'text',
              value: mName,
              'aria-label': `Household member ${idx + 1} name`,
              placeholder: `Person ${idx + 1} name`,
              onInput: (e) => {
                setupDraft.members[idx] = e.target.value;
              },
            }),
            setupDraft.members.length > 1
              ? el('button', {
                  type: 'button',
                  class: 'btn btn-ghost btn-sm',
                  text: 'Remove',
                  'aria-label': `Remove household member ${idx + 1}`,
                  onClick: () => {
                    setupDraft.members.splice(idx, 1);
                    renderSetupStep();
                  },
                })
              : null,
          ])
        ),
      ]);

      body.appendChild(
        el('div', { class: 'stack-md' }, [
          el('div', { class: 'grid-2' }, [
            el('div', { class: 'field' }, [
              el('label', { class: 'field-label', for: 'setup-household-name', text: 'Household Name' }),
              el('input', {
                id: 'setup-household-name',
                class: 'input',
                type: 'text',
                value: setupDraft.householdName,
                placeholder: 'e.g. Sam & Taylor',
                onInput: (e) => {
                  setupDraft.householdName = e.target.value;
                },
              }),
            ]),
            el('div', { class: 'field' }, [
              el('label', { class: 'field-label', for: 'setup-currency', text: 'Currency' }),
              el(
                'select',
                {
                  id: 'setup-currency',
                  class: 'select',
                  onChange: (e) => {
                    setupDraft.currency = e.target.value;
                  },
                },
                ['GBP', 'USD', 'EUR', 'INR', 'CAD', 'AUD'].map((code) => {
                  const opt = el('option', { value: code, text: code });
                  if (setupDraft.currency === code) opt.selected = true;
                  return opt;
                })
              ),
            ]),
          ]),
          el('div', { class: 'stack-sm' }, [
            el('div', { class: 'flex-between' }, [
              el('label', { class: 'field-label', text: 'Household Members' }),
              el('button', {
                type: 'button',
                class: 'btn btn-secondary btn-sm',
                text: '+ Add Member',
                onClick: () => {
                  setupDraft.members.push(`Person ${setupDraft.members.length + 1}`);
                  renderSetupStep();
                },
              }),
            ]),
            membersList,
            el('label', { class: 'flex-row', style: { gap: '0.5rem', fontSize: '0.86rem', cursor: 'pointer' } }, [
              el('input', {
                type: 'checkbox',
                checked: setupDraft.includeJoint,
                onChange: (e) => {
                  setupDraft.includeJoint = e.target.checked;
                },
              }),
              el('span', { text: 'Include a "Joint" bucket for shared accounts and properties' }),
            ]),
          ]),
          el('div', { class: 'grid-2' }, [
            el('label', { class: 'flex-row', style: { gap: '0.5rem', fontSize: '0.86rem', cursor: 'pointer', alignSelf: 'center' } }, [
              el('input', {
                type: 'checkbox',
                checked: setupDraft.pinEnabled,
                onChange: (e) => {
                  setupDraft.pinEnabled = e.target.checked;
                  renderSetupStep();
                },
              }),
              el('span', { text: 'Enable local PIN lock screen' }),
            ]),
            setupDraft.pinEnabled
              ? el('div', { class: 'field' }, [
                  el('label', { class: 'field-label', for: 'setup-pin', text: 'Choose PIN (4+ digits)' }),
                  el('input', {
                    id: 'setup-pin',
                    class: 'input',
                    type: 'password',
                    inputmode: 'numeric',
                    maxlength: '8',
                    value: setupDraft.pin,
                    placeholder: 'e.g. 1234',
                    onInput: (e) => {
                      setupDraft.pin = e.target.value;
                    },
                  }),
                ])
              : null,
          ]),
        ])
      );
      return;
    }

    if (setupDraft.step === 2) {
      const numField = (label, key, step = '1') =>
        el('div', { class: 'field' }, [
          el('label', { class: 'field-label', for: `setup-${key}`, text: label }),
          el('input', {
            id: `setup-${key}`,
            class: 'input num',
            type: 'number',
            step,
            value: String(setupDraft[key]),
            onInput: (e) => {
              setupDraft[key] = toNumber(e.target.value, setupDraft[key]);
            },
          }),
        ]);

      body.appendChild(
        el('div', { class: 'stack-md' }, [
          el('label', { class: 'flex-row', style: { gap: '0.5rem', fontSize: '0.9rem', cursor: 'pointer', fontWeight: '600' } }, [
            el('input', {
              type: 'checkbox',
              checked: setupDraft.retirementEnabled,
              onChange: (e) => {
                setupDraft.retirementEnabled = e.target.checked;
                renderSetupStep();
              },
            }),
            el('span', { text: 'Include Retirement Planner module' }),
          ]),
          setupDraft.retirementEnabled
            ? el('div', { class: 'stack-md' }, [
                el('p', {
                  class: 'secondary',
                  style: { fontSize: '0.86rem' },
                  text: 'Set your target retirement year and baseline planning assumptions. You can adjust these interactively anytime in the Retirement tab.',
                }),
                el('div', { class: 'grid-2' }, [
                  numField('Target Retirement Year', 'targetYear', '1'),
                  numField(`Target Annual Income (${setupDraft.currency})`, 'targetAnnualIncome', '1000'),
                  numField('Expected Annual Growth (%)', 'growthRate', '0.1'),
                  numField('Expected Inflation (%)', 'inflationRate', '0.1'),
                  numField('Safe Withdrawal Rate (%)', 'safeWithdrawalRate', '0.1'),
                ]),
              ])
            : el('p', {
                class: 'secondary',
                style: { fontSize: '0.86rem', fontStyle: 'italic' },
                text: 'No retirement target? Skip this module — the Retirement tab and retirement teaser will stay hidden unless you enable it later.',
              }),
        ])
      );
      return;
    }

    if (setupDraft.step === 3) {
      const owners = getDraftOwners();
      body.appendChild(
        el('div', { class: 'stack-sm' }, [
          el('div', { class: 'flex-between', style: { flexWrap: 'wrap', gap: '0.5rem' } }, [
            el('p', {
              class: 'secondary',
              style: { fontSize: '0.84rem' },
              text: 'Add your pensions, ISAs/savings, investments, or cash accounts. Leave balances at 0 if you want to fill them in later.',
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-secondary btn-sm',
              text: '+ Add Account',
              onClick: () => {
                setupDraft.accounts.push({ name: '', provider: '', ownerIdx: 0, category: 'pension', balance: 0 });
                renderSetupStep();
              },
            }),
          ]),
          ...setupDraft.accounts.map((acc, idx) =>
            el('div', { class: 'setup-account-row' }, [
              el('input', {
                class: 'input',
                type: 'text',
                value: acc.name,
                'aria-label': `Account ${idx + 1} name`,
                placeholder: 'Account name (e.g. Pension)',
                onInput: (e) => {
                  acc.name = e.target.value;
                },
              }),
              el(
                'select',
                {
                  class: 'select',
                  'aria-label': `Account ${idx + 1} category`,
                  onChange: (e) => {
                    acc.category = e.target.value;
                  },
                },
                [
                  ['pension', 'Pension'],
                  ['isa', 'ISA / Tax-Free'],
                  ['gia', 'Investment (GIA)'],
                  ['cash', 'Cash Savings'],
                ].map(([val, label]) => {
                  const opt = el('option', { value: val, text: label });
                  if (acc.category === val) opt.selected = true;
                  return opt;
                })
              ),
              el(
                'select',
                {
                  class: 'select',
                  'aria-label': `Account ${idx + 1} owner`,
                  onChange: (e) => {
                    acc.ownerIdx = Number(e.target.value);
                  },
                },
                owners.map((o, oIdx) => {
                  const opt = el('option', { value: String(oIdx), text: o.name });
                  if (acc.ownerIdx === oIdx) opt.selected = true;
                  return opt;
                })
              ),
              el('input', {
                class: 'input num',
                type: 'number',
                min: '0',
                step: '100',
                value: String(acc.balance),
                'aria-label': `Account ${idx + 1} starting balance`,
                placeholder: 'Balance',
                onInput: (e) => {
                  acc.balance = Math.max(0, toNumber(e.target.value, 0));
                },
              }),
              el('button', {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                text: '×',
                title: 'Remove account',
                'aria-label': `Remove account ${idx + 1}`,
                onClick: () => {
                  setupDraft.accounts.splice(idx, 1);
                  renderSetupStep();
                },
              }),
            ])
          ),
        ])
      );
      return;
    }

    if (setupDraft.step === 4) {
      const owners = getDraftOwners();
      body.appendChild(
        el('div', { class: 'stack-sm' }, [
          el('label', { class: 'flex-row', style: { gap: '0.5rem', fontSize: '0.9rem', cursor: 'pointer', fontWeight: '600' } }, [
            el('input', {
              type: 'checkbox',
              checked: setupDraft.propertiesEnabled,
              onChange: (e) => {
                setupDraft.propertiesEnabled = e.target.checked;
                renderSetupStep();
              },
            }),
            el('span', { text: 'Include Properties & Mortgages module (optional)' }),
          ]),
          setupDraft.propertiesEnabled
            ? el('div', { class: 'stack-sm' }, [
                el('div', { class: 'flex-between', style: { flexWrap: 'wrap', gap: '0.5rem' } }, [
                  el('p', {
                    class: 'secondary',
                    style: { fontSize: '0.84rem' },
                    text: 'Optional: add properties and mortgages now, or leave empty and add them anytime under the Properties tab.',
                  }),
                  el('button', {
                    type: 'button',
                    class: 'btn btn-secondary btn-sm',
                    text: '+ Add Property',
                    onClick: () => {
                      setupDraft.properties.push({
                        name: 'Primary Residence',
                        ownerIdx: Math.max(0, owners.length - 1),
                        marketValue: 0,
                        mortgageBalance: 0,
                      });
                      renderSetupStep();
                    },
                  }),
                ]),
                setupDraft.properties.length === 0
                  ? el('p', { class: 'secondary', style: { fontSize: '0.84rem', fontStyle: 'italic' }, text: 'No properties added yet — click "+ Add Property" or finish setup.' })
                  : null,
                ...setupDraft.properties.map((prop, idx) =>
                  el('div', { class: 'setup-prop-row' }, [
                    el('input', {
                      class: 'input',
                      type: 'text',
                      value: prop.name,
                      'aria-label': `Property ${idx + 1} name`,
                      placeholder: 'Property name',
                      onInput: (e) => {
                        prop.name = e.target.value;
                      },
                    }),
                    el(
                      'select',
                      {
                        class: 'select',
                        'aria-label': `Property ${idx + 1} owner`,
                        onChange: (e) => {
                          prop.ownerIdx = Number(e.target.value);
                        },
                      },
                      owners.map((o, oIdx) => {
                        const opt = el('option', { value: String(oIdx), text: o.name });
                        if (prop.ownerIdx === oIdx) opt.selected = true;
                        return opt;
                      })
                    ),
                    el('input', {
                      class: 'input num',
                      type: 'number',
                      min: '0',
                      step: '1000',
                      value: String(prop.marketValue),
                      'aria-label': `Property ${idx + 1} market value`,
                      placeholder: 'Value',
                      onInput: (e) => {
                        prop.marketValue = Math.max(0, toNumber(e.target.value, 0));
                      },
                    }),
                    el('input', {
                      class: 'input num',
                      type: 'number',
                      min: '0',
                      step: '1000',
                      value: String(prop.mortgageBalance),
                      'aria-label': `Property ${idx + 1} mortgage balance`,
                      placeholder: 'Mortgage',
                      onInput: (e) => {
                        prop.mortgageBalance = Math.max(0, toNumber(e.target.value, 0));
                      },
                    }),
                    el('button', {
                      type: 'button',
                      class: 'btn btn-ghost btn-sm',
                      text: '×',
                      title: 'Remove property',
                      'aria-label': `Remove property ${idx + 1}`,
                      onClick: () => {
                        setupDraft.properties.splice(idx, 1);
                        renderSetupStep();
                      },
                    }),
                  ])
                ),
              ])
            : el('p', {
                class: 'secondary',
                style: { fontSize: '0.86rem', fontStyle: 'italic' },
                text: 'Properties module skipped — the Properties tab will stay hidden unless you enable it later.',
              }),
          el('label', {
            class: 'flex-row',
            style: { gap: '0.5rem', fontSize: '0.9rem', cursor: 'pointer', fontWeight: '600', marginTop: '0.5rem' },
          }, [
            el('input', {
              type: 'checkbox',
              checked: setupDraft.debtsEnabled,
              onChange: (e) => {
                setupDraft.debtsEnabled = e.target.checked;
                renderSetupStep();
              },
            }),
            el('span', { text: 'Include Debts & Debt Strategy module (optional)' }),
          ]),
          !setupDraft.debtsEnabled
            ? el('p', {
                class: 'secondary',
                style: { fontSize: '0.86rem', fontStyle: 'italic' },
                text: 'Debts module skipped — the Debts tab will stay hidden unless you enable it later in Settings.',
              })
            : null,
        ])
      );
    }
  }

  function openSetupWizard() {
    const overlay = document.getElementById('setup-overlay');
    const lockOverlay = document.getElementById('lock-overlay');
    if (!overlay) return;
    if (lockOverlay) lockOverlay.hidden = true;
    setupDraft.step = 1;
    overlay.hidden = false;
    document.body.classList.add('is-locked');
    syncOverlayInertState();
    renderSetupStep();
    const titleEl = document.getElementById('setup-title');
    if (titleEl) setTimeout(() => titleEl.focus(), 40);
  }

  async function loadDemoHousehold() {
    const nowIso = new Date().toISOString();
    state.data = {
      version: 1,
      lastModified: nowIso,
      household: {
        name: 'Alex & Jordan',
        currency: 'GBP',
        members: [
          { id: 'member_1', name: 'Alex' },
          { id: 'member_2', name: 'Jordan' },
          { id: 'joint', name: 'Joint' },
        ],
      },
      settings: {
        setupComplete: true,
        pinEnabled: false,
        pinHash: '',
        theme: state.data?.settings?.theme || 'light',
        privacyBlurDefault: false,
      },
      accounts: [
        { id: 'demo-p1', name: 'Workplace Pension', provider: 'Demo Pension', owner: 'member_1', category: 'pension', valuationMode: 'balance', balance: 145000, shares: 0, sharePrice: 0, priceUnit: 'GBP', notes: '', archived: false, updatedAt: nowIso },
        { id: 'demo-i1', name: 'Stocks & Shares ISA', provider: 'Demo ISA', owner: 'member_1', category: 'isa', valuationMode: 'balance', balance: 42000, shares: 0, sharePrice: 0, priceUnit: 'GBP', notes: '', archived: false, updatedAt: nowIso },
        { id: 'demo-p2', name: 'Workplace Pension', provider: 'Demo Pension', owner: 'member_2', category: 'pension', valuationMode: 'balance', balance: 112000, shares: 0, sharePrice: 0, priceUnit: 'GBP', notes: '', archived: false, updatedAt: nowIso },
        { id: 'demo-i2', name: 'Stocks & Shares ISA', provider: 'Demo ISA', owner: 'member_2', category: 'isa', valuationMode: 'balance', balance: 36000, shares: 0, sharePrice: 0, priceUnit: 'GBP', notes: '', archived: false, updatedAt: nowIso },
        { id: 'demo-c1', name: 'Emergency Fund', provider: 'Demo Bank', owner: 'joint', category: 'cash', valuationMode: 'balance', balance: 25000, shares: 0, sharePrice: 0, priceUnit: 'GBP', notes: '', archived: false, updatedAt: nowIso },
      ],
      properties: [
        { id: 'demo-prop-1', name: 'Primary Residence', owner: 'joint', marketValue: 450000, mortgageBalance: 180000, interestRate: 4.2, notes: '', archived: false, updatedAt: nowIso },
      ],
      planner: {
        targetYear: 2040,
        growthRate: 6.0,
        inflationRate: 2.5,
        annualPensionContribution: 25000,
        annualIsaContribution: 15000,
        annualGiaContribution: 0,
        safeWithdrawalRate: 4.0,
        targetAnnualIncome: 45000,
        adjustForInflation: true,
        scope: 'pensions',
      },
      debts: [],
      snapshots: [],
    };
    document.getElementById('setup-overlay').hidden = true;
    state.unlocked = true;
    syncBrandAndChrome();
    updateLockUI();
    scheduleSave({ immediate: true, forceBackup: true });
    renderActiveView();
    showToast('Loaded sample demo household');
  }

  async function finishSetupWizard() {
    const nowIso = new Date().toISOString();
    const owners = getDraftOwners();
    const pinTrim = setupDraft.pin.trim();
    const pinEnabled = setupDraft.pinEnabled && pinTrim.length >= 4;

    state.data.household = {
      name: setupDraft.householdName.trim() || 'My Household',
      currency: setupDraft.currency || 'GBP',
      members: owners,
    };
    state.data.settings = {
      ...(state.data.settings || {}),
      setupComplete: true,
      retirementEnabled: setupDraft.retirementEnabled,
      propertiesEnabled: setupDraft.propertiesEnabled,
      debtsEnabled: setupDraft.debtsEnabled,
      pinEnabled,
      pinHash: pinEnabled ? await sha256Hex(pinTrim) : '',
    };
    state.data.planner = {
      ...(state.data.planner || {}),
      targetYear: Math.round(setupDraft.targetYear) || 2040,
      targetAnnualIncome: Math.max(0, toNumber(setupDraft.targetAnnualIncome, 45000)),
      growthRate: toNumber(setupDraft.growthRate, 6.0),
      inflationRate: toNumber(setupDraft.inflationRate, 2.5),
      safeWithdrawalRate: toNumber(setupDraft.safeWithdrawalRate, 4.0),
    };
    state.data.accounts = setupDraft.accounts
      .filter((a) => a.name.trim())
      .map((a, idx) => ({
        id: `acc-${Date.now().toString(36)}-${idx}`,
        name: a.name.trim(),
        provider: (a.provider || '').trim(),
        owner: owners[a.ownerIdx]?.id || owners[0]?.id || 'joint',
        category: a.category || 'pension',
        valuationMode: 'balance',
        balance: Math.max(0, toNumber(a.balance, 0)),
        shares: 0,
        sharePrice: 0,
        priceUnit: state.data.household.currency,
        notes: '',
        archived: false,
        updatedAt: nowIso,
      }));
    state.data.properties = setupDraft.propertiesEnabled
      ? setupDraft.properties
          .filter((p) => p.name.trim())
          .map((p, idx) => ({
            id: `prop-${Date.now().toString(36)}-${idx}`,
            name: p.name.trim(),
            owner: owners[p.ownerIdx]?.id || 'joint',
            marketValue: Math.max(0, toNumber(p.marketValue, 0)),
            mortgageBalance: Math.max(0, toNumber(p.mortgageBalance, 0)),
            interestRate: null,
            notes: '',
            archived: false,
            updatedAt: nowIso,
          }))
      : [];

    document.getElementById('setup-overlay').hidden = true;
    state.unlocked = true;
    syncBrandAndChrome();
    updateLockUI();
    scheduleSave({ immediate: true, forceBackup: true });
    renderActiveView();
    showToast(`Welcome to ${state.data.household.name}'s dashboard!`);
  }

  // Setup Wizard events
  document.getElementById('btn-setup-demo')?.addEventListener('click', () => void loadDemoHousehold());
  document.getElementById('btn-setup-back')?.addEventListener('click', () => {
    if (setupDraft.step > 1) {
      setupDraft.step -= 1;
      renderSetupStep();
    }
  });
  document.getElementById('btn-setup-next')?.addEventListener('click', () => {
    if (setupDraft.step < 4) {
      setupDraft.step += 1;
      renderSetupStep();
    }
  });
  document.getElementById('btn-setup-finish')?.addEventListener('click', () => void finishSetupWizard());
  document.querySelectorAll('[data-setup-step-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setupDraft.step = Number(btn.dataset.setupStepBtn);
      renderSetupStep();
    });
  });

  // Expose helper for init()
  window.__openSetupWizard = openSetupWizard;

  // Navigation tabs (click + WAI-ARIA keyboard navigation: ArrowLeft/ArrowRight/Home/End)
  const navTabs = Array.from(document.querySelectorAll('.nav-tab'));
  navTabs.forEach((tab) => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
    tab.addEventListener('keydown', (e) => {
      const visibleTabs = navTabs.filter((t) => !t.hidden);
      const currentIdx = visibleTabs.indexOf(tab);
      if (currentIdx === -1) return;
      let nextIdx = null;
      if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % visibleTabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + visibleTabs.length) % visibleTabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = visibleTabs.length - 1;
      if (nextIdx !== null) {
        e.preventDefault();
        const nextTab = visibleTabs[nextIdx];
        switchView(nextTab.dataset.view);
        nextTab.focus();
      }
    });
  });

  // Header actions
  document.getElementById('btn-record-snapshot').addEventListener('click', () => actions.openSnapshotModal());
  document.getElementById('btn-settings').addEventListener('click', () => actions.openSettings());

  const collapseBtn = document.getElementById('btn-sidebar-collapse');
  const shellEl = document.getElementById('app-shell');
  if (collapseBtn && shellEl) {
    try {
      if (localStorage.getItem('wealthSidebarCollapsed') === '1') {
        shellEl.classList.add('sidebar-collapsed');
        collapseBtn.setAttribute('aria-label', 'Expand sidebar');
        collapseBtn.title = 'Expand sidebar';
      }
    } catch {
      // Ignore storage access errors
    }
    collapseBtn.addEventListener('click', () => {
      const isCollapsed = shellEl.classList.toggle('sidebar-collapsed');
      collapseBtn.setAttribute('aria-label', isCollapsed ? 'Expand sidebar' : 'Collapse sidebar');
      collapseBtn.title = isCollapsed ? 'Expand sidebar' : 'Collapse sidebar';
      try {
        localStorage.setItem('wealthSidebarCollapsed', isCollapsed ? '1' : '0');
      } catch {
        // Ignore storage access errors
      }
    });
  }

  document.getElementById('btn-privacy-toggle').addEventListener('click', () => {
    applyPrivacyBlur(!state.privacyBlur);
  });

  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    if (state.data) {
      state.data.settings = { ...(state.data.settings || {}), theme: next };
      scheduleSave({ immediate: true });
    }
    renderActiveView();
  });

  document.getElementById('btn-lock').addEventListener('click', () => {
    state.unlocked = false;
    updateLockUI();
  });

  // PIN unlock form
  document.getElementById('pin-unlock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('pin-unlock-input');
    const errorEl = document.getElementById('pin-unlock-error');
    const card = document.getElementById('lock-card');

    const candidateHash = await sha256Hex(input.value);
    const expectedHash = state.data?.settings?.pinHash || (await sha256Hex('1234'));

    if (candidateHash === expectedHash) {
      errorEl.hidden = true;
      state.unlocked = true;
      input.value = '';
      updateLockUI();
      renderActiveView();
    } else {
      errorEl.hidden = false;
      input.value = '';
      card.classList.remove('shake');
      void card.offsetWidth;
      card.classList.add('shake');
      input.focus();
    }
  });

  // Close buttons for dialogs
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeDialog);
      if (target) target.close();
    });
  });

  // Account modal form
  document.getElementById('acc-mode').addEventListener('change', syncAccountModeFields);
  document.getElementById('form-account').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('acc-id').value;
    const nowIso = new Date().toISOString();
    const payload = {
      name: document.getElementById('acc-name').value.trim(),
      provider: document.getElementById('acc-provider').value.trim(),
      owner: document.getElementById('acc-owner').value,
      category: document.getElementById('acc-category').value,
      valuationMode: document.getElementById('acc-mode').value,
      balance: Math.max(0, toNumber(document.getElementById('acc-balance').value, 0)),
      shares: Math.max(0, toNumber(document.getElementById('acc-shares').value, 0)),
      sharePrice: Math.max(0, toNumber(document.getElementById('acc-share-price').value, 0)),
      priceUnit: document.getElementById('acc-price-unit').value,
      notes: document.getElementById('acc-notes').value.trim(),
      updatedAt: nowIso,
    };

    if (!payload.name) return;

    if (id) {
      const existing = (state.data.accounts || []).find((a) => a.id === id);
      if (existing) Object.assign(existing, payload);
    } else {
      state.data.accounts = state.data.accounts || [];
      state.data.accounts.push({
        id: `acc-${Date.now().toString(36)}`,
        archived: false,
        ...payload,
      });
    }

    document.getElementById('dialog-account').close();
    scheduleSave({ immediate: true });
    renderActiveView();
    showToast(id ? `Updated ${payload.name}` : `Added ${payload.name}`);
  });

  // Property modal form
  document.getElementById('form-property').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('prop-id').value;
    const nowIso = new Date().toISOString();
    const rawRate = document.getElementById('prop-rate').value.trim();
    const payload = {
      name: document.getElementById('prop-name').value.trim(),
      owner: document.getElementById('prop-owner').value,
      marketValue: Math.max(0, toNumber(document.getElementById('prop-value').value, 0)),
      mortgageBalance: Math.max(0, toNumber(document.getElementById('prop-mortgage').value, 0)),
      interestRate: rawRate === '' ? null : Math.max(0, toNumber(rawRate, 0)),
      notes: document.getElementById('prop-notes').value.trim(),
      updatedAt: nowIso,
    };

    if (!payload.name) return;

    if (id) {
      const existing = (state.data.properties || []).find((p) => p.id === id);
      if (existing) Object.assign(existing, payload);
    } else {
      state.data.properties = state.data.properties || [];
      state.data.properties.push({
        id: `prop-${Date.now().toString(36)}`,
        archived: false,
        ...payload,
      });
    }

    document.getElementById('dialog-property').close();
    scheduleSave({ immediate: true });
    renderActiveView();
    showToast(id ? `Updated ${payload.name}` : `Added ${payload.name}`);
  });

  // Debt modal form & live interest preview
  document.getElementById('debt-balance').addEventListener('input', syncDebtModalPreview);
  document.getElementById('debt-apr').addEventListener('input', syncDebtModalPreview);
  document.getElementById('form-debt').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('debt-id').value;
    const nowIso = new Date().toISOString();
    const rawLimit = document.getElementById('debt-limit').value.trim();
    const rawPayment = document.getElementById('debt-monthly-payment').value.trim();
    const payload = {
      name: document.getElementById('debt-name').value.trim(),
      provider: document.getElementById('debt-provider').value.trim(),
      owner: document.getElementById('debt-owner').value,
      debtType: document.getElementById('debt-type').value,
      balance: Math.max(0, toNumber(document.getElementById('debt-balance').value, 0)),
      apr: Math.max(0, toNumber(document.getElementById('debt-apr').value, 0)),
      creditLimit: rawLimit === '' ? null : Math.max(0, toNumber(rawLimit, 0)),
      monthlyPayment: rawPayment === '' ? null : Math.max(0, toNumber(rawPayment, 0)),
      promoEndDate: document.getElementById('debt-promo-end').value || '',
      notes: document.getElementById('debt-notes').value.trim(),
      updatedAt: nowIso,
    };

    if (!payload.name) return;

    if (id) {
      const existing = (state.data.debts || []).find((d) => d.id === id);
      if (existing) Object.assign(existing, payload);
    } else {
      state.data.debts = state.data.debts || [];
      state.data.debts.push({
        id: `debt-${Date.now().toString(36)}`,
        archived: false,
        ...payload,
      });
    }

    document.getElementById('dialog-debt').close();
    scheduleSave({ immediate: true });
    renderActiveView();
    showToast(id ? `Updated ${payload.name}` : `Added ${payload.name}`);
  });

  // Snapshot modal form
  document.getElementById('form-snapshot').addEventListener('submit', (e) => {
    e.preventDefault();
    const dateStr = document.getElementById('snap-date').value;
    const noteStr = document.getElementById('snap-note').value.trim();
    if (!dateStr) return;

    saveSnapshotEntry(dateStr, noteStr);
    document.getElementById('dialog-snapshot').close();
    scheduleSave({ immediate: true, forceBackup: true });
    renderActiveView();
    showToast(`Snapshot saved for ${dateStr}`);
  });

  // Keyboard shortcut 'P' for Privacy Blur when unlocked & not typing in an input
  document.addEventListener('keydown', (e) => {
    if (!state.unlocked && state.data?.settings?.pinEnabled !== false) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key.toLowerCase() === 'p') {
      applyPrivacyBlur(!state.privacyBlur);
    }
  });

  // Responsive SVG re-render on window resize
  window.addEventListener('resize', () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (
        state.activeView === 'overview' ||
        state.activeView === 'debts' ||
        state.activeView === 'planner' ||
        state.activeView === 'history'
      ) {
        renderActiveView();
      }
    }, 180);
  });
}

async function init() {
  wireEvents();

  try {
    const { data, source } = await loadWealthData();
    state.data = data;
    setSaveStatus(source === 'server' ? 'saved' : 'error', source === 'server' ? 'Saved locally' : 'Offline fallback');
  } catch (err) {
    console.error('Failed to load initial wealth data:', err);
    setSaveStatus('error', 'Load error');
    return;
  }

  try {
    state.health = await fetchHealth();
  } catch {
    // Optional
  }

  const preferredDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const theme = state.data.settings?.theme || (preferredDark ? 'dark' : 'light');
  applyTheme(theme);
  applyPrivacyBlur(Boolean(state.data.settings?.privacyBlurDefault));
  syncBrandAndChrome();

  if (state.data.settings?.setupComplete === false && typeof window.__openSetupWizard === 'function') {
    state.unlocked = false;
    window.__openSetupWizard();
    return;
  }

  if (state.data.settings?.pinEnabled === false) {
    state.unlocked = true;
  }
  updateLockUI();
  renderActiveView();
}

void init();
