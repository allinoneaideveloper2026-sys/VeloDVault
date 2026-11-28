/* VV-VERSION 1.11 */
/* Turns the text read from a photo of a document into form values. Pure functions, no storage, nothing leaves the phone. */
(function (root) {
  var MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12, JANUARY: 1, FEBRUARY: 2, MARCH: 3, APRIL: 4, JUNE: 6, JULY: 7, AUGUST: 8, SEPTEMBER: 9, OCTOBER: 10, NOVEMBER: 11, DECEMBER: 12 };
  var PROVIDERS = [['ICICI LOMBARD', 'ICICI Lombard'], ['HDFC ERGO', 'HDFC ERGO'], ['ACKO', 'Acko'], ['BAJAJ ALLIANZ', 'Bajaj Allianz'], ['TATA AIG', 'Tata AIG'], ['NEW INDIA ASSURANCE', 'New India Assurance'], ['NEW INDIA', 'New India Assurance'], ['UNITED INDIA', 'United India Insurance'], ['NATIONAL INSURANCE', 'National Insurance'], ['ORIENTAL INSURANCE', 'Oriental Insurance'], ['RELIANCE GENERAL', 'Reliance General'], ['GO DIGIT', 'Digit'], ['DIGIT GENERAL', 'Digit'], ['DIGIT INSURANCE', 'Digit'], ['IFFCO TOKIO', 'IFFCO Tokio'], ['SBI GENERAL', 'SBI General'], ['ROYAL SUNDARAM', 'Royal Sundaram'], ['CHOLAMANDALAM', 'Cholamandalam MS'], ['ZURICH KOTAK', 'Zurich Kotak'], ['KOTAK', 'Kotak'], ['LIBERTY', 'Liberty General'], ['FUTURE GENERALI', 'Future Generali'], ['MAGMA', 'Magma HDI'], ['UNIVERSAL SOMPO', 'Universal Sompo'], ['SHRIRAM', 'Shriram General'], ['NAVI', 'Navi General']];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d, m, y) { d = +d; m = +m; y = +y; if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1990 && y <= 2100)) return null; var t = new Date(Date.UTC(y, m - 1, d)); if (t.getUTCDate() !== d) return null; return y + '-' + pad(m) + '-' + pad(d); }
  // Every date in the text with its position. Understands 12-06-2031, 12/06/2031, 12.06.2031, 12 Jun 2031, 12-JUN-2031.
  function allDates(text) {
    var out = [], re = /(?:^|[^0-9])(\d{1,2})\s*[\/\-.\s]\s*(\d{1,2}|[A-Za-z]{3,9})\s*[\/\-.,\s]\s*(\d{4})(?!\d)/g, m;
    while ((m = re.exec(text))) {
      var mo = /^\d+$/.test(m[2]) ? +m[2] : MON[m[2].toUpperCase()];
      var v = mo ? iso(m[1], mo, m[3]) : null;
      if (v) out.push({ iso: v, idx: m.index + m[0].indexOf(m[1]), end: re.lastIndex });
    }
    return out;
  }
  function dateAfter(text, labelRe, gap) {
    var ds = allDates(text), re = new RegExp(labelRe.source, 'gi'), m;
    while ((m = re.exec(text))) { var end = m.index + m[0].length; for (var i = 0; i < ds.length; i++) if (ds[i].idx >= end && ds[i].idx - end <= (gap || 70)) return ds[i].iso; }
    return null;
  }
  function allDatesAfter(text, labelRe, gap) {
    var ds = allDates(text), re = new RegExp(labelRe.source, 'gi'), m, out = [];
    while ((m = re.exec(text))) { var end = m.index + m[0].length; for (var i = 0; i < ds.length; i++) if (ds[i].idx >= end && ds[i].idx - end <= (gap || 70)) { out.push(ds[i].iso); break; } }
    return out;
  }
  function title(s) { return s.toLowerCase().replace(/\b([a-z])/g, function (c) { return c.toUpperCase(); }); }
  function upper(t) { return String(t || '').toUpperCase().replace(/[|]/g, ' '); }
  function money(text, labelRe) {
    var re = new RegExp(labelRe.source + '[^0-9\\n]{0,40}?(?:RS\\.?|\u20b9|INR)?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)', 'gi'), m, best = null;
    while ((m = re.exec(text))) { var v = parseFloat(m[1].replace(/,/g, '')); if (v > 0 && (best === null || v > best)) best = v; }
    return best === null ? null : String(Math.round(best));
  }
  function regNo(t) {
    var m = /(?:^|[^A-Z0-9])([A-Z]{2})[\s-]?(\d{1,2})[\s-]?([A-Z]{1,3})[\s-]?(\d{4})(?![0-9])/.exec(t);
    return m ? m[1] + m[2] + m[3] + m[4] : null;
  }
  function chassis(t) {
    var m = /CHASS?IS[^A-Z0-9\n]{0,12}(?:NO\.?|NUMBER)?[^A-Z0-9\n]{0,10}([A-Z0-9 ]{17,26})/.exec(t);
    if (m) { var c = m[1].replace(/ /g, '').slice(0, 17); if (/^[A-HJ-NPR-Z0-9]{17}$/.test(c)) return c; }
    var re = /(?:^|[^A-Z0-9])([A-HJ-NPR-Z0-9]{17})(?![A-Z0-9])/g, x;
    while ((x = re.exec(t))) { if ((x[1].match(/\d/g) || []).length >= 3 && (x[1].match(/[A-Z]/g) || []).length >= 3) return x[1]; }
    return null;
  }
  function engine(t) {
    var re = /ENGINE\s*(?:NO\.?|NUMBER)?[\s:.\-]*([A-Z0-9]{6,20})/g, m, bad = /^(CHASSIS|OWNER|FUEL|MAKER|MODEL|NUMBER|DATE|COLOUR|COLOR)/;
    while ((m = re.exec(t))) { if (/\d/.test(m[1]) && !bad.test(m[1])) return m[1]; }
    return null;
  }
  function personAfter(t, labelRe, skipBefore) {
    var re = new RegExp(labelRe.source, 'g'), m;
    while ((m = re.exec(t))) {
      if (skipBefore && skipBefore.test(t.slice(Math.max(0, m.index - 22), m.index))) continue;
      var rest = t.slice(m.index + m[0].length).replace(/^(\s*\/[A-Z\/ ]{0,24})?[\s:.\-]*/, '');
      var line = rest.split('\n')[0].replace(/[^A-Z .']/g, ' ').replace(/\s+/g, ' ').trim();
      line = line.replace(/\b(S\/O|D\/O|W\/O|SON|WIFE|DAUGHTER)\b.*$/, '').trim();
      if (line.length >= 3 && !/^(DATE|ADDRESS|NO|DOB|BLOOD|FATHER)/.test(line)) return title(line.slice(0, 40));
    }
    return null;
  }
  function fuel(t) {
    var m = /\b(PETROL|DIESEL|CNG|LPG|ELECTRIC|EV|HYBRID)\b/.exec(t); if (!m) return null;
    return { PETROL: 'Petrol', DIESEL: 'Diesel', CNG: 'CNG', LPG: 'LPG', ELECTRIC: 'Electric', EV: 'Electric', HYBRID: 'Hybrid' }[m[1]];
  }
  function vtypeGuess(t, fu) {
    if (fu === 'Electric') return 'Electric';
    if (/SCOOTER|MOPED/.test(t)) return 'Scooty';
    if (/MOTOR ?CYCLE|M[\-\/ ]?CYCLE|\bMCWG\b|TWO WHEELER|2WN|2WT/.test(t)) return 'Bike';
    if (/MOTOR ?CAR|\bLMV\b|LIGHT MOTOR|HATCH|SEDAN|\bSUV\b/.test(t)) return 'Car';
    if (/HEAVY|\bHGV\b|\bHMV\b|TRUCK|GOODS CARRIAGE|\bMGV\b/.test(t)) return 'Heavy vehicle';
    return null;
  }
  function makeModel(t, MD, vt) {
    if (!MD || !vt || !MD[vt]) return {};
    var flat = t.replace(/[^A-Z0-9]/g, ''), out = {}, makes = Object.keys(MD[vt]);
    for (var i = 0; i < makes.length; i++) {
      if (flat.indexOf(makes[i].toUpperCase().replace(/[^A-Z0-9]/g, '')) > -1) {
        out.make = makes[i];
        var models = MD[vt][makes[i]].slice().sort(function (a, b) { return b.length - a.length; });
        for (var j = 0; j < models.length; j++) if (flat.indexOf(models[j].toUpperCase().replace(/[^A-Z0-9]/g, '')) > -1) { out.model = models[j]; break; }
        break;
      }
    }
    return out;
  }
  function provider(t) { var flat = t.replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' '); for (var i = 0; i < PROVIDERS.length; i++) if (flat.indexOf(PROVIDERS[i][0]) > -1) return PROVIDERS[i][1]; return null; }
  function range(ds) { if (ds.length < 2) return {}; var s = ds.slice().sort(); return { first: s[0], last: s[s.length - 1] }; }
  function daysBetween(a, b) { return (Date.parse(b) - Date.parse(a)) / 864e5; }

  function extract(cat, raw, ctx) {
    ctx = ctx || {}; var t = upper(raw), f = {}, today = ctx.today || new Date().toISOString().slice(0, 10), ds = allDates(t).map(function (d) { return d.iso; }), r = range(ds);
    var reg = regNo(t);
    if (cat === 'vehicle') {
      if (reg) f.reg = reg;
      var ch = chassis(t); if (ch) f.chassis = ch;
      var en = engine(t); if (en) f.engine = en;
      var ow = personAfter(t, /(?:OWNER(?:'S)? NAME|NAME OF (?:THE )?OWNER|OWNER)/); if (ow) f.owner = ow;
      var fu = fuel(t); if (fu) f.fuel = fu;
      var rd = dateAfter(t, /(?:DATE OF REG[A-Z.]*|REGN?\.? DATE|REGISTRATION DATE|D\.?O\.?R\.?)/) || null;
      var ex = dateAfter(t, /(?:REGN?\.? VALIDITY|VALID (?:UPTO|UP TO|TILL|UNTIL)|VALIDITY|FITNESS(?: UPTO)?|REG(?:ISTRATION)? UPTO)/);
      if (!rd && !ex && r.first && r.first !== r.last) { rd = r.first; ex = r.last; }
      if (rd) f.regdate = rd; if (ex) f.expiry = ex;
      var vt = vtypeGuess(t, fu); if (vt) { f.vtype = vt; var mm = makeModel(t, ctx.MD, vt); if (mm.make) f.make = mm.make; if (mm.model) f.model = mm.model; }
    } else if (cat === 'dl') {
      var dl = /(?:^|[^A-Z0-9])([A-Z]{2})[\s-]?(\d{2})[\s-]?((?:19|20)\d{2})[\s-]?(\d{7})(?![0-9])/.exec(t); if (dl) f.dlno = dl[1] + dl[2] + dl[3] + dl[4];
      var nm = personAfter(t, /\bNAME\b/, /(?:FATHER|S\/O|S\/D\/W|SON OF|WIFE|HUSBAND|GUARDIAN)[^A-Z]{0,12}$/); if (nm) f.name = nm;
      var vs = allDatesAfter(t, /VALID(?:ITY)?(?: ?(?:TILL|UPTO|UP TO|UNTIL))?(?: ?\((?:NT|TR)\))?/); if (vs.length) f.expiry = vs.sort().pop(); else if (r.last) f.expiry = r.last;
      var cls = [], cre = /\b(MCWG|MCWOG|LMV-NT|LMV-TR|LMV|HMV|HGMV|HPMV|MGV|LGV|TRANS|FVG|ADPN)\b/g, cm; while ((cm = cre.exec(t))) if (cls.indexOf(cm[1]) < 0) cls.push(cm[1]); if (cls.length) f.classes = cls.join(' + ');
    } else if (cat === 'insurance' || cat === 'pa') {
      var pv = provider(t); if (pv) f.provider = pv;
      var pn = /POLICY\s*(?:NO\.?|NUMBER|#)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\/\-]{5,29})/.exec(t); if (pn) f.policy = pn[1];
      var st = dateAfter(t, /(?:\bFROM\b|INCEPTION|COMMENCEMENT|\bSTART\b|EFFECTIVE)/), en2 = dateAfter(t, /(?:\bTO\b|EXPIR[A-Z]*|VALID (?:UPTO|UP TO|TILL|UNTIL)|\bUNTIL\b|\bTILL\b|MIDNIGHT)/);
      if ((!st || !en2 || en2 <= st) && r.first && daysBetween(r.first, r.last) > 180) { st = r.first; en2 = r.last; }
      if (st) f.start = st; if (en2 && (!st || en2 > st)) f.expiry = en2;
      if (cat === 'insurance') { if (/THIRD[ -]?PARTY|LIABILITY ONLY|ACT ONLY/.test(t) && !/COMPREHENSIVE|PACKAGE|OWN[ -]?DAMAGE/.test(t)) f.ptype = '3rd Party only'; else if (/COMPREHENSIVE|PACKAGE POLICY|OWN[ -]?DAMAGE|ZERO DEP/.test(t)) f.ptype = 'Comprehensive'; }
      var pr = money(t, /(?:TOTAL|NET|GROSS)?\s*PREMIUM/); if (pr) f.premium = pr;
      if (reg) ctx.reg = reg;
    } else if (cat === 'puc') {
      var is = dateAfter(t, /(?:DATE OF TEST(?:ING)?|TESTED ON|TEST DATE|DATE OF ISSUE|ISSUED? ON|ISSUE DATE)/), ex2 = dateAfter(t, /(?:VALID (?:UPTO|UP TO|TILL|UNTIL|THROUGH)|VALIDITY|EXPIR[A-Z]*)/);
      if ((!is || !ex2) && r.first && r.first !== r.last) { is = is || r.first; ex2 = ex2 || r.last; }
      if (is) f.issue = is; if (ex2 && (!is || ex2 > is)) f.expiry = ex2;
    } else if (cat === 'expense') {
      var am = money(t, /(?:GRAND\s*TOTAL|TOTAL|NET\s*(?:PAYABLE|AMOUNT)|AMOUNT\s*(?:PAID|DUE)?|BILL AMOUNT)/); if (am) f.amount = am;
      if (ds.length) f.date = ds[0];
    }
    // Rules the forms enforce anyway: do not hand over values that would be refused.
    ['regdate', 'issue', 'date'].forEach(function (k) { if (f[k] && f[k] > today) delete f[k]; });
    var base = f.regdate || f.start || f.issue; if (f.expiry && base && f.expiry <= base) delete f.expiry;
    return { fields: f, vehReg: reg || null };
  }
  var api = { extract: extract, allDates: allDates, toIso: iso };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VVX = api;
})(typeof window !== 'undefined' ? window : this);
