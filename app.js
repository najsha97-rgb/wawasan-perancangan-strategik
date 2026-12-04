'use strict';

(() => {
  const DATA = window.WAWASAN_DATA;
  if (!DATA) return;

  const $ = id => document.getElementById(id);
  const STORE = {
    theme: 'wawasan_theme_v2',
    fs: 'wawasan_fs_v2',
    pos: 'wawasan_pos_v2',
    mode: 'wawasan_mode_v2',
    langMode: 'wawasan_lang_v6',
    tasykil: 'wawasan_tasykil_v6',
    bookmark: 'wawasan_bm_v2',
  };

  let curChIdx = 0;
  let curStIdx = 0;
  let viewMode = localStorage.getItem(STORE.mode) === 'chapter' ? 'chapter' : 'subtopic';
  let langMode = ['bilingual', 'arabic', 'malay'].includes(localStorage.getItem(STORE.langMode))
    ? localStorage.getItem(STORE.langMode)
    : 'bilingual';
  let showTasykil = localStorage.getItem(STORE.tasykil) !== '0';
  let fontSize = Number(localStorage.getItem(STORE.fs) || 1.05);
  let bookmarkKey = localStorage.getItem(STORE.bookmark) || '';
  let infoCatFilter = 'all';
  const quizState = new Map();

  function stripHarakat(text) {
    return String(text || '').replace(/[\u064B-\u065F\u0670]/g, '');
  }

  function fmtAr(text) {
    return showTasykil ? String(text || '') : stripHarakat(text);
  }

  const fnByNum = new Map(DATA.footnotes.map(f => [f.num, f]));

  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem(STORE.theme, t); } catch {}
  }

  function applyFontSize(val) {
    fontSize = Math.max(0.88, Math.min(1.40, Number(val.toFixed(2))));
    document.documentElement.style.setProperty('--reader-fs', `${fontSize}rem`);
    try { localStorage.setItem(STORE.fs, String(fontSize)); } catch {}
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatInlineHtml(text) {
    let html = escapeHtml(text);
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    html = html.replace(/\[(\d+)\]/g, (_, n) =>
      `<button type="button" class="fn-ref" data-fn="${n}" title="Klik untuk baca Nota Kaki [${n}]">[${n}]</button>`
    );
    return html;
  }

  function switchTab(target) {
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === target));
    document.querySelectorAll('.tab-panel').forEach(p => {
      const on = p.id === `panel-${target}`;
      p.hidden = !on;
      p.classList.toggle('active', on);
    });
  }

  function openFootnoteModal(num) {
    const fn = fnByNum.get(Number(num));
    if (!fn) return;
    $('fnDialogTitle').textContent = `Nota Kaki [${fn.num}]`;
    const badge = $('fnDialogBadge');
    badge.className = `fn-tag ${fn.origin === 'penulis' ? 'penulis' : 'penterjemah'}`;
    badge.textContent = fn.origin === 'penulis' ? 'Nota Asal Penulis' : 'Nota Penterjemah';
    $('fnDialogText').innerHTML = formatInlineHtml(fn.text);
    $('fnDialogChapter').textContent = `Lokasi: ${fn.chapter}`;
    $('fnDialog').showModal();
  }

  function openImageModal(src, title, caption) {
    $('imgDialogTitle').textContent = title;
    $('imgDialogSrc').src = src;
    $('imgDialogSrc').alt = title;
    $('imgDialogCap').textContent = caption || '';
    $('imgDialog').showModal();
  }

  function clampPos(ci, si) {
    const c = Math.max(0, Math.min(DATA.chapters.length - 1, Number(ci) || 0));
    const maxS = Math.max(0, DATA.chapters[c].subtopics.length - 1);
    const s = Math.max(0, Math.min(maxS, Number(si) || 0));
    return { c, s };
  }

  function getAdjacentPos(delta) {
    if (viewMode === 'chapter') {
      const nc = curChIdx + delta;
      if (nc < 0 || nc >= DATA.chapters.length) return null;
      return { c: nc, s: 0, label: DATA.chapters[nc].title };
    }
    const ch = DATA.chapters[curChIdx];
    if (delta < 0) {
      if (curStIdx > 0) {
        const st = ch.subtopics[curStIdx - 1];
        return { c: curChIdx, s: curStIdx - 1, label: `${st.num} · ${st.title}` };
      }
      if (curChIdx > 0) {
        const prevCh = DATA.chapters[curChIdx - 1];
        const sIdx = prevCh.subtopics.length - 1;
        const st = prevCh.subtopics[sIdx];
        return { c: curChIdx - 1, s: sIdx, label: `${st.num} · ${st.title}` };
      }
      return null;
    }
    if (curStIdx + 1 < ch.subtopics.length) {
      const st = ch.subtopics[curStIdx + 1];
      return { c: curChIdx, s: curStIdx + 1, label: `${st.num} · ${st.title}` };
    }
    if (curChIdx + 1 < DATA.chapters.length) {
      const nextCh = DATA.chapters[curChIdx + 1];
      const st = nextCh.subtopics[0];
      return { c: curChIdx + 1, s: 0, label: `${st.num} · ${st.title}` };
    }
    return null;
  }

  // ── HERO STATS ──────────────────────────────────────────────────────────
  function renderHeroStats() {
    const m = DATA.meta;
    const stats = [
      { v: m.totalWords.toLocaleString('en-US'), l: 'Patah Kata Disemak' },
      { v: m.totalSubtopics, l: 'Subtajuk Berasingan' },
      { v: m.totalFootnotes, l: 'Nota Kaki Interaktif' },
      { v: '2 + 8', l: 'Infografik & Aliran' },
      { v: m.totalQuotes, l: 'Mutiara Kata Arab-BM' },
      { v: m.totalGlossary, l: 'Glosari Istilah' },
    ];
    $('heroStats').innerHTML = stats.map(s =>
      `<div class="stat-pill"><strong>${s.v}</strong><span>${s.l}</span></div>`
    ).join('');
  }

  // ── TAB 1: SIDEBAR SCROLL MENU (BAB + SUBTAJUK SATU-SATU) ───────────────
  function renderSidebarNav() {
    const ul = $('chapterList');
    ul.innerHTML = DATA.chapters.map((ch, ci) => {
      const isCurCh = ci === curChIdx;
      return `
        <li class="chapter-group ${isCurCh ? 'active' : ''}">
          <button type="button" class="chapter-btn ${isCurCh ? 'active' : ''}" data-ch-idx="${ci}" aria-expanded="${isCurCh}">
            <span class="ch-btn-main">
              ${escapeHtml(ch.title)}
              <small>${ch.wordCount.toLocaleString('en-US')} kata · ${ch.footnoteNums.length} nota kaki</small>
            </span>
            <span class="ch-btn-count">${ch.subtopics.length} ${isCurCh ? '▾' : '▸'}</span>
          </button>
          <ul class="subtopic-nav-list" data-ch-idx="${ci}" ${isCurCh ? '' : 'hidden'}>
            ${ch.subtopics.map((st, si) => {
              const key = `${ch.id}:${st.id}`;
              const isAct = isCurCh && si === curStIdx;
              return `
                <li>
                  <button type="button" class="subtopic-nav-btn ${isAct ? 'active' : ''}" data-ch-idx="${ci}" data-st-idx="${si}">
                    <span class="st-num-pill">${escapeHtml(st.num)}</span>
                    <span>${escapeHtml(st.title)}${bookmarkKey === key ? ' ★' : ''}</span>
                  </button>
                </li>
              `;
            }).join('')}
          </ul>
        </li>
      `;
    }).join('');

    ul.querySelectorAll('.chapter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const ci = Number(btn.dataset.chIdx);
        if (ci === curChIdx) {
          const subUl = ul.querySelector(`.subtopic-nav-list[data-ch-idx="${ci}"]`);
          if (subUl) {
            const nextHidden = !subUl.hidden;
            subUl.hidden = nextHidden;
            btn.setAttribute('aria-expanded', String(!nextHidden));
          }
          return;
        }
        loadPosition(ci, 0, true);
      });
    });

    ul.querySelectorAll('.subtopic-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        loadPosition(Number(btn.dataset.chIdx), Number(btn.dataset.stIdx), true);
      });
    });

    // Keep active subtopic visible inside the scrollable sidebar
    const activeBtn = ul.querySelector('.subtopic-nav-btn.active');
    if (activeBtn) {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
  }

  function renderMsBlock(b) {
    if (b.type === 'h3') return `<h4>${escapeHtml(b.text)}</h4>`;
    if (b.type === 'quote') return `<blockquote>${formatInlineHtml(b.text)}</blockquote>`;
    return `<p>${formatInlineHtml(b.text)}</p>`;
  }

  function renderArBlock(b) {
    const txt = escapeHtml(fmtAr(b.ar || ''));
    if (b.type === 'h3') return `<h4>${txt}</h4>`;
    if (b.type === 'quote') return `<blockquote>${txt}</blockquote>`;
    return `<p>${txt}</p>`;
  }

  function renderSubtopicCardHtml(st, ch, indexInCh) {
    const arBlocks = Array.isArray(st.arabicBlocks) ? st.arabicBlocks : [];
    const hasAr = arBlocks.length > 0;
    const effectiveMode = (langMode !== 'malay' && !hasAr) ? 'malay' : langMode;

    let bodyContent = '';
    if (effectiveMode === 'malay') {
      bodyContent = `<div class="pane-malay">${st.blocks.map(renderMsBlock).join('')}</div>`;
    } else if (effectiveMode === 'arabic') {
      bodyContent = `<div class="pane-arabic arabic-solo" lang="ar" dir="rtl">${arBlocks.map(renderArBlock).join('')}</div>`;
    } else if (arBlocks.length === st.blocks.length) {
      // Paired row-by-row 1-to-1 alignment (Malay left | Arabic RTL right)
      bodyContent = `<div class="bilingual-stream">${st.blocks.map((mb, i) => `
        <div class="bilingual-pair">
          <div class="pane-malay">${renderMsBlock(mb)}</div>
          <div class="pane-arabic" lang="ar" dir="rtl">${renderArBlock(arBlocks[i])}</div>
        </div>
      `).join('')}</div>`;
    } else {
      // Side-by-side columns fallback if paragraph counts differ
      bodyContent = `
        <div class="bilingual-cols">
          <div class="pane-malay">${st.blocks.map(renderMsBlock).join('')}</div>
          <div class="pane-arabic" lang="ar" dir="rtl">${arBlocks.map(renderArBlock).join('')}</div>
        </div>
      `;
    }

    const summaryHtml = (effectiveMode !== 'arabic' && st.summary) ? `
      <details class="subtopic-summary-box">
        <summary>📌 Intisari Ringkas Subtajuk ${escapeHtml(st.num)}</summary>
        <p>${formatInlineHtml(st.summary)}</p>
        ${st.keyPoints?.length ? `<ul class="sum-kps">${st.keyPoints.map(k => `<li>${escapeHtml(k)}</li>`).join('')}</ul>` : ''}
      </details>
    ` : '';

    const titleMsHtml = effectiveMode !== 'arabic'
      ? `<h3 class="reading-box-title">${escapeHtml(st.title)}</h3>` : '';
    const titleArHtml = (st.titleAr && effectiveMode !== 'malay')
      ? `<div class="reading-box-title-ar" lang="ar" dir="rtl">${escapeHtml(fmtAr(st.titleAr))}</div>` : '';

    return `
      <div class="reading-box" id="${escapeHtml(st.id)}">
        <div class="reading-box-head">
          <div style="flex:1 1 240px;min-width:0">
            ${titleMsHtml}
            ${titleArHtml}
          </div>
          <span class="sub-num-badge">Subtajuk ${escapeHtml(st.num)} (${indexInCh + 1}/${ch.subtopics.length}) · ${st.wordCount.toLocaleString('en-US')} kata</span>
        </div>
        ${bodyContent}
        ${summaryHtml}
      </div>
    `;
  }

  function loadPosition(ci, si = 0, scrollTop = false) {
    const pos = clampPos(ci, si);
    curChIdx = pos.c;
    curStIdx = pos.s;
    const ch = DATA.chapters[curChIdx];
    const st = ch.subtopics[curStIdx];

    try { localStorage.setItem(STORE.pos, JSON.stringify({ c: curChIdx, s: curStIdx })); } catch {}
    renderSidebarNav();

    // Subtopic dropdown synced with active chapter
    const sel = $('subtopicSelect');
    sel.replaceChildren();
    ch.subtopics.forEach((item, idx) => {
      const opt = new Option(`${item.num} — ${item.title}`, String(idx));
      if (idx === curStIdx) opt.selected = true;
      sel.append(opt);
    });

    // Mode & Tasykil button labels
    $('btnViewMode').textContent = viewMode === 'subtopic' ? 'Paparan: Satu Subtajuk' : 'Paparan: Penuh Bab';
    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.langMode === langMode);
    });
    const tBtn = $('btnTasykil');
    if (tBtn) {
      tBtn.hidden = (langMode === 'malay');
      tBtn.classList.toggle('active-toggle', showTasykil);
      tBtn.setAttribute('aria-pressed', String(showTasykil));
      tBtn.textContent = showTasykil ? 'Tasykil: HIDUP' : 'Tasykil: UJI BACAAN';
    }

    // Bookmark UI
    const curKey = `${ch.id}:${st.id}`;
    $('btnBookmark').textContent = bookmarkKey === curKey ? '★ Ditanda' : '☆ Tanda';
    $('bookmarkBadge').hidden = !bookmarkKey;

    // Prev / Next state + labels
    const prevPos = getAdjacentPos(-1);
    const nextPos = getAdjacentPos(1);
    $('btnPrevCh').disabled = $('btnPrevChBot').disabled = !prevPos;
    $('btnNextCh').disabled = $('btnNextChBot').disabled = !nextPos;
    $('prevSubTitle').textContent = prevPos ? prevPos.label : 'Permulaan Kitab';
    $('nextSubTitle').textContent = nextPos ? nextPos.label : 'Penghujung Kitab';

    // Render Reader Body (Single Subtopic by default, or Full Chapter if toggled)
    const headerHtml = `
      <div class="ch-title-block">
        <div class="ch-kicker-row">
          <span class="ch-kicker">${escapeHtml(ch.title)}</span>
          <span class="ch-meta-chip">${viewMode === 'subtopic'
            ? `Subtajuk ${escapeHtml(st.num)} · ${curStIdx + 1} daripada ${ch.subtopics.length}`
            : `Paparan Penuh Bab (${ch.subtopics.length} subtajuk)`}</span>
        </div>
        <h2>${escapeHtml(viewMode === 'subtopic' ? st.title : ch.title)}</h2>
        ${ch.arabicTitle ? `<div class="ch-title-ar" lang="ar" dir="rtl">${escapeHtml(ch.arabicTitle)}</div>` : ''}
      </div>
    `;

    const contentHtml = viewMode === 'subtopic'
      ? renderSubtopicCardHtml(st, ch, curStIdx)
      : ch.subtopics.map((item, idx) => renderSubtopicCardHtml(item, ch, idx)).join('');

    const bodyEl = $('chapterBody');
    bodyEl.innerHTML = headerHtml + contentHtml;
    bodyEl.querySelectorAll('.fn-ref').forEach(btn => {
      btn.addEventListener('click', () => openFootnoteModal(btn.dataset.fn));
    });

    // Footnotes for current subtopic (or full chapter)
    const activeFns = viewMode === 'subtopic' ? st.footnoteNums : ch.footnoteNums;
    const fnBox = $('chapterFootnotesBox');
    if (activeFns && activeFns.length) {
      fnBox.hidden = false;
      fnBox.innerHTML = `<h4>Nota Kaki — ${escapeHtml(viewMode === 'subtopic' ? `Subtajuk ${st.num}: ${st.title}` : ch.title)}</h4>` +
        activeFns.map(n => {
          const f = fnByNum.get(n);
          if (!f) return '';
          const tagCls = f.origin === 'penulis' ? 'penulis' : 'penterjemah';
          const tagLbl = f.origin === 'penulis' ? 'Asal Penulis' : 'Penterjemah';
          return `<p class="fn-item"><strong>[${f.num}]</strong> <span class="fn-tag ${tagCls}">${tagLbl}</span> ${formatInlineHtml(f.text)}</p>`;
        }).join('');
    } else {
      fnBox.hidden = true;
    }

    if (scrollTop) {
      $('readerArticle').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function jumpToReader(ci, si) {
    switchTab('reader');
    loadPosition(ci, si, true);
  }

  function setupReaderSearch() {
    const inp = $('readerSearch');
    const box = $('searchResultsBox');
    inp.addEventListener('input', () => {
      const q = inp.value.trim().toLowerCase();
      if (q.length < 2) {
        box.hidden = true;
        box.replaceChildren();
        return;
      }
      const hits = [];
      DATA.chapters.forEach((ch, ci) => {
        ch.subtopics.forEach((st, si) => {
          if (hits.length >= 18) return;
          for (const b of st.blocks) {
            const pos = b.text.toLowerCase().indexOf(q);
            if (pos !== -1) {
              const start = Math.max(0, pos - 28);
              const snippet = (start > 0 ? '…' : '') + b.text.slice(start, start + 105) + '…';
              hits.push({ ci, si, label: `${st.num} · ${st.title}`, snippet });
              break;
            }
          }
        });
      });
      box.hidden = false;
      if (!hits.length) {
        box.innerHTML = '<div class="muted" style="padding:6px;font-size:0.8rem">Tiada padanan ditemui.</div>';
        return;
      }
      box.innerHTML = hits.map(h =>
        `<button type="button" class="search-hit" data-ci="${h.ci}" data-si="${h.si}"><strong>${escapeHtml(h.label)}</strong>${escapeHtml(h.snippet)}</button>`
      ).join('');
      box.querySelectorAll('.search-hit').forEach(btn => {
        btn.addEventListener('click', () => {
          loadPosition(Number(btn.dataset.ci), Number(btn.dataset.si), true);
          box.hidden = true;
        });
      });
    });
  }

  // ── TAB 2: INFOGRAFIK (2 POSTER LAMPIRAN + 8 MODUL URUTAN SUBTAJUK) ─────
  function renderInfographics() {
    const info = DATA.infographics;
    if (!info) return;

    const cats = [
      { id: 'all', label: `Semua Modul (${info.modules.length})` },
      { id: 'mukadimah', label: 'Mukadimah' },
      { id: 'bab1', label: 'Bab 1' },
      { id: 'bab2', label: 'Bab 2' },
      { id: 'bab3', label: 'Bab 3' },
      { id: 'bab4', label: 'Bab 4' },
      { id: 'bab5', label: 'Bab 5' },
      { id: 'bab6', label: 'Bab 6' },
      { id: 'penutup', label: 'Kulit Belakang' },
    ];

    const filteredMods = infoCatFilter === 'all'
      ? info.modules
      : info.modules.filter(m => m.cat === infoCatFilter);

    const mount = $('infographicsMount');
    mount.innerHTML = `
      <div class="hero-card">
        <div class="hero-ar" lang="ar" dir="rtl">خَرِيطَةُ الرُّؤَى التَّخْطِيطِيَّةِ وَالتَّسَلْسُلِ الرَّقْمِيِّ</div>
        <h2 style="text-align:center;margin:0 0 6px;font-size:1.32rem">Infografik Visual Lampiran &amp; Aliran Penomboran Subtajuk</h2>
        <p class="hero-sub">2 Poster Infografik Utama + 8 Modul Urutan &amp; Penomboran yang Dipautkan Terus kepada Bab dan Subtajuk Kitab</p>
      </div>

      <div class="section-head">
        <h2>Poster Infografik Visual Lampiran (2)</h2>
        <span class="muted" style="font-size:0.84rem">Klik gambar untuk paparan zum penuh</span>
      </div>

      <div class="poster-grid">
        ${info.posters.map(p => `
          <article class="poster-card">
            <div class="info-mod-title-row">
              <span class="info-mod-num">${escapeHtml(p.no)}</span>
              <div>
                <h3 style="margin:0;font-size:1rem;color:var(--navy)">${escapeHtml(p.title)}</h3>
                <span class="info-source-pill" style="margin-top:4px">📍 ${escapeHtml(p.sourceRef)}</span>
              </div>
            </div>
            <button type="button" class="poster-img-btn" data-zoom-src="${escapeHtml(p.src)}" data-zoom-title="${escapeHtml(p.title)}" data-zoom-cap="${escapeHtml(p.subtitle)}">
              <img src="${escapeHtml(p.src)}" alt="${escapeHtml(p.title)}" loading="lazy">
            </button>
            <p class="muted" style="margin:0;font-size:0.85rem">${escapeHtml(p.subtitle)}</p>
            <div class="poster-actions">
              <button type="button" class="btn-outline" data-zoom-src="${escapeHtml(p.src)}" data-zoom-title="${escapeHtml(p.title)}" data-zoom-cap="${escapeHtml(p.subtitle)}">🔍 Zum Penuh</button>
              <button type="button" class="btn-primary" data-jump-ch="${p.chIdx}" data-jump-st="${p.stIdx}">📖 Buka Bab Berkaitan →</button>
            </div>
          </article>
        `).join('')}
      </div>

      <div class="section-head">
        <h2>8 Modul Infografik Urutan &amp; Penomboran Mengikut Subtajuk</h2>
      </div>

      <div class="chips-row">
        ${cats.map(c => `<button type="button" class="chip-filter ${infoCatFilter === c.id ? 'active' : ''}" data-info-cat="${c.id}">${escapeHtml(c.label)}</button>`).join('')}
      </div>

      <div class="info-modules-stack">
        ${filteredMods.map(m => `
          <article class="info-mod-card">
            <div class="info-mod-head">
              <div class="info-mod-title-row">
                <span class="info-mod-num">${escapeHtml(m.no)}</span>
                <h3>${escapeHtml(m.title)}</h3>
              </div>
              <span class="badge-pill">${escapeHtml(m.badge)}</span>
            </div>
            <div class="info-source-bar">
              <span class="info-source-pill">📍 Sumber: ${escapeHtml(m.sourceLabel)}</span>
              <button type="button" class="btn-outline" data-jump-ch="${m.chIdx}" data-jump-st="${m.stIdx}">📖 Baca Subtajuk Ini →</button>
            </div>
            <p style="margin:0 0 8px;font-size:0.9rem">${escapeHtml(m.desc)}</p>
            <div class="info-steps-grid">
              ${m.steps.map(s => `
                <div class="info-step-box">
                  <div class="info-step-top">
                    <span class="step-circle">${escapeHtml(s.num)}</span>
                    <span class="step-subref">${escapeHtml(s.subRef)}</span>
                  </div>
                  <strong>${escapeHtml(s.title)}</strong>
                  <p>${escapeHtml(s.text)}</p>
                </div>
              `).join('')}
            </div>
          </article>
        `).join('')}
      </div>
    `;

    mount.querySelectorAll('[data-zoom-src]').forEach(btn => {
      btn.addEventListener('click', () => {
        openImageModal(btn.dataset.zoomSrc, btn.dataset.zoomTitle, btn.dataset.zoomCap);
      });
    });
    mount.querySelectorAll('[data-jump-ch]').forEach(btn => {
      btn.addEventListener('click', () => {
        jumpToReader(Number(btn.dataset.jumpCh), Number(btn.dataset.jumpSt));
      });
    });
    mount.querySelectorAll('[data-info-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        infoCatFilter = btn.dataset.infoCat;
        renderInfographics();
      });
    });
  }

  // ── TAB 3: SUMMARIES (51 SUBTOPICS STANDALONE + EXEC SUMMARY ON DEMAND) ─
  function renderSummaries() {
    const execBox = $('execSummaryBox');
    execBox.innerHTML = `
      <h3 style="margin-top:0;color:var(--navy)">Rumusan Eksekutif Keseluruhan Kitab</h3>
      ${DATA.executiveSummary.map(p => `<p>${formatInlineHtml(p)}</p>`).join('')}
      <div class="exec-pillars">
        ${DATA.executivePillars.map(p => `<div class="pillar-item"><strong>${escapeHtml(p.title)}</strong><p>${escapeHtml(p.desc)}</p></div>`).join('')}
      </div>
    `;

    const sel = $('sumChapterFilter');
    sel.replaceChildren(new Option(`Semua Bab (${DATA.meta.totalSubtopics} Subtopik)`, 'all'));
    for (const ch of DATA.chapters) {
      sel.append(new Option(`${ch.title} (${ch.subtopics.length})`, ch.id));
    }
    sel.append(new Option('📌 Rumusan Eksekutif Keseluruhan Kitab', 'exec'));

    const draw = () => {
      const chId = sel.value;
      const q = $('sumSearch').value.trim().toLowerCase();
      const mount = $('summariesMount');
      const heading = $('sumSectionHeading');

      if (chId === 'exec' && !q) {
        execBox.hidden = false;
        mount.hidden = true;
        mount.replaceChildren();
        if (heading) heading.textContent = 'Rumusan Eksekutif Keseluruhan Kitab';
        return;
      }

      execBox.hidden = true;
      mount.hidden = false;
      if (heading) {
        if (chId === 'all' || (chId === 'exec' && q)) {
          heading.textContent = `Ringkasan Menyeluruh Subtopik Bab (${DATA.meta.totalSubtopics})`;
        } else {
          const curCh = DATA.chapters.find(c => c.id === chId);
          heading.textContent = curCh ? `Ringkasan Subtopik — ${curCh.title}` : 'Ringkasan Subtopik Bab';
        }
      }

      const cards = [];
      DATA.chapters.forEach((ch, ci) => {
        if (chId !== 'all' && chId !== 'exec' && ch.id !== chId) return;
        ch.subtopics.forEach((st, si) => {
          const hay = `${ch.title} ${st.num} ${st.title} ${st.summary} ${(st.keyPoints || []).join(' ')}`.toLowerCase();
          if (q && !hay.includes(q)) return;
          cards.push(`
            <article class="sum-card">
              <div class="sum-card-top">
                <span class="sum-meta">${escapeHtml(ch.title)} · Subtajuk ${escapeHtml(st.num)}</span>
                <button type="button" class="btn-outline" style="padding:4px 10px;font-size:0.76rem" data-sum-ch="${ci}" data-sum-st="${si}">📖 Baca Teks →</button>
              </div>
              <h3>${escapeHtml(st.title)}</h3>
              <p>${formatInlineHtml(st.summary)}</p>
              ${st.keyPoints?.length ? `<ul class="sum-kps">${st.keyPoints.map(k => `<li>${escapeHtml(k)}</li>`).join('')}</ul>` : ''}
            </article>
          `);
        });
      });
      mount.innerHTML = cards.length ? cards.join('') : '<p class="muted">Tiada ringkasan sepadan.</p>';
      mount.querySelectorAll('[data-sum-ch]').forEach(btn => {
        btn.addEventListener('click', () => jumpToReader(Number(btn.dataset.sumCh), Number(btn.dataset.sumSt)));
      });
    };
    sel.addEventListener('change', draw);
    $('sumSearch').addEventListener('input', draw);
    draw();
  }

  // ── TAB 4: 30 QUOTES ────────────────────────────────────────────────────
  function renderQuotes() {
    const chSet = [...new Set(DATA.quotes.map(q => q.chapter))];
    const sel = $('quoteChapterFilter');
    sel.replaceChildren(new Option(`Semua Bab (${DATA.quotes.length})`, 'all'));
    for (const c of chSet) sel.append(new Option(c, c));

    const draw = () => {
      const cf = sel.value;
      const q = $('quoteSearch').value.trim().toLowerCase();
      const list = DATA.quotes.filter(it => {
        if (cf !== 'all' && it.chapter !== cf) return false;
        if (q && !`${it.title} ${it.chapter} ${it.ar} ${it.ms}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const mount = $('quotesMount');
      mount.innerHTML = list.map(it => `
        <article class="quote-card">
          <div class="quote-head">
            <strong>${String(it.no).padStart(2, '0')}. ${escapeHtml(it.title)}</strong>
            <span class="quote-ch">${escapeHtml(it.chapter)}</span>
          </div>
          <div class="quote-ar" lang="ar" dir="rtl">${escapeHtml(it.ar)}</div>
          <p class="quote-ms">“${escapeHtml(it.ms.replace(/^[“"]|[”"]$/g, ''))}”</p>
          <button type="button" class="quote-copy" data-qno="${it.no}">Salin Arab + BM</button>
        </article>
      `).join('') || '<p class="muted">Tiada mutiara kata sepadan.</p>';

      mount.querySelectorAll('.quote-copy').forEach(btn => {
        btn.addEventListener('click', async () => {
          const item = DATA.quotes.find(x => x.no === Number(btn.dataset.qno));
          if (!item) return;
          const clip = `${item.title} (${item.chapter})\n${item.ar}\n“${item.ms.replace(/^[“"]|[”"]$/g, '')}”\n— Syeikh Muhammad Ahmad al-Rasyid (Ru'an Takhtitiyyah)`;
          try {
            await navigator.clipboard.writeText(clip);
            showToast('Mutiara kata berjaya disalin!');
          } catch {
            showToast('Gagal salin ke papan klip.');
          }
        });
      });
    };
    sel.addEventListener('change', draw);
    $('quoteSearch').addEventListener('input', draw);
    draw();
  }

  // ── TAB 5: 30 GLOSSARY ──────────────────────────────────────────────────
  function renderGlossary() {
    const draw = () => {
      const q = $('glossarySearch').value.trim().toLowerCase();
      const list = DATA.glossary.filter(g => !q || `${g.termAr} ${g.translit} ${g.standard} ${g.context}`.toLowerCase().includes(q));
      $('glossaryMount').innerHTML = list.map(g => `
        <article class="gl-card">
          <div class="gl-ar" lang="ar" dir="rtl">${escapeHtml(g.termAr)}</div>
          <div class="gl-tr">${escapeHtml(g.translit)}</div>
          <span class="gl-std">${escapeHtml(g.standard)}</span>
          <p class="gl-ctx">${formatInlineHtml(g.context)}</p>
        </article>
      `).join('') || '<p class="muted">Tiada istilah sepadan.</p>';
    };
    $('glossarySearch').addEventListener('input', draw);
    draw();
  }

  // ── TAB 6: SUMBANGAN UMMAH FADHILAH, 8 TONGGAK KUASA NASIONAL & PBI ─────
  function renderUfPbi() {
    const uf = DATA.sumbanganUfPbi;
    $('ufpbiMount').innerHTML = `
      <div class="hero-card">
        <div class="hero-ar" lang="ar" dir="rtl">الأُمَّةُ الفَاضِلَةُ · القُوَّةُ الوَطَنِيَّةُ · الحَضَارَةُ الإِسْلَامِيَّةُ الجَدِيدَةُ</div>
        <h2 style="text-align:center;margin:0 0 6px;font-size:1.35rem">Sumbangan Ru’an Takhṭīṭiyyah kepada Ummah Fadhilah, Kuasa Nasional &amp; PBI</h2>
        <p class="hero-sub">${escapeHtml(uf.subtitle)}</p>
      </div>

      <section class="uf-card">
        <h3 style="margin-top:0;color:var(--emerald)">1. Kedudukan Strategik dalam Trajektori Intelektual al-Rasyid</h3>
        <p>${formatInlineHtml(uf.positioning)}</p>
      </section>

      <section class="uf-card">
        <h3 style="margin-top:0;color:var(--emerald)">2. Lima Teras Operasi Sumbangan Kitab</h3>
        <div class="exec-pillars">
          ${uf.fivePillars.map(p => `
            <div class="pillar-item">
              <strong>${escapeHtml(p.title)} <small class="muted">(${escapeHtml(p.chapterRef)})</small></strong>
              <ul class="sum-kps" style="margin-top:6px;color:var(--ink)">${p.points.map(pt => `<li>${formatInlineHtml(pt)}</li>`).join('')}</ul>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="uf-card">
        <h3 style="margin-top:0;color:var(--emerald)">3. Pemetaan Lapan (8) Tonggak Kuasa Nasional</h3>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>No.</th><th>Tonggak Kuasa Nasional</th><th>Peranan Strategik Ru’an Takhṭīṭiyyah</th><th>Mekanisme Operasi</th></tr></thead>
            <tbody>
              ${uf.eightKuasaNasional.map(k => `
                <tr>
                  <td><strong>${k.no}</strong></td>
                  <td><strong>${escapeHtml(k.tonggak)}</strong></td>
                  <td>${formatInlineHtml(k.peranan)}</td>
                  <td>${formatInlineHtml(k.mekanisme)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="uf-card">
        <h3 style="margin-top:0;color:var(--emerald)">4. Sumbangan kepada Gagasan Ummah Fadhilah (UF)</h3>
        <div class="exec-pillars">
          ${uf.ummahFadhilah.map((u, i) => `
            <div class="pillar-item">
              <strong>${i + 1}. ${escapeHtml(u.title)}</strong>
              <p>${formatInlineHtml(u.desc)}</p>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="uf-card">
        <h3 style="margin-top:0;color:var(--emerald)">5. Dua Belas (12) Anjakan Strategik Peradaban Baru Islam (PBI)</h3>
        <div class="pbi-grid">
          ${uf.pbiShifts.map(s => `
            <div class="pbi-chip">
              <strong>${String(s.no).padStart(2, '0')}. ${escapeHtml(s.title)}</strong>
              <p>${formatInlineHtml(s.desc)}</p>
            </div>
          `).join('')}
        </div>
      </section>

      <section class="uf-card" style="border-left:4px solid var(--gold);background:var(--gold-soft)">
        <h3 style="margin-top:0;color:var(--gold)">6. Kunci Amal Strategik</h3>
        <p><strong>Slogan Tindakan:</strong> <em>${escapeHtml(uf.actionKeys.slogan)}</em></p>
        <p><strong>Amal Haraki Individu:</strong> ${formatInlineHtml(uf.actionKeys.individu)}</p>
        <p style="margin-bottom:0"><strong>Amal Kolektif Organisasi:</strong> ${formatInlineHtml(uf.actionKeys.kolektif)}</p>
      </section>
    `;
  }

  // ── TAB 7: QUIZ (15 MCQs) ───────────────────────────────────────────────
  function renderQuiz() {
    const mount = $('quizMount');
    const updateScore = () => {
      let ok = 0;
      quizState.forEach((choice, qi) => { if (choice === DATA.quiz[qi].ans) ok++; });
      $('quizScorePill').textContent = `Skor: ${ok} / ${DATA.quiz.length}`;
    };

    mount.innerHTML = DATA.quiz.map((item, qi) => {
      const picked = quizState.has(qi) ? quizState.get(qi) : null;
      return `
        <article class="quiz-card">
          <p class="quiz-q">${qi + 1}. ${formatInlineHtml(item.q)}</p>
          <div class="quiz-opts">
            ${item.opts.map((opt, oi) => {
              let cls = 'quiz-opt';
              if (picked !== null) {
                if (oi === item.ans) cls += ' correct';
                else if (oi === picked) cls += ' wrong';
              }
              return `<button type="button" class="${cls}" data-qi="${qi}" data-oi="${oi}" ${picked !== null ? 'disabled' : ''}>${String.fromCharCode(65 + oi)}. ${formatInlineHtml(opt)}</button>`;
            }).join('')}
          </div>
          ${picked !== null ? `<div class="quiz-exp"><strong>${picked === item.ans ? '✅ Tepat!' : '❌ Kurang tepat.'}</strong> ${formatInlineHtml(item.exp)}</div>` : ''}
        </article>
      `;
    }).join('');

    mount.querySelectorAll('.quiz-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        quizState.set(Number(btn.dataset.qi), Number(btn.dataset.oi));
        renderQuiz();
      });
    });
    updateScore();
  }

  // ── TAB 8: FOOTNOTES MASTER ─────────────────────────────────────────────
  function renderFootnotesMaster() {
    const draw = () => {
      const orig = $('fnOriginFilter').value;
      const q = $('fnSearch').value.trim().toLowerCase();
      const list = DATA.footnotes.filter(f => {
        if (orig !== 'all' && f.origin !== orig) return false;
        if (q && !`${f.num} ${f.chapter} ${f.text}`.toLowerCase().includes(q)) return false;
        return true;
      });
      $('footnotesMount').innerHTML = list.map(f => `
        <div class="fn-row-card">
          <strong>[${f.num}]</strong>
          <span class="fn-tag ${f.origin === 'penulis' ? 'penulis' : 'penterjemah'}">${f.origin === 'penulis' ? 'Asal Penulis' : 'Penterjemah'}</span>
          <span class="muted" style="font-size:0.8rem">(${escapeHtml(f.chapter)})</span><br>
          <span>${formatInlineHtml(f.text)}</span>
        </div>
      `).join('') || '<p class="muted">Tiada nota kaki sepadan.</p>';
    };
    $('fnOriginFilter').addEventListener('change', draw);
    $('fnSearch').addEventListener('input', draw);
    draw();
  }

  // ── INIT ────────────────────────────────────────────────────────────────
  function init() {
    const savedTheme = localStorage.getItem(STORE.theme) || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(savedTheme);
    applyFontSize(fontSize);

    $('btnTheme').addEventListener('click', () => {
      applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });
    $('btnFontInc').addEventListener('click', () => applyFontSize(fontSize + 0.08));
    $('btnFontDec').addEventListener('click', () => applyFontSize(fontSize - 0.08));

    // Tabs
    document.querySelectorAll('.nav-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        switchTab(tab.dataset.tab);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    // Reader controls
    $('subtopicSelect').addEventListener('change', e => {
      const si = Number(e.target.value);
      if (Number.isNaN(si)) return;
      loadPosition(curChIdx, si, true);
    });

    $('btnViewMode').addEventListener('click', () => {
      viewMode = (viewMode === 'subtopic') ? 'chapter' : 'subtopic';
      try { localStorage.setItem(STORE.mode, viewMode); } catch {}
      loadPosition(curChIdx, curStIdx, false);
      showToast(viewMode === 'subtopic' ? 'Paparan satu subtajuk demi satu subtajuk aktif.' : 'Paparan penuh satu bab aktif.');
    });

    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        langMode = btn.dataset.langMode;
        try { localStorage.setItem(STORE.langMode, langMode); } catch {}
        loadPosition(curChIdx, curStIdx, false);
        const lbl = langMode === 'bilingual' ? 'Selari (Melayu + Arab)' : (langMode === 'arabic' ? 'Teks Arab Sahaja' : 'Bahasa Melayu Sahaja');
        showToast(`Mod paparan: ${lbl}`);
      });
    });

    $('btnTasykil').addEventListener('click', () => {
      showTasykil = !showTasykil;
      try { localStorage.setItem(STORE.tasykil, showTasykil ? '1' : '0'); } catch {}
      loadPosition(curChIdx, curStIdx, false);
      showToast(showTasykil ? 'Tasykil penuh (berbaris) diaktifkan.' : 'Mod Uji Bacaan (tanpa baris) diaktifkan.');
    });

    $('btnBookmark').addEventListener('click', () => {
      const ch = DATA.chapters[curChIdx];
      const st = ch.subtopics[curStIdx];
      const key = `${ch.id}:${st.id}`;
      bookmarkKey = (bookmarkKey === key) ? '' : key;
      try { localStorage.setItem(STORE.bookmark, bookmarkKey); } catch {}
      loadPosition(curChIdx, curStIdx, false);
      showToast(bookmarkKey ? `Subtajuk ${st.num} berjaya ditanda (★)!` : 'Penanda dibuang.');
    });

    const goPrev = () => { const p = getAdjacentPos(-1); if (p) loadPosition(p.c, p.s, true); };
    const goNext = () => { const p = getAdjacentPos(1); if (p) loadPosition(p.c, p.s, true); };
    $('btnPrevCh').addEventListener('click', goPrev);
    $('btnNextCh').addEventListener('click', goNext);
    $('btnPrevChBot').addEventListener('click', goPrev);
    $('btnNextChBot').addEventListener('click', goNext);

    $('btnResetQuiz').addEventListener('click', () => {
      quizState.clear();
      renderQuiz();
      showToast('Kuiz diset semula.');
    });

    // Backdrop close for both dialogs
    for (const dlgId of ['fnDialog', 'imgDialog']) {
      $(dlgId).addEventListener('click', e => {
        if (e.target === $(dlgId)) $(dlgId).close();
      });
    }

    // Restore last chapter & subtopic position
    try {
      const saved = JSON.parse(localStorage.getItem(STORE.pos) || 'null');
      if (saved && typeof saved === 'object') {
        const p = clampPos(saved.c, saved.s);
        curChIdx = p.c;
        curStIdx = p.s;
      }
    } catch {}

    renderHeroStats();
    loadPosition(curChIdx, curStIdx, false);
    setupReaderSearch();
    renderInfographics();
    renderSummaries();
    renderQuotes();
    renderGlossary();
    renderUfPbi();
    renderQuiz();
    renderFootnotesMaster();

    // Service Worker & PWA Install
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
    }
    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      $('btnInstall').hidden = false;
    });
    $('btnInstall').addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      $('btnInstall').hidden = true;
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
