const SHEET_NAME = "DB_STORE";

function getStoreSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange("A1:C1").setValues([["key", "json_value", "updated_at"]]);
  }
  return sheet;
}

function readAllStore_() {
  const sheet = getStoreSheet_();
  const lastRow = sheet.getLastRow();
  const data = {};
  if (lastRow < 2) return data;
  const rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (let i = 0; i < rows.length; i++) {
    const key = String(rows[i][0] || "").trim();
    const raw = rows[i][1];
    if (!key) continue;
    try {
      data[key] = JSON.parse(raw);
    } catch (err) {
      data[key] = raw;
    }
  }
  return data;
}

function writeKeyStore_(key, value) {
  const sheet = getStoreSheet_();
  const lastRow = sheet.getLastRow();
  const nowIso = new Date().toISOString();
  const serialized = typeof value === "string" ? value : JSON.stringify(value);

  if (lastRow >= 2) {
    const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || "").trim() === key) {
        sheet.getRange(i + 2, 2, 1, 2).setValues([[serialized, nowIso]]);
        return;
      }
    }
  }
  sheet.appendRow([key, serialized, nowIso]);
}

function doGet(e) {
  const callback = (e && e.parameter && e.parameter.callback) ? String(e.parameter.callback) : "";
  const store = readAllStore_();
  const payload = JSON.stringify({
    ok: true,
    updatedAt: new Date().toISOString(),
    store: store
  });

  if (callback) {
    return ContentService
      .createTextOutput(`${callback}(${payload})`)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(payload)
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents ? JSON.parse(e.postData.contents) : {};
    const key = String(body.key || "").trim();
    if (!key) {
      return ContentService
        .createTextOutput(JSON.stringify({ ok: false, error: "Missing key" }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    writeKeyStore_(key, body.value);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, key: key, updatedAt: new Date().toISOString() }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
