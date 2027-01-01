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

function ensureDatabaseReady_() {
  var cached = getCachedDatabaseReady_();
  if (cached) {
    return cached;
  }
  return withLock_(function () {
    return initializeDatabase_();
  });
}

function initializeDatabase_() {
  var cached = getCachedDatabaseReady_();
  if (cached) {
    return cached;
  }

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
  if (!getSetting_(SETTINGS_KEYS.DISPLAY_NAME)) {
    upsertSetting_(SETTINGS_KEYS.DISPLAY_NAME, displayNameFromEmail_(getIdentity_().email));
  }

  PropertiesService.getScriptProperties().setProperty(APP.PROP_SPREADSHEET_ID, spreadsheet.getId());

  var ready = {
    spreadsheetId: spreadsheet.getId(),
    spreadsheetName: spreadsheet.getName(),
    createdSheets: createdSheets,
    schemaVersion: APP.SCHEMA_VERSION
  };
  markDatabaseReady_(ready);
  return ready;
}

function getCachedDatabaseReady_() {
  try {
    var props = PropertiesService.getScriptProperties();
    var spreadsheetId = props.getProperty(APP.PROP_SPREADSHEET_ID);
    if (!spreadsheetId) {
      return null;
    }
    var cached = CacheService.getScriptCache().get('lifeos_db_ready_' + APP.SCHEMA_VERSION);
    if (cached !== spreadsheetId) {
      return null;
    }
    return {
      spreadsheetId: spreadsheetId,
      spreadsheetName: APP.SPREADSHEET_NAME,
      createdSheets: [],
      schemaVersion: APP.SCHEMA_VERSION
    };
  } catch (error) {
    return null;
  }
}

function markDatabaseReady_(ready) {
  try {
    CacheService.getScriptCache().put('lifeos_db_ready_' + APP.SCHEMA_VERSION, ready.spreadsheetId, 21600);
  } catch (error) {
    // Cache is an optimization only. Initialization still succeeded.
  }
  invalidateDataCache_();
}

var SKIP_DATA_CACHE_ = false;
var DATA_CACHE_TTL_ = 300;
var DATA_CACHE_MAX_CHARS_ = 90000;

function getCacheGeneration_() {
  try {
    var cache = CacheService.getScriptCache();
    var generation = cache.get('lifeos_cache_gen');
    if (generation) {
      return generation;
    }
    cache.put('lifeos_cache_gen', '1', 21600);
    return '1';
  } catch (error) {
    return '0';
  }
}

function invalidateDataCache_() {
  try {
    var cache = CacheService.getScriptCache();
    var next = String(Number(cache.get('lifeos_cache_gen') || '1') + 1);
    cache.put('lifeos_cache_gen', next, 21600);
  } catch (error) {
    // Writes still succeed if cache invalidation fails.
  }
}

function shouldSkipDataCache_(filters) {
  return Boolean(filters && isTruthy_(filters.forceRefresh));
}

function withDataCacheMode_(filters, callback) {
  var previous = SKIP_DATA_CACHE_;
  SKIP_DATA_CACHE_ = shouldSkipDataCache_(filters);
  try {
    return callback();
  } finally {
    SKIP_DATA_CACHE_ = previous;
  }
}

function dataCacheKey_(suffix) {
  return 'lifeos_' + APP.SCHEMA_VERSION + '_' + getCacheGeneration_() + '_' + suffix;
}

function getCachedJson_(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function putCachedJson_(key, value, ttl) {
  try {
    var raw = JSON.stringify(value);
    if (!raw || raw.length > DATA_CACHE_MAX_CHARS_) {
      return;
    }
    CacheService.getScriptCache().put(key, raw, ttl || DATA_CACHE_TTL_);
  } catch (error) {
    // Cache is an optimization only.
  }
}

function getOrCreateSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var storedId = props.getProperty(APP.PROP_SPREADSHEET_ID);

  if (storedId) {
    try {
      return rememberSpreadsheet_(SpreadsheetApp.openById(storedId));
    } catch (error) {
      // Fall through and search by name. Never recreate if a matching file exists.
    }
  }

  var existing = findSpreadsheetByName_(APP.SPREADSHEET_NAME);
  if (existing) {
    props.setProperty(APP.PROP_SPREADSHEET_ID, existing.getId());
    return rememberSpreadsheet_(existing);
  }

  return rememberSpreadsheet_(SpreadsheetApp.create(APP.SPREADSHEET_NAME));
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

var SPREADSHEET_CACHE_ = null;
var SPREADSHEET_CACHE_ID_ = '';

function rememberSpreadsheet_(spreadsheet) {
  SPREADSHEET_CACHE_ = spreadsheet;
  SPREADSHEET_CACHE_ID_ = spreadsheet.getId();
  return spreadsheet;
}

function getSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var storedId = props.getProperty(APP.PROP_SPREADSHEET_ID);
  if (storedId) {
    if (SPREADSHEET_CACHE_ && SPREADSHEET_CACHE_ID_ === storedId) {
      return SPREADSHEET_CACHE_;
    }
    return rememberSpreadsheet_(SpreadsheetApp.openById(storedId));
  }

  var existing = findSpreadsheetByName_(APP.SPREADSHEET_NAME);
  if (!existing) {
    throw new Error('Database is not initialized. Run setup first.');
  }

  props.setProperty(APP.PROP_SPREADSHEET_ID, existing.getId());
  return rememberSpreadsheet_(existing);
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
  var cacheKey = dataCacheKey_('sheet_' + sheetName);
  var skipCache = SKIP_DATA_CACHE_ || sheetName === SHEETS.AI_LOGS;
  if (!skipCache) {
    var cached = getCachedJson_(cacheKey);
    if (cached) {
      return cached;
    }
  }

  var sheet = getSheet_(sheetName);
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    if (!skipCache) {
      putCachedJson_(cacheKey, [], DATA_CACHE_TTL_);
    }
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
  if (!skipCache) {
    putCachedJson_(cacheKey, rows, DATA_CACHE_TTL_);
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
  invalidateDataCache_();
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
  invalidateDataCache_();
  next._row = record._row;
  return next;
}

function deleteRecordById_(sheetName, idField, idValue) {
  var record = findRecordById_(sheetName, idField, idValue);
  if (!record) {
    throw new Error('Record not found.');
  }
  getSheet_(sheetName).deleteRow(record._row);
  invalidateDataCache_();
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
      invalidateDataCache_();
      return;
    }
  }
  sheet.appendRow([key, value]);
  invalidateDataCache_();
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
