/* Interactive SVG 2D Nuance Map & Spectrum Strip Renderer */
(function () {
  const WORD_COLORS = ['var(--word-1)', 'var(--word-2)', 'var(--word-3)', 'var(--word-4)'];

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getAxisConfig(cluster, mode) {
    if (mode === 'connotation-formality') {
      return {
        label: 'Connotation × Formality',
        xLabelLeft: 'Negative Tone',
        xLabelRight: 'Positive Tone',
        yLabelBottom: 'Casual',
        yLabelTop: 'Formal',
        quadHints: ['Casual critique', 'Warm & casual', 'Formal critique', 'Polished praise'],
        getCoords: (w) => ({
          x: Math.max(8, Math.min(92, w.connotationScore)),
          y: Math.max(10, Math.min(90, ((w.formality - 1) / 4) * 80 + 10))
        })
      };
    }
    if (mode === 'intensity-formality') {
      return {
        label: 'Intensity × Formality',
        xLabelLeft: 'Mild / Soft',
        xLabelRight: 'Strong / Intense',
        yLabelBottom: 'Casual',
        yLabelTop: 'Formal',
        quadHints: ['Mild & casual', 'Punchy slang', 'Understated formal', 'Heavy formal'],
        getCoords: (w) => ({
          x: Math.max(10, Math.min(90, ((w.intensity - 1) / 4) * 80 + 10)),
          y: Math.max(10, Math.min(90, ((w.formality - 1) / 4) * 80 + 10))
        })
      };
    }
    const ca = cluster.customAxes || {};
    return {
      label: ca.label || 'Custom Nuance Lens',
      xLabelLeft: ca.xLabelLeft || 'Low',
      xLabelRight: ca.xLabelRight || 'High',
      yLabelBottom: ca.yLabelBottom || 'Low',
      yLabelTop: ca.yLabelTop || 'High',
      quadHints: ca.quadHints || ['', '', '', ''],
      getCoords: (w) => ({
        x: Math.max(10, Math.min(90, w.coords?.x ?? w.connotationScore)),
        y: Math.max(10, Math.min(90, w.coords?.y ?? ((w.formality - 1) / 4) * 80 + 10))
      })
    };
  }

  function resolveLabelPositions(points) {
    // Simple deterministic anti-overlap pass so word tags stay readable
    const placed = points.map((p) => {
      const anchor = p.sx > 340 ? 'end' : p.sx < 110 ? 'start' : 'middle';
      let ly = p.sy - 16;
      if (p.sy < 62) ly = p.sy + 26;
      return { ...p, lx: p.sx, ly, anchor };
    });

    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i];
          const b = placed[j];
          const dx = Math.abs(a.lx - b.lx);
          const dy = Math.abs(a.ly - b.ly);
          if (dx < 82 && dy < 18) {
            if (a.sy <= b.sy) {
              a.ly = Math.max(44, a.ly - 13);
              b.ly = Math.min(286, b.ly + 14);
            } else {
              b.ly = Math.max(44, b.ly - 13);
              a.ly = Math.min(286, a.ly + 14);
            }
          }
        }
      }
    }
    return placed;
  }

  function renderNuanceMap(cluster, activeIndex, axisMode) {
    const cfg = getAxisConfig(cluster, axisMode);
    const W = 450;
    const H = 320;
    const padL = 44;
    const padR = 44;
    const padT = 36;
    const padB = 38;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const midX = padL + plotW / 2;
    const midY = padT + plotH / 2;

    const rawPoints = cluster.words.map((w, idx) => {
      const { x, y } = cfg.getCoords(w);
      return {
        idx,
        word: w.word,
        color: WORD_COLORS[idx % WORD_COLORS.length],
        sx: padL + (x / 100) * plotW,
        sy: padT + ((100 - y) / 100) * plotH,
        shortTag: w.shortTag
      };
    });

    const points = resolveLabelPositions(rawPoints);

    const nodesMarkup = points
      .map((p) => {
        const isSelected = p.idx === activeIndex;
        const r = isSelected ? 10 : 8;
        const ringR = isSelected ? 22 : 16;
        const pillOffset = p.anchor === 'end' ? -2 : p.anchor === 'start' ? 2 : 0;
        return `
          <g class="map-node ${isSelected ? 'is-selected' : ''}" data-select-word="${p.idx}" tabindex="0" role="button" aria-label="Select ${escapeHtml(p.word)} — ${escapeHtml(p.shortTag)}">
            <circle class="map-node-ring" cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${ringR}" fill="${p.color}" opacity="${isSelected ? '0.24' : '0.08'}" />
            <circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${r}" fill="${p.color}" stroke="var(--bg-elevated)" stroke-width="2.5" />
            <text x="${(p.lx + pillOffset).toFixed(1)}" y="${p.ly.toFixed(1)}" text-anchor="${p.anchor}" font-size="${isSelected ? '13.5' : '12.5'}" paint-order="stroke" stroke="var(--bg-subtle)" stroke-width="4" stroke-linejoin="round">${escapeHtml(p.word)}</text>
          </g>
        `;
      })
      .join('');

    const q = cfg.quadHints;
    return `
      <svg class="nuance-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="2D nuance map comparing ${escapeHtml(cluster.title)} along ${escapeHtml(cfg.label)}">
        <!-- Plot Background Frame -->
        <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="12" fill="var(--bg-elevated)" stroke="var(--border)" stroke-width="1" />

        <!-- Soft Quadrant Crosshair -->
        <line x1="${midX}" y1="${padT + 8}" x2="${midX}" y2="${padT + plotH - 8}" stroke="var(--border-strong)" stroke-dasharray="4 4" stroke-width="1" />
        <line x1="${padL + 8}" y1="${midY}" x2="${padL + plotW - 8}" y2="${midY}" stroke="var(--border-strong)" stroke-dasharray="4 4" stroke-width="1" />

        <!-- Subtle Quadrant Hints -->
        <text class="map-quad-hint" x="${padL + 10}" y="${padT + 18}" text-anchor="start">${escapeHtml(q[2] || '')}</text>
        <text class="map-quad-hint" x="${padL + plotW - 10}" y="${padT + 18}" text-anchor="end">${escapeHtml(q[3] || '')}</text>
        <text class="map-quad-hint" x="${padL + 10}" y="${padT + plotH - 10}" text-anchor="start">${escapeHtml(q[0] || '')}</text>
        <text class="map-quad-hint" x="${padL + plotW - 10}" y="${padT + plotH - 10}" text-anchor="end">${escapeHtml(q[1] || '')}</text>

        <!-- Axis Labels -->
        <text class="map-axis-label" x="${midX}" y="20" text-anchor="middle">↑ ${escapeHtml(cfg.yLabelTop)}</text>
        <text class="map-axis-label" x="${midX}" y="${H - 12}" text-anchor="middle">↓ ${escapeHtml(cfg.yLabelBottom)}</text>
        <text class="map-axis-label" x="14" y="${midY}" text-anchor="middle" transform="rotate(-90 14 ${midY})">← ${escapeHtml(cfg.xLabelLeft)}</text>
        <text class="map-axis-label" x="${W - 14}" y="${midY}" text-anchor="middle" transform="rotate(90 ${W - 14} ${midY})">${escapeHtml(cfg.xLabelRight)} →</text>

        <!-- Word Nodes -->
        ${nodesMarkup}
      </svg>
    `;
  }

  function renderSpectrumCard(title, leftLabel, rightLabel, barClass, cluster, activeIndex, valueFn) {
    const markers = cluster.words
      .map((w, idx) => {
        const pct = Math.max(4, Math.min(96, valueFn(w)));
        const isSel = idx === activeIndex;
        return `<button type="button" class="spectrum-marker ${isSel ? 'is-selected' : ''}" data-select-word="${idx}" style="left:${pct}%; background:${WORD_COLORS[idx % WORD_COLORS.length]}" title="${escapeHtml(w.word)}" aria-label="Select ${escapeHtml(w.word)}"></button>`;
      })
      .join('');

    const sorted = cluster.words
      .map((w, idx) => ({ w, idx, v: valueFn(w) }))
      .sort((a, b) => a.v - b.v);

    const chips = sorted
      .map(({ w, idx }) => {
        const isSel = idx === activeIndex;
        return `<button type="button" class="spectrum-chip ${isSel ? 'is-selected' : ''}" data-select-word="${idx}"><span class="swap-dot" style="background:${WORD_COLORS[idx % WORD_COLORS.length]}"></span>${escapeHtml(w.word)}</button>`;
      })
      .join('');

    return `
      <div class="spectrum-card">
        <div class="spectrum-title">
          <span>${escapeHtml(title)}</span>
          <span>${escapeHtml(leftLabel)} → ${escapeHtml(rightLabel)}</span>
        </div>
        <div class="spectrum-bar ${barClass}">
          ${markers}
        </div>
        <div class="spectrum-word-list">${chips}</div>
      </div>
    `;
  }

  function renderSpectrums(cluster, activeIndex) {
    return `
      <div class="spectrum-panel">
        ${renderSpectrumCard('Connotation', 'Critical', 'Warm', 'is-connotation', cluster, activeIndex, (w) => w.connotationScore)}
        ${renderSpectrumCard('Formality', 'Casual', 'Formal', 'is-formality', cluster, activeIndex, (w) => ((w.formality - 1) / 4) * 100)}
        ${renderSpectrumCard('Emotional Punch', 'Mild', 'Intense', 'is-intensity', cluster, activeIndex, (w) => ((w.intensity - 1) / 4) * 100)}
      </div>
    `;
  }

  window.NuanceMap = {
    WORD_COLORS,
    renderNuanceMap,
    renderSpectrums,
    getAxisConfig
  };
})();
