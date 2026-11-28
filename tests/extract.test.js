// VV-VERSION 1.11
// Tests the document reader's field extraction with made-up sample text (no real people or numbers).
const X = require('../www/extract.js');
let passed = 0, failed = 0;
const t = (n, f) => { try { f(); passed++; console.log('  ok  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a)); };
const MD = { Bike: { Hero: ['Splendor Plus', 'Glamour'], Honda: ['Shine', 'Unicorn'], Yamaha: ['FZ-S', 'R15'] }, Scooty: { Honda: ['Activa 6G', 'Dio'], Yamaha: ['Fascino 125', 'RayZR'], TVS: ['Jupiter'] }, Car: { Tata: ['Tiago', 'Nexon'], 'Maruti Suzuki': ['Swift', 'Baleno'] }, Electric: { Ather: ['450X'] }, 'Heavy vehicle': {} };
const ctx = { MD, today: '2026-11-20' };

const RC_SCOOTER = `CERTIFICATE OF REGISTRATION
Regn. No. KA 01 AB 1234
Date of Regn. 12-06-2016
Regn. Validity 11-06-2031
Chassis No. ME1AB12C3D4567890
Engine No. E3R5E0151234
Owner Name RAVI KUMAR
Maker's Name YAMAHA INDIA MOTOR PVT LTD
Model FASCINO 125 FI
Fuel Petrol
Vehicle Class M-Cycle/Scooter(2WN)`;
const RC_MESSY = `registration certificate
REGN NO : ka-25-hg-1904 
OWNER'S NAME
ASHA DEVI
DATE OF REGISTRATION: 06 Jun 2022
FITNESS UPTO: 05-JUN-2037
CHASSIS NO ME4 JC85 DENG0 38545
ENGINE NO: JC85E1234567
FUEL: PETROL
CLASS: MOTOR CYCLE
MAKER HONDA MOTORCYCLE   MODEL SHINE`;
const DL = `KARNATAKA STATE MOTOR DRIVING LICENCE
DL No. KA25 20160002136
Name: ARUN KUMAR
S/O MOHAN KUMAR
Date of Issue 16-02-2016
Valid Till (NT) 15-02-2036
Valid Till (TR) 15-02-2022
Cov: MCWG LMV`;
const INS = `Acko General Insurance Limited
Motor Insurance Policy Schedule
Policy No: P0123456789/2026
Period of Insurance: From 06/02/2026 to 05/02/2027
Registration No: KA01AB1234
Policy Type: Comprehensive Package
Own Damage Premium Rs. 5,100.00
Total Premium Payable: Rs. 7,850.00`;
const INS_TP = `NEW INDIA ASSURANCE CO. LTD.
Policy Number 31010031250100001234
Liability Only Policy (Act Only)
Policy start date 01.03.2026 expiry date 28.02.2027
Total premium INR 2,094`;
const PUC = `POLLUTION UNDER CONTROL CERTIFICATE
Vehicle No: KA 01 AB 1234
Date of Testing: 01-10-2026
Valid Upto: 30-09-2027
CO 0.12 %`;
const BILL = `SRI GANESH AUTO SERVICE
Date: 10/10/2026
Oil change  450
Labour  300
Sub Total 750
Grand Total: Rs 1,850.00`;

t('RC (scooter): number, dates, chassis, engine, owner, fuel, type, make and model', () => {
  const f = X.extract('vehicle', RC_SCOOTER, ctx).fields;
  eq(f, { reg: 'KA01AB1234', chassis: 'ME1AB12C3D4567890', engine: 'E3R5E0151234', owner: 'Ravi Kumar', fuel: 'Petrol', regdate: '2016-06-12', expiry: '2031-06-11', vtype: 'Scooty', make: 'Yamaha', model: 'Fascino 125' });
});
t('RC with messy layout: lower case, value on next line, spaced chassis, word dates', () => {
  const f = X.extract('vehicle', RC_MESSY, ctx).fields;
  eq(f.reg, 'KA25HG1904'); eq(f.owner, 'Asha Devi'); eq(f.regdate, '2022-06-06'); eq(f.expiry, '2037-06-05'); eq(f.chassis, 'ME4JC85DENG038545'); eq(f.engine, 'JC85E1234567'); eq(f.fuel, 'Petrol'); eq(f.vtype, 'Bike'); eq(f.make, 'Honda'); eq(f.model, 'Shine');
});
t('licence: number, holder (not the father), latest validity, classes', () => {
  const f = X.extract('dl', DL, ctx).fields;
  eq(f.dlno, 'KA2520160002136'); eq(f.name, 'Arun Kumar'); eq(f.expiry, '2036-02-15'); eq(f.classes, 'MCWG + LMV');
});
t('comprehensive insurance: provider, policy, period, type, total premium (not own-damage part)', () => {
  const r = X.extract('insurance', INS, ctx), f = r.fields;
  eq(f, { provider: 'Acko', policy: 'P0123456789/2026', start: '2026-02-06', expiry: '2027-02-05', ptype: 'Comprehensive', premium: '7850' }); eq(r.vehReg, 'KA01AB1234');
});
t('third-party policy is recognised as 3rd Party only', () => { const f = X.extract('insurance', INS_TP, ctx).fields; eq(f.ptype, '3rd Party only'); eq(f.provider, 'New India Assurance'); eq(f.premium, '2094'); eq(f.start, '2026-03-01'); eq(f.expiry, '2027-02-28'); });
t('PUC: test date, validity and the vehicle number to match', () => { const r = X.extract('puc', PUC, ctx); eq(r.fields, { issue: '2026-10-01', expiry: '2027-09-30' }); eq(r.vehReg, 'KA01AB1234'); });
t('receipt: grand total and date', () => { eq(X.extract('expense', BILL, ctx).fields, { amount: '1850', date: '2026-10-10' }); });
t('never invents values: unrelated text gives nothing', () => { for (const c of ['vehicle', 'dl', 'insurance', 'puc', 'expense']) eq(X.extract(c, 'Hello this is a shopping list: milk, bread, eggs', ctx).fields, {}, c); });
t('blank or damaged input is safe', () => { for (const v of ['', null, undefined, '\n\n', '%%%%']) eq(X.extract('vehicle', v, ctx).fields, {}); });
t('future registration dates and impossible dates are dropped', () => { const f = X.extract('vehicle', 'Date of Regn. 12-06-2031\nRegn. Validity 11-06-2046\nRegn No KA01AB1234', ctx).fields; eq(f.regdate, undefined); eq(f.reg, 'KA01AB1234'); eq(X.toIso(31, 2, 2026), null); eq(X.toIso(29, 2, 2024), '2024-02-29'); });
t('an expiry before the start is dropped, not passed to the form', () => { eq(X.extract('puc', 'Date of Testing 01-10-2026\nValid Upto 01-09-2026', ctx).fields.expiry, undefined); });
t('uncertain vehicle type: no make guessed (never picks a wrong brand)', () => { const f = X.extract('vehicle', 'Regn No KA01AB1234\nMaker HONDA\nModel ZZZ', ctx).fields; eq(f.vtype, undefined); eq(f.make, undefined); });
t('electric vehicle goes to Electric when the fuel says so', () => { const f = X.extract('vehicle', 'Fuel: ELECTRIC\nMaker ATHER ENERGY\nModel 450X\nRegn No KA01AB1234', ctx).fields; eq(f.vtype, 'Electric'); eq(f.make, 'Ather'); eq(f.model, '450X'); });
t('text is read as text only: markup in the photo cannot become code', () => { const f = X.extract('vehicle', 'Owner Name <IMG SRC=X ONERROR=ALERT(1)>\nRegn No KA01AB1234', ctx).fields; if (f.owner && /[<>=]/.test(f.owner)) throw new Error('markup passed through: ' + f.owner); });
console.log('\n' + passed + ' checks passed' + (failed ? ', ' + failed + ' failed' : '')); process.exit(failed ? 1 : 0);
