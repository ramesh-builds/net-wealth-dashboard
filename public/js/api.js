/**
 * Local JSON persistence API client with offline localStorage emergency fallback.
 */

const FALLBACK_STORAGE_KEY = 'kr_wealth_dashboard_fallback_v1';

export async function fetchHealth() {
  const res = await fetch('/api/health', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return res.json();
}

export async function loadWealthData() {
  try {
    const res = await fetch('/api/data', { cache: 'no-store' });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    const data = await res.json();
    try {
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota issues
    }
    return { data, source: 'server' };
  } catch (err) {
    const cached = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (cached) {
      return { data: JSON.parse(cached), source: 'fallback', error: err.message };
    }
    throw err;
  }
}

export async function saveWealthData(data, { forceBackup = false } = {}) {
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore
  }

  const endpoint = forceBackup ? '/api/data?backup=force' : '/api/data';
  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    cache: 'no-store',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Save failed (${res.status})`);
  }

  const saved = await res.json();
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Ignore
  }
  return saved;
}

export async function fetchBackups() {
  const res = await fetch('/api/backups', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to fetch backups (${res.status})`);
  return res.json();
}
