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
    bookmarks: 'wawasan_bms_v7',
    legacyBookmark: 'wawasan_bm_v2',
    arVoice: 'wawasan_ar_voice_v7',
    ttsRate: 'wawasan_tts_rate_v7',
    quizAnswers: 'wawasan_quiz_v2',
    quizGroup: 'wawasan_quiz_group_v1',
  };

  function safeJsonParse(str, fallback) {
    try { return JSON.parse(str); } catch { return fallback; }
  }

  let curChIdx = 0;
  let curStIdx = 0;
  let viewMode = localStorage.getItem(STORE.mode) === 'chapter' ? 'chapter' : 'subtopic';
  let langMode = ['bilingual', 'arabic', 'malay'].includes(localStorage.getItem(STORE.langMode))
    ? localStorage.getItem(STORE.langMode)
    : 'bilingual';
  let showTasykil = localStorage.getItem(STORE.tasykil) !== '0';
  let fontSize = Number(localStorage.getItem(STORE.fs) || 1.05);
  let bookmarks = loadBookmarks();
  let selectedArVoice = localStorage.getItem(STORE.arVoice) || '';
  let ttsRate = Number(localStorage.getItem(STORE.ttsRate) || 0.95);
  let ttsSessionId = 0;
  let isSpeakingSubtopic = false;
  let speakingQuoteNo = null;
  let infoCatFilter = 'all';
  let quizAnswers = safeJsonParse(localStorage.getItem(STORE.quizAnswers) || '{}', {}) || {};
  let quizGroup = localStorage.getItem(STORE.quizGroup) || 'ch0_mukadimah';
  let quizShowQuestions = false;
  let quizRevealSchema = false;
  let readerQuizSchema = false;
  let quizMatchDraft = {};
  let quizTfDraft = {};
  let quizMultiDraft = {};
  let quizFillDraft = {};

  function loadBookmarks() {
    try {
      const raw = localStorage.getItem(STORE.bookmarks);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.filter(x => typeof x === 'string');
      }
      const legacy = localStorage.getItem(STORE.legacyBookmark);
      return legacy ? [legacy] : [];
    } catch {
      return [];
    }
  }

  function saveBookmarks() {
    try { localStorage.setItem(STORE.bookmarks, JSON.stringify(bookmarks)); } catch {}
    syncBookmarkCounters();
  }

  function syncBookmarkCounters() {
    const n = bookmarks.length;
    if ($('bmCountBadge')) $('bmCountBadge').textContent = String(n);
    if ($('bookmarkBadge')) {
      $('bookmarkBadge').textContent = `★ ${n}`;
      $('bookmarkBadge').hidden = n === 0;
    }
  }

  function stripHarakat(text) {
    return String(text || '').replace(/[\u064B-\u065F\u0670]/g, '');
  }

  function normalizeSearchText(text) {
    return stripHarakat(text)
      .replace(/\u0640/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[āĀ]/g, 'a')
      .replace(/[īĪ]/g, 'i')
      .replace(/[ūŪ]/g, 'u')
      .replace(/[ṣṢ]/g, 's')
      .replace(/[ḍḌ]/g, 'd')
      .replace(/[ṭṬ]/g, 't')
      .replace(/[ẓẒ]/g, 'z')
      .replace(/[ḥḤ]/g, 'h')
      .replace(/[‘’'ʻ`]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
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

  function formatArHtml(text) {
    const html = escapeHtml(fmtAr(text));
    return html.replace(/(﴿[^﴾]+﴾)/g, '<span class="quran-verse">$1</span>');
  }

  const mobileMq = window.matchMedia('(max-width: 1024px)');
  let lastSidebarTrigger = null;

  function setOutsideDrawerInert(isInert) {
    ['header.topbar', 'main#mainRoot', 'footer.site-footer'].forEach(sel => {
      const el = document.querySelector(sel);
      if (el) el.inert = isInert;
    });
  }

  function syncSidebarMount() {
    const sb = $('readerSidebar');
    const backdrop = $('sidebarBackdrop');
    const layout = document.querySelector('#panel-reader .reader-layout');
    const article = $('readerArticle');
    if (!sb || !backdrop || !layout || !article) return;

    if (mobileMq.matches) {
      if (sb.parentElement !== document.body) {
        document.body.appendChild(backdrop);
        document.body.appendChild(sb);
      }
      sb.setAttribute('role', 'dialog');
      if (sb.classList.contains('collapsed-mobile')) sb.inert = true;
    } else {
      closeMobileSidebar(false);
      sb.removeAttribute('role');
      sb.removeAttribute('aria-modal');
      sb.inert = false;
      if (sb.parentElement !== layout) {
        layout.insertBefore(sb, article);
        layout.insertBefore(backdrop, article);
      }
    }
  }

  function openMobileSidebar(triggerEl) {
    const sb = $('readerSidebar');
    const backdrop = $('sidebarBackdrop');
    const btn = $('btnToggleMobileMenu');
    const hdrBtn = $('headerMenuBtn');
    const chev = $('mobileMenuChevron');
    const closeBtn = $('closeSidebarBtn');
    if (!sb || !backdrop) return;
    if (triggerEl instanceof Element) lastSidebarTrigger = triggerEl;
    if (mobileMq.matches) syncSidebarMount();
    sb.inert = false;
    sb.classList.remove('collapsed-mobile');
    backdrop.classList.remove('hidden');
    if (mobileMq.matches) {
      sb.setAttribute('aria-modal', 'true');
      setOutsideDrawerInert(true);
      document.body.classList.add('drawer-open');
    }
    if (btn) btn.setAttribute('aria-expanded', 'true');
    if (hdrBtn) hdrBtn.setAttribute('aria-expanded', 'true');
    if (chev) chev.textContent = '▴';
    if (closeBtn) closeBtn.focus();
  }

  function closeMobileSidebar(restoreFocus = true) {
    const sb = $('readerSidebar');
    const backdrop = $('sidebarBackdrop');
    const btn = $('btnToggleMobileMenu');
    const hdrBtn = $('headerMenuBtn');
    const chev = $('mobileMenuChevron');
    if (!sb) return;
    const wasOpen = !sb.classList.contains('collapsed-mobile');
    sb.classList.add('collapsed-mobile');
    sb.removeAttribute('aria-modal');
    if (backdrop) backdrop.classList.add('hidden');
    setOutsideDrawerInert(false);
    document.body.classList.remove('drawer-open');
    if (mobileMq.matches) sb.inert = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (hdrBtn) hdrBtn.setAttribute('aria-expanded', 'false');
    if (chev) chev.textContent = '▾';
    const targetBtn = (lastSidebarTrigger && document.contains(lastSidebarTrigger))
      ? lastSidebarTrigger
      : (hdrBtn || btn);
    if (wasOpen && restoreFocus && targetBtn && mobileMq.matches) {
      targetBtn.focus();
    }
  }

  function setupDrawerSwipeGesture() {
    const sb = $('readerSidebar');
    if (!sb) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    sb.addEventListener('touchstart', e => {
      if (!mobileMq.matches || sb.classList.contains('collapsed-mobile') || e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    sb.addEventListener('touchend', e => {
      if (!tracking || e.changedTouches.length !== 1) return;
      tracking = false;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      if (dx < -56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        closeMobileSidebar(true);
      }
    }, { passive: true });
  }

  // ── ARABIC TTS ENGINE ──────────────────────────────────────────────────
  function getVoiceScore(v) {
    const name = (v.name || '').toLowerCase();
    const lang = (v.lang || '').toLowerCase().replace('_', '-');
    const isOnline = /online|natural/.test(name);
    if (/hamed/.test(name) && isOnline) return 1;
    if (/zariyah|salma|shakir|bassel|hamdan|omar|layla/.test(name) && isOnline) return 2;
    if (isOnline) return 3;
    if (/maged|tarik|laila/.test(name)) return 4;
    if (/google/.test(name)) return 5;
    if (/hamed/.test(name)) return 6;
    if (/naayf|zariyah|salma|shakir/.test(name)) return 7;
    if (lang === 'ar-sa') return 8;
    return 9;
  }

  function getArabicVoices() {
    if (!('speechSynthesis' in window)) return [];
    return window.speechSynthesis.getVoices()
      .filter(v => {
        const lang = (v.lang || '').toLowerCase().replace('_', '-');
        const name = (v.name || '').toLowerCase();
        return lang.startsWith('ar') || /arabic|hamed|zariyah|shakir|naayf|tariq|salma/.test(name);
      })
      .sort((a, b) => getVoiceScore(a) - getVoiceScore(b));
  }

  function pickArabicVoice() {
    const list = getArabicVoices();
    if (!list.length) return null;
    if (selectedArVoice) {
      const match = list.find(v => v.name === selectedArVoice);
      if (match) return match;
    }
    return list[0];
  }

  function syncSpeakButtons() {
    const btn = $('btnSpeakSubtopic');
    if (btn) {
      btn.textContent = isSpeakingSubtopic ? '⏹ Henti Bacaan' : '🔊 Dengar Arab';
      btn.classList.toggle('active-toggle', isSpeakingSubtopic);
    }
    document.querySelectorAll('.quote-speak').forEach(b => {
      const active = speakingQuoteNo === Number(b.dataset.qno);
      b.textContent = active ? '⏹ Henti' : '🔊 Dengar';
      b.classList.toggle('active-toggle', active);
    });
  }

  const R2_AUDIO_BASE = 'https://pub-b787df2470f24616a37ee7897414a45b.r2.dev/12-wawasan-strategik';
  let r2AudioKeys = new Set();
  const ttsAudio = new Audio();
  ttsAudio.preload = 'auto';

  async function loadR2AudioManifest() {
    try {
      const resp = await fetch(`${R2_AUDIO_BASE}/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const payload = await resp.json();
      if (payload && Array.isArray(payload.keys)) {
        r2AudioKeys = new Set(payload.keys);
        renderVoiceBar();
      }
    } catch (_) {}
  }

  function stopR2Audio() {
    ttsAudio.onended = null;
    ttsAudio.onerror = null;
    try {
      ttsAudio.pause();
      if (ttsAudio.getAttribute('src')) {
        ttsAudio.removeAttribute('src');
        ttsAudio.load();
      }
    } catch (_) {}
  }

  function stopArabicSpeech() {
    ttsSessionId++;
    isSpeakingSubtopic = false;
    speakingQuoteNo = null;
    stopR2Audio();
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    syncSpeakButtons();
  }

  function isBasmalahText(text) {
    const plain = stripHarakat(String(text || '')).replace(/[^\u0621-\u064A\s]/g, '').trim();
    return plain === 'بسم الله الرحمن الرحيم' || plain === 'بسم الله الرحمان الرحيم';
  }

  function cleanTtsArabic(raw, isOnlineNeural = false) {
    let s = String(raw || '')
      .replace(/[\u0640\u06D6-\u06ED\u06DD﴿﴾۝«»*•\[\]()]/g, ' ')
      .replace(/\u0671/g, '\u0627')
      .replace(/إِلَ?\u0670ه/g, 'إِلَاه')
      .replace(/\u0649\u0670/g, '\u0649')
      .replace(/([\u064B-\u0650])\u0651/g, '\u0651$1')
      .replace(/\u0627\u0644\u0631\u0651\u064E\u062D\u0652\u0645\u064E?\u0670\u0646([\u064E\u064F\u0650]?)/g, isOnlineNeural ? 'الرَّحْمَن$1' : 'الرَّحْمَان$1')
      .replace(/\u064E?\u0670/g, '\u064E')
      .replace(/\u0627\u064B/g, '\u064B\u0627')
      .replace(/\.{2,}|—|–/g, '، ')
      .replace(/([،؛:؟!.])([^\s])/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();

    if (isBasmalahText(s)) {
      s = isOnlineNeural
        ? 'بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمْ.'
        : 'بِسْمِ اللَّهِ الرَّحْمَانِ الرَّحِيمْ.';
    }

    if (!isOnlineNeural) {
      s = s
        .replace(/\u0629\u064B(?=\s+[\u0621-\u064A])/g, '\u062A\u064B\u0627')
        .replace(/\u0629([\u064E\u064F\u0650\u064C\u064D])(?=\s+[\u0621-\u064A])/g, '\u062A$1');
    }
    return s;
  }

  function splitSpeechChunks(text, isOnlineNeural = false) {
    const cleaned = cleanTtsArabic(text, isOnlineNeural);
    if (!cleaned) return [];
    const parts = cleaned.split(/(?<=[.!?؟،؛:])\s+/);
    const out = [];
    for (const p of parts) {
      if (p.length <= 155) {
        out.push(p);
      } else {
        const words = p.split(' ');
        let buf = '';
        for (const w of words) {
          if ((buf + ' ' + w).length > 150) {
            if (buf) out.push(buf.trim());
            buf = w;
          } else {
            buf = buf ? `${buf} ${w}` : w;
          }
        }
        if (buf) out.push(buf.trim());
      }
    }
    return out;
  }

  function speakArabicTexts(texts, modeInfo, audioKeys = []) {
    const canR2 = k => Boolean(k && r2AudioKeys.has(k));
    const hasAnyR2 = (audioKeys || []).some(canR2);
    if (!hasAnyR2 && !('speechSynthesis' in window)) {
      showToast('Pelayar ini tidak menyokong bacaan suara Arab.');
      return;
    }
    const voice = pickArabicVoice();
    let currentArabicUtterance = null;
    const synth = ('speechSynthesis' in window) ? window.speechSynthesis : null;
    const wasBusy = synth ? (synth.speaking || synth.pending) : false;
    stopArabicSpeech();
    const isOnlineNeural = !!(voice && /online|natural/i.test(voice.name || ''));
    const queue = [];
    texts.forEach((t, idx) => {
      const k = audioKeys[idx];
      if (canR2(k)) {
        queue.push({ audioUrl: `${R2_AUDIO_BASE}/${encodeURIComponent(k)}.mp3`, fallbackText: t });
      } else {
        splitSpeechChunks(t, isOnlineNeural).forEach(c => queue.push({ text: c }));
      }
    });
    if (!queue.length) return;

    const myId = ++ttsSessionId;
    if (modeInfo.type === 'subtopic') isSpeakingSubtopic = true;
    if (modeInfo.type === 'quote') speakingQuoteNo = modeInfo.qno;
    syncSpeakButtons();

    let idx = 0;
    const next = () => {
      if (myId !== ttsSessionId || idx >= queue.length) {
        currentArabicUtterance = null;
        if (myId === ttsSessionId) {
          isSpeakingSubtopic = false;
          speakingQuoteNo = null;
          syncSpeakButtons();
        }
        return;
      }
      const item = queue[idx++];
      if (item.audioUrl) {
        stopR2Audio();
        ttsAudio.src = item.audioUrl;
        ttsAudio.playbackRate = ttsRate || 0.95;
        ttsAudio.onended = () => { if (myId === ttsSessionId) next(); };
        ttsAudio.onerror = () => {
          if (myId !== ttsSessionId) return;
          const fb = item.fallbackText ? splitSpeechChunks(item.fallbackText, isOnlineNeural) : [];
          if (fb.length && synth && getArabicVoices().length) {
            queue.splice(idx, 0, ...fb.map(c => ({ text: c })));
            next();
            return;
          }
          stopArabicSpeech();
          showToast('Gagal memuat audio Arab dari R2 — semak sambungan internet.');
        };
        const p = ttsAudio.play();
        if (p && typeof p.catch === 'function') p.catch(() => { if (ttsAudio.onerror) ttsAudio.onerror(); });
        return;
      }
      if (!synth) { stopArabicSpeech(); return; }
      const chunkText = item.text;
      const u = new SpeechSynthesisUtterance(chunkText);
      currentArabicUtterance = u;
      if (voice) u.voice = voice;
      u.lang = (voice && voice.lang) ? voice.lang : 'ar-SA';
      u.rate = isBasmalahText(chunkText) ? Math.min(ttsRate, 0.88) : ttsRate;
      u.onend = next;
      u.onerror = e => {
        if (currentArabicUtterance === u) currentArabicUtterance = null;
        if (myId !== ttsSessionId) return;
        if (e && (e.error === 'canceled' || e.error === 'interrupted')) return;
        stopArabicSpeech();
        showToast('Suara Arab gagal dimainkan. Guna Chrome, Firefox atau Edge (elak Samsung/Mi Browser) & aktifkan pek Arabic di Tetapan TTS telefon.');
      };
      try { if (synth.paused) synth.resume(); } catch {}
      synth.speak(u);
    };
    if (queue[0].audioUrl || !wasBusy) { next(); } else { setTimeout(next, 60); }
  }

  function renderVoiceBar() {
    const bar = $('arVoiceBar');
    if (!bar) return;
    const voices = getArabicVoices();
    const chosen = pickArabicVoice();
    const hasR2 = r2AudioKeys.size > 0;
    if ((!('speechSynthesis' in window) && !hasR2) || langMode === 'malay') {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    if (!voices.length && !hasR2) {
      bar.innerHTML = '<span>ℹ️ Untuk bacaan Arab lancar, guna <strong>Chrome</strong>, <strong>Firefox</strong> atau <strong>Edge</strong> (<em>Samsung / Mi Browser</em> lazimnya menyekat TTS) &amp; aktifkan pek Arab di Tetapan peranti.</span>';
      return;
    }
    const opts = voices.length
      ? voices.map(v => {
          const label = v.name.replace(/Microsoft |Online \(Natural\) - /g, '');
          const sel = chosen && v.name === chosen.name ? 'selected' : '';
          return `<option value="${escapeHtml(v.name)}" ${sel}>${escapeHtml(label)} (${escapeHtml(v.lang)})</option>`;
        }).join('')
      : `<option value="">Audio Awan R2 (Hamed ar-SA · ${r2AudioKeys.size} segmen)</option>`;
    const rates = [0.85, 0.95, 1.1];
    const rateOpts = rates.map(r => `<option value="${r}" ${ttsRate === r ? 'selected' : ''}>${r === 0.85 ? 'Perlahan' : r === 0.95 ? 'Biasa' : 'Pantas'} (${r}x)</option>`).join('');
    bar.innerHTML = `
      <span>🎙️ <strong>Suara Arab:</strong></span>
      <select id="selArVoice" aria-label="Pilih suara Arab">${opts}</select>
      <select id="selArRate" aria-label="Kelajuan bacaan">${rateOpts}</select>
    `;
    $('selArVoice').addEventListener('change', e => {
      selectedArVoice = e.target.value;
      try { localStorage.setItem(STORE.arVoice, selectedArVoice); } catch {}
    });
    $('selArRate').addEventListener('change', e => {
      ttsRate = Number(e.target.value) || 0.95;
      try { localStorage.setItem(STORE.ttsRate, String(ttsRate)); } catch {}
      if (ttsAudio && !ttsAudio.paused) ttsAudio.playbackRate = ttsRate;
    });
  }

  function openBookmarksModal() {
    const listEl = $('bmDialogList');
    if (!bookmarks.length) {
      listEl.innerHTML = '<p class="muted" style="margin:6px 0">Belum ada subtajuk yang ditanda. Klik butang <strong>☆ Tanda</strong> di mana-mana subtajuk untuk menyimpannya di sini.</p>';
    } else {
      listEl.innerHTML = bookmarks.map(key => {
        const [cid, sid] = key.split(':');
        const ci = DATA.chapters.findIndex(c => c.id === cid);
        if (ci < 0) return '';
        const ch = DATA.chapters[ci];
        const si = ch.subtopics.findIndex(s => s.id === sid);
        if (si < 0) return '';
        const st = ch.subtopics[si];
        return `
          <div class="bm-row">
            <button type="button" class="bm-jump-btn" data-bm-ci="${ci}" data-bm-si="${si}">
              ${escapeHtml(st.num)} · ${escapeHtml(st.title)}
              <small>${escapeHtml(ch.title)}</small>
            </button>
            <button type="button" class="icon-btn dialog-close" data-bm-del="${escapeHtml(key)}" title="Buang penanda">✕</button>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('.bm-jump-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          $('bmDialog').close();
          jumpToReader(Number(btn.dataset.bmCi), Number(btn.dataset.bmSi));
        });
      });
      listEl.querySelectorAll('[data-bm-del]').forEach(btn => {
        btn.addEventListener('click', () => {
          bookmarks = bookmarks.filter(k => k !== btn.dataset.bmDel);
          saveBookmarks();
          openBookmarksModal();
          loadPosition(curChIdx, curStIdx, false);
        });
      });
    }
    $('bmDialog').showModal();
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
    document.querySelectorAll('.drawer-tab-btn').forEach(t => {
      const on = t.dataset.tab === target;
      t.classList.toggle('active', on);
      if (on) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });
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
                    <span>${escapeHtml(st.title)}${bookmarks.includes(key) ? ' ★' : ''}</span>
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
        if (window.innerWidth <= 900) closeMobileSidebar();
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
    const txt = formatArHtml(b.ar || '');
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

  function getStickyHeaderOffset() {
    const tb = document.querySelector('.topbar');
    const h = tb ? Math.ceil(tb.getBoundingClientRect().height) : 108;
    return h + 12;
  }

  function scrollToElementTop(el, behavior = 'smooth') {
    if (!el) return;
    const targetY = Math.max(0, window.scrollY + el.getBoundingClientRect().top - getStickyHeaderOffset());
    const resolvedBehavior = Math.abs(targetY - window.scrollY) > 2200 ? 'instant' : behavior;
    window.scrollTo({ top: targetY, behavior: resolvedBehavior });
  }

  function scrollToActiveSubtopic(behavior = 'smooth') {
    const ch = DATA.chapters[curChIdx];
    const st = ch && ch.subtopics[curStIdx];
    const subCard = (viewMode === 'chapter' && st) ? document.getElementById(st.id) : null;
    const target = subCard || $('readerArticle');
    if (target) scrollToElementTop(target, behavior);
  }

  function goHomeToFrontpage() {
    stopArabicSpeech();
    switchTab('reader');
    const resolvedBehavior = window.scrollY > 2200 ? 'instant' : 'smooth';
    window.scrollTo({ top: 0, behavior: resolvedBehavior });
  }

  function loadPosition(ci, si = 0, scrollTop = false) {
    stopArabicSpeech();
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
    const spkBtn = $('btnSpeakSubtopic');
    if (spkBtn) spkBtn.hidden = (langMode === 'malay');
    renderVoiceBar();

    // Multi-Bookmark UI
    const curKey = `${ch.id}:${st.id}`;
    const isBm = bookmarks.includes(curKey);
    $('btnBookmark').textContent = isBm ? '★ Ditanda' : '☆ Tanda';
    $('btnBookmark').classList.toggle('active-toggle', isBm);
    syncBookmarkCounters();

    // Prev / Next state + labels
    const prevPos = getAdjacentPos(-1);
    const nextPos = getAdjacentPos(1);
    $('btnPrevCh').disabled = $('btnPrevChBot').disabled = !prevPos;
    $('btnNextCh').disabled = $('btnNextChBot').disabled = !nextPos;
    $('prevSubTitle').textContent = prevPos ? prevPos.label : 'Permulaan Buku';
    $('nextSubTitle').textContent = nextPos ? nextPos.label : 'Penghujung Buku';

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

    const isAtEndOfChapter = viewMode === 'chapter' || curStIdx === ch.subtopics.length - 1;
    const endQuizHtml = isAtEndOfChapter ? renderChapterEndQuizSection(ch) : '';
    const bodyEl = $('chapterBody');
    bodyEl.innerHTML = headerHtml + contentHtml + endQuizHtml;
    bodyEl.querySelectorAll('.fn-ref').forEach(btn => {
      btn.addEventListener('click', () => openFootnoteModal(btn.dataset.fn));
    });
    if (isAtEndOfChapter) bindReaderQuizEvents(bodyEl, ch);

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
      scrollToActiveSubtopic('smooth');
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
      const q = normalizeSearchText(inp.value);
      if (q.length < 2) {
        box.hidden = true;
        box.replaceChildren();
        return;
      }
      const hits = [];
      DATA.chapters.forEach((ch, ci) => {
        ch.subtopics.forEach((st, si) => {
          if (hits.length >= 20) return;
          if (normalizeSearchText(`${st.title} ${st.titleAr || ''}`).includes(q)) {
            hits.push({ ci, si, label: `${st.num} · ${st.title}`, snippet: st.titleAr || st.title });
            return;
          }
          for (const b of st.blocks) {
            if (normalizeSearchText(b.text).includes(q)) {
              const rawPos = b.text.toLowerCase().indexOf(q);
              const start = rawPos > 0 ? Math.max(0, rawPos - 28) : 0;
              const snippet = (start > 0 ? '…' : '') + b.text.slice(start, start + 105) + '…';
              hits.push({ ci, si, label: `${st.num} · ${st.title}`, snippet });
              return;
            }
          }
          for (const ab of (st.arabicBlocks || [])) {
            if (normalizeSearchText(ab.ar).includes(q)) {
              const plain = stripHarakat(ab.ar);
              hits.push({ ci, si, label: `${st.num} · ${st.title}`, snippet: plain.slice(0, 105) + '…' });
              return;
            }
          }
        });
      });
      box.hidden = false;
      if (!hits.length) {
        box.innerHTML = '<div class="muted" style="padding:6px;font-size:0.8rem">Tiada padanan Melayu atau Arab ditemui.</div>';
        return;
      }
      box.innerHTML = hits.map(h =>
        `<button type="button" class="search-hit" data-ci="${h.ci}" data-si="${h.si}"><strong>${escapeHtml(h.label)}</strong>${escapeHtml(h.snippet)}</button>`
      ).join('');
      box.querySelectorAll('.search-hit').forEach(btn => {
        btn.addEventListener('click', () => {
          loadPosition(Number(btn.dataset.ci), Number(btn.dataset.si), true);
          box.hidden = true;
          if (window.innerWidth <= 900) closeMobileSidebar();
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
        <p class="hero-sub">2 Poster Infografik Utama + 8 Modul Urutan &amp; Penomboran yang Dipautkan Terus kepada Bab dan Subtajuk Buku</p>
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
      <h3 style="margin-top:0;color:var(--navy)">Rumusan Eksekutif Keseluruhan Buku</h3>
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
    sel.append(new Option('📌 Rumusan Eksekutif Keseluruhan Buku', 'exec'));

    const draw = () => {
      const chId = sel.value;
      const q = normalizeSearchText($('sumSearch').value);
      const mount = $('summariesMount');
      const heading = $('sumSectionHeading');

      if (chId === 'exec' && !q) {
        execBox.hidden = false;
        mount.hidden = true;
        mount.replaceChildren();
        if (heading) heading.textContent = 'Rumusan Eksekutif Keseluruhan Buku';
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
          const hay = normalizeSearchText(`${ch.title} ${st.num} ${st.title} ${st.titleAr || ''} ${st.summary} ${(st.keyPoints || []).join(' ')}`);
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
      const q = normalizeSearchText($('quoteSearch').value);
      const list = DATA.quotes.filter(it => {
        if (cf !== 'all' && it.chapter !== cf) return false;
        if (q && !normalizeSearchText(`${it.title} ${it.chapter} ${it.ar} ${it.ms}`).includes(q)) return false;
        return true;
      });
      const mount = $('quotesMount');
      mount.innerHTML = list.map(it => `
        <article class="quote-card">
          <div class="quote-head">
            <strong>${String(it.no).padStart(2, '0')}. ${escapeHtml(it.title)}</strong>
            <span class="quote-ch">${escapeHtml(it.chapter)}</span>
          </div>
          <div class="quote-ar" lang="ar" dir="rtl">${formatArHtml(it.ar)}</div>
          <p class="quote-ms">“${escapeHtml(it.ms.replace(/^[“"]|[”"]$/g, ''))}”</p>
          <div class="quote-actions">
            <button type="button" class="quote-copy quote-speak" data-qno="${it.no}">🔊 Dengar</button>
            <button type="button" class="quote-copy" data-qno="${it.no}">Salin Arab + BM</button>
          </div>
        </article>
      `).join('') || '<p class="muted">Tiada mutiara kata sepadan.</p>';

      mount.querySelectorAll('.quote-speak').forEach(btn => {
        btn.addEventListener('click', () => {
          const qno = Number(btn.dataset.qno);
          if (speakingQuoteNo === qno) {
            stopArabicSpeech();
            return;
          }
          const item = DATA.quotes.find(x => x.no === qno);
          if (item) speakArabicTexts([item.ar], { type: 'quote', qno }, [`quote-${qno}`]);
        });
      });

      mount.querySelectorAll('.quote-copy:not(.quote-speak)').forEach(btn => {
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
      const q = normalizeSearchText($('glossarySearch').value);
      const list = DATA.glossary.filter(g => !q || normalizeSearchText(`${g.termAr} ${g.translit} ${g.standard} ${g.context}`).includes(q));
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
        <div style="display:flex;justify-content:center;margin-top:12px;">
          <a href="./Gagasan_Ummah_Fadhilah_Kuasa_Nasional_dan_PBI.pdf" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:8px;padding:9px 16px;border-radius:10px;background:var(--emerald);color:#ffffff;font-weight:700;font-size:0.88rem;text-decoration:none;">📕 Muat Turun Dokumen Am: Gagasan UM, KN &amp; PBI (.pdf · 425 KB)</a>
        </div>
      </div>

      <section class="uf-card">
        <h3 style="margin-top:0;color:var(--emerald)">1. Kedudukan Strategik dalam Trajektori Intelektual al-Rasyid</h3>
        <p>${formatInlineHtml(uf.positioning)}</p>
      </section>

      <section class="uf-card">
        <h3 style="margin-top:0;color:var(--emerald)">2. Lima Teras Operasi Sumbangan Buku</h3>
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

  // ── TAB 7: QUIZ (80 SOALAN · 5 JENIS, PAPAN SKOR & SKEMA BERKUNCI) ────────
  const QUIZ_GROUPS = [
    { id: 'ch0_mukadimah', short: 'Mukadimah', label: 'Mukadimah: Wawasan Perancangan & Keberkatan' },
    { id: 'ch1', short: 'Bab 1', label: 'Bab 1: Apabila Ambisi Menguasai' },
    { id: 'ch2', short: 'Bab 2', label: 'Bab 2: Analisis Fenomena Tarbiah' },
    { id: 'ch3', short: 'Bab 3', label: 'Bab 3: Keistimewaan Perancangan Dakwah' },
    { id: 'ch4', short: 'Bab 4', label: 'Bab 4: Pertimbangan Perancangan Utama' },
    { id: 'ch5', short: 'Bab 5', label: 'Bab 5: Fenomena Perancangan' },
    { id: 'ch6', short: 'Bab 6', label: 'Bab 6: Mekanisme Terkini Dakwah Pembangunan' },
    { id: 'ch7_back', short: 'Penutup', label: 'Kulit Belakang: Biodata & Falsafah al-Samt' },
  ];

  function persistQuizAnswers() {
    try { localStorage.setItem(STORE.quizAnswers, JSON.stringify(quizAnswers)); } catch {}
  }

  function isQuizItemAnswered(item, val) {
    if (!item) return false;
    if (item.type === 'match') {
      return val && Array.isArray(val.slots) && val.slots.length === (item.pairs || []).length && val.slots.every(s => typeof s === 'string' && s.length > 0);
    }
    if (item.type === 'tf') {
      return val && Array.isArray(val.choices) && val.choices.length === (item.statements || []).length && val.choices.every(c => typeof c === 'boolean');
    }
    if (item.type === 'multi') {
      return val && Array.isArray(val.selected) && val.selected.length > 0;
    }
    if (item.type === 'fill') {
      return val && Array.isArray(val.choices) && val.choices.length === (item.blanks || []).length && val.choices.every(c => typeof c === 'number' && c >= 0);
    }
    return typeof val === 'number';
  }

  function isQuizItemCorrect(item, val) {
    if (!isQuizItemAnswered(item, val)) return false;
    if (item.type === 'match') {
      const pairs = Array.isArray(item.pairs) ? item.pairs : [];
      return pairs.length > 0 && pairs.every((p, idx) => val.slots[idx] === p.match);
    }
    if (item.type === 'tf') {
      const stmts = Array.isArray(item.statements) ? item.statements : [];
      return stmts.length > 0 && stmts.every((s, idx) => val.choices[idx] === s.answer);
    }
    if (item.type === 'multi') {
      const ans = Array.isArray(item.answers) ? [...item.answers].sort((a, b) => a - b) : [];
      const sel = Array.isArray(val.selected) ? [...val.selected].sort((a, b) => a - b) : [];
      return ans.length > 0 && sel.length === ans.length && ans.every((v, idx) => sel[idx] === v);
    }
    if (item.type === 'fill') {
      const blanks = Array.isArray(item.blanks) ? item.blanks : [];
      return blanks.length > 0 && blanks.every((b, idx) => val.choices[idx] === b.answer);
    }
    const targetAns = typeof item.answer === 'number' ? item.answer : item.ans;
    return val === targetAns;
  }

  function getIndexedQuizItems(groupId = 'all') {
    const out = [];
    (DATA.quiz || []).forEach((q, qi) => {
      if (groupId !== 'all' && q.chapterGroup !== groupId) return;
      out.push({ ...q, qi });
    });
    return out;
  }

  function computeQuizGrade(pct, answered) {
    if (!answered) return { label: 'Belum Dimulakan', cls: 'grade-muted' };
    if (pct >= 90) return { label: 'Mumtaz (Cemerlang)', cls: 'grade-emerald' };
    if (pct >= 75) return { label: 'Jayyid Jiddan (Sangat Baik)', cls: 'grade-gold' };
    if (pct >= 60) return { label: 'Jayyid (Baik)', cls: 'grade-blue' };
    return { label: 'Perlu Ulang Kaji', cls: 'grade-rose' };
  }

  function computeQuizStats(items) {
    const total = items.length;
    let answered = 0;
    let correct = 0;
    items.forEach(item => {
      const val = quizAnswers[item.qi];
      if (isQuizItemAnswered(item, val)) {
        answered++;
        if (isQuizItemCorrect(item, val)) correct++;
      }
    });
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const progressPct = total ? Math.round((answered / total) * 100) : 0;
    return { total, answered, correct, pct, progressPct, grade: computeQuizGrade(pct, answered) };
  }

  function getQuizTypeLabel(item) {
    if (item.type === 'match') return { text: 'Padanan A ↔ B', cls: 'is-match' };
    if (item.type === 'tf') return { text: 'Betul / Salah', cls: 'is-tf' };
    if (item.type === 'multi') return { text: 'MCQ · Multi Jawapan', cls: 'is-multi' };
    if (item.type === 'fill') return { text: 'Isi Tempat Kosong', cls: 'is-fill' };
    return { text: 'MCQ · Jawapan Tunggal', cls: '' };
  }

  function getMatchBankChoices(item) {
    const pairs = Array.isArray(item.pairs) ? item.pairs : [];
    const list = pairs.map(p => p.match);
    if (list.length <= 1) return list;
    let seed = (item.qi + 1) * 2654435761;
    const shuffled = [...list];
    for (let i = shuffled.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    if (shuffled.every((v, idx) => v === list[idx])) shuffled.push(shuffled.shift());
    return shuffled;
  }

  function getMatchDraft(item) {
    const pairs = Array.isArray(item.pairs) ? item.pairs : [];
    const saved = quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) return { slots: [...saved.slots], selectedChoice: null, locked: true };
    if (!quizMatchDraft[item.qi] || !Array.isArray(quizMatchDraft[item.qi].slots)) {
      quizMatchDraft[item.qi] = { slots: new Array(pairs.length).fill(null), selectedChoice: null };
    }
    return { slots: quizMatchDraft[item.qi].slots, selectedChoice: quizMatchDraft[item.qi].selectedChoice || null, locked: false };
  }

  function getTfDraft(item) {
    const stmts = Array.isArray(item.statements) ? item.statements : [];
    const saved = quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) return { choices: [...saved.choices], locked: true };
    if (!quizTfDraft[item.qi] || !Array.isArray(quizTfDraft[item.qi].choices)) {
      quizTfDraft[item.qi] = { choices: new Array(stmts.length).fill(null) };
    }
    return { choices: quizTfDraft[item.qi].choices, locked: false };
  }

  function getMultiDraft(item) {
    const saved = quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) return { selected: [...saved.selected], locked: true };
    if (!quizMultiDraft[item.qi] || !Array.isArray(quizMultiDraft[item.qi].selected)) {
      quizMultiDraft[item.qi] = { selected: [] };
    }
    return { selected: quizMultiDraft[item.qi].selected, locked: false };
  }

  function getFillDraft(item) {
    const blanks = Array.isArray(item.blanks) ? item.blanks : [];
    const saved = quizAnswers[item.qi];
    if (isQuizItemAnswered(item, saved)) return { choices: [...saved.choices], locked: true };
    if (!quizFillDraft[item.qi] || !Array.isArray(quizFillDraft[item.qi].choices)) {
      quizFillDraft[item.qi] = { choices: new Array(blanks.length).fill(null) };
    }
    return { choices: quizFillDraft[item.qi].choices, locked: false };
  }

  function renderMatchQuizCardBody(item, revealSchema) {
    const pairs = Array.isArray(item.pairs) ? item.pairs : [];
    const draft = getMatchDraft(item);
    const answered = draft.locked;
    const currentSlots = draft.slots;
    const selectedChoice = draft.selectedChoice;
    const placedSet = new Set(currentSlots.filter(Boolean));
    const bankChoices = getMatchBankChoices(item).filter(ch => !placedSet.has(ch));
    const filledCount = currentSlots.filter(Boolean).length;

    const bankHtml = answered
      ? '<div class="quiz-bank-done">Padanan telah disemak dan dinilai.</div>'
      : (bankChoices.length
          ? `<div class="quiz-chip-list">
              ${bankChoices.map(ch => {
                const isSel = selectedChoice === ch;
                return `
                  <button type="button" class="quiz-chip ${isSel ? 'is-selected' : ''}" draggable="true" data-match-chip="true" data-qi="${item.qi}" data-choice="${escapeHtml(ch)}" aria-pressed="${isSel ? 'true' : 'false'}">
                    <span>⋮⋮</span>
                    <span>${formatInlineHtml(ch)}</span>
                  </button>
                `;
              }).join('')}
            </div>`
          : '<div class="quiz-bank-done">Semua jawapan Kotak A telah ditempatkan ke Kotak B. Tekan <strong>Semak Padanan</strong>.</div>');

    const rowsHtml = pairs.map((pair, pi) => {
      const placed = currentSlots[pi] || null;
      const isRowOk = answered && placed === pair.match;
      const isRowErr = answered && placed !== pair.match;
      const rowCls = isRowOk ? 'is-row-ok' : (isRowErr ? 'is-row-err' : '');
      const slotInner = placed
        ? `<button type="button" class="quiz-placed-chip ${isRowOk ? 'is-ok' : (isRowErr ? 'is-err' : '')}" ${answered ? 'disabled' : 'draggable="true" title="Klik untuk pulangkan ke Kotak A"'} data-match-placed="true" data-qi="${item.qi}" data-slot="${pi}" data-choice="${escapeHtml(placed)}">
             <span>${formatInlineHtml(placed)}</span>
             ${!answered ? '<span aria-hidden="true">✕</span>' : ''}
           </button>`
        : `<button type="button" class="quiz-slot-empty-btn ${selectedChoice ? 'is-awaiting' : ''}" ${answered ? 'disabled' : ''} data-match-slot-btn="true" data-qi="${item.qi}" data-slot="${pi}">
             ${selectedChoice ? 'Klik untuk letak jawapan terpilih di sini' : 'Klik pilihan Kotak A dahulu atau seret ke sini'}
           </button>`;

      const rowFix = (isRowErr || (!answered && revealSchema))
        ? `<div class="quiz-match-fix"><strong>Jawapan tepat:</strong> ${formatInlineHtml(pair.match)}</div>`
        : (isRowOk ? '<div class="quiz-match-ok-tag">✓ Padanan Tepat</div>' : '');

      return `
        <div class="quiz-match-row ${rowCls}">
          <div class="quiz-match-prompt">
            <span class="quiz-match-num">${pi + 1}.</span>
            <span>${formatInlineHtml(pair.prompt)}</span>
          </div>
          <div class="quiz-match-slot" data-match-dropzone="true" data-qi="${item.qi}" data-slot="${pi}">${slotInner}</div>
          ${rowFix}
        </div>
      `;
    }).join('');

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="btn-primary" data-match-submit="${item.qi}" ${filledCount < pairs.length ? 'disabled' : ''}>Semak Padanan (${filledCount}/${pairs.length})</button>
          <button type="button" class="btn-outline" data-match-clear="${item.qi}" ${filledCount === 0 && !selectedChoice ? 'disabled' : ''}>Kosongkan</button>
        </div>`
      : '';

    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-exp schema-preview"><strong>Skema Jawapan Padanan:</strong><ol class="quiz-match-schema-list">${pairs.map(p => `<li><strong>${formatInlineHtml(p.prompt)}</strong> → ${formatInlineHtml(p.match)}</li>`).join('')}</ol><div style="margin-top:6px;">${formatInlineHtml(item.explain || '')}</div></div>`
      : '';

    return `
      <div class="quiz-match-board" data-match-qi="${item.qi}">
        <p class="quiz-match-hint">Klik jawapan di <strong>Kotak A</strong> kemudian klik petak padanan di <strong>Kotak B</strong> (atau seret terus).</p>
        <div class="quiz-match-columns">
          <div class="quiz-match-col" data-match-bank="${item.qi}">
            <div class="quiz-match-col-head">Kotak A · Pilihan (${bankChoices.length} tinggal)</div>
            ${bankHtml}
          </div>
          <div class="quiz-match-col">
            <div class="quiz-match-col-head">Kotak B · Pernyataan (${filledCount}/${pairs.length} diisi)</div>
            <div class="quiz-match-rows">${rowsHtml}</div>
          </div>
        </div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderTfQuizCardBody(item, revealSchema) {
    const stmts = Array.isArray(item.statements) ? item.statements : [];
    const draft = getTfDraft(item);
    const answered = draft.locked;
    const currentChoices = draft.choices;
    const filledCount = currentChoices.filter(c => typeof c === 'boolean').length;

    const rowsHtml = stmts.map((st, ri) => {
      const picked = currentChoices[ri];
      const targetAns = Boolean(st.answer);
      const isRowOk = answered && picked === targetAns;
      const isRowErr = answered && picked !== targetAns;
      const rowCls = isRowOk ? 'is-row-ok' : (isRowErr ? 'is-row-err' : '');

      const mkBtn = (val, label, icon) => {
        const isPicked = picked === val;
        let stateCls = '';
        if (answered) {
          if (val === targetAns) stateCls = 'is-correct';
          else if (isPicked) stateCls = 'is-wrong';
        } else if (isPicked) {
          stateCls = 'is-picked';
        }
        return `
          <button type="button" class="quiz-tf-btn ${stateCls}" data-tf-pick="true" data-qi="${item.qi}" data-row="${ri}" data-val="${val ? 'true' : 'false'}" aria-pressed="${isPicked ? 'true' : 'false'}" ${answered ? 'disabled' : ''}>
            <span aria-hidden="true">${icon}</span>
            <span>${label}</span>
          </button>
        `;
      };

      const verdictHtml = (isRowErr || (!answered && revealSchema))
        ? `<div class="quiz-match-fix"><strong>Jawapan tepat:</strong> ${targetAns ? 'BETUL' : 'SALAH'}</div>`
        : (isRowOk ? `<div class="quiz-match-ok-tag">✓ Tepat (${targetAns ? 'Betul' : 'Salah'})</div>` : '');

      return `
        <div class="quiz-tf-row ${rowCls}">
          <div class="quiz-tf-statement"><span class="quiz-match-num">${ri + 1}.</span><span>${formatInlineHtml(st.text)}</span></div>
          <div class="quiz-tf-controls">
            <div class="quiz-tf-btns" role="group">${mkBtn(true, 'BETUL', '✓')}${mkBtn(false, 'SALAH', '✗')}</div>
            ${verdictHtml}
          </div>
        </div>
      `;
    }).join('');

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="btn-primary" data-tf-submit="${item.qi}" ${filledCount < stmts.length ? 'disabled' : ''}>Semak Jawapan (${filledCount}/${stmts.length})</button>
          <button type="button" class="btn-outline" data-tf-clear="${item.qi}" ${filledCount === 0 ? 'disabled' : ''}>Kosongkan</button>
        </div>`
      : '';

    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-exp schema-preview"><strong>Skema Betul / Salah:</strong><ol class="quiz-match-schema-list">${stmts.map(s => `<li><strong>${s.answer ? 'BETUL' : 'SALAH'}</strong> — ${formatInlineHtml(s.text)}</li>`).join('')}</ol><div style="margin-top:6px;">${formatInlineHtml(item.explain || '')}</div></div>`
      : '';

    return `
      <div class="quiz-tf-board" data-tf-qi="${item.qi}">
        <p class="quiz-match-hint">Pilih <strong>BETUL</strong> atau <strong>SALAH</strong> bagi setiap pernyataan, kemudian tekan <strong>Semak Jawapan</strong>.</p>
        <div class="quiz-tf-list">${rowsHtml}</div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderMultiQuizCardBody(item, revealSchema) {
    const opts = Array.isArray(item.options) ? item.options : [];
    const ansSet = new Set(Array.isArray(item.answers) ? item.answers : []);
    const draft = getMultiDraft(item);
    const answered = draft.locked;
    const pickedSet = new Set(draft.selected);

    const optsHtml = opts.map((opt, oi) => {
      const isPicked = pickedSet.has(oi);
      const isTarget = ansSet.has(oi);
      let cls = '';
      if (answered) {
        if (isTarget && isPicked) cls = 'correct';
        else if (isTarget && !isPicked) cls = 'is-missed';
        else if (!isTarget && isPicked) cls = 'wrong';
      } else if (isPicked) {
        cls = 'is-picked-multi';
      }
      return `
        <button type="button" class="quiz-opt is-multi-opt ${cls}" data-multi-opt="true" data-qi="${item.qi}" data-oi="${oi}" aria-pressed="${isPicked ? 'true' : 'false'}" ${answered ? 'disabled' : ''}>
          <span class="quiz-multi-check" aria-hidden="true">${isPicked ? '☑' : '☐'}</span>
          <span class="quiz-letter">${String.fromCharCode(65 + oi)}.</span>
          <span>${formatInlineHtml(opt)}</span>
        </button>
      `;
    }).join('');

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="btn-primary" data-multi-submit="${item.qi}" ${pickedSet.size === 0 ? 'disabled' : ''}>Semak Pilihan (${pickedSet.size} dipilih)</button>
          <button type="button" class="btn-outline" data-multi-clear="${item.qi}" ${pickedSet.size === 0 ? 'disabled' : ''}>Kosongkan</button>
        </div>`
      : '';

    const ansLetters = [...ansSet].sort((a, b) => a - b).map(i => String.fromCharCode(65 + i)).join(', ');
    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-exp schema-preview"><strong>Skema Jawapan (${ansLetters}):</strong> ${formatInlineHtml(item.explain || '')}</div>`
      : '';

    return `
      <div class="quiz-multi-board">
        <p class="quiz-multi-hint">Tanda <strong>semua</strong> pilihan jawapan yang betul, kemudian tekan <strong>Semak Pilihan</strong>.</p>
        <div class="quiz-opts">${optsHtml}</div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderFillQuizCardBody(item, revealSchema) {
    const blanks = Array.isArray(item.blanks) ? item.blanks : [];
    const draft = getFillDraft(item);
    const answered = draft.locked;
    const choices = draft.choices;
    const filledCount = choices.filter(c => typeof c === 'number' && c >= 0).length;

    let passageHtml = escapeHtml(item.template || '');
    passageHtml = passageHtml.replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
      const bi = parseInt(numStr, 10);
      const b = blanks[bi];
      if (!b) return '_____';
      const picked = choices[bi];
      const hasPicked = typeof picked === 'number' && picked >= 0;
      const isOk = answered && picked === b.answer;
      const isErr = answered && picked !== b.answer;
      const cls = answered ? (isOk ? 'is-correct' : 'is-wrong') : (hasPicked ? 'is-filled' : '');
      const optTags = (b.options || []).map((optText, oi) =>
        `<option value="${oi}" ${picked === oi ? 'selected' : ''}>${escapeHtml(optText)}</option>`
      ).join('');
      const fixHint = (isErr || (!answered && revealSchema))
        ? `<span class="quiz-fill-fix">✓ <strong>${escapeHtml((b.options || [])[b.answer] || '')}</strong></span>`
        : '';
      return `<span class="quiz-fill-slot-wrap"><select class="quiz-fill-select ${cls}" data-fill-select="true" data-qi="${item.qi}" data-blank="${bi}" aria-label="Tempat kosong ${bi + 1}" ${answered ? 'disabled' : ''}><option value="-1" ${!hasPicked ? 'selected' : ''}>— pilih jawapan —</option>${optTags}</select>${fixHint}</span>`;
    });

    const actionHtml = !answered
      ? `<div class="quiz-match-actions">
          <button type="button" class="btn-primary" data-fill-submit="${item.qi}" ${filledCount < blanks.length ? 'disabled' : ''}>Semak Isian (${filledCount}/${blanks.length})</button>
          <button type="button" class="btn-outline" data-fill-clear="${item.qi}" ${filledCount === 0 ? 'disabled' : ''}>Kosongkan</button>
        </div>`
      : '';

    const schemaPreview = (!answered && revealSchema)
      ? `<div class="quiz-exp schema-preview"><strong>Skema Isi Tempat Kosong:</strong> ${blanks.map((b, bi) => `(${bi + 1}) <strong>${escapeHtml((b.options || [])[b.answer] || '')}</strong>`).join(' · ')} — ${formatInlineHtml(item.explain || '')}</div>`
      : '';

    return `
      <div class="quiz-fill-board" data-fill-qi="${item.qi}">
        <p class="quiz-multi-hint">Pilih jawapan paling tepat pada setiap petak kosong, kemudian tekan <strong>Semak Isian</strong>.</p>
        <div class="quiz-fill-passage">${passageHtml}</div>
        ${actionHtml}
        ${schemaPreview}
      </div>
    `;
  }

  function renderQuizCardHtml(item, displayNo, revealSchema) {
    const val = quizAnswers[item.qi];
    const answered = isQuizItemAnswered(item, val);
    const typeMeta = getQuizTypeLabel(item);

    let bodyHtml = '';
    if (item.type === 'match') bodyHtml = renderMatchQuizCardBody(item, revealSchema);
    else if (item.type === 'tf') bodyHtml = renderTfQuizCardBody(item, revealSchema);
    else if (item.type === 'multi') bodyHtml = renderMultiQuizCardBody(item, revealSchema);
    else if (item.type === 'fill') bodyHtml = renderFillQuizCardBody(item, revealSchema);
    else {
      const opts = item.options || item.opts || [];
      const targetAns = typeof item.answer === 'number' ? item.answer : item.ans;
      bodyHtml = `
        <div class="quiz-opts">
          ${opts.map((opt, oi) => {
            let cls = 'quiz-opt';
            if (answered) {
              if (oi === targetAns) cls += ' correct';
              else if (oi === val) cls += ' wrong';
            }
            return `
              <button type="button" class="${cls}" data-qi="${item.qi}" data-oi="${oi}" ${answered ? 'disabled' : ''}>
                <span class="quiz-letter">${String.fromCharCode(65 + oi)}.</span>
                <span>${formatInlineHtml(opt)}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${!answered && revealSchema ? `<div class="quiz-exp schema-preview"><strong>Skema Jawapan (${String.fromCharCode(65 + targetAns)}):</strong> ${formatInlineHtml(item.explain || item.exp || '')}</div>` : ''}
      `;
    }

    return `
      <article class="quiz-card">
        <div class="quiz-card-meta">
          <span class="quiz-q-pill">Soalan ${displayNo} · Ruj. ${escapeHtml(item.subRef || '')}</span>
          <span class="quiz-type-badge ${typeMeta.cls}">${typeMeta.text}</span>
        </div>
        <p class="quiz-q">${formatInlineHtml(item.q)}</p>
        ${bodyHtml}
        ${answered ? `<div class="quiz-exp"><strong>${isQuizItemCorrect(item, val) ? '✅ Tepat!' : '❌ Kurang tepat.'} Penjelasan Skema:</strong> ${formatInlineHtml(item.explain || item.exp || '')}</div>` : ''}
      </article>
    `;
  }

  function renderQuizSchemaSheetHtml(items, stats, titleLabel) {
    return `
      <div class="quiz-schema-sheet" role="region" aria-label="Skema Jawapan Lengkap">
        <div class="quiz-schema-sheet-head">
          <h4>Skema Jawapan Rasmi — ${escapeHtml(titleLabel)}</h4>
          <span class="score-pill">${stats.correct} / ${stats.total} Betul (${stats.pct}% · ${escapeHtml(stats.grade.label)})</span>
        </div>
        <div class="quiz-schema-grid">
          ${items.map((item, idx) => {
            const val = quizAnswers[item.qi];
            const ok = isQuizItemCorrect(item, val);
            let ansSummary = '';
            let kindLabel = '';
            if (item.type === 'match') {
              kindLabel = 'Padanan';
              ansSummary = (item.pairs || []).map((p, pi) => `${pi + 1}) ${p.prompt} → ${p.match}`).join(' | ');
            } else if (item.type === 'tf') {
              kindLabel = 'Betul/Salah';
              ansSummary = (item.statements || []).map((s, si) => `${si + 1}) ${s.answer ? 'BETUL' : 'SALAH'}`).join(' · ');
            } else if (item.type === 'multi') {
              kindLabel = 'Multi';
              const opts = item.options || [];
              ansSummary = [...(item.answers || [])].sort((a, b) => a - b).map(i => `${String.fromCharCode(65 + i)}) ${opts[i] || ''}`).join(' ; ');
            } else if (item.type === 'fill') {
              kindLabel = 'Isian';
              ansSummary = (item.blanks || []).map((b, bi) => `(${bi + 1}) ${(b.options || [])[b.answer] || ''}`).join(' ; ');
            } else {
              const opts = item.options || item.opts || [];
              const targetAns = typeof item.answer === 'number' ? item.answer : item.ans;
              kindLabel = String.fromCharCode(65 + targetAns);
              ansSummary = opts[targetAns] || '';
            }
            return `
              <div class="quiz-schema-row ${ok ? 'is-ok' : 'is-err'}">
                <div class="qsr-top">
                  <span>S${idx + 1} · Ruj. ${escapeHtml(item.subRef || '')}</span>
                  <span>${ok ? '✓ Tepat' : '✗ Kurang Tepat'} · ${kindLabel}</span>
                </div>
                <div class="qsr-ans">${escapeHtml(ansSummary)}</div>
                <div class="qsr-exp">${formatInlineHtml(item.explain || item.exp || '')}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function openQuizLockPopup(items, stats, setTitle, scrollSelector) {
    const body = $('quizLockModalBody');
    const modal = $('quizLockModal');
    if (!body || !modal) return;
    const remaining = Math.max(0, stats.total - stats.answered);
    const firstUnanswered = items.find(it => !isQuizItemAnswered(it, quizAnswers[it.qi]));
    const firstUnIdx = firstUnanswered ? items.indexOf(firstUnanswered) + 1 : 1;

    body.innerHTML = `
      <div class="quiz-lock-box">
        <p class="quiz-lock-lead">Lengkapkan kesemua ${stats.total} soalan dalam <em>${escapeHtml(setTitle)}</em> terlebih dahulu untuk membuka Skema Jawapan.</p>
        <p class="quiz-lock-sub">
          Untuk menjaga mutu ulang kaji kendiri, Skema Jawapan dikunci sehingga setiap soalan dijawab.
          Anda kini telah menjawab <strong>${stats.answered} daripada ${stats.total}</strong> soalan — berbaki <strong>${remaining} soalan lagi</strong>.
        </p>
        <div class="quiz-lock-prog">
          Kemajuan Semasa: <strong>${stats.progressPct}%</strong> · Bermula daripada <strong>Soalan ${firstUnIdx}</strong>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
          ${scrollSelector ? '<button type="button" class="btn-primary" id="jumpFirstUnansweredBtn">Teruskan Menjawab</button>' : ''}
          <button type="button" class="btn-outline" id="dismissQuizLockBtn">Faham &amp; Tutup</button>
        </div>
      </div>
    `;
    modal.querySelector('#dismissQuizLockBtn')?.addEventListener('click', () => modal.close());
    modal.querySelector('#jumpFirstUnansweredBtn')?.addEventListener('click', () => {
      modal.close();
      const targetEl = document.querySelector(scrollSelector);
      if (targetEl) {
        const cardEl = targetEl.querySelectorAll('.quiz-card')[firstUnIdx - 1];
        scrollToElementTop(cardEl || targetEl, 'smooth');
      }
    });
    modal.showModal();
  }

  function bindQuizInteractiveEvents(rootEl, rerenderFn) {
    if (!rootEl) return;
    const getQuizItem = qi => ((DATA.quiz || [])[qi] ? { ...(DATA.quiz || [])[qi], qi } : null);

    rootEl.querySelectorAll('.quiz-opt:not(.is-multi-opt)').forEach(btn => {
      btn.addEventListener('click', () => {
        quizAnswers[Number(btn.dataset.qi)] = Number(btn.dataset.oi);
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-multi-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.qi);
        const oi = Number(btn.dataset.oi);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, quizAnswers[qi])) return;
        const draft = getMultiDraft(item);
        const idx = draft.selected.indexOf(oi);
        if (idx >= 0) draft.selected.splice(idx, 1);
        else draft.selected.push(oi);
        quizMultiDraft[qi] = { selected: draft.selected };
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-multi-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.multiSubmit);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getMultiDraft(item);
        if (!draft.selected.length) return;
        quizAnswers[qi] = { selected: [...draft.selected].sort((a, b) => a - b) };
        delete quizMultiDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-multi-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete quizMultiDraft[Number(btn.dataset.multiClear)];
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-fill-select]').forEach(sel => {
      sel.addEventListener('change', () => {
        const qi = Number(sel.dataset.qi);
        const bi = Number(sel.dataset.blank);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, quizAnswers[qi])) return;
        const draft = getFillDraft(item);
        const valNum = Number(sel.value);
        draft.choices[bi] = valNum >= 0 ? valNum : null;
        quizFillDraft[qi] = { choices: draft.choices };
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-fill-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.fillSubmit);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getFillDraft(item);
        if (draft.choices.some(c => typeof c !== 'number' || c < 0)) return;
        quizAnswers[qi] = { choices: [...draft.choices] };
        delete quizFillDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-fill-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete quizFillDraft[Number(btn.dataset.fillClear)];
        rerenderFn();
      });
    });

    const placeChoiceIntoSlot = (qi, slotIdx, choiceText, fromSlot = null) => {
      const item = getQuizItem(qi);
      if (!item || isQuizItemAnswered(item, quizAnswers[qi])) return;
      const draft = getMatchDraft(item);
      const slots = [...draft.slots];
      if (fromSlot !== null && fromSlot !== slotIdx) {
        const existingTarget = slots[slotIdx] || null;
        slots[slotIdx] = choiceText;
        slots[fromSlot] = existingTarget;
      } else {
        const prevIdx = slots.indexOf(choiceText);
        if (prevIdx >= 0) slots[prevIdx] = null;
        slots[slotIdx] = choiceText;
      }
      quizMatchDraft[qi] = { slots, selectedChoice: null };
      rerenderFn();
    };

    rootEl.querySelectorAll('[data-match-chip]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.qi);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, quizAnswers[qi])) return;
        const draft = getMatchDraft(item);
        const ch = btn.dataset.choice;
        quizMatchDraft[qi] = { slots: draft.slots, selectedChoice: draft.selectedChoice === ch ? null : ch };
        rerenderFn();
      });
      btn.addEventListener('dragstart', e => {
        const qi = Number(btn.dataset.qi);
        e.dataTransfer?.setData('text/plain', JSON.stringify({ qi, choice: btn.dataset.choice, fromSlot: null }));
      });
    });

    rootEl.querySelectorAll('[data-match-slot-btn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.qi);
        const slotIdx = Number(btn.dataset.slot);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, quizAnswers[qi])) return;
        const draft = getMatchDraft(item);
        if (draft.selectedChoice) {
          placeChoiceIntoSlot(qi, slotIdx, draft.selectedChoice, null);
        } else {
          const bankEl = rootEl.querySelector(`[data-match-bank="${qi}"]`);
          if (bankEl) {
            bankEl.classList.add('is-nudge');
            setTimeout(() => bankEl.classList.remove('is-nudge'), 650);
          }
        }
      });
    });

    rootEl.querySelectorAll('[data-match-placed]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.qi);
        const slotIdx = Number(btn.dataset.slot);
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, quizAnswers[qi])) return;
        const draft = getMatchDraft(item);
        if (draft.selectedChoice) {
          placeChoiceIntoSlot(qi, slotIdx, draft.selectedChoice, null);
        } else {
          const slots = [...draft.slots];
          slots[slotIdx] = null;
          quizMatchDraft[qi] = { slots, selectedChoice: null };
          rerenderFn();
        }
      });
      btn.addEventListener('dragstart', e => {
        const qi = Number(btn.dataset.qi);
        const slotIdx = Number(btn.dataset.slot);
        e.dataTransfer?.setData('text/plain', JSON.stringify({ qi, choice: btn.dataset.choice, fromSlot: slotIdx }));
      });
    });

    rootEl.querySelectorAll('[data-match-dropzone]').forEach(zone => {
      zone.addEventListener('dragover', e => e.preventDefault());
      zone.addEventListener('drop', e => {
        e.preventDefault();
        try {
          const data = JSON.parse(e.dataTransfer?.getData('text/plain') || '{}');
          const qi = Number(zone.dataset.qi);
          const slotIdx = Number(zone.dataset.slot);
          if (data.qi === qi && typeof data.choice === 'string') {
            placeChoiceIntoSlot(qi, slotIdx, data.choice, typeof data.fromSlot === 'number' ? data.fromSlot : null);
          }
        } catch {}
      });
    });

    rootEl.querySelectorAll('[data-match-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.matchSubmit);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getMatchDraft(item);
        if (draft.slots.some(s => !s)) return;
        quizAnswers[qi] = { slots: [...draft.slots] };
        delete quizMatchDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-match-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete quizMatchDraft[Number(btn.dataset.matchClear)];
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-tf-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.qi);
        const rowIdx = Number(btn.dataset.row);
        const valBool = btn.dataset.val === 'true';
        const item = getQuizItem(qi);
        if (!item || isQuizItemAnswered(item, quizAnswers[qi])) return;
        const draft = getTfDraft(item);
        draft.choices[rowIdx] = valBool;
        quizTfDraft[qi] = { choices: draft.choices };
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-tf-submit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qi = Number(btn.dataset.tfSubmit);
        const item = getQuizItem(qi);
        if (!item) return;
        const draft = getTfDraft(item);
        if (draft.choices.some(c => typeof c !== 'boolean')) return;
        quizAnswers[qi] = { choices: [...draft.choices] };
        delete quizTfDraft[qi];
        persistQuizAnswers();
        rerenderFn();
      });
    });

    rootEl.querySelectorAll('[data-tf-clear]').forEach(btn => {
      btn.addEventListener('click', () => {
        delete quizTfDraft[Number(btn.dataset.tfClear)];
        rerenderFn();
      });
    });
  }

  function renderChapterEndQuizSection(ch) {
    const groupMeta = QUIZ_GROUPS.find(g => g.id === ch.id);
    if (!groupMeta) return '';
    const items = getIndexedQuizItems(ch.id);
    if (!items.length) return '';
    const stats = computeQuizStats(items);
    const isComplete = stats.total > 0 && stats.answered >= stats.total;
    if (!isComplete && readerQuizSchema) readerQuizSchema = false;

    const schemaSheet = isComplete && readerQuizSchema
      ? renderQuizSchemaSheetHtml(items, stats, groupMeta.label)
      : '';

    return `
      <section class="chapter-end-quiz-box" aria-label="Kuiz Kefahaman Akhir Bab">
        <div class="chapter-end-quiz-head">
          <div>
            <span class="quiz-q-pill" style="margin-bottom:4px;">UJIAN PENGUKUHAN AKHIR BAB · 5 JENIS SOALAN</span>
            <h3>${escapeHtml(groupMeta.label)}</h3>
            <p>Dijawab: <strong>${stats.answered} / ${stats.total}</strong> · Markah: <strong>${stats.correct} / ${stats.total} (${stats.pct}%)</strong> · Gred: <strong>${escapeHtml(stats.grade.label)}</strong></p>
          </div>
          <div class="filter-row">
            <span class="score-pill">${stats.correct} / ${stats.total} (${stats.pct}%)</span>
            <button type="button" class="${isComplete ? (readerQuizSchema ? 'btn-primary' : 'btn-outline') : 'btn-outline is-locked'}" data-rquiz-schema="true" aria-disabled="${isComplete ? 'false' : 'true'}">${isComplete ? (readerQuizSchema ? 'Tutup Skema' : 'Skema Jawapan') : `🔒 Skema (${stats.answered}/${stats.total})`}</button>
            <button type="button" class="btn-outline" data-rquiz-reset="${ch.id}">Ulang Bab Ini</button>
            <button type="button" class="btn-primary" data-rquiz-open="${ch.id}">Buka di Tab Kuiz</button>
          </div>
        </div>
        ${schemaSheet}
        <div class="quiz-list">
          ${items.map((item, idx) => renderQuizCardHtml(item, idx + 1, isComplete && readerQuizSchema)).join('')}
        </div>
      </section>
    `;
  }

  function bindReaderQuizEvents(bodyEl, ch) {
    const groupMeta = QUIZ_GROUPS.find(g => g.id === ch.id);
    if (!groupMeta) return;
    const items = getIndexedQuizItems(ch.id);
    const stats = computeQuizStats(items);
    const isComplete = stats.total > 0 && stats.answered >= stats.total;

    bodyEl.querySelector('[data-rquiz-schema]')?.addEventListener('click', () => {
      if (!isComplete) {
        openQuizLockPopup(items, stats, groupMeta.label, '.chapter-end-quiz-box .quiz-list');
        return;
      }
      readerQuizSchema = !readerQuizSchema;
      const keepY = window.scrollY;
      loadPosition(curChIdx, curStIdx, false);
      renderQuiz();
      window.scrollTo({ top: keepY, behavior: 'instant' });
    });

    bodyEl.querySelector('[data-rquiz-reset]')?.addEventListener('click', () => {
      items.forEach(it => {
        delete quizAnswers[it.qi];
        delete quizMatchDraft[it.qi];
        delete quizTfDraft[it.qi];
        delete quizMultiDraft[it.qi];
        delete quizFillDraft[it.qi];
      });
      readerQuizSchema = false;
      persistQuizAnswers();
      const keepY = window.scrollY;
      loadPosition(curChIdx, curStIdx, false);
      renderQuiz();
      window.scrollTo({ top: keepY, behavior: 'instant' });
    });

    bodyEl.querySelector('[data-rquiz-open]')?.addEventListener('click', () => {
      quizGroup = ch.id;
      quizShowQuestions = true;
      try { localStorage.setItem(STORE.quizGroup, quizGroup); } catch {}
      switchTab('quiz');
      renderQuiz();
      scrollToElementTop($('panel-quiz'), 'smooth');
    });

    bindQuizInteractiveEvents(bodyEl.querySelector('.chapter-end-quiz-box'), () => {
      const keepY = window.scrollY;
      loadPosition(curChIdx, curStIdx, false);
      renderQuiz();
      window.scrollTo({ top: keepY, behavior: 'instant' });
    });
  }

  function renderQuiz() {
    const allItems = getIndexedQuizItems('all');
    const allStats = computeQuizStats(allItems);
    const scorePill = $('quizScorePill');
    if (scorePill) scorePill.textContent = `Keseluruhan: ${allStats.correct} / ${allStats.total} (${allStats.pct}%)`;

    const dash = $('quizDashboard');
    if (dash) {
      dash.innerHTML = QUIZ_GROUPS.map(g => {
        const gItems = getIndexedQuizItems(g.id);
        const st = computeQuizStats(gItems);
        const isActive = quizShowQuestions && quizGroup === g.id;
        return `
          <button type="button" class="quiz-dash-card ${isActive ? 'active' : ''}" data-dash-group="${g.id}">
            <div class="qdc-top">
              <span class="qdc-tag">${escapeHtml(g.short)}</span>
              <span class="qdc-pct">${st.pct}%</span>
            </div>
            <div class="qdc-title">${escapeHtml(g.label)}</div>
            <div class="qdc-meta">
              <span>${st.correct} / ${st.total} betul</span>
              <span>Dijawab: ${st.answered}/${st.total}</span>
            </div>
            <div class="qdc-bar"><div class="qdc-bar-fill" style="width:${st.progressPct}%"></div></div>
          </button>
        `;
      }).join('') + `
        <button type="button" class="quiz-dash-card ${quizShowQuestions && quizGroup === 'all' ? 'active' : ''}" data-dash-group="all">
          <div class="qdc-top">
            <span class="qdc-tag">Semua Bab</span>
            <span class="qdc-pct">${allStats.pct}%</span>
          </div>
          <div class="qdc-title">Ujian Menyeluruh Buku (${allStats.total} Soalan · 5 Jenis)</div>
          <div class="qdc-meta">
            <span>${allStats.correct} / ${allStats.total} betul</span>
            <span>Dijawab: ${allStats.answered}/${allStats.total}</span>
          </div>
          <div class="qdc-bar"><div class="qdc-bar-fill" style="width:${allStats.progressPct}%"></div></div>
        </button>
      `;

      dash.querySelectorAll('[data-dash-group]').forEach(btn => {
        btn.addEventListener('click', () => {
          quizGroup = btn.dataset.dashGroup;
          quizShowQuestions = true;
          quizRevealSchema = false;
          try { localStorage.setItem(STORE.quizGroup, quizGroup); } catch {}
          renderQuiz();
        });
      });
    }

    const activeMetaObj = QUIZ_GROUPS.find(g => g.id === quizGroup) || {
      id: 'all',
      label: `Kesemua 8 Bahagian (${allStats.total} Soalan · 5 Jenis)`,
    };
    const items = getIndexedQuizItems(quizGroup);
    const stats = computeQuizStats(items);
    const isComplete = stats.total > 0 && stats.answered >= stats.total;
    if (!isComplete && quizRevealSchema) quizRevealSchema = false;

    const schemaBtn = $('btnQuizSchemaToggle');
    if (schemaBtn) {
      if (!quizShowQuestions || !isComplete) {
        schemaBtn.className = 'btn-outline is-locked';
        schemaBtn.setAttribute('aria-disabled', 'true');
        schemaBtn.setAttribute('aria-pressed', 'false');
        schemaBtn.textContent = quizShowQuestions ? `🔒 Skema Jawapan (${stats.answered}/${stats.total})` : '🔒 Skema Jawapan';
      } else {
        schemaBtn.className = quizRevealSchema ? 'btn-primary' : 'btn-outline';
        schemaBtn.setAttribute('aria-disabled', 'false');
        schemaBtn.setAttribute('aria-pressed', quizRevealSchema ? 'true' : 'false');
        schemaBtn.textContent = quizRevealSchema ? 'Tutup Skema Jawapan' : '🔓 Buka Skema Jawapan';
      }
    }

    const activeMetaEl = $('quizActiveMeta');
    if (activeMetaEl) {
      if (!quizShowQuestions) {
        activeMetaEl.innerHTML = '';
      } else {
        activeMetaEl.innerHTML = `
          <div class="quiz-active-summary">
            <div class="qas-left">
              <h3>${escapeHtml(activeMetaObj.label)}</h3>
              <p>Kemajuan: <strong>${stats.answered} / ${stats.total}</strong> soalan dijawab (${stats.progressPct}%) · Skor betul: <strong>${stats.correct} / ${stats.total}</strong></p>
            </div>
            <div class="qas-metrics">
              <div class="qas-pct-box">
                <strong>${stats.pct}%</strong>
                <span>${stats.correct}/${stats.total} betul</span>
              </div>
              <span class="qas-grade ${stats.grade.cls}">${escapeHtml(stats.grade.label)}</span>
              <button type="button" class="btn-outline" id="resetActiveQuizGroupBtn">Ulang Set Ini</button>
            </div>
          </div>
        `;
        activeMetaEl.querySelector('#resetActiveQuizGroupBtn')?.addEventListener('click', () => {
          items.forEach(it => {
            delete quizAnswers[it.qi];
            delete quizMatchDraft[it.qi];
            delete quizTfDraft[it.qi];
            delete quizMultiDraft[it.qi];
            delete quizFillDraft[it.qi];
          });
          quizRevealSchema = false;
          persistQuizAnswers();
          renderQuiz();
          loadPosition(curChIdx, curStIdx, false);
        });
      }
    }

    const mount = $('quizMount');
    if (!mount) return;
    if (!quizShowQuestions) {
      mount.innerHTML = '<p class="quiz-empty-hint">Pilih mana-mana kad bab di atas untuk mula menjawab 5 jenis soalan kuiz (MCQ Tunggal, Multi Jawapan, Padanan A–B, Betul/Salah &amp; Isi Tempat Kosong).</p>';
      return;
    }

    const schemaSheet = isComplete && quizRevealSchema
      ? renderQuizSchemaSheetHtml(items, stats, activeMetaObj.label)
      : '';

    mount.innerHTML = `
      ${schemaSheet}
      ${items.map((item, idx) => renderQuizCardHtml(item, idx + 1, isComplete && quizRevealSchema)).join('')}
    `;

    bindQuizInteractiveEvents(mount, () => {
      const keepY = window.scrollY;
      renderQuiz();
      const ch = DATA.chapters[curChIdx];
      if (ch && (viewMode === 'chapter' || curStIdx === ch.subtopics.length - 1)) loadPosition(curChIdx, curStIdx, false);
      window.scrollTo({ top: keepY, behavior: 'instant' });
    });
  }

  // ── TAB 8: FOOTNOTES MASTER ─────────────────────────────────────────────
  function renderFootnotesMaster() {
    const draw = () => {
      const orig = $('fnOriginFilter').value;
      const q = normalizeSearchText($('fnSearch').value);
      const list = DATA.footnotes.filter(f => {
        if (orig !== 'all' && f.origin !== orig) return false;
        if (q && !normalizeSearchText(`${f.num} ${f.chapter} ${f.text}`).includes(q)) return false;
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
  let allowProgrammaticCopy = false;

  function enableCopyProtection() {
    const isEditableTarget = (target) =>
      target instanceof Element &&
      Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));

    const protectedMsg = 'ℹ️ Kandungan dilindungi. Sila baca secara terus dalam aplikasi 📖';

    ['copy', 'cut', 'contextmenu', 'dragstart'].forEach((evt) => {
      document.addEventListener(evt, (e) => {
        if (allowProgrammaticCopy || isEditableTarget(e.target)) return;
        if (evt === 'dragstart' && e.target instanceof Element && e.target.closest('[draggable="true"]')) return;
        e.preventDefault();
        if (evt === 'copy' || evt === 'cut' || evt === 'contextmenu') {
          showToast(protectedMsg);
        }
      });
    });

    document.addEventListener('selectstart', (e) => {
      if (allowProgrammaticCopy || isEditableTarget(e.target)) return;
      e.preventDefault();
    });

    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = String(e.key || '').toLowerCase();
      if (['c', 'x', 'a', 's', 'u'].includes(key)) {
        if ((key === 'c' || key === 'x' || key === 'a') && isEditableTarget(e.target)) {
          return;
        }
        e.preventDefault();
        showToast(protectedMsg);
      }
    });
  }

  function init() {
    enableCopyProtection();
    const savedTheme = localStorage.getItem(STORE.theme) || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(savedTheme);
    applyFontSize(fontSize);

    $('btnTheme').addEventListener('click', () => {
      applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });
    $('btnFontInc').addEventListener('click', () => applyFontSize(fontSize + 0.08));
    $('btnFontDec').addEventListener('click', () => applyFontSize(fontSize - 0.08));
    $('btnPrint').addEventListener('click', () => window.print());
    $('btnBookmarksModal').addEventListener('click', openBookmarksModal);
    $('bookmarkBadge').addEventListener('click', openBookmarksModal);

    $('headerMenuBtn')?.addEventListener('click', () => {
      const sb = $('readerSidebar');
      if (sb && !sb.classList.contains('collapsed-mobile')) closeMobileSidebar(true);
      else openMobileSidebar($('headerMenuBtn'));
    });

    $('btnToggleMobileMenu').addEventListener('click', () => {
      const sb = $('readerSidebar');
      if (sb && !sb.classList.contains('collapsed-mobile')) closeMobileSidebar(true);
      else openMobileSidebar($('btnToggleMobileMenu'));
    });

    $('closeSidebarBtn')?.addEventListener('click', () => closeMobileSidebar(true));
    $('sidebarBackdrop')?.addEventListener('click', () => closeMobileSidebar(true));

    document.querySelectorAll('.drawer-tab-btn').forEach(tab => {
      tab.addEventListener('click', () => {
        stopArabicSpeech();
        closeMobileSidebar(false);
        switchTab(tab.dataset.tab);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        const sb = $('readerSidebar');
        if (sb && !sb.classList.contains('collapsed-mobile')) closeMobileSidebar(true);
      }
    });

    if (mobileMq.addEventListener) mobileMq.addEventListener('change', syncSidebarMount);
    else if (mobileMq.addListener) mobileMq.addListener(syncSidebarMount);
    setupDrawerSwipeGesture();

    // Tabs
    document.querySelectorAll('.nav-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        stopArabicSpeech();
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

    $('btnSpeakSubtopic').addEventListener('click', () => {
      if (isSpeakingSubtopic) {
        stopArabicSpeech();
        return;
      }
      const st = DATA.chapters[curChIdx].subtopics[curStIdx];
      const arTexts = [];
      const arKeys = [];
      if (st.titleAr) { arTexts.push(st.titleAr); arKeys.push(`title-${st.id}`); }
      (st.arabicBlocks || []).forEach((b, bi) => {
        if (b && b.ar) { arTexts.push(b.ar); arKeys.push(`blk-${st.id}-${bi}`); }
      });
      speakArabicTexts(arTexts, { type: 'subtopic' }, arKeys);
    });

    $('btnBookmark').addEventListener('click', () => {
      const ch = DATA.chapters[curChIdx];
      const st = ch.subtopics[curStIdx];
      const key = `${ch.id}:${st.id}`;
      const exists = bookmarks.includes(key);
      bookmarks = exists ? bookmarks.filter(k => k !== key) : [...bookmarks, key];
      saveBookmarks();
      loadPosition(curChIdx, curStIdx, false);
      showToast(exists ? `Penanda Subtajuk ${st.num} dibuang.` : `Subtajuk ${st.num} ditambah ke penanda (★)!`);
    });

    const goPrev = () => { const p = getAdjacentPos(-1); if (p) loadPosition(p.c, p.s, true); };
    const goNext = () => { const p = getAdjacentPos(1); if (p) loadPosition(p.c, p.s, true); };
    $('btnPrevCh').addEventListener('click', goPrev);
    $('btnNextCh').addEventListener('click', goNext);
    $('btnPrevChBot').addEventListener('click', goPrev);
    $('btnNextChBot').addEventListener('click', goNext);
    if ($('footerHomeBtn')) $('footerHomeBtn').addEventListener('click', goHomeToFrontpage);
    document.querySelectorAll('[data-home-frontpage]').forEach(btn => {
      btn.addEventListener('click', goHomeToFrontpage);
    });

    // Keyboard arrow navigation in reader tab
    document.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(tag)) return;
      if (document.querySelector('dialog[open]')) return;
      const readerPanel = $('panel-reader');
      if (!readerPanel || readerPanel.hidden) return;
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
    });

    if ('speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', renderVoiceBar);
    }

    $('btnResetQuiz').addEventListener('click', () => {
      quizAnswers = {};
      quizMatchDraft = {};
      quizTfDraft = {};
      quizMultiDraft = {};
      quizFillDraft = {};
      quizRevealSchema = false;
      readerQuizSchema = false;
      persistQuizAnswers();
      renderQuiz();
      loadPosition(curChIdx, curStIdx, false);
      showToast('Semua jawapan kuiz telah diset semula.');
    });
    $('closeQuizLockModal')?.addEventListener('click', () => $('quizLockModal')?.close());

const TRANSLIT_CONSONANTS = [
  ['ا / أ / إ', '— (awal) / ’', 'Aḥmad, Islām, al-Qur’ān, intiqā’'],
  ['ب', 'b', 'bāb, bay‘ah, al-bayān'],
  ['ت', 't', 'takhṭīṭ, tarbiyah, taklīf'],
  ['ث', 'th', 'al-Thawrī, thawābit, ḥadīth'],
  ['ج', 'j', 'jihād, al-jamā‘ah, al-jīl'],
  ['ح', 'ḥ', 'al-ḥayāh, ḥarakī, Muḥammad'],
  ['خ', 'kh', 'takhṭīṭiyyah, khawāṭir, khuṭṭah'],
  ['د', 'd', 'da‘wah, al-dīn, tajdīd'],
  ['ذ', 'dh', 'dhikr, badhl, al-nadhīr'],
  ['ر', 'r', 'al-Rāsyid, ru’an, risālah'],
  ['ز', 'z', 'zamān, markaziyyah, al-mīzān'],
  ['س', 's', 'siyāsah, salām, sakīnah'],
  ['ش', 'sy', 'al-syūrā, syarī‘ah, al-Syāfi‘ī'],
  ['ص', 'ṣ', 'al-ṣamt, takhaṣṣuṣiyyah, ikhlāṣ'],
  ['ض', 'ḍ', 'ḍiyā’, farḍ, ḥaḍārah'],
  ['ط', 'ṭ', 'takhṭīṭiyyah, ṭā‘ah, khaṭw'],
  ['ظ', 'ẓ', 'niẓām, ẓāhir, tanẓīm'],
  ['ع', '‘', 'al-da‘wah, ‘aql, syar‘ī'],
  ['غ', 'gh', 'gharām, al-Ghazālī, ghāyah'],
  ['ف', 'f', 'fiqh, al-fann, al-fikr'],
  ['ق', 'q', 'qiyādiyyah, al-qalb, intiqā’'],
  ['ك', 'k', 'al-kutlah, taklīf, ḥikmah'],
  ['ل', 'l', 'li-llāh, al-‘ulūm, irtijāl'],
  ['م', 'm', 'murūnah, markaziyyah, ummah'],
  ['ن', 'n', 'al-nūr, al-Naḥnaḥ, nafs'],
  ['هـ', 'h', 'himmah, hidāyah, ḥayāh'],
  ['و', 'w', 'waḥy, watan, tawḥīd'],
  ['ي', 'y', 'takhṭīṭiyyah, qiyādiyyah, yaqīn'],
  ['ة', 'h / t', 'khuṭṭah (waqaf) · khuṭṭat al-‘amal (iḍāfah)'],
  ['ء', '’', 'ru’an, intiqā’, ‘ulamā’'],
];

function openTranslitModal() {
  const body = $('translitModalBody');
  const dlg = $('translitModal');
  if (!body || !dlg) return;
  const half = Math.ceil(TRANSLIT_CONSONANTS.length / 2);
  const renderRows = (rows) => rows.map(([ar, rumi, ex]) => `
    <tr>
      <td class="translit-ar-glyph" dir="rtl" lang="ar">${escapeHtml(ar)}</td>
      <td><span class="translit-rumi-code">${escapeHtml(rumi)}</span></td>
      <td><em>${escapeHtml(ex)}</em></td>
    </tr>
  `).join('');
  body.innerHTML = `
    <div class="translit-intro">
      <h2>Piawaian Transliterasi Arab–Rumi <em>Ru’an Takhṭīṭiyyah</em></h2>
      <p>Aplikasi ini menggunakan sistem transliterasi ilmiah <strong>Akademik Nusantara / JAKIM–DBP</strong> (berasaskan jadual Library of Congress dengan penyesuaian konsonan Melayu seperti <strong>sy</strong> bagi <em>ش</em>), agar bacaan istilah perancangan strategik dakwah dan nama tokoh kekal tepat serta seragam.</p>
    </div>
    <div>
      <h3 class="translit-section-title">1. Jadual Padanan Konsonan Arab – Rumi (30 Huruf &amp; Tanda)</h3>
      <div class="translit-two-col">
        <div class="translit-table-wrap"><table class="translit-table"><thead><tr><th>Huruf</th><th>Rumi</th><th>Contoh dalam Aplikasi</th></tr></thead><tbody>${renderRows(TRANSLIT_CONSONANTS.slice(0, half))}</tbody></table></div>
        <div class="translit-table-wrap"><table class="translit-table"><thead><tr><th>Huruf</th><th>Rumi</th><th>Contoh dalam Aplikasi</th></tr></thead><tbody>${renderRows(TRANSLIT_CONSONANTS.slice(half))}</tbody></table></div>
      </div>
    </div>
    <div>
      <h3 class="translit-section-title">2. Vokal Pendek, Vokal Panjang (Mad), Diftong &amp; Syaddah</h3>
      <div class="translit-table-wrap">
        <table class="translit-table">
          <thead><tr><th>Kategori</th><th>Tanda / Gabungan</th><th>Padanan Rumi</th><th>Contoh Penggunaan</th></tr></thead>
          <tbody>
            <tr><td>Vokal Pendek</td><td><span class="translit-ar-glyph" dir="rtl" lang="ar">فَتْحَة · كَسْرَة · ضَمَّة</span></td><td><span class="translit-rumi-code">a · i · u</span></td><td><em>fiqh, ru’an, ṣamt</em></td></tr>
            <tr><td>Vokal Panjang (Mad)</td><td><span class="translit-ar-glyph" dir="rtl" lang="ar">ا / ى · ي · و</span></td><td><span class="translit-rumi-code">ā · ī · ū</span></td><td><em>takhṭīṭ, murūnah, syūrā</em></td></tr>
            <tr><td>Diftong</td><td><span class="translit-ar-glyph" dir="rtl" lang="ar">ـَوْ · ـَيْ</span></td><td><span class="translit-rumi-code">aw · ay</span></td><td><em>bay‘ah, qawm, al-‘ayn</em></td></tr>
            <tr><td>Syaddah / Tasydīd</td><td>Huruf berganda</td><td><span class="translit-rumi-code">ṭṭ, ṣṣ, -iyy / -iyyah</span></td><td><em>khuṭṭah, takhaṣṣuṣiyyah, qiyādiyyah</em></td></tr>
          </tbody>
        </table>
      </div>
    </div>
    <div>
      <h3 class="translit-section-title">3. Kaedah Penulisan &amp; Penyelarasan Bahasa Melayu</h3>
      <ul class="translit-rules-list">
        <li><strong>Kata Sandang (<em>Alif-Lām</em> / الـ):</strong> Ditulis secara seragam dengan <strong>al-</strong> tanpa asimilasi syamsiah demi menjaga akar kata Arab (cth: <em>al-Rāsyid</em>, <em>al-Syūrā</em>, <em>al-Ṣamt</em>).</li>
        <li><strong>Pembezaan <em>‘Ayn</em> (‘) dan <em>Hamzah</em> (’):</strong> Konsonan <strong>ع</strong> diwakili koma terbalik membuka (<strong>‘</strong>, cth: <em>da‘wah</em>, <em>al-‘Arab</em>), manakala hamzah tengah/akhir <strong>ء</strong> diwakili apostrof menutup (<strong>’</strong>, cth: <em>ru’an</em>, <em>intiqā’</em>).</li>
        <li><strong>Kata Pinjaman DBP vs Istilah Teknikal:</strong> Kata serapan baku DBP dikekalkan selesa dibaca dalam prosa Melayu (<em>al-Quran, hadis, solat, jihad, dakwah, tarbiah</em>), manakala judul, nama tokoh dan istilah khusus Arab menggunakan transliterasi penuh.</li>
      </ul>
    </div>
  `;
  dlg.showModal();
}
$('openTranslitBtn')?.addEventListener('click', openTranslitModal);
$('closeTranslitModal')?.addEventListener('click', () => $('translitModal')?.close());
$('footerCloseTranslitModal')?.addEventListener('click', () => $('translitModal')?.close());
$('translitModal')?.addEventListener('click', (e) => {
  const dlg = $('translitModal');
  if (dlg && e.target === dlg) dlg.close();
});
    $('btnQuizSchemaToggle')?.addEventListener('click', () => {
      if (!quizShowQuestions) {
        const allItems = getIndexedQuizItems('all');
        openQuizLockPopup(allItems, computeQuizStats(allItems), 'Keseluruhan Kuiz', '');
        return;
      }
      const items = getIndexedQuizItems(quizGroup);
      const stats = computeQuizStats(items);
      const isComplete = stats.total > 0 && stats.answered >= stats.total;
      if (!isComplete) {
        const activeMetaObj = QUIZ_GROUPS.find(g => g.id === quizGroup) || { label: 'Semua Bab' };
        openQuizLockPopup(items, stats, activeMetaObj.label, '#quizMount');
        return;
      }
      quizRevealSchema = !quizRevealSchema;
      renderQuiz();
    });

    // Backdrop close for all dialogs
    for (const dlgId of ['fnDialog', 'bmDialog', 'imgDialog', 'quizLockModal']) {
      $(dlgId)?.addEventListener('click', e => {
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

    loadR2AudioManifest();
    renderHeroStats();
    syncSidebarMount();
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
