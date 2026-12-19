/* Nuance — Main Application Controller */
(function () {
  const SAVED_GROUPS_KEY = 'nuance_saved_groups_v1';
  const CUSTOM_NOTES_KEY = 'nuance_custom_notes_v1';
  const THEME_KEY = 'nuance_theme_v1';

  const CLUSTERS = [
    ...(window.NUANCE_CLUSTERS_1 || []),
    ...(window.NUANCE_CLUSTERS_2 || [])
  ];

  const WORD_COLORS = window.NuanceMap?.WORD_COLORS || [
    'var(--word-1)', 'var(--word-2)', 'var(--word-3)', 'var(--word-4)'
  ];

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  }

  function titleWithVs(title) {
    return escapeHtml(title).replace(/\s+vs\.\s+/g, ' <span class="cluster-vs">vs.</span> ');
  }

  function pipMeter(level, label, color) {
    let pips = '';
    for (let i = 1; i <= 5; i++) {
      pips += `<span class="meter-pip ${i <= level ? 'is-filled' : ''}" ${i <= level ? `style="background:${color}"` : ''}></span>`;
    }
    return `
      <div>
        <div class="meter-label"><span>${escapeHtml(label)}</span><span>${level}/5</span></div>
        <div class="meter-pips" aria-label="${escapeHtml(label)} ${level} out of 5">${pips}</div>
      </div>
    `;
  }

  function formatFormality(level) {
    return ['', 'Slang / Very casual', 'Casual everyday', 'Balanced', 'Polished / Formal', 'Highly formal'][level] || 'Balanced';
  }

  // App State
  const state = {
    view: 'explore',
    category: 'All',
    activeClusterId: CLUSTERS[0]?.id || '',
    activeWordIndex: 0,
    axisMode: 'custom',
    savedIds: new Set(loadJson(SAVED_GROUPS_KEY, [])),
    customNotes: loadJson(CUSTOM_NOTES_KEY, []),
    searchQuery: '',
    searchHighlight: -1,
    inlineAnswered: {}
  };

  // DOM Elements
  const navTabs = document.querySelectorAll('.nav-tab');
  const views = {
    explore: document.getElementById('view-explore'),
    compare: document.getElementById('view-compare'),
    quiz: document.getElementById('view-quiz'),
    saved: document.getElementById('view-saved')
  };
  const savedCountBadge = document.getElementById('saved-count');
  const categoryStrip = document.getElementById('category-strip');
  const clusterListEl = document.getElementById('cluster-list');
  const clusterCountEl = document.getElementById('cluster-count');
  const clusterStage = document.getElementById('cluster-stage');
  const searchInput = document.getElementById('global-search');
  const searchClear = document.getElementById('search-clear');
  const searchDropdown = document.getElementById('search-dropdown');
  const savedContainer = document.getElementById('saved-container');
  const exportSavedBtn = document.getElementById('export-saved-btn');
  const footerStats = document.getElementById('footer-stats');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }

  // Theme
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    saveJson(THEME_KEY, theme);
  }
  const initialTheme = loadJson(THEME_KEY, null)
    || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(initialTheme);

  document.getElementById('theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  // Footer Summary Stats
  const totalWords = CLUSTERS.reduce((sum, c) => sum + c.words.length, 0);
  const totalQuizzes = CLUSTERS.reduce((sum, c) => sum + (c.quizzes?.length || 0), 0);
  footerStats.textContent = `${CLUSTERS.length} synonym groups · ${totalWords} near-synonyms · ${totalQuizzes} practice prompts.`;

  function getActiveCluster() {
    return CLUSTERS.find((c) => c.id === state.activeClusterId) || CLUSTERS[0];
  }

  function updateSavedBadge() {
    const count = state.savedIds.size + state.customNotes.length;
    savedCountBadge.textContent = String(count);
    savedCountBadge.hidden = count === 0;
  }

  // Views & Routing
  let quizController = null;
  let compareController = null;

  function switchView(viewName) {
    if (!views[viewName]) return;
    state.view = viewName;
    Object.entries(views).forEach(([key, el]) => {
      el.hidden = key !== viewName;
      el.classList.toggle('is-active', key === viewName);
    });
    navTabs.forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.view === viewName);
    });
    if (viewName === 'quiz' && quizController) quizController.ensureReady();
    if (viewName === 'saved') renderSavedView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navTabs.forEach((tab) => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  document.getElementById('brand-home').addEventListener('click', () => {
    switchView('explore');
  });

  function openCluster(clusterId, wordIndex) {
    const target = CLUSTERS.find((c) => c.id === clusterId);
    if (!target) return;
    state.activeClusterId = target.id;
    state.activeWordIndex = typeof wordIndex === 'number'
      ? Math.max(0, Math.min(target.words.length - 1, wordIndex))
      : (target.swapTest?.defaultIndex || 0);
    state.axisMode = 'custom';
    history.replaceState(null, '', `#cluster=${encodeURIComponent(target.id)}`);
    if (state.view !== 'explore') switchView('explore');
    renderClusterList();
    renderClusterStage();
  }

  // Categories
  const CATEGORIES = ['All', ...Array.from(new Set(CLUSTERS.map((c) => c.category)))];

  function renderCategories() {
    categoryStrip.innerHTML = CATEGORIES.map(
      (cat) => `<button type="button" role="tab" aria-selected="${state.category === cat}" class="cat-pill ${state.category === cat ? 'is-active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    ).join('');

    categoryStrip.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.category = btn.dataset.cat;
        renderCategories();
        renderClusterList();
      });
    });
  }

  function getFilteredClusters() {
    const q = state.searchQuery.trim().toLowerCase();
    return CLUSTERS.filter((c) => {
      const catOk = state.category === 'All' || c.category === state.category;
      if (!catOk) return false;
      if (!q) return true;
      const haystack = [
        c.title, c.category, c.summary, c.ruleOfThumb,
        ...c.words.flatMap((w) => [w.word, w.shortTag, w.coreMeaning, ...(w.collocations || [])])
      ].join(' ').toLowerCase();
      return q.split(/\s+/).every((tok) => haystack.includes(tok));
    });
  }

  function renderClusterList() {
    const list = getFilteredClusters();
    clusterCountEl.textContent = `${list.length} ${list.length === 1 ? 'group' : 'groups'}`;
    if (!list.length) {
      clusterListEl.innerHTML = `<div class="sidebar-tip">No groups match that filter. Try clearing your search or using <strong>Compare Any</strong>.</div>`;
      return;
    }
    clusterListEl.innerHTML = list.map((c) => {
      const isAct = c.id === state.activeClusterId;
      return `
        <button type="button" role="listitem" class="cluster-item ${isAct ? 'is-active' : ''}" data-cluster-id="${escapeHtml(c.id)}">
          <div class="cluster-item-top">
            <span class="cluster-item-title">${escapeHtml(c.title)}</span>
          </div>
          <div class="cluster-item-cat">${escapeHtml(c.category)} · ${c.words.length} words</div>
          <p class="cluster-item-desc">${escapeHtml(c.summary)}</p>
        </button>
      `;
    }).join('');

    clusterListEl.querySelectorAll('[data-cluster-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openCluster(btn.dataset.clusterId);
        if (window.innerWidth < 1020) {
          clusterStage.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  // Render Main Cluster Detail Stage
  function renderClusterStage() {
    const cluster = getActiveCluster();
    if (!cluster) return;

    const idx = Math.max(0, Math.min(cluster.words.length - 1, state.activeWordIndex));
    const activeWord = cluster.words[idx];
    const activeColor = WORD_COLORS[idx % WORD_COLORS.length];
    const isSaved = state.savedIds.has(cluster.id);

    // Inline Quiz (first quiz prompt for this cluster)
    const inlineQ = cluster.quizzes?.[0];
    const inlineState = state.inlineAnswered[cluster.id];

    const swapPillsHtml = cluster.words.map((w, i) => `
      <button type="button" class="swap-pill ${i === idx ? 'is-active' : ''}" data-select-word="${i}" aria-pressed="${i === idx}">
        <span class="swap-dot" style="background:${WORD_COLORS[i % WORD_COLORS.length]}"></span>
        <span>${escapeHtml(w.word)}</span>
        <span class="swap-key">${i + 1}</span>
      </button>
    `).join('');

    const wordCardsHtml = cluster.words.map((w, i) => {
      const color = WORD_COLORS[i % WORD_COLORS.length];
      const selected = i === idx;
      return `
        <article class="word-card ${selected ? 'is-selected' : ''}" style="--card-accent:${color}" data-select-word="${i}" tabindex="0" aria-label="Details for ${escapeHtml(w.word)}">
          <div class="word-card-head">
            <div>
              <div class="word-heading-wrap">
                <span class="word-color-dot" style="background:${color}"></span>
                <h3 class="word-term">${escapeHtml(w.word)}</h3>
              </div>
              <div class="word-phonetic">${escapeHtml(w.phonetic)} · ${escapeHtml(w.pos)}</div>
            </div>
            <span class="tone-pill tone-${escapeHtml(w.connotation)}">${escapeHtml(w.connotation)}</span>
          </div>
          <p class="word-short-tag">${escapeHtml(w.shortTag)}</p>
          <p class="word-meaning">${escapeHtml(w.coreMeaning)}</p>
          <div class="meter-pair">
            ${pipMeter(w.formality, 'Formality', color)}
            ${pipMeter(w.intensity, 'Intensity', color)}
          </div>
          <div class="word-guide-block">
            <p class="guide-line"><strong class="guide-use">Best when:</strong> ${escapeHtml(w.bestWhen)}</p>
            <p class="guide-line"><strong class="guide-avoid">Watch out:</strong> ${escapeHtml(w.avoidWhen)}</p>
          </div>
          <div class="example-box is-good">
            <span class="example-tag">Natural usage</span>
            “${escapeHtml(w.exampleGood)}”
          </div>
          <div class="example-box is-awkward">
            <span class="example-tag">Awkward swap</span>
            ${escapeHtml(w.exampleAwkward)}
          </div>
          <div class="collocation-wrap">
            ${w.collocations.map((col) => `<span class="colloc-chip">${escapeHtml(col)}</span>`).join('')}
          </div>
        </article>
      `;
    }).join('');

    const matrixRowsHtml = cluster.words.map((w, i) => `
      <tr class="${i === idx ? 'is-selected' : ''}" data-select-word="${i}" style="cursor:pointer;">
        <td class="matrix-word-cell">
          <span class="word-color-dot" style="display:inline-block; background:${WORD_COLORS[i % WORD_COLORS.length]}; margin-right:7px;"></span>${escapeHtml(w.word)}
        </td>
        <td><span class="tone-pill tone-${escapeHtml(w.connotation)}">${escapeHtml(w.connotation)}</span></td>
        <td>${escapeHtml(formatFormality(w.formality))}</td>
        <td>${w.intensity}/5</td>
        <td>${escapeHtml(w.lens)}</td>
        <td style="color:var(--ink-secondary);">${escapeHtml(w.collocations.slice(0, 3).join(' · '))}</td>
      </tr>
    `).join('');

    const inlineQuizHtml = inlineQ ? `
      <section class="inline-quiz-card" aria-label="Quick check for this group">
        <div class="panel-header" style="margin-bottom:12px;">
          <div>
            <h2 class="panel-title">Quick Check</h2>
            <p class="panel-subtitle">Test this group right away, or open the full quiz tab.</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="jump-full-quiz">Full Quiz →</button>
        </div>
        <p style="font-size:1.02rem; font-weight:600; color:var(--ink); margin-bottom:6px;">${escapeHtml(inlineQ.prompt)}</p>
        <p style="font-size:0.86rem; color:var(--ink-muted); margin-bottom:14px;">${escapeHtml(inlineQ.context)}</p>
        <div class="quiz-options">
          ${inlineQ.options.map((opt) => {
            let cls = 'quiz-option';
            let mark = '';
            if (inlineState) {
              if (opt === inlineQ.answer) { cls += ' is-correct'; mark = '✓'; }
              else if (opt === inlineState && opt !== inlineQ.answer) { cls += ' is-wrong'; mark = '✕'; }
            }
            return `<button type="button" class="${cls}" data-inline-opt="${escapeHtml(opt)}" ${inlineState ? 'disabled' : ''}><span>${escapeHtml(opt)}</span>${mark ? `<span aria-hidden="true">${mark}</span>` : ''}</button>`;
          }).join('')}
        </div>
        ${inlineState ? `
          <div class="quiz-feedback ${inlineState === inlineQ.answer ? 'is-right' : 'is-wrong'}">
            <strong>${inlineState === inlineQ.answer ? 'Spot on!' : `Best choice: “${escapeHtml(inlineQ.answer)}”`}</strong>
            <p style="margin-top:4px;">${escapeHtml(inlineQ.explanation)}</p>
          </div>` : ''}
      </section>
    ` : '';

    clusterStage.innerHTML = `
      <article class="cluster-article">
        <!-- Header Card -->
        <div class="cluster-hero-card">
          <div class="cluster-meta-row">
            <div class="cluster-badges">
              <span class="badge-cat">${escapeHtml(cluster.category)}</span>
              <span class="badge-count">${cluster.words.length} near-synonyms compared</span>
            </div>
            <div class="cluster-actions">
              <button type="button" class="btn btn-ghost btn-sm" id="random-cluster-btn" title="Pick a random group (R)">Shuffle Pair</button>
              <button type="button" class="btn btn-ghost btn-sm" id="copy-link-btn">Copy Link</button>
              <button type="button" class="btn btn-secondary btn-sm btn-save ${isSaved ? 'is-saved' : ''}" id="toggle-save-btn">
                ${isSaved ? '★ Saved' : '☆ Save'}
              </button>
            </div>
          </div>
          <h2 class="cluster-title">${titleWithVs(cluster.title)}</h2>
          <p class="cluster-summary">${escapeHtml(cluster.summary)}</p>
          <div class="rule-callout">
            <span class="rule-label">Rule of thumb</span>
            <p class="rule-text">${escapeHtml(cluster.ruleOfThumb)}</p>
          </div>
        </div>

        <!-- Sentence Subtext Lab -->
        <section class="panel" aria-label="Interactive sentence subtext lab">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">Sentence Subtext Lab</h2>
              <p class="panel-subtitle">Click a word (or press <kbd>1</kbd>–<kbd>${cluster.words.length}</kbd>) to feel how the exact implication shifts.</p>
            </div>
            <span class="tone-pill tone-${escapeHtml(activeWord.connotation)}">${escapeHtml(activeWord.swapVerdict)}</span>
          </div>
          <div class="swap-sentence-box">
            ${escapeHtml(cluster.swapTest.before)}
            <span class="swap-slot is-popping" style="--active-word-color:${activeColor}">${escapeHtml(activeWord.word)}</span>
            ${escapeHtml(cluster.swapTest.after)}
          </div>
          <div class="swap-pills" role="group" aria-label="Swap synonym in sentence">${swapPillsHtml}</div>
          <div class="swap-readout">
            <div>
              <div class="readout-label">What the listener hears</div>
              <p class="readout-text">${escapeHtml(activeWord.swapEffect)}</p>
            </div>
            <div>
              <div class="readout-label">Snapshot for “${escapeHtml(activeWord.word)}”</div>
              <p class="readout-text" style="font-size:0.9rem; color:var(--ink-secondary);"><strong>Focus:</strong> ${escapeHtml(activeWord.lens)}</p>
              <div class="readout-tone-row">
                <span class="badge-cat">${escapeHtml(formatFormality(activeWord.formality))}</span>
                <span class="badge-count">Intensity ${activeWord.intensity}/5</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Nuance Map + Spectrum Bars -->
        <section class="panel" aria-label="Nuance map and spectrums">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">2D Nuance Map</h2>
              <p class="panel-subtitle">See how these words separate in meaning, tone, and register. Click any dot to spotlight it.</p>
            </div>
            <div class="axis-preset-bar" role="group" aria-label="Map axis presets">
              <button type="button" class="axis-btn ${state.axisMode === 'custom' ? 'is-active' : ''}" data-axis-mode="custom">Cluster Lens</button>
              <button type="button" class="axis-btn ${state.axisMode === 'connotation-formality' ? 'is-active' : ''}" data-axis-mode="connotation-formality">Tone × Formality</button>
              <button type="button" class="axis-btn ${state.axisMode === 'intensity-formality' ? 'is-active' : ''}" data-axis-mode="intensity-formality">Intensity × Formality</button>
            </div>
          </div>
          <div class="map-grid">
            <div class="nuance-map-wrap">
              ${window.NuanceMap.renderNuanceMap(cluster, idx, state.axisMode)}
            </div>
            ${window.NuanceMap.renderSpectrums(cluster, idx)}
          </div>
        </section>

        <!-- Deep-Dive Word Cards -->
        <section aria-label="Word-by-word breakdown">
          <div class="panel-header" style="padding:0 4px; margin-bottom:14px;">
            <div>
              <h2 class="panel-title">Word-by-Word Breakdown</h2>
              <p class="panel-subtitle">Phonetics, best uses, subtle traps, awkward swaps, and natural collocations.</p>
            </div>
          </div>
          <div class="word-cards-grid">${wordCardsHtml}</div>
        </section>

        <!-- Comparison Matrix -->
        <section class="panel" aria-label="Side-by-side comparison matrix">
          <div class="panel-header">
            <div>
              <h2 class="panel-title">At-a-Glance Matrix</h2>
              <p class="panel-subtitle">Compare all ${cluster.words.length} near-synonyms side by side.</p>
            </div>
          </div>
          <div class="matrix-scroll">
            <table class="nuance-matrix">
              <thead>
                <tr>
                  <th>Word</th>
                  <th>Tone</th>
                  <th>Formality</th>
                  <th>Punch</th>
                  <th>Primary Lens</th>
                  <th>Common Pairings</th>
                </tr>
              </thead>
              <tbody>${matrixRowsHtml}</tbody>
            </table>
          </div>
        </section>

        ${inlineQuizHtml}
      </article>
    `;

    // Bind Interactions inside stage
    clusterStage.querySelectorAll('[data-select-word]').forEach((el) => {
      const handler = () => {
        const nextIdx = Number(el.dataset.selectWord);
        if (nextIdx !== state.activeWordIndex) {
          state.activeWordIndex = nextIdx;
          renderClusterStage();
        }
      };
      el.addEventListener('click', handler);
      if (el.getAttribute('role') === 'button' || el.tagName === 'ARTICLE') {
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handler();
          }
        });
      }
    });

    clusterStage.querySelectorAll('[data-axis-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.axisMode = btn.dataset.axisMode;
        renderClusterStage();
      });
    });

    document.getElementById('toggle-save-btn')?.addEventListener('click', () => {
      if (state.savedIds.has(cluster.id)) {
        state.savedIds.delete(cluster.id);
        toast('Removed from Saved notebook');
      } else {
        state.savedIds.add(cluster.id);
        toast('Saved to your notebook ★');
      }
      saveJson(SAVED_GROUPS_KEY, Array.from(state.savedIds));
      updateSavedBadge();
      renderClusterStage();
    });

    document.getElementById('copy-link-btn')?.addEventListener('click', async () => {
      const url = `${window.location.href.split('#')[0]}#cluster=${encodeURIComponent(cluster.id)}`;
      try {
        await navigator.clipboard.writeText(url);
        toast('Share link copied to clipboard');
      } catch {
        toast('Link updated in address bar');
      }
    });

    document.getElementById('random-cluster-btn')?.addEventListener('click', pickRandomCluster);

    document.getElementById('jump-full-quiz')?.addEventListener('click', () => switchView('quiz'));

    clusterStage.querySelectorAll('[data-inline-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.inlineAnswered[cluster.id] = btn.dataset.inlineOpt;
        renderClusterStage();
      });
    });
  }

  function pickRandomCluster() {
    const others = CLUSTERS.filter((c) => c.id !== state.activeClusterId);
    const chosen = others[Math.floor(Math.random() * others.length)] || CLUSTERS[0];
    if (chosen) {
      openCluster(chosen.id);
      toast(`Jumped to: ${chosen.words.map((w) => w.word).join(' / ')}`);
    }
  }

  // Search & Instant Autocomplete
  function getSearchMatches(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter((t) => t !== 'vs' && t !== 'vs.');
    return CLUSTERS
      .map((c) => {
        let score = 0;
        let matchedWordIdx = 0;
        const wordMatches = c.words.map((w) => w.word.toLowerCase());
        tokens.forEach((tok) => {
          const exactIdx = wordMatches.findIndex((wm) => wm === tok);
          if (exactIdx !== -1) { score += 50; matchedWordIdx = exactIdx; }
          else if (wordMatches.some((wm) => wm.startsWith(tok))) { score += 26; }
          else if (c.title.toLowerCase().includes(tok)) { score += 18; }
          else if (c.category.toLowerCase().includes(tok)) { score += 8; }
          else if (c.summary.toLowerCase().includes(tok)) { score += 6; }
          else if (c.words.some((w) => w.collocations.some((col) => col.toLowerCase().includes(tok)))) { score += 5; }
        });
        return { cluster: c, score, matchedWordIdx };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 7);
  }

  function renderSearchDropdown() {
    const q = searchInput.value.trim();
    searchClear.hidden = !q;
    if (!q) {
      searchDropdown.hidden = true;
      searchDropdown.innerHTML = '';
      return;
    }

    const matches = getSearchMatches(q);
    state.searchHighlight = matches.length ? 0 : -1;

    if (!matches.length) {
      searchDropdown.innerHTML = `
        <div class="search-empty">
          <p>No curated group matches <strong>“${escapeHtml(q)}”</strong> yet.</p>
          <button type="button" class="btn btn-primary btn-sm" id="search-send-compare">Compare in Open Studio →</button>
        </div>
      `;
      searchDropdown.hidden = false;
      document.getElementById('search-send-compare')?.addEventListener('click', () => {
        searchDropdown.hidden = true;
        switchView('compare');
        const cmpInput = document.getElementById('compare-input');
        cmpInput.value = q;
        compareController?.runCompare(q);
      });
      return;
    }

    searchDropdown.innerHTML = matches.map((m, i) => `
      <button type="button" role="option" class="search-option ${i === state.searchHighlight ? 'is-highlighted' : ''}" data-pick-cluster="${escapeHtml(m.cluster.id)}" data-pick-word="${m.matchedWordIdx}">
        <div>
          <div class="search-opt-title">${escapeHtml(m.cluster.title)}</div>
          <div class="search-opt-sub">${escapeHtml(m.cluster.ruleOfThumb)}</div>
        </div>
        <span class="search-opt-cat">${escapeHtml(m.cluster.category)}</span>
      </button>
    `).join('');
    searchDropdown.hidden = false;

    searchDropdown.querySelectorAll('[data-pick-cluster]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openCluster(btn.dataset.pickCluster, Number(btn.dataset.pickWord));
        searchDropdown.hidden = true;
      });
    });
  }

  searchInput.addEventListener('input', () => {
    state.searchQuery = searchInput.value;
    renderSearchDropdown();
    renderClusterList();
  });

  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) renderSearchDropdown();
  });

  searchInput.addEventListener('keydown', (e) => {
    const opts = Array.from(searchDropdown.querySelectorAll('.search-option'));
    if (e.key === 'Escape') {
      searchDropdown.hidden = true;
      searchInput.blur();
      return;
    }
    if (!opts.length || searchDropdown.hidden) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.searchHighlight = (state.searchHighlight + 1) % opts.length;
      opts.forEach((o, i) => o.classList.toggle('is-highlighted', i === state.searchHighlight));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.searchHighlight = (state.searchHighlight - 1 + opts.length) % opts.length;
      opts.forEach((o, i) => o.classList.toggle('is-highlighted', i === state.searchHighlight));
    } else if (e.key === 'Enter' && state.searchHighlight >= 0) {
      e.preventDefault();
      opts[state.searchHighlight].click();
    }
  });

  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    state.searchQuery = '';
    searchClear.hidden = true;
    searchDropdown.hidden = true;
    renderClusterList();
    searchInput.focus();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) searchDropdown.hidden = true;
  });

  // Saved View
  function renderSavedView() {
    const savedGroups = CLUSTERS.filter((c) => state.savedIds.has(c.id));
    const hasAnything = savedGroups.length > 0 || state.customNotes.length > 0;
    exportSavedBtn.hidden = !hasAnything;

    if (!hasAnything) {
      savedContainer.innerHTML = `
        <div class="empty-state">
          <h3>Your nuance notebook is empty</h3>
          <p>Click <strong>☆ Save</strong> on any synonym group or write your own rule of thumb in <strong>Compare Any</strong> to revisit it here.</p>
          <button type="button" class="btn btn-primary" id="saved-go-explore">Explore Synonym Groups</button>
        </div>
      `;
      document.getElementById('saved-go-explore')?.addEventListener('click', () => switchView('explore'));
      return;
    }

    const groupsHtml = savedGroups.length
      ? `
        <h2 class="saved-section-title">Bookmarked Groups (${savedGroups.length})</h2>
        <div class="saved-grid">
          ${savedGroups.map((c) => `
            <article class="saved-card">
              <span class="badge-cat" style="align-self:flex-start;">${escapeHtml(c.category)}</span>
              <h3 class="saved-card-title">${escapeHtml(c.title)}</h3>
              <p style="font-size:0.87rem; color:var(--ink-secondary);">${escapeHtml(c.ruleOfThumb)}</p>
              <div style="display:flex; gap:8px; margin-top:auto; padding-top:8px;">
                <button type="button" class="btn btn-primary btn-sm" data-open-saved="${escapeHtml(c.id)}">Open Guide</button>
                <button type="button" class="btn btn-ghost btn-sm" data-remove-saved="${escapeHtml(c.id)}">Remove</button>
              </div>
            </article>
          `).join('')}
        </div>`
      : '';

    const notesHtml = state.customNotes.length
      ? `
        <h2 class="saved-section-title">Your Custom Notes (${state.customNotes.length})</h2>
        <div class="saved-grid">
          ${state.customNotes.map((n) => `
            <article class="saved-card">
              <span class="badge-count">Personal note · ${new Date(n.createdAt).toLocaleDateString()}</span>
              <h3 class="saved-card-title">${escapeHtml(n.title)}</h3>
              <p style="font-size:0.9rem; color:var(--ink); white-space:pre-line;">${escapeHtml(n.note)}</p>
              <div style="margin-top:auto; padding-top:8px;">
                <button type="button" class="btn btn-ghost btn-sm" data-delete-note="${escapeHtml(n.id)}">Delete Note</button>
              </div>
            </article>
          `).join('')}
        </div>`
      : '';

    savedContainer.innerHTML = groupsHtml + notesHtml;

    savedContainer.querySelectorAll('[data-open-saved]').forEach((btn) => {
      btn.addEventListener('click', () => openCluster(btn.dataset.openSaved));
    });
    savedContainer.querySelectorAll('[data-remove-saved]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.savedIds.delete(btn.dataset.removeSaved);
        saveJson(SAVED_GROUPS_KEY, Array.from(state.savedIds));
        updateSavedBadge();
        renderSavedView();
        renderClusterStage();
        toast('Removed bookmark');
      });
    });
    savedContainer.querySelectorAll('[data-delete-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.customNotes = state.customNotes.filter((n) => n.id !== btn.dataset.deleteNote);
        saveJson(CUSTOM_NOTES_KEY, state.customNotes);
        updateSavedBadge();
        renderSavedView();
        toast('Deleted custom note');
      });
    });
  }

  exportSavedBtn.addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      savedGroups: CLUSTERS.filter((c) => state.savedIds.has(c.id)).map((c) => ({
        id: c.id, title: c.title, ruleOfThumb: c.ruleOfThumb
      })),
      customNotes: state.customNotes
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nuance-notebook.json';
    a.click();
    URL.revokeObjectURL(url);
    toast('Exported nuance-notebook.json');
  });

  // Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
    if (e.key === '/' && !isTyping) {
      e.preventDefault();
      if (state.view !== 'explore') switchView('explore');
      searchInput.focus();
      searchInput.select();
      return;
    }
    if (isTyping || state.view !== 'explore') return;

    if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      const cluster = getActiveCluster();
      if (cluster && idx < cluster.words.length) {
        state.activeWordIndex = idx;
        renderClusterStage();
      }
    } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      pickRandomCluster();
    }
  });

  // Shared API for sub-modules
  const appApi = {
    getClusters: () => CLUSTERS,
    openCluster,
    switchView,
    toast,
    saveCustomNote(noteObj) {
      state.customNotes.unshift(noteObj);
      saveJson(CUSTOM_NOTES_KEY, state.customNotes);
      updateSavedBadge();
      toast('Note saved to your notebook!');
    }
  };

  compareController = window.NuanceCompare?.initCompare(appApi);
  quizController = window.NuanceQuiz?.initQuiz(appApi);

  // Restore hash route if present
  const hashMatch = window.location.hash.match(/cluster=([^&]+)/);
  if (hashMatch) {
    const decoded = decodeURIComponent(hashMatch[1]);
    if (CLUSTERS.some((c) => c.id === decoded)) {
      state.activeClusterId = decoded;
    }
  }

  // Initial Render
  updateSavedBadge();
  renderCategories();
  renderClusterList();
  renderClusterStage();
})();
