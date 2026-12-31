function getJournalEntries() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    return ok_('Journal loaded.', readSheetObjects_(SHEETS.JOURNAL));
  } catch (error) {
    return handleError_(error);
  }
}
