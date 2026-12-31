function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function ok_(message, data) {
  return {
    success: true,
    message: message || 'OK',
    data: data === undefined ? {} : data
  };
}

function fail_(message) {
  return {
    success: false,
    message: message || 'Something went wrong.',
    data: {}
  };
}

function handleError_(error) {
  var message = 'Something went wrong.';
  if (error && error.message) {
    message = String(error.message);
  }
  return fail_(message);
}

function nowIso_() {
  return Utilities.formatDate(new Date(), APP.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss");
}

function today_() {
  return Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyy-MM-dd');
}

function monthKey_(dateValue) {
  var date = parseDate_(dateValue) || new Date();
  return Utilities.formatDate(date, APP.TIMEZONE, 'yyyy-MM');
}

function parseDate_(value) {
  if (!value) {
    return null;
  }
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return value;
  }
  var text = String(value).trim();
  if (!text) {
    return null;
  }
  var parsed = new Date(text);
  if (!isNaN(parsed.getTime())) {
    return parsed;
  }
  return null;
}

function formatDate_(value) {
  var date = parseDate_(value);
  if (!date) {
    return '';
  }
  return Utilities.formatDate(date, APP.TIMEZONE, 'yyyy-MM-dd');
}

function newId_(prefix) {
  return String(prefix || 'id') + '_' + Utilities.getUuid();
}

function toNumber_(value) {
  var number = Number(value);
  return isNaN(number) ? 0 : number;
}

function isBlank_(value) {
  return value === null || value === undefined || String(value).trim() === '';
}

function sanitizeText_(value, maxLength) {
  var text = String(value === null || value === undefined ? '' : value).trim();
  if (maxLength && text.length > maxLength) {
    return text.substring(0, maxLength);
  }
  return text;
}

function isTruthy_(value) {
  if (value === true || value === 1) {
    return true;
  }
  var text = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  return text === 'true' || text === '1' || text === 'yes';
}

function isIsoDate_(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
}

function normalizeIsoDate_(value) {
  var text = sanitizeText_(value, 20);
  if (isIsoDate_(text)) {
    return text;
  }
  return formatDate_(value);
}

function parseIsoDate_(value) {
  var iso = normalizeIsoDate_(value);
  if (!iso) {
    return null;
  }
  return Utilities.parseDate(iso, APP.TIMEZONE, 'yyyy-MM-dd');
}

function shiftDate_(isoDate, days) {
  var date = parseIsoDate_(isoDate);
  if (!date) {
    return '';
  }
  date.setDate(date.getDate() + Number(days || 0));
  return Utilities.formatDate(date, APP.TIMEZONE, 'yyyy-MM-dd');
}

function startOfWeek_(isoDate) {
  var date = parseIsoDate_(isoDate || today_());
  var weekday = Number(Utilities.formatDate(date, APP.TIMEZONE, 'u'));
  return shiftDate_(Utilities.formatDate(date, APP.TIMEZONE, 'yyyy-MM-dd'), 1 - weekday);
}

function monthDates_(monthKey) {
  var key = String(monthKey || monthKey_(today_()));
  var start = key + '-01';
  var dates = [];
  var cursor = start;
  while (cursor.indexOf(key) === 0) {
    dates.push(cursor);
    cursor = shiftDate_(cursor, 1);
  }
  return dates;
}

function isValidMonthKey_(value) {
  return /^\d{4}-\d{2}$/.test(String(value || ''));
}
