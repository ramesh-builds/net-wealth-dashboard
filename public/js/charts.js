/**
 * Bespoke, theme-aware interactive SVG chart renderers (zero external dependencies).
 */

import {
  CATEGORY_META,
  OWNER_META,
  formatCompactGBP,
  formatGBP,
  formatPercent,
  getDebtMetrics,
} from './calculations.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}, textContent = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val !== undefined && val !== null) {
      el.setAttribute(key, String(val));
    }
  }
  if (textContent !== null) {
    el.textContent = textContent;
  }
  return el;
}

function divEl(className, text = null) {
  const el = document.createElement('div');
  if (className) el.className = className;
  if (text !== null) el.textContent = text;
  return el;
}

function positionTooltip(tooltip, container, xPx, yPx) {
  const rect = container.getBoundingClientRect();
  const tw = tooltip.offsetWidth || 190;
  const th = tooltip.offsetHeight || 80;
  const left = Math.min(Math.max(8, xPx + 14), Math.max(8, rect.width - tw - 8));
  const top = Math.min(Math.max(8, yPx - th / 2), Math.max(8, rect.height - th - 8));
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

/**
 * 1. Asset Allocation Donut Chart
 */
export function renderAllocationDonut(container, slices, totalNetWorth) {
  container.replaceChildren();

  if (!slices || slices.length === 0 || totalNetWorth <= 0) {
    const empty = divEl(
      'chart-empty',
      'Enter account or property values to view your household asset allocation.'
    );
    container.appendChild(empty);
    return;
  }

  const layout = divEl('donut-layout');
  const svgWrap = divEl();
  svgWrap.style.position = 'relative';
  svgWrap.style.width = '200px';
  svgWrap.style.height = '200px';

  const size = 200;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 76;
  const circumference = 2 * Math.PI * radius;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${size} ${size}`,
    width: size,
    height: size,
    role: 'img',
    'aria-label': 'Household asset allocation chart',
  });

  // Track ring
  svg.appendChild(
    svgEl('circle', {
      cx,
      cy,
      r: radius,
      fill: 'none',
      stroke: 'var(--bg-recessed)',
      'stroke-width': 22,
    })
  );

  let offset = 0;
  const gapPx = slices.length > 1 ? 2.5 : 0;
  const segmentEls = new Map();

  slices.forEach((slice) => {
    const arcLen = Math.max(2, (slice.pct / 100) * circumference - gapPx);
    const seg = svgEl('circle', {
      cx,
      cy,
      r: radius,
      fill: 'none',
      stroke: slice.colorVar,
      'stroke-width': 22,
      'stroke-dasharray': `${arcLen} ${circumference}`,
      'stroke-dashoffset': -offset,
      transform: `rotate(-90 ${cx} ${cy})`,
      style: 'transition: stroke-width 0.16s ease, opacity 0.16s ease; cursor: pointer;',
    });
    offset += (slice.pct / 100) * circumference;
    segmentEls.set(slice.id, seg);
    svg.appendChild(seg);
  });

  // Center readout
  const centerLabel = svgEl(
    'text',
    {
      x: cx,
      y: cy - 8,
      'text-anchor': 'middle',
      fill: 'var(--ink-muted)',
      'font-size': '10.5',
      'font-weight': '700',
      'letter-spacing': '0.08em',
    },
    'NET WORTH'
  );
  const centerValue = svgEl(
    'text',
    {
      x: cx,
      y: cy + 16,
      'text-anchor': 'middle',
      fill: 'var(--ink-primary)',
      'font-size': '17',
      'font-weight': '600',
      'font-family': 'var(--font-serif)',
      class: 'money-val',
    },
    formatCompactGBP(totalNetWorth)
  );
  svg.appendChild(centerLabel);
  svg.appendChild(centerValue);
  svgWrap.appendChild(svg);

  // Legend
  const legend = divEl('donut-legend');
  const highlightSlice = (activeId) => {
    slices.forEach((s) => {
      const seg = segmentEls.get(s.id);
      if (!seg) return;
      if (!activeId) {
        seg.setAttribute('stroke-width', '22');
        seg.style.opacity = '1';
      } else if (s.id === activeId) {
        seg.setAttribute('stroke-width', '26');
        seg.style.opacity = '1';
      } else {
        seg.setAttribute('stroke-width', '20');
        seg.style.opacity = '0.38';
      }
    });
    if (activeId) {
      const match = slices.find((s) => s.id === activeId);
      if (match) {
        centerLabel.textContent = match.shortLabel.toUpperCase();
        centerValue.textContent = formatCompactGBP(match.value);
      }
    } else {
      centerLabel.textContent = 'NET WORTH';
      centerValue.textContent = formatCompactGBP(totalNetWorth);
    }
  };

  slices.forEach((slice) => {
    const row = divEl('legend-item');
    const left = divEl('flex-row');
    const dot = divEl('legend-dot');
    dot.style.background = slice.colorVar;
    const name = document.createElement('span');
    name.textContent = slice.label;
    name.style.fontWeight = '600';
    left.appendChild(dot);
    left.appendChild(name);

    const right = divEl('flex-row');
    const valSpan = document.createElement('span');
    valSpan.className = 'money-val num';
    valSpan.style.fontWeight = '600';
    valSpan.textContent = formatGBP(slice.value);

    const pctSpan = document.createElement('span');
    pctSpan.className = 'muted num';
    pctSpan.style.fontSize = '0.78rem';
    pctSpan.style.minWidth = '42px';
    pctSpan.style.textAlign = 'right';
    pctSpan.textContent = formatPercent(slice.pct, { decimals: 1 });

    right.appendChild(valSpan);
    right.appendChild(pctSpan);

    row.appendChild(left);
    row.appendChild(right);

    row.addEventListener('mouseenter', () => highlightSlice(slice.id));
    row.addEventListener('mouseleave', () => highlightSlice(null));
    const seg = segmentEls.get(slice.id);
    if (seg) {
      seg.addEventListener('mouseenter', () => highlightSlice(slice.id));
      seg.addEventListener('mouseleave', () => highlightSlice(null));
    }

    legend.appendChild(row);
  });

  layout.appendChild(svgWrap);
  layout.appendChild(legend);
  container.appendChild(layout);
}

/**
 * 2. Interactive Retirement Projection Chart
 */
export function renderProjectionChart(container, projectionResult, { height = 310 } = {}) {
  container.replaceChildren();
  const series = projectionResult?.series || [];

  if (series.length < 2) {
    container.appendChild(divEl('chart-empty', 'Select a target year in the future to view projections.'));
    return;
  }

  const width = Math.max(container.clientWidth || 720, 420);
  const pad = { top: 24, right: 24, bottom: 36, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const requiredPot = projectionResult.requiredPot || 0;
  const maxSeriesVal = Math.max(
    ...series.map((d) => Math.max(d.plannedTotal, d.baseTotal)),
    requiredPot > 0 ? requiredPot * 1.05 : 0,
    10000
  );
  const yMax = niceMax(maxSeriesVal);

  const xForIdx = (idx) => pad.left + (idx / (series.length - 1)) * plotW;
  const yForVal = (val) => pad.top + plotH - (Math.max(0, val) / yMax) * plotH;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    width: '100%',
    height,
    role: 'img',
    'aria-label': 'Retirement and wealth projection chart',
  });

  const defs = svgEl('defs');
  const grad = svgEl('linearGradient', { id: 'projAreaGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
  grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'var(--accent-primary)', 'stop-opacity': '0.25' }));
  grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'var(--accent-primary)', 'stop-opacity': '0.02' }));
  defs.appendChild(grad);

  const bridgeGrad = svgEl('linearGradient', { id: 'projBridgeGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
  bridgeGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'var(--bucket-isa)', 'stop-opacity': '0.2' }));
  bridgeGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'var(--bucket-isa)', 'stop-opacity': '0.02' }));
  defs.appendChild(bridgeGrad);
  svg.appendChild(defs);

  // Horizontal grid lines
  const ticks = 4;
  for (let i = 0; i <= ticks; i += 1) {
    const val = (yMax / ticks) * i;
    const y = yForVal(val);
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        x2: width - pad.right,
        y1: y,
        y2: y,
        stroke: 'var(--border-hairline)',
        'stroke-width': 1,
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: pad.left - 10,
          y: y + 4,
          'text-anchor': 'end',
          fill: 'var(--ink-muted)',
          'font-size': '11',
          class: 'num money-val',
        },
        formatCompactGBP(val)
      )
    );
  }

  // X-axis labels (intelligently thinned)
  const step = series.length > 14 ? 2 : 1;
  series.forEach((d, i) => {
    if (i % step === 0 || i === series.length - 1) {
      svg.appendChild(
        svgEl(
          'text',
          {
            x: xForIdx(i),
            y: height - 10,
            'text-anchor': 'middle',
            fill: 'var(--ink-muted)',
            'font-size': '11',
            class: 'num',
          },
          String(d.year)
        )
      );
    }
  });

  // Target pot milestone line
  if (requiredPot > 0 && requiredPot <= yMax) {
    const ty = yForVal(requiredPot);
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        x2: width - pad.right,
        y1: ty,
        y2: ty,
        stroke: 'var(--accent-brass)',
        'stroke-width': 1.5,
        'stroke-dasharray': '5 5',
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: width - pad.right - 4,
          y: ty - 6,
          'text-anchor': 'end',
          fill: 'var(--accent-brass)',
          'font-size': '10.5',
          'font-weight': '600',
          class: 'money-val',
        },
        `Goal Pot (${formatCompactGBP(requiredPot)})`
      )
    );
  }

  // Planned area + line
  const plannedPoints = series.map((d, i) => `${xForIdx(i)},${yForVal(d.plannedTotal)}`);
  const plannedAreaPath = `M ${xForIdx(0)},${yForVal(0)} L ${plannedPoints.join(' L ')} L ${xForIdx(series.length - 1)},${yForVal(0)} Z`;
  svg.appendChild(svgEl('path', { d: plannedAreaPath, fill: 'url(#projAreaGrad)' }));

  // Optional pension-only sub-line when scope is investable
  if (projectionResult.scope === 'investable') {
    const penPts = series.map((d, i) => `${xForIdx(i)},${yForVal(d.plannedPension)}`).join(' ');
    svg.appendChild(
      svgEl('polyline', {
        points: penPts,
        fill: 'none',
        stroke: 'var(--bucket-pension)',
        'stroke-width': 2,
        'stroke-dasharray': '3 3',
      })
    );
  }

  // Base trajectory (no new contributions)
  const basePts = series.map((d, i) => `${xForIdx(i)},${yForVal(d.baseTotal)}`).join(' ');
  svg.appendChild(
    svgEl('polyline', {
      points: basePts,
      fill: 'none',
      stroke: 'var(--ink-muted)',
      'stroke-width': 2.2,
      'stroke-dasharray': '6 4',
    })
  );

  // Planned trajectory line
  svg.appendChild(
    svgEl('polyline', {
      points: plannedPoints.join(' '),
      fill: 'none',
      stroke: 'var(--accent-primary)',
      'stroke-width': 3,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    })
  );

  // End dots
  const last = series[series.length - 1];
  const lastX = xForIdx(series.length - 1);
  svg.appendChild(
    svgEl('circle', {
      cx: lastX,
      cy: yForVal(last.plannedTotal),
      r: 4.5,
      fill: 'var(--accent-primary)',
      stroke: 'var(--bg-elevated)',
      'stroke-width': 2,
    })
  );
  svg.appendChild(
    svgEl('circle', {
      cx: lastX,
      cy: yForVal(last.baseTotal),
      r: 4,
      fill: 'var(--ink-muted)',
      stroke: 'var(--bg-elevated)',
      'stroke-width': 2,
    })
  );

  // Hover crosshair elements
  const crosshair = svgEl('line', {
    x1: 0,
    x2: 0,
    y1: pad.top,
    y2: pad.top + plotH,
    stroke: 'var(--border-strong)',
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
    style: 'opacity: 0;',
  });
  const hoverPlannedDot = svgEl('circle', {
    r: 5.5,
    fill: 'var(--accent-primary)',
    stroke: 'var(--bg-elevated)',
    'stroke-width': 2,
    style: 'opacity: 0;',
  });
  const hoverBaseDot = svgEl('circle', {
    r: 4.5,
    fill: 'var(--ink-muted)',
    stroke: 'var(--bg-elevated)',
    'stroke-width': 2,
    style: 'opacity: 0;',
  });

  svg.appendChild(crosshair);
  svg.appendChild(hoverBaseDot);
  svg.appendChild(hoverPlannedDot);

  // Hit overlay
  const hitRect = svgEl('rect', {
    x: pad.left,
    y: pad.top,
    width: plotW,
    height: plotH,
    fill: 'transparent',
    style: 'cursor: crosshair;',
  });
  svg.appendChild(hitRect);

  const tooltip = divEl('chart-tooltip');
  tooltip.style.opacity = '0';

  const updateHover = (clientX, clientY) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const ratio = Math.min(1, Math.max(0, (svgX - pad.left) / plotW));
    const idx = Math.round(ratio * (series.length - 1));
    const point = series[idx];
    if (!point) return;

    const px = xForIdx(idx);
    const pyPlanned = yForVal(point.plannedTotal);
    const pyBase = yForVal(point.baseTotal);

    crosshair.setAttribute('x1', px);
    crosshair.setAttribute('x2', px);
    crosshair.style.opacity = '1';

    hoverPlannedDot.setAttribute('cx', px);
    hoverPlannedDot.setAttribute('cy', pyPlanned);
    hoverPlannedDot.style.opacity = '1';

    hoverBaseDot.setAttribute('cx', px);
    hoverBaseDot.setAttribute('cy', pyBase);
    hoverBaseDot.style.opacity = '1';

    tooltip.replaceChildren();
    const yr = divEl();
    yr.style.fontWeight = '700';
    yr.style.marginBottom = '4px';
    yr.textContent = `${point.year}${projectionResult.adjustForInflation ? " (Today's £)" : ' (Nominal £)'}`;
    tooltip.appendChild(yr);

    tooltip.appendChild(makeTooltipRow('With Contributions', formatGBP(point.plannedTotal), true));
    tooltip.appendChild(makeTooltipRow('Current Pot Only', formatGBP(point.baseTotal), false));
    if (projectionResult.scope === 'investable') {
      tooltip.appendChild(makeTooltipRow('Pensions', formatGBP(point.plannedPension), false));
      tooltip.appendChild(makeTooltipRow('ISAs + GIAs', formatGBP(point.plannedBridge), false));
    }
    tooltip.appendChild(
      makeTooltipRow('Est. Income/yr', formatGBP(point.estimatedAnnualIncome), true)
    );

    tooltip.style.opacity = '1';
    positionTooltip(tooltip, container, clientX - rect.left, clientY - rect.top);
  };

  hitRect.addEventListener('pointermove', (e) => updateHover(e.clientX, e.clientY));
  hitRect.addEventListener('pointerleave', () => {
    crosshair.style.opacity = '0';
    hoverPlannedDot.style.opacity = '0';
    hoverBaseDot.style.opacity = '0';
    tooltip.style.opacity = '0';
  });

  container.appendChild(svg);
  container.appendChild(tooltip);
}

/**
 * 3. Historical Net Worth Trend / Stacked Breakdown SVG Chart
 */
export function renderHistoryChart(container, snapshots, { mode = 'total', height = 270 } = {}) {
  container.replaceChildren();
  const sorted = [...(snapshots || [])].sort((a, b) => a.date.localeCompare(b.date));

  if (sorted.length === 0) {
    container.appendChild(
      divEl(
        'chart-empty',
        'No snapshots recorded yet. Click "Record Snapshot" when updating your balances to start tracking your Net Worth over time.'
      )
    );
    return;
  }

  const width = Math.max(container.clientWidth || 720, 380);
  const pad = { top: 22, right: 24, bottom: 36, left: 68 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    ...sorted.map((s) =>
      mode === 'stacked'
        ? Math.max(0, s.buckets?.realestate || 0) +
          Math.max(0, s.buckets?.pension || 0) +
          Math.max(0, s.buckets?.isa || 0) +
          Math.max(0, s.buckets?.gia || 0) +
          Math.max(0, s.buckets?.cash || 0)
        : Math.max(0, s.netWorth || 0)
    ),
    10000
  );
  const yMax = niceMax(maxVal);

  const xForIdx = (idx) =>
    sorted.length === 1 ? pad.left + plotW / 2 : pad.left + (idx / (sorted.length - 1)) * plotW;
  const yForVal = (val) => pad.top + plotH - (Math.max(0, val) / yMax) * plotH;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    width: '100%',
    height,
    role: 'img',
    'aria-label': 'Historical net worth chart',
  });

  const defs = svgEl('defs');
  const histGrad = svgEl('linearGradient', { id: 'histAreaGrad', x1: '0', y1: '0', x2: '0', y2: '1' });
  histGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': 'var(--accent-primary)', 'stop-opacity': '0.26' }));
  histGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': 'var(--accent-primary)', 'stop-opacity': '0.02' }));
  defs.appendChild(histGrad);
  svg.appendChild(defs);

  for (let i = 0; i <= 4; i += 1) {
    const val = (yMax / 4) * i;
    const y = yForVal(val);
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        x2: width - pad.right,
        y1: y,
        y2: y,
        stroke: 'var(--border-hairline)',
        'stroke-width': 1,
      })
    );
    svg.appendChild(
      svgEl(
        'text',
        {
          x: pad.left - 10,
          y: y + 4,
          'text-anchor': 'end',
          fill: 'var(--ink-muted)',
          'font-size': '11',
          class: 'num money-val',
        },
        formatCompactGBP(val)
      )
    );
  }

  const labelStep = Math.max(1, Math.ceil(sorted.length / 7));
  sorted.forEach((s, i) => {
    if (i % labelStep === 0 || i === sorted.length - 1) {
      svg.appendChild(
        svgEl(
          'text',
          {
            x: xForIdx(i),
            y: height - 10,
            'text-anchor': 'middle',
            fill: 'var(--ink-muted)',
            'font-size': '11',
            class: 'num',
          },
          s.date.slice(0, 7)
        )
      );
    }
  });

  if (mode === 'stacked' && sorted.length >= 2) {
    const keys = ['realestate', 'pension', 'isa', 'gia', 'cash'];
    const cumulative = sorted.map(() => 0);

    keys.forEach((key) => {
      const lower = [...cumulative];
      const upper = sorted.map((s, idx) => {
        const next = lower[idx] + Math.max(0, s.buckets?.[key] || 0);
        cumulative[idx] = next;
        return next;
      });
      const topPts = upper.map((v, idx) => `${xForIdx(idx)},${yForVal(v)}`);
      const botPts = lower
        .map((v, idx) => `${xForIdx(idx)},${yForVal(v)}`)
        .reverse();
      const dPath = `M ${topPts.join(' L ')} L ${botPts.join(' L ')} Z`;
      svg.appendChild(
        svgEl('path', {
          d: dPath,
          fill: CATEGORY_META[key].colorVar,
          'fill-opacity': '0.78',
          stroke: 'var(--bg-elevated)',
          'stroke-width': 1,
        })
      );
    });
  } else {
    if (sorted.length >= 2) {
      const pts = sorted.map((s, i) => `${xForIdx(i)},${yForVal(s.netWorth)}`);
      const area = `M ${xForIdx(0)},${yForVal(0)} L ${pts.join(' L ')} L ${xForIdx(sorted.length - 1)},${yForVal(0)} Z`;
      svg.appendChild(svgEl('path', { d: area, fill: 'url(#histAreaGrad)' }));
      svg.appendChild(
        svgEl('polyline', {
          points: pts.join(' '),
          fill: 'none',
          stroke: 'var(--accent-primary)',
          'stroke-width': 3,
          'stroke-linejoin': 'round',
        })
      );
    }

    sorted.forEach((s, i) => {
      svg.appendChild(
        svgEl('circle', {
          cx: xForIdx(i),
          cy: yForVal(s.netWorth),
          r: sorted.length === 1 ? 6 : 4,
          fill: 'var(--accent-primary)',
          stroke: 'var(--bg-elevated)',
          'stroke-width': 2,
        })
      );
    });
  }

  const tooltip = divEl('chart-tooltip');
  tooltip.style.opacity = '0';

  const crosshair = svgEl('line', {
    x1: 0,
    x2: 0,
    y1: pad.top,
    y2: pad.top + plotH,
    stroke: 'var(--border-strong)',
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
    style: 'opacity: 0;',
  });
  svg.appendChild(crosshair);

  const hitRect = svgEl('rect', {
    x: pad.left,
    y: pad.top,
    width: plotW,
    height: plotH,
    fill: 'transparent',
    style: 'cursor: crosshair;',
  });
  svg.appendChild(hitRect);

  hitRect.addEventListener('pointermove', (e) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const idx =
      sorted.length === 1
        ? 0
        : Math.round(Math.min(1, Math.max(0, (svgX - pad.left) / plotW)) * (sorted.length - 1));
    const snap = sorted[idx];
    const prev = idx > 0 ? sorted[idx - 1] : null;
    if (!snap) return;

    const px = xForIdx(idx);
    crosshair.setAttribute('x1', px);
    crosshair.setAttribute('x2', px);
    crosshair.style.opacity = '1';

    tooltip.replaceChildren();
    const head = divEl();
    head.style.fontWeight = '700';
    head.style.marginBottom = '4px';
    head.textContent = snap.date;
    tooltip.appendChild(head);

    tooltip.appendChild(makeTooltipRow('Net Worth', formatGBP(snap.netWorth), true));
    if (prev) {
      const diff = snap.netWorth - prev.netWorth;
      tooltip.appendChild(makeTooltipRow('Change', formatGBP(diff, { signed: true }), false));
    }
    if (snap.note) {
      const noteDiv = divEl();
      noteDiv.style.marginTop = '4px';
      noteDiv.style.opacity = '0.8';
      noteDiv.style.fontSize = '0.72rem';
      noteDiv.textContent = snap.note;
      tooltip.appendChild(noteDiv);
    }

    tooltip.style.opacity = '1';
    positionTooltip(tooltip, container, e.clientX - rect.left, e.clientY - rect.top);
  });

  hitRect.addEventListener('pointerleave', () => {
    crosshair.style.opacity = '0';
    tooltip.style.opacity = '0';
  });

  container.appendChild(svg);
  container.appendChild(tooltip);
}

/**
 * 4. Horizontal Debt & Indicative Interest SVG Bar Chart
 */
export function renderDebtInterestChart(container, debts, { mode = 'interest' } = {}) {
  container.replaceChildren();

  const items = (debts || [])
    .filter((d) => !d.archived)
    .map((d) => ({ debt: d, metrics: getDebtMetrics(d) }))
    .filter((x) => x.metrics.balance > 0)
    .sort((a, b) =>
      mode === 'balance'
        ? b.metrics.balance - a.metrics.balance
        : b.metrics.indicativeAnnualInterest - a.metrics.indicativeAnnualInterest
    );

  if (items.length === 0) {
    container.appendChild(
      divEl(
        'chart-empty',
        'Add a credit card or loan with an outstanding balance to visualise debt and indicative interest cost.'
      )
    );
    return;
  }

  const width = Math.max(container.clientWidth || 720, 400);
  const rowHeight = 42;
  const pad = { top: 14, right: 165, bottom: 14, left: 165 };
  const height = Math.max(150, pad.top + pad.bottom + items.length * rowHeight);
  const plotW = Math.max(120, width - pad.left - pad.right);

  const values = items.map((x) =>
    mode === 'balance' ? x.metrics.balance : x.metrics.indicativeAnnualInterest
  );
  const maxVal = Math.max(...values, 1);

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    width: '100%',
    height,
    role: 'img',
    'aria-label':
      mode === 'balance'
        ? 'Debt outstanding balances chart'
        : 'Indicative annual interest cost chart',
  });

  const tooltip = divEl('chart-tooltip');
  tooltip.style.opacity = '0';

  items.forEach(({ debt, metrics }, idx) => {
    const yCenter = pad.top + idx * rowHeight + rowHeight / 2;
    const barH = 20;
    const barY = yCenter - barH / 2;
    const val = mode === 'balance' ? metrics.balance : metrics.indicativeAnnualInterest;
    const barW = val > 0 ? Math.max(4, (val / maxVal) * plotW) : 0;
    const ownerMeta = OWNER_META[debt.owner] || OWNER_META.joint;

    // Truncate long card names gracefully for left axis
    const rawLabel = `${debt.name}`;
    const labelText = rawLabel.length > 22 ? `${rawLabel.slice(0, 21)}…` : rawLabel;

    svg.appendChild(
      svgEl(
        'text',
        {
          x: pad.left - 12,
          y: yCenter + 4,
          'text-anchor': 'end',
          fill: 'var(--ink-primary)',
          'font-size': '12',
          'font-weight': '600',
        },
        labelText
      )
    );

    // Track background
    svg.appendChild(
      svgEl('rect', {
        x: pad.left,
        y: barY,
        width: plotW,
        height: barH,
        rx: 6,
        fill: 'var(--bg-recessed)',
      })
    );

    if (barW > 0) {
      svg.appendChild(
        svgEl('rect', {
          x: pad.left,
          y: barY,
          width: barW,
          height: barH,
          rx: 6,
          fill: ownerMeta.colorVar,
        })
      );
    }

    const valueSummary =
      mode === 'balance'
        ? `${formatGBP(metrics.balance)} · ${metrics.apr.toFixed(1)}% APR`
        : `${formatGBP(metrics.indicativeAnnualInterest)}/yr · ${metrics.apr.toFixed(1)}% APR`;

    svg.appendChild(
      svgEl(
        'text',
        {
          x: pad.left + plotW + 10,
          y: yCenter + 4,
          'text-anchor': 'start',
          fill: 'var(--ink-secondary)',
          'font-size': '11.5',
          'font-weight': '600',
          class: 'num money-val',
        },
        valueSummary
      )
    );

    const hitRow = svgEl('rect', {
      x: 0,
      y: pad.top + idx * rowHeight,
      width,
      height: rowHeight,
      fill: 'transparent',
      style: 'cursor: pointer;',
    });

    hitRow.addEventListener('pointermove', (e) => {
      const rect = svg.getBoundingClientRect();
      tooltip.replaceChildren();

      const title = divEl();
      title.style.fontWeight = '700';
      title.style.marginBottom = '4px';
      title.textContent = `${debt.name} (${ownerMeta.label})`;
      tooltip.appendChild(title);

      tooltip.appendChild(makeTooltipRow('Outstanding', formatGBP(metrics.balance), true));
      tooltip.appendChild(makeTooltipRow('APR', `${metrics.apr.toFixed(2)}%`, false));
      tooltip.appendChild(
        makeTooltipRow('Interest / mo', formatGBP(metrics.indicativeMonthlyInterest, { decimals: 2 }), true)
      );
      tooltip.appendChild(
        makeTooltipRow('Interest / yr', formatGBP(metrics.indicativeAnnualInterest), false)
      );

      if (metrics.monthlyPayment !== null && metrics.monthlyPayment > 0) {
        const splitNote = metrics.coversInterest
          ? `${formatGBP(metrics.principalPerMonth, { decimals: 2 })}/mo principal (${Math.round(
              metrics.interestShareOfPaymentPct
            )}% to interest)`
          : 'Monthly payment is below interest burn';
        const noteEl = divEl();
        noteEl.style.marginTop = '4px';
        noteEl.style.opacity = '0.85';
        noteEl.style.fontSize = '0.72rem';
        noteEl.textContent = splitNote;
        tooltip.appendChild(noteEl);
      }

      tooltip.style.opacity = '1';
      positionTooltip(tooltip, container, e.clientX - rect.left, e.clientY - rect.top);
    });

    hitRow.addEventListener('pointerleave', () => {
      tooltip.style.opacity = '0';
    });

    svg.appendChild(hitRow);
  });

  container.appendChild(svg);
  container.appendChild(tooltip);
}

/**
 * 5. Multi-Strategy Debt Paydown Trajectory SVG Chart
 */
export function renderDebtPaydownChart(container, strategies, { selected = 'avalanche' } = {}) {
  container.replaceChildren();

  if (!strategies?.hasDebts) {
    container.appendChild(
      divEl(
        'chart-empty',
        'Add a credit card or loan with an outstanding balance to project your debt paydown curve.'
      )
    );
    return;
  }

  const { baseline, avalanche, hybrid, snowball } = strategies;
  const width = Math.max(container.clientWidth || 680, 380);
  const height = 220;
  const pad = { top: 18, right: 20, bottom: 32, left: 58 };
  const plotW = Math.max(120, width - pad.left - pad.right);
  const plotH = Math.max(90, height - pad.top - pad.bottom);

  const maxMonths = Math.max(baseline.months, avalanche.months, hybrid.months, snowball.months, 6);
  const rawMaxBal = baseline.trajectory[0]?.total || 1;
  const yMax = niceMax(rawMaxBal);

  const xForMonth = (m) => pad.left + (m / maxMonths) * plotW;
  const yForVal = (v) => pad.top + plotH - (Math.max(0, v) / yMax) * plotH;
  const pathOf = (traj) =>
    traj.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xForMonth(p.month).toFixed(1)},${yForVal(p.total).toFixed(1)}`).join(' ');

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    width: '100%',
    height,
    role: 'img',
    'aria-label': 'Projected debt balance paydown across Avalanche, Hybrid, and Snowball strategies',
  });

  // Horizontal gridlines + Y labels
  const ticks = 4;
  for (let i = 0; i <= ticks; i += 1) {
    const val = (yMax / ticks) * i;
    const y = yForVal(val);
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        x2: pad.left + plotW,
        y1: y,
        y2: y,
        stroke: 'var(--border-hairline)',
        'stroke-dasharray': i === 0 ? 'none' : '3 3',
      })
    );
    const label = svgEl('text', {
      x: pad.left - 8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--ink-muted)',
      'font-size': 11,
      class: 'num',
    });
    label.textContent = formatGBP(val, { compact: val >= 1000 });
    svg.appendChild(label);
  }

  const seriesList = [
    { key: 'avalanche', label: 'Avalanche', sim: avalanche, color: 'var(--accent-primary)' },
    { key: 'hybrid', label: 'Hybrid', sim: hybrid, color: 'var(--bucket-pension)' },
    { key: 'snowball', label: 'Snowball', sim: snowball, color: 'var(--bucket-isa)' },
  ];
  const activeSeries = seriesList.find((s) => s.key === selected) || seriesList[0];

  // Baseline minimums-only dashed line
  svg.appendChild(
    svgEl('path', {
      d: pathOf(baseline.trajectory),
      fill: 'none',
      stroke: 'var(--ink-muted)',
      'stroke-width': 1.5,
      'stroke-dasharray': '5 4',
      opacity: '0.65',
    })
  );

  // Subtle lines for unselected strategies
  seriesList
    .filter((s) => s.key !== activeSeries.key)
    .forEach((s) => {
      svg.appendChild(
        svgEl('path', {
          d: pathOf(s.sim.trajectory),
          fill: 'none',
          stroke: s.color,
          'stroke-width': 1.5,
          opacity: '0.35',
        })
      );
    });

  // Active strategy bold curve + debt-free dot
  svg.appendChild(
    svgEl('path', {
      d: pathOf(activeSeries.sim.trajectory),
      fill: 'none',
      stroke: activeSeries.color,
      'stroke-width': 2.75,
      'stroke-linejoin': 'round',
    })
  );

  const endX = xForMonth(activeSeries.sim.months);
  const endY = yForVal(activeSeries.sim.trajectory[activeSeries.sim.trajectory.length - 1]?.total || 0);
  svg.appendChild(
    svgEl('circle', {
      cx: endX,
      cy: endY,
      r: 4.5,
      fill: activeSeries.color,
      stroke: 'var(--bg-elevated)',
      'stroke-width': 2,
    })
  );

  // X-axis milestone labels
  const startLabel = svgEl('text', {
    x: pad.left,
    y: height - 8,
    fill: 'var(--ink-muted)',
    'font-size': 11,
  });
  startLabel.textContent = 'Now';
  svg.appendChild(startLabel);

  const activeLabelX = Math.min(Math.max(endX, pad.left + 44), pad.left + plotW - 95);
  const activeLabel = svgEl('text', {
    x: activeLabelX,
    y: height - 8,
    'text-anchor': 'middle',
    fill: activeSeries.color,
    'font-size': 11,
    'font-weight': 700,
    class: 'num',
  });
  activeLabel.textContent = activeSeries.sim.debtFreeDate;
  svg.appendChild(activeLabel);

  if (baseline.months > activeSeries.sim.months) {
    const baseLabel = svgEl('text', {
      x: pad.left + plotW,
      y: height - 8,
      'text-anchor': 'end',
      fill: 'var(--ink-muted)',
      'font-size': 11,
      class: 'num',
    });
    baseLabel.textContent = baseline.capped ? 'Min: 30+ yrs' : `Min: ${baseline.months} mo`;
    svg.appendChild(baseLabel);
  }

  // Interactive hover crosshair & tooltip
  const tooltip = divEl('chart-tooltip');
  tooltip.style.opacity = '0';

  const crosshair = svgEl('line', {
    x1: 0,
    x2: 0,
    y1: pad.top,
    y2: pad.top + plotH,
    stroke: 'var(--border-strong)',
    'stroke-width': 1,
    'stroke-dasharray': '3 3',
    style: 'opacity: 0;',
  });
  svg.appendChild(crosshair);

  const hitRect = svgEl('rect', {
    x: pad.left,
    y: pad.top,
    width: plotW,
    height: plotH,
    fill: 'transparent',
    style: 'cursor: crosshair;',
  });
  svg.appendChild(hitRect);

  const valAtMonth = (sim, m) => {
    const idx = Math.min(m, sim.trajectory.length - 1);
    return sim.trajectory[idx]?.total ?? 0;
  };

  hitRect.addEventListener('pointermove', (e) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const m = Math.round(Math.min(1, Math.max(0, (svgX - pad.left) / plotW)) * maxMonths);
    const px = xForMonth(m);
    crosshair.setAttribute('x1', px);
    crosshair.setAttribute('x2', px);
    crosshair.style.opacity = '1';

    tooltip.replaceChildren();
    const head = divEl();
    head.style.fontWeight = '700';
    head.style.marginBottom = '4px';
    head.textContent = m === 0 ? 'Today' : `Month ${m}`;
    tooltip.appendChild(head);

    seriesList.forEach((s) => {
      tooltip.appendChild(makeTooltipRow(s.label, formatGBP(valAtMonth(s.sim, m)), s.key === activeSeries.key));
    });
    tooltip.appendChild(makeTooltipRow('Minimums only', formatGBP(valAtMonth(baseline, m)), false));

    tooltip.style.opacity = '1';
    positionTooltip(tooltip, container, e.clientX - rect.left, e.clientY - rect.top);
  });

  hitRect.addEventListener('pointerleave', () => {
    crosshair.style.opacity = '0';
    tooltip.style.opacity = '0';
  });

  container.appendChild(svg);
  container.appendChild(tooltip);
}

/**
 * 6. Full-Life Retirement & State Pension Bridge SVG Chart (Current Age -> 90)
 */
export function renderRetirementBridgeChart(container, model, { readoutEl = null } = {}) {
  container.replaceChildren();

  const {
    main,
    withoutStatePension,
    currentAge,
    stopContributingAge,
    drawdownStartAge,
    statePensionAge,
    chartEndAge,
    includeStatePension,
  } = model;
  const rows = main.rows || [];
  if (rows.length < 2) {
    container.appendChild(divEl('chart-empty', 'Adjust your ages to model your retirement timeline.'));
    return;
  }

  const width = Math.max(container.clientWidth || 720, 420);
  const height = 275;
  const pad = { top: 28, right: 24, bottom: 34, left: 78 };
  const plotW = Math.max(140, width - pad.left - pad.right);
  const plotH = Math.max(110, height - pad.top - pad.bottom);

  const minAge = currentAge;
  const maxAge = chartEndAge;
  const maxRaw = Math.max(
    ...rows.map((r) => r.pot),
    ...(withoutStatePension?.rows || []).map((r) => r.pot),
    100000
  );
  const yMax = niceMax(maxRaw * 1.08);

  const xForAge = (age) => pad.left + ((age - minAge) / Math.max(1, maxAge - minAge)) * plotW;
  const yForVal = (v) => pad.top + plotH - (Math.max(0, v) / yMax) * plotH;
  const pathOf = (arr) =>
    arr.map((r, i) => `${i === 0 ? 'M' : 'L'} ${xForAge(r.age).toFixed(1)},${yForVal(r.pot).toFixed(1)}`).join(' ');

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    width: '100%',
    height,
    role: 'img',
    'aria-label': `Projected pension pot from age ${minAge} to ${maxAge} across building, bridge, and State Pension phases`,
  });

  const xStop = xForAge(Math.min(maxAge, Math.max(minAge, stopContributingAge)));
  const xDraw = xForAge(Math.min(maxAge, Math.max(minAge, drawdownStartAge)));
  const xSP = xForAge(Math.min(maxAge, Math.max(minAge, statePensionAge)));
  const bridgeLeft = Math.min(xDraw, xSP);
  const bridgeW = Math.max(0, xSP - xDraw);
  const postSpW = Math.max(0, xForAge(maxAge) - xSP);

  if (bridgeW > 2) {
    svg.appendChild(
      svgEl('rect', {
        x: bridgeLeft,
        y: pad.top,
        width: bridgeW,
        height: plotH,
        fill: 'var(--status-warn)',
        opacity: '0.1',
      })
    );
  }
  if (postSpW > 2) {
    svg.appendChild(
      svgEl('rect', {
        x: xSP,
        y: pad.top,
        width: postSpW,
        height: plotH,
        fill: 'var(--status-good)',
        opacity: '0.06',
      })
    );
  }

  const ticks = 4;
  for (let i = 0; i <= ticks; i += 1) {
    const val = (yMax / ticks) * i;
    const y = yForVal(val);
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        x2: pad.left + plotW,
        y1: y,
        y2: y,
        stroke: 'var(--border-hairline)',
        'stroke-dasharray': i === 0 ? 'none' : '3 3',
      })
    );
    const label = svgEl('text', {
      x: pad.left - 8,
      y: y + 4,
      'text-anchor': 'end',
      fill: 'var(--ink-muted)',
      'font-size': 11,
      class: 'num',
    });
    label.textContent = formatGBP(val, { compact: val >= 1000 });
    svg.appendChild(label);
  }

  const addPhaseLabel = (cx, text, color) => {
    const t = svgEl('text', {
      x: cx,
      y: pad.top - 9,
      'text-anchor': 'middle',
      fill: color,
      'font-size': 11,
      'font-weight': 700,
    });
    t.textContent = text;
    svg.appendChild(t);
  };
  if (xDraw - pad.left > 75) {
    addPhaseLabel((pad.left + xDraw) / 2, '1. Building Pot', 'var(--ink-muted)');
  }
  if (bridgeW > 55) {
    addPhaseLabel(bridgeLeft + bridgeW / 2, `2. Bridge (${drawdownStartAge}–${statePensionAge})`, 'var(--status-warn)');
  }
  if (postSpW > 85) {
    addPhaseLabel(
      xSP + postSpW / 2,
      includeStatePension ? '3. Pot + State Pension' : '3. Continued Drawdown',
      'var(--status-good)'
    );
  }

  if (stopContributingAge < drawdownStartAge && xStop > pad.left + 4) {
    svg.appendChild(
      svgEl('line', {
        x1: xStop,
        x2: xStop,
        y1: pad.top,
        y2: pad.top + plotH,
        stroke: 'var(--ink-muted)',
        'stroke-dasharray': '3 3',
        opacity: '0.65',
      })
    );
  }
  svg.appendChild(
    svgEl('line', {
      x1: xDraw,
      x2: xDraw,
      y1: pad.top,
      y2: pad.top + plotH,
      stroke: 'var(--status-warn)',
      'stroke-dasharray': '4 3',
      'stroke-width': 1.5,
    })
  );
  svg.appendChild(
    svgEl('line', {
      x1: xSP,
      x2: xSP,
      y1: pad.top,
      y2: pad.top + plotH,
      stroke: 'var(--status-good)',
      'stroke-dasharray': '4 3',
      'stroke-width': 1.5,
    })
  );

  if (includeStatePension && withoutStatePension?.rows?.length) {
    svg.appendChild(
      svgEl('path', {
        d: pathOf(withoutStatePension.rows),
        fill: 'none',
        stroke: 'var(--ink-muted)',
        'stroke-width': 1.6,
        'stroke-dasharray': '5 4',
        opacity: '0.65',
      })
    );
  }

  svg.appendChild(
    svgEl('path', {
      d: pathOf(rows),
      fill: 'none',
      stroke: 'var(--accent-primary)',
      'stroke-width': 2.75,
      'stroke-linejoin': 'round',
    })
  );

  svg.appendChild(
    svgEl('circle', {
      cx: xDraw,
      cy: yForVal(main.atDrawStart.pot),
      r: 5,
      fill: 'var(--status-warn)',
      stroke: 'var(--bg-elevated)',
      'stroke-width': 2,
    })
  );
  svg.appendChild(
    svgEl('circle', {
      cx: xSP,
      cy: yForVal(main.atStateAge.pot),
      r: 5,
      fill: 'var(--status-good)',
      stroke: 'var(--bg-elevated)',
      'stroke-width': 2,
    })
  );

  if (main.depletedAge && main.depletedAge <= maxAge) {
    const depX = xForAge(main.depletedAge);
    const depY = yForVal(0);
    svg.appendChild(
      svgEl('circle', {
        cx: depX,
        cy: depY,
        r: 5.5,
        fill: 'var(--status-danger)',
        stroke: 'var(--bg-elevated)',
        'stroke-width': 2,
      })
    );
    const depLabel = svgEl('text', {
      x: Math.min(Math.max(depX, pad.left + 44), pad.left + plotW - 48),
      y: depY - 10,
      'text-anchor': 'middle',
      fill: 'var(--status-danger)',
      'font-size': 11,
      'font-weight': 700,
      class: 'num',
    });
    depLabel.textContent = `${formatGBP(0)} at Age ${main.depletedAge}`;
    svg.appendChild(depLabel);
  }

  const xTicks = [minAge, drawdownStartAge, statePensionAge, maxAge].filter(
    (v, i, a) => a.indexOf(v) === i
  );
  xTicks.forEach((age) => {
    const isKey = age === drawdownStartAge || age === statePensionAge;
    const fill =
      age === drawdownStartAge
        ? 'var(--status-warn)'
        : age === statePensionAge
          ? 'var(--status-good)'
          : 'var(--ink-muted)';
    const t = svgEl('text', {
      x: xForAge(age),
      y: height - 9,
      'text-anchor': age === minAge ? 'start' : age === maxAge ? 'end' : 'middle',
      fill,
      'font-size': 11,
      'font-weight': isKey ? 700 : 500,
      class: 'num',
    });
    t.textContent = `Age ${age}`;
    svg.appendChild(t);
  });

  const crosshair = svgEl('line', {
    x1: 0,
    x2: 0,
    y1: pad.top,
    y2: pad.top + plotH,
    stroke: 'var(--border-strong)',
    'stroke-width': 1,
    'stroke-dasharray': '2 2',
    style: 'opacity: 0;',
  });
  const hoverDot = svgEl('circle', {
    cx: 0,
    cy: 0,
    r: 5,
    fill: 'var(--ink-primary)',
    stroke: 'var(--bg-elevated)',
    'stroke-width': 2,
    style: 'opacity: 0;',
  });
  svg.appendChild(crosshair);
  svg.appendChild(hoverDot);

  const defaultReadout = () => {
    if (!readoutEl) return;
    readoutEl.replaceChildren();
    const left = document.createElement('span');
    left.className = 'muted';
    left.textContent = 'Hover anywhere along the curve to inspect pot balance & annual drawdown by age.';
    readoutEl.appendChild(left);
    if (includeStatePension && withoutStatePension) {
      const right = document.createElement('span');
      right.className = 'muted num money-val';
      right.textContent = withoutStatePension.depletedAge
        ? `Dashed line (no State Pension): depletes at Age ${withoutStatePension.depletedAge}`
        : `Dashed line (no State Pension): ${formatGBP(withoutStatePension.atChartEnd.pot)} at Age ${maxAge}`;
      readoutEl.appendChild(right);
    }
  };
  defaultReadout();

  const hitRect = svgEl('rect', {
    x: pad.left,
    y: pad.top,
    width: plotW,
    height: plotH,
    fill: 'transparent',
    style: 'cursor: crosshair;',
  });
  svg.appendChild(hitRect);

  hitRect.addEventListener('pointermove', (e) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const age = Math.round(minAge + Math.min(1, Math.max(0, (svgX - pad.left) / plotW)) * (maxAge - minAge));
    const row = rows.find((r) => r.age === age);
    if (!row) return;

    const px = xForAge(row.age);
    const py = yForVal(row.pot);
    crosshair.setAttribute('x1', px);
    crosshair.setAttribute('x2', px);
    crosshair.style.opacity = '1';
    hoverDot.setAttribute('cx', px);
    hoverDot.setAttribute('cy', py);
    hoverDot.style.opacity = '1';

    if (readoutEl) {
      readoutEl.replaceChildren();
      const left = document.createElement('span');
      left.className = 'num money-val';
      left.style.fontWeight = '600';
      left.textContent = `Age ${row.age} (${row.year}) · Pot: ${formatGBP(row.pot)}`;
      const right = document.createElement('span');
      right.className = 'muted num money-val';
      right.textContent =
        row.contrib > 0
          ? `Adding ${formatGBP(row.contrib)}/yr`
          : row.potDraw > 0
            ? `Drawing ${formatGBP(row.potDraw)}/yr from pot${row.stateInc > 0 ? ` + ${formatGBP(row.stateInc)}/yr State Pension` : ''}`
            : 'Coasting (no contributions or drawdown)';
      readoutEl.appendChild(left);
      readoutEl.appendChild(right);
    }
  });

  hitRect.addEventListener('pointerleave', () => {
    crosshair.style.opacity = '0';
    hoverDot.style.opacity = '0';
    defaultReadout();
  });

  container.appendChild(svg);
}

function makeTooltipRow(label, value, bold = false) {
  const row = divEl('flex-between');
  row.style.gap = '12px';
  const l = document.createElement('span');
  l.style.opacity = '0.82';
  l.textContent = label;
  const v = document.createElement('span');
  v.className = 'num money-val';
  v.style.fontWeight = bold ? '700' : '500';
  v.textContent = value;
  row.appendChild(l);
  row.appendChild(v);
  return row;
}

function niceMax(value) {
  if (value <= 0) return 10000;
  const exp = Math.floor(Math.log10(value));
  const base = Math.pow(10, exp);
  const frac = value / base;
  let niceFrac = 10;
  if (frac <= 1.2) niceFrac = 1.2;
  else if (frac <= 1.5) niceFrac = 1.5;
  else if (frac <= 2) niceFrac = 2;
  else if (frac <= 2.5) niceFrac = 2.5;
  else if (frac <= 3) niceFrac = 3;
  else if (frac <= 4) niceFrac = 4;
  else if (frac <= 5) niceFrac = 5;
  else if (frac <= 6) niceFrac = 6;
  else if (frac <= 8) niceFrac = 8;
  return niceFrac * base;
}
