'use strict';

const HAS_DOM = typeof document !== 'undefined';
const $ = (id) => (HAS_DOM ? document.getElementById(id) : null);

function DS_EXAMPLE(id) {
    const ds = typeof DATASET !== 'undefined' ? DATASET : [];
    const f = ds.find((d) => d.id === id);
    return f ? f.text : '';
}

const EXAMPLES = {
    prize: DS_EXAMPLE(1), bank: DS_EXAMPLE(2), link: DS_EXAMPLE(3), safe: DS_EXAMPLE(31)
};

let lastResult = null;
let lastText = '';
let toastTimer = null, liveTimer = null, evalScored = null, evalDone = false, customScored = null, csvRows = null;
let deferredInstallPrompt = null;
let simState = { scenarioId: SIM_SCENARIOS[0].id, step: 0 };

function showToast(msg, type) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show ' + (type || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

async function copyText(text) {
    try {
        if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    } catch (e) {}
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    } catch (e) { return false; }
}

async function copyWithToast(text, okMsg) {
    const ok = await copyText(text);
    showToast(ok ? (okMsg || t('t_copied')) : t('t_copy_fail'), ok ? 'ok' : 'err');
}

async function shareWarning() {
    if (!lastResult) return showToast(t('t_scan_first'), 'err');
    const msg = t('summary', { verdict: t(verdictKey(lastResult)), score: lastResult.score });
    if (navigator.share) {
        try {
            await navigator.share({ title: 'MEKSHAF', text: msg });
            return;
        } catch (e) {
            if (e && e.name === 'AbortError') return;
        }
    }
    copyWithToast(msg);
}

function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
}

function applyLang(lang) {
    LANG = lang === 'en' ? 'en' : 'ar';
    document.documentElement.lang = LANG;
    document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach((n) => {
        if (n.dataset.ar === undefined) n.dataset.ar = n.textContent;
        n.textContent = LANG === 'ar' ? n.dataset.ar : (L.en[n.dataset.i18n] !== undefined ? L.en[n.dataset.i18n] : n.dataset.ar);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach((n) => {
        if (n.dataset.ar === undefined) n.dataset.ar = n.getAttribute('placeholder') || '';
        n.setAttribute('placeholder', LANG === 'ar' ? n.dataset.ar : (L.en[n.dataset.i18nPh] !== undefined ? L.en[n.dataset.i18nPh] : n.dataset.ar));
    });
    $('langBtn').textContent = t('lang_btn');
    store.write(STORAGE_KEYS.lang, LANG);
    if (lastResult) renderResult(lastResult, lastText);
    renderBlacklist();
    refreshDynamic();
    if (evalDone) renderEval();
    const soc = $('socialResult');
    if (soc && soc.dataset.state) renderSocial(JSON.parse(soc.dataset.state));
}

function switchTab(name) {
    const target = $('tab-' + name);
    if (!target) return;
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p === target));
    document.querySelectorAll('.tab').forEach((b) => {
        const on = b.dataset.tab === name;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (name === 'eval' && !evalDone) runEvaluation();
    if (name === 'sim') renderSimulator();
}

function highlightHtml(text) {
    const src = normalizeLinkText(text).slice(0, 1500);
    const parts = src.split(/(\s+)/);
    const idx = [];
    parts.forEach((p, i) => { if (i % 2 === 0 && p) idx.push(i); });
    const kind = new Map();
    const normTok = idx.map((i) => normalizeText(parts[i]));

    idx.forEach((pi, k) => {
        const raw = parts[pi];
        if (findUrls(raw).length) kind.set(pi, 'url');
        else if (extractPhones(raw).length) kind.set(pi, 'phone');
    });

    for (let k = 0; k < idx.length; k++) {
        if (kind.has(idx[k])) continue;
        for (let size = 1; size <= 3 && k + size <= idx.length; size++) {
            const win = normTok.slice(k, k + size).join(' ');
            const ms = ALL_LEXICON.filter((m) => hit(win, m));
            if (!ms.length) continue;
            const minimal = ms.some((m) =>
                (size === 1 || (!hit(normTok.slice(k + 1, k + size).join(' '), m) && !hit(normTok.slice(k, k + size - 1).join(' '), m))));
            if (minimal) {
                for (let j = k; j < k + size; j++) if (!kind.has(idx[j])) kind.set(idx[j], 'kw');
                k += size - 1;
                break;
            }
        }
    }

    return parts.map((p, i) => (kind.has(i) ? `<mark class="m-${kind.get(i)}">${escapeHtml(p)}</mark>` : escapeHtml(p))).join('')
        + (text.length > 1500 ? '…' : '');
}

function verdictKey(res) {
    if (res.level === 'danger') return 'verdict_danger';
    if (res.level === 'warning') return 'verdict_warning';
    return res.officialCount ? 'verdict_official' : 'verdict_safe';
}

function renderResult(res, text) {
    const box = $('result');
    box.hidden = false;
    box.dataset.level = res.level;
    $('scoreNum').textContent = res.score;
    $('verdictTitle').textContent = t(verdictKey(res));
    $('scorePct').textContent = t('risk_pct', { n: res.score });
    $('meterFill').style.width = res.score + '%';
    $('highlighted').innerHTML = highlightHtml(text);

    const topRisk = [...res.signals].filter((s) => s.kind === 'risk').sort((a, b) => b.pts - a.pts)[0];
    const topBox = $('topReasonBox');
    if (topBox) {
        topBox.hidden = !topRisk;
        if (topRisk) topBox.textContent = `${t('top_reason_prefix')}: ${t('sig_' + topRisk.code, topRisk.p)}`;
    }

    const catBox = $('catBox');
    catBox.hidden = !res.category;
    if (res.category) {
        $('catChip').textContent = t('cat_label') + ': ' + t('cat_' + res.category);
        $('catAdv').textContent = t('cat_adv_' + res.category);
    }

    const sigs = $('signals');
    sigs.innerHTML = '';
    res.signals.forEach((s) => {
        const li = el('li', 'sig ' + s.kind);
        const pts = el('span', 'pts', s.pts === 0 ? '·' : (s.pts > 0 ? '+' : '') + s.pts);
        const body = el('div', 'sig-body');
        body.appendChild(el('span', '', t('sig_' + s.code, s.p)));
        const edu = L[LANG]['edu_' + s.code] !== undefined ? L[LANG]['edu_' + s.code] : L.ar['edu_' + s.code];
        if (edu && s.kind === 'risk') body.appendChild(el('small', 'edu', edu));
        li.append(pts, body);
        sigs.appendChild(li);
    });

    const xb = $('linksBox');
    xb.hidden = res.urls.length === 0;
    const xr = $('xray');
    xr.innerHTML = '';
    res.urls.forEach((u) => {
        const row = el('div', 'xr');
        const proto = !u.hasProto ? t('proto_none') : u.plainHttp ? t('proto_http') : t('proto_https');
        const mk = (label, value, cls) => {
            const d = el('div');
            d.append(el('span', 'xr-l', label + ': '), el('bdi', cls || '', value));
            return d;
        };
        const parts = hostParts(u.host);
        const anat = el('div');
        const bdi = el('bdi', 'anat');
        if (parts.sub) bdi.appendChild(el('span', 'dim', parts.sub + '.'));
        bdi.appendChild(el('span', 'main', parts.main));
        if (parts.suffix) bdi.appendChild(el('span', 'dim', '.' + parts.suffix));
        anat.append(el('span', 'xr-l', t('xr_anatomy') + ': '), bdi);
        row.append(
            anat,
            mk(t('xr_host'), u.host, u.hasAtTrap ? 'bad' : 'strong'),
            mk(t('xr_proto'), proto),
            mk(t('xr_path'), u.path.length > 80 ? u.path.slice(0, 80) + '…' : u.path)
        );
        xr.appendChild(row);
    });

    const pb = $('phonesBox');
    pb.hidden = res.phones.length === 0;
    const pl = $('phones');
    pl.innerHTML = '';
    res.phones.forEach((p) => {
        const row = el('div', 'phone-row');
        const label = el('span');
        label.append(el('bdi', 'strong', p.number), document.createTextNode(p.provider ? '  ·  ' + p.provider : ''));
        row.appendChild(label);
        if (p.blacklisted) row.appendChild(el('span', 'tag bad', t('phone_black')));
        else {
            const b = el('button', 'btn small', t('btn_block'));
            b.type = 'button';
            b.dataset.action = 'block';
            b.dataset.number = p.number;
            row.appendChild(b);
        }
        pl.appendChild(row);
    });

    const acts = $('actions');
    acts.innerHTML = '';
    t('act_' + res.level).forEach((a) => acts.appendChild(el('li', '', a)));
}

function analyzeNow() {
    const text = $('inputText').value.trim();
    $('charCount').textContent = $('inputText').value.length;
    if (!text) { lastResult = null; lastText = ''; $('result').hidden = true; $('emptyHint').hidden = false; return; }
    $('emptyHint').hidden = true;
    try {
        lastResult = runAnalysis(text);
        lastText = text;
        renderResult(lastResult, text);
    } catch (err) {
        console.error(err);
        showToast('Error', 'err');
    }
}

function renderSimulator() {
    const scBox = $('simScenarios');
    const stage = $('simStage');
    if (!scBox || !stage) return;

    const current = SIM_SCENARIOS.find((s) => s.id === simState.scenarioId) || SIM_SCENARIOS[0];
    const steps = LANG === 'en' ? current.stepsEn : current.stepsAr;

    scBox.innerHTML = '';
    SIM_SCENARIOS.forEach((sc) => {
        const b = el('button', 'btn small' + (sc.id === current.id ? ' primary' : ''), LANG === 'en' ? sc.titleEn : sc.titleAr);
        b.type = 'button';
        b.dataset.action = 'sim-pick';
        b.dataset.simId = sc.id;
        scBox.appendChild(b);
    });

    stage.innerHTML = '';
    const msgBubble = el('div', 'sim-bubble', current.message);
    msgBubble.dir = 'auto';
    stage.appendChild(msgBubble);

    const visibleCount = Math.min(simState.step, steps.length);
    for (let i = 0; i < visibleCount; i++) {
        const st = steps[i];
        const card = el('div', 'sim-step-card' + (st.trap ? ' trap' : ''));
        card.append(
            el('div', 'muted', t('sim_step_n', { i: i + 1, n: steps.length })),
            el('strong', '', st.title),
            el('p', '', st.text)
        );
        stage.appendChild(card);
    }

    if (visibleCount >= steps.length) {
        stage.appendChild(el('p', 'note', t('sim_done')));
    }
    const stepBtn = $('simStepBtn');
    if (stepBtn) stepBtn.disabled = visibleCount >= steps.length;
}

function openQuickScan() {
    const modal = $('quickModal');
    if (!modal) return;
    modal.hidden = false;
    $('quickInput').value = $('inputText').value || '';
    $('quickResult').hidden = true;
    $('quickInput').focus();
}

function closeQuickScan() {
    const modal = $('quickModal');
    if (modal) modal.hidden = true;
}

function runQuickScan() {
    const txt = $('quickInput').value.trim();
    if (!txt) return showToast(t('t_scan_first'), 'err');
    const res = runAnalysis(txt);
    const topRisk = [...res.signals].filter((s) => s.kind === 'risk').sort((a, b) => b.pts - a.pts)[0];
    const box = $('quickResult');
    box.hidden = false;
    box.innerHTML = '';
    box.append(
        el('strong', '', `${t(verdictKey(res))} (${res.score}%)`),
        el('p', 'muted', topRisk ? `${t('top_reason_prefix')}: ${t('sig_' + topRisk.code, topRisk.p)}` : t('sig_' + res.signals[0].code, res.signals[0].p))
    );
}

function renderSocial(res) {
    const box = $('socialResult');
    box.hidden = false;
    box.dataset.state = JSON.stringify(res);
    box.dataset.level = res.level;
    box.innerHTML = '';
    box.appendChild(el('h3', '', t('soc_' + res.level)));
    if (res.findings.length) {
        const ul = el('ul', 'list');
        res.findings.forEach((f) => ul.appendChild(el('li', '', t(f))));
        box.appendChild(ul);
    }
    if (res.level !== 'danger') box.appendChild(el('p', 'muted', t('soc_note')));
}

function checkSocial() {
    const u = $('socialUrl').value, b = $('socialBio').value;
    if (!u.trim() && !b.trim()) return showToast(t('t_need_social'), 'err');
    const res = analyzeSocial(u, b);
    if (res.invalid) {
        const box = $('socialResult');
        box.hidden = true;
        delete box.dataset.state;
        return showToast(t('t_bad_url'), 'err');
    }
    renderSocial(res);
}

function renderBlacklist() {
    const box = $('blacklist');
    if (!box) return;
    box.innerHTML = '';
    if (!BLACKLIST.length) { box.appendChild(el('span', 'muted', t('bl_empty'))); return; }
    BLACKLIST.forEach((n) => {
        const chip = el('span', 'chip');
        chip.appendChild(el('bdi', '', n));
        const b = el('button', 'chip-x', '×');
        b.type = 'button';
        b.dataset.action = 'unblock';
        b.dataset.number = n;
        b.setAttribute('aria-label', t('bl_remove') + ' ' + n);
        chip.appendChild(b);
        box.appendChild(chip);
    });
}

function blockNumber(raw) {
    const n = extractPhones(raw)[0];
    if (!n) return showToast(t('t_bad_phone'), 'err');
    if (BLACKLIST.includes(n)) return showToast(t('t_exists'));
    BLACKLIST.push(n);
    saveBlacklist();
    renderBlacklist();
    showToast(t('t_added'), 'ok');
    if ($('inputText').value.trim()) analyzeNow();
}

function buildReport() {
    const typed = $('repPhone').value.trim();
    const typedPhone = typed ? (extractPhones(typed)[0] || typed) : '';
    const phone = typedPhone || (lastResult && lastResult.phones[0] ? lastResult.phones[0].number : '') || L.ar.rep_none;
    const amountRaw = $('repAmount').value.trim();
    const amount = amountRaw ? (/^[\d.,٠-٩]+$/.test(amountRaw) ? `${amountRaw} ${L.ar.rep_egp}` : amountRaw) : L.ar.rep_no_loss;
    let today = new Date().toLocaleDateString();
    try { today = new Date().toLocaleDateString('ar-EG'); } catch (e) {}
    const details = lastText ? lastText.slice(0, 600) : L.ar.rep_text_ph;
    return [
        'السيد اللواء / مدير الإدارة العامة لتكنولوجيا المعلومات (مباحث الإنترنت)',
        'تحية طيبة وبعد،،،',
        '',
        'مقدم لسيادتكم المواطن / .......................... الرقم القومي / ..........................',
        'أتشرف بعرض الآتي:',
        `بتاريخ ${today}، تعرضت لواقعة احتيال إلكتروني من مستخدم الرقم / الحساب (${phone})، حيث أرسل رسالة أو رابطاً مضللاً بغرض الاستيلاء على أموالي أو بياناتي (قيمة الضرر: ${amount}).`,
        '',
        'نص الرسالة / الرابط محل الواقعة:',
        `"${details}"`,
        '',
        'مرفق: لقطات شاشة للمحادثة وإيصالات التحويل (إن وجدت).',
        '',
        'لذا ألتمس من سيادتكم اتخاذ اللازم قانوناً نحو تتبع مرتكب الواقعة وضبطه وتقديمه للعدالة.',
        'وتفضلوا بقبول فائق الاحترام والتقدير.'
    ].join('\n');
}

function runEvaluation() {
    const ds = typeof DATASET !== 'undefined' ? DATASET : [];
    evalScored = scoreDataset(ds);
    evalDone = true;
    renderEval();
}

const pct = (v) => (v === null || v === undefined ? t('ev_na') : (v * 100).toFixed(1) + '%');

function renderChart(rows, th) {
    const W = 420, H = 190, pl = 34, pr = 10, pt = 10, pb = 26;
    const x = (v) => pl + (v / 100) * (W - pl - pr);
    const y = (v) => pt + (1 - v) * (H - pt - pb);
    const line = (key, color, dash) => {
        const pts = rows.filter((r) => r[key] !== null).map((r) => `${x(r.th).toFixed(1)},${y(r[key]).toFixed(1)}`).join(' ');
        return `<polyline fill="none" stroke="${color}" stroke-width="2" ${dash ? 'stroke-dasharray="5 4"' : ''} points="${pts}"/>`;
    };
    let grid = '';
    [0, 0.25, 0.5, 0.75, 1].forEach((v) => { grid += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" class="axis">${Math.round(v * 100)}</text>`; });
    [0, 25, 50, 75, 100].forEach((v) => { grid += `<text x="${x(v)}" y="${H - 8}" text-anchor="middle" class="axis">${v}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${escapeHtml(t('ev_chart'))}" direction="ltr">
        ${grid}
        <line x1="${x(th)}" x2="${x(th)}" y1="${pt}" y2="${H - pb}" stroke="#6b7280" stroke-width="1.5"/>
        ${line('precision', '#2563eb')}${line('recall', '#16a34a')}${line('f1', 'currentColor', true)}
    </svg>
    <div class="legend"><span><i style="background:#2563eb"></i>Precision</span><span><i style="background:#16a34a"></i>Recall</span><span><i style="background:currentColor"></i>F1</span></div>`;
}

function renderEval() {
    if (!evalScored) return;
    const th = Number($('thr').value);
    $('thrVal').textContent = th;
    const sel = $('evSet').value;
    const subset = sel === 'all' ? evalScored : sel === 'custom' ? (customScored || []) : evalScored.filter((s) => s.set === sel);
    const m = metricsAt(subset, th);
    const pos = subset.filter((s) => s.label === 1).length;
    $('evSize').textContent = t('ev_size', { n: subset.length, s: pos, l: subset.length - pos });

    const cards = [['ev_acc', m.accuracy], ['ev_prec', m.precision], ['ev_rec', m.recall], ['ev_f1', m.f1]];
    $('evMetrics').innerHTML = cards.map(([k, v]) => `<div class="metric"><div class="metric-v">${pct(v)}</div><div class="metric-l">${escapeHtml(t(k))}</div></div>`).join('');

    $('evMatrix').innerHTML =
        `<div></div><div class="mh">${escapeHtml(t('ev_pred_scam'))}</div><div class="mh">${escapeHtml(t('ev_pred_ok'))}</div>` +
        `<div class="mh">${escapeHtml(t('ev_act_scam'))}</div><div class="mc good">${m.tp}</div><div class="mc ${m.fn ? 'bad' : ''}">${m.fn}</div>` +
        `<div class="mh">${escapeHtml(t('ev_act_ok'))}</div><div class="mc ${m.fp ? 'bad' : ''}">${m.fp}</div><div class="mc good">${m.tn}</div>`;

    const rows = sweepThresholds(subset);
    const best = rows.filter((r) => r.f1 !== null).sort((a, b) => b.f1 - a.f1)[0];
    $('evChart').innerHTML = renderChart(rows, th) + (best ? `<p class="muted">${escapeHtml(t('ev_best', { th: best.th }))}</p>` : '');

    const errs = subset.filter((s) => (s.score >= th) !== (s.label === 1));
    const list = $('evErrors');
    list.innerHTML = '';
    if (!errs.length) list.appendChild(el('li', 'muted', t('ev_none_err')));
    errs.forEach((s) => {
        const li = el('li', 'err-item');
        li.appendChild(el('span', 'tag ' + (s.label === 1 ? 'bad' : 'warn'), s.label === 1 ? t('ev_fn') : t('ev_fp')));
        li.appendChild(el('span', 'tag', `${t('ev_score')}: ${s.score}`));
        const txt = el('div', 'err-text', s.text);
        txt.dir = 'auto';
        li.appendChild(txt);
        list.appendChild(li);
    });
}

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const b = $('themeBtn');
    if (b) b.textContent = theme === 'dark' ? '☀' : '☾';
}

function initTheme() {
    const saved = store.read(STORAGE_KEYS.theme, null);
    const prefersDark = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved === 'dark' || saved === 'light' ? saved : (prefersDark ? 'dark' : 'light'));
}

async function pasteFromClipboard() {
    try {
        const text = await navigator.clipboard.readText();
        if (!text.trim()) return showToast(t('t_paste_empty'));
        $('inputText').value = text.slice(0, 3000);
        analyzeNow();
    } catch (e) {
        showToast(t('t_paste_fail'), 'err');
        $('inputText').focus();
    }
}

function saveToHistory() {
    if (!lastResult) return showToast(t('t_scan_first'), 'err');
    const note = ($('saveNoteInput') ? $('saveNoteInput').value.trim() : '').slice(0, 70);
    const refTag = $('saveTagSelect') ? $('saveTagSelect').value : 'auto';
    const h = loadHistory().filter((x) => x.text !== lastText);
    h.unshift({
        t: Date.now(),
        score: lastResult.score,
        level: lastResult.level,
        cat: lastResult.category,
        note,
        refTag,
        text: lastText.slice(0, 600)
    });
    store.write(STORAGE_KEYS.history, h.slice(0, 30));
    if ($('saveNoteInput')) $('saveNoteInput').value = '';
    renderHistory();
    showToast(t('t_saved'), 'ok');
}

function renderHistory() {
    const list = $('histList');
    if (!list) return;
    const h = loadHistory();
    list.innerHTML = '';
    const counts = {};
    h.forEach((x) => { if (x.cat) counts[x.cat] = (counts[x.cat] || 0) + 1; });
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    $('histStats').textContent = h.length
        ? t('hist_stats', { n: h.length, f: h.filter((x) => x.score >= THRESHOLDS.warning).length, c: top ? t('cat_' + top[0]) : '' })
        : t('hist_empty');
    h.forEach((x, i) => {
        const li = document.createElement('li');
        const b = el('button', 'hist-item');
        b.type = 'button';
        b.dataset.action = 'load-hist';
        b.dataset.index = String(i);
        b.append(el('span', 'dot ' + (x.level || 'safe')), el('span', 'hist-score', String(x.score)));
        let when = '';
        try { when = new Date(x.t).toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB'); } catch (e) {}
        const txt = el('span', 'hist-text', x.note ? `${x.note} — ${x.text.slice(0, 60)}` : x.text.slice(0, 80));
        txt.dir = 'auto';
        b.append(txt);
        if (x.refTag === 'ref_safe') b.appendChild(el('span', 'tag ok', t('ref_safe_badge')));
        if (x.refTag === 'ref_scam') b.appendChild(el('span', 'tag bad', t('ref_scam_badge')));
        b.appendChild(el('span', 'muted', [x.cat ? t('cat_' + x.cat) : '', when].filter(Boolean).join(' · ')));
        li.appendChild(b);
        list.appendChild(li);
    });
}

const HELP_ORDER = ['blackmail', 'money', 'otp', 'card', 'app', 'hacked', 'click'];

function renderHelpItems() {
    const box = $('helpItems');
    if (!box) return;
    const checked = new Set(Array.from(box.querySelectorAll('input:checked')).map((i) => i.value));
    box.innerHTML = '';
    HELP_ORDER.forEach((c) => {
        const label = el('label', 'check');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = c;
        cb.checked = checked.has(c);
        label.append(cb, el('span', '', t('help_case_' + c)));
        box.appendChild(label);
    });
}

function buildHelpPlan() {
    const sel = HELP_ORDER.filter((c) => $('helpItems').querySelector(`input[value="${c}"]`).checked);
    const plan = $('helpPlan');
    plan.hidden = false;
    plan.innerHTML = '';
    if (!sel.length) { plan.appendChild(el('p', 'muted', t('help_none'))); return; }
    plan.appendChild(el('h3', '', t('help_urgent')));
    sel.forEach((c) => {
        plan.appendChild(el('h4', '', t('help_case_' + c)));
        const ul = el('ul', 'steps');
        t('help_steps_' + c).forEach((step) => {
            const li = document.createElement('li');
            const label = el('label', 'check');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            label.append(cb, el('span', '', step));
            li.appendChild(label);
            ul.appendChild(li);
        });
        plan.appendChild(ul);
    });
    plan.appendChild(el('p', 'note', t('help_final')));
}

let quiz = null;
const getDataset = () => (typeof DATASET !== 'undefined' ? DATASET : []);

function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function quizStart() {
    const ds = getDataset();
    const scams = shuffle(ds.filter((d) => d.label === 1)).slice(0, 5);
    const oks = shuffle(ds.filter((d) => d.label === 0)).slice(0, 5);
    const qs = shuffle([...scams, ...oks]).map((d) => ({ text: d.text, label: d.label, res: runAnalysis(d.text, { blacklist: [] }) }));
    quiz = qs.length ? { qs, i: 0, user: 0, answered: null, done: false } : null;
    if (!quiz) showToast(t('q_nodata'), 'err');
    renderQuiz();
}

function quizAnswer(ans) {
    if (!quiz || quiz.answered !== null || quiz.done) return;
    quiz.answered = ans;
    if (ans === quiz.qs[quiz.i].label) quiz.user++;
    renderQuiz();
}

function quizNext() {
    if (!quiz || quiz.answered === null) return;
    quiz.i++;
    quiz.answered = null;
    if (quiz.i >= quiz.qs.length) {
        quiz.done = true;
        const best = store.read(STORAGE_KEYS.quizBest, 0);
        if (typeof best !== 'number' || quiz.user > best) store.write(STORAGE_KEYS.quizBest, quiz.user);
    }
    renderQuiz();
}

function renderQuiz() {
    const box = $('quizBox');
    if (!box) return;
    box.innerHTML = '';
    const mkBtn = (text, action, cls, extra) => {
        const b = el('button', 'btn ' + (cls || ''), text);
        b.type = 'button';
        b.dataset.action = action;
        if (extra !== undefined) b.dataset.ans = extra;
        return b;
    };
    if (!quiz) { box.appendChild(mkBtn(t('q_start'), 'quiz-start', 'primary')); return; }

    const n = quiz.qs.length;
    if (quiz.done) {
        const engineOk = quiz.qs.filter((q) => (q.res.score >= THRESHOLDS.warning ? 1 : 0) === q.label).length;
        const best = store.read(STORAGE_KEYS.quizBest, quiz.user);
        box.appendChild(el('h3', 'big', t('q_final', { u: quiz.user, n })));
        box.appendChild(el('p', '', t('q_engine_final', { e: engineOk, n })));
        box.appendChild(el('p', 'muted', t('q_best', { b: typeof best === 'number' ? best : quiz.user, n })));
        box.appendChild(mkBtn(t('q_again'), 'quiz-start', 'primary'));
        return;
    }

    const q = quiz.qs[quiz.i];
    box.appendChild(el('div', 'muted', t('q_n', { i: quiz.i + 1, n })));
    const msg = el('div', 'quiz-msg', q.text);
    msg.dir = 'auto';
    box.appendChild(msg);
    box.appendChild(el('p', 'label', t('q_ask')));

    if (quiz.answered === null) {
        const row = el('div', 'row');
        row.append(mkBtn(t('q_btn_scam'), 'quiz-answer', 'danger', '1'), mkBtn(t('q_btn_ok'), 'quiz-answer', 'safe', '0'));
        box.appendChild(row);
        return;
    }
    const right = quiz.answered === q.label;
    const fb = el('div', 'quiz-fb ' + (right ? 'good' : 'bad'));
    fb.append(el('strong', '', t(right ? 'q_correct' : 'q_wrong')), el('div', '', t(q.label === 1 ? 'q_truth_scam' : 'q_truth_ok')));
    fb.appendChild(el('div', 'muted', t('q_engine', { verdict: t(verdictKey(q.res)), score: q.res.score })));
    const risky = q.res.signals.filter((s) => s.kind === 'risk').slice(0, 3);
    if (risky.length) {
        const ul = el('ul', 'list');
        risky.forEach((s) => ul.appendChild(el('li', '', t('sig_' + s.code, s.p))));
        fb.appendChild(ul);
    }
    box.appendChild(fb);
    box.appendChild(mkBtn(t(quiz.i + 1 >= n ? 'q_finish' : 'q_next'), 'quiz-next', 'primary'));
}

const CSV_MAX_ROWS = 2000;
const hdrKey = (c) => normalizeText(String(c).replace(/"/g, '')).replace(/^ال/, '');
const TEXT_HEADERS = ['text', 'message', 'msg', 'content', 'نص', 'رساله'];
const LABEL_HEADERS = ['label', 'class', 'target', 'تصنيف', 'نوع'];

function parseCsv(text) {
    const src = text.replace(/^\uFEFF/, '');
    const first = (src.split(/\r?\n/)[0] || '');
    const delim = first.includes(',') ? ',' : first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
    const rows = [];
    let row = [], cur = '', inQ = false;
    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (inQ) {
            if (c === '"') { if (src[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c;
        } else if (c === '"') inQ = true;
        else if (c === delim) { row.push(cur); cur = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && src[i + 1] === '\n') i++;
            row.push(cur); cur = '';
            if (row.some((x) => x.trim() !== '')) rows.push(row);
            row = [];
        } else cur += c;
    }
    row.push(cur);
    if (row.some((x) => x.trim() !== '')) rows.push(row);
    return rows;
}

function normLabel(v) {
    const x = normalizeText(String(v === undefined ? '' : v));
    if (['1', 'scam', 'fraud', 'spam', 'phishing', 'نصب', 'احتيال', 'true', 'yes'].includes(x)) return 1;
    if (['0', 'ham', 'legit', 'legitimate', 'safe', 'سليم', 'سليمه', 'عادي', 'false', 'no'].includes(x)) return 0;
    return null;
}

function parseMessages(raw) {
    const text = String(raw || '').trim();
    if (!text) return [];
    const firstLine = text.split(/\r?\n/)[0];
    const headCells = firstLine.split(/[,;\t]/).map(hdrKey);
    const tIdx = headCells.findIndex((c) => TEXT_HEADERS.includes(c));
    const KNOWN = TEXT_HEADERS.concat(LABEL_HEADERS, ['id', 'no', 'index', 'رقم', 'م']);
    if (headCells.length >= 2 && tIdx !== -1 && headCells.every((c) => KNOWN.includes(c))) {
        const lIdx = headCells.findIndex((c) => LABEL_HEADERS.includes(c));
        return parseCsv(text).slice(1)
            .map((r) => ({ text: String(r[tIdx] || '').trim(), label: lIdx === -1 ? null : normLabel(r[lIdx]) }))
            .filter((r) => r.text);
    }
    return text.split(/\r?\n/).map((l) => ({ text: l.trim(), label: null })).filter((r) => r.text);
}

function runCsv() {
    const all = parseMessages($('csvText').value);
    const rows = all.slice(0, CSV_MAX_ROWS);
    if (!rows.length) { csvRows = null; renderCsv(); return showToast(t('csv_empty'), 'err'); }
    csvRows = rows.map((r, i) => ({
        id: i + 1,
        text: r.text.slice(0, 3000),
        label: r.label,
        score: runAnalysis(r.text.slice(0, 3000), { blacklist: [] }).score,
        cut: all.length > rows.length
    }));
    const labeled = csvRows.filter((r) => r.label !== null);
    customScored = labeled.length ? labeled.map((r) => ({ id: r.id, set: 'custom', label: r.label, text: r.text, score: r.score })) : null;
    const opt = $('evSet').querySelector('option[value="custom"]');
    if (opt) opt.hidden = !customScored;
    if (customScored) {
        if (!evalDone) runEvaluation();
        $('evSet').value = 'custom';
        renderEval();
    } else if ($('evSet').value === 'custom') {
        $('evSet').value = 'test';
        if (evalDone) renderEval();
    }
    renderCsv();
}

function renderCsv() {
    const table = $('csvTable');
    if (!table) return;
    const sum = $('csvSummary');
    $('csvDlBtn').hidden = !csvRows;
    if (!csvRows) { table.hidden = true; sum.textContent = ''; return; }
    const labeledN = csvRows.filter((r) => r.label !== null).length;
    sum.textContent = t('csv_summary', { n: csvRows.length, f: csvRows.filter((r) => r.score >= THRESHOLDS.warning).length, l: labeledN })
        + (csvRows[0].cut ? ' ' + t('csv_cut', { n: CSV_MAX_ROWS }) : '');
    table.hidden = false;
    table.innerHTML = '';
    const head = document.createElement('tr');
    ['#', t('csv_col_score'), t('csv_col_label'), t('csv_col_text')].forEach((h) => head.appendChild(el('th', '', h)));
    table.appendChild(head);
    csvRows.slice(0, 100).forEach((r) => {
        const tr = document.createElement('tr');
        const lvl = levelOf(r.score);
        const scoreTd = el('td');
        scoreTd.appendChild(el('span', 'tag ' + (lvl === 'danger' ? 'bad' : lvl === 'warning' ? 'warn' : ''), String(r.score)));
        const textTd = el('td', 'cell-text', r.text.slice(0, 120));
        textTd.dir = 'auto';
        tr.append(el('td', '', String(r.id)), scoreTd, el('td', '', r.label === null ? '' : t(r.label === 1 ? 'csv_scam' : 'csv_ok')), textTd);
        table.appendChild(tr);
    });
}

const csvEscape = (v) => '"' + String(v).replace(/"/g, '""') + '"';

function downloadFile(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(t('t_dl'), 'ok');
}

function downloadCsv() {
    if (!csvRows) return;
    const activeThr = ($('thr') && Number($('thr').value)) || THRESHOLDS.warning;
    const lines = ['id,score,level,predicted_scam,label,text'];
    csvRows.forEach((r) => {
        lines.push([r.id, r.score, levelOf(r.score), r.score >= activeThr ? 1 : 0, r.label === null ? '' : r.label, csvEscape(r.text)].join(','));
    });
    downloadFile('mekshaf-results.csv', '\uFEFF' + lines.join('\n'), 'text/csv;charset=utf-8');
}

function refreshDynamic() {
    renderHelpItems();
    renderHistory();
    renderQuiz();
    renderCsv();
    renderSimulator();
}

const ACTIONS = {
    tab: (n) => switchTab(n.dataset.tab),
    lang: () => applyLang(LANG === 'ar' ? 'en' : 'ar'),
    example: (n) => { $('inputText').value = EXAMPLES[n.dataset.ex] || ''; analyzeNow(); },
    clear: () => { $('inputText').value = ''; analyzeNow(); $('inputText').focus(); },
    block: (n) => blockNumber(n.dataset.number),
    unblock: (n) => { BLACKLIST = BLACKLIST.filter((x) => x !== n.dataset.number); saveBlacklist(); renderBlacklist(); showToast(t('t_removed')); },
    'add-block': () => { blockNumber($('blInput').value); $('blInput').value = ''; },
    'share-summary': () => shareWarning(),
    'copy-summary': () => {
        if (!lastResult) return showToast(t('t_scan_first'), 'err');
        copyWithToast(t('summary', { verdict: t(verdictKey(lastResult)), score: lastResult.score }));
    },
    'to-report': () => { switchTab('report'); $('repPhone').focus(); },
    social: () => checkSocial(),
    'gen-report': () => {
        const text = buildReport();
        const out = $('repOut');
        out.value = text;
        out.hidden = false;
        $('copyReportBtn').hidden = false;
        $('dlReportBtn').hidden = false;
        copyWithToast(text, t('t_report_ok'));
    },
    'copy-report': () => copyWithToast($('repOut').value),
    'dl-report': () => downloadFile('mekshaf-report.txt', $('repOut').value, 'text/plain;charset=utf-8'),
    theme: () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        store.write(STORAGE_KEYS.theme, next);
    },
    paste: () => pasteFromClipboard(),
    'save-hist': () => saveToHistory(),
    'clear-hist': () => { store.write(STORAGE_KEYS.history, []); renderHistory(); showToast(t('t_hist_cleared')); },
    'load-hist': (n) => {
        const item = loadHistory()[Number(n.dataset.index)];
        if (!item) return;
        $('inputText').value = item.text;
        analyzeNow();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    'help-plan': () => buildHelpPlan(),
    'quiz-start': () => quizStart(),
    'quiz-answer': (n) => quizAnswer(Number(n.dataset.ans)),
    'quiz-next': () => quizNext(),
    'csv-run': () => runCsv(),
    'csv-download': () => downloadCsv(),
    'sim-pick': (n) => { simState = { scenarioId: n.dataset.simId, step: 1 }; renderSimulator(); },
    'sim-step': () => { simState.step++; renderSimulator(); },
    'sim-reset': () => { simState.step = 0; renderSimulator(); },
    'sim-to-scan': () => {
        const sc = SIM_SCENARIOS.find((s) => s.id === simState.scenarioId) || SIM_SCENARIOS[0];
        switchTab('scan');
        $('inputText').value = sc.message;
        analyzeNow();
    },
    'quick-scan': () => openQuickScan(),
    'close-quick': () => closeQuickScan(),
    'quick-run': () => runQuickScan(),
    'quick-open-full': () => {
        const txt = $('quickInput').value.trim();
        closeQuickScan();
        switchTab('scan');
        if (txt) { $('inputText').value = txt; analyzeNow(); }
    },
    'install-pwa': async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if ($('installBtn')) $('installBtn').hidden = true;
    }
};

function initApp() {
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        if ($('installBtn')) $('installBtn').hidden = false;
    });

    document.addEventListener('click', (e) => {
        const n = e.target.closest('[data-action]');
        if (!n || !ACTIONS[n.dataset.action]) return;
        try { ACTIONS[n.dataset.action](n); } catch (err) { console.error(err); showToast('Error', 'err'); }
    });
    $('inputText').addEventListener('input', () => {
        clearTimeout(liveTimer);
        liveTimer = setTimeout(analyzeNow, 250);
    });
    $('thr').addEventListener('input', renderEval);
    $('evSet').addEventListener('change', renderEval);
    $('blInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') ACTIONS['add-block'](); });

    $('csvFile').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => { $('csvText').value = String(reader.result || ''); showToast(t('csv_loaded'), 'ok'); };
        reader.onerror = () => showToast('Error', 'err');
        reader.readAsText(f, 'utf-8');
    });

    initTheme();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    applyLang(store.read(STORAGE_KEYS.lang, 'ar') === 'en' ? 'en' : 'ar');
}

if (HAS_DOM) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp); else initApp();
}