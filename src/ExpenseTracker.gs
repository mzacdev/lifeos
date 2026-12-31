function getExpenses() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    return ok_('Expenses loaded.', readSheetObjects_(SHEETS.EXPENSES));
  } catch (error) {
    return handleError_(error);
  }
}
