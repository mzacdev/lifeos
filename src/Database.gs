function setupDatabase() {
  try {
    assertAuthorized_();
    var result = withLock_(function () {
      return initializeDatabase_();
    });
    return ok_('Database is ready.', result);
  } catch (error) {
    return handleError_(error);
  }
}

function initializeDatabase_() {
  var spreadsheet = getOrCreateSpreadsheet_();
  var createdSheets = [];

  Object.keys(SHEETS).forEach(function (key) {
    var sheetName = SHEETS[key];
    var sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(sheetName);
      createdSheets.push(sheetName);
    }
    ensureHeaders_(sheet, SCHEMA[sheetName]);
  });

  removeDefaultSheet_(spreadsheet);
  upsertSetting_('schema_version', APP.SCHEMA_VERSION);
  upsertSetting_('timezone', APP.TIMEZONE);
  upsertSetting_('currency', APP.CURRENCY);
  upsertSetting_('initialized_at', getSetting_('initialized_at') || nowIso_());
  if (!getSetting_(SETTINGS_KEYS.GMAIL_DAILY_REMINDERS)) {
    upsertSetting_(SETTINGS_KEYS.GMAIL_DAILY_REMINDERS, 'false');
  }
  if (!getSetting_(SETTINGS_KEYS.GMAIL_WEEKLY_REPORT)) {
    upsertSetting_(SETTINGS_KEYS.GMAIL_WEEKLY_REPORT, 'false');
  }

  PropertiesService.getScriptProperties().setProperty(APP.PROP_SPREADSHEET_ID, spreadsheet.getId());

  return {
    spreadsheetId: spreadsheet.getId(),
    spreadsheetName: spreadsheet.getName(),
    createdSheets: createdSheets,
    schemaVersion: APP.SCHEMA_VERSION
  };
}

function getOrCreateSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var storedId = props.getProperty(APP.PROP_SPREADSHEET_ID);

  if (storedId) {
    try {
      return SpreadsheetApp.openById(storedId);
    } catch (error) {
      // Fall through and search by name. Never recreate if a matching file exists.
    }
  }

  var existing = findSpreadsheetByName_(APP.SPREADSHEET_NAME);
  if (existing) {
    props.setProperty(APP.PROP_SPREADSHEET_ID, existing.getId());
    return existing;
  }

  return SpreadsheetApp.create(APP.SPREADSHEET_NAME);
}

function findSpreadsheetByName_(name) {
  var files = DriveApp.getFilesByName(name);
  while (files.hasNext()) {
    var file = files.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) {
      return SpreadsheetApp.openById(file.getId());
    }
  }
  return null;
}

function getSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var storedId = props.getProperty(APP.PROP_SPREADSHEET_ID);
  if (storedId) {
    return SpreadsheetApp.openById(storedId);
  }

  var existing = findSpreadsheetByName_(APP.SPREADSHEET_NAME);
  if (!existing) {
    throw new Error('Database is not initialized. Run setup first.');
  }

  props.setProperty(APP.PROP_SPREADSHEET_ID, existing.getId());
  return existing;
}

function getSheet_(sheetName) {
  var sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) {
    throw new Error('Missing worksheet: ' + sheetName);
  }
  return sheet;
}

function ensureHeaders_(sheet, headers) {
  var lastColumn = Math.max(sheet.getLastColumn(), headers.length);
  var existing = [];
  if (sheet.getLastRow() > 0 && sheet.getLastColumn() > 0) {
    existing = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];
  }

  var hasHeader = existing.some(function (value) {
    return !isBlank_(value);
  });

  if (!hasHeader) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return;
  }

  headers.forEach(function (header, index) {
    if (isBlank_(existing[index])) {
      sheet.getRange(1, index + 1).setValue(header);
    }
  });
  sheet.setFrozenRows(1);
}

function removeDefaultSheet_(spreadsheet) {
  var sheets = spreadsheet.getSheets();
  if (sheets.length < 2) {
    return;
  }

  sheets.forEach(function (sheet) {
    var name = sheet.getName();
    var isDefault = name === 'Sheet1' || name === 'Untitled';
    var isEmpty = sheet.getLastRow() === 0;
    if (isDefault && isEmpty) {
      spreadsheet.deleteSheet(sheet);
    }
  });
}

function readSheetObjects_(sheetName) {
  var sheet = getSheet_(sheetName);
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    return [];
  }

  var headers = values[0].map(function (header) {
    return String(header).trim();
  });

  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var isEmpty = row.every(function (cell) {
      return isBlank_(cell);
    });
    if (isEmpty) {
      continue;
    }

    var record = { _row: i + 1 };
    headers.forEach(function (header, index) {
      if (!header) {
        return;
      }
      var cell = row[index];
      if (Object.prototype.toString.call(cell) === '[object Date]') {
        record[header] = formatDate_(cell);
      } else {
        record[header] = cell;
      }
    });
    rows.push(record);
  }
  return rows;
}

function appendRecord_(sheetName, record) {
  var headers = SCHEMA[sheetName];
  var sheet = getSheet_(sheetName);
  var row = headers.map(function (header) {
    return record[header] === undefined ? '' : record[header];
  });
  sheet.appendRow(row);
  return record;
}

function findRecordById_(sheetName, idField, idValue) {
  var rows = readSheetObjects_(sheetName);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][idField]) === String(idValue)) {
      return rows[i];
    }
  }
  return null;
}

function updateRecordById_(sheetName, idField, idValue, updates) {
  var record = findRecordById_(sheetName, idField, idValue);
  if (!record) {
    throw new Error('Record not found.');
  }

  var headers = SCHEMA[sheetName];
  var next = {};
  headers.forEach(function (header) {
    next[header] = updates[header] !== undefined ? updates[header] : record[header];
  });

  var row = headers.map(function (header) {
    return next[header] === undefined ? '' : next[header];
  });
  getSheet_(sheetName).getRange(record._row, 1, 1, headers.length).setValues([row]);
  next._row = record._row;
  return next;
}

function deleteRecordById_(sheetName, idField, idValue) {
  var record = findRecordById_(sheetName, idField, idValue);
  if (!record) {
    throw new Error('Record not found.');
  }
  getSheet_(sheetName).deleteRow(record._row);
  return true;
}

function getSetting_(key) {
  var rows = readSheetObjects_(SHEETS.SETTINGS);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].key) === String(key)) {
      return rows[i].value;
    }
  }
  return '';
}

function upsertSetting_(key, value) {
  var sheet = getSheet_(SHEETS.SETTINGS);
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(key)) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value]);
}

function withLock_(callback) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function getDatabaseStatus() {
  try {
    assertAuthorized_();
    var props = PropertiesService.getScriptProperties();
    var spreadsheetId = props.getProperty(APP.PROP_SPREADSHEET_ID) || '';
    var spreadsheet = null;

    if (spreadsheetId) {
      try {
        spreadsheet = SpreadsheetApp.openById(spreadsheetId);
      } catch (error) {
        spreadsheet = findSpreadsheetByName_(APP.SPREADSHEET_NAME);
      }
    } else {
      spreadsheet = findSpreadsheetByName_(APP.SPREADSHEET_NAME);
    }

    if (!spreadsheet) {
      return ok_('Database has not been initialized.', {
        initialized: false
      });
    }

    return ok_('Database found.', {
      initialized: true,
      spreadsheetId: spreadsheet.getId(),
      spreadsheetName: spreadsheet.getName(),
      schemaVersion: getSettingSafe_(spreadsheet, 'schema_version')
    });
  } catch (error) {
    return handleError_(error);
  }
}

function getSettingSafe_(spreadsheet, key) {
  var sheet = spreadsheet.getSheetByName(SHEETS.SETTINGS);
  if (!sheet || sheet.getLastRow() < 2) {
    return '';
  }
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][0]) === String(key)) {
      return values[i][1];
    }
  }
  return '';
}
