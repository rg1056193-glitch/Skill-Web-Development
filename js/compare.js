/* Open Word Comparison Studio (Local Curated Cross-Lookup + Live Dictionary API) */
(function () {
  const QUICK_PAIRS = [
    'cheap, affordable, inexpensive',
    'curious, inquisitive, nosy',
    'brave, bold, reckless',
    'house, home, residence',
    'ambitious, driven, ruthless',
    'childish, childlike, youthful'
  ];

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function parseWords(raw) {
    const cleaned = raw.trim();
    if (!cleaned) return [];
    const parts = cleaned.includes(',')
      ? cleaned.split(',')
      : cleaned.split(/\s+vs\.?\s+|\s+/i);
    const seen = new Set();
    const result = [];
    for (const part of parts) {
      const w = part.trim().toLowerCase().replace(/[^a-z'-]/g, '');
      if (w && !seen.has(w)) {
        seen.add(w);
        result.push(w);
      }
      if (result.length === 4) break;
    }
    return result;
  }

  function findCuratedWord(word, clusters) {
    for (const c of clusters) {
      const found = c.words.find((w) => w.word.toLowerCase() === word.toLowerCase());
      if (found) return { wordData: found, cluster: c };
    }
    return null;
  }

  function findBestMatchingCluster(words, clusters) {
    let best = null;
    let bestHits = 0;
    for (const c of clusters) {
      const cWords = new Set(c.words.map((w) => w.word.toLowerCase()));
      const hits = words.filter((w) => cWords.has(w)).length;
      if (hits > bestHits) {
        bestHits = hits;
        best = c;
      }
    }
    return bestHits >= 2 ? { cluster: best, hits: bestHits } : null;
  }

  async function fetchDictionaryEntry(word) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (!res.ok) return null;
      const data = await res.json();
      const entry = Array.isArray(data) ? data[0] : null;
      if (!entry) return null;

      const phonetic = entry.phonetic || (entry.phonetics?.find((p) => p.text)?.text ?? '');
      const meanings = (entry.meanings || []).slice(0, 2).map((m) => {
        const def = m.definitions?.[0];
        return {
          pos: m.partOfSpeech,
          definition: def?.definition || '',
          example: def?.example || '',
          synonyms: (m.synonyms || []).slice(0, 6),
          antonyms: (m.antonyms || []).slice(0, 4)
        };
      });
      const allSynonyms = Array.from(
        new Set(
          (entry.meanings || []).flatMap((m) => [
            ...(m.synonyms || []),
            ...(m.definitions || []).flatMap((d) => d.synonyms || [])
          ])
        )
      ).slice(0, 10);

      return { word: entry.word || word, phonetic, meanings, allSynonyms };
    } catch {
      return null;
    }
  }

  function estimateWordStyle(word) {
    const syllables = Math.max(
      1,
      (word.toLowerCase().replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]{1,2}/g) || []).length
    );
    const len = word.length;
    if (syllables >= 4 || len >= 11) return 'Often formal / Latinate register';
    if (syllables === 1 && len <= 5) return 'Often punchy / everyday Anglo-Saxon feel';
    return 'Balanced / versatile register';
  }

  function initCompare(appApi) {
    const form = document.getElementById('compare-form');
    const input = document.getElementById('compare-input');
    const sampleBtn = document.getElementById('compare-sample-btn');
    const chipsWrap = document.getElementById('compare-quick-chips');
    const resultsWrap = document.getElementById('compare-results');

    chipsWrap.innerHTML = `<span class="quick-label">Try:</span>` + QUICK_PAIRS
      .map((pair) => `<button type="button" class="cat-pill" data-quick-pair="${escapeHtml(pair)}">${escapeHtml(pair)}</button>`)
      .join('');

    chipsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-quick-pair]');
      if (!btn) return;
      input.value = btn.dataset.quickPair;
      runCompare(input.value);
    });

    sampleBtn.addEventListener('click', () => {
      const sample = QUICK_PAIRS[Math.floor(Math.random() * QUICK_PAIRS.length)];
      input.value = sample;
      runCompare(sample);
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runCompare(input.value);
    });

    async function runCompare(rawText) {
      const words = parseWords(rawText);
      if (words.length < 2) {
        resultsWrap.innerHTML = `
          <div class="empty-state">
            <h3>Enter at least 2 words to compare</h3>
            <p>Separate them with commas, like <code>brave, bold, reckless</code>.</p>
          </div>`;
        return;
      }

      resultsWrap.innerHTML = `<div class="loading-pulse">Comparing <strong>${escapeHtml(words.join(', '))}</strong> — checking curated nuance notes and live dictionary entries…</div>`;

      const clusters = appApi.getClusters();
      const match = findBestMatchingCluster(words, clusters);

      // Lookup local curated matches + live dictionary entries in parallel
      const enriched = await Promise.all(
        words.map(async (w) => {
          const curated = findCuratedWord(w, clusters);
          const apiData = await fetchDictionaryEntry(w);
          return { word: w, curated, apiData };
        })
      );

      // Compute shared synonyms between API entries
      const synCount = new Map();
      enriched.forEach((item) => {
        const set = new Set((item.apiData?.allSynonyms || []).map((s) => s.toLowerCase()));
        set.forEach((s) => synCount.set(s, (synCount.get(s) || 0) + 1));
      });
      const sharedSyns = [...synCount.entries()].filter(([, n]) => n >= 2).map(([s]) => s).slice(0, 8);

      const bannerHtml = match
        ? `
          <div class="overlap-banner">
            <div>
              <strong>Curated deep-dive available!</strong>
              <p style="font-size:0.88rem; color:var(--ink-secondary); margin-top:2px;">We have a full nuance map, subtext swap tester, and quiz for <em>${escapeHtml(match.cluster.title)}</em>.</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-jump-cluster="${escapeHtml(match.cluster.id)}">Open Full Guide →</button>
          </div>`
        : '';

      const cardsHtml = enriched
        .map((item, idx) => {
          const color = window.NuanceMap.WORD_COLORS[idx % 4];
          const c = item.curated?.wordData;
          const api = item.apiData;
          const phonetic = c?.phonetic || api?.phonetic || '';
          const posBadge = c?.pos || api?.meanings?.[0]?.pos || 'word';

          const curatedBlock = c
            ? `
              <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
                <span class="tone-pill tone-${escapeHtml(c.connotation)}">${escapeHtml(c.connotation)}</span>
                <span class="badge-cat">${escapeHtml(posBadge)}</span>
              </div>
              <p class="word-short-tag">${escapeHtml(c.shortTag)}</p>
              <p class="compare-def">${escapeHtml(c.coreMeaning)}</p>
              <div class="example-box is-good">
                <span class="example-tag">Nuance guide example</span>
                ${escapeHtml(c.exampleGood)}
              </div>
              <p style="font-size:0.82rem; color:var(--ink-secondary);"><strong>Subtle pitfall:</strong> ${escapeHtml(c.avoidWhen)}</p>
            `
            : '';

          const apiBlock = api
            ? api.meanings
                .map(
                  (m) => `
                  <div style="padding-top:8px; border-top:1px dashed var(--border);">
                    <span style="font-family:var(--font-mono); font-size:0.68rem; text-transform:uppercase; color:var(--ink-muted);">${escapeHtml(m.pos)}</span>
                    <p class="compare-def" style="margin-top:2px;">${escapeHtml(m.definition)}</p>
                    ${m.example ? `<p class="compare-example" style="margin-top:6px;">“${escapeHtml(m.example)}”</p>` : ''}
                  </div>`
                )
                .join('')
            : !c
              ? `<p style="font-size:0.87rem; color:var(--ink-muted);">Live dictionary lookup is unavailable right now (offline or word not found). You can still record your own nuance distinction below.</p>`
              : '';

          const synList = api?.allSynonyms?.length
            ? `<div class="collocation-wrap">${api.allSynonyms.slice(0, 5).map((s) => `<span class="colloc-chip">${escapeHtml(s)}</span>`).join('')}</div>`
            : c?.collocations?.length
              ? `<div class="collocation-wrap">${c.collocations.map((s) => `<span class="colloc-chip">${escapeHtml(s)}</span>`).join('')}</div>`
              : '';

          return `
            <article class="compare-card" style="border-top: 3.5px solid ${color};">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                  <h2 class="compare-card-title">${escapeHtml(item.word)}</h2>
                  ${!c ? `<span class="badge-count">${escapeHtml(posBadge)}</span>` : ''}
                </div>
                ${phonetic ? `<div class="word-phonetic">${escapeHtml(phonetic)}</div>` : ''}
              </div>
              ${curatedBlock}
              ${!c ? `<p style="font-size:0.8rem; color:var(--ink-muted); font-family:var(--font-mono);">${escapeHtml(estimateWordStyle(item.word))}</p>` : ''}
              ${apiBlock}
              ${synList}
            </article>
          `;
        })
        .join('');

      const sharedHtml = sharedSyns.length
        ? `<div class="spectrum-card" style="margin-bottom:20px;">
            <div class="spectrum-title"><span>Shared Dictionary Overlap</span><span>Synonyms in common</span></div>
            <div class="collocation-wrap" style="padding-top:0;">${sharedSyns.map((s) => `<span class="colloc-chip">${escapeHtml(s)}</span>`).join('')}</div>
          </div>`
        : '';

      resultsWrap.innerHTML = `
        ${bannerHtml}
        <div class="compare-grid">${cardsHtml}</div>
        ${sharedHtml}
        <div class="note-builder">
          <h3 class="panel-title">Save your own nuance note</h3>
          <p class="panel-subtitle">Write a quick rule of thumb for <strong>${escapeHtml(words.join(' vs. '))}</strong> to keep in your Saved notebook.</p>
          <textarea id="custom-note-text" class="note-textarea" placeholder="e.g. Use the first word casually, the second in formal emails, and the third only when criticizing…"></textarea>
          <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="save-custom-note-btn">Save to Notebook</button>
            <span style="font-size:0.8rem; color:var(--ink-muted);">Stored privately in your browser (localStorage).</span>
          </div>
        </div>
      `;

      const jumpBtn = resultsWrap.querySelector('[data-jump-cluster]');
      if (jumpBtn) {
        jumpBtn.addEventListener('click', () => {
          appApi.openCluster(jumpBtn.dataset.jumpCluster);
        });
      }

      document.getElementById('save-custom-note-btn')?.addEventListener('click', () => {
        const noteText = document.getElementById('custom-note-text').value.trim();
        if (!noteText) {
          appApi.toast('Write a short nuance note first!');
          return;
        }
        appApi.saveCustomNote({
          id: `note-${Date.now()}`,
          words,
          title: words.join(' vs. '),
          note: noteText,
          createdAt: new Date().toISOString()
        });
        document.getElementById('custom-note-text').value = '';
      });
    }

    return { runCompare };
  }

  window.NuanceCompare = { initCompare };
})();
