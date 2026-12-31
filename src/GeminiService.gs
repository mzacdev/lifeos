function getGeminiStatus() {
  try {
    assertAuthorized_();
    var props = PropertiesService.getScriptProperties();
    var apiKey = props.getProperty(APP.PROP_GEMINI_API_KEY);
    var model = props.getProperty(APP.PROP_GEMINI_MODEL);
    return ok_('Gemini configuration checked.', {
      configured: Boolean(apiKey),
      modelConfigured: Boolean(model)
    });
  } catch (error) {
    return handleError_(error);
  }
}
