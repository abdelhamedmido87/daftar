/* دفتر المحل — الواجهة (١/٢) */
(function () {
  'use strict';
  var E = window.Engine;
  var APP_NAME = 'دفتر المحل';
  var CREDIT = 'صنع بواسطة عبد الحميد صلاح — كل الحقوق محفوظة';

  var store = null;
  var ui = { view: 'home', customerId: null, merchantId: null, filter: 'unpaid', custFilter: 'all', search: '', pasteRows: null, pasteText: '', deferredPrompt: null, focusSearch: false, pendingImport: null };
  var SNAPSHOT_KEY = 'mohasab_preclean_v1';

  /* نسخة احتياطية قبل أي حذف: لو فشلت، الحذف مايتمش */
  function saveSnapshot(reason) {
    try {
      var snap = { at: new Date().toISOString(), reason: reason || '', store: JSON.parse(JSON.stringify(store)) };
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snap));
      var back = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || 'null');
      if (!back || !back.store || !Array.isArray(back.store.customers)) return false;
      if (back.store.customers.length !== store.customers.length) return false;
      return true;
    } catch (e) { return false; }
  }

  /* حماية: أي نموذج فيه نص كود استلام بيانات (DAFTAR1) يتمنع قبل الحفظ */
  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (!f || !f.querySelectorAll) return;
    var fields = f.querySelectorAll('input, textarea');
    for (var i = 0; i < fields.length; i++) {
      if (E.isCodeText(fields[i].value)) {
        ev.preventDefault(); ev.stopPropagation();
        toast('ده كود استلام بيانات — الصقه في «الإعدادات ← استلام بيانات»', 'err');
        return;
      }
    }
  }, true);
  var appEl, modalEl, toastEl;

  /* ---------- أدوات ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) { return E.fmtMoney(n, store.currency); }
  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[\u064B-\u0652]/g, '').replace(/\s+/g, ' ').trim();
  }
  function byId(id) { return document.getElementById(id); }
  function customerOf(id) { return store.customers.filter(function (c) { return c.id === id; })[0] || null; }
  function saleOf(id) { return store.sales.filter(function (s) { return s.id === id; })[0] || null; }
  function persist(skipDirty) {
    if (!skipDirty && driveState() === 'active') store.settings.driveDirty = true;
    E.save(store);
    if (!skipDirty) scheduleDriveBackup();
  }

  var toastTimer = null;
  function toast(msg, kind) {
    toastEl.className = 'toast show' + (kind ? ' ' + kind : '');
    toastEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = 'toast'; }, 2800);
  }

  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  function successAnim(title, sub, then) {
    var el = document.createElement('div');
    el.className = 'success';
    el.innerHTML = '<div class="success-card">' +
      '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><path d="M14 27l8 8 16-16"/></svg>' +
      '<p>' + esc(title) + '</p>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div>';
    document.body.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .2s';
      el.style.opacity = '0';
      setTimeout(function () { el.remove(); if (then) then(); }, 200);
    }, 900);
  }

  var ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.6 12 3l9 7.6"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.4"/><path d="M2.8 20c0-3.4 2.8-5.6 6.2-5.6s6.2 2.2 6.2 5.6"/><path d="M16.5 5.2a3.2 3.2 0 0 1 0 6.1"/><path d="M18 14.6c2 .6 3.3 2.3 3.3 5.4"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18"/><path d="M8 3v3M16 3v3"/><path d="M7.5 14h4M7.5 17.5h9M14 14h2.5"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.4"/><circle cx="9" cy="17" r="2.4"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 22 20H2z"/><path d="M12 9.5v4.5M12 17h.01"/></svg>',
    cash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/></svg>',
    shirt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3.5 12 6l3-2.5 4.5 2.6-2 4-1.7-.8V20.5h-7.6V9.3l-1.7.8-2-4z"/></svg>',
    bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6z"/><path d="M10 19a2 2 0 0 0 4 0"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5h7a3 3 0 0 1 3 3v12a2.5 2.5 0 0 0-2.5-2.5H4z"/><path d="M20 4.5h-4a3 3 0 0 0-3 3"/><path d="M20 4.5v12.5h-4.5A2.5 2.5 0 0 0 13 19.5"/></svg>',
    store: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3.6 9.5h16.8"/><path d="M4.6 9.5 6.2 4h11.6l1.6 5.5"/><path d="M5.6 9.5V20h12.8V9.5"/><path d="M9.6 20v-5.2h4.8V20"/></svg>'
  };

  /* ---------- الهيدر والتنقل ---------- */
  function headerHTML(title, sub, backTo) {
    return '<header class="topbar">' +
      (backTo
        ? '<button class="icon-btn" data-act="back" data-to="' + esc(backTo) + '" aria-label="رجوع">' + ICONS.back + '</button>'
        : '<img class="brand-mark" src="icon-mark-art.png" alt="" width="44" height="44">') +
      '<div class="topbar-text"><h1>' + esc(title) + '</h1><p>' + esc(sub || '') + '</p></div>' +
      '</header>';
  }

  function navHTML() {
    var items = [['home', 'الرئيسية', ICONS.home], ['customers', 'العملاء', ICONS.users], ['installments', 'الأقساط', ICONS.list], ['merchants', 'التجار', ICONS.store], ['alerts', 'تنبيهات', ICONS.bell], ['settings', 'الإعدادات', ICONS.gear]];
    var active = ui.view === 'customer' ? 'customers' : (ui.view === 'merchant' ? 'merchants' : (ui.view === 'about' || ui.view === 'paste' ? 'settings' : ui.view));
    return '<nav class="tabbar">' + items.map(function (it) {
      return '<button class="tab' + (active === it[0] ? ' on' : '') + '" data-act="nav" data-view="' + it[0] + '">' + it[2] + '<span>' + it[1] + '</span></button>';
    }).join('') + '</nav>';
  }

  function creditHTML() {
    return '<p class="credit">' + esc(CREDIT) + '</p>';
  }

  function fabHTML() {
    if (ui.view !== 'customers') return '';
    return '<button class="fab" data-act="new-customer" aria-label="عميل جديد">' + ICONS.plus + '</button>';
  }

  /* ---------- الرئيسية ---------- */
  function homeHTML() {
    var s = E.storeSummary(store, E.todayISO());
    var t = s.totals;
    var rows = E.installmentRows(store, E.todayISO());
    var overdue = rows.filter(function (r) { return r.status === 'overdue' && r.customerNet > 0; }).slice(0, 6);
    var soon = rows.filter(function (r) { return (r.status === 'soon' || r.status === 'today') && r.remaining > 0 && r.customerNet > 0; }).slice(0, 6);
    var html = '';

    if (t.overdueCount > 0) {
      html += '<button class="alert" data-act="nav" data-view="installments" data-filter="overdue">' +
        '<span class="alert-icon">' + ICONS.warn + '</span>' +
        '<span class="alert-text"><strong>' + E.toAr(t.overdueCount) + ' ' + E.plural(t.overdueCount, 'قسط متأخر', 'قسط متأخر', 'أقساط متأخرة', 'قسط متأخر') +
        ' عند ' + E.toAr(t.overdueCustomers) + ' ' + E.plural(t.overdueCustomers, 'عميل', 'عميل', 'عملاء', 'عميل') + '</strong>' +
        '<span>إجمالي ' + money(t.overdue) + ' — اضغط للمتابعة</span></span>' +
        '<span class="alert-arrow">‹</span></button>';
    }

    if (driveState() === 'decide') {
      html += '<button class="alert" style="background:#FDECEC;border-color:#F3C6C6;color:#8C2B1F" data-act="nav" data-view="settings">' +
        '<span class="alert-icon" style="color:#8C2B1F">' + ICONS.warn + '</span>' +
        '<span class="alert-text"><strong>النسخة السحابية محتاجة قرارك</strong><span>النسخة اللي على درايف اتغيرت من جهاز تاني — مفيش رفع لحد ما تقرر</span></span>' +
        '<span class="alert-arrow" style="color:#8C2B1F">‹</span></button>';
    } else if (store.settings.driveErrorCode) {
      html += '<button class="alert" style="background:#FDECEC;border-color:#F3C6C6;color:#8C2B1F" data-act="nav" data-view="settings">' +
        '<span class="alert-icon" style="color:#8C2B1F">' + ICONS.warn + '</span>' +
        '<span class="alert-text"><strong>النسخة السحابية واقفة (كود ' + esc(store.settings.driveErrorCode) + ')</strong><span>البيانات محفوظة على الجهاز، والنسخة اللي على درايف ماتحدثتش</span></span>' +
        '<span class="alert-arrow" style="color:#8C2B1F">‹</span></button>';
    }

    html += '<section class="hero">' +
      '<p class="label">المستحق على العملاء</p>' +
      '<p class="big">' + money(t.remainingPositive) + '</p>' +
      (t.overpaidTotal > 0
        ? '<p class="hero-note">مدفوع زيادة عند ' + E.toAr(t.overpaidCustomers) + ' عميل: ' + money(t.overpaidTotal) + '</p>'
        : '') +
      (function () {
        var dc = E.dayCollections(store, E.todayISO());
        if (!dc.down) return '';
        return '<p class="hero-note-2">منه ' + money(dc.down) + ' ' + E.plural(dc.downCount, 'مقدم بيع', 'مقدمين بيع', 'مقدمات بيع', 'مقدم بيع') + ' النهاردة</p>';
      })() +
      '<p class="sub">' + E.toAr(t.activeSales) + ' ' + E.plural(t.activeSales, 'حساب شغال', 'حسابين شغالين', 'حسابات شغالة', 'حساب شغال') +
      ' · ' + E.toAr(t.customers) + ' ' + E.plural(t.customers, 'عميل', 'عميل', 'عملاء', 'عميل') + '</p>' +
      '<div class="hero-row">' +
      '<div class="mini gold"><span>محصّل النهاردة</span><strong>' + money(todayCollected()) + '</strong></div>' +
      '<div class="mini ' + (t.overdue ? 'red' : '') + '"><span>متأخر</span><strong>' + money(t.overdue) + '</strong></div>' +
      '<div class="mini"><span>خلال ٧ أيام</span><strong>' + money(t.dueSoon) + '</strong></div>' +
      '</div>' +
      (function () {
        var ms = E.merchantSummary(store);
        if (!ms.count) return '';
        return '<button class="merchant-line" data-act="nav" data-view="merchants">' +
          '<span>متبقي للتجار</span><strong>' + money(Math.max(0, ms.remaining)) + '</strong>' +
          '<span class="alert-arrow" style="color:#B08A4E">‹</span></button>';
      })() +
      '</section>';

    if (store.settings.demo) {
      html += '<button class="alert" style="background:var(--gold-soft);border-color:#EFD9B4;color:#7A5310" data-act="nav" data-view="settings">' +
        '<span class="alert-icon" style="color:#8A5F13">' + ICONS.book + '</span>' +
        '<span class="alert-text"><strong>دي بيانات تجريبية</strong><span>افتح الإعدادات وامسحها وابدأ بحسابات المحل</span></span>' +
        '<span class="alert-arrow" style="color:#8A5F13">‹</span></button>';
    }

    html += '<div class="quick">' +
      '<button class="btn primary" data-act="new-customer" style="flex:1">' + ICONS.plus + ' عميل جديد</button>' +
      '<button class="btn ghost" data-act="nav" data-view="installments">' + ICONS.list + ' الأقساط</button>' +
      '</div>';

    html += section('متأخرات', overdue, 'overdue', 'مفيش متأخرات — تمام');
    html += section('مستحق خلال ٧ أيام', soon, 'soon', 'مفيش أقساط قريبة');

    html += '<p class="sub muted" style="text-align:center;font-size:13px;margin-top:4px">المحصّل كله: ' + money(t.collected) + ' من ' + money(t.totalSales) + '</p>';
    return html;
  }

  function todayCollected() {
    return E.dayCollections(store, E.todayISO()).total;
  }

  function section(title, rows, filter, emptyText) {
    var html = '<section class="block"><div class="block-head"><h2>' + esc(title) + '</h2>' +
      (rows.length ? '<button class="link" data-act="nav" data-view="installments" data-filter="' + filter + '">الكل ‹</button>' : '') + '</div>';
    if (!rows.length) return html + '<p class="empty">' + esc(emptyText) + '</p></section>';
    html += '<ul class="rows">' + rows.map(function (r) {
      return '<li class="row">' +
        '<button class="row-main" data-act="open-customer" data-id="' + esc(r.customerId) + '">' +
        '<span class="row-title">' + esc(r.customerName) + '</span>' +
        '<span class="row-sub">' + esc(r.item) + (filter === 'overdue' ? '' : ' · قسط ' + E.toAr(r.no) + ' من ' + E.toAr(r.count)) + '</span>' +
        (filter === 'overdue' ? '<span class="row-sub row-installment">قسط ' + E.toAr(r.no) + ' من ' + E.toAr(r.count) + '</span>' : '') +
        '<span class="row-sub">' + E.fmtDate(r.dueDate) + ' · ' + E.relDay(r.dueDate) + '</span>' +
        '</button>' +
        '<span class="row-side"><span class="amount ' + (r.status === 'overdue' ? 'danger' : '') + '">' + money(r.remaining) + '</span>' +
        '<button class="btn mini" data-act="pay" data-sale="' + esc(r.saleId) + '" data-amount="' + r.remaining + '">تحصيل</button></span>' +
        '</li>';
    }).join('') + '</ul></section>';
    return html;
  }

  /* ---------- العملاء ---------- */
  function customersHTML() {
    var q = norm(ui.search);
    var list = store.customers.map(function (c) { return E.customerView(store, c.id, E.todayISO()); })
      .filter(function (v) {
        if (!q) return true;
        var c = v.customer || {};
        return norm(c.name).indexOf(q) > -1 || norm(c.phone).indexOf(q) > -1;
      })
      .sort(function (a, b) {
        var ao = (a.totals.overdue > 0 && a.totals.remaining > 0) ? 0 : 1, bo = (b.totals.overdue > 0 && b.totals.remaining > 0) ? 0 : 1;
        if (ao !== bo) return ao - bo;
        return b.totals.remaining - a.totals.remaining;
      });

    var withMoney = list.filter(function (v) { return v.totals.remaining > 0; }).length;
    if (ui.custFilter === 'due') list = list.filter(function (v) { return v.totals.remaining > 0; });

    var html = '<div class="searchbar"><input id="search" type="search" inputmode="search" placeholder="دوّر باسم العميل أو التليفون" value="' + esc(ui.search) + '" autocomplete="off"></div>' +
      '<div class="chips" style="margin-top:8px">' +
      [['all', 'الكل'], ['due', 'اللي عليه فلوس (' + E.toAr(withMoney) + ')']].map(function (f) {
        return '<button class="chip' + (ui.custFilter === f[0] ? ' on' : '') + '" data-act="filter-cust" data-filter="' + f[0] + '">' + f[1] + '</button>';
      }).join('') + '</div>';

    if (!list.length) {
      html += '<p class="empty">' + (q ? 'مفيش نتايج للبحث ده' : (ui.custFilter === 'due' ? 'مفيش عملاء عليهم فلوس' : 'مفيش عملاء لسه — اضغط «عميل جديد»')) + '</p>';
      return html;
    }
    html += '<ul class="cards" style="margin-top:10px">' + list.map(function (v) {
      var c = v.customer, t = v.totals;
      return '<li><button class="card cust" data-act="open-customer" data-id="' + esc(c.id) + '">' +
        '<span class="cust-head"><span class="avatar">' + esc((c.name || '؟').trim().charAt(0)) + '</span>' +
        '<span class="cust-name">' + esc(c.name) +
        (t.overdue > 0 && t.remaining > 0 ? '<span class="pill danger">متأخر</span>'
          : (t.remaining < 0 ? '<span class="pill gold">دفع زيادة</span>'
            : (t.total > 0 && t.remaining <= 0 ? '<span class="pill ok">مسدد</span>'
              : (v.sales.length ? '<span class="pill warn">مراجعة</span>' : '')))) + '</span>' +
        '<span class="cust-amount">' + money(t.remaining) + '</span></span>' +
        '<span class="cust-meta">' + (c.phone ? '<span>' + esc(c.phone) + '</span>' : '<span>بدون تليفون</span>') +
        (t.oldestOverdue && t.remaining > 0
          ? '<span class="meta-overdue">متأخر من ' + E.fmtDateShort(t.oldestOverdue) + '</span>'
          : (t.nextDue
            ? '<span>القسط الجاي ' + E.fmtDateShort(t.nextDue.dueDate) + '</span>'
            : '<span>' + (v.sales.length ? 'مفيش أقساط جاية' : 'مفيش أقساط') + '</span>')) +
        '</span></button></li>';
    }).join('') + '</ul>';
    return html;
  }

  /* ---------- صفحة العميل ---------- */
  function deleteCustomerBlock(c, v) {
    var pays = 0, rem = 0;
    (v.sales || []).forEach(function (s) {
      pays += (s.payments || []).length;
      rem += Math.max(0, s.remaining);
    });
    return '<section class="block" style="margin-top:14px">' +
      '<h2 class="h2" style="color:var(--warn)">حذف العميل</h2>' +
      '<p class="muted small">بيشيل العميل ده بس، ومعه ' + E.toAr((v.sales || []).length) + ' حساب و ' + E.toAr(pays) + ' دفعة' +
      (rem > 0 ? ' (المتبقي عليه ' + money(rem) + ')' : '') + '. باقي العملاء مايتلمسوش.</p>' +
      '<button class="btn danger ghost wide" data-act="del-customer" data-id="' + esc(c.id) + '">حذف العميل</button>' +
      '</section>';
  }

  function customerHTML() {
    var v = E.customerView(store, ui.customerId, E.todayISO());
    var c = v.customer;
    if (!c) return '<p class="empty">العميل مش موجود</p>';
    var t = v.totals;
    var dial = E.toEn(c.phone).replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '');
    var whatsapp = E.waPhone(E.toEn(c.phone));
    var html = '<div class="cust-top">' +
      '<div class="avatar lg">' + esc((c.name || '؟').trim().charAt(0)) + '</div>' +
      '<div><h2 class="cust-title">' + esc(c.name) + '</h2>' +
      (c.phone ? '<a class="tel" href="tel:' + esc(c.phone) + '">' + esc(c.phone) + '</a>' : '<span class="muted">بدون تليفون</span>') +
      (c.address ? '<p class="addr">' + esc(c.address) + '</p>' : '') +
      (c.notes ? '<p class="notes">' + esc(c.notes) + '</p>' : '') +
      '</div></div>';

    if (/^\+?\d+$/.test(dial) && whatsapp) {
      html += '<div class="quick contact-actions">' +
        '<a class="btn ghost" href="tel:' + dial + '">اتصال</a>' +
        '<a class="btn ghost" href="https://wa.me/' + whatsapp + '" target="_blank" rel="noopener noreferrer">واتساب</a>' +
        '</div>';
    }

    var overdueShown = t.remaining > 0 ? t.overdue : 0;
    html += '<div class="mini-stats">' +
      '<div><span>إجمالي</span><strong>' + money(t.total) + '</strong></div>' +
      '<div><span>محصّل</span><strong>' + money(t.paid) + '</strong></div>' +
      '<div class="' + (t.remaining > 0 ? 'hot' : '') + '"><span>باقي</span><strong>' + money(Math.max(0, t.remaining)) + '</strong></div>' +
      '<div class="' + (overdueShown > 0 ? 'danger' : '') + '"><span>متأخر</span><strong>' + money(overdueShown) + '</strong></div>' +
      '</div>';

    if (t.remaining < 0) {
      html += '<div class="warn-box">مدفوع زيادة ' + money(-t.remaining) +
        '<span>الحساب محتاج مراجعة — إجمالي الحساب في الدفتر أقل من المدفوع.</span></div>';
    }

    var payRows = [];
    if (store.settings.instapay) payRows.push(['إنستا باي', store.settings.instapay]);
    if (store.settings.vodafone) payRows.push(['فودافون كاش', store.settings.vodafone]);
    if (payRows.length) {
      html += '<div class="pay-line"><span class="pay-line-t">طرق الدفع</span>' +
        '<div class="payment-chips">' +
        payRows.map(function (c) {
          return '<button class="chip" data-act="copy-val" data-val="' + esc(c[1]) + '">' + esc(c[0]) + ': ' + esc(c[1]) + ' ⧉</button>';
        }).join('') + '</div></div>';
    }

    var firstOpen = v.sales.filter(function (s) { return s.remaining > 0; })[0];
    html += '<div class="quick" style="margin-bottom:8px">' +
      (t.remaining > 0
        ? '<button class="btn primary wide" data-act="pay" data-sale="' + esc(firstOpen ? firstOpen.id : '') + '">' + ICONS.cash + ' تسجيل دفعة</button>'
        : '') +
      '</div>' +
      '<div class="quick" style="margin:0 0 8px">' +
      '<button class="btn gold wide" data-act="statement" data-id="' + esc(c.id) + '">إرسال الحساب</button>' +
      '</div>' +
      '<div class="quick" style="margin-top:0">' +
      '<button class="btn ghost" data-act="new-sale" data-customer="' + esc(c.id) + '" style="flex:1">' + ICONS.plus + ' بيع جديد</button>' +
      '<button class="btn ghost" data-act="edit-customer" data-id="' + esc(c.id) + '" style="flex:1">تعديل البيانات</button>' +
      '</div>';

    if (!v.sales.length) {
      html += '<p class="empty">مفيش عمليات بيع للعميل ده</p>';
      return html + deleteCustomerBlock(c, v);
    }

    html += v.sales.map(function (s) {
      var pct = s.total > 0 ? Math.min(100, Math.round((s.paidTotal / s.total) * 100)) : 0;
      var h = '<section class="block sale">' +
        '<div class="sale-head"><div><h3>' + esc(s.item) + '</h3>' +
        '<p class="muted" style="font-size:13.5px">' + E.fmtDate(s.firstDate) + ' · ' + E.PERIOD_LABEL[s.period] + ' · ' +
        E.toAr(s.count) + ' ' + E.plural(s.count, 'قسط', 'قسط', 'أقساط', 'قسط') + '</p></div>' +
        '<span class="pill ' + (s.needsReview ? 'warn' : (s.remaining < 0 ? 'gold' : (s.remaining <= 0 ? 'ok' : (s.overdueCount ? 'danger' : 'warn')))) + '">' +
        (s.needsReview ? 'مراجعة' : (s.remaining < 0 ? 'دفع زيادة' : (s.remaining <= 0 ? 'مسدد' : (s.overdueCount ? 'متأخر' : 'منتظم')))) + '</span></div>' +
        (s.needsReview ? '<p class="muted small" style="color:var(--warn);font-weight:700">الحساب ده إجماليه صفر — محتاج مراجعة (مفيش أقساط ولا مبلغ).</p>' : '') +
        '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
        '<div class="sale-nums"><span>إجمالي <strong>' + money(s.total) + '</strong></span>' +
        '<span>محصّل <strong>' + money(s.paidTotal) + '</strong></span>' +
        (s.remaining < 0
          ? '<span>زيادة <strong>' + money(-s.remaining) + '</strong></span>'
          : '<span>باقي <strong class="' + (s.remaining > 0 ? 'hot' : '') + '">' + money(s.remaining) + '</strong></span>') + '</div>';

      if (s.schedule.length) {
        h += '<details class="sched"' + (s.overdueCount ? ' open' : '') + '><summary>جدول الأقساط (' + E.toAr(s.paidCount) + '/' + E.toAr(s.totalCount) + ' مدفوع)</summary><ul>' +
          s.schedule.map(function (r) {
            return '<li class="inst ' + r.status + '">' +
              '<span class="inst-no">' + E.toAr(r.no) + '</span>' +
              '<span class="inst-date">' + E.fmtDateShort(r.dueDate) + '<em>' + E.relDay(r.dueDate) + '</em></span>' +
              '<span class="inst-amt">' + money(r.amount) + (r.partial ? '<em>دفع ' + money(r.paid) + '</em>' : '') + '</span>' +
              (r.remaining > 0
                ? '<button class="btn mini" data-act="pay" data-sale="' + esc(s.id) + '" data-amount="' + r.remaining + '">تحصيل</button>'
                : '<span class="tick">✓</span>') +
              '</li>';
          }).join('') + '</ul></details>';
      }

      if (s.payments.length) {
        h += '<details class="sched"><summary>الدفعات (' + E.toAr(s.payments.length) + ')</summary><ul>' +
          s.payments.map(function (p) {
            return '<li class="pay-row"><span>' + E.fmtDateShort(p.date) + (p.method ? ' · ' + esc(E.payMethodLabel(p.method)) : '') + '</span><strong>' + money(p.amount) + '</strong>' +
              '<button class="x" data-act="del-payment" data-id="' + esc(p.id) + '" aria-label="حذف الدفعة">✕</button></li>';
          }).join('') + '</ul></details>';
      }

      h += '<div class="sale-foot">' +
        '<button class="link" data-act="edit-sale" data-id="' + esc(s.id) + '">تعديل البيع</button>' +
        '<button class="link danger" data-act="del-sale" data-id="' + esc(s.id) + '">حذف البيع</button></div>';
      return h + '</section>';
    }).join('');
    return html + deleteCustomerBlock(c, v);
  }

  /* ---------- التجار ---------- */
  function merchantsHTML() {
    var sum = E.merchantSummary(store);
    var q = norm(ui.search);
    var list = store.merchants.map(function (m) { return E.merchantView(store, m.id, E.todayISO()); })
      .filter(function (v) {
        if (!q) return true;
        var m = v.merchant || {};
        return norm(m.name).indexOf(q) > -1 || norm(m.phone).indexOf(q) > -1;
      })
      .sort(function (a, b) { return b.totals.remaining - a.totals.remaining; });

    var html = '<div class="mini-stats three" style="margin-bottom:8px">' +
      '<div><span>المشتريات</span><strong>' + money(sum.total) + '</strong></div>' +
      '<div><span>المدفوع</span><strong>' + money(sum.paid) + '</strong></div>' +
      '<div class="' + (sum.remaining > 0 ? 'hot' : '') + '"><span>المتبقي</span><strong>' + money(Math.max(0, sum.remaining)) + '</strong></div>' +
      '</div>' +
      '<p class="list-head">' + E.toAr(sum.count) + ' ' + E.plural(sum.count, 'تاجر', 'تاجرين', 'تجار', 'تاجر') +
      ' · ' + E.toAr(sum.purchases) + ' ' + E.plural(sum.purchases, 'فاتورة', 'فاتورتين', 'فواتير', 'فاتورة') + '</p>';

    html += '<div class="quick" style="margin-top:0">' +
      '<button class="btn primary" data-act="new-purchase" style="flex:1">' + ICONS.plus + ' شراء بضاعة</button>' +
      '<button class="btn ghost" data-act="new-merchant-pay" style="flex:1">' + ICONS.cash + ' دفعة لتاجر</button>' +
      '</div>';

    if (sum.overpaidTotal > 0) {
      html += '<div class="warn-box">مدفوع زيادة عند ' + E.toAr(sum.overpaid) + ' ' + E.plural(sum.overpaid, 'تاجر', 'تاجرين', 'تجار', 'تاجر') + ': ' + money(sum.overpaidTotal) +
        '<span>راجع الفواتير والدفعات — المدفوع أكبر من المشتريات.</span></div>';
    }

    if (!store.merchants.length) {
      html += '<p class="empty">مفيش تجار لسه — اضغط «شراء بضاعة» واكتب اسم التاجر، أو أضف تاجر جديد.</p>' +
        '<button class="btn ghost wide" data-act="new-merchant">إضافة تاجر جديد</button>';
      return html;
    }

    html += '<div class="searchbar" style="margin-top:6px"><input id="search" type="search" inputmode="search" placeholder="دوّر باسم التاجر أو التليفون" value="' + esc(ui.search) + '" autocomplete="off"></div>';

    if (!list.length) return html + '<p class="empty">مفيش نتايج للبحث ده</p>';

    html += '<ul class="cards" style="margin-top:10px">' + list.map(function (v) {
      var m = v.merchant, t = v.totals;
      return '<li><button class="card cust" data-act="open-merchant" data-id="' + esc(m.id) + '">' +
        '<span class="cust-head"><span class="avatar">' + esc((m.name || '؟').trim().charAt(0)) + '</span>' +
        '<span class="cust-name">' + esc(m.name) +
        (t.total > 0 && t.remaining <= 0 ? '<span class="pill ok">مسدد</span>' : (t.remaining < 0 ? '<span class="pill danger">مراجعة</span>' : '')) + '</span>' +
        '<span class="cust-amount">' + money(Math.max(0, t.remaining)) + '</span></span>' +
        '<span class="cust-meta">' +
        '<span>مشتريات ' + money(t.total) + '</span>' +
        '<span>مدفوع ' + money(t.paid) + '</span>' +
        (m.phone ? '<span>' + esc(m.phone) + '</span>' : '<span>بدون تليفون</span>') +
        '</span></button></li>';
    }).join('') + '</ul>';
    return html;
  }

  /* ---------- صفحة التاجر ---------- */
  function merchantHTML() {
    var v = E.merchantView(store, ui.merchantId, E.todayISO());
    var m = v.merchant;
    if (!m) return '<p class="empty">التاجر مش موجود</p>';
    var t = v.totals;
    var dial = E.toEn(m.phone || '').replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '');
    var whatsapp = E.waPhone(E.toEn(m.phone || ''));

    var html = '<div class="cust-top">' +
      '<div class="avatar lg">' + esc((m.name || '؟').trim().charAt(0)) + '</div>' +
      '<div><h2 class="cust-title">' + esc(m.name) + '</h2>' +
      (m.phone ? '<a class="tel" href="tel:' + esc(m.phone) + '">' + esc(m.phone) + '</a>' : '<span class="muted">بدون تليفون</span>') +
      (m.notes ? '<p class="notes">' + esc(m.notes) + '</p>' : '') +
      '</div></div>';

    if (/^\+?\d+$/.test(dial) && whatsapp) {
      html += '<div class="quick contact-actions">' +
        '<a class="btn ghost" href="tel:' + dial + '">اتصال</a>' +
        '<a class="btn ghost" href="https://wa.me/' + whatsapp + '" target="_blank" rel="noopener noreferrer">واتساب</a>' +
        '</div>';
    }

    html += '<div class="mini-stats three">' +
      '<div><span>المشتريات</span><strong>' + money(t.total) + '</strong></div>' +
      '<div><span>المدفوع</span><strong>' + money(t.paid) + '</strong></div>' +
      '<div class="' + (t.remaining > 0 ? 'hot' : '') + '"><span>المتبقي</span><strong>' + money(Math.max(0, t.remaining)) + '</strong></div>' +
      '</div>';

    if (t.remaining < 0) {
      html += '<div class="warn-box">مدفوع للتاجر زيادة ' + money(-t.remaining) +
        '<span>الحساب محتاج مراجعة — المدفوع أكبر من إجمالي المشتريات.</span></div>';
    }

    html += '<div class="quick" style="margin-bottom:8px">' +
      '<button class="btn primary" data-act="new-merchant-pay" data-id="' + esc(m.id) + '" style="flex:1">' + ICONS.cash + ' دفعة للتاجر</button>' +
      '<button class="btn ghost" data-act="new-purchase" data-id="' + esc(m.id) + '" style="flex:1">' + ICONS.plus + ' شراء بضاعة</button>' +
      '</div>' +
      '<div class="quick" style="margin-top:0">' +
      '<button class="btn gold" data-act="mstmt" data-id="' + esc(m.id) + '" style="flex:1">مشاركة كشف الحساب</button>' +
      '<button class="btn ghost" data-act="edit-merchant" data-id="' + esc(m.id) + '" style="flex:1">تعديل البيانات</button>' +
      '</div>';

    if (!v.timeline.length) {
      html += '<p class="empty">مفيش فواتير ولا دفعات للتاجر ده لسه</p>';
      return html;
    }

    html += '<section class="block"><h2 class="h2">الفواتير والدفعات</h2>' +
      '<p class="muted small" style="margin-bottom:2px">اضغط على أي فاتورة لتعديلها.</p><ul class="rows">' +
      v.timeline.map(function (e) {
        var isPay = (e.kind === 'payment' || e.kind === 'down');
        var title, kindLabel;
        if (e.kind === 'purchase') { title = e.label || 'فاتورة بضاعة'; kindLabel = 'فاتورة'; }
        else if (e.kind === 'down') { title = 'مدفوع مع الفاتورة'; kindLabel = e.label || 'بضاعة'; }
        else { title = e.label || 'دفعة للتاجر'; kindLabel = 'دفعة'; }
        var inner = '<span class="row-title">' + esc(title) + '</span>' +
          '<span class="row-sub">' + E.fmtDate(e.date) + ' · ' + esc(kindLabel) + (e.kind === 'payment' && e.method ? ' · ' + esc(E.payMethodLabel(e.method)) : '') + '</span>' +
          '<span class="row-sub">المتبقي بعدها: ' + money(e.balanceAfter) + '</span>';
        var del = e.kind === 'purchase'
          ? '<button class="x" data-act="del-purchase" data-id="' + esc(e.id) + '" aria-label="حذف الفاتورة">✕</button>'
          : (e.kind === 'payment' ? '<button class="x" data-act="del-mpay" data-id="' + esc(e.id) + '" aria-label="حذف الدفعة">✕</button>' : '');
        return '<li class="row">' +
          (e.kind === 'purchase'
            ? '<button class="row-main" data-act="edit-purchase" data-id="' + esc(e.id) + '">' + inner + '</button>'
            : '<span class="row-main">' + inner + '</span>') +
          '<span class="row-side"><span class="amount"' + (isPay ? ' style="color:var(--ok)"' : '') + '>' +
          (isPay ? '− ' : '') + money(e.amount) + '</span>' + del + '</span>' +
          '</li>';
      }).join('') + '</ul></section>';

    html += '<button class="btn danger ghost wide" data-act="del-merchant" data-id="' + esc(m.id) + '">حذف التاجر وكل حركاته</button>';
    return html;
  }

  /* ---------- الأقساط ---------- */
  function installmentsHTML() {
    var rows = E.installmentRows(store, E.todayISO());
    var filters = [['unpaid', 'اللي لسه'], ['overdue', 'متأخر'], ['soon', 'قريب'], ['paid', 'مدفوع'], ['all', 'الكل']];
    var list = rows.filter(function (r) {
      if (ui.filter === 'overdue') return r.status === 'overdue';
      if (ui.filter === 'soon') return r.status === 'soon' || r.status === 'today';
      if (ui.filter === 'paid') return r.status === 'paid';
      if (ui.filter === 'all') return true;
      return r.remaining > 0;
    });
    var total = list.reduce(function (a, r) { return a + r.remaining; }, 0);

    var html = '<div class="chips">' + filters.map(function (f) {
      return '<button class="chip' + (ui.filter === f[0] ? ' on' : '') + '" data-act="filter" data-filter="' + f[0] + '">' + f[1] + '</button>';
    }).join('') + '</div>';

    html += '<p class="list-head">' + E.toAr(list.length) + ' ' + E.plural(list.length, 'قسط', 'قسط', 'أقساط', 'قسط') + ' · ' + money(total) + '</p>';
    if (ui.filter === 'unpaid' || ui.filter === 'all') {
      var st2 = E.storeSummary(store, E.todayISO()).totals;
      var diff2 = E.round2(st2.remainingPositiveAccounts - st2.remainingPositive);
      if (diff2 > 0) {
        html += '<p class="muted small" style="margin:-4px 2px 10px">الرقم ده إجمالي الأقساط اللي لسه. الرئيسية بتعرض ' +
          money(st2.remainingPositive) + ' لأنها بتحسب رصيد كل عميل لوحده (حسابات العميل الواحد بتتقاصّ مع بعضها) — الفرق ' + money(diff2) + '.</p>';
      }
    }
    if (!list.length) return html + '<p class="empty">مفيش أقساط في القسم ده</p>';

    html += '<ul class="rows" style="background:#fff;border:1px solid var(--line);border-radius:var(--r);padding:4px 14px;box-shadow:var(--shadow)">' + list.map(function (r) {
      /* عميل رصيده بالصافي صفر أو سالب: القسط ده متغطي بزيادة في حسابه التاني، فمش بنعلّمه «متأخر» */
      var covered = r.remaining > 0 && r.customerNet <= 0;
      var cls = covered ? '' : (r.status === 'overdue' ? 'danger' : (r.status === 'paid' ? 'ok' : (r.status === 'soon' || r.status === 'today' ? 'warn' : '')));
      return '<li class="row ' + cls + '">' +
        '<button class="row-main" data-act="open-customer" data-id="' + esc(r.customerId) + '">' +
        '<span class="row-title">' + esc(r.customerName) + '</span>' +
        '<span class="row-sub">' + esc(r.item) + (ui.filter === 'overdue' ? '' : ' · قسط ' + E.toAr(r.no) + '/' + E.toAr(r.count)) + '</span>' +
        (ui.filter === 'overdue' ? '<span class="row-sub row-installment">قسط ' + E.toAr(r.no) + ' من ' + E.toAr(r.count) + '</span>' : '') +
        '<span class="row-sub">' + E.fmtDate(r.dueDate) + ' · ' + E.relDay(r.dueDate) + '</span>' +
        (covered ? '<span class="row-sub">مغطى برصيد زيادة عند العميل</span>' : '') + '</button>' +
        '<span class="row-side"><span class="amount ' + (!covered && r.status === 'overdue' ? 'danger' : '') + '">' + money(r.remaining > 0 ? r.remaining : r.amount) + '</span>' +
        (r.remaining > 0
          ? '<button class="btn mini" data-act="pay" data-sale="' + esc(r.saleId) + '" data-amount="' + r.remaining + '">تحصيل</button>'
          : '<span class="tick">✓ مدفوع</span>') +
        '</span></li>';
    }).join('') + '</ul>';
    return html;
  }

  /* ---------- التنبيهات ---------- */
  function alertRow(r) {
    return '<li class="row">' +
      '<button class="row-main" data-act="open-customer" data-id="' + esc(r.customerId) + '">' +
      '<span class="row-title">' + esc(r.customerName) + '</span>' +
      '<span class="row-sub">' + esc(r.item) + ' · قسط ' + E.toAr(r.no) + ' من ' + E.toAr(r.count) + '</span>' +
      '<span class="row-sub">' + E.fmtDate(r.dueDate) + ' · ' + E.relDay(r.dueDate) + '</span>' +
      '</button>' +
      '<span class="row-side">' +
      '<span class="amount ' + (r.status === 'overdue' ? 'danger' : '') + '">' + money(r.remaining) + '</span>' +
      '<button class="time-btn" data-act="set-time" data-id="' + esc(r.customerId) + '">' + ICONS.bell + E.fmtTime(r.slotTime) + '</button>' +
      '</span></li>';
  }

  function alertsHTML() {
    var plan = E.reminderPlan(store, E.todayISO());
    var s = E.notificationSummary(store, E.todayISO());
    var perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    var html = '<section class="hero">' +
      '<p class="label">تنبيهات الأقساط</p>' +
      '<p class="big">' + E.toAr(s.overdueCount + s.todayCount) + ' ' + E.plural(s.overdueCount + s.todayCount, 'تنبيه', 'تنبيهين', 'تنبيهات', 'تنبيه') + '</p>' +
      '<p class="sub">' + E.toAr(s.overdueCount) + ' متأخر · ' + E.toAr(s.todayCount) + ' النهاردة · ' + E.toAr(s.soonCount) + ' خلال ٧ أيام</p>' +
      '</section>';

    html += '<section class="block">' +
      '<h2 class="h2">إشعارات المتصفح</h2>' +
      (perm === 'granted'
        ? '<p class="small muted">الإشعارات مفعّلة. البرنامج بيبعتلك تنبيه في ميعاد كل قسط وهو مفتوح أو في الخلفية. لو قافل البرنامج خالص، هتلاقي ملخص أول ما تفتحه.</p>' +
          '<button class="btn ghost wide" data-act="test-notif">جرّب إشعار دلوقتي</button>'
        : perm === 'denied'
          ? '<p class="small muted">الإشعارات مرفوضة من إعدادات المتصفح. تقدر تسمح بيها من أيقونة القفل جنب العنوان ← الإشعارات ← السماح. ولو مش عايز، الملخص هيظهر أول ما تفتح البرنامج.</p>'
          : '<p class="small muted">فعّل الإشعارات عشان البرنامج ينبهك في ميعاد القسط. لو مش مفعّلة أو البرنامج مقفول، بيظهر ملخص أول ما تفتحه.</p>' +
            '<button class="btn primary wide" data-act="ask-notif">تشغيل الإشعارات</button>') +
      '</section>';

    if (!plan.rows.length) {
      return html + '<p class="empty">مفيش تنبيهات دلوقتي — كل الأقساط مسددة</p>';
    }

    if (plan.overdue.length) {
      html += '<section class="block"><div class="block-head"><h2>متأخر</h2><span class="pill danger">' + E.toAr(plan.overdue.length) + '</span></div>' +
        '<ul class="rows">' + plan.overdue.map(alertRow).join('') + '</ul></section>';
    }
    if (plan.today.length) {
      html += '<section class="block"><div class="block-head"><h2>النهاردة</h2><span class="pill warn">' + E.toAr(plan.today.length) + '</span></div>' +
        '<ul class="rows">' + plan.today.map(alertRow).join('') + '</ul></section>';
    }
    if (plan.soon.length) {
      html += '<section class="block"><div class="block-head"><h2>خلال ٧ أيام</h2><span class="pill">' + E.toAr(plan.soon.length) + '</span></div>' +
        '<ul class="rows">' + plan.soon.map(alertRow).join('') + '</ul></section>';
    }
    html += '<p class="muted small" style="text-align:center">اضغط على الميعاد لتغييره · لو أكتر من عميل في نفس اليوم، البرنامج بيفصل بينهم ١٠ دقايق تلقائي</p>';
    return html;
  }

  function openTimeModal(customerId) {
    var c = customerOf(customerId);
    if (!c) return;
    var html = '<div class="sheet-head"><h2>ميعاد التنبيه</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="pay-who">لـ <strong>' + esc(c.name) + '</strong></p>' +
      '<div class="field"><label>ميعاد التنبيه</label><input id="t-time" type="time" value="' + esc(c.reminderTime || E.DEFAULT_REMINDER) + '"></div>' +
      '<p class="muted small">لو أكتر من عميل عندهم نفس اليوم، البرنامج بيوزّعهم كل ١٠ دقايق بعد الميعاد ده.</p>' +
      '<div class="sheet-actions"><button class="btn primary wide" id="t-save">حفظ الميعاد</button>' +
      '<button class="btn ghost wide" data-act="close">إلغاء</button></div>';
    openModal(html);
    byId('t-save').addEventListener('click', function () {
      var v = byId('t-time').value;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) { toast('اختار ميعاد صح', 'err'); return; }
      c.reminderTime = v;
      persist(); closeModal(); render();
      toast('الميعاد بقى ' + E.fmtTime(v), 'ok');
    });
  }

  /* ---------- إشعارات ---------- */
  var NOTIFIED_KEY = 'daftar_notified_v1';
  function loadNotified() { try { return JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '{}'); } catch (e) { return {}; } }
  function saveNotified(o) { try { localStorage.setItem(NOTIFIED_KEY, JSON.stringify(o)); } catch (e) { } }
  function pruneNotified(o, today) {
    Object.keys(o).forEach(function (k) { if (k.indexOf('_' + today) === -1) delete o[k]; });
    return o;
  }

  function fireReminders() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var today = E.todayISO();
    var d = new Date();
    var now = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    var notified = pruneNotified(loadNotified(), today);
    var due = E.dueReminders(store, now, today, notified);
    if (!due.length) return;
    var reg = navigator.serviceWorker && navigator.serviceWorker.ready;
    if (!reg) return;
    reg.then(function (r) {
      due.forEach(function (row) {
        var key = E.reminderKey(row, today);
        try {
          r.showNotification('قسط مستحق — ' + row.customerName, {
            body: money(row.remaining) + ' · ' + row.item + ' · قسط ' + E.toAr(row.no) + ' من ' + E.toAr(row.count),
            tag: key, icon: 'icon-192.png', badge: 'icon-192.png', dir: 'rtl', lang: 'ar',
            data: { url: './index.html' }
          });
          notified[key] = Date.now();
        } catch (e) { }
      });
      saveNotified(notified);
    }).catch(function () { });
  }

  /* ---------- الإعدادات ---------- */
  function settingsHTML() {
    var t = E.storeSummary(store, E.todayISO()).totals;
    var html = '<section class="block">' +
      '<h2 class="h2">بيانات المحل</h2>' +
      '<div class="field"><input id="shop-name" type="text" placeholder="اكتب اسم المحل" value="' + esc(store.settings.shopName || '') + '"></div>' +
      '<div class="field"><label>رقم المحل (اختياري)</label><input id="shop-phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" value="' + esc(store.settings.shopPhone || '') + '"></div>' +
      '<div class="field"><label>إنستا باي (اختياري)</label><input id="shop-insta" type="text" placeholder="عنوان إنستا باي أو رقم" value="' + esc(store.settings.instapay || '') + '"></div>' +
      '<div class="field"><label>فودافون كاش (اختياري)</label><input id="shop-voda" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" value="' + esc(store.settings.vodafone || '') + '"></div>' +
      '<p class="muted small">الاسم والرقم وطرق الدفع بيظهروا في كشف الحساب اللي بتبعته للعميل.</p>' +
      '<button class="btn primary wide" data-act="save-shop">حفظ</button></section>';

    html += '<section class="block"><h2 class="h2">أدوات</h2>' +
      '<div class="quick" style="margin:0 0 8px"><button class="btn ghost" data-act="go-paste" style="flex:1">لصق سريع</button>' +
      '<button class="btn ghost" data-act="go-about" style="flex:1">عن البرنامج</button></div>' +
      '<button class="btn ghost wide" data-act="install">تثبيت على الشاشة الرئيسية</button>' +
      '<p class="muted small" style="margin-top:8px">على الأندرويد: من قائمة المتصفح ⋮ اختار «إضافة إلى الشاشة الرئيسية». على الآيفون: زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».</p>' +
      '</section>';

    html += '<section class="block"><h2 class="h2">نقل البيانات لجهاز تاني</h2>' +
      '<p class="muted small">البيانات على الجهاز ده، وبتتزامن لوحدها مع النسخة السحابية لو ربطت حساب جوجل. عشان تنقلها من غير حساب: اضغط «مشاركة البيانات» وابعت الكود لنفسك على واتساب، وفي الجهاز التاني افتح البرنامج ← «استلام بيانات» والصق الكود.</p>' +
      '<button class="btn primary wide" data-act="share-code">مشاركة البيانات</button>' +
      '<button class="btn ghost wide" data-act="receive-code" style="margin-top:8px">استلام بيانات</button>' +
      '<p class="muted small" style="margin-top:10px"><strong>خد نسخة احتياطية كل فترة.</strong> لو الجهاز باظ أو المتصفح اتمسح، الكود أو الملف هو اللي هيرجّع كل حاجة. آخر نسخة: ' +
      (store.settings.lastBackup ? E.fmtDate(store.settings.lastBackup) : 'لسه ماخدتش نسخة') + '</p>' +
      '<div class="quick" style="margin:0"><button class="btn ghost" data-act="export" style="flex:1">نسخة بملف</button>' +
      '<button class="btn ghost" data-act="import" style="flex:1">استرجاع من ملف</button></div>' +
      '</section>';

    var dst = driveState();
    var cloudInfo = store.settings.driveCloud;
    html += '<section class="block"><h2 class="h2">النسخة السحابية (جوجل درايف)</h2>' +
      '<p class="muted small">لو ربطت حساب جوجل، البرنامج بيحفظ نسخة من بياناتك في مساحة خاصة بيه جوه درايف بتاعك — مش بيشوف باقي ملفاتك. النسخة بتتحدث لوحدها بعد أي تعديل بدقيقة تقريباً، وأي تعديل من جهاز تاني بيوصل هنا أول ما تفتح البرنامج — ومش بيكتب فوق نسخة أحدث ولا بيسترجع نسخة وأنت في نص تعديل من غير موافقتك.</p>' +
      '<p class="small" id="drive-status"><strong>' + driveStatusLine() + '</strong></p>' +
      (dst === 'off'
        ? '<button class="btn primary wide" data-act="drive-connect">ربط بحساب جوجل</button>'
        : dst === 'decide'
          ? (cloudInfo ? '<p class="muted small">النسخة اللي على درايف فيها ' + E.toAr(cloudInfo.customers) + ' عميل و ' + E.toAr(cloudInfo.sales) + ' حساب.</p>' : '') +
            '<button class="btn primary wide" data-act="drive-restore">استرجاع النسخة السحابية</button>' +
            '<button class="btn ghost wide" data-act="drive-use-local" style="margin-top:8px">استخدم بيانات الجهاز ده بدلها</button>' +
            '<button class="btn ghost wide" data-act="drive-off" style="margin-top:8px">فصل الحساب</button>'
          : '<button class="btn primary wide" data-act="drive-backup">نسخة دلوقتي</button>' +
            '<button class="btn ghost wide" data-act="drive-restore" style="margin-top:8px">استرجاع من جوجل</button>' +
            '<button class="btn ghost wide" data-act="drive-off" style="margin-top:8px">فصل الحساب</button>') +
      '<p class="muted small" style="margin-top:8px">البرنامج شغال عادي من غير ربط. <a href="privacy.html">سياسة الخصوصية</a></p>' +
      '</section>';

    html += '<section class="block"><h2 class="h2">البيانات</h2>' +
      '<p class="muted small">' + E.toAr(t.customers) + ' ' + E.plural(t.customers, 'عميل', 'عميل', 'عملاء', 'عميل') + ' · ' +
      E.toAr(t.sales) + ' ' + E.plural(t.sales, 'حساب', 'حسابين', 'حسابات', 'حساب') + ' · ' +
      E.toAr(store.payments.length) + ' ' + E.plural(store.payments.length, 'دفعة', 'دفعتين', 'دفعات', 'دفعة') +
      (store.merchants.length ? ' · ' + E.toAr(store.merchants.length) + ' ' + E.plural(store.merchants.length, 'تاجر', 'تاجرين', 'تجار', 'تاجر') + ' · ' +
        E.toAr(store.purchases.length) + ' ' + E.plural(store.purchases.length, 'فاتورة بضاعة', 'فاتورتين', 'فواتير بضاعة', 'فاتورة بضاعة') : '') + '</p>' +
      (function () {
        var imp = E.importedSummary(store);
        if (!imp.batches) return '';
        return '<button class="btn ghost wide" data-act="remove-pasted">تراجع عن البيانات المضافة باللصق</button>';
      })() +
      (function () {
        var snap2 = null;
        try { snap2 = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || 'null'); } catch (e) { }
        if (!snap2 || !snap2.store) return '';
        return '<button class="btn ghost wide" data-act="restore-snapshot">استرجاع نسخة ما قبل الحذف (بيستبدل البيانات الحالية)</button>';
      })() +
      (store.settings.demo ? '<button class="btn ghost wide" data-act="clear-demo" style="color:var(--warn)">مسح البيانات التجريبية</button>' : '') +
      '<button class="btn danger ghost wide" data-act="clear-all">مسح كل البيانات</button>' +
      '</section>';
    return html;
  }

  function driveKindLabel(kind) {
    if (kind === 'version') return 'version';
    if (kind === 'headRevisionId') return 'headRevisionId';
    if (kind === 'modifiedTime') return 'modifiedTime';
    if (kind === 'legacy') return 'بصمة قديمة';
    return 'مفيش';
  }

  // سطر تشخيص: نوع البصمة اللي رجعت من درايف وقيمتها (version / headRevisionId / modifiedTime)
  function driveFingerprintLine() {
    if (driveState() === 'off') return 'النسخة السحابية مش مربوطة بحساب جوجل.';
    var tag = store.settings.driveTagSeen || '';
    var kind = store.settings.driveTagSeenKind || '';
    var at = store.settings.driveTagAt || '';
    var when = '';
    if (at) {
      var d = new Date(at);
      if (!isNaN(d.getTime())) when = ' — اتقرت ' + E.toAr(('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2));
    }
    if (!tag && !at) return 'لسه مفيش قراءة من درايف في الجلسة دي.';
    if (!tag) return 'آخر قراءة من درايف رجعت من غير بصمة نسخة (ولا version ولا headRevisionId ولا modifiedTime).' + when;
    return 'آخر بصمة من درايف: ' + driveKindLabel(kind) + ' = ' + tag + when;
  }

  function driveSavedTagLine() {
    if (driveState() === 'off') return '';
    var tag = store.settings.driveTag || '';
    if (!tag) return 'البصمة المحفوظة على الجهاز: مفيش — أول ربط بيرفع عادي.';
    return 'البصمة المحفوظة على الجهاز: ' + driveKindLabel(store.settings.driveTagKind || '') + ' = ' + tag;
  }

  /* ---------- عن البرنامج ---------- */
  function aboutHTML() {
    return '<section class="hero" style="text-align:center">' +
      '<img class="brand-mark brand-mark-lg" src="icon-mark.png" alt="" width="64" height="64">' +
      '<h2 style="font-size:22px">' + esc(APP_NAME) + '</h2>' +
      '<p class="sub">دفتر أقساط لمحل الملابس · نسخة ١.٠</p>' +
      '</section>' +
      '<section class="block">' +
      '<p class="small">البرنامج بيمسك لك حسابات البيع بالقسط: كل عميل، المبلغ اللي عليه، الأقساط ومواعيدها، والدفعات اللي دفعها.</p>' +
      '<p class="small">بيشتغل على الموبايل والكمبيوتر، ومن غير إنترنت خالص. كل البيانات متخزنة على جهازك انت بس، ومفيش أي سيرفر بيخزنها. لو فعّلت النسخة السحابية بنفسك، النسخة بتروح على Google Drive بتاعك انت.</p>' +
      '<p class="small">النسخة الاحتياطية ملف انت اللي بتنزله وبتحتفظ بيه، وفيه كمان نسخة اختيارية على حساب جوجل بتاعك لو ربطته من الإعدادات.</p>' +
      '<p class="small"><a href="privacy.html">سياسة الخصوصية</a></p>' +
      '</section>' +
      '<section class="block maker">' +
      '<img class="maker-photo" src="img/maker.jpg" alt="عبد الحميد صلاح" onerror="this.remove()">' +
      '<h3 class="maker-name">عبد الحميد صلاح</h3>' +
      '<p class="muted small" style="margin:0">اللي عمل البرنامج</p>' +
      '<a class="maker-mail" href="mailto:abdelhamedsalah87@gmail.com">abdelhamedsalah87@gmail.com</a>' +
      '</section>' +
      '<section class="block">' +
      '<h2 class="h2">النسخة السحابية</h2>' +
      '<p class="small" id="drive-fingerprint">' + esc(driveFingerprintLine()) + '</p>' +
      (driveSavedTagLine() ? '<p class="small" id="drive-saved-tag">' + esc(driveSavedTagLine()) + '</p>' : '') +
      '<p class="muted small" style="margin:0">سطر تشخيص بس: بيقول آخر بصمة نسخة قراها البرنامج من درايف (version أو headRevisionId أو modifiedTime) وقيمتها.</p>' +
      '</section>' +
      '<section class="block" style="text-align:center">' +
      '<p class="small" style="margin:0"><strong>' + esc(APP_NAME) + '</strong> — صُنع لمساعدتك في حساب الأقساط، ومجاني بالكامل.</p>' +
      '</section>';
  }

  /* ---------- اللصق السريع ---------- */
  function recalcPasteRow(row) {
    row.errors = [];
    if (!String(row.name || '').trim()) row.errors.push('مفيش اسم');
    if (row.total == null || row.total <= 0) row.errors.push('مفيش مبلغ');
    if (row.paid == null || row.paid < 0) row.paid = 0;
    if (row.total != null && row.paid > row.total + 0.009) row.errors.push('المدفوع أكبر من الإجمالي');
    row.remaining = E.round2((row.total || 0) - row.paid);
    if (row.remaining < 0) row.remaining = 0;
    if (row.remaining <= 0) row.count = 0;
    else if (!row.count || row.count < 1) { row.count = 1; }
    if (row.count > 120) row.count = 120;
    if (row.errors.length) row.include = false;
    return row;
  }

  function pasteHTML() {
    var rows = ui.pasteRows;
    var html = '<section class="block">' +
      '<h2 class="h2">الصق قايمة العملاء</h2>' +
      '<p class="muted small">اكتب أو الصق سطر لكل عميل — من واتساب أو من الدفتر. البرنامج هيحاول يفهم الاسم والتليفون والمبلغ وعدد الأقساط، وتقدر تعدّل قبل الحفظ.</p>' +
      '<div class="field"><textarea id="paste-box" rows="7" placeholder="مثال:\nأحمد مصطفى 01012345678 2400 على 4\nسارة إبراهيم 01123456789 إجمالي 1500 دفع 300 باقي 1200 6 أقساط">' + esc(ui.pasteText || '') + '</textarea></div>' +
      '<button class="btn primary wide" data-act="paste-parse">افهم القايمة</button>' +
      '</section>';

    if (!rows) return html;

    var good = rows.filter(function (r) { return !r.errors.length && r.include; });
    var bad = rows.filter(function (r) { return r.errors.length; });

    html += '<section class="block">' +
      '<div class="block-head"><h2>المراجعة</h2><span class="pill ' + (bad.length ? 'warn' : 'ok') + '">' + E.toAr(good.length) + ' جاهز</span></div>' +
      (bad.length ? '<p class="paste-err" style="margin-bottom:8px">' + E.toAr(bad.length) + ' ' + E.plural(bad.length, 'سطر ناقص', 'سطرين ناقصين', 'سطور ناقصة', 'سطر ناقص') + ' — شوف المكتوب تحت كل سطر، أو علّم عليه وهو مش هيتحفظ.</p>' : '') +
      rows.map(function (r, i) {
        return '<div class="paste-row' + (r.errors.length ? ' bad' : '') + '">' +
          '<div class="paste-top">' +
          '<button class="check' + (r.include ? ' on' : '') + '" data-act="paste-toggle" data-row="' + i + '">' + (r.include ? '✓' : '') + '</button>' +
          '<strong style="flex:1">' + esc(r.name || 'سطر ' + E.toAr(i + 1)) + '</strong>' +
          '</div>' +
          '<div class="paste-grid">' +
          '<input data-prow="' + i + '" data-pfield="name" value="' + esc(r.name) + '" placeholder="الاسم">' +
          '<input data-prow="' + i + '" data-pfield="phone" value="' + esc(r.phone) + '" placeholder="التليفون" inputmode="tel">' +
          '<input data-prow="' + i + '" data-pfield="total" value="' + esc(r.total == null ? '' : r.total) + '" placeholder="المبلغ" inputmode="decimal">' +
          '<input data-prow="' + i + '" data-pfield="paid" value="' + esc(r.paid || 0) + '" placeholder="المدفوع" inputmode="decimal">' +
          '<input data-prow="' + i + '" data-pfield="count" value="' + esc(r.count || '') + '" placeholder="عدد الأقساط" inputmode="numeric">' +
          '</div>' +
          '<p class="paste-line">الباقي ' + money(r.remaining) + (r.count > 0 ? ' · القسط ' + money(E.round2(r.remaining / r.count)) + ' · أول قسط ' + E.fmtDate(r.nextDate) : '') + '</p>' +
          r.errors.map(function (e) { return '<p class="paste-err">✕ ' + esc(e) + '</p>'; }).join('') +
          r.warnings.map(function (w) { return '<p class="paste-warn">! ' + esc(w) + '</p>'; }).join('') +
          '<p class="raw-line">' + esc(r.raw) + '</p>' +
          '</div>';
      }).join('') +
      '<div class="sheet-actions">' +
      '<button class="btn primary wide" data-act="paste-save"' + (good.length ? '' : ' disabled') + '>احفظ ' + E.toAr(good.length) + ' ' + E.plural(good.length, 'عميل', 'عميل', 'عملاء', 'عميل') + '</button>' +
      '<button class="btn ghost wide" data-act="paste-reset">مسح والبدء من جديد</button>' +
      '</div></section>';
    return html;
  }

  /* ---------- المودال ---------- */
  function openModal(html, cls) {
    modalEl.innerHTML = '<div class="overlay" data-act="overlay"><div class="sheet ' + (cls || '') + '" role="dialog" aria-modal="true">' + html + '</div></div>';
    document.body.classList.add('locked');
    var first = modalEl.querySelector('input, select, textarea');
    if (first) setTimeout(function () { first.focus(); }, 70);
  }
  function closeModal() {
    modalEl.innerHTML = '';
    document.body.classList.remove('locked');
  }

  /* ---------- عميل جديد / بيع جديد ---------- */
  function openQuickCustomer(presetCustomerId) {
    var cust = presetCustomerId ? customerOf(presetCustomerId) : null;
    var today = E.todayISO();
    var defFirst = E.addMonthsISO(today, 1);
    var count = 4;

    var html = '<div class="sheet-head"><h2>' + (cust ? 'بيع جديد' : 'عميل جديد') + '</h2>' +
      '<button class="x big" data-act="close" aria-label="إغلاق">✕</button></div>' +
      (cust ? '<p class="pay-who">لـ <strong>' + esc(cust.name) + '</strong></p>' : '') +
      '<form id="qc-form" novalidate>' +
      (!cust ? '<div class="field"><label>اسم العميل</label><input id="q-name" type="text" placeholder="الاسم" autocomplete="off"></div>' +
        '<div class="field"><label>التليفون</label><input id="q-phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx"></div>' : '') +
      '<div class="field"><label>المبلغ الإجمالي</label><input id="q-total" type="text" inputmode="decimal" placeholder="0"></div>' +
      '<div class="field"><label>عدد الأقساط</label><div class="count-btns">' +
      [1, 2, 3, 4, 6, 12].map(function (n) { return '<button type="button" class="pick' + (n === count ? ' on' : '') + '" data-count="' + n + '">' + E.toAr(n) + '</button>'; }).join('') +
      '<input id="q-count" type="text" inputmode="numeric" value="4">' +
      '</div></div>' +
      '<div id="q-preview" class="preview"></div>' +
      '<button type="button" class="more-toggle" data-act="toggle-more">تفاصيل أكتر <span>مقدم · أول قسط · الدورية</span></button>' +
      '<div id="q-more" hidden>' +
      '<div class="two"><div class="field"><label>المقدم المدفوع</label><input id="q-down" type="text" inputmode="decimal" placeholder="0" value="0"></div>' +
      '<div class="field"><label>أول قسط</label><input id="q-first" type="date" value="' + defFirst + '"></div></div>' +
      '<div class="field"><label>الدورية</label><div class="seg" id="q-period">' +
      [['monthly', 'كل شهر'], ['biweekly', 'كل ١٥ يوم'], ['weekly', 'كل أسبوع']].map(function (p, i) {
        return '<button type="button" class="pick' + (i === 0 ? ' on' : '') + '" data-period="' + p[0] + '">' + p[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div class="field"><label>البيان (اختياري)</label><input id="q-item" type="text" placeholder="مثال: بدلة رجالي + قميصين" value="ملابس"></div>' +
      '<div class="field"><label>العنوان (اختياري)</label><input id="q-address" type="text" placeholder="مثال: فيصل — شارع الملك"></div>' +
      '</div>' +
      '<div id="q-error" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button type="submit" class="btn primary wide" style="min-height:60px;font-size:19px">حفظ</button></div>' +
      '</form>';

    openModal(html, 'tall');

    var period = 'monthly';
    var f = {
      name: byId('q-name'), phone: byId('q-phone'), total: byId('q-total'), count: byId('q-count'),
      down: byId('q-down'), first: byId('q-first'), item: byId('q-item'), address: byId('q-address')
    };

    function readQ() {
      return {
        total: E.num(f.total.value), count: Math.floor(E.num(f.count.value)),
        down: E.num(f.down ? f.down.value : 0),
        first: f.first ? f.first.value : defFirst,
        item: f.item ? f.item.value.trim() : 'ملابس'
      };
    }
    function previewQ() {
      var d = readQ();
      var box = byId('q-preview');
      if (!d.total || d.total <= 0) { box.innerHTML = '<span class="muted">اكتب المبلغ عشان تشوف القسط</span>'; return; }
      var sched = E.buildSchedule({ total: d.total, downPayment: d.down, count: d.count, period: period, firstDate: d.first });
      if (!sched.length) {
        box.innerHTML = '<div class="pv-line"><span>مدفوع بالكامل</span><strong>' + money(d.total) + '</strong></div>';
        return;
      }
      box.innerHTML = '<div class="pv-line"><span>القسط</span><strong>' + money(sched[0].amount) + ' × ' + E.toAr(sched.length) + '</strong></div>' +
        '<div class="pv-line"><span>أول قسط</span><strong>' + E.fmtDate(sched[0].dueDate) + '</strong></div>' +
        '<div class="pv-line"><span>آخر قسط</span><strong>' + E.fmtDate(sched[sched.length - 1].dueDate) + '</strong></div>';
    }

    modalEl.querySelectorAll('[data-count]').forEach(function (b) {
      b.addEventListener('click', function () {
        f.count.value = b.getAttribute('data-count');
        modalEl.querySelectorAll('[data-count]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        previewQ();
      });
    });
    modalEl.querySelectorAll('[data-period]').forEach(function (b) {
      b.addEventListener('click', function () {
        period = b.getAttribute('data-period');
        modalEl.querySelectorAll('[data-period]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        previewQ();
      });
    });
    [f.total, f.count].forEach(function (el) { if (el) { el.addEventListener('input', previewQ); } });
    if (f.down) f.down.addEventListener('input', previewQ);
    if (f.first) f.first.addEventListener('change', previewQ);
    previewQ();

    byId('qc-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var d = readQ();
      var errs = [];
      var name = cust ? cust.name : (f.name.value || '').trim();
      if (!name) errs.push('اكتب اسم العميل');
      if (!(d.total > 0)) errs.push('اكتب المبلغ');
      if (d.count < 0 || d.count > 120) errs.push('عدد الأقساط مش مظبوط');
      if (d.down > d.total) errs.push('المقدم أكبر من المبلغ');
      if (d.total - d.down > 0 && d.count < 1) errs.push('عدد الأقساط لازم ١ على الأقل');
      if (!E.isValidISO(d.first)) errs.push('تاريخ أول قسط مش صح');
      if (errs.length) {
        var box = byId('q-error');
        box.hidden = false;
        box.innerHTML = errs.map(function (e) { return '<div>• ' + esc(e) + '</div>'; }).join('');
        return;
      }

      var customer = cust;
      if (!customer) {
        var phone = (f.phone.value || '').trim();
        var pk = phone.replace(/\D/g, '').slice(-10);
        if (pk) {
          customer = store.customers.filter(function (c) { return c.phone.replace(/\D/g, '').slice(-10) === pk; })[0] || null;
        }
        var addr = f.address ? f.address.value.trim() : '';
        if (!customer) {
          customer = { id: E.uid('c'), name: name, phone: phone, address: addr, notes: '', createdAt: E.todayISO() };
          store.customers.push(customer);
        } else if (addr && !customer.address) {
          customer.address = addr;
        }
      }
      store.sales.push({
        id: E.uid('s'), customerId: customer.id, item: d.item || 'ملابس',
        total: E.round2(d.total), downPayment: E.round2(d.down), count: d.count,
        period: period, firstDate: d.first, note: '', createdAt: E.todayISO()
      });
      persist();
      var sched = E.buildSchedule({ total: d.total, downPayment: d.down, count: d.count, period: period, firstDate: d.first });
      var sub = sched.length ? E.toAr(sched.length) + ' ' + E.plural(sched.length, 'قسط', 'قسط', 'أقساط', 'قسط') + ' × ' + money(sched[0].amount) : 'مدفوع بالكامل';
      closeModal();
      successAnim('تم الحفظ', customer.name + ' · ' + sub, function () {
        ui.view = 'customer'; ui.customerId = customer.id;
        render(); window.scrollTo(0, 0);
      });
    });
  }

  /* ---------- تعديل بيع ---------- */
  function openSaleEdit(sale) {
    if (!sale) return;
    var c = customerOf(sale.customerId) || { name: 'عميل' };
    var period = sale.period || 'monthly';
    var html = '<div class="sheet-head"><h2>تعديل البيع</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="pay-who">' + esc(c.name) + '</p>' +
      '<form id="se-form" novalidate>' +
      '<div class="field"><label>البيان</label><input id="s-item" type="text" value="' + esc(sale.item) + '"></div>' +
      '<div class="two"><div class="field"><label>المبلغ الإجمالي</label><input id="s-total" type="text" inputmode="decimal" value="' + esc(sale.total) + '"></div>' +
      '<div class="field"><label>المقدم</label><input id="s-down" type="text" inputmode="decimal" value="' + esc(sale.downPayment) + '"></div></div>' +
      '<div class="two"><div class="field"><label>عدد الأقساط</label><input id="s-count" type="text" inputmode="numeric" value="' + esc(sale.count) + '"></div>' +
      '<div class="field"><label>أول قسط</label><input id="s-first" type="date" value="' + esc(sale.firstDate) + '"></div></div>' +
      '<div class="field"><label>الدورية</label><div class="seg" id="s-period">' +
      [['monthly', 'كل شهر'], ['biweekly', 'كل ١٥ يوم'], ['weekly', 'كل أسبوع']].map(function (p) {
        return '<button type="button" class="pick' + (period === p[0] ? ' on' : '') + '" data-period="' + p[0] + '">' + p[1] + '</button>';
      }).join('') + '</div></div>' +
      '<div id="se-error" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button type="submit" class="btn primary wide">حفظ التعديل</button>' +
      '<button type="button" class="btn ghost wide" data-act="close">إلغاء</button></div></form>';
    openModal(html);
    modalEl.querySelectorAll('[data-period]').forEach(function (b) {
      b.addEventListener('click', function () {
        period = b.getAttribute('data-period');
        modalEl.querySelectorAll('[data-period]').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      });
    });
    byId('se-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var total = E.num(byId('s-total').value), down = E.num(byId('s-down').value);
      var count = Math.floor(E.num(byId('s-count').value)), first = byId('s-first').value;
      var errs = [];
      if (!(total > 0)) errs.push('المبلغ مش صح');
      if (down > total) errs.push('المقدم أكبر من المبلغ');
      if (total - down > 0 && count < 1) errs.push('عدد الأقساط لازم ١ على الأقل');
      if (!E.isValidISO(first)) errs.push('التاريخ مش صح');
      if (errs.length) {
        var box = byId('se-error'); box.hidden = false;
        box.innerHTML = errs.map(function (e) { return '<div>• ' + esc(e) + '</div>'; }).join('');
        return;
      }
      sale.item = byId('s-item').value.trim() || 'ملابس';
      sale.total = E.round2(total); sale.downPayment = E.round2(down);
      sale.count = count; sale.firstDate = first; sale.period = period;
      persist(); closeModal(); render(); toast('تم حفظ التعديل', 'ok');
    });
  }

  /* ---------- تسجيل دفعة ---------- */
  function openPayForm(saleId, presetAmount) {
    var sale = saleOf(saleId);
    if (!sale) { toast('اختار الحساب الأول', 'err'); return; }
    var v = E.saleView(sale, store.payments.filter(function (p) { return p.saleId === saleId; }), E.todayISO());
    var c = customerOf(sale.customerId) || { name: 'عميل' };
    if (v.remaining <= 0) { toast('الحساب ده مسدد بالكامل', 'ok'); return; }
    var amount = presetAmount || (v.nextDue ? v.nextDue.remaining : v.remaining);

    var html = '<div class="sheet-head"><h2>تسجيل دفعة</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="pay-who"><strong>' + esc(c.name) + '</strong> · ' + esc(sale.item) + '</p>' +
      '<div class="pay-sum"><span>الباقي عليه</span><strong>' + money(v.remaining) + '</strong></div>' +
      '<form id="pay-form" novalidate>' +
      '<div class="field"><label>المبلغ المدفوع</label><input id="p-amount" type="text" inputmode="decimal" value="' + esc(E.round2(amount)) + '"></div>' +
      '<div class="quick small-quick">' +
      '<button type="button" class="pick" data-set="' + E.round2(v.nextDue ? v.nextDue.remaining : v.remaining) + '">قسط كامل</button>' +
      '<button type="button" class="pick" data-set="' + E.round2(v.remaining) + '">كل الباقي</button></div>' +
      '<div class="field"><label>التاريخ</label><input id="p-date" type="date" value="' + E.todayISO() + '"></div>' +
      '<div class="field"><label>طريقة الدفع</label><select id="p-method">' +
      '<option value="cash">نقدي</option><option value="bank">تحويل بنكي</option><option value="wallet">محفظة</option></select></div>' +
      '<div class="field"><label>ملاحظة (اختياري)</label><input id="p-note" type="text" placeholder="مثال: دفع كاش في المحل"></div>' +
      '<div id="pay-preview" class="preview"></div>' +
      '<div id="pay-error" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button type="submit" class="btn primary wide" style="min-height:58px">تأكيد الدفعة</button>' +
      '<button type="button" class="btn ghost wide" data-act="close">إلغاء</button></div></form>';

    openModal(html);
    var amt = byId('p-amount'), dt = byId('p-date'), note = byId('p-note');

    function pv() {
      var a = E.num(amt.value);
      var after = E.round2(v.remaining - a);
      byId('pay-preview').innerHTML = '<div class="pv-line"><span>الباقي بعد الدفعة</span><strong class="' + (after <= 0 ? 'hot' : '') + '">' + money(after > 0 ? after : 0) + '</strong></div>' +
        (after < 0 ? '<p class="muted small">الدفعة أكبر من الباقي بـ ' + money(-after) + '</p>' : '');
    }
    amt.addEventListener('input', pv); pv();
    modalEl.querySelectorAll('[data-set]').forEach(function (b) {
      b.addEventListener('click', function () { amt.value = b.getAttribute('data-set'); pv(); });
    });

    byId('pay-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var a = E.round2(E.num(amt.value));
      var errs = [];
      if (!(a > 0)) errs.push('اكتب مبلغ أكبر من صفر');
      if (!E.isValidISO(dt.value)) errs.push('التاريخ مش صح');
      if (a > v.remaining + 0.009) errs.push('المبلغ أكبر من الباقي (' + money(v.remaining) + ')');
      if (errs.length) {
        var e = byId('pay-error'); e.hidden = false;
        e.innerHTML = errs.map(function (x) { return '<div>• ' + esc(x) + '</div>'; }).join('');
        return;
      }
      store.payments.push({ id: E.uid('p'), saleId: saleId, amount: a, date: dt.value, note: note.value.trim(), method: (byId('p-method') || {}).value || 'cash', createdAt: new Date().toISOString() });
      persist();
      var left = E.round2(v.remaining - a);
      closeModal();
      successAnim('تم تسجيل الدفعة', money(a) + (left > 0 ? ' · الباقي ' + money(left) : ' · الحساب خلص'), function () {
        render();
      });
    });
  }

  /* ---------- إرسال الحساب ---------- */
  function openStatement(customerId) {
    var c = customerOf(customerId);
    if (!c) return;
    var text = E.statementText(store, customerId, E.todayISO());
    var phone = E.waPhone(c.phone);
    var canShare = !!(navigator.share);
    var neg = E.customerView(store, customerId, E.todayISO()).totals.remaining < 0;
    var html = '<div class="sheet-head"><h2>كشف حساب</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="pay-who">ده اللي هيتبعت لـ <strong>' + esc(c.name) + '</strong> — بياناته هو بس.</p>' +
      '<pre class="stmt" id="stmt-text">' + esc(text) + '</pre>' +
      (function () {
        var chips = [];
        if (store.settings.instapay) chips.push(['إنستا باي', store.settings.instapay]);
        if (store.settings.vodafone) chips.push(['فودافون كاش', store.settings.vodafone]);
        if (!chips.length) return '';
        return '<p class="muted small">اضغط على أي طريقة دفع تنسخها:</p><div class="chips payment-chips">' +
          chips.map(function (c) {
            return '<button class="chip" data-act="copy-val" data-val="' + esc(c[1]) + '">' + esc(c[0]) + ': ' + esc(c[1]) + ' ⧉</button>';
          }).join('') + '</div>';
      })() +
      '<p class="muted small">النجوم (*) حوالين اسم المحل بتخليه عريض في واتساب.</p>' +
      '<div class="sheet-actions">' +
      (neg ? '<p class="form-error">الرصيد بالسالب — الحساب محتاج مراجعة في الدفتر قبل ما يتبعت للعميل.</p>' : '') +
      (!neg && canShare ? '<button class="btn primary wide" data-act="stmt-share" data-id="' + esc(customerId) + '">مشاركة</button>' : '') +
      (!neg && phone ? '<button class="btn ' + (canShare ? 'ghost' : 'primary') + ' wide" data-act="stmt-wa" data-id="' + esc(customerId) + '">إرسال على واتساب</button>' : '') +
      '<button class="btn ghost wide" data-act="stmt-copy" data-id="' + esc(customerId) + '">نسخ البيان</button>' +
      (phone ? '' : '<p class="muted small">مفيش رقم مسجل للعميل ده — انسخ البيان وابعته بنفسك.</p>') +
      '<button class="btn ghost wide" data-act="close">إغلاق</button>' +
      '</div>';
    openModal(html, 'tall');
  }

  function copyText(text) {
    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
        var ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacy(); });
    }
    return Promise.resolve(legacy());
  }

  /* ---------- شراء بضاعة / دفعة لتاجر / بيانات التاجر ---------- */
  function merchantOptions(selectedId, withNew) {
    var merchants = store.merchants.slice().sort(function (a, b) { return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0); });
    return '<option value="">اختار التاجر</option>' + merchants.map(function (m) {
      return '<option value="' + esc(m.id) + '"' + (m.id === selectedId ? ' selected' : '') + '>' + esc(m.name) + (m.phone ? ' — ' + esc(m.phone) : '') + '</option>';
    }).join('') + (withNew === false ? '' : '<option value="__new"' + (selectedId === '__new' ? ' selected' : '') + '>+ تاجر جديد</option>');
  }

  function openPurchaseForm(presetMerchantId, existing) {
    var isEdit = !!existing;
    var selected = existing ? existing.merchantId : (presetMerchantId || (store.merchants.length === 1 ? store.merchants[0].id : (store.merchants.length === 0 ? '__new' : '')));
    var html = '<div class="sheet-head"><h2>' + (isEdit ? 'تعديل فاتورة' : 'شراء بضاعة') + '</h2><button class="x big" data-act="close" aria-label="إغلاق">✕</button></div>' +
      '<form id="pu-form" novalidate>' +
      '<div class="two"><div class="field"><label>التاريخ</label><input id="pu-date" type="date" value="' + esc(existing ? existing.date : E.todayISO()) + '"></div>' +
      '<div class="field"><label>المدفوع الآن</label><input id="pu-paid" type="text" inputmode="decimal" placeholder="0" value="' + (existing ? esc(existing.paidNow) : '0') + '"></div></div>' +
      '<div class="field"><label>التاجر</label><select id="pu-merchant">' + merchantOptions(selected) + '</select></div>' +
      '<div id="pu-new" hidden>' +
      '<div class="field"><label>اسم التاجر الجديد</label><input id="pu-name" type="text" placeholder="اسم التاجر أو المحل" autocomplete="off"></div>' +
      '<div class="field"><label>تليفونه (اختياري)</label><input id="pu-phone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx"></div>' +
      '</div>' +
      '<div class="field"><label>وصف البضاعة (اختياري)</label><input id="pu-item" type="text" placeholder="مثال: ١٢ بدلة رجالي" value="' + esc(existing ? existing.item : '') + '"></div>' +
      '<div class="field"><label>إجمالي الفاتورة</label><input id="pu-total" type="text" inputmode="decimal" placeholder="0" value="' + (existing ? esc(existing.total) : '') + '"></div>' +
      '<div id="pu-preview" class="preview"></div>' +
      '<div id="pu-error" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button type="submit" class="btn primary wide" style="min-height:58px">حفظ</button>' +
      '<button type="button" class="btn ghost wide" data-act="close">إلغاء</button></div></form>';

    openModal(html, 'tall');
    var sel = byId('pu-merchant'), total = byId('pu-total'), paid = byId('pu-paid'), date = byId('pu-date');

    function toggleNew() {
      var box = byId('pu-new');
      if (box) box.hidden = sel.value !== '__new';
    }
    function pv() {
      var tt = E.num(total.value), pp = E.num(paid.value);
      var rest = E.round2(tt - pp);
      byId('pu-preview').innerHTML = '<div class="pv-line"><span>الباقي على الفاتورة</span><strong class="' + (rest > 0 ? 'hot' : '') + '">' + money(rest > 0 ? rest : 0) + '</strong></div>' +
        (rest < 0 ? '<p class="muted small">المدفوع أكبر من الإجمالي بـ ' + money(-rest) + '</p>' : '');
    }
    sel.addEventListener('change', toggleNew);
    total.addEventListener('input', pv); paid.addEventListener('input', pv);
    toggleNew(); pv();

    byId('pu-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var isNew = sel.value === '__new';
      var d = {
        merchantId: isNew ? '' : sel.value,
        merchantName: isNew ? (byId('pu-name').value || '').trim() : '',
        total: E.num(total.value), paidNow: E.num(paid.value), date: date.value
      };
      var errs = E.validatePurchase(d);
      if (errs.length) {
        var box = byId('pu-error'); box.hidden = false;
        box.innerHTML = errs.map(function (e) { return '<div>• ' + esc(e) + '</div>'; }).join('');
        return;
      }

      var merchant = d.merchantId ? E.merchantOf(store, d.merchantId) : null;
      if (!merchant) {
        var newPhone = (byId('pu-phone').value || '').trim();
        var pk = newPhone.replace(/\D/g, '').slice(-10);
        if (pk) merchant = store.merchants.filter(function (m) { return m.phone.replace(/\D/g, '').slice(-10) === pk; })[0] || null;
        if (!merchant) {
          merchant = { id: E.uid('m'), name: d.merchantName, phone: newPhone, notes: '', createdAt: E.todayISO() };
          store.merchants.push(merchant);
        }
      }
      var totalNum = E.round2(d.total), paidNum = E.round2(d.paidNow);
      var item = byId('pu-item').value.trim();
      if (existing) {
        existing.merchantId = merchant.id;
        existing.date = date.value;
        existing.item = item;
        existing.total = totalNum;
        existing.paidNow = paidNum;
      } else {
        store.purchases.push({
          id: E.uid('pu'), merchantId: merchant.id, item: item, total: totalNum, paidNow: paidNum,
          date: date.value, note: '', createdAt: new Date().toISOString()
        });
      }
      persist();
      var rest = E.round2(totalNum - paidNum);
      closeModal();
      successAnim(isEdit ? 'تم حفظ التعديل' : 'تم حفظ الفاتورة',
        merchant.name + ' · ' + money(totalNum) + (rest > 0 ? ' · باقي ' + money(rest) : ' · مدفوعة'),
        function () { ui.view = 'merchant'; ui.merchantId = merchant.id; render(); window.scrollTo(0, 0); });
    });
  }

  function openMerchantPayForm(presetMerchantId) {
    if (!store.merchants.length) { toast('أضف تاجر الأول من «شراء بضاعة»', 'err'); return; }
    var selected = presetMerchantId || (store.merchants.length === 1 ? store.merchants[0].id : '');
    var html = '<div class="sheet-head"><h2>دفعة لتاجر</h2><button class="x big" data-act="close" aria-label="إغلاق">✕</button></div>' +
      '<form id="mp-form" novalidate>' +
      '<div class="field"><label>التاجر</label><select id="mp-merchant">' + merchantOptions(selected, false) + '</select></div>' +
      '<div id="mp-sum" class="pay-sum"><span>المتبقي للتاجر</span><strong>—</strong></div>' +
      '<div class="two"><div class="field"><label>المبلغ المدفوع</label><input id="mp-amount" type="text" inputmode="decimal" placeholder="0"></div>' +
      '<div class="field"><label>التاريخ</label><input id="mp-date" type="date" value="' + E.todayISO() + '"></div></div>' +
      '<div class="field"><label>طريقة الدفع</label><select id="mp-method">' +
      '<option value="cash">نقدي</option><option value="bank">تحويل بنكي</option><option value="wallet">محفظة</option></select></div>' +
      '<div class="field"><label>ملاحظة (اختياري)</label><input id="mp-note" type="text" placeholder="مثال: تحويل إنستا باي"></div>' +
      '<div id="mp-preview" class="preview"></div>' +
      '<div id="mp-error" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button type="submit" class="btn primary wide" style="min-height:58px">تأكيد الدفعة</button>' +
      '<button type="button" class="btn ghost wide" data-act="close">إلغاء</button></div></form>';

    openModal(html);
    var sel = byId('mp-merchant'), amt = byId('mp-amount'), date = byId('mp-date'), note = byId('mp-note');

    function current() {
      var m = sel.value && sel.value !== '__new' ? E.merchantOf(store, sel.value) : null;
      return m ? E.merchantView(store, m.id, E.todayISO()) : null;
    }
    function pv() {
      var v = current();
      var remaining = v ? v.totals.remaining : 0;
      byId('mp-sum').innerHTML = '<span>المتبقي للتاجر</span><strong>' + (v ? money(Math.max(0, remaining)) : '—') + '</strong>';
      var a = E.num(amt.value);
      var after = E.round2(remaining - a);
      byId('mp-preview').innerHTML = v
        ? '<div class="pv-line"><span>المتبقي بعد الدفعة</span><strong class="' + (after <= 0 ? 'hot' : '') + '">' + money(after > 0 ? after : 0) + '</strong></div>' +
          (after < 0 ? '<p class="muted small">الدفعة أكبر من المتبقي بـ ' + money(-after) + '</p>' : '')
        : '<span class="muted">اختار التاجر عشان تشوف المتبقي</span>';
    }
    sel.addEventListener('change', pv);
    amt.addEventListener('input', pv);
    pv();

    byId('mp-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = current();
      if (!v) {
        var box0 = byId('mp-error'); box0.hidden = false;
        box0.innerHTML = '<div>• اختار التاجر</div>';
        return;
      }
      var amount = E.round2(E.num(amt.value));
      var errs = E.validateMerchantPayment({ amount: amount, remaining: v.totals.remaining, date: date.value }, store.currency);
      if (errs.length) {
        var box = byId('mp-error'); box.hidden = false;
        box.innerHTML = errs.map(function (e) { return '<div>• ' + esc(e) + '</div>'; }).join('');
        return;
      }
      store.merchantPayments.push({
        id: E.uid('mp'), merchantId: v.merchant.id, amount: amount, date: date.value,
        note: note.value.trim(), method: (byId('mp-method') || {}).value || 'cash', createdAt: new Date().toISOString()
      });
      persist();
      var left = E.round2(v.totals.remaining - amount);
      closeModal();
      successAnim('تم تسجيل الدفعة', money(amount) + (left > 0 ? ' · الباقي للتاجر ' + money(left) : ' · حساب التاجر خلص'),
        function () { ui.view = 'merchant'; ui.merchantId = v.merchant.id; render(); window.scrollTo(0, 0); });
    });
  }

  function openMerchantForm(existing) {
    var m = existing || { id: null, name: '', phone: '', notes: '' };
    var html = '<div class="sheet-head"><h2>' + (existing ? 'تعديل بيانات التاجر' : 'تاجر جديد') + '</h2><button class="x big" data-act="close" aria-label="إغلاق">✕</button></div>' +
      '<form id="mer-form" novalidate>' +
      '<div class="field"><label>اسم التاجر</label><input id="m-name" type="text" value="' + esc(m.name) + '" autocomplete="off"></div>' +
      '<div class="field"><label>التليفون (اختياري)</label><input id="m-phone" type="tel" inputmode="tel" value="' + esc(m.phone) + '"></div>' +
      '<div class="field"><label>ملاحظات (اختياري)</label><input id="m-notes" type="text" value="' + esc(m.notes || '') + '"></div>' +
      '<div id="mer-error" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button type="submit" class="btn primary wide">حفظ</button>' +
      '<button type="button" class="btn ghost wide" data-act="close">إلغاء</button></div></form>';
    openModal(html);
    byId('mer-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = byId('m-name').value.trim();
      if (!name) {
        var e = byId('mer-error'); e.hidden = false; e.innerHTML = '<div>• اكتب اسم التاجر</div>';
        return;
      }
      if (existing) {
        existing.name = name;
        existing.phone = byId('m-phone').value.trim();
        existing.notes = byId('m-notes').value.trim();
      } else {
        var nm = { id: E.uid('m'), name: name, phone: byId('m-phone').value.trim(), notes: byId('m-notes').value.trim(), createdAt: E.todayISO() };
        store.merchants.push(nm);
        ui.view = 'merchant'; ui.merchantId = nm.id;
      }
      persist(); closeModal(); render(); toast('تم الحفظ', 'ok');
    });
  }

  /* ---------- كشف حساب التاجر ---------- */
  function openMerchantStatement(merchantId) {
    var m = E.merchantOf(store, merchantId);
    if (!m) return;
    var text = E.merchantStatementText(store, merchantId, E.todayISO());
    var phone = E.waPhone(m.phone);
    var canShare = !!(navigator.share);
    var neg = E.merchantView(store, merchantId, E.todayISO()).totals.remaining < 0;
    var html = '<div class="sheet-head"><h2>كشف حساب التاجر</h2><button class="x big" data-act="close" aria-label="إغلاق">✕</button></div>' +
      '<p class="pay-who">ده اللي هيتبعت لـ <strong>' + esc(m.name) + '</strong> — حساباته هو بس.</p>' +
      '<pre class="stmt" id="stmt-text">' + esc(text) + '</pre>' +
      '<p class="muted small">النجوم (*) حوالين اسم المحل بتخليه عريض في واتساب.</p>' +
      '<div class="sheet-actions">' +
      (neg ? '<p class="form-error">الرصيد بالسالب — الحساب محتاج مراجعة في الدفتر قبل ما يتبعت للتاجر.</p>' : '') +
      (!neg && canShare ? '<button class="btn primary wide" data-act="mstmt-share" data-id="' + esc(merchantId) + '">مشاركة</button>' : '') +
      (!neg && phone ? '<button class="btn ' + (canShare ? 'ghost' : 'primary') + ' wide" data-act="mstmt-wa" data-id="' + esc(merchantId) + '">إرسال على واتساب</button>' : '') +
      '<button class="btn ghost wide" data-act="mstmt-copy" data-id="' + esc(merchantId) + '">نسخ البيان</button>' +
      (phone ? '' : '<p class="muted small">مفيش رقم مسجل للتاجر ده — انسخ البيان وابعته بنفسك.</p>') +
      '<button class="btn ghost wide" data-act="close">إغلاق</button>' +
      '</div>';
    openModal(html, 'tall');
  }

  /* ---------- النسخة السحابية (Google Drive) ---------- */
  var DRIVE_CLIENT_ID = '513419758388-5dd4rqah2anuvvhkl6m22h27hsbke7vn.apps.googleusercontent.com';
  var DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  var DRIVE_NAME = 'daftar-backup.json';
  var driveToken = null;
  var driveExp = 0;
  var driveTimer = null;

  function driveState() { return store.settings.driveState || 'off'; }

  function driveCountsOf(st) {
    return {
      customers: (st.customers || []).length,
      sales: (st.sales || []).length,
      payments: (st.payments || []).length,
      merchants: (st.merchants || []).length,
      purchases: (st.purchases || []).length,
      merchantPayments: (st.merchantPayments || []).length
    };
  }

  /* فيه بيانات محلية تستاهل تتزامن؟ (عملاء أو حسابات أو تجار/فواتير) */
  function driveHasLocalData(c) {
    return !!(c && (c.customers || c.sales || c.merchants || c.purchases));
  }

  function loadGis() {
    return new Promise(function (res, rej) {
      if (window.google && google.accounts && google.accounts.oauth2) return res();
      var sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client';
      sc.async = true;
      sc.defer = true;
      sc.onload = function () { res(); };
      sc.onerror = function () { rej(new Error('net')); };
      document.head.appendChild(sc);
    });
  }

  function driveAuth(interactive) {
    return new Promise(function (resolve, reject) {
      if (driveToken && Date.now() < driveExp - 60000) return resolve(driveToken);
      loadGis().then(function () {
        var done = false;
        var client = google.accounts.oauth2.initTokenClient({
          client_id: DRIVE_CLIENT_ID,
          scope: DRIVE_SCOPE,
          callback: function (resp) {
            if (done) return;
            done = true;
            if (resp && resp.access_token) {
              driveToken = resp.access_token;
              driveExp = Date.now() + (Number(resp.expires_in || 3600) * 1000);
              resolve(driveToken);
            } else reject(new Error('auth'));
          },
          error_callback: function () { if (!done) { done = true; reject(new Error('auth')); } }
        });
        try { client.requestAccessToken({ prompt: interactive ? 'consent' : '' }); }
        catch (e) { if (!done) { done = true; reject(new Error('auth')); } }
      }).catch(reject);
    });
  }

  function driveFetch(token, path, opts) {
    var o = opts || {};
    o.headers = Object.assign({ Authorization: 'Bearer ' + token }, o.headers || {});
    return fetch('https://www.googleapis.com' + path, o).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (t) {
          var err = new Error('drive ' + r.status + ' ' + t.slice(0, 120));
          err.status = r.status;
          throw err;
        });
      }
      return r;
    });
  }

  // مخطط File في Drive v3: الحقول المسموحة id و modifiedTime و version و headRevisionId.
  // مفيش etag في المخطط، وأي حقل مش في المخطط بيرجّع 400 — فممنوع نطلبه.
  var DRIVE_META_FIELDS = 'id,modifiedTime,version,headRevisionId';

  // بصمة نسخة الملف: version الأول، وبعده headRevisionId، وبعدهم modifiedTime
  function driveFingerprintOf(j) {
    j = j || {};
    if (j.version !== undefined && j.version !== null && String(j.version) !== '') return { value: String(j.version), kind: 'version' };
    if (j.headRevisionId) return { value: String(j.headRevisionId), kind: 'headRevisionId' };
    if (j.modifiedTime) return { value: String(j.modifiedTime), kind: 'modifiedTime' };
    return { value: '', kind: '' };
  }

  function driveErrCode(e) {
    return e && e.status ? String(e.status) : 'الشبكة';
  }

  function driveErrText(e) {
    return 'مش قادر أقرا نسخة درايف (كود ' + driveErrCode(e) + '). البيانات اتحفظت على الجهاز، ومفيش رفع للسحابة.';
  }

  var driveErrToasted = '';

  // فشل الاتصال بدرايف مايبقاش صامت: بنسجّل الكود، وبنعرض رسالة مرة واحدة في الجلسة
  function driveNoteError(e) {
    var code = driveErrCode(e);
    store.settings.driveErrorCode = code;
    store.settings.driveErrorAt = new Date().toISOString();
    E.save(store);
    render();
    if (driveErrToasted !== code) {
      driveErrToasted = code;
      toast(driveErrText(e), 'err');
    }
    return code;
  }

  function driveClearError() {
    if (!store.settings.driveErrorCode && !store.settings.driveErrorAt) return;
    store.settings.driveErrorCode = '';
    store.settings.driveErrorAt = '';
  }

  // ميتا الملف من مسار fields المسموح بس، والبصمة بتتحفظ للتشخيص في «عن البرنامج»
  function driveFileMeta(token, id) {
    return driveFetch(token, '/drive/v3/files/' + id + '?fields=' + DRIVE_META_FIELDS).then(function (r) {
      return r.json().then(function (j) {
        j = j || {};
        var fp = driveFingerprintOf(j);
        store.settings.driveTagSeen = fp.value;
        store.settings.driveTagSeenKind = fp.kind;
        store.settings.driveTagAt = new Date().toISOString();
        driveClearError();
        E.save(store);
        return { id: id, modifiedTime: j.modifiedTime || '', tag: fp.value, tagKind: fp.kind };
      });
    });
  }

  function driveFind(token) {
    var q = encodeURIComponent("name='" + DRIVE_NAME + "' and trashed=false");
    return driveFetch(token, '/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime)&q=' + q)
      .then(function (r) { return r.json(); })
      .then(function (j) { return (j.files && j.files[0]) || null; });
  }

  // محتوى النسخة السحابية (قراءة بس) — بيتنادى بعد قراءة الميتا
  function driveReadStore(token, file) {
    return driveFetch(token, '/drive/v3/files/' + file.id + '?alt=media').then(function (r) {
      return r.text().then(function (txt) { return E.importJSON(txt); });
    });
  }

  // يقرا النسخة السحابية كلها (الميتا + المحتوى) — مفيش كتابة هنا
  function driveCloudInfo(token) {
    return driveFind(token).then(function (file) {
      if (!file) return { file: null, ok: false, store: null, modified: '', tag: '', tagKind: '' };
      return driveFileMeta(token, file.id).then(function (meta) {
        return driveReadStore(token, file).then(function (imp) {
          return {
            file: file, ok: imp.ok, store: imp.ok ? imp.store : null,
            modified: meta.modifiedTime || file.modifiedTime || '', tag: meta.tag, tagKind: meta.tagKind
          };
        });
      });
    });
  }

  // مقارنة بصمة السحابة بالبصمة المحفوظة على الجهاز (settings.driveTag)
  // 'first' = مفيش بصمة محفوظة (أول ربط) → الرفع عادي
  // 'same' = نفس البصمة → الرفع عادي
  // 'changed' = اتغيرت من جهاز تاني → شاشة قرار، مفيش رفع
  // 'unknown' = مفيش بصمة نقدر نقارنها → شاشة قرار، مفيش رفع
  function driveTagCompare(meta) {
    var saved = store.settings.driveTag || '';
    var savedKind = store.settings.driveTagKind || '';
    if (!saved) return 'first';
    var tag = meta && meta.tag ? String(meta.tag) : '';
    var kind = meta && meta.tagKind ? String(meta.tagKind) : '';
    if (!tag) return 'unknown';
    if (savedKind !== kind) return 'unknown';
    return saved === tag ? 'same' : 'changed';
  }

  // كتابة واحدة بدون شرط: Drive مابيدعمش conditional write على الملفات، فالفحص بيحصل قبل الكتابة
  // force=true معناها المستخدم قرر يستبدل النسخة السحابية
  function driveWrite(token, info) {
    var body = E.exportJSON(store);
    var p;
    if (info.file) {
      p = driveFetch(token, '/upload/drive/v3/files/' + info.file.id + '?uploadType=media&fields=' + DRIVE_META_FIELDS, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: body
      });
    } else {
      var boundary = 'daftar' + Date.now();
      var meta = JSON.stringify({ name: DRIVE_NAME, parents: ['appDataFolder'] });
      var payload = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
        '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n' + body + '\r\n--' + boundary + '--';
      p = driveFetch(token, '/upload/drive/v3/files?uploadType=multipart&fields=' + DRIVE_META_FIELDS, {
        method: 'POST',
        headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
        body: payload
      });
    }
    return p.then(function (r) {
      return r.json().catch(function () { return {}; });
    }).then(function (j) {
      j = j || {};
      var modified = j.modifiedTime || (info.file && info.file.modifiedTime) || '';
      var finish = function (fp, mod) {
        store.settings.driveSeen = mod || '';
        store.settings.driveTag = fp.value || '';
        store.settings.driveTagKind = fp.kind || '';
        // التشخيص في «عن البرنامج» يفضل متسق مع البصمة المحفوظة بعد الكتابة
        if (fp.value) {
          store.settings.driveTagSeen = fp.value;
          store.settings.driveTagSeenKind = fp.kind || '';
          store.settings.driveTagAt = new Date().toISOString();
        }
        store.settings.driveLast = new Date().toISOString();
        store.settings.lastBackup = E.todayISO();
        store.settings.driveState = 'active';
        store.settings.driveDirty = false;
        driveClearError();
        E.save(store);
        return { ok: true };
      };
      var fp = driveFingerprintOf(j);
      if (fp.value) return finish(fp, modified);
      // الرد مافيهوش بصمة: نقرا الميتا عشان نحفظ بصمة نقدر نقارن بيها المرة الجاية
      var id = j.id || (info.file && info.file.id);
      if (!id) return finish(fp, modified);
      return driveFileMeta(token, id).then(function (m) {
        return finish({ value: m.tag, kind: m.tagKind }, m.modifiedTime || modified);
      }).catch(function () { return finish(fp, modified); });
    });
  }

  // فحص قبل كل رفع: قراءة ميتا واحدة → مقارنة البصمة → رفع
  function driveUpload(token, force) {
    return driveFind(token).then(function (file) {
      if (!file) {
        var empty = { file: null, ok: false, store: null, modified: '', tag: '', tagKind: '' };
        return driveWrite(token, empty).then(function () { return { ok: true, info: empty }; });
      }
      return driveFileMeta(token, file.id).then(function (meta) {
        return driveReadStore(token, file).then(function (imp) {
          var info = {
            file: file, ok: imp.ok, store: imp.ok ? imp.store : null,
            modified: meta.modifiedTime || '', tag: meta.tag, tagKind: meta.tagKind
          };
          if (!force) {
            if (driveState() !== 'active') return { blocked: 'decide', info: info };
            var cmp = driveTagCompare(meta);
            if (cmp === 'changed') return { blocked: 'conflict', why: 'changed', info: info };
            if (cmp === 'unknown') return { blocked: 'conflict', why: 'unknown', info: info };
            var local = driveCountsOf(store);
            var cloud = info.store ? driveCountsOf(info.store) : null;
            if (!driveHasLocalData(local) && cloud && driveHasLocalData(cloud)) return { blocked: 'empty', info: info };
          }
          return driveWrite(token, info).then(function () { return { ok: true, info: info }; });
        });
      });
    });
  }

  function scheduleDriveBackup() {
    if (driveState() !== 'active' || !DRIVE_CLIENT_ID) return;
    if (driveTimer) clearTimeout(driveTimer);
    driveTimer = setTimeout(function () {
      driveTimer = null;
      var local = driveCountsOf(store);
      if (!driveHasLocalData(local)) return; // مفيش بيانات محلية → مفيش رفع تلقائي
      driveAuth(false).then(function (tk) { return driveUpload(tk, false); })
        .then(function (res) {
          if (!res || res.ok) return;
          if (res.blocked === 'conflict') {
            // السحابة اتغيرت من جهاز تاني: مفيش رفع، وبانر القرار بيظهر في الرئيسية
            store.settings.driveState = 'decide';
            store.settings.driveCloudAt = res.info.modified;
            store.settings.driveCloud = res.info.store ? driveCountsOf(res.info.store) : null;
            E.save(store); render();
          }
        })
        .catch(function (e) { driveNoteError(e); });
    }, 60000);
  }

  /* ---------- مزامنة تلقائية عند الفتح ---------- */
  var driveSyncing = false;
  var driveSyncTryAt = 0;

  function editingNow() {
    if (modalEl && modalEl.innerHTML && modalEl.innerHTML.trim()) return true;
    if (ui.view === 'settings' || ui.view === 'paste') return true;
    var a = document.activeElement;
    if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
    return false;
  }

  // فتح البرنامج أو رجوعه للواجهة: قراءة ميتا ومقارنة البصمة
  // لو البصمة اتغيرت: شاشة قرار ومفيش رفع ولا استرجاع تلقائي
  function driveSyncOnOpen(force) {
    if (driveState() !== 'active' || !DRIVE_CLIENT_ID) return Promise.resolve('off');
    if (driveSyncing) return Promise.resolve('busy');
    var now = Date.now();
    if (!force && now - driveSyncTryAt < 15000) return Promise.resolve('throttled');
    if (editingNow()) return Promise.resolve('editing');
    driveSyncTryAt = now;
    driveSyncing = true;
    var done = function (r) { driveSyncing = false; return r; };

    return driveAuth(false).then(function (tk) {
      return driveCloudInfo(tk).then(function (info) {
        if (!info.file) return 'none';
        if (!info.ok) return 'unreadable';
        var cmp = driveTagCompare(info);
        var local = driveCountsOf(store);
        var dirty = !!store.settings.driveDirty;
        if (!driveHasLocalData(local)) dirty = false; // جهاز فاضي: مفيش تعديلات نخاف عليها

        if (cmp === 'changed' || cmp === 'unknown') {
          store.settings.driveState = 'decide';
          store.settings.driveCloudAt = info.modified;
          store.settings.driveCloud = info.store ? driveCountsOf(info.store) : null;
          E.save(store); render();
          showDriveConflict(info, cmp);
          return 'conflict';
        }

        if (dirty) {
          return driveUpload(tk, false).then(function (res) {
            if (res && res.ok) { render(); return 'uploaded'; }
            if (res && res.blocked === 'conflict') {
              store.settings.driveState = 'decide';
              store.settings.driveCloudAt = res.info.modified;
              store.settings.driveCloud = res.info.store ? driveCountsOf(res.info.store) : null;
              E.save(store); render(); showDriveConflict(res.info, res.why);
              return 'conflict';
            }
            return 'blocked';
          });
        }
        return 'in-sync';
      });
    }).catch(function (e) {
      if (e && e.message === 'auth') return 'auth';
      driveNoteError(e);
      return 'error';
    }).then(done, done);
  }

  function driveStatusLine() {
    var st = driveState();
    if (st === 'off') return 'مش مربوط بحساب جوجل.';
    if (st === 'decide') return 'فيه نسخة على درايف محتاجة قرارك قبل أي حفظ.';
    if (store.settings.driveErrorCode) return 'آخر محاولة مع درايف فشلت (كود ' + store.settings.driveErrorCode + ') — البيانات محفوظة على الجهاز.';
    if (!store.settings.driveLast) return 'مربوط، ولسه مفيش نسخة اتحفظت.';
    var d = new Date(store.settings.driveLast);
    var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    return 'آخر نسخة: ' + E.fmtDate(E.todayISO(d)) + ' — ' + E.toAr(hh);
  }

  function driveSummaryLines(st, when) {
    var c = driveCountsOf(st);
    return '<div class="preview" style="margin-bottom:12px">' +
      (when ? '<div class="pv-line"><span>تاريخ النسخة</span><strong>' + E.fmtDate(String(when).slice(0, 10)) + '</strong></div>' : '') +
      '<div class="pv-line"><span>عملاء</span><strong>' + E.toAr(c.customers) + '</strong></div>' +
      '<div class="pv-line"><span>حسابات</span><strong>' + E.toAr(c.sales) + '</strong></div>' +
      '<div class="pv-line"><span>دفعات</span><strong>' + E.toAr(c.payments) + '</strong></div>' +
      '<div class="pv-line"><span>تجار</span><strong>' + E.toAr(c.merchants || 0) + '</strong></div>' +
      '<div class="pv-line"><span>فواتير بضاعة</span><strong>' + E.toAr(c.purchases || 0) + '</strong></div>' +
      '</div>';
  }

  function showDriveDecide(info) {
    var local = driveCountsOf(store);
    var cloud = info.store ? driveCountsOf(info.store) : null;
    openModal('<div class="sheet-head"><h2>فيه نسخة على درايف</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="pay-who">لقيت نسخة محفوظة على حساب جوجل. مفيش أي حاجة اتكتبت. اختار انت:</p>' +
      (cloud ? driveSummaryLines(info.store, info.modified) : '<p class="form-error">النسخة اللي على درايف مش مقروءة.</p>') +
      '<p class="muted small">الجهاز ده فيه: ' + E.toAr(local.customers) + ' عميل و ' + E.toAr(local.sales) + ' حساب.</p>' +
      '<div class="sheet-actions">' +
      (info.store ? '<button class="btn primary wide" data-act="drive-take-cloud">استرجاع النسخة السحابية</button>' : '') +
      '<button class="btn ghost wide" data-act="drive-use-local">استخدم بيانات الجهاز ده بدلها</button>' +
      '<button class="btn ghost wide" data-act="drive-off">فصل الحساب</button>' +
      '</div>', 'tall');
  }

  // شاشة القرار لما البصمة تتغير أو مانقدرش نقارنها: مفيش رفع
  function showDriveConflict(info, why) {
    var local = driveCountsOf(store);
    var cloud = info.store ? driveCountsOf(info.store) : null;
    var unknown = why === 'unknown';
    var head = unknown ? 'محتاج قرارك قبل الرفع' : 'النسخة السحابية اتغيرت من جهاز تاني';
    var body = unknown
      ? 'مش قادر أتأكد إن النسخة اللي على درايف هي نفسها اللي آخر نسخة شافها الجهاز ده (مفيش بصمة نسخة أقدر أقارنها). عشان كده مفيش رفع.'
      : 'النسخة اللي على درايف اتعدلت من جهاز تاني بعد آخر نسخة شافها الجهاز ده. مفيش أي حاجة اتكتبت، ومفيش رفع.';
    openModal('<div class="sheet-head"><h2>' + head + '</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="pay-who">' + body + '</p>' +
      (cloud ? driveSummaryLines(info.store, info.modified) : '<p class="form-error">النسخة اللي على درايف مش مقروءة.</p>') +
      '<p class="muted small">الجهاز ده فيه: ' + E.toAr(local.customers) + ' عميل و ' + E.toAr(local.sales) + ' حساب.</p>' +
      '<div class="sheet-actions">' +
      (info.store ? '<button class="btn primary wide" data-act="drive-take-cloud">استرجاع النسخة السحابية</button>' : '') +
      '<button class="btn ghost wide" data-act="drive-force">استبدال النسخة السحابية ببياناتي</button>' +
      '<button class="btn ghost wide" data-act="close">إلغاء</button></div>', 'tall');
  }

  function connectDrive() {
    driveAuth(true).then(function (tk) {
      return driveCloudInfo(tk).then(function (info) {
        store.settings.driveOn = true;
        if (!info.file) {
          // أول ربط: مفيش نسخة سحابية → بنرفع النسخة المحلية عادي
          store.settings.driveState = 'active';
          store.settings.driveSeen = '';
          store.settings.driveTag = '';
          store.settings.driveTagKind = '';
          E.save(store);
          return driveWrite(tk, info).then(function () {
            persist(true); render();
            toast('اتربط بحساب جوجل', 'ok');
          });
        }
        // فيه نسخة موجودة: ممنوع أي كتابة قبل قرار المستخدم
        store.settings.driveState = 'decide';
        store.settings.driveCloudAt = info.modified;
        store.settings.driveCloud = info.store ? driveCountsOf(info.store) : null;
        E.save(store); render();
        showDriveDecide(info);
        return null;
      });
    }).catch(function (e) {
      if (e && e.message === 'auth') { toast('مش قادر أربط حساب جوجل', 'err'); return; }
      driveNoteError(e);
    });
  }

  function backupNowDrive() {
    driveAuth(true).then(function (tk) {
      return driveUpload(tk, false);
    }).then(function (res) {
      if (!res || res.ok) { render(); toast('اتحفظت نسخة على درايف', 'ok'); return; }
      if (res.blocked === 'conflict') {
        store.settings.driveState = 'decide';
        store.settings.driveCloudAt = res.info.modified;
        store.settings.driveCloud = res.info.store ? driveCountsOf(res.info.store) : null;
        E.save(store); render();
        showDriveConflict(res.info, res.why);
        return;
      }
      if (res.blocked === 'empty') { toast('البيانات المحلية فاضية — مش هرفع نسخة فاضية', 'err'); return; }
      if (res.blocked === 'decide') { toast('لازم تقرر نسخة درايف الأول', 'err'); render(); return; }
      toast('ماحصلتش — جرّب تاني', 'err');
    }).catch(function (e) {
      if (e && e.message === 'auth') { toast('مش قادر أوصل لحساب جوجل', 'err'); return; }
      // فشل قراءة أو كتابة درايف: رسالة فيها كود الحالة، ومفيش «تم الحفظ في السحابة»
      driveNoteError(e);
    });
  }

  function restoreDrive(confirmReplace) {
    driveAuth(true).then(function (tk) {
      return driveCloudInfo(tk);
    }).then(function (info) {
      if (!info.file) { toast('مفيش نسخة على درايف', 'err'); return; }
      if (!info.ok) { toast('النسخة اللي على درايف مش مقروءة', 'err'); return; }
      ui.pendingImport = { store: info.store, seen: info.modified, tag: info.tag || '', tagKind: info.tagKind || '' };
      openModal('<div class="sheet-head"><h2>النسخة اللي على درايف</h2><button class="x big" data-act="close">✕</button></div>' +
        driveSummaryLines(info.store, info.modified) +
        '<p class="muted small">الاسترجاع بيستبدل بيانات الجهاز ده بالنسخة اللي على درايف.</p>' +
        '<div class="sheet-actions"><button class="btn primary wide" data-act="apply-drive-restore">استرجاع النسخة</button>' +
        '<button class="btn ghost wide" data-act="close">إلغاء</button></div>', 'tall');
    }).catch(function (e) {
      if (e && e.message === 'auth') { toast('مش قادر أوصل لحساب جوجل', 'err'); return; }
      driveNoteError(e);
    });
  }

  /* ---------- نقل البيانات بالكود ---------- */
  function shareCode() {
    E.encodeCode(store).then(function (code) {
      ui.lastCode = code;
      var big = code.length > 28000;
      showCodeModal(code, big);
    }).catch(function () { toast('مش قادر أجهّز الكود', 'err'); });
  }

  function showCodeModal(code, big) {
    var html = '<div class="sheet-head"><h2>كود البيانات</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="form-error">الكود فيه بيانات كل عملائك. ابعته لنفسك انت وامسح الرسالة بعد ما تستورد.</p><p class="pay-who">على الجهاز التاني، افتح الإعدادات ← «استلام بيانات». لو مش عايز تبعت الكود على واتساب، استخدم نسخة بملف وانقلها مباشرة.</p>' +
      (big ? '<p class="form-error">البيانات كبيرة على رسالة واتساب (' + E.toAr(code.length) + ' حرف) — الأفضل تستخدم «نسخة بملف».</p>' : '') +
      '<div class="field"><textarea id="code-out" rows="6" readonly>' + esc(code) + '</textarea></div>' +
      '<div class="sheet-actions"><button class="btn primary wide" data-act="copy-code">نسخ الكود</button>' +
      '<button class="btn ghost wide" data-act="close">إغلاق</button></div>';
    openModal(html, 'tall');
  }

  function openReceive() {
    var html = '<div class="sheet-head"><h2>استلام بيانات</h2><button class="x big" data-act="close">✕</button></div>' +
      '<p class="pay-who">الصق الكود اللي جالك على واتساب (يبدأ بـ DAFTAR1:).</p>' +
      '<div class="field"><textarea id="code-in" rows="6" placeholder="DAFTAR1:..."></textarea></div>' +
      '<div id="code-msg" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button class="btn primary wide" data-act="parse-code">استورد</button>' +
      '<button class="btn ghost wide" data-act="receive-file">استيراد ملف</button>' +
      '<p class="muted small">الملف يكون نسخة من البرنامج (JSON) أو ملف فيه كود DAFTAR1.</p>' +
      '<button class="btn ghost wide" data-act="close">إلغاء</button></div>';
    openModal(html, 'tall');
  }

  function showImportPreview(res) {
    var m = res.meta;
    var st = res.store || {};
    var nMer = (st.merchants || []).length;
    var nPur = (st.purchases || []).length;
    var nMpay = (st.merchantPayments || []).length;
    var tradersLine = (nMer || nPur || nMpay)
      ? '<div class="preview" style="margin-bottom:10px">' +
        '<div class="pv-line"><span>الكود فيه</span><strong>' + E.toAr(nMer) + ' تاجر · ' + E.toAr(nPur) + ' فاتورة بضاعة' +
        (nMpay ? ' · ' + E.toAr(nMpay) + ' دفعة' : '') + '</strong></div></div>'
      : '';
    var html = '<div class="sheet-head"><h2>البيانات اللي في الكود</h2><button class="x big" data-act="close">✕</button></div>' +
      tradersLine +
      '<p class="muted small">دوس «دمج مع الموجود» — بيضيف الجديد على بياناتك، وما بيمسحش حاجة عندك.</p>' +
      '<div class="sheet-actions" style="margin-bottom:12px">' +
      '<button class="btn primary wide" data-act="apply-merge">دمج مع الموجود</button></div>' +
      '<div class="preview" style="margin-bottom:12px">' +
      (m.shopName ? '<div class="pv-line"><span>المحل</span><strong>' + esc(m.shopName) + '</strong></div>' : '') +
      (m.at ? '<div class="pv-line"><span>اتعملت</span><strong>' + E.fmtDate(String(m.at).slice(0, 10)) + '</strong></div>' : '') +
      '<div class="pv-line"><span>عملاء</span><strong>' + E.toAr(m.customers) + '</strong></div>' +
      '<div class="pv-line"><span>حسابات</span><strong>' + E.toAr(m.sales) + '</strong></div>' +
      '<div class="pv-line"><span>دفعات</span><strong>' + E.toAr(m.payments) + '</strong></div>' +
      '</div>' +
      '<p class="muted small">«استبدال» بيمسح اللي عندك ويحط بيانات الكود مكانها — مش محتاجه في حالة الدمج.</p>' +
      (function () {
        var rev = 0;
        var pays = res.store.payments || [];
        (res.store.sales || []).forEach(function (sl) {
          var v = E.saleView(sl, pays.filter(function (p) { return p.saleId === sl.id; }), E.todayISO());
          if (v.count === 0 || v.totalCount === 0 || v.remaining < 0) rev++;
        });
        if (!rev) return '';
        return '<div class="warn-box">فيه ' + E.toAr(rev) + ' حساب محتاج مراجعة في الدفتر' +
          '<span>عدد الأقساط صفر أو المدفوع أكتر من إجمالي الحساب — البيانات دي ناقصة في الدفتر الأصلي.</span></div>';
      })() +
      '<div class="sheet-actions">' +
      '<button class="btn danger ghost wide" data-act="apply-replace">استبدال كل البيانات (بيمسح اللي عندك)</button>' +
      '<button class="btn ghost wide" data-act="close">إلغاء</button></div>';
    openModal(html, 'tall');
  }

  /* ---------- تعديل العميل ---------- */
  function openCustomerForm(existing) {
    var c = existing || { id: null, name: '', phone: '', address: '', notes: '' };
    var html = '<div class="sheet-head"><h2>' + (existing ? 'تعديل العميل' : 'عميل جديد') + '</h2><button class="x big" data-act="close">✕</button></div>' +
      '<form id="cust-form" novalidate>' +
      '<div class="field"><label>الاسم</label><input id="c-name" type="text" value="' + esc(c.name) + '"></div>' +
      '<div class="field"><label>التليفون</label><input id="c-phone" type="tel" inputmode="tel" value="' + esc(c.phone) + '"></div>' +
      '<div class="field"><label>العنوان</label><input id="c-address" type="text" value="' + esc(c.address || '') + '"></div>' +
      '<div class="field"><label>ملاحظات</label><input id="c-notes" type="text" value="' + esc(c.notes) + '"></div>' +
      '<div id="cust-error" class="form-error" hidden></div>' +
      '<div class="sheet-actions"><button type="submit" class="btn primary wide">حفظ</button>' +
      '<button type="button" class="btn ghost wide" data-act="close">إلغاء</button></div></form>';
    openModal(html);
    byId('cust-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var name = byId('c-name').value.trim();
      if (!name) { var e = byId('cust-error'); e.hidden = false; e.innerHTML = '<div>• اكتب اسم العميل</div>'; return; }
      if (existing) {
        existing.name = name; existing.phone = byId('c-phone').value.trim();
        existing.address = byId('c-address').value.trim(); existing.notes = byId('c-notes').value.trim();
      } else {
        var nc = {
          id: E.uid('c'), name: name, phone: byId('c-phone').value.trim(),
          address: byId('c-address').value.trim(), notes: byId('c-notes').value.trim(), createdAt: E.todayISO()
        };
        store.customers.push(nc);
        ui.view = 'customer'; ui.customerId = nc.id;
      }
      persist(); closeModal(); render(); toast('تم الحفظ', 'ok');
    });
  }

  /* ---------- الأحداث ---------- */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    var id = el.getAttribute('data-id');

    if (act === 'nav') {
      ui.view = el.getAttribute('data-view');
      ui.filter = el.getAttribute('data-filter') || 'unpaid';
      ui.custFilter = 'all';
      ui.search = '';
      closeModal(); render(); window.scrollTo(0, 0); return;
    }
    if (act === 'back') { ui.view = el.getAttribute('data-to') || 'home'; closeModal(); render(); window.scrollTo(0, 0); return; }
    if (act === 'overlay') { if (ev.target === el) closeModal(); return; }
    if (act === 'close') { closeModal(); return; }
    if (act === 'toggle-more') {
      var more = byId('q-more');
      if (more) more.hidden = !more.hidden;
      return;
    }
    if (act === 'open-customer') { ui.view = 'customer'; ui.customerId = id; render(); window.scrollTo(0, 0); return; }
    if (act === 'new-customer') { openQuickCustomer(null); return; }
    if (act === 'new-sale') { openQuickCustomer(el.getAttribute('data-customer') || null); return; }
    if (act === 'edit-customer') { openCustomerForm(customerOf(id)); return; }
    if (act === 'edit-sale') { openSaleEdit(saleOf(id)); return; }
    if (act === 'pay') { openPayForm(el.getAttribute('data-sale'), el.getAttribute('data-amount') ? Number(el.getAttribute('data-amount')) : null); return; }
    if (act === 'filter') { ui.filter = el.getAttribute('data-filter'); render(); return; }
    if (act === 'filter-cust') { ui.custFilter = el.getAttribute('data-filter') || 'all'; render(); return; }
    if (act === 'set-time') { openTimeModal(el.getAttribute('data-id')); return; }
    if (act === 'statement') { openStatement(el.getAttribute('data-id')); return; }
    if (act === 'open-merchant') { ui.view = 'merchant'; ui.merchantId = id; ui.search = ''; render(); window.scrollTo(0, 0); return; }
    if (act === 'new-merchant') { openMerchantForm(null); return; }
    if (act === 'edit-merchant') { openMerchantForm(E.merchantOf(store, id)); return; }
    if (act === 'new-purchase') { openPurchaseForm(el.getAttribute('data-id') || null); return; }
    if (act === 'edit-purchase') {
      var pu = (store.purchases || []).filter(function (p) { return p.id === id; })[0];
      if (pu) openPurchaseForm(null, pu);
      return;
    }
    if (act === 'new-merchant-pay') { openMerchantPayForm(el.getAttribute('data-id') || null); return; }
    if (act === 'mstmt') { openMerchantStatement(el.getAttribute('data-id')); return; }
    if (act === 'mstmt-copy') {
      var mt = E.merchantStatementText(store, el.getAttribute('data-id'), E.todayISO());
      copyText(mt).then(function (ok) { toast(ok ? 'تم نسخ البيان' : 'مش قادر أنسخ — علّم على النص وانسخه', ok ? 'ok' : 'err'); });
      return;
    }
    if (act === 'mstmt-wa') {
      var mw = E.merchantOf(store, el.getAttribute('data-id'));
      var mph = mw ? E.waPhone(mw.phone) : '';
      if (!mph) { toast('مفيش رقم للتاجر ده', 'err'); return; }
      var mwt = E.merchantStatementText(store, el.getAttribute('data-id'), E.todayISO());
      window.open('https://wa.me/' + mph + '?text=' + encodeURIComponent(mwt), '_blank');
      return;
    }
    if (act === 'mstmt-share') {
      var ms = E.merchantOf(store, el.getAttribute('data-id'));
      var mst = E.merchantStatementText(store, el.getAttribute('data-id'), E.todayISO());
      navigator.share({ title: 'كشف حساب تاجر — ' + (ms ? ms.name : ''), text: mst }).catch(function () { });
      return;
    }
    if (act === 'copy-val') {
      var cv = el.getAttribute('data-val') || '';
      var oldHtml = el.innerHTML;
      copyText(cv).then(function (ok) {
        if (!ok) { toast('مش قادر أنسخ', 'err'); return; }
        var w = el.offsetWidth;
        el.style.minWidth = w + 'px';
        el.classList.add('copied');
        el.innerHTML = 'اتنسخ ✓';
        setTimeout(function () {
          if (el.isConnected) { el.innerHTML = oldHtml; el.classList.remove('copied'); el.style.minWidth = ''; }
        }, 1600);
      });
      return;
    }
    if (act === 'drive-connect') { connectDrive(); return; }
    if (act === 'drive-backup') { backupNowDrive(); return; }
    if (act === 'drive-restore') { restoreDrive(); return; }
    if (act === 'drive-take-cloud') { restoreDrive(); return; }
    if (act === 'apply-drive-restore') {
      if (!ui.pendingImport) return;
      if (!confirm('هيتم استبدال بيانات الجهاز ده بالنسخة اللي على درايف. تكمل؟')) return;
      store = ui.pendingImport.store;
      store.settings.driveOn = true;
      store.settings.driveState = 'active';
      store.settings.driveSeen = ui.pendingImport.seen || '';
      store.settings.driveTag = ui.pendingImport.tag || '';
      store.settings.driveTagKind = ui.pendingImport.tagKind || '';
      // سطر التشخيص في «عن البرنامج» يعكس القراءة اللي حصلت دلوقتي، مش إعدادات جاية من النسخة السحابية
      store.settings.driveTagSeen = ui.pendingImport.tag || '';
      store.settings.driveTagSeenKind = ui.pendingImport.tagKind || '';
      store.settings.driveTagAt = new Date().toISOString();
      store.settings.driveErrorCode = '';
      store.settings.driveErrorAt = '';
      store.settings.driveCloud = null;
      store.settings.driveCloudAt = '';
      store.settings.driveDirty = false;
      ui.pendingImport = null;
      persist(true); closeModal(); ui.view = 'home'; render();
      successAnim('تم استرجاع النسخة', E.toAr(store.customers.length) + ' عميل');
      return;
    }
    if (act === 'drive-use-local') {
      var ci = store.settings.driveCloud;
      var msg = ci && ci.customers > 0
        ? 'النسخة اللي على درايف فيها ' + E.toAr(ci.customers) + ' عميل، والجهاز ده فيه ' + E.toAr((store.customers || []).length) + '. لو كملت، هكتب فوق النسخة السحابية ببيانات الجهاز ده. متأكد؟'
        : 'هكتب بيانات الجهاز ده فوق النسخة اللي على درايف. متأكد؟';
      if (!confirm(msg)) return;
      driveAuth(true).then(function (tk) { return driveUpload(tk, true); })
        .then(function () {
          store.settings.driveCloud = null; store.settings.driveCloudAt = '';
          persist(true); closeModal(); render();
          toast('النسخة السحابية اتحدثت ببيانات الجهاز ده', 'ok');
        })
        .catch(function (e) {
          if (e && e.message === 'auth') { toast('مش قادر أوصل لحساب جوجل', 'err'); return; }
          driveNoteError(e);
        });
      return;
    }
    if (act === 'drive-force') {
      if (!confirm('هكتب بيانات الجهاز ده فوق النسخة السحابية الأحدث. متأكد؟')) return;
      driveAuth(true).then(function (tk) { return driveUpload(tk, true); })
        .then(function () {
          store.settings.driveCloud = null;
          store.settings.driveCloudAt = '';
          persist(true); closeModal(); render();
          toast('اتحدثت النسخة السحابية', 'ok');
        })
        .catch(function (e) {
          if (e && e.message === 'auth') { toast('مش قادر أوصل لحساب جوجل', 'err'); return; }
          driveNoteError(e);
        });
      return;
    }
    if (act === 'drive-off') {
      store.settings.driveOn = false;
      store.settings.driveState = 'off';
      store.settings.driveSeen = '';
      store.settings.driveTag = '';
      store.settings.driveTagKind = '';
      store.settings.driveLast = '';
      store.settings.driveCloud = null;
      store.settings.driveCloudAt = '';
      store.settings.driveDirty = false;
      store.settings.driveErrorCode = '';
      store.settings.driveErrorAt = '';
      driveToken = null; driveExp = 0;
      persist(); closeModal(); render();
      toast('اتفصل الحساب', 'ok'); return;
    }
    if (act === 'receive-file') {
      ui.pendingImport = null;
      var rfi = document.createElement('input');
      rfi.type = 'file';
      rfi.accept = '.json,application/json,text/plain';
      rfi.style.display = 'none';
      document.body.appendChild(rfi);
      rfi.addEventListener('change', function () {
        var f = rfi.files && rfi.files[0];
        if (!f) { rfi.remove(); return; }
        var rd = new FileReader();
        rd.onload = function () {
          var txt = String(rd.result || '');
          function fail(msg) {
            var box = byId('code-msg');
            if (box) { box.hidden = false; box.textContent = msg; } else { toast(msg, 'err'); }
          }
          if (/DAFTAR[01]:/.test(txt)) {
            E.decodeCode(txt).then(function (res) {
              if (!res.ok) { fail(res.error); return; }
              ui.pendingImport = res;
              showImportPreview(res);
            });
            return;
          }
          var imp = E.importJSON(txt);
          if (!imp.ok) { fail(imp.error); return; }
          var st = imp.store;
          var res = { ok: true, store: st, meta: { customers: st.customers.length, sales: st.sales.length, payments: st.payments.length, at: null, shopName: (st.settings && st.settings.shopName) || '' } };
          ui.pendingImport = res;
          showImportPreview(res);
        };
        rd.readAsText(f);
        rfi.remove();
      });
      rfi.click();
      return;
    }
    if (act === 'share-code') { shareCode(); return; }
    if (act === 'receive-code') { openReceive(); return; }
    if (act === 'copy-code') {
      copyText(ui.lastCode || '').then(function (ok) { toast(ok ? 'تم نسخ الكود' : 'علّم على الكود وانسخه', ok ? 'ok' : 'err'); });
      return;
    }
    if (act === 'parse-code') {
      var box = byId('code-in');
      var val = box ? box.value : '';
      E.decodeCode(val).then(function (res) {
        if (!res.ok) {
          var msg = byId('code-msg');
          if (msg) { msg.hidden = false; msg.textContent = res.error; }
          return;
        }
        ui.pendingImport = res;
        showImportPreview(res);
      });
      return;
    }
    if (act === 'apply-replace') {
      if (!ui.pendingImport) return;
      if (!confirm('هيتم مسح البيانات اللي على الجهاز ده واستبدالها ببيانات الكود. تكمل؟')) return;
      store = ui.pendingImport.store; ui.pendingImport = null;
      persist(); closeModal(); ui.view = 'home'; render();
      successAnim('تم استلام البيانات', E.toAr(store.customers.length) + ' عميل');
      return;
    }
    if (act === 'apply-merge') {
      if (!ui.pendingImport) return;
      var merged = E.mergeStore(store, ui.pendingImport.store);
      store = merged.store; ui.pendingImport = null;
      persist(); closeModal(); ui.view = 'home'; render();
      var add = merged.added, bits = [];
      if (add.customers) bits.push(E.toAr(add.customers) + ' عميل');
      if (add.sales) bits.push(E.toAr(add.sales) + ' حساب');
      if (add.payments) bits.push(E.toAr(add.payments) + ' دفعة');
      if (add.merchants) bits.push(E.toAr(add.merchants) + ' تاجر');
      if (add.purchases) bits.push(E.toAr(add.purchases) + ' فاتورة بضاعة');
      if (add.merchantPayments) bits.push(E.toAr(add.merchantPayments) + ' دفعة لتاجر');
      if (!bits.length) { toast('مفيش حاجة جديدة — البيانات دي متضافة عندك بالفعل', 'err'); return; }
      successAnim('تم الدمج', bits.join(' · '));
      return;
    }
    if (act === 'stmt-copy') {
      var st = E.statementText(store, el.getAttribute('data-id'), E.todayISO());
      copyText(st).then(function (ok) { toast(ok ? 'تم نسخ البيان' : 'مش قادر أنسخ — علّم على النص وانسخه', ok ? 'ok' : 'err'); });
      return;
    }
    if (act === 'stmt-wa') {
      var cw = customerOf(el.getAttribute('data-id'));
      var ph = cw ? E.waPhone(cw.phone) : '';
      if (!ph) { toast('مفيش رقم للعميل ده', 'err'); return; }
      var wt = E.statementText(store, el.getAttribute('data-id'), E.todayISO());
      window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(wt), '_blank');
      return;
    }
    if (act === 'stmt-share') {
      var cs = customerOf(el.getAttribute('data-id'));
      var sh = E.statementText(store, el.getAttribute('data-id'), E.todayISO());
      navigator.share({ title: 'كشف حساب — ' + (cs ? cs.name : ''), text: sh }).catch(function () { });
      return;
    }
    if (act === 'ask-notif') {
      if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم الإشعارات', 'err'); return; }
      Notification.requestPermission().then(function (p) {
        render();
        if (p === 'granted') { toast('الإشعارات شغالة', 'ok'); fireReminders(); }
        else toast('الإشعارات مش مفعّلة — الملخص هيظهر أول ما تفتح البرنامج', 'err');
      });
      return;
    }
    if (act === 'test-notif') {
      if (!('Notification' in window) || Notification.permission !== 'granted') { toast('فعّل الإشعارات الأول', 'err'); return; }
      navigator.serviceWorker.ready.then(function (r) {
        r.showNotification('تجربة — دفتر المحل', { body: 'كده شكل التنبيه لما يحين ميعاد قسط.', icon: 'icon-192.png', badge: 'icon-192.png', dir: 'rtl', lang: 'ar', tag: 'test' });
      });
      toast('بعتنا إشعار تجربة', 'ok');
      return;
    }

    if (act === 'del-payment') {
      if (!confirm('تحذف الدفعة دي؟ الباقي هيرجع زي ما كان.')) return;
      store.payments = store.payments.filter(function (p) { return p.id !== id; });
      persist(); render(); toast('تم حذف الدفعة'); return;
    }
    if (act === 'del-sale') {
      if (!confirm('تحذف عملية البيع دي مع كل دفعاتها؟')) return;
      store.sales = store.sales.filter(function (s) { return s.id !== id; });
      store.payments = store.payments.filter(function (p) { return p.saleId !== id; });
      persist(); render(); toast('تم حذف البيع'); return;
    }
    if (act === 'del-purchase') {
      if (!confirm('تحذف فاتورة الشراء دي؟ المتبقي للتاجر هيرجع زي ما كان.')) return;
      store.purchases = store.purchases.filter(function (p) { return p.id !== id; });
      persist(); render(); toast('تم حذف الفاتورة'); return;
    }
    if (act === 'del-mpay') {
      if (!confirm('تحذف الدفعة دي؟ المتبقي للتاجر هيزيد زي ما كان.')) return;
      store.merchantPayments = store.merchantPayments.filter(function (p) { return p.id !== id; });
      persist(); render(); toast('تم حذف الدفعة'); return;
    }
    if (act === 'del-merchant') {
      var dm = E.merchantOf(store, id);
      if (!dm) return;
      var dv = E.merchantView(store, id, E.todayISO());
      if (!confirm('هيتم حذف «' + dm.name + '» مع ' + E.toAr(dv.totals.count) + ' فاتورة و ' + E.toAr(dv.totals.payments) + ' دفعة. متأكد؟')) return;
      store.merchants = store.merchants.filter(function (m) { return m.id !== id; });
      store.purchases = (store.purchases || []).filter(function (p) { return p.merchantId !== id; });
      store.merchantPayments = (store.merchantPayments || []).filter(function (p) { return p.merchantId !== id; });
      ui.view = 'merchants'; ui.merchantId = null;
      persist(); render(); toast('تم حذف التاجر'); return;
    }
    if (act === 'save-shop') {
      var inp = byId('shop-name');
      var inpPh = byId('shop-phone');
      var inpI = byId('shop-insta');
      var inpV = byId('shop-voda');
      store.settings.shopName = inp ? inp.value.trim() : '';
      store.settings.shopPhone = inpPh ? inpPh.value.trim() : '';
      store.settings.instapay = inpI ? inpI.value.trim() : '';
      store.settings.vodafone = inpV ? inpV.value.trim() : '';
      persist(); render(); toast('تم الحفظ', 'ok'); return;
    }
    if (act === 'export') {
      download('نسخة-دفتر-المحل-' + E.todayISO() + '.json', E.exportJSON(store));
      store.settings.lastBackup = E.todayISO(); persist(); render();
      toast('تم تنزيل النسخة', 'ok'); return;
    }
    if (act === 'import') {
      var fi = document.createElement('input');
      fi.type = 'file'; fi.accept = '.json,application/json';
      fi.style.display = 'none';
      document.body.appendChild(fi);
      fi.addEventListener('change', function () {
        var file = fi.files && fi.files[0];
        if (!file) { fi.remove(); return; }
        var rd = new FileReader();
        rd.onload = function () {
          var res = E.importJSON(String(rd.result || ''));
          if (!res.ok) { toast(res.error, 'err'); return; }
          if (!confirm('هيتم استبدال البيانات الحالية بالنسخة اللي في الملف. تكمل؟')) return;
          store = res.store; persist(); ui.view = 'home'; render();
          toast('تم استرجاع النسخة', 'ok');
        };
        rd.readAsText(file, 'utf-8');
        fi.remove();
      });
      fi.click(); return;
    }
    if (act === 'clear-demo') {
      if (!confirm('هيمسح كل البيانات التجريبية وتبدأ بملف فاضي. متأكد؟')) return;
      store = E.emptyStore(); persist(); ui.view = 'home'; render();
      toast('تم المسح — ابدأ بإضافة عميل', 'ok'); return;
    }
    if (act === 'clear-all') {
      if (!confirm('هيمسح كل العملاء والحسابات والدفعات نهائي. متأكد؟')) return;
      if (!confirm('تأكيد أخير: مفيش رجوع بعد المسح.')) return;
      store = E.emptyStore(); persist(); ui.view = 'home'; render(); toast('تم مسح كل البيانات'); return;
    }
    if (act === 'remove-pasted') {
      var imp = E.importedSummary(store);
      if (!imp.batches) { toast('مفيش بيانات مضافة باللصق', 'err'); return; }
      if (!confirm('هيمسح ' + E.toAr(imp.customers) + ' عميل و ' + E.toAr(imp.sales) + ' حساب اتضافوا باللصق. متأكد؟')) return;
      var rm = E.removeImported(store);
      persist(); render();
      toast('اتمسح ' + E.toAr(rm.removedCustomers) + ' عميل و ' + E.toAr(rm.removedSales) + ' حساب', 'ok'); return;
    }
    if (act === 'del-customer') {
      var dcw = customerOf(id);
      if (!dcw) return;
      var dcv = E.customerView(store, dcw.id, E.todayISO());
      var dcPays = 0, dcRem = 0;
      (dcv.sales || []).forEach(function (s) { dcPays += (s.payments || []).length; dcRem += Math.max(0, s.remaining); });
      openModal('<div class="sheet-head"><h2>حذف العميل</h2><button class="x big" data-act="close">✕</button></div>' +
        '<div class="preview" style="margin-bottom:12px">' +
        '<div class="pv-line"><span>العميل</span><strong>' + esc(dcw.name) + '</strong></div>' +
        '<div class="pv-line"><span>الحسابات</span><strong>' + E.toAr((dcv.sales || []).length) + '</strong></div>' +
        '<div class="pv-line"><span>الدفعات</span><strong>' + E.toAr(dcPays) + '</strong></div>' +
        '<div class="pv-line"><span>المتبقي عليه</span><strong>' + money(dcRem) + '</strong></div>' +
        '</div>' +
        '<p class="muted small">هيتشال العميل ده وكل أقساطه ودفعاته. باقي العملاء مايتلمسوش. وقبل الحذف البرنامج بيحفظ نسخة احتياطية.</p>' +
        '<div class="field"><label>اكتب كلمة «حذف» للتأكيد</label><input id="del-word" type="text" autocomplete="off" placeholder="حذف"></div>' +
        '<button class="btn danger wide" data-act="del-customer-go">حذف نهائي</button>' +
        '<button class="btn ghost wide" data-act="close" style="margin-top:8px">إلغاء</button>');
      return;
    }
    if (act === 'del-customer-go') {
      var dw = byId('del-word');
      if (!dw || dw.value.trim() !== 'حذف') { toast('اكتب كلمة «حذف» عشان نتأكد', 'err'); return; }
      var cw3 = customerOf(ui.customerId);
      if (!cw3) { closeModal(); return; }
      if (!saveSnapshot('حذف عميل')) {
        toast('مقدرتش أحفظ نسخة احتياطية — الحذف ماتمّش', 'err');
        return;
      }
      var goneIds = {};
      store.sales = store.sales.filter(function (s) {
        if (s.customerId === cw3.id) { goneIds[s.id] = true; return false; }
        return true;
      });
      store.payments = (store.payments || []).filter(function (p) { return !goneIds[p.saleId]; });
      store.customers = store.customers.filter(function (c) { return c.id !== cw3.id; });
      persist(); closeModal(); ui.customerId = null; ui.view = 'customers'; render(); window.scrollTo(0, 0);
      successAnim('تم حذف العميل', esc(String(cw3.name).slice(0, 28)) + ' — فيه نسخة احتياطية قبل الحذف');
      return;
    }
    if (act === 'restore-snapshot') {
      var snp = null;
      try { snp = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || 'null'); } catch (e) { }
      if (!snp || !snp.store) { toast('مفيش نسخة محفوظة', 'err'); return; }
      if (!confirm('هيتم استبدال بياناتك الحالية بالنسخة اللي اتحفظت قبل الحذف (' + E.fmtDate(String(snp.at).slice(0, 10)) + '). أي تعديل عملته بعد الحذف هيضيع. تكمل؟')) return;
      store = E.normalizeStore(snp.store); persist(); ui.view = 'home'; closeModal(); render(); window.scrollTo(0, 0);
      toast('رجعت النسخة المحفوظة قبل الحذف', 'ok'); return;
    }
    if (act === 'install') {
      if (ui.deferredPrompt) {
        ui.deferredPrompt.prompt();
        ui.deferredPrompt.userChoice.then(function () { ui.deferredPrompt = null; });
      } else {
        toast('اتبع الخطوات المكتوبة تحت', 'ok');
      }
      return;
    }
    if (act === 'go-paste') { ui.view = 'paste'; ui.pasteRows = null; render(); window.scrollTo(0, 0); return; }
    if (act === 'go-about') { ui.view = 'about'; render(); window.scrollTo(0, 0); return; }
    if (act === 'paste-parse') {
      var box = byId('paste-box');
      ui.pasteText = box ? box.value : '';
      if (!ui.pasteText.trim()) { toast('الصق أو اكتب القايمة الأول', 'err'); return; }
      if (E.isCodeText(ui.pasteText)) { toast('ده كود استلام بيانات — الصقه في «الإعدادات ← استلام بيانات»', 'err'); return; }
      ui.pasteRows = E.parsePaste(ui.pasteText, E.todayISO());
      ui.pasteRows.forEach(recalcPasteRow);
      render(); window.scrollTo(0, 0);
      var bad = ui.pasteRows.filter(function (r) { return r.errors.length; }).length;
      toast(bad ? 'فهمت ' + E.toAr(ui.pasteRows.length - bad) + ' من ' + E.toAr(ui.pasteRows.length) + ' سطر' : 'فهمت كل السطور', bad ? 'err' : 'ok');
      return;
    }
    if (act === 'paste-toggle') {
      var row = ui.pasteRows && ui.pasteRows[Number(el.getAttribute('data-row'))];
      if (!row) return;
      row.include = !row.include; render(); return;
    }
    if (act === 'paste-reset') { ui.pasteRows = null; ui.pasteText = ''; render(); return; }
    if (act === 'paste-save') {
      var rows = (ui.pasteRows || []).filter(function (r) { return r.include && !r.errors.length; });
      if (!rows.length) { toast('مفيش سطور جاهزة', 'err'); return; }
      if (rows.some(function (r) { return E.isCodeText(r.name); })) { toast('فيه سطر اسمه كود استلام بيانات — شيله الأول', 'err'); return; }
      var res = E.applyPaste(store, rows, { today: E.todayISO() });
      persist();
      ui.pasteRows = null; ui.pasteText = ''; ui.view = 'customers'; ui.search = '';
      successAnim('تم الحفظ', E.toAr(res.customers) + ' عميل جداد', function () { render(); window.scrollTo(0, 0); });
      return;
    }
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.getAttribute) return;
    var pr = el.getAttribute('data-prow');
    if (pr == null) return;
    var row = ui.pasteRows && ui.pasteRows[Number(pr)];
    if (!row) return;
    var f = el.getAttribute('data-pfield');
    if (f === 'name') row.name = el.value.trim();
    else if (f === 'phone') row.phone = el.value.trim();
    else if (f === 'total') row.total = E.num(el.value);
    else if (f === 'paid') row.paid = E.num(el.value);
    else if (f === 'count') row.count = Math.floor(E.num(el.value));
    var wasBad = row.errors.length > 0;
    recalcPasteRow(row);
    if (wasBad && !row.errors.length) row.include = true;
    render();
  });

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); ui.deferredPrompt = e;
  });

  /* ---------- الرسم ---------- */
  function mainHTML() {
    if (ui.view === 'customer') return customerHTML();
    if (ui.view === 'customers') return customersHTML();
    if (ui.view === 'merchant') return merchantHTML();
    if (ui.view === 'merchants') return merchantsHTML();
    if (ui.view === 'installments') return installmentsHTML();
    if (ui.view === 'alerts') return alertsHTML();
    if (ui.view === 'settings') return settingsHTML();
    if (ui.view === 'about') return aboutHTML();
    if (ui.view === 'paste') return pasteHTML();
    return homeHTML();
  }

  function render() {
    var y = window.scrollY;
    var titles = {
      home: [store.settings.shopName || APP_NAME, 'النهاردة ' + E.fmtDate(E.todayISO())],
      customers: ['العملاء', E.toAr(store.customers.length) + ' ' + E.plural(store.customers.length, 'عميل', 'عميل', 'عملاء', 'عميل')],
      merchants: ['التجار', 'كل تاجر اشترى بكام وفاضل له كام'],
      installments: ['الأقساط', 'كل الأقساط ومواعيدها'],
      alerts: ['تنبيهات', 'مواعيد التذكير بالأقساط'],
      settings: ['الإعدادات', 'النسخ الاحتياطي والتثبيت'],
      about: ['عن البرنامج', APP_NAME],
      paste: ['لصق سريع', 'الصق قايمة والبرنامج يفهمها'],
      customer: [(customerOf(ui.customerId) || {}).name || 'عميل', 'بيانات العميل وأقساطه'],
      merchant: [(E.merchantOf(store, ui.merchantId) || {}).name || 'تاجر', 'فواتير البضاعة والدفعات']
    };
    var t = titles[ui.view] || titles.home;
    var back = null;
    if (ui.view === 'customer') back = 'customers';
    if (ui.view === 'merchant') back = 'merchants';
    if (ui.view === 'about' || ui.view === 'paste') back = 'settings';

    appEl.innerHTML = '<div class="shell">' + headerHTML(t[0], t[1], back) + navHTML() +
      '<main class="main">' + mainHTML() + creditHTML() + '</main></div>' + fabHTML();
    window.scrollTo(0, y);

    var inp = byId('search');
    if (inp) {
      if (ui.focusSearch) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
        ui.focusSearch = false;
      }
      inp.addEventListener('input', function () {
        ui.search = inp.value;
        ui.focusSearch = true;
        render();
      });
    }
  }

  /* ---------- التشغيل ---------- */
  function boot() {
    appEl = byId('app'); modalEl = byId('modal-root'); toastEl = byId('toast');
    store = E.load();
    if (!store) {
      store = E.makeDemoStore(E.todayISO());
      E.save(store);
    }
    render();
    var ns = E.notificationSummary(store, E.todayISO());
    if (ns.overdueCount || ns.todayCount) {
      var parts = [];
      if (ns.overdueCount) parts.push(E.toAr(ns.overdueCount) + ' ' + E.plural(ns.overdueCount, 'قسط متأخر', 'قسط متأخر', 'أقساط متأخرة', 'قسط متأخر') + ' بـ ' + money(ns.overdueAmount));
      if (ns.todayCount) parts.push(E.toAr(ns.todayCount) + ' ' + E.plural(ns.todayCount, 'قسط مستحق النهاردة', 'قسطين مستحقين النهاردة', 'أقساط مستحقة النهاردة', 'قسط مستحق النهاردة') + ' بـ ' + money(ns.todayAmount));
      setTimeout(function () { toast('عندك ' + parts.join(' و '), 'err'); }, 600);
    }
    fireReminders();
    setInterval(fireReminders, 45000);
    setTimeout(function () { driveSyncOnOpen(true); }, 1200);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      fireReminders();
      driveSyncOnOpen(false);
    });
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () { });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
