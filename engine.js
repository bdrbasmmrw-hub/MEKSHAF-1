'use strict';

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function normalizeText(s) {
    return String(s || '')
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[’‘`´]/g, "'")
        .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
        .replace(/\s+/g, ' ').trim();
}

function normalizeLinkText(s) {
    return String(s || '')
        .replace(/\bhxxps?:\/\//gi, (m) => (m.toLowerCase().startsWith('hxxps') ? 'https://' : 'http://'))
        .replace(/\(\s*\.\s*\)|\[\s*\.\s*\]|\(\s*dot\s*\)|\[\s*dot\s*\]/gi, '.');
}

const AR = '\\u0621-\\u064A';

function buildMatcher(raw) {
    const kw = normalizeText(raw);
    const esc = escapeRegex(kw);
    if (/[\u0600-\u06FF]/.test(kw)) {
        if (kw.replace(/ /g, '').length <= 4) {
            return { kw, re: new RegExp(`(^|[^${AR}])(?:[وبلفك]?(?:ال)?)${esc}(?:كم|ها|هم|نا|ك|ي|ه)?(?![${AR}])`) };
        }
        return { kw, re: null };
    }
    return { kw, re: new RegExp(`(^|[^a-z0-9])${esc}(?![a-z0-9])`) };
}

function buildMatchers(list) {
    const seen = new Set();
    return list.map(buildMatcher).filter((m) => m.kw && !seen.has(m.kw) && seen.add(m.kw));
}

const hit = (norm, m) => (m.re ? m.re.test(norm) : norm.includes(m.kw));
const hits = (norm, ms) => ms.filter((m) => hit(norm, m));

const TACTICS = {
    secret: {
        pts: 35,
        words: [
            'otp', 'cvv', 'cvc', 'pin', 'password', 'passcode', 'verification code', 'credit card', 'card number',
            'باسورد', 'كلمة السر', 'كلمة المرور', 'الرقم السري', 'الكود السري', 'كود التحقق', 'كود التفعيل',
            'رقم الكارت', 'رقم البطاقة', 'رقم بطاقتك', 'رقم الفيزا', 'ظهر الفيزا', 'ضهر الفيزا', 'الأرقام الثلاثة',
            'الرقم القومي', 'الكود اللي وصلك', 'الكود الي وصلك', 'الكود المرسل', 'رمز التحقق', 'رمز التفعيل', 'الرمز السري',
            'bank details', 'account details', 'بيانات حسابك البنكي', 'بيانات بطاقتك'
        ]
    },
    payment: {
        pts: 25,
        words: [
            'حولي', 'تحولي', 'حول مبلغ', 'حول فلوس', 'حول الفلوس', 'حول لي', 'ادفع', 'ادفعي', 'سدد', 'سداد', 'رسوم', 'مصاريف', 'عربون', 'ابعت فلوس', 'ابعت مبلغ', 'ارسل مبلغ',
            'pay', 'fee', 'fees', 'transfer', 'deposit', 'send money', 'wire'
        ]
    },
    fear: {
        pts: 20,
        words: [
            'ايقاف', 'موقوف', 'مقفل', 'هيتقفل', 'هتتقفل', 'هيتوقف', 'تم تعليق', 'سيتم فصل', 'فصل التيار', 'سيتم حظر', 'حظر',
            'تجميد', 'اختراق', 'غرامة', 'خلال ساعة', 'خلال 24 ساعة', 'اخر فرصة', 'فورا', 'عاجل', 'بسرعة', 'محتجز',
            'قبل انتهاء المهلة', 'سيتم قطع', 'قطع الخدمة', 'محجوز', 'تم حجز', 'غير مصرح',
            'will be deleted', 'will be closed', 'will be suspended', 'suspended', 'locked', 'blocked', 'urgent', 'immediately', 'final notice', 'failed', 'expired', 'unauthorized'
        ]
    },
    greed: {
        pts: 25,
        words: [
            'مبروك', 'تهانينا', 'كسبت', 'ربحت', 'اربح', 'ربح مضمون', 'ربح يوميا', 'جايزة', 'جائزة', 'جايزتك', 'جائزتك',
            'هدية', 'هديتك', 'مجانا', 'مجاني', 'مجانية', 'تعويض', 'منحة', 'مكافأة', 'تم اختيارك', 'لايكات',
            'العمل من المنزل', 'العمل من البيت', 'congratulations', 'winner', 'you won', 'prize', 'free', 'reward',
            'bonus', 'guaranteed', 'million dollars', 'lottery', 'تم ترشيحك', 'بدون فوائد', 'soldier', 'trustworthy person', 'inheritance', 'beneficiary', 'next of kin', 'ميراث'
        ]
    },
    friend: {
        pts: 20,
        words: ['رقمي اتغير', 'رقمي الجديد', 'رقمي المؤقت', 'رقم جديد', 'موبايلي اتكسر', 'my new number', 'new number', 'محتاج فلوس', 'محتاج مبلغ', 'سلفني', 'سلفة']
    },
    auth: {
        pts: 7,
        words: [
            'بنك', 'البنك', 'بنك مصر', 'الاهلي', 'cib', 'فودافون', 'اتصالات', 'اورنج', 'انستا باي', 'instapay', 'فوري',
            'مخالفة مرور', 'مخالفات المرور', 'التموين', 'الجمارك', 'التضامن', 'الضرائب', 'وزارة', 'البريد', 'خدمة العملاء',
            'paypal', 'netflix', 'amazon', 'امازون', 'apple', 'microsoft', 'facebook', 'فيسبوك', 'bank', 'customer service'
        ]
    }
};

const PROTECT = {
    pts: -35,
    words: [
        'تم تغيير كلمة', 'changed successfully', 'التطبيق الرسمي', 'official app', 'لا تشاركه', 'لا تشارك',
        'لا تقم بمشاركة', 'متشاركش', 'ماتشاركش', 'لن نطلب منك', 'do not share', "don't share", 'never share', 'will never ask'
    ]
};

const TACTIC_MATCHERS = Object.fromEntries(Object.entries(TACTICS).map(([k, v]) => [k, buildMatchers(v.words)]));
const PROTECT_MATCHERS = buildMatchers(PROTECT.words);
const ALL_LEXICON = [].concat(...Object.values(TACTIC_MATCHERS));

const PAYMENT_REQ_RE = /(?:^|[^\u0621-\u064Aa-z])(?:حول|حولي|تحولي|ابعت|ابعتي|ارسل|ادفع|ادفعي|سدد|send|pay|transfer|wire)\s+(?:لي\s+|لنا\s+)?(?:مبلغ\s+)?(?:\$\s?\d[\d,.]*|\d[\d,.]*\s*(?:جنيه|دولار|egp|usd|dollars?|pounds?))/;
const LARGE_SUM_RE = /(?:[$£€]\s?\d{1,3}(?:,\d{3}){2,}|\d{1,3}(?:,\d{3}){2,}\s*(?:dollars?|usd|pounds?|دولار))/i;

const BRANDS = {
    facebook: ['facebook.com', 'fb.com', 'fb.me', 'facebookmail.com', 'fbcdn.net', 'messenger.com'],
    instagram: ['instagram.com'],
    whatsapp: ['whatsapp.com', 'whatsapp.net', 'wa.me'],
    google: ['google.com', 'google.com.eg', 'googleapis.com', 'googleusercontent.com', 'gstatic.com', 'gmail.com', 'goo.gl', 'youtube.com'],
    apple: ['apple.com', 'icloud.com'],
    paypal: ['paypal.com', 'paypal.me'],
    netflix: ['netflix.com'],
    amazon: ['amazon.com', 'amazon.eg', 'amazon.co.uk', 'amazonaws.com'],
    vodafone: ['vodafone.com.eg', 'vodafone.com', 'vf.eg'],
    orange: ['orange.eg', 'orange.com'],
    etisalat: ['etisalat.eg', 'eand.com.eg'],
    we: ['te.eg', 'billing.te.eg', 'my.te.eg'],
    banquemisr: ['banquemisr.com'],
    nbe: ['nbe.com.eg'],
    cib: ['cibeg.com'],
    fawry: ['fawry.com'],
    instapay: ['instapay.eg']
};

const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'is.gd', 'rb.gy', 'shorturl.at', 'tiny.cc', 'goo.gl', 'ow.ly', 'buff.ly'];
const BAD_TLDS = ['xyz', 'top', 'tk', 'ml', 'ga', 'cf', 'gq', 'click', 'work', 'icu', 'buzz', 'rest', 'cc', 'pw', 'support', 'online', 'site', 'vip', 'link', 'live', 'shop', 'monster'];
const CHAT_HOSTS = ['t.me', 'telegram.me', 'wa.me', 'chat.whatsapp.com'];
const UGC_HOSTS = ['forms.gle', 'docs.google.com', 'sites.google.com', 'drive.google.com', 'googleusercontent.com', 'firebaseapp.com', 'web.app', 'github.io', 'blogspot.com', 'weebly.com', 'wixsite.com', 'netlify.app', 'vercel.app', 'pages.dev', '000webhostapp.com', 'godaddysites.com'];

function levenshtein(a, b) {
    const d = [];
    for (let i = 0; i <= a.length; i++) d[i] = [i];
    for (let j = 0; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
    }
    return d[a.length][b.length];
}

const LEET = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '$': 's', '@': 'a' };
const leet = (s) => s.toLowerCase().replace(/[013457$@]/g, (c) => LEET[c]).replace(/(rn|vv)/g, (m) => (m === 'rn' ? 'm' : 'w'));

const TWO_PART_SUFFIX = ['com.eg', 'org.eg', 'edu.eg', 'gov.eg', 'net.eg', 'co.uk', 'com.au', 'com.sa'];
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function hostParts(host) {
    const labels = host.split('.');
    if (IPV4_RE.test(host) || labels.length < 2) return { sub: '', main: host, suffix: '' };
    const two = labels.slice(-2).join('.');
    const sufLen = TWO_PART_SUFFIX.includes(two) ? 2 : 1;
    const suffix = labels.slice(-sufLen).join('.');
    const main = labels[labels.length - sufLen - 1] || '';
    const sub = labels.slice(0, labels.length - sufLen - 1).join('.');
    return { sub, main, suffix };
}

const hostIn = (host, list) => list.some((d) => host === d || host.endsWith('.' + d));
const isOfficial = (host) => Object.values(BRANDS).some((d) => hostIn(host, d));

function detectSpoof(host) {
    const parts = hostParts(host);
    const candidates = [parts.main, ...parts.sub.split(/[.\-]/), ...parts.main.split(/[-_]/)]
        .map((x) => leet(x))
        .filter(Boolean);

    for (const [brand, domains] of Object.entries(BRANDS)) {
        if (brand.length < 3) continue;
        if (brand.length <= 3) {
            if (candidates.includes(brand)) return domains[0];
            continue;
        }
        const threshold = brand.length >= 8 ? 2 : 1;
        for (const cand of candidates) {
            if (cand === brand) return domains[0];
            if (cand.length >= 4 && cand.includes(brand) && cand.length <= brand.length + 6) return domains[0];
            if (cand.length <= 40 && Math.abs(cand.length - brand.length) <= threshold) {
                const d = levenshtein(cand, brand);
                if (d > 0 && d <= threshold) return domains[0];
            }
        }
    }
    return null;
}

const LABEL = '[a-z0-9\\-_~%@:]';
const URL_RE = new RegExp(
    '(?:https?:\\/\\/)?(?:(?:' + LABEL + '+\\.)+[a-z]{2,}|\\d{1,3}(?:\\.\\d{1,3}){3})(?::\\d{1,5})?(?:[\\/?#][^\\s\\u060C\\u061B\\u061F"\'<>]*)?', 'gi');
const HOMOGRAPH_RE = /[a-z0-9\-]*[\u0370-\u03FF\u0400-\u04FF]+[a-z0-9\-\u0370-\u03FF\u0400-\u04FF]*\.[a-z]{2,}/i;

function parseUrl(raw) {
    const s = raw.trim().replace(/[.,;:!?)\]}»]+$/, '');
    if (!s) return null;
    const hasProto = /^https?:\/\//i.test(s);
    const plainHttp = /^http:\/\//i.test(s);
    const noProto = s.replace(/^https?:\/\//i, '');
    const authority = noProto.split(/[\/?#\\]/)[0];
    const rest = noProto.slice(authority.length);
    let host = authority, hasAtTrap = false, isEmail = false;
    const at = authority.lastIndexOf('@');
    if (at !== -1) {
        host = authority.slice(at + 1);
        if (hasProto || rest.length > 0) hasAtTrap = true; else isEmail = true;
    }
    host = host.split(':')[0].toLowerCase().replace(/\.+$/, '');
    if (!host || !/^[a-z0-9._-]+$/.test(host) || !host.includes('.')) return null;
    return { raw: s, key: host + rest, host, path: rest || '/', hasProto, plainHttp, hasAtTrap, isEmail };
}

const FILE_EXT_RE = /\.(?:pdf|jpe?g|png|gif|webp|bmp|txt|docx?|xlsx?|pptx?|csv|mp3|mp4|wav|json|js|css|html?)$/i;

function findUrls(text) {
    const cleanText = normalizeLinkText(text).replace(/\b([a-z]{2,}):(?=[a-z0-9-]+\.[a-z]{2,})/gi, '$1 ');
    const seen = new Set(), out = [];
    for (const m of cleanText.matchAll(URL_RE)) {
        const info = parseUrl(m[0]);
        if (info && !info.hasProto && info.path === '/' && FILE_EXT_RE.test(info.host)) continue;
        if (info && !seen.has(info.key)) { seen.add(info.key); out.push(info); }
    }
    return out;
}

function analyzeUrl(info) {
    const sig = [];
    const add = (code, pts, p) => sig.push({ code, pts, kind: 'risk', p: p || {} });
    const { host } = info;
    const isIp = IPV4_RE.test(host);
    const chat = hostIn(host, CHAT_HOSTS), ugc = hostIn(host, UGC_HOSTS), short = hostIn(host, SHORTENERS);
    const puny = host.includes('xn--'), official = isOfficial(host);

    if (info.hasAtTrap) add('at', 95, { host });
    if (isIp) add('ip', 35, { host });
    if (short) add('short', 30, { host });
    if (chat) add('chat', 20, { host });
    if (ugc) add('ugc', 20, { host });
    if (puny) add('puny', 45);

    if (official && !info.hasAtTrap && !isIp && !short && !chat && !ugc && !puny) {
        return { signals: [{ code: 'official', pts: 0, kind: 'good', p: { host } }], official: true };
    }
    if (!isIp && !official) {
        const brand = detectSpoof(host);
        if (brand) add('spoof', 90, { host, brand });
        const tld = host.split('.').pop();
        if (BAD_TLDS.includes(tld)) add('tld', 25, { tld });
        if ((host.match(/-/g) || []).length >= 3) add('dash', 15);
        if (host.split('.').length >= 5) add('sub', 10);
    }
    if (info.plainHttp) add('http', 10);
    return { signals: sig, official: false };
}

const PHONE_RE = /(^|\D)(?:\+?(?:00)?20|0)(1[0125]\d{8})(?!\d)/g;

function extractPhones(raw) {
    const base = normalizeText(raw);
    const merged = base.replace(/(\d)[ \-.](?=\d)/g, '$1');
    const found = new Set();
    for (const text of [base, merged]) {
        for (const m of text.matchAll(PHONE_RE)) found.add('0' + m[2]);
    }
    return [...found];
}

const PROVIDERS = { '010': 'Vodafone', '011': 'e&', '012': 'Orange', '015': 'WE' };
const providerOf = (n) => PROVIDERS[n.slice(0, 3)] || '';

function runAnalysis(text, opts) {
    const blacklist = opts && opts.blacklist ? opts.blacklist : BLACKLIST;
    const signals = [];
    const urls = findUrls(text);
    let officialCount = 0, urlRisk = 0;

    urls.forEach((u) => {
        const r = analyzeUrl(u);
        if (r.official) officialCount++;
        r.signals.forEach((s) => { signals.push(s); if (s.kind === 'risk') urlRisk += s.pts; });
    });
    if (HOMOGRAPH_RE.test(normalizeLinkText(text))) {
        signals.push({ code: 'homo', pts: 45, kind: 'risk', p: {} });
        urlRisk += 45;
    }

    const norm = normalizeText(text);
    const found = {};
    for (const [name, ms] of Object.entries(TACTIC_MATCHERS)) {
        const h = hits(norm, ms);
        const terms = h.slice(0, 3).map((x) => x.kw);
        if (name === 'payment' && !h.length) {
            const m = norm.match(PAYMENT_REQ_RE);
            if (m) terms.push(m[0].replace(/^[^\u0621-\u064Aa-z]+/, '').trim());
        }
        if (name === 'greed' && !h.length) {
            const m = norm.match(LARGE_SUM_RE);
            if (m) terms.push(m[0]);
        }
        if (terms.length) {
            found[name] = true;
            signals.push({ code: name, pts: TACTICS[name].pts, kind: 'risk', p: { terms: terms.join('، ') } });
        }
    }

    if (PROTECT_MATCHERS.some((m) => hit(norm, m))) signals.push({ code: 'protect', pts: PROTECT.pts, kind: 'good', p: {} });

    if (found.greed && (found.payment || found.secret || urlRisk > 0)) signals.push({ code: 'combo_greed', pts: 15, kind: 'risk', p: {} });
    if (found.auth && (found.fear || found.secret || urlRisk > 0)) signals.push({ code: 'combo_auth', pts: 15, kind: 'risk', p: {} });

    const pressure = found.payment || found.greed || found.secret || found.fear;
    const phones = extractPhones(text).map((number) => ({ number, provider: providerOf(number), blacklisted: blacklist.includes(number) }));
    phones.forEach((p) => {
        if (p.blacklisted) signals.push({ code: 'phone_black', pts: 85, kind: 'risk', p: { num: p.number } });
        else if (pressure) signals.push({ code: 'phone_ctx', pts: 20, kind: 'risk', p: { num: p.number } });
    });

    if (!signals.some((s) => s.kind === 'risk')) {
        signals.push(officialCount ? { code: 'none_official', pts: 0, kind: 'good', p: {} } : { code: 'none', pts: 0, kind: 'info', p: {} });
    }

    const raw = signals.reduce((sum, s) => sum + s.pts, 0);
    const score = Math.max(0, Math.min(100, Math.round(raw)));
    const level = levelOf(score);
    return { score, level, signals, urls, phones, officialCount, category: level === 'safe' ? null : detectCategory(norm) };
}

const CATEGORY_WORDS = {
    delivery: ['شحنة', 'طرد', 'الجمارك', 'البريد', 'توصيل', 'مصاريف الشحن', 'shipment', 'package', 'parcel', 'delivery', 'courier', 'customs', 'امازون', 'amazon', 'dhl', 'aramex'],
    invest: ['استثمار', 'ارباح', 'ربح مضمون', 'ربح يوميا', 'وظيفة', 'العمل من المنزل', 'العمل من البيت', 'لايكات', 'عملات رقمية', 'بيتكوين', 'bitcoin', 'crypto', 'investment', 'forex', 'قرض', 'loan', 'job'],
    govt: ['تموين', 'منحة', 'التضامن', 'تكافل', 'مخالفة', 'الضرائب', 'الكهرباء', 'المياه', 'فاتورة', 'معاش', 'وزارة', 'دعم الدولة', 'الدعم الحكومي'],
    account: ['فيسبوك', 'facebook', 'واتساب', 'whatsapp', 'انستجرام', 'instagram', 'تيليجرام', 'telegram', 'google', 'apple id', 'netflix', 'microsoft', 'paypal', 'account'],
    bank: ['بنك', 'البنك', 'بطاقة', 'فيزا', 'كارت', 'instapay', 'انستا باي', 'فودافون كاش', 'محفظة', 'bank', 'card', 'cib', 'الاهلي', 'بنك مصر', 'visa'],
    prize: ['مبروك', 'تهانينا', 'جايزة', 'جائزة', 'ربحت', 'كسبت', 'مسابقة', 'السحب', 'هدية', 'prize', 'winner', 'lottery', 'congratulations'],
    friend: ['رقمي اتغير', 'رقمي الجديد', 'رقمي المؤقت', 'موبايلي اتكسر', 'new number', 'محتاج فلوس', 'محتاج مبلغ']
};
const CATEGORY_PRIORITY = ['friend', 'delivery', 'invest', 'govt', 'prize', 'account', 'bank'];
const CATEGORY_MATCHERS = Object.fromEntries(Object.entries(CATEGORY_WORDS).map(([k, v]) => [k, buildMatchers(v)]));

function detectCategory(norm) {
    let best = null, bestN = 0;
    CATEGORY_PRIORITY.forEach((c) => {
        const n = hits(norm, CATEGORY_MATCHERS[c]).length;
        if (n > bestN) { best = c; bestN = n; }
    });
    return best;
}

const THRESHOLDS = { warning: 30, danger: 70 };
const levelOf = (s) => (s >= THRESHOLDS.danger ? 'danger' : s >= THRESHOLDS.warning ? 'warning' : 'safe');

const SOCIAL_HOSTS = ['facebook.com', 'fb.com', 'fb.me', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'youtube.com', 'youtu.be'];
const RISKY_SLUG_RE = /(gift|giveaway|winner|bonus|prize|cash|free|support|help|eg-|-eg|20[2-3]\d)/;
const BIO_SECRET = buildMatchers(TACTICS.secret.words);
const BIO_LURE = buildMatchers(['مبروك', 'جايزة', 'جايزتك', 'فودافون كاش', 'انستا باي', 'ابعت رقمك', 'واتساب']);

function parseSocialUrl(input) {
    try {
        const u = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
        if (!u.hostname.includes('.')) return null;
        return { host: u.hostname.toLowerCase().replace(/^(www|m|mbasic|web)\./, ''), path: u.pathname.toLowerCase(), search: u.search.toLowerCase() };
    } catch (e) { return null; }
}

function analyzeSocial(urlInput, bioInput) {
    const url = String(urlInput || '').trim();
    const bio = normalizeText(bioInput || '');
    const findings = [];
    let score = 0;
    const add = (code, pts) => { score += pts; findings.push(code); };

    if (url) {
        const p = parseSocialUrl(url);
        if (!p) return { invalid: true };
        const isSocial = SOCIAL_HOSTS.some((d) => hostIn(p.host, [d]));
        if (hostIn(p.host, CHAT_HOSTS)) add('soc_chat', 30);
        else if (!isSocial) add('soc_external', 50);
        if (/^l?m?\.facebook\.com$/.test(p.host) && p.path.startsWith('/l.php')) add('soc_redirect', 40);
        if (isSocial && RISKY_SLUG_RE.test(p.host + p.path)) add('soc_slug', 30);
        if (p.path === '/profile.php' && /[?&]id=\d+/.test(p.search)) add('soc_profile', 25);
    }
    if (bio && (BIO_SECRET.some((m) => hit(bio, m)) || hits(bio, BIO_LURE).length >= 2)) add('soc_bio', 45);

    const level = score >= 40 ? 'danger' : score >= 20 ? 'warning' : 'safe';
    return { level, score, findings };
}

function scoreDataset(ds) {
    return ds.map((d) => ({ id: d.id, set: d.set, label: d.label, text: d.text, score: runAnalysis(d.text, { blacklist: [] }).score }));
}

function metricsAt(scored, th) {
    let tp = 0, fp = 0, tn = 0, fn = 0;
    scored.forEach((s) => {
        const pred = s.score >= th;
        if (s.label === 1) { if (pred) tp++; else fn++; } else if (pred) fp++; else tn++;
    });
    const div = (a, b) => (b ? a / b : null);
    const precision = div(tp, tp + fp), recall = div(tp, tp + fn);
    const f1 = precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : null;
    return { tp, fp, tn, fn, accuracy: div(tp + tn, tp + fp + tn + fn), precision, recall, f1 };
}

const sweepThresholds = (scored) => Array.from({ length: 19 }, (_, i) => (i + 1) * 5).map((th) => ({ th, ...metricsAt(scored, th) }));

const SIM_SCENARIOS = [
    {
        id: 'wallet',
        titleAr: 'فودافون كاش وهمي',
        titleEn: 'Fake e-wallet alert',
        message: 'تم إيقاف محفظتك مؤقتاً بسبب محاولة دخول غير مصرح بها. أرسل كود التحقق OTP أو ادخل بياناتك فوراً عبر https://vodafone-eg-verify.xyz لتفادي تجميد الحساب.',
        stepsAr: [
            { title: 'الخطوة 1: ترهيب واستعجال', text: 'بدأ بجملة "تم إيقاف محفظتك مؤقتاً" و"فوراً" عشان يخليك تتصرف بسرعة من غير ما تفكر أو تسأل.', trap: true },
            { title: 'الخطوة 2: طلب كود OTP', text: 'طلب كود التحقق أو البيانات — والكود ده بيفتح الحساب للغير، والجهة الحقيقية مبتطلبوش.', trap: true },
            { title: 'الخطوة 3: دومين مقلّد وامتداد مشبوه', text: 'الرابط يستخدم vodafone-eg-verify.xyz بدل الدومين الرسمي، وامتداد .xyz شائع في صفحات التصيّد.', trap: true }
        ],
        stepsEn: [
            { title: 'Step 1: Fear and urgency', text: 'Opens with a suspension threat and "immediately" to push you into acting without thinking.', trap: true },
            { title: 'Step 2: Asking for OTP', text: 'Asks for your verification code — legitimate services do not ask you to hand over login codes.', trap: true },
            { title: 'Step 3: Look-alike domain & risky TLD', text: 'Uses vodafone-eg-verify.xyz instead of the official domain, on a .xyz extension common in scams.', trap: true }
        ]
    },
    {
        id: 'parcel',
        titleAr: 'رسالة شحنة ورسوم',
        titleEn: 'Parcel fee scam',
        message: 'عذراً، تعذّر تسليم شحنتك لعدم سداد رسوم جمركية قدرها 45 جنيه. ادفع الآن من خلال http://bit.ly/ship-eg-pay خلال ساعة وإلا سيتم إرجاع الطرد.',
        stepsAr: [
            { title: 'الخطوة 1: إغراء/ربط بشحنة متوقعة', text: 'أي حد منتظر أوردر ممكن يصدّق إن في رسوم ناقصة على شحنته.', trap: false },
            { title: 'الخطوة 2: ضغط بالوقت + دفع مقدّم', text: 'ربط الدفع بمهلة "خلال ساعة" وطلب رسوم صغيرة لتسهيل الدفع.', trap: true },
            { title: 'الخطوة 3: رابط مختصر وHTTP غير مشفّر', text: 'استخدم رابط مختصر (bit.ly) مع http عشان يخفي وجهته الحقيقية.', trap: true }
        ],
        stepsEn: [
            { title: 'Step 1: Relatable parcel hook', text: 'Targets anyone expecting a delivery who might assume a fee is due.', trap: false },
            { title: 'Step 2: Time pressure + upfront fee', text: 'Adds a one-hour deadline and asks for a small fee to lower your guard.', trap: true },
            { title: 'Step 3: Link shortener & plain HTTP', text: 'Hides the destination behind a short link and unencrypted http.', trap: true }
        ]
    },
    {
        id: 'friend',
        titleAr: 'رقمي اتغير / مساعدة',
        titleEn: 'New number impersonation',
        message: 'أهلاً، أنا رقمي اتغير وموبايلي القديم فصل. محتاج تحولي 1500 جنيه ضروري دلوقتي وهردهملك بليل على نفس الرقم.',
        stepsAr: [
            { title: 'الخطوة 1: ادعاء تغيير الرقم', text: 'بيبدأ بـ "رقمي اتغير" عشان يبرر إن الرقم غريب ومش متسجل عندك.', trap: true },
            { title: 'الخطوة 2: طلب تحويل مالي عاجل', text: 'بيطلب مبلغ محدد فوراً ويعد برجوعه قريب عشان يستعطفك.', trap: true },
            { title: 'الخطوة 3: التحقق الصوتي ينقذك', text: 'الحل دايماً إنك تكلم الشخص على رقمه القديم المعروف وتسمع صوته بنفسك.', trap: false }
        ],
        stepsEn: [
            { title: 'Step 1: Claiming a new number', text: 'Uses "my number changed" to explain why an unfamiliar number is messaging you.', trap: true },
            { title: 'Step 2: Urgent money request', text: 'Asks for an immediate transfer with a quick repayment promise to create sympathy.', trap: true },
            { title: 'Step 3: Voice check on old number', text: 'Always call the person on their known number and verify by voice first.', trap: false }
        ]
    }
];