function getDriveStatus() {
  try {
    assertAuthorized_();
    initializeDatabase_();
    requireService_(probeDrive_, 'Drive');

    var backupFolder = getOrCreateDriveFolder_(APP.BACKUP_FOLDER_NAME, SETTINGS_KEYS.DRIVE_BACKUP_FOLDER_ID);
    var reportsFolder = getOrCreateDriveFolder_(APP.REPORTS_FOLDER_NAME, SETTINGS_KEYS.DRIVE_REPORTS_FOLDER_ID);

    return ok_('Drive status loaded.', {
      backupFolderName: backupFolder.getName(),
      reportsFolderName: reportsFolder.getName(),
      lastBackupAt: getSetting_(SETTINGS_KEYS.LAST_BACKUP_AT) || '',
      lastReportMonth: getSetting_(SETTINGS_KEYS.LAST_REPORT_MONTH) || '',
      backups: listBackupFiles_(backupFolder),
      reports: listReportFiles_(reportsFolder)
    });
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Drive'));
  }
}

function backupDatabase() {
  try {
    assertAuthorized_();
    var result = withLock_(function () {
      initializeDatabase_();
      requireService_(probeDrive_, 'Drive');

      var spreadsheet = getSpreadsheet_();
      var liveId = spreadsheet.getId();
      var folder = getOrCreateDriveFolder_(APP.BACKUP_FOLDER_NAME, SETTINGS_KEYS.DRIVE_BACKUP_FOLDER_ID);
      var stamp = Utilities.formatDate(new Date(), APP.TIMEZONE, 'yyyy-MM-dd_HHmmss');
      var copyName = APP.BACKUP_FILE_PREFIX + stamp;
      var copy = DriveApp.getFileById(liveId).makeCopy(copyName, folder);

      if (copy.getId() === liveId) {
        throw new Error('Backup refused to overwrite the live database.');
      }

      pruneOldBackups_(folder);
      upsertSetting_(SETTINGS_KEYS.LAST_BACKUP_AT, nowIso_());
      upsertSetting_(SETTINGS_KEYS.LAST_BACKUP_FILE_ID, copy.getId());

      return {
        fileId: copy.getId(),
        fileName: copy.getName(),
        url: copy.getUrl(),
        createdAt: nowIso_(),
        liveSpreadsheetId: liveId,
        backups: listBackupFiles_(folder)
      };
    });

    return ok_('Database backup created in Drive.', result);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Drive'));
  }
}

function exportMonthlyReport(payload) {
  try {
    assertAuthorized_();
    var result = withLock_(function () {
      initializeDatabase_();
      requireService_(probeDrive_, 'Drive');

      payload = payload || {};
      var month = isValidMonthKey_(payload.month) ? payload.month : monthKey_(today_());
      var folder = getOrCreateDriveFolder_(APP.REPORTS_FOLDER_NAME, SETTINGS_KEYS.DRIVE_REPORTS_FOLDER_ID);
      var report = buildMonthlyReport_(month);
      var spreadsheet = SpreadsheetApp.create('LifeOS_Report_' + month);
      writeMonthlyReportSheet_(spreadsheet, report);

      var file = DriveApp.getFileById(spreadsheet.getId());
      folder.addFile(file);
      try {
        DriveApp.getRootFolder().removeFile(file);
      } catch (error) {
        // The copy can stay in Drive root if removal is unavailable.
      }

      upsertSetting_(SETTINGS_KEYS.LAST_REPORT_MONTH, month);
      upsertSetting_(SETTINGS_KEYS.LAST_REPORT_FILE_ID, file.getId());

      return {
        month: month,
        fileId: file.getId(),
        fileName: file.getName(),
        url: file.getUrl(),
        summary: report.summary
      };
    });

    return ok_('Monthly report exported to Drive.', result);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Drive'));
  }
}

function deleteDriveFile(payload) {
  try {
    assertAuthorized_();
    var result = withLock_(function () {
      initializeDatabase_();
      requireService_(probeDrive_, 'Drive');

      payload = payload || {};
      var fileId = sanitizeText_(payload.fileId || payload.file_id, 120);
      var kind = sanitizeText_(payload.kind, 20).toLowerCase();
      if (!fileId) {
        throw new Error('Drive file ID is required.');
      }
      if (kind !== 'backup' && kind !== 'report') {
        throw new Error('Only LifeOS backups and reports can be deleted here.');
      }

      var liveId = getSpreadsheet_().getId();
      if (fileId === liveId) {
        throw new Error('The live LifeOS database cannot be deleted.');
      }

      var folder = kind === 'backup'
        ? getOrCreateDriveFolder_(APP.BACKUP_FOLDER_NAME, SETTINGS_KEYS.DRIVE_BACKUP_FOLDER_ID)
        : getOrCreateDriveFolder_(APP.REPORTS_FOLDER_NAME, SETTINGS_KEYS.DRIVE_REPORTS_FOLDER_ID);
      var prefix = kind === 'backup' ? APP.BACKUP_FILE_PREFIX : 'LifeOS_Report_';
      var file = findFolderFile_(folder, fileId, prefix);
      if (!file) {
        throw new Error('Drive file not found in the LifeOS folder.');
      }

      var fileName = file.getName();
      file.setTrashed(true);

      return {
        fileId: fileId,
        fileName: fileName,
        kind: kind,
        backups: listBackupFiles_(getOrCreateDriveFolder_(APP.BACKUP_FOLDER_NAME, SETTINGS_KEYS.DRIVE_BACKUP_FOLDER_ID)),
        reports: listReportFiles_(getOrCreateDriveFolder_(APP.REPORTS_FOLDER_NAME, SETTINGS_KEYS.DRIVE_REPORTS_FOLDER_ID))
      };
    });

    return ok_(result.kind === 'backup' ? 'Backup deleted from Drive.' : 'Report deleted from Drive.', result);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Drive'));
  }
}

function getOrCreateDriveFolder_(name, settingKey) {
  var storedId = getSetting_(settingKey);
  if (storedId) {
    try {
      return DriveApp.getFolderById(storedId);
    } catch (error) {
      // Fall through and search by name.
    }
  }

  var folders = DriveApp.getFoldersByName(name);
  while (folders.hasNext()) {
    var existing = folders.next();
    upsertSetting_(settingKey, existing.getId());
    return existing;
  }

  var created = DriveApp.createFolder(name);
  upsertSetting_(settingKey, created.getId());
  return created;
}

function listBackupFiles_(folder) {
  return listFolderFiles_(folder, APP.BACKUP_FILE_PREFIX).slice(0, APP.BACKUP_RETENTION);
}

function listReportFiles_(folder) {
  return listFolderFiles_(folder, 'LifeOS_Report_').slice(0, 12);
}

function listFolderFiles_(folder, prefix) {
  var files = [];
  var iterator = folder.getFiles();
  while (iterator.hasNext()) {
    var file = iterator.next();
    if (String(file.getName()).indexOf(prefix) !== 0) {
      continue;
    }
    files.push({
      fileId: file.getId(),
      fileName: file.getName(),
      url: file.getUrl(),
      createdAt: Utilities.formatDate(file.getDateCreated(), APP.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss")
    });
  }

  return files.sort(function (a, b) {
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
}

function findFolderFile_(folder, fileId, prefix) {
  var iterator = folder.getFiles();
  while (iterator.hasNext()) {
    var file = iterator.next();
    if (file.getId() === fileId && String(file.getName()).indexOf(prefix) === 0) {
      return file;
    }
  }
  return null;
}

function pruneOldBackups_(folder) {
  var backups = [];
  var iterator = folder.getFiles();
  while (iterator.hasNext()) {
    var file = iterator.next();
    if (String(file.getName()).indexOf(APP.BACKUP_FILE_PREFIX) === 0) {
      backups.push(file);
    }
  }

  backups.sort(function (a, b) {
    return b.getDateCreated().getTime() - a.getDateCreated().getTime();
  });

  for (var i = APP.BACKUP_RETENTION; i < backups.length; i++) {
    backups[i].setTrashed(true);
  }
}

function buildMonthlyReport_(month) {
  var tasks = readSheetObjects_(SHEETS.TASKS).map(decorateTask_);
  var habits = readSheetObjects_(SHEETS.HABITS).map(decorateHabit_);
  var logs = readSheetObjects_(SHEETS.HABIT_LOGS).map(decorateHabitLog_);
  var expenses = readSheetObjects_(SHEETS.EXPENSES).map(decorateExpense_);
  var journal = readSheetObjects_(SHEETS.JOURNAL).map(decorateJournal_);

  var monthTasks = tasks.filter(function (task) {
    var date = task.due_date || normalizeIsoDate_(task.created_at);
    return monthKey_(date) === month;
  });
  var monthExpenses = expenses.filter(function (entry) {
    return monthKey_(entry.date) === month;
  });
  var monthJournal = journal.filter(function (entry) {
    return monthKey_(entry.date) === month;
  });
  var activeHabits = habits.filter(function (habit) {
    return habit.is_active;
  }).map(function (habit) {
    return enrichHabit_(habit, logs, month);
  });

  var income = sumExpenseType_(monthExpenses, 'Income');
  var spent = sumExpenseType_(monthExpenses, 'Expense');
  var overview = buildJournalOverview_(monthJournal, month);

  return {
    month: month,
    generatedAt: nowIso_(),
    summary: {
      totalTasks: monthTasks.length,
      completedTasks: monthTasks.filter(function (task) { return task.status === 'Completed'; }).length,
      pendingTasks: monthTasks.filter(function (task) { return task.status !== 'Completed'; }).length,
      overdueTasks: monthTasks.filter(function (task) { return task.overdue; }).length,
      activeHabits: activeHabits.length,
      income: income,
      expenses: spent,
      balance: income - spent,
      journalEntries: overview.totalEntries,
      journalDays: overview.daysWritten
    },
    tasks: monthTasks,
    habits: activeHabits,
    expenses: monthExpenses,
    breakdown: buildExpenseBreakdown_(monthExpenses),
    journal: monthJournal,
    moods: overview.moods
  };
}

function writeMonthlyReportSheet_(spreadsheet, report) {
  var sheet = spreadsheet.getSheets()[0];
  sheet.setName('Summary');
  var rows = [
    ['LifeOS monthly report', report.month],
    ['Generated at', report.generatedAt],
    ['Timezone', APP.TIMEZONE],
    ['Currency', APP.CURRENCY],
    ['', ''],
    ['Tasks', ''],
    ['Total', report.summary.totalTasks],
    ['Completed', report.summary.completedTasks],
    ['Pending', report.summary.pendingTasks],
    ['Overdue', report.summary.overdueTasks],
    ['', ''],
    ['Habits', ''],
    ['Active habits', report.summary.activeHabits]
  ];

  report.habits.forEach(function (habit) {
    rows.push([habit.name, habit.completionRate + '% · streak ' + habit.streak]);
  });

  rows.push(['', '']);
  rows.push(['Finance', '']);
  rows.push(['Income', report.summary.income]);
  rows.push(['Expenses', report.summary.expenses]);
  rows.push(['Balance', report.summary.balance]);
  report.breakdown.forEach(function (item) {
    rows.push([item.label, item.value]);
  });

  rows.push(['', '']);
  rows.push(['Journal', '']);
  rows.push(['Entries', report.summary.journalEntries]);
  rows.push(['Days written', report.summary.journalDays]);
  report.moods.forEach(function (mood) {
    rows.push([mood.label, mood.value]);
  });
  report.journal.forEach(function (entry) {
    rows.push([entry.date + ' · ' + entry.mood, entry.title]);
  });

  sheet.getRange(1, 1, rows.length, 2).setValues(rows);
  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, 2);
}
