// Paste into the feedback Google Sheet: Extensions > Apps Script.
// Deploy > New deployment > Web app, Execute as "Me", Who has access "Anyone".
// Put the resulting /exec URL in GOOGLE_SHEETS_WEBHOOK_URL.
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    var data = JSON.parse(e.postData.contents);
    var keys = ['timestamp', 'category', 'status', 'message', 'context', 'pageUrl', 'userEmail', 'userId', 'supabaseId'];
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Feedback') || ss.insertSheet('Feedback');
    if (sheet.getLastRow() === 0) sheet.appendRow(keys);
    // A leading quote stops user text such as "=IMPORTXML(...)" from running as a formula.
    sheet.appendRow(keys.map(function (k) {
      var v = String(data[k] || '');
      return /^[=+\-@]/.test(v) ? "'" + v : v;
    }));
    var lastRow = sheet.getLastRow();
    return json({ ok: true, row: lastRow, rowUrl: ss.getUrl() + '#gid=' + sheet.getSheetId() + '&range=A' + lastRow });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
