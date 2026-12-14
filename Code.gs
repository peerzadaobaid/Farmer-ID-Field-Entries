/**
 * Farmer ID Status — Field Entry: Google Sheet back end.
 * Paste this whole file into Extensions > Apps Script of a blank Google Sheet,
 * change ADMIN_PIN below, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone). Copy the /exec URL into config.js.
 */
const ADMIN_PIN = '1234';            // <-- change this: needed only to hide / show villages

const ENTRIES = 'Entries', CONFIG = 'Config';
const HEAD = ['PM Kisan Reg. No.', 'Status', 'Farmer ID', 'Reason for non-generation', 'Entered by',
              'Updated at', 'Village', 'Village code', 'Tehsil', 'Farmer name'];

function sheet_(name, head) {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    if (head) {
      s.appendRow(head);
      s.setFrozenRows(1);
      s.getRange(1, 1, 1, head.length).setFontWeight('bold');
      s.getRange('A:C').setNumberFormat('@');   // keep Reg. No. and Farmer ID as text
    }
  }
  return s;
}
function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function hidden_() {
  const v = sheet_(CONFIG, ['Key', 'Value']).getDataRange().getValues();
  for (const r of v) if (r[0] === 'hidden') { try { return JSON.parse(r[1]); } catch (e) {} }
  return [];
}

function doGet(e) {
  try {
    const s = sheet_(ENTRIES, HEAD);
    const v = s.getDataRange().getValues(); v.shift();
    const entries = v.filter(r => r[0] && r[1]).map(r => [String(r[0]), String(r[1]), String(r[2] || ''),
      String(r[3] || ''), String(r[4] || ''), r[5] ? new Date(r[5]).toISOString() : '']);
    return out_({ ok: true, entries: entries, hidden: hidden_() });
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === 'save') {
      const reg = String(d.reg || '').trim();
      if (!/^[A-Z]{2}\d{6,}$/i.test(reg)) return out_({ ok: false, error: 'Bad registration number' });
      const st = d.s === 'G' ? 'Generated' : d.s === 'N' ? 'Not generated' : '';
      const reason = String(d.reason || '').trim().slice(0, 500);
      if (st === 'Not generated' && reason.length < 3) return out_({ ok: false, error: 'Reason is required' });
      const fid = String(d.fid || '').replace(/\D/g, '').slice(0, 20);
      const row = [reg, st, fid, st === 'Not generated' ? reason : '', String(d.by || '').slice(0, 80), new Date(),
                   String(d.village || '').slice(0, 80), String(d.vcode || '').slice(0, 20), String(d.tehsil || '').slice(0, 60),
                   String(d.name || '').slice(0, 120)];
      const s = sheet_(ENTRIES, HEAD);
      const n = s.getLastRow();
      const regs = n > 1 ? s.getRange(2, 1, n - 1, 1).getValues().map(r => String(r[0])) : [];
      const i = regs.indexOf(reg);
      if (i >= 0) s.getRange(i + 2, 1, 1, row.length).setValues([row]);
      else s.appendRow(row);
      return out_({ ok: true });
    }
    if (d.action === 'config') {
      if (String(d.pin) !== ADMIN_PIN) return out_({ ok: false, error: 'Wrong admin PIN' });
      const keys = (d.hidden || []).map(String).slice(0, 2000);
      const c = sheet_(CONFIG, ['Key', 'Value']);
      const v = c.getDataRange().getValues();
      let at = -1; v.forEach((r, k) => { if (r[0] === 'hidden') at = k; });
      if (at >= 0) c.getRange(at + 1, 2).setValue(JSON.stringify(keys));
      else c.appendRow(['hidden', JSON.stringify(keys)]);
      return out_({ ok: true });
    }
    return out_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
