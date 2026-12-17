/* محاسبة المحل — محرك الحسابات (منطق صافي بدون واجهة) */
(function (global) {
  'use strict';

  var STORE_KEY = 'mohasab_v1';
  var SCHEMA_VERSION = 2;
  var DEFAULT_CURRENCY = 'ج.م';
  var DEFAULT_REMINDER = '09:00';
  var PERIOD_LABEL = { monthly: 'كل شهر', biweekly: 'كل ١٥ يوم', weekly: 'كل أسبوع' };
  var PERIODS = ['monthly', 'biweekly', 'weekly'];
  var PAY_METHODS = ['cash', 'bank', 'wallet'];
  var PAY_METHOD_LABEL = { cash: 'نقدي', bank: 'تحويل بنكي', wallet: 'محفظة' };
  function payMethodLabel(m) { return PAY_METHOD_LABEL[m] || 'غير محدد'; }
  function normPayMethod(m) { return PAY_METHODS.indexOf(m) === -1 ? '' : m; }

  /* ---------- أرقام ---------- */
  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  function round2(x) {
    var n = Number(x);
    if (!isFinite(n)) return 0;
    return Math.round((n + (n >= 0 ? 1 : -1) * Number.EPSILON) * 100) / 100;
  }

  function toAr(s) {
    return String(s).replace(/[0-9]/g, function (d) { return AR[+d]; });
  }

  function toEn(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); })
      .replace(/٫/g, '.')
      .replace(/[,\s٬]/g, '');
  }

  function num(v, fallback) {
    var n = Number(toEn(v));
    return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }

  function fmtNum(n) {
    var v = round2(n || 0);
    var neg = v < 0;
    var a = Math.abs(v);
    var isInt = Math.abs(a - Math.round(a)) < 0.005;
    var s = isInt ? String(Math.round(a)) : a.toFixed(2);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + toAr(parts.join('.'));
  }

  function fmtMoney(n, cur) {
    return fmtNum(n) + ' ' + (cur || DEFAULT_CURRENCY);
  }

  /* ---------- تواريخ (كل التواريخ نص YYYY-MM-DD بالتوقيت المحلي) ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function isoOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayISO(base) { return isoOf(base ? new Date(base) : new Date()); }

  function parseISO(iso) {
    var p = String(iso || '').split('-');
    return new Date(Number(p[0]), Number(p[1] || 1) - 1, Number(p[2] || 1));
  }

  function isValidISO(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
    var d = parseISO(iso);
    return !isNaN(d.getTime()) && isoOf(d) === iso;
  }

  function addDaysISO(iso, days) {
    var t = parseISO(iso);
    t.setDate(t.getDate() + days);
    return isoOf(t);
  }

  function addMonthsISO(iso, months) {
    var t = parseISO(iso);
    var day = t.getDate();
    t.setDate(1);
    t.setMonth(t.getMonth() + months);
    var last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(day, last));
    return isoOf(t);
  }

  function dueDateFor(firstISO, index, period) {
    if (period === 'weekly') return addDaysISO(firstISO, 7 * index);
    if (period === 'biweekly') return addDaysISO(firstISO, 15 * index);
    return addMonthsISO(firstISO, index);
  }

  function daysBetween(fromISO, toISO) {
    return Math.round((parseISO(toISO) - parseISO(fromISO)) / 86400000);
  }

  var MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function fmtDate(iso) {
    if (!isValidISO(iso)) return '—';
    var d = parseISO(iso);
    return toAr(d.getDate()) + ' ' + MONTHS_AR[d.getMonth()] + ' ' + toAr(d.getFullYear());
  }

  function fmtDateShort(iso) {
    if (!isValidISO(iso)) return '—';
    var d = parseISO(iso);
    return toAr(pad(d.getDate())) + '/' + toAr(pad(d.getMonth() + 1)) + '/' + toAr(d.getFullYear());
  }

  function plural(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return few;
    return many;
  }

  function relDay(iso, today) {
    var d = daysBetween(today || todayISO(), iso);
    if (d === 0) return 'النهاردة';
    if (d === 1) return 'بكرة';
    if (d === 2) return 'بعد يومين';
    if (d > 2) return 'بعد ' + toAr(d) + ' ' + plural(d, 'يوم', 'يوم', 'أيام', 'يوم');
    var late = Math.abs(d);
    if (late === 1) return 'متأخر يوم';
    if (late === 2) return 'متأخر يومين';
    return 'متأخر ' + toAr(late) + ' ' + plural(late, 'يوم', 'يوم', 'أيام', 'يوم');
  }

  /* ---------- معرّفات ---------- */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------- جدول الأقساط ---------- */
  function buildSchedule(sale) {
    var count = Math.max(0, Math.floor(num(sale.count)));
    var total = round2(num(sale.total));
    var down = round2(num(sale.downPayment));
    var financed = round2(total - down);
    var rows = [];
    if (count === 0 || financed <= 0) return rows;
    var base = Math.floor((financed / count) * 100) / 100;
    var acc = 0;
    for (var i = 0; i < count; i++) {
      var amt = (i === count - 1) ? round2(financed - acc) : base;
      acc = round2(acc + amt);
      rows.push({
        no: i + 1,
        dueDate: dueDateFor(sale.firstDate, i, sale.period || 'monthly'),
        amount: amt
      });
    }
    return rows;
  }

  function sortPayments(payments) {
    return (payments || []).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      var ac = a.createdAt || '', bc = b.createdAt || '';
      if (ac !== bc) return ac < bc ? -1 : 1;
      return String(a.id) < String(b.id) ? -1 : 1;
    });
  }

  /* ---------- ملخص عملية بيع ---------- */
  function saleView(sale, payments, today) {
    var t = today || todayISO();
    var total = round2(num(sale.total));
    var down = round2(num(sale.downPayment));
    var financed = round2(total - down);
    var list = sortPayments(payments);
    var paidSum = 0;
    for (var i = 0; i < list.length; i++) paidSum = round2(paidSum + num(list[i].amount));
    var paidTotal = round2(down + paidSum);
    var remaining = round2(total - paidTotal);
    var pool = paidSum;

    var schedule = buildSchedule(sale).map(function (row) {
      var paid = pool >= row.amount ? row.amount : (pool > 0 ? round2(pool) : 0);
      pool = round2(pool - paid);
      var rem = round2(row.amount - paid);
      var daysLate = daysBetween(row.dueDate, t);
      var status;
      if (rem <= 0) status = 'paid';
      else if (daysLate > 0) status = 'overdue';
      else if (daysLate === 0) status = 'today';
      else if (-daysLate <= 7) status = 'soon';
      else status = 'upcoming';
      return {
        no: row.no,
        dueDate: row.dueDate,
        amount: row.amount,
        paid: paid,
        remaining: rem,
        status: status,
        daysLate: Math.max(0, daysLate),
        partial: paid > 0 && rem > 0
      };
    });

    var overdueAmount = 0, overdueCount = 0, dueSoonAmount = 0, dueSoonCount = 0, paidCount = 0, nextDue = null, lastPaid = null;
    for (var j = 0; j < schedule.length; j++) {
      var s = schedule[j];
      if (s.status === 'paid') paidCount++;
      if (s.status === 'overdue') { overdueAmount = round2(overdueAmount + s.remaining); overdueCount++; }
      if (s.status === 'today' || s.status === 'soon') { dueSoonAmount = round2(dueSoonAmount + s.remaining); dueSoonCount++; }
      if (s.remaining > 0 && !nextDue) nextDue = s;
      if (s.status === 'paid' && s.dueDate) lastPaid = s.dueDate;
    }

    return {
      id: sale.id,
      customerId: sale.customerId,
      item: sale.item || '',
      total: total,
      downPayment: down,
      count: Math.max(0, Math.floor(num(sale.count))),
      period: sale.period || 'monthly',
      firstDate: sale.firstDate,
      note: sale.note || '',
      createdAt: sale.createdAt,
      financed: financed,
      schedule: schedule,
      payments: list,
      paidSum: paidSum,
      paidTotal: paidTotal,
      remaining: remaining,
      overpaid: remaining < 0 ? round2(-remaining) : 0,
      paidCount: paidCount,
      totalCount: schedule.length,
      overdueAmount: overdueAmount,
      overdueCount: overdueCount,
      dueSoonAmount: dueSoonAmount,
      dueSoonCount: dueSoonCount,
      nextDue: nextDue,
      isDone: schedule.length > 0 && paidCount === schedule.length,
      isEmpty: schedule.length === 0,
      /* حساب بإجمالي صفر أو أقل: مش «مسدد»، ده محتاج مراجعة */
      needsReview: total <= 0
    };
  }

  /* المحصّل في يوم معين: الدفعات + المقدمات اللي اتسجلت في نفس اليوم */
  function dayCollections(store, today) {
    var t = today || todayISO();
    var out = { payments: 0, down: 0, total: 0, downCount: 0 };
    (store.payments || []).forEach(function (p) { if (p.date === t) out.payments = round2(out.payments + num(p.amount)); });
    (store.sales || []).forEach(function (s) {
      var d = round2(num(s.downPayment));
      if (!(d > 0)) return;
      if (String(s.createdAt || '').slice(0, 10) !== t) return;
      /* لو نفس المقدم اتسجل كمان كدفعة في نفس اليوم، مانحسبهوش مرتين */
      var dup = (store.payments || []).some(function (p) {
        return p.saleId === s.id && p.date === t && round2(num(p.amount)) === d;
      });
      if (dup) return;
      out.down = round2(out.down + d);
      out.downCount++;
    });
    out.total = round2(out.payments + out.down);
    return out;
  }

  function paymentsOf(store, saleId) {
    return (store.payments || []).filter(function (p) { return p.saleId === saleId; });
  }

  function customerView(store, customerId, today) {
    var t = today || todayISO();
    var customer = (store.customers || []).find(function (c) { return c.id === customerId; }) || null;
    var sales = (store.sales || []).filter(function (s) { return s.customerId === customerId; });
    var views = sales.map(function (s) { return saleView(s, paymentsOf(store, s.id), t); });
    var agg = { total: 0, paid: 0, remaining: 0, overdue: 0, overdueCount: 0, dueSoon: 0, dueSoonCount: 0, active: 0, done: 0, nextDue: null, oldestOverdue: null };
    views.forEach(function (v) {
      agg.total = round2(agg.total + v.total);
      agg.paid = round2(agg.paid + v.paidTotal);
      agg.remaining = round2(agg.remaining + v.remaining);
      agg.overdue = round2(agg.overdue + v.overdueAmount);
      agg.overdueCount += v.overdueCount;
      agg.dueSoon = round2(agg.dueSoon + v.dueSoonAmount);
      agg.dueSoonCount += v.dueSoonCount;
      if (v.isDone) agg.done++; else if (!v.isEmpty) agg.active++;
      if (v.nextDue && (!agg.nextDue || v.nextDue.dueDate < agg.nextDue.dueDate)) agg.nextDue = v.nextDue;
      v.schedule.forEach(function (r) {
        if (r.status === 'overdue' && (!agg.oldestOverdue || r.dueDate < agg.oldestOverdue)) agg.oldestOverdue = r.dueDate;
      });
    });
    return { customer: customer, sales: views, totals: agg };
  }

  function storeSummary(store, today) {
    var t = today || todayISO();
    var customers = store.customers || [];
    var views = (store.sales || []).map(function (s) { return saleView(s, paymentsOf(store, s.id), t); });
    var sum = {
      customers: customers.length,
      sales: views.length,
      totalSales: 0,
      collected: 0,
      remaining: 0,
      remainingPositive: 0,
      remainingPositiveAccounts: 0,
      overpaidTotal: 0,
      overpaidCustomers: 0,
      overpaidAccounts: 0,
      negAccounts: 0,
      negAccountsTotal: 0,
      negCustomers: 0,
      overdue: 0,
      overdueCount: 0,
      dueSoon: 0,
      dueSoonCount: 0,
      activeSales: 0,
      doneSales: 0,
      overdueCustomers: 0,
      paidThisMonth: 0
    };
    var overdueCust = {};
    var negCust = {};
    var monthPrefix = t.slice(0, 7);

    /* رصيد كل عميل بالصافي الأول: الحسابات اللي عند نفس العميل بتتقاصّ مع بعضها */
    var byCustomer = {};
    views.forEach(function (v) {
      byCustomer[v.customerId] = round2((byCustomer[v.customerId] || 0) + v.remaining);
    });

    views.forEach(function (v) {
      sum.totalSales = round2(sum.totalSales + v.total);
      sum.collected = round2(sum.collected + v.paidTotal);
      sum.remaining = round2(sum.remaining + v.remaining);
      if (v.remaining > 0) sum.remainingPositiveAccounts = round2(sum.remainingPositiveAccounts + v.remaining);
      sum.dueSoon = round2(sum.dueSoon + v.dueSoonAmount);
      sum.dueSoonCount += v.dueSoonCount;
      if (v.isDone) sum.doneSales++; else if (!v.isEmpty) sum.activeSales++;
      /* المتأخرات بتتحسب للعميل اللي لسه عليه رصيد بالصافي بس — اللي دفع زيادة مش متأخر */
      if (v.overdueCount > 0 && byCustomer[v.customerId] > 0) {
        sum.overdue = round2(sum.overdue + v.overdueAmount);
        sum.overdueCount += v.overdueCount;
        overdueCust[v.customerId] = true;
      }
      if (v.remaining < 0) {
        sum.overpaidAccounts++;
        sum.negAccounts++;
        sum.negAccountsTotal = round2(sum.negAccountsTotal - v.remaining);
        negCust[v.customerId] = true;
      }
      v.payments.forEach(function (p) { if (String(p.date).slice(0, 7) === monthPrefix) sum.paidThisMonth = round2(sum.paidThisMonth + num(p.amount)); });
      if (v.downPayment && String(v.createdAt || '').slice(0, 7) === monthPrefix) sum.paidThisMonth = round2(sum.paidThisMonth + v.downPayment);
    });
    sum.overdueCustomers = Object.keys(overdueCust).length;
    sum.negCustomers = Object.keys(negCust).length;

    Object.keys(byCustomer).forEach(function (cid) {
      var r = byCustomer[cid];
      if (r > 0) sum.remainingPositive = round2(sum.remainingPositive + r);
      else if (r < 0) { sum.overpaidTotal = round2(sum.overpaidTotal - r); sum.overpaidCustomers++; }
    });
    return { totals: sum, sales: views };
  }

  /* ---------- التجار (شراء البضاعة) ---------- */
  function merchantOf(store, merchantId) {
    return (store.merchants || []).filter(function (m) { return m.id === merchantId; })[0] || null;
  }

  function purchasesOf(store, merchantId) {
    return (store.purchases || []).filter(function (p) { return p.merchantId === merchantId; });
  }

  function merchantPaymentsOf(store, merchantId) {
    return (store.merchantPayments || []).filter(function (p) { return p.merchantId === merchantId; });
  }

  /* حساب التاجر: إجمالي المشتريات، المدفوع (مع الفواتير + الدفعات اللي بعدها)، والمتبقي */
  function merchantView(store, merchantId, today) {
    var t = today || todayISO();
    var merchant = merchantOf(store, merchantId);
    var purchases = purchasesOf(store, merchantId).map(function (p) {
      var v = {
        id: p.id, item: p.item || '', date: p.date, note: p.note || '',
        total: round2(p.total), paidNow: round2(p.paidNow),
        createdAt: p.createdAt || ''
      };
      v.remaining = round2(v.total - v.paidNow);
      return v;
    });
    var payments = merchantPaymentsOf(store, merchantId).map(function (p) {
      return { id: p.id, date: p.date, amount: round2(p.amount), note: p.note || '', method: p.method || '', createdAt: p.createdAt || '' };
    });

    var totals = { total: 0, paidNow: 0, paidLater: 0, paid: 0, remaining: 0, count: purchases.length, payments: payments.length };
    purchases.forEach(function (p) { totals.total = round2(totals.total + p.total); totals.paidNow = round2(totals.paidNow + p.paidNow); });
    payments.forEach(function (p) { totals.paidLater = round2(totals.paidLater + p.amount); });
    totals.paid = round2(totals.paidNow + totals.paidLater);
    totals.remaining = round2(totals.total - totals.paid);

    /* الحركة: الفواتير والدفعات بالترتيب الزمني، ومع كل سطر المتبقي بعده */
    var events = [];
    purchases.forEach(function (p) {
      events.push({ kind: 'purchase', id: p.id, date: p.date, at: p.createdAt || '', amount: p.total, paidNow: p.paidNow, label: p.item, note: p.note, seq: 0 });
      if (p.paidNow > 0) events.push({ kind: 'down', id: p.id, date: p.date, at: p.createdAt || '', amount: p.paidNow, label: p.item, seq: 1 });
    });
    payments.forEach(function (p) {
      events.push({ kind: 'payment', id: p.id, date: p.date, at: p.createdAt || '', amount: p.amount, label: p.note || '', method: p.method || '', seq: 2 });
    });
    events.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.at !== b.at) return a.at < b.at ? -1 : 1;
      return a.seq - b.seq;
    });
    var bal = 0;
    events.forEach(function (e) {
      bal = round2(bal + (e.kind === 'purchase' ? e.amount : -e.amount));
      e.balanceAfter = bal;
    });
    /* العرض: الأحدث الأول، وفي نفس اليوم الفاتورة قبل دفعة اليوم */
    var timeline = events.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.seq - b.seq;
    });

    return { merchant: merchant, purchases: purchases, payments: payments, timeline: timeline, totals: totals, today: t };
  }

  function merchantSummary(store) {
    var out = { count: 0, total: 0, paid: 0, remaining: 0, withBalance: 0, overpaid: 0, overpaidTotal: 0, purchases: 0, payments: 0 };
    (store.merchants || []).forEach(function (m) {
      var v = merchantView(store, m.id);
      out.count++;
      out.purchases += v.totals.count;
      out.payments += v.totals.payments;
      out.total = round2(out.total + v.totals.total);
      out.paid = round2(out.paid + v.totals.paid);
      out.remaining = round2(out.remaining + v.totals.remaining);
      if (v.totals.remaining > 0) out.withBalance++;
      if (v.totals.remaining < 0) { out.overpaid++; out.overpaidTotal = round2(out.overpaidTotal - v.totals.remaining); }
    });
    return out;
  }

  /* كل الأقساط في صف واحد للفرز والفلترة */
  function installmentRows(store, today) {
    var t = today || todayISO();
    var byId = {};
    (store.customers || []).forEach(function (c) { byId[c.id] = c; });
    var netOf = {};
    (store.sales || []).forEach(function (sale) {
      var v = saleView(sale, paymentsOf(store, sale.id), t);
      netOf[sale.customerId] = round2((netOf[sale.customerId] || 0) + v.remaining);
    });
    var rows = [];
    (store.sales || []).forEach(function (sale) {
      var v = saleView(sale, paymentsOf(store, sale.id), t);
      var c = byId[sale.customerId];
      v.schedule.forEach(function (row) {
        rows.push({
          saleId: sale.id,
          customerId: sale.customerId,
          customerName: c ? c.name : 'عميل محذوف',
          customerPhone: c ? c.phone : '',
          item: sale.item || '',
          no: row.no,
          count: v.totalCount,
          dueDate: row.dueDate,
          amount: row.amount,
          paid: row.paid,
          remaining: row.remaining,
          status: row.status,
          daysLate: row.daysLate,
          partial: row.partial,
          customerNet: netOf[sale.customerId] || 0
        });
      });
    });
    rows.sort(function (a, b) {
      if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      return a.customerName < b.customerName ? -1 : 1;
    });
    return rows;
  }

  /* ---------- تحقق ---------- */
  function validateSale(data) {
    var errors = [];
    var total = round2(num(data.total, NaN));
    var down = round2(num(data.downPayment, 0));
    var count = Math.floor(num(data.count, 0));
    if (!String(data.customerName || '').trim() && !data.customerId) errors.push('اختار العميل أو اكتب اسمه');
    if (!String(data.item || '').trim()) errors.push('اكتب البيان (اللي اتباع)');
    if (!isFinite(total) || total <= 0) errors.push('السعر الإجمالي لازم يكون أكبر من صفر');
    if (!isFinite(down) || down < 0) errors.push('المقدم مش صح');
    if (down > total) errors.push('المقدم أكبر من السعر الإجمالي');
    if (count < 0 || count > 120) errors.push('عدد الأقساط لازم يكون بين ٠ و ١٢٠');
    if (round2(total - down) > 0 && count < 1) errors.push('عدد الأقساط لازم يكون ١ على الأقل');
    if (!isValidISO(data.firstDate)) errors.push('تاريخ أول قسط مش صح');
    if (PERIODS.indexOf(data.period) === -1) errors.push('دورية القسط مش صح');
    return errors;
  }

  function validatePurchase(data) {
    var errors = [];
    var total = round2(num(data.total, NaN));
    var paidNow = round2(num(data.paidNow, 0));
    if (!String(data.merchantName || '').trim() && !data.merchantId) errors.push('اختار التاجر أو اكتب اسمه');
    if (!isFinite(total) || total <= 0) errors.push('إجمالي الفاتورة لازم يكون أكبر من صفر');
    if (!isFinite(paidNow) || paidNow < 0) errors.push('المدفوع الآن مش صح — لازم يكون صفر أو أكبر');
    if (isFinite(total) && isFinite(paidNow) && paidNow > total) errors.push('المدفوع الآن أكبر من إجمالي الفاتورة');
    if (!isValidISO(data.date)) errors.push('التاريخ مش صح');
    return errors;
  }

  function validateMerchantPayment(data, currency) {
    var errors = [];
    var amount = round2(num(data.amount, NaN));
    var remaining = round2(num(data.remaining, 0));
    if (!isFinite(amount) || amount <= 0) errors.push('اكتب مبلغ أكبر من صفر');
    else if (amount > remaining + 0.009) errors.push('المبلغ أكبر من المتبقي للتاجر (' + fmtMoney(remaining, currency || DEFAULT_CURRENCY) + ')');
    if (!isValidISO(data.date)) errors.push('التاريخ مش صح');
    return errors;
  }

  /* ---------- التخزين ---------- */
  function emptyStore() {
    return {
      version: SCHEMA_VERSION,
      currency: DEFAULT_CURRENCY,
      settings: {
        shopName: '', shopPhone: '', instapay: '',
        vodafone: '', lastBackup: null, demo: false, driveOn: false, driveState: 'off', driveLast: '', driveSeen: '', driveTag: '', driveTagKind: '', driveTagSeen: '', driveTagSeenKind: '', driveTagAt: '', driveErrorCode: '', driveErrorAt: '', driveCloud: null, driveCloudAt: '', driveDirty: false
      },
      customers: [],
      sales: [],
      payments: [],
      merchants: [],
      purchases: [],
      merchantPayments: []
    };
  }

  function normalizeStore(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    var out = emptyStore();
    out.version = SCHEMA_VERSION;
    out.currency = typeof s.currency === 'string' && s.currency.trim() ? s.currency.trim() : DEFAULT_CURRENCY;
    if (s.settings && typeof s.settings === 'object') {
      out.settings.shopName = typeof s.settings.shopName === 'string' ? s.settings.shopName : '';
      out.settings.shopPhone = typeof s.settings.shopPhone === 'string' ? s.settings.shopPhone : '';
      out.settings.instapay = typeof s.settings.instapay === 'string' ? s.settings.instapay : '';
      out.settings.vodafone = typeof s.settings.vodafone === 'string' ? s.settings.vodafone : '';
      out.settings.lastBackup = typeof s.settings.lastBackup === 'string' ? s.settings.lastBackup : null;
      out.settings.demo = !!s.settings.demo;
      out.settings.driveOn = !!s.settings.driveOn;
      out.settings.driveLast = typeof s.settings.driveLast === 'string' ? s.settings.driveLast : '';
      out.settings.driveState = (s.settings.driveState === 'active' || s.settings.driveState === 'decide') ? s.settings.driveState : 'off';
      out.settings.driveSeen = typeof s.settings.driveSeen === 'string' ? s.settings.driveSeen : '';
      out.settings.driveTag = typeof s.settings.driveTag === 'string' ? s.settings.driveTag : '';
      out.settings.driveTagSeen = typeof s.settings.driveTagSeen === 'string' ? s.settings.driveTagSeen : '';
      var fpKind = function (v) {
        return (v === 'version' || v === 'headRevisionId' || v === 'modifiedTime') ? v : '';
      };
      out.settings.driveTagKind = fpKind(s.settings.driveTagKind);
      // بصمة قديمة (etag من نسخة سابقة): بنسيب القيمة بس بنعلّم إنها مش قابلة للمقارنة
      if (out.settings.driveTag && !out.settings.driveTagKind) out.settings.driveTagKind = 'legacy';
      out.settings.driveTagSeenKind = fpKind(s.settings.driveTagSeenKind);
      out.settings.driveTagAt = typeof s.settings.driveTagAt === 'string' ? s.settings.driveTagAt : '';
      out.settings.driveErrorCode = typeof s.settings.driveErrorCode === 'string' ? s.settings.driveErrorCode : '';
      out.settings.driveErrorAt = typeof s.settings.driveErrorAt === 'string' ? s.settings.driveErrorAt : '';
      out.settings.driveCloud = (s.settings.driveCloud && typeof s.settings.driveCloud === 'object') ? { customers: Number(s.settings.driveCloud.customers) || 0, sales: Number(s.settings.driveCloud.sales) || 0, payments: Number(s.settings.driveCloud.payments) || 0 } : null;
      out.settings.driveCloudAt = typeof s.settings.driveCloudAt === 'string' ? s.settings.driveCloudAt : '';
      out.settings.driveDirty = !!s.settings.driveDirty;
    }
    out.customers = (Array.isArray(s.customers) ? s.customers : []).filter(function (c) { return c && c.id; }).map(function (c) {
      return {
        id: String(c.id), name: String(c.name || 'بدون اسم'), phone: String(c.phone || ''),
        address: String(c.address || ''), notes: String(c.notes || ''),
        reminderTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(c.reminderTime || '')) ? String(c.reminderTime) : DEFAULT_REMINDER,
        createdAt: String(c.createdAt || ''), imported: c.imported ? String(c.imported) : null
      };
    });
    var custIds = {};
    out.customers.forEach(function (c) { custIds[c.id] = true; });
    out.sales = (Array.isArray(s.sales) ? s.sales : []).filter(function (x) { return x && x.id && custIds[x.customerId]; }).map(function (x) {
      return {
        id: String(x.id),
        customerId: String(x.customerId),
        item: String(x.item || ''),
        total: round2(num(x.total)),
        downPayment: round2(num(x.downPayment)),
        count: Math.max(0, Math.floor(num(x.count))),
        period: PERIODS.indexOf(x.period) === -1 ? 'monthly' : x.period,
        firstDate: isValidISO(x.firstDate) ? x.firstDate : todayISO(),
        note: String(x.note || ''),
        createdAt: String(x.createdAt || ''),
        imported: x.imported ? String(x.imported) : null
      };
    });
    var saleIds = {};
    out.sales.forEach(function (x) { saleIds[x.id] = true; });
    out.payments = (Array.isArray(s.payments) ? s.payments : []).filter(function (p) { return p && p.id && saleIds[p.saleId]; }).map(function (p) {
      return {
        id: String(p.id),
        saleId: String(p.saleId),
        amount: round2(num(p.amount)),
        date: isValidISO(p.date) ? p.date : todayISO(),
        note: String(p.note || ''),
        method: normPayMethod(p.method),
        createdAt: String(p.createdAt || ''),
        imported: p.imported ? String(p.imported) : null
      };
    });

    /* التجار وشراء البضاعة: ملفات النسخ القديمة مفيهاش الحقول دي → بتبقى فاضية من غير أي خطأ */
    var merIds = {};
    out.merchants = (Array.isArray(s.merchants) ? s.merchants : []).filter(function (m) { return m && m.id; }).map(function (m) {
      var row = {
        id: String(m.id),
        name: String(m.name || 'بدون اسم'),
        phone: String(m.phone || ''),
        notes: String(m.notes || ''),
        createdAt: String(m.createdAt || '')
      };
      merIds[row.id] = true;
      return row;
    });
    out.purchases = (Array.isArray(s.purchases) ? s.purchases : []).filter(function (p) { return p && p.id && merIds[p.merchantId]; }).map(function (p) {
      return {
        id: String(p.id),
        merchantId: String(p.merchantId),
        item: String(p.item || ''),
        total: round2(num(p.total)),
        paidNow: round2(num(p.paidNow)),
        date: isValidISO(p.date) ? p.date : todayISO(),
        note: String(p.note || ''),
        createdAt: String(p.createdAt || '')
      };
    });
    out.merchantPayments = (Array.isArray(s.merchantPayments) ? s.merchantPayments : []).filter(function (p) { return p && p.id && merIds[p.merchantId]; }).map(function (p) {
      return {
        id: String(p.id),
        merchantId: String(p.merchantId),
        amount: round2(num(p.amount)),
        date: isValidISO(p.date) ? p.date : todayISO(),
        note: String(p.note || ''),
        method: normPayMethod(p.method),
        createdAt: String(p.createdAt || '')
      };
    });
    return out;
  }

  function load(storage) {
    var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return null;
    try {
      var raw = st.getItem(STORE_KEY);
      if (!raw) return null;
      return normalizeStore(JSON.parse(raw));
    } catch (e) { return null; }
  }

  function save(store, storage) {
    var st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return false;
    try { st.setItem(STORE_KEY, JSON.stringify(store)); return true; }
    catch (e) { return false; }
  }

  /* ---------- بيانات تجريبية ---------- */
  function makeDemoStore(today) {
    var t = today || todayISO();
    var store = emptyStore();
    store.settings.demo = true;
    store.settings.shopName = 'محل النور للملابس';
    var names = [
      ['أحمد مصطفى', '01012345678', 'فيصل — شارع الملك'],
      ['سارة إبراهيم', '01123456789', 'الدقي — شارع التحرير'],
      ['محمود عبد العال', '01234567890', 'الهرم — فيصل'],
      ['هدى فتحي', '01098765432', ''],
      ['كريم السيد', '01111222333', 'إمبابة'],
      ['نورا حسن', '01288776655', '']
    ];
    store.customers = names.map(function (n, i) {
      return { id: 'demo_c' + (i + 1), name: n[0], phone: n[1], address: n[2] || '', notes: '', reminderTime: ['09:00', '09:00', '10:30', '09:00', '11:00', '09:00'][i], createdAt: addDaysISO(t, -90 + i * 5) };
    });

    function mk(id, ci, item, total, down, count, period, firstOffset, payments) {
      var first = addDaysISO(t, firstOffset);
      var sale = {
        id: 'demo_s' + id, customerId: 'demo_c' + (ci + 1), item: item,
        total: total, downPayment: down, count: count, period: period,
        firstDate: first, note: '', createdAt: addDaysISO(t, firstOffset - 30)
      };
      store.sales.push(sale);
      (payments || []).forEach(function (p, k) {
        store.payments.push({
          id: 'demo_p' + id + '_' + k, saleId: sale.id, amount: p[0],
          date: addDaysISO(t, p[1]), note: p[2] || '', createdAt: addDaysISO(t, p[1]) + 'T10:0' + k + ':00.000Z'
        });
      });
      return sale;
    }

    // متأخر: قسطين فاتوا
    mk(1, 0, 'بدلة رجالي + قميصين', 2400, 400, 4, 'monthly', -60, [[500, -50], [500, -20]]);
    // منتظم: أقساط جاية
    mk(2, 1, 'فستانين وشنطة', 1500, 300, 6, 'monthly', -10, [[200, -5]]);
    // أسبوعي متأخر
    mk(3, 2, 'جاكيت شتوي', 900, 100, 4, 'weekly', -35, [[200, -28], [200, -14]]);
    // قريب من السداد
    mk(4, 3, 'طقم رياضي', 600, 100, 2, 'monthly', -30, [[250, -25]]);
    // مكتمل
    mk(5, 4, 'حزام ومحفظة', 450, 150, 2, 'monthly', -60, [[150, -55], [150, -25]]);
    // كل ١٥ يوم، لسه ما دفعش حاجة
    mk(6, 5, 'عباية صيفي + إيشارب', 1100, 200, 3, 'biweekly', -5, []);

    // التجار: شراء البضاعة والدفعات
    store.merchants = [
      { id: 'demo_m1', name: 'تاجر الجملة — الحسين', phone: '01033445566', notes: 'بدل رجالي', createdAt: addDaysISO(t, -85) },
      { id: 'demo_m2', name: 'مصنع نور للقمصان', phone: '01155667788', notes: '', createdAt: addDaysISO(t, -70) },
      { id: 'demo_m3', name: 'وردة للملابس الحريمي', phone: '', notes: '', createdAt: addDaysISO(t, -40) }
    ];
    store.purchases = [
      { id: 'demo_pu1', merchantId: 'demo_m1', item: '١٢ بدلة رجالي', total: 9600, paidNow: 4000, date: addDaysISO(t, -80), note: '', createdAt: addDaysISO(t, -80) + 'T10:00:00.000Z' },
      { id: 'demo_pu2', merchantId: 'demo_m2', item: '٣٠ قميص قطن', total: 4500, paidNow: 1500, date: addDaysISO(t, -60), note: '', createdAt: addDaysISO(t, -60) + 'T10:00:00.000Z' },
      { id: 'demo_pu3', merchantId: 'demo_m3', item: '٨ فساتين صيفي', total: 3200, paidNow: 0, date: addDaysISO(t, -30), note: '', createdAt: addDaysISO(t, -30) + 'T10:00:00.000Z' },
      { id: 'demo_pu4', merchantId: 'demo_m1', item: '١٠ جاكيتات شتوي', total: 5000, paidNow: 2000, date: addDaysISO(t, -12), note: '', createdAt: addDaysISO(t, -12) + 'T10:00:00.000Z' }
    ];
    store.merchantPayments = [
      { id: 'demo_mp1', merchantId: 'demo_m1', amount: 3000, date: addDaysISO(t, -45), note: 'تحويل إنستا باي', createdAt: addDaysISO(t, -45) + 'T12:00:00.000Z' },
      { id: 'demo_mp2', merchantId: 'demo_m2', amount: 1500, date: addDaysISO(t, -20), note: '', createdAt: addDaysISO(t, -20) + 'T12:00:00.000Z' }
    ];
    return store;
  }

  function parseAmount(v) {
    if (v == null) return { ok: false, empty: true };
    var s = String(v).trim();
    if (!s) return { ok: false, empty: true };
    s = s.replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); })
      .replace(/[^0-9.,\-]/g, '');
    if (!s || s === '-' || s === '.') return { ok: false, empty: false };
    if (s.indexOf(',') > -1 && s.indexOf('.') > -1) s = s.replace(/,/g, '');
    else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    else if (s.indexOf(',') > -1) s = s.replace(/,/g, '.');
    var n = Number(s);
    if (!isFinite(n)) return { ok: false, empty: false };
    return { ok: true, value: round2(n) };
  }

  var MONTH_WORDS = [
    ['يناير', 'jan', 'january'], ['فبراير', 'feb', 'february'], ['مارس', 'mar', 'march'],
    ['ابريل', 'أبريل', 'apr', 'april'], ['مايو', 'may'], ['يونيو', 'يونيه', 'jun', 'june'],
    ['يوليو', 'يوليه', 'jul', 'july'], ['اغسطس', 'أغسطس', 'aug', 'august'],
    ['سبتمبر', 'sep', 'september'], ['اكتوبر', 'أكتوبر', 'oct', 'october'],
    ['نوفمبر', 'nov', 'november'], ['ديسمبر', 'dec', 'december']
  ];

  function parseDateFlexible(v) {
    if (v == null) return { ok: false, empty: true };
    var s = String(v).trim();
    if (!s) return { ok: false, empty: true };
    s = arDigitsToEn(s).replace(/\s+/g, ' ').trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      var serial = Number(s);
      if (serial > 20000 && serial < 80000) {
        var d0 = new Date(Math.round((serial - 25569) * 86400000));
        var iso0 = d0.getUTCFullYear() + '-' + pad(d0.getUTCMonth() + 1) + '-' + pad(d0.getUTCDate());
        if (isValidISO(iso0)) return { ok: true, iso: iso0, serial: true };
      }
    }
    var head = s.split(' ')[0];
    var m = head.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/);
    var y, mo, d;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else {
      m = head.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]?(\d{2,4})?$/);
      if (m) {
        d = +m[1]; mo = +m[2]; y = m[3] ? +m[3] : new Date().getFullYear();
        if (y < 100) y += 2000;
        if (mo > 12 && d <= 12) { var tmp = d; d = mo; mo = tmp; }
      } else {
        var mm = s.match(/^(\d{1,2})\s+([^\s]+)\s+(\d{4})$/);
        if (mm) {
          var word = normHeader(mm[2]);
          var idx = -1;
          for (var i = 0; i < MONTH_WORDS.length; i++) {
            for (var k = 0; k < MONTH_WORDS[i].length; k++) { if (normHeader(MONTH_WORDS[i][k]) === word) { idx = i; break; } }
            if (idx > -1) break;
          }
          if (idx === -1) return { ok: false, empty: false };
          d = +mm[1]; mo = idx + 1; y = +mm[3];
        } else return { ok: false, empty: false };
      }
    }
    if (!(y > 1900 && y < 2200 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return { ok: false, empty: false };
    var iso = y + '-' + pad(mo) + '-' + pad(d);
    if (!isValidISO(iso)) return { ok: false, empty: false };
    return { ok: true, iso: iso };
  }

  /* ---------- اللصق السريع: فهم قائمة مكتوبة ---------- */

  var LABEL_PAID = /(?:دفعت|دفع|مدفوع|مقدم|عربون|paid|deposit)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/;
  var LABEL_REM = /(?:باقي|الباقي|باقى|متبقي|متبقى|المتبقي|remaining|balance)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/;
  var LABEL_TOTAL = /(?:[اإأآ]جمال[يى]|ال[اإأآ]جمال[يى]|سعر|ثمن|حساب|total|price)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/;
  var LABEL_COUNT_A = /(\d{1,3})\s*(?:قسط|اقساط|أقساط|اقساطا|installments?|شهر|شهور)/;
  var LABEL_COUNT_B = /(?:على|لمدة|مدة|علي|\*|×|x)\s*(\d{1,3})(?!\d)/;

  var NAME_NOISE = ['قسط', 'اقساط', 'أقساط', 'شهري', 'شهر', 'شهور', 'اسبوع', 'أسبوع', 'كل', 'لمدة', 'مدة', 'على', 'علي',
    'دفع', 'دفعة', 'دفعت', 'مدفوع', 'مقدم', 'عربون', 'باقي', 'الباقي', 'باقى', 'متبقي', 'متبقى', 'اجمالي', 'إجمالي',
    'الإجمالي', 'الاجمالي', 'إجمالى', 'اجمالى', 'سعر', 'ثمن', 'حساب', 'الحساب', 'قيمة', 'جنيه', 'ج.م', 'ج', 'م', 'egp', 'le', 'اسم', 'الاسم', 'عميل', 'العميل',
    'تليفون', 'التليفون', 'موبايل', 'رقم', 'ت', 'ه', 'سنة', 'سنه', 'من', 'الي', 'إلى', 'و'];

  function normHeader(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[\u064B-\u0652]/g, '')
      .replace(/[^\p{L}\p{N}]/gu, '');
  }

  function phoneKey(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (d.length > 10) d = d.slice(-10);
    return d;
  }

  function arDigitsToEn(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); });
  }

  function extractPhone(s) {
    var pats = [
      /(\+?20[\s\-]?\d{2}[\s\-]?\d{4}[\s\-]?\d{4})/,
      /(01[0125][\s\-]?\d{4}[\s\-]?\d{4})/,
      /(0\d{1,2}[\s\-]?\d{3,4}[\s\-]?\d{4})/,
      /(\+?\d{9,15})/
    ];
    for (var i = 0; i < pats.length; i++) {
      var m = s.match(pats[i]);
      if (m) {
        var digits = m[1].replace(/\D/g, '');
        if (digits.length >= 9) return { phone: m[1].replace(/[\s\-]/g, ''), rest: s.replace(m[1], ' ') };
      }
    }
    return { phone: '', rest: s };
  }

  function extractDate(s, today) {
    var re = /(\d{1,4}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?)/g, m;
    while ((m = re.exec(s))) {
      var d = parseDateFlexible(m[1]);
      if (d.ok) return { date: d.iso, rest: s.replace(m[1], ' ') };
    }
    return { date: '', rest: s };
  }

  function takeLabeled(re, s) {
    var m = s.match(re);
    if (!m) return { value: null, rest: s };
    var a = parseAmount(m[1]);
    return { value: a.ok ? a.value : null, rest: s.replace(m[0], ' ') };
  }

  function cleanName(s) {
    var words = String(s).replace(/[\-–—,;:|\/\\()\[\]{}"'«»؟?!.]+/g, ' ').split(/\s+/);
    var out = [];
    for (var i = 0; i < words.length; i++) {
      var w = words[i].trim();
      if (!w) continue;
      if (/^\d+([.,]\d+)?$/.test(w)) continue;
      if (NAME_NOISE.indexOf(w.toLowerCase()) > -1) continue;
      out.push(w);
    }
    return out.join(' ').trim();
  }

  function parsePasteLine(raw, today) {
    var t = today || todayISO();
    var s = arDigitsToEn(raw).replace(/\s+/g, ' ').trim();
    if (!s) return null;
    var row = {
      raw: String(raw), name: '', phone: '', total: null, paid: null, remaining: null,
      count: 0, nextDate: t, period: 'monthly', errors: [], warnings: [], include: true
    };

    var ph = extractPhone(s); s = ph.rest; row.phone = ph.phone;

    var dt = extractDate(s, t); s = dt.rest;
    if (dt.date) row.nextDate = dt.date;

    var lTotal = takeLabeled(LABEL_TOTAL, s); s = lTotal.rest; row.total = lTotal.value;
    var lPaid = takeLabeled(LABEL_PAID, s); s = lPaid.rest; row.paid = lPaid.value;
    var lRem = takeLabeled(LABEL_REM, s); s = lRem.rest; row.remaining = lRem.value;

    var cm = s.match(LABEL_COUNT_A) || s.match(LABEL_COUNT_B);
    if (cm) {
      var c = parseInt(cm[1], 10);
      if (c >= 1 && c <= 120) { row.count = c; s = s.replace(cm[0], ' '); }
    }

    if (/اسبوع|أسبوع|weekly|week/.test(s)) row.period = 'weekly';
    else if (/15|نص شهر|نصف شهر/.test(s) && !row.count) row.period = 'biweekly';

    // الأرقام المتبقية
    var nums = [];
    s.replace(/\d+(?:[.,]\d+)?/g, function (m) { var a = parseAmount(m); if (a.ok) nums.push(a.value); return m; });
    s = s.replace(/\d+(?:[.,]\d+)?/g, ' ');
    nums.sort(function (a, b) { return b - a; });

    if (row.total == null && nums.length) { row.total = nums.shift(); }
    if (row.paid == null && row.remaining == null && nums.length) {
      var cand = nums[0];
      if (row.count === 0 && cand <= 24 && row.total != null && row.total >= 100) { row.count = cand; nums.shift(); }
      else { row.paid = cand; nums.shift(); }
    } else if (row.paid == null && row.remaining != null && row.total != null) {
      row.paid = round2(row.total - row.remaining);
      if (row.paid < 0) row.paid = 0;
    }
    if (row.count === 0 && nums.length) {
      for (var ni = 0; ni < nums.length; ni++) {
        if (nums[ni] >= 1 && nums[ni] <= 60 && Math.abs(nums[ni] - Math.round(nums[ni])) < 0.001) { row.count = nums[ni]; break; }
      }
    }

    row.name = cleanName(s);

    if (!row.name) row.errors.push('مفيش اسم في السطر');
    if (row.total == null && row.remaining == null) row.errors.push('مفيش مبلغ');
    if (row.total != null && row.total <= 0) { row.errors.push('المبلغ غلط'); }
    if (row.total != null && row.paid != null && row.paid > row.total + 0.009) row.errors.push('المدفوع أكبر من الإجمالي');

    if (row.total == null && row.remaining != null) {
      row.total = round2((row.paid || 0) + row.remaining);
      row.warnings.push('الإجمالي محسوب من الباقي');
    }
    if (row.paid == null) row.paid = 0;
    if (row.remaining == null) row.remaining = round2((row.total || 0) - row.paid);
    if (row.remaining < 0) row.remaining = 0;
    if (row.count === 0 && row.remaining > 0) { row.count = 1; row.warnings.push('عملت قسط واحد بالباقي — عدّل العدد لو مش مظبوط'); }
    if (row.remaining <= 0) row.count = 0;
    if (row.count > 0 && row.remaining > 0 && row.count > 1) {
      var per = round2(row.remaining / row.count);
      if (per < 1) row.warnings.push('القسط أقل من جنيه — راجع العدد');
    }
    return row;
  }

  function parsePaste(text, today) {
    var t = today || todayISO();
    var lines = String(text || '').replace(/\r/g, '').split(/\n+/);
    var rows = [];
    lines.forEach(function (line) {
      if (!line.trim()) return;
      if (/^[-–—_=*.\s]+$/.test(line)) return;
      var row = parsePasteLine(line, t);
      if (row) rows.push(row);
    });
    return rows;
  }

  function applyPaste(store, rows, opts) {
    var o = opts || {};
    var today = o.today || todayISO();
    var batch = o.batch || ('paste_' + Date.now().toString(36));
    var res = { batch: batch, customers: 0, sales: 0, skipped: 0 };
    (rows || []).forEach(function (r) {
      if (!r.include || r.errors.length) { res.skipped++; return; }
      var name = String(r.name || '').trim();
      if (!name) { res.skipped++; return; }
      var pk = phoneKey(r.phone);
      var cust = null;
      for (var i = 0; i < store.customers.length; i++) {
        var c = store.customers[i];
        if (pk && phoneKey(c.phone) === pk) { cust = c; break; }
        if (!pk && normHeader(c.name) === normHeader(name)) { cust = c; break; }
      }
      if (!cust) {
        cust = { id: uid('c'), name: name, phone: String(r.phone || ''), address: '', notes: '', createdAt: today, imported: batch };
        store.customers.push(cust);
        res.customers++;
      }
      store.sales.push({
        id: uid('s'), customerId: cust.id, item: 'رصيد قديم',
        total: round2(r.total), downPayment: round2(r.paid), count: r.count,
        period: r.period || 'monthly', firstDate: r.nextDate || today,
        note: '', createdAt: today, imported: batch
      });
      res.sales++;
    });
    return res;
  }

  function importedSummary(store) {
    var batches = {};
    function slot(b) { batches[b] = batches[b] || { customers: 0, sales: 0 }; return batches[b]; }
    (store.customers || []).forEach(function (c) { if (c.imported) slot(c.imported).customers++; });
    (store.sales || []).forEach(function (s) { if (s.imported) slot(s.imported).sales++; });
    var ids = Object.keys(batches);
    var out = { batches: ids.length, customers: 0, sales: 0 };
    ids.forEach(function (b) { out.customers += batches[b].customers; out.sales += batches[b].sales; });
    return out;
  }

  function removeImported(store) {
    var custIds = {};
    (store.customers || []).forEach(function (c) { if (c.imported) custIds[c.id] = true; });
    var saleIds = {};
    (store.sales || []).forEach(function (s) { if (s.imported || custIds[s.customerId]) saleIds[s.id] = true; });
    var before = { customers: store.customers.length, sales: store.sales.length };
    store.customers = store.customers.filter(function (c) { return !custIds[c.id]; });
    store.sales = store.sales.filter(function (s) { return !saleIds[s.id]; });
    store.payments = (store.payments || []).filter(function (p) { return !saleIds[p.saleId]; });
    return { removedCustomers: before.customers - store.customers.length, removedSales: before.sales - store.sales.length };
  }

  /* ---------- كشف نص كود استلام البيانات (DAFTAR1) ---------- */
  function isCodeText(s) {
    var t = String(s == null ? '' : s);
    if (!t) return false;
    if (/DAFTAR\s*[01]\s*:/i.test(t)) return true;
    var flat = t.replace(/\s+/g, '');
    if (flat.length >= 40 && /^DAFTAR/i.test(flat)) return true;
    if (flat.length >= 120 && /^[A-Za-z0-9\-_+/=]+$/.test(flat)) return true;
    return false;
  }


  /* ---------- تصدير ---------- */
  function exportJSON(store) {
    var copy = JSON.parse(JSON.stringify(store));
    copy.exportedAt = new Date().toISOString();
    copy.app = 'محاسبة المحل';
    copy.version = SCHEMA_VERSION;
    return JSON.stringify(copy, null, 2);
  }

  function importJSON(text) {
    var parsed;
    try { parsed = JSON.parse(text); } catch (e) { return { ok: false, error: 'الملف مش مقروء (JSON غير سليم)' }; }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.customers) || !Array.isArray(parsed.sales)) {
      return { ok: false, error: 'الملف ده مش نسخة احتياطية من البرنامج' };
    }
    return { ok: true, store: normalizeStore(parsed) };
  }

  /* ---------- كود نقل البيانات ---------- */

  function bytesToB64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function toB64Url(s) { return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function fromB64Url(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return s; }

  async function encodeCode(store) {
    var payload = { app: 'daftar', v: SCHEMA_VERSION, at: new Date().toISOString(), data: store };
    var json = JSON.stringify(payload);
    var bytes = new TextEncoder().encode(json);
    if (typeof CompressionStream !== 'undefined' && typeof Blob !== 'undefined') {
      try {
        var cs = new CompressionStream('deflate-raw');
        var stream = new Blob([bytes]).stream().pipeThrough(cs);
        var buf = new Uint8Array(await new Response(stream).arrayBuffer());
        return 'DAFTAR1:' + toB64Url(bytesToB64(buf));
      } catch (e) { }
    }
    return 'DAFTAR0:' + toB64Url(bytesToB64(bytes));
  }

  async function decodeCode(text) {
    var raw = String(text || '').trim();
    if (!raw) return { ok: false, error: 'الصق الكود الأول' };
    var m = raw.match(/DAFTAR([01]):([A-Za-z0-9\-_+/=\s]+)/);
    if (!m) return { ok: false, error: 'الكود مش من دفتر المحل — المفروض يبدأ بـ DAFTAR1:' };
    var kind = m[1], body = m[2].replace(/\s+/g, '');
    try {
      var bytes = b64ToBytes(fromB64Url(body));
      var json;
      if (kind === '1') {
        if (typeof DecompressionStream === 'undefined') return { ok: false, error: 'المتصفح ده مش قادر يفك الكود — استخدم ملف النسخة' };
        var ds = new DecompressionStream('deflate-raw');
        var st = new Blob([bytes]).stream().pipeThrough(ds);
        json = await new Response(st).text();
      } else {
        json = new TextDecoder().decode(bytes);
      }
      var parsed = JSON.parse(json);
      var data = parsed && parsed.data ? parsed.data : parsed;
      if (!data || !Array.isArray(data.customers) || !Array.isArray(data.sales)) {
        return { ok: false, error: 'الكود ناقص أو تالف' };
      }
      var st2 = normalizeStore(data);
      return {
        ok: true, store: st2,
        meta: {
          customers: st2.customers.length, sales: st2.sales.length, payments: st2.payments.length,
          at: (parsed && parsed.at) || null, shopName: (st2.settings && st2.settings.shopName) || ''
        }
      };
    } catch (e) {
      return { ok: false, error: 'مش عارف أقرا الكود — اتأكد إنه متلزق كامل من غير نقص' };
    }
  }

  function mergeStore(base, incoming) {
    var out = normalizeStore(JSON.parse(JSON.stringify(base)));
    var res = { customers: 0, sales: 0, payments: 0, merchants: 0, purchases: 0, merchantPayments: 0, skipped: 0 };
    var byPhone = {}, byName = {};
    out.customers.forEach(function (c) {
      var pk = phoneKey(c.phone); if (pk) byPhone[pk] = c;
      var nk = normHeader(c.name); if (nk && !byName[nk]) byName[nk] = c;
    });
    var saleIdMap = {};
    (incoming.customers || []).forEach(function (c) {
      var pk = phoneKey(c.phone);
      var target = (pk && byPhone[pk]) || byName[normHeader(c.name)] || null;
      if (!target) {
        target = {
          id: c.id, name: c.name, phone: c.phone, address: c.address || '', notes: c.notes || '',
          reminderTime: c.reminderTime || DEFAULT_REMINDER, createdAt: c.createdAt || todayISO()
        };
        if (out.customers.some(function (x) { return x.id === target.id; })) target.id = uid('c');
        out.customers.push(target); res.customers++;
        if (pk) byPhone[pk] = target;
        var nk2 = normHeader(target.name); if (nk2 && !byName[nk2]) byName[nk2] = target;
      }
      (incoming.sales || []).filter(function (s) { return s.customerId === c.id; }).forEach(function (s) {
        var dup = out.sales.some(function (x) {
          return x.customerId === target.id && round2(x.total) === round2(s.total) &&
            round2(x.downPayment) === round2(s.downPayment) && x.firstDate === s.firstDate && x.count === s.count;
        });
        if (dup) { res.skipped++; saleIdMap[s.id] = null; return; }
        var sid = s.id;
        if (out.sales.some(function (x) { return x.id === sid; })) sid = uid('s');
        out.sales.push({
          id: sid, customerId: target.id, item: s.item, total: round2(s.total), downPayment: round2(s.downPayment),
          count: s.count, period: s.period, firstDate: s.firstDate, note: s.note || '', createdAt: s.createdAt || todayISO()
        });
        saleIdMap[s.id] = sid;
        res.sales++;
      });
    });
    (incoming.payments || []).forEach(function (p) {
      var sid = saleIdMap[p.saleId];
      if (!sid) return;
      var pid = p.id;
      if (out.payments.some(function (x) { return x.id === pid; })) pid = uid('p');
      out.payments.push({ id: pid, saleId: sid, amount: round2(p.amount), date: p.date, note: p.note || '', method: normPayMethod(p.method), createdAt: p.createdAt || '' });
      res.payments++;
    });

    /* التجار: نفس منطق العملاء — التطابق بالرقم أو الاسم، وتفادي التكرار */
    var merByPhone = {}, merByName = {};
    out.merchants.forEach(function (m) {
      var pk2 = phoneKey(m.phone); if (pk2) merByPhone[pk2] = m;
      var nk2 = normHeader(m.name); if (nk2 && !merByName[nk2]) merByName[nk2] = m;
    });
    (incoming.merchants || []).forEach(function (m) {
      var pk = phoneKey(m.phone);
      var target = (pk && merByPhone[pk]) || merByName[normHeader(m.name)] || null;
      if (!target) {
        target = { id: m.id, name: m.name, phone: m.phone || '', notes: m.notes || '', createdAt: m.createdAt || todayISO() };
        if (out.merchants.some(function (x) { return x.id === target.id; })) target.id = uid('m');
        out.merchants.push(target); res.merchants++;
        if (pk) merByPhone[pk] = target;
        var nk3 = normHeader(target.name); if (nk3 && !merByName[nk3]) merByName[nk3] = target;
      }
      (incoming.purchases || []).filter(function (p) { return p.merchantId === m.id; }).forEach(function (p) {
        var dup = out.purchases.some(function (x) {
          return x.merchantId === target.id && round2(x.total) === round2(p.total) &&
            round2(x.paidNow) === round2(p.paidNow) && x.date === p.date;
        });
        if (dup) return;
        var puid = p.id;
        if (out.purchases.some(function (x) { return x.id === puid; })) puid = uid('pu');
        out.purchases.push({
          id: puid, merchantId: target.id, item: p.item || '', total: round2(p.total), paidNow: round2(p.paidNow),
          date: p.date, note: p.note || '', createdAt: p.createdAt || ''
        });
        res.purchases++;
      });
      (incoming.merchantPayments || []).filter(function (p) { return p.merchantId === m.id; }).forEach(function (p) {
        var dup = out.merchantPayments.some(function (x) {
          return x.merchantId === target.id && round2(x.amount) === round2(p.amount) && x.date === p.date;
        });
        if (dup) return;
        var mpid = p.id;
        if (out.merchantPayments.some(function (x) { return x.id === mpid; })) mpid = uid('mp');
        out.merchantPayments.push({ id: mpid, merchantId: target.id, amount: round2(p.amount), date: p.date, note: p.note || '', method: normPayMethod(p.method), createdAt: p.createdAt || '' });
        res.merchantPayments++;
      });
    });
    return { store: out, added: res };
  }

  /* ---------- كشف حساب العميل ---------- */

  function waPhone(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    if (d.length === 11 && d.charAt(0) === '0') return '20' + d.slice(1);
    if (d.length === 10 && d.charAt(0) === '1') return '20' + d;
    return d;
  }

  function statementText(store, customerId, today) {
    var t = today || todayISO();
    var v = customerView(store, customerId, t);
    if (!v.customer) return '';
    var cur = store.currency || DEFAULT_CURRENCY;
    var shop = (store.settings && store.settings.shopName) || 'دفتر المحل';
    var L = [];
    L.push('*' + shop + '*');
    L.push('كشف حساب — ' + fmtDate(t));
    L.push('');
    L.push('العميل: ' + v.customer.name);
    if (v.customer.phone) L.push('التليفون: ' + v.customer.phone);
    L.push('');
    L.push('إجمالي الحساب: ' + fmtMoney(v.totals.total, cur));
    L.push('إجمالي المدفوع: ' + fmtMoney(v.totals.paid, cur));
    if (v.totals.remaining < 0) {
      L.push('الباقي: ' + fmtMoney(0, cur));
      L.push('الحساب محتاج مراجعة — الأرقام ناقصة في الدفتر');
    } else {
      L.push('الباقي: ' + fmtMoney(v.totals.remaining, cur));
    }
    if (v.totals.overdue > 0) L.push('منه متأخر: ' + fmtMoney(v.totals.overdue, cur));
    L.push('');
    v.sales.forEach(function (s) {
      if (v.sales.length > 1) {
        L.push('— ' + (s.item || 'حساب') + ' —');
        L.push('إجمالي: ' + fmtMoney(s.total, cur) + ' · مدفوع: ' + fmtMoney(s.paidTotal, cur) + ' · باقي: ' + fmtMoney(Math.max(0, s.remaining), cur));
      }
      s.schedule.forEach(function (r) {
        var tag;
        if (r.status === 'paid') tag = 'مدفوع';
        else if (r.status === 'overdue') tag = 'متأخر ' + toAr(r.daysLate) + ' يوم';
        else if (r.partial) tag = 'دفع ' + fmtMoney(r.paid, cur) + ' · باقي ' + fmtMoney(r.remaining, cur);
        else tag = 'جاي';
        L.push('• قسط ' + toAr(r.no) + ' من ' + toAr(r.totalCount || s.totalCount || s.schedule.length) + ' — ' + fmtDate(r.dueDate) + ' — ' + fmtMoney(r.amount, cur) + ' (' + tag + ')');
      });
      if (s.payments.length) {
        L.push('الدفعات:');
        s.payments.forEach(function (p) { L.push('• ' + fmtDate(p.date) + ' — ' + fmtMoney(p.amount, cur) + ' — ' + payMethodLabel(p.method)); });
      }
      L.push('');
    });
    var st0 = store.settings || {};
    var insta = String(st0.instapay || '').trim();
    var voda = String(st0.vodafone || '').trim();
    if (insta || voda) {
      L.push('طرق الدفع:');
      if (insta) L.push('• إنستا باي: ' + insta);
      if (voda) L.push('• فودافون كاش: ' + voda);
      L.push('');
    }
    var shopPhone = String(st0.shopPhone || '').trim();
    if (shopPhone) L.push('لو في أي استفسار كلمنا على ' + shopPhone);
    return L.join('\n');
  }

  /* ---------- كشف حساب التاجر ---------- */

  function merchantStatementText(store, merchantId, today) {
    var t = today || todayISO();
    var v = merchantView(store, merchantId, t);
    if (!v.merchant) return '';
    var cur = store.currency || DEFAULT_CURRENCY;
    var shop = (store.settings && store.settings.shopName) || 'دفتر المحل';
    var L = [];
    L.push('*' + shop + '*');
    L.push('كشف حساب تاجر — ' + fmtDate(t));
    L.push('');
    L.push('التاجر: ' + v.merchant.name);
    if (v.merchant.phone) L.push('التليفون: ' + v.merchant.phone);
    L.push('');
    L.push('إجمالي المشتريات: ' + fmtMoney(v.totals.total, cur));
    L.push('إجمالي المدفوع: ' + fmtMoney(v.totals.paid, cur));
    if (v.totals.remaining < 0) {
      L.push('المتبقي: ' + fmtMoney(0, cur));
      L.push('فيه مدفوع زيادة ' + fmtMoney(-v.totals.remaining, cur) + ' — الحساب محتاج مراجعة');
    } else {
      L.push('المتبقي للتاجر: ' + fmtMoney(v.totals.remaining, cur));
    }
    L.push('');
    if (v.purchases.length) {
      L.push('الفواتير:');
      v.purchases.slice().sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); }).forEach(function (p) {
        L.push('• ' + fmtDate(p.date) + ' — ' + (p.item || 'بضاعة') + ' — ' + fmtMoney(p.total, cur) +
          (p.paidNow > 0 ? ' (دفعت معاها ' + fmtMoney(p.paidNow, cur) + ')' : ''));
      });
      L.push('');
    }
    if (v.payments.length) {
      L.push('الدفعات:');
      v.payments.slice().sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); }).forEach(function (p) {
        L.push('• ' + fmtDate(p.date) + ' — ' + fmtMoney(p.amount, cur) + ' — ' + payMethodLabel(p.method) + (p.note ? ' — ' + p.note : ''));
      });
      L.push('');
    }
    return L.join('\n');
  }

  /* ---------- التنبيهات ---------- */

  function addMinutes(hhmm, mins) {
    var p = String(hhmm || DEFAULT_REMINDER).split(':');
    var total = (Number(p[0]) * 60 + Number(p[1]) + mins) % 1440;
    if (total < 0) total += 1440;
    return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
  }

  function fmtTime(hhmm) {
    var p = String(hhmm || DEFAULT_REMINDER).split(':');
    var h = Number(p[0]), m = Number(p[1]);
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return toAr(h12) + ':' + toAr(pad(m)) + ' ' + suffix;
  }

  /* جدول التنبيهات: متأخر / النهاردة / خلال ٧ أيام + توزيع المواعيد كل ١٠ دقايق */
  function reminderPlan(store, today) {
    var t = today || todayISO();
    var times = {};
    (store.customers || []).forEach(function (c) { times[c.id] = c.reminderTime || DEFAULT_REMINDER; });
    var rows = installmentRows(store, t).filter(function (r) {
      return r.remaining > 0 && (r.status === 'overdue' || r.status === 'today' || r.status === 'soon');
    });
    var groups = {};
    rows.forEach(function (r) {
      r.baseTime = times[r.customerId] || DEFAULT_REMINDER;
      var key = r.dueDate + '|' + r.baseTime;
      (groups[key] = groups[key] || []).push(r);
    });
    Object.keys(groups).forEach(function (k) {
      var list = groups[k].slice().sort(function (a, b) {
        if (a.customerName !== b.customerName) return a.customerName < b.customerName ? -1 : 1;
        return a.no - b.no;
      });
      list.forEach(function (r, i) { r.slotTime = addMinutes(r.baseTime, i * 10); r.slotIndex = i; });
    });
    return {
      rows: rows,
      overdue: rows.filter(function (r) { return r.status === 'overdue'; }),
      today: rows.filter(function (r) { return r.status === 'today'; }),
      soon: rows.filter(function (r) { return r.status === 'soon'; })
    };
  }

  function reminderKey(r, today) { return 'n_' + r.saleId + '_' + r.no + '_' + (today || todayISO()); }

  /* التنبيهات اللي وقتها جه النهاردة ولسه ما اتنبهتش */
  function dueReminders(store, nowHHMM, today, notified) {
    var plan = reminderPlan(store, today);
    var now = nowHHMM || '00:00';
    return plan.rows.filter(function (r) {
      if (r.status === 'soon' && r.dueDate !== (today || todayISO())) return false;
      if (r.status === 'soon') return false;
      if (r.slotTime > now) return false;
      return !(notified && notified[reminderKey(r, today)]);
    });
  }

  function notificationSummary(store, today) {
    var plan = reminderPlan(store, today);
    var overdueAmount = plan.overdue.reduce(function (a, r) { return a + r.remaining; }, 0);
    var todayAmount = plan.today.reduce(function (a, r) { return a + r.remaining; }, 0);
    return {
      overdueCount: plan.overdue.length,
      todayCount: plan.today.length,
      soonCount: plan.soon.length,
      overdueAmount: round2(overdueAmount),
      todayAmount: round2(todayAmount)
    };
  }

  /* ---------- واجهة المكتبة ---------- */
  var API = {
    STORE_KEY: STORE_KEY, SCHEMA_VERSION: SCHEMA_VERSION, PERIODS: PERIODS, PERIOD_LABEL: PERIOD_LABEL,
    PAY_METHODS: PAY_METHODS, PAY_METHOD_LABEL: PAY_METHOD_LABEL, payMethodLabel: payMethodLabel, normPayMethod: normPayMethod,
    round2: round2, toAr: toAr, toEn: toEn, num: num, fmtNum: fmtNum, fmtMoney: fmtMoney,
    todayISO: todayISO, parseISO: parseISO, isValidISO: isValidISO, addDaysISO: addDaysISO, addMonthsISO: addMonthsISO,
    dueDateFor: dueDateFor, daysBetween: daysBetween, fmtDate: fmtDate, fmtDateShort: fmtDateShort, relDay: relDay, plural: plural,
    uid: uid, buildSchedule: buildSchedule, saleView: saleView, customerView: customerView,
    storeSummary: storeSummary, installmentRows: installmentRows, validateSale: validateSale,
    dayCollections: dayCollections,
    merchantOf: merchantOf, purchasesOf: purchasesOf, merchantPaymentsOf: merchantPaymentsOf,
    merchantView: merchantView, merchantSummary: merchantSummary,
    validatePurchase: validatePurchase, validateMerchantPayment: validateMerchantPayment,
    merchantStatementText: merchantStatementText,
    emptyStore: emptyStore, normalizeStore: normalizeStore, load: load, save: save,
    makeDemoStore: makeDemoStore, exportJSON: exportJSON, importJSON: importJSON,
    parseAmount: parseAmount, parseDateFlexible: parseDateFlexible, parsePaste: parsePaste, parsePasteLine: parsePasteLine,
    applyPaste: applyPaste, importedSummary: importedSummary, removeImported: removeImported,
    isCodeText: isCodeText,
    waPhone: waPhone, statementText: statementText,
    encodeCode: encodeCode, decodeCode: decodeCode, mergeStore: mergeStore,
    DEFAULT_REMINDER: DEFAULT_REMINDER, addMinutes: addMinutes, fmtTime: fmtTime,
    reminderPlan: reminderPlan, reminderKey: reminderKey, dueReminders: dueReminders, notificationSummary: notificationSummary
  };

  global.Engine = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
