function getIdentity_() {
  var email = '';
  try {
    email = Session.getActiveUser().getEmail() || '';
  } catch (error) {
    email = '';
  }

  if (!email) {
    try {
      email = Session.getEffectiveUser().getEmail() || '';
    } catch (error) {
      email = '';
    }
  }

  return {
    email: email,
    available: Boolean(email)
  };
}

function rememberOwner_() {
  var identity = getIdentity_();
  if (!identity.available) {
    return identity;
  }

  var props = PropertiesService.getScriptProperties();
  var stored = props.getProperty(APP.PROP_OWNER_EMAIL);
  if (!stored) {
    props.setProperty(APP.PROP_OWNER_EMAIL, identity.email);
  }
  return identity;
}

function assertAuthorized_() {
  var identity = rememberOwner_();
  var stored = PropertiesService.getScriptProperties().getProperty(APP.PROP_OWNER_EMAIL);

  if (identity.available && stored && identity.email.toLowerCase() !== stored.toLowerCase()) {
    throw new Error('Access denied.');
  }

  return identity;
}

function displayNameFromEmail_(email) {
  var local = String(email || '').split('@')[0] || '';
  var token = local.split(/[._+\-]/)[0] || '';
  if (!token) {
    return '';
  }
  return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
}

function resolveDisplayName_(identity) {
  var stored = '';
  try {
    stored = sanitizeText_(getSetting_(SETTINGS_KEYS.DISPLAY_NAME), 40);
  } catch (error) {
    stored = '';
  }
  if (stored) {
    return stored;
  }
  return displayNameFromEmail_(identity && identity.email);
}

function getSessionInfo() {
  try {
    var identity = assertAuthorized_();
    try {
      ensureDatabaseReady_();
    } catch (error) {
      // Display name can fall back to the signed-in email if Sheets is not ready.
    }
    return ok_('Session ready.', {
      appName: APP.NAME,
      version: APP.VERSION,
      timezone: APP.TIMEZONE,
      currency: APP.CURRENCY,
      email: identity.email,
      identityAvailable: identity.available,
      displayName: resolveDisplayName_(identity)
    });
  } catch (error) {
    return handleError_(error);
  }
}

function saveDisplayName(name) {
  try {
    assertAuthorized_();
    var displayName = sanitizeText_(name, 40);
    if (!displayName) {
      throw new Error('Enter a display name.');
    }
    withLock_(function () {
      initializeDatabase_();
      upsertSetting_(SETTINGS_KEYS.DISPLAY_NAME, displayName);
    });
    return ok_('Display name saved.', { displayName: displayName });
  } catch (error) {
    return handleError_(error);
  }
}
