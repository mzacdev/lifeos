function getTasks() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    return ok_('Tasks loaded.', readSheetObjects_(SHEETS.TASKS));
  } catch (error) {
    return handleError_(error);
  }
}
