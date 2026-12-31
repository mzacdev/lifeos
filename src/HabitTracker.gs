function getHabits() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    return ok_('Habits loaded.', {
      habits: readSheetObjects_(SHEETS.HABITS),
      logs: readSheetObjects_(SHEETS.HABIT_LOGS)
    });
  } catch (error) {
    return handleError_(error);
  }
}
