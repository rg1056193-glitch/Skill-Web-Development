/* Contextual Nuance Quiz Engine ("Test Your Ear") */
(function () {
  const STATS_KEY = 'nuance_quiz_stats_v1';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function loadStats() {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return { streak: 0, answered: 0, correct: 0 };
  }

  function saveStats(stats) {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch { /* ignore */ }
  }

  function initQuiz(appApi) {
    const categorySelect = document.getElementById('quiz-category');
    const lengthSelect = document.getElementById('quiz-length');
    const restartBtn = document.getElementById('quiz-restart');
    const stage = document.getElementById('quiz-stage');
    const streakEl = document.getElementById('quiz-streak');
    const accuracyEl = document.getElementById('quiz-accuracy');
    const answeredEl = document.getElementById('quiz-answered');

    const clusters = appApi.getClusters();
    const categories = Array.from(new Set(clusters.map((c) => c.category)));
    categories.forEach((cat) => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      categorySelect.appendChild(opt);
    });

    let stats = loadStats();
    let roundQuestions = [];
    let currentIndex = 0;
    let roundCorrect = 0;
    let locked = false;

    function updateStatsUI() {
      streakEl.textContent = String(stats.streak);
      answeredEl.textContent = String(stats.answered);
      accuracyEl.textContent = stats.answered > 0
        ? `${Math.round((stats.correct / stats.answered) * 100)}%`
        : '—';
    }

    function buildPool() {
      const selectedCat = categorySelect.value;
      const all = [];
      clusters.forEach((c) => {
        if (selectedCat !== 'all' && c.category !== selectedCat) return;
        (c.quizzes || []).forEach((q) => {
          all.push({
            ...q,
            clusterId: c.id,
            clusterTitle: c.title,
            category: c.category,
            shuffledOptions: shuffle(q.options)
          });
        });
      });
      const shuffled = shuffle(all);
      const limitVal = lengthSelect.value;
      if (limitVal === 'all') return shuffled;
      return shuffled.slice(0, Number(limitVal) || 10);
    }

    function startRound() {
      roundQuestions = buildPool();
      currentIndex = 0;
      roundCorrect = 0;
      locked = false;
      updateStatsUI();
      renderQuestion();
    }

    function renderSummary() {
      const total = roundQuestions.length;
      const pct = total ? Math.round((roundCorrect / total) * 100) : 0;
      let verdict = 'Nice warm-up — revisit the nuance map for any tricky pairs!';
      if (pct === 100) verdict = 'Spotless ear! You nailed every shade of meaning.';
      else if (pct >= 80) verdict = 'Sharp editorial instincts — barely a nuance missed.';
      else if (pct >= 60) verdict = 'Solid foundation — a quick browse of the subtext lab will lock these in.';

      stage.innerHTML = `
        <div class="quiz-summary">
          <p class="eyebrow">Round Complete</p>
          <div class="quiz-summary-score">${roundCorrect} / ${total}</div>
          <p style="font-size:1.05rem; color:var(--ink); font-weight:600; margin-bottom:6px;">${pct}% accuracy this round</p>
          <p style="color:var(--ink-secondary); max-width:44ch; margin:0 auto 22px;">${escapeHtml(verdict)}</p>
          <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="summary-replay">Play Another Round</button>
            <button type="button" class="btn btn-secondary" id="summary-explore">Back to Explorer</button>
          </div>
        </div>
      `;
      document.getElementById('summary-replay').addEventListener('click', startRound);
      document.getElementById('summary-explore').addEventListener('click', () => appApi.switchView('explore'));
    }

    function renderQuestion() {
      if (!roundQuestions.length) {
        stage.innerHTML = `<div class="empty-state"><h3>No questions in this topic yet</h3><p>Try selecting "All categories".</p></div>`;
        return;
      }
      if (currentIndex >= roundQuestions.length) {
        renderSummary();
        return;
      }

      const q = roundQuestions[currentIndex];
      const progress = Math.round((currentIndex / roundQuestions.length) * 100);

      stage.innerHTML = `
        <div class="quiz-card">
          <div class="quiz-progress-track"><div class="quiz-progress-fill" style="width:${progress}%"></div></div>
          <div class="quiz-step-row">
            <span>Question ${currentIndex + 1} of ${roundQuestions.length}</span>
            <span>${escapeHtml(q.category)}</span>
          </div>
          <h2 class="quiz-prompt">${escapeHtml(q.prompt)}</h2>
          <p class="quiz-context">${escapeHtml(q.context)}</p>
          <div class="quiz-options">
            ${q.shuffledOptions
              .map(
                (opt) => `<button type="button" class="quiz-option" data-answer-opt="${escapeHtml(opt)}"><span>${escapeHtml(opt)}</span></button>`
              )
              .join('')}
          </div>
          <div id="quiz-feedback-slot"></div>
        </div>
      `;

      stage.querySelectorAll('[data-answer-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (locked) return;
          locked = true;
          const chosen = btn.dataset.answerOpt;
          const isCorrect = chosen === q.answer;

          stats.answered += 1;
          if (isCorrect) {
            stats.correct += 1;
            stats.streak += 1;
            roundCorrect += 1;
          } else {
            stats.streak = 0;
          }
          saveStats(stats);
          updateStatsUI();

          stage.querySelectorAll('[data-answer-opt]').forEach((b) => {
            b.disabled = true;
            if (b.dataset.answerOpt === q.answer) {
              b.classList.add('is-correct');
              b.insertAdjacentHTML('beforeend', '<span aria-hidden="true">✓</span>');
            } else if (b.dataset.answerOpt === chosen && !isCorrect) {
              b.classList.add('is-wrong');
              b.insertAdjacentHTML('beforeend', '<span aria-hidden="true">✕</span>');
            }
          });

          const isLast = currentIndex + 1 >= roundQuestions.length;
          const slot = document.getElementById('quiz-feedback-slot');
          slot.innerHTML = `
            <div class="quiz-feedback ${isCorrect ? 'is-right' : 'is-wrong'}">
              <strong>${isCorrect ? 'Exact match!' : `Best fit: “${escapeHtml(q.answer)}”`}</strong>
              <p style="margin-top:4px;">${escapeHtml(q.explanation)}</p>
              <div class="quiz-feedback-actions">
                <button type="button" class="btn btn-primary btn-sm" id="quiz-next-btn">${isLast ? 'See Score Summary →' : 'Next Question →'}</button>
                <button type="button" class="btn btn-secondary btn-sm" id="quiz-open-group">Inspect ${escapeHtml(q.clusterTitle.split(' vs.')[0])} group</button>
              </div>
            </div>
          `;
          document.getElementById('quiz-next-btn').addEventListener('click', () => {
            currentIndex += 1;
            locked = false;
            renderQuestion();
          });
          document.getElementById('quiz-open-group').addEventListener('click', () => {
            appApi.openCluster(q.clusterId);
          });
        });
      });
    }

    categorySelect.addEventListener('change', startRound);
    lengthSelect.addEventListener('change', startRound);
    restartBtn.addEventListener('click', startRound);

    return { startRound, ensureReady: () => { if (!roundQuestions.length) startRound(); } };
  }

  window.NuanceQuiz = { initQuiz };
})();
