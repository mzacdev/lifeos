function getIntegrationStatus() {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    return ok_('Integration status loaded.', {
      calendar: probeCalendar_(),
      drive: probeDrive_(),
      gmail: probeGmail_(),
      triggers: probeTriggers_(),
      ownerEmail: getOwnerEmail_(),
      authorization: getAuthorizationState_()
    });
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Integrations'));
  }
}

function authorizeIntegrations() {
  CalendarApp.getDefaultCalendar().getName();
  DriveApp.getRootFolder().getName();
  ScriptApp.getProjectTriggers();
  ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, [
    'https://www.googleapis.com/auth/gmail.send'
  ]);
  requireOwnerEmail_();
  return getIntegrationStatus();
}

function probeCalendar_() {
  try {
    var calendar = CalendarApp.getDefaultCalendar();
    return {
      available: true,
      message: 'Calendar connected.',
      calendarName: calendar.getName()
    };
  } catch (error) {
    return {
      available: false,
      message: integrationErrorMessage_(error, 'Calendar'),
      calendarName: ''
    };
  }
}

function probeDrive_() {
  try {
    DriveApp.getRootFolder().getName();
    return {
      available: true,
      message: 'Drive connected.'
    };
  } catch (error) {
    return {
      available: false,
      message: integrationErrorMessage_(error, 'Drive')
    };
  }
}

function probeGmail_() {
  try {
    var email = getOwnerEmail_();
    if (!email) {
      return {
        available: false,
        message: 'Owner email is unavailable. Open LifeOS once while signed in.'
      };
    }

    var auth = getAuthorizationState_();
    if (auth.required) {
      return {
        available: false,
        message: 'Gmail permission is required. Re-authorize LifeOS and try again.'
      };
    }

    return {
      available: true,
      message: 'Gmail is authorized for sending.',
      recipient: email
    };
  } catch (error) {
    return {
      available: false,
      message: integrationErrorMessage_(error, 'Gmail')
    };
  }
}

function probeTriggers_() {
  try {
    ScriptApp.getProjectTriggers();
    return {
      available: true,
      message: 'Scheduled triggers are available.'
    };
  } catch (error) {
    return {
      available: false,
      message: integrationErrorMessage_(error, 'Triggers')
    };
  }
}

function getAuthorizationState_() {
  try {
    var info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
    var required = info.getAuthorizationStatus() === ScriptApp.AuthorizationStatus.REQUIRED;
    return {
      required: required,
      url: required ? info.getAuthorizationUrl() || '' : ''
    };
  } catch (error) {
    return {
      required: false,
      url: ''
    };
  }
}

function getOwnerEmail_() {
  var stored = PropertiesService.getScriptProperties().getProperty(APP.PROP_OWNER_EMAIL) || '';
  if (stored) {
    return String(stored).trim();
  }

  var identity = getIdentity_();
  return identity.available ? String(identity.email).trim() : '';
}

function requireOwnerEmail_() {
  var email = getOwnerEmail_();
  if (!email) {
    throw new Error('Owner email is unavailable. Open LifeOS once while signed in.');
  }
  return email;
}

function requireService_(probe, serviceName) {
  var status = probe();
  if (!status.available) {
    throw new Error(status.message || serviceName + ' permission is required. Re-authorize LifeOS and try again.');
  }
  return status;
}

function mapIntegrationError_(error, serviceName) {
  var message = integrationErrorMessage_(error, serviceName);
  return new Error(message);
}

function integrationErrorMessage_(error, serviceName) {
  var raw = error && error.message ? String(error.message) : '';
  var text = raw.toLowerCase();
  if (
    text.indexOf('permission') !== -1 ||
    text.indexOf('authorization') !== -1 ||
    text.indexOf('auth') !== -1 ||
    text.indexOf('access denied') !== -1 ||
    text.indexOf('not authorized') !== -1
  ) {
    return serviceName + ' permission is required. Re-authorize LifeOS and try again.';
  }
  return raw || serviceName + ' is unavailable right now.';
}

function isPermissionError_(error) {
  var text = String(error && error.message ? error.message : error || '').toLowerCase();
  return (
    text.indexOf('permission') !== -1 ||
    text.indexOf('authorization') !== -1 ||
    text.indexOf('not authorized') !== -1
  );
}

function parseTimeHm_(value) {
  var text = sanitizeText_(value, 8);
  if (!text) {
    return '';
  }
  if (/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(text)) {
    text = text.substring(0, 5);
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) {
    throw new Error('Time must use HH:mm.');
  }
  return text;
}

function parseDateTime_(isoDate, hhmm) {
  return Utilities.parseDate(isoDate + ' ' + hhmm, APP.TIMEZONE, 'yyyy-MM-dd HH:mm');
}

function formatTime_(value) {
  var date = parseDate_(value);
  if (!date) {
    return '';
  }
  return Utilities.formatDate(date, APP.TIMEZONE, 'HH:mm');
}

function startOfDay_(isoDate) {
  return parseIsoDate_(isoDate || today_());
}

function startOfNextDay_(isoDate) {
  return parseIsoDate_(shiftDate_(isoDate || today_(), 1));
}
