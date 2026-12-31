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

function getSessionInfo() {
  try {
    var identity = assertAuthorized_();
    return ok_('Session ready.', {
      appName: APP.NAME,
      version: APP.VERSION,
      timezone: APP.TIMEZONE,
      currency: APP.CURRENCY,
      email: identity.email,
      identityAvailable: identity.available
    });
  } catch (error) {
    return handleError_(error);
  }
}
