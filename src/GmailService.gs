function getNotificationSettings() {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    return ok_('Notification settings loaded.', buildNotificationSettings_());
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Gmail'));
  }
}

function updateNotificationSettings(payload) {
  try {
    assertAuthorized_();
    var settings = withLock_(function () {
      initializeDatabase_();
      payload = payload || {};
      var daily = isTruthy_(payload.dailyReminders);
      var weekly = isTruthy_(payload.weeklyReport);

      if (daily || weekly) {
        requireService_(probeTriggers_, 'Triggers');
        requireService_(probeGmail_, 'Gmail');
      }

      upsertSetting_(SETTINGS_KEYS.GMAIL_DAILY_REMINDERS, daily ? 'true' : 'false');
      upsertSetting_(SETTINGS_KEYS.GMAIL_WEEKLY_REPORT, weekly ? 'true' : 'false');
      syncNotificationTriggers_(daily, weekly);
      return buildNotificationSettings_();
    });
    return ok_('Notification schedule updated.', settings);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Gmail'));
  }
}

function sendProductivitySummary() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    requireService_(probeGmail_, 'Gmail');
    var recipient = requireOwnerEmail_();
    var body = buildProductivitySummaryBody_();
    GmailApp.sendEmail(recipient, 'LifeOS productivity summary · ' + today_(), body);
    return ok_('Productivity summary sent.', { recipient: recipient });
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Gmail'));
  }
}

function sendSelectedReminders() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    requireService_(probeGmail_, 'Gmail');
    sendRemindersEmail_();
    return ok_('Reminders sent.', { recipient: requireOwnerEmail_() });
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Gmail'));
  }
}

function sendWeeklyReport() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    requireService_(probeGmail_, 'Gmail');
    sendWeeklyReportEmail_();
    return ok_('Weekly report sent.', { recipient: requireOwnerEmail_() });
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Gmail'));
  }
}

function runDailyReminderTrigger() {
  try {
    initializeDatabase_();
    if (!isTruthy_(getSetting_(SETTINGS_KEYS.GMAIL_DAILY_REMINDERS))) {
      return;
    }
    sendRemindersEmail_();
  } catch (error) {
    console.error('LifeOS daily reminder failed: ' + (error && error.message ? error.message : error));
  }
}

function runWeeklyReportTrigger() {
  try {
    initializeDatabase_();
    if (!isTruthy_(getSetting_(SETTINGS_KEYS.GMAIL_WEEKLY_REPORT))) {
      return;
    }
    sendWeeklyReportEmail_();
  } catch (error) {
    console.error('LifeOS weekly report failed: ' + (error && error.message ? error.message : error));
  }
}

function buildNotificationSettings_() {
  var daily = isTruthy_(getSetting_(SETTINGS_KEYS.GMAIL_DAILY_REMINDERS));
  var weekly = isTruthy_(getSetting_(SETTINGS_KEYS.GMAIL_WEEKLY_REPORT));
  return {
    dailyReminders: daily,
    weeklyReport: weekly,
    dailyTriggerActive: hasTrigger_(TRIGGERS.DAILY_REMINDERS),
    weeklyTriggerActive: hasTrigger_(TRIGGERS.WEEKLY_REPORT),
    recipient: getOwnerEmail_(),
    scheduleNote: 'Daily reminders run at 08:00. Weekly reports run Monday at 08:00. Timezone: ' + APP.TIMEZONE + '.'
  };
}

function sendRemindersEmail_() {
  var recipient = requireOwnerEmail_();
  GmailApp.sendEmail(recipient, 'LifeOS reminders · ' + today_(), buildRemindersBody_());
}

function sendWeeklyReportEmail_() {
  var recipient = requireOwnerEmail_();
  var end = today_();
  var start = shiftDate_(end, -6);
  GmailApp.sendEmail(recipient, 'LifeOS weekly report · ' + start + ' to ' + end, buildWeeklyReportBody_(start, end));
}

function buildProductivitySummaryBody_() {
  var tasks = readSheetObjects_(SHEETS.TASKS).map(decorateTask_);
  var pending = tasks.filter(function (task) { return task.status !== 'Completed'; });
  var overdue = pending.filter(function (task) { return task.overdue; });
  var habits = incompleteDailyHabits_();
  var todaySpend = sumExpenseType_(
    readSheetObjects_(SHEETS.EXPENSES).map(decorateExpense_).filter(function (entry) {
      return entry.date === today_();
    }),
    'Expense'
  );
  var calendar = getTodayCalendarEventsSafe_();

  var lines = [
    'LifeOS productivity summary for ' + today_(),
    '',
    'Pending tasks: ' + pending.length,
    'Overdue tasks: ' + overdue.length,
    "Today's expenses: " + APP.CURRENCY_SYMBOL + ' ' + todaySpend.toFixed(2),
    'Unfinished daily habits: ' + habits.length,
    ''
  ];

  lines.push('Overdue tasks');
  lines = lines.concat(formatTaskLines_(overdue, 'No overdue tasks.'));
  lines.push('');
  lines.push('Open tasks');
  lines = lines.concat(formatTaskLines_(pending.slice(0, 12), 'No open tasks.'));
  lines.push('');
  lines.push('Daily habits still open');
  lines = lines.concat(habits.length ? habits.map(function (habit) { return '- ' + habit.name; }) : ['No unfinished daily habits.']);
  lines.push('');
  lines.push("Today's calendar");
  if (!calendar.available) {
    lines.push(calendar.message || 'Calendar is unavailable.');
  } else if (!calendar.events.length) {
    lines.push('No events today.');
  } else {
    calendar.events.forEach(function (event) {
      lines.push('- ' + formatEventLine_(event));
    });
  }

  return lines.join('\n');
}

function buildRemindersBody_() {
  var today = today_();
  var tomorrow = shiftDate_(today, 1);
  var tasks = readSheetObjects_(SHEETS.TASKS).map(decorateTask_);
  var overdue = tasks.filter(function (task) {
    return task.status !== 'Completed' && task.overdue;
  });
  var dueSoon = tasks.filter(function (task) {
    return task.status !== 'Completed' && (task.due_date === today || task.due_date === tomorrow);
  });
  var habits = incompleteDailyHabits_();

  var lines = [
    'LifeOS reminders for ' + today,
    '',
    'Overdue tasks'
  ];
  lines = lines.concat(formatTaskLines_(overdue, 'No overdue tasks.'));
  lines.push('');
  lines.push('Due today or tomorrow');
  lines = lines.concat(formatTaskLines_(dueSoon, 'No tasks due today or tomorrow.'));
  lines.push('');
  lines.push('Daily habits still open');
  lines = lines.concat(habits.length ? habits.map(function (habit) { return '- ' + habit.name; }) : ['No unfinished daily habits.']);
  return lines.join('\n');
}

function buildWeeklyReportBody_(start, end) {
  var tasks = readSheetObjects_(SHEETS.TASKS).map(decorateTask_);
  var weekTasks = tasks.filter(function (task) {
    var date = task.due_date || normalizeIsoDate_(task.updated_at) || normalizeIsoDate_(task.created_at);
    return date >= start && date <= end;
  });
  var completed = weekTasks.filter(function (task) { return task.status === 'Completed'; });
  var pending = weekTasks.filter(function (task) { return task.status !== 'Completed'; });
  var overdue = tasks.filter(function (task) { return task.overdue; });

  var habits = readSheetObjects_(SHEETS.HABITS).map(decorateHabit_).filter(function (habit) {
    return habit.is_active;
  });
  var logs = readSheetObjects_(SHEETS.HABIT_LOGS).map(decorateHabitLog_).filter(function (log) {
    return log.log_date >= start && log.log_date <= end;
  });
  var completedLogs = logs.filter(function (log) { return log.completed; }).length;

  var expenses = readSheetObjects_(SHEETS.EXPENSES).map(decorateExpense_).filter(function (entry) {
    return entry.date >= start && entry.date <= end;
  });
  var income = sumExpenseType_(expenses, 'Income');
  var spent = sumExpenseType_(expenses, 'Expense');

  var journal = readSheetObjects_(SHEETS.JOURNAL).map(decorateJournal_).filter(function (entry) {
    return entry.date >= start && entry.date <= end;
  }).sort(function (a, b) {
    return String(b.date).localeCompare(String(a.date));
  });

  var lines = [
    'LifeOS weekly report',
    start + ' to ' + end,
    '',
    'Tasks in range: ' + weekTasks.length,
    'Completed: ' + completed.length,
    'Still open: ' + pending.length,
    'Currently overdue: ' + overdue.length,
    '',
    'Habit logs this week: ' + logs.length,
    'Completed habit logs: ' + completedLogs,
    'Active habits: ' + habits.length,
    '',
    'Income: ' + APP.CURRENCY_SYMBOL + ' ' + income.toFixed(2),
    'Expenses: ' + APP.CURRENCY_SYMBOL + ' ' + spent.toFixed(2),
    'Balance: ' + APP.CURRENCY_SYMBOL + ' ' + (income - spent).toFixed(2),
    '',
    'Journal entries: ' + journal.length
  ];

  if (!journal.length) {
    lines.push('No journal titles this week.');
  } else {
    journal.forEach(function (entry) {
      lines.push('- ' + entry.date + ' · ' + entry.mood + ' · ' + entry.title);
    });
  }

  return lines.join('\n');
}

function incompleteDailyHabits_() {
  var habits = readSheetObjects_(SHEETS.HABITS).map(decorateHabit_).filter(function (habit) {
    return habit.is_active && habit.target_frequency === 'Daily';
  });
  var logs = readSheetObjects_(SHEETS.HABIT_LOGS).map(decorateHabitLog_);
  var today = today_();

  return habits.filter(function (habit) {
    var log = logs.filter(function (entry) {
      return String(entry.habit_id) === String(habit.habit_id) && entry.log_date === today;
    })[0];
    return !(log && log.completed);
  });
}

function formatTaskLines_(tasks, emptyText) {
  if (!tasks.length) {
    return [emptyText];
  }
  return tasks.map(function (task) {
    return '- ' + task.title + ' · ' + (task.due_date || 'No deadline') + ' · ' + task.priority + ' · ' + task.status;
  });
}

function formatEventLine_(event) {
  if (event.all_day) {
    return event.title + ' · all day';
  }
  return event.title + ' · ' + event.start_time + '-' + event.end_time;
}

function syncNotificationTriggers_(daily, weekly) {
  replaceHandlerTriggers_(TRIGGERS.DAILY_REMINDERS, daily, createDailyReminderTrigger_);
  replaceHandlerTriggers_(TRIGGERS.WEEKLY_REPORT, weekly, createWeeklyReportTrigger_);
}

function replaceHandlerTriggers_(handlerName, enabled, createFn) {
  var triggers = ScriptApp.getProjectTriggers().filter(function (trigger) {
    return trigger.getHandlerFunction() === handlerName;
  });

  if (!enabled) {
    triggers.forEach(function (trigger) {
      ScriptApp.deleteTrigger(trigger);
    });
    return;
  }

  triggers.slice(1).forEach(function (trigger) {
    ScriptApp.deleteTrigger(trigger);
  });

  if (!triggers.length) {
    createFn();
  }
}

function createDailyReminderTrigger_() {
  ScriptApp.newTrigger(TRIGGERS.DAILY_REMINDERS)
    .timeBased()
    .everyDays(1)
    .atHour(8)
    .inTimezone(APP.TIMEZONE)
    .create();
}

function createWeeklyReportTrigger_() {
  ScriptApp.newTrigger(TRIGGERS.WEEKLY_REPORT)
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(8)
    .inTimezone(APP.TIMEZONE)
    .create();
}

function hasTrigger_(handlerName) {
  try {
    return ScriptApp.getProjectTriggers().some(function (trigger) {
      return trigger.getHandlerFunction() === handlerName;
    });
  } catch (error) {
    return false;
  }
}
