function doGet() {
  assertAuthorized_();
  rememberOwner_();

  var template = HtmlService.createTemplateFromFile('Index');
  template.appName = APP.NAME;
  template.version = APP.VERSION;

  return template
    .evaluate()
    .setTitle(APP.NAME)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .addMetaTag('theme-color', '#101114')
    .addMetaTag('mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-capable', 'yes')
    .addMetaTag('apple-mobile-web-app-title', APP.NAME);
}

function bootstrapApp() {
  try {
    assertAuthorized_();
    var setup = withLock_(function () {
      return initializeDatabase_();
    });
    return ok_('LifeOS is ready.', {
      session: {
        appName: APP.NAME,
        version: APP.VERSION,
        timezone: APP.TIMEZONE,
        currency: APP.CURRENCY
      },
      database: setup
    });
  } catch (error) {
    return handleError_(error);
  }
}
