var HABIT_CATEGORIES = ['Health', 'Exercise', 'Learning', 'Productivity', 'Personal', 'Financial'];
var HABIT_FREQUENCIES = ['Daily', 'Weekly'];

function getHabitTrackerData(filters) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();

    filters = filters || {};
    return withDataCacheMode_(filters, function () {
      return loadHabitTrackerData_(filters);
    });
  } catch (error) {
    return handleError_(error);
  }
}

function loadHabitTrackerData_(filters) {
    var includeArchived = isTruthy_(filters.includeArchived);
    var month = isValidMonthKey_(filters.month) ? filters.month : monthKey_(today_());
    var weekStart = startOfWeek_(normalizeIsoDate_(filters.weekStart) || today_());
    var habits = readSheetObjects_(SHEETS.HABITS).map(decorateHabit_);
    var logs = readSheetObjects_(SHEETS.HABIT_LOGS).map(decorateHabitLog_);

    if (!includeArchived) {
      habits = habits.filter(function (habit) {
        return habit.is_active;
      });
    }

    var habitIds = habits.map(function (habit) {
      return String(habit.habit_id);
    });
    logs = logs.filter(function (log) {
      return habitIds.indexOf(String(log.habit_id)) !== -1;
    });

    var enriched = habits.map(function (habit) {
      return enrichHabit_(habit, logs, month);
    });

    return ok_('Habits loaded.', {
      today: today_(),
      month: month,
      weekStart: weekStart,
      weekDates: weekDates_(weekStart),
      monthDates: monthDates_(month),
      habits: enriched,
      logs: logs,
      weekly: buildWeeklyOverview_(enriched, logs, weekStart),
      monthly: buildMonthlyCalendar_(enriched, logs, month)
    });
}

function createHabit(payload) {
  try {
    assertAuthorized_();
    var habit = withLock_(function () {
      initializeDatabase_();
      var data = validateHabitPayload_(payload, false);
      var record = {
        habit_id: newId_('habit'),
        name: data.name,
        category: data.category,
        target_frequency: data.target_frequency,
        description: data.description,
        is_active: true,
        created_at: nowIso_()
      };
      appendRecord_(SHEETS.HABITS, record);
      return decorateHabit_(record);
    });
    return ok_('Habit created successfully.', habit);
  } catch (error) {
    return handleError_(error);
  }
}

function updateHabit(payload) {
  try {
    assertAuthorized_();
    var habit = withLock_(function () {
      initializeDatabase_();
      var data = validateHabitPayload_(payload, true);
      var existing = findRecordById_(SHEETS.HABITS, 'habit_id', data.habit_id);
      if (!existing) {
        throw new Error('Habit not found.');
      }
      var updated = updateRecordById_(SHEETS.HABITS, 'habit_id', data.habit_id, {
        name: data.name,
        category: data.category,
        target_frequency: data.target_frequency,
        description: data.description
      });
      return decorateHabit_(updated);
    });
    return ok_('Habit updated successfully.', habit);
  } catch (error) {
    return handleError_(error);
  }
}

function archiveHabit(habitId) {
  try {
    assertAuthorized_();
    var habit = withLock_(function () {
      initializeDatabase_();
      var id = sanitizeText_(habitId, 80);
      if (!id) {
        throw new Error('Habit ID is required.');
      }
      var existing = findRecordById_(SHEETS.HABITS, 'habit_id', id);
      if (!existing) {
        throw new Error('Habit not found.');
      }
      return decorateHabit_(updateRecordById_(SHEETS.HABITS, 'habit_id', id, {
        is_active: false
      }));
    });
    return ok_('Habit archived.', habit);
  } catch (error) {
    return handleError_(error);
  }
}

function restoreHabit(habitId) {
  try {
    assertAuthorized_();
    var habit = withLock_(function () {
      initializeDatabase_();
      var id = sanitizeText_(habitId, 80);
      if (!id) {
        throw new Error('Habit ID is required.');
      }
      var existing = findRecordById_(SHEETS.HABITS, 'habit_id', id);
      if (!existing) {
        throw new Error('Habit not found.');
      }
      return decorateHabit_(updateRecordById_(SHEETS.HABITS, 'habit_id', id, {
        is_active: true
      }));
    });
    return ok_('Habit restored.', habit);
  } catch (error) {
    return handleError_(error);
  }
}

function toggleHabitLog(payload) {
  try {
    assertAuthorized_();
    var result = withLock_(function () {
      initializeDatabase_();
      payload = payload || {};
      var habitId = sanitizeText_(payload.habit_id, 80);
      var logDate = normalizeIsoDate_(payload.log_date) || today_();
      if (!habitId) {
        throw new Error('Habit ID is required.');
      }
      if (!isIsoDate_(logDate)) {
        throw new Error('Log date must use YYYY-MM-DD.');
      }
      var habit = findRecordById_(SHEETS.HABITS, 'habit_id', habitId);
      if (!habit) {
        throw new Error('Habit not found.');
      }

      var completed = payload.completed === undefined ? true : isTruthy_(payload.completed);
      var existing = findHabitLog_(habitId, logDate);
      if (existing) {
        var nextCompleted = payload.completed === undefined ? !isTruthy_(existing.completed) : completed;
        updateRecordById_(SHEETS.HABIT_LOGS, 'log_id', existing.log_id, {
          completed: nextCompleted
        });
        return { habit_id: habitId, log_date: logDate, completed: nextCompleted };
      }

      appendRecord_(SHEETS.HABIT_LOGS, {
        log_id: newId_('habitlog'),
        habit_id: habitId,
        log_date: logDate,
        completed: completed,
        created_at: nowIso_()
      });
      return { habit_id: habitId, log_date: logDate, completed: completed };
    });
    return ok_(result.completed ? 'Habit marked complete.' : 'Habit marked incomplete.', result);
  } catch (error) {
    return handleError_(error);
  }
}

function validateHabitPayload_(payload, requireId) {
  payload = payload || {};
  var habitId = sanitizeText_(payload.habit_id, 80);
  var name = sanitizeText_(payload.name, 80);
  var category = sanitizeText_(payload.category, 40) || 'Personal';
  var frequency = sanitizeText_(payload.target_frequency, 20) || 'Daily';
  var description = sanitizeText_(payload.description, 500);

  if (requireId && !habitId) {
    throw new Error('Habit ID is required.');
  }
  if (!name) {
    throw new Error('Habit name is required.');
  }
  if (HABIT_CATEGORIES.indexOf(category) === -1) {
    throw new Error('Choose a valid habit category.');
  }
  if (HABIT_FREQUENCIES.indexOf(frequency) === -1) {
    throw new Error('Frequency must be Daily or Weekly.');
  }

  return {
    habit_id: habitId,
    name: name,
    category: category,
    target_frequency: frequency,
    description: description
  };
}

function decorateHabit_(habit) {
  return {
    habit_id: habit.habit_id,
    name: habit.name,
    category: habit.category || 'Personal',
    target_frequency: habit.target_frequency || 'Daily',
    description: habit.description || '',
    is_active: isTruthy_(habit.is_active) || String(habit.is_active) === '',
    created_at: habit.created_at || ''
  };
}

function decorateHabitLog_(log) {
  return {
    log_id: log.log_id,
    habit_id: log.habit_id,
    log_date: normalizeIsoDate_(log.log_date),
    completed: isTruthy_(log.completed),
    created_at: log.created_at || ''
  };
}

function findHabitLog_(habitId, logDate) {
  var logs = readSheetObjects_(SHEETS.HABIT_LOGS);
  for (var i = 0; i < logs.length; i++) {
    if (String(logs[i].habit_id) === String(habitId) && normalizeIsoDate_(logs[i].log_date) === logDate) {
      return logs[i];
    }
  }
  return null;
}

function enrichHabit_(habit, logs, month) {
  var habitLogs = logs.filter(function (log) {
    return String(log.habit_id) === String(habit.habit_id);
  });
  var today = today_();
  var todayLog = habitLogs.filter(function (log) {
    return log.log_date === today;
  })[0];
  var monthLogs = habitLogs.filter(function (log) {
    return String(log.log_date).indexOf(month) === 0;
  });
  var completedMonth = monthLogs.filter(function (log) {
    return log.completed;
  }).length;
  var expected = expectedCompletions_(habit, month);

  return {
    habit_id: habit.habit_id,
    name: habit.name,
    category: habit.category,
    target_frequency: habit.target_frequency,
    description: habit.description,
    is_active: habit.is_active,
    created_at: habit.created_at,
    completedToday: Boolean(todayLog && todayLog.completed),
    streak: calculateHabitStreak_(habit, habitLogs),
    completionRate: expected ? Math.round((completedMonth / expected) * 100) : 0
  };
}

function expectedCompletions_(habit, month) {
  var dates = monthDates_(month);
  var today = today_();
  var created = normalizeIsoDate_(habit.created_at) || dates[0];
  var relevant = dates.filter(function (date) {
    return date <= today && date >= created;
  });

  if (habit.target_frequency === 'Weekly') {
    var weeks = {};
    relevant.forEach(function (date) {
      weeks[startOfWeek_(date)] = true;
    });
    return Object.keys(weeks).length;
  }
  return relevant.length;
}

function calculateHabitStreak_(habit, logs) {
  var completedDates = logs
    .filter(function (log) {
      return log.completed;
    })
    .map(function (log) {
      return log.log_date;
    })
    .sort();

  if (!completedDates.length) {
    return 0;
  }

  if (habit.target_frequency === 'Weekly') {
    return calculateWeeklyStreak_(completedDates);
  }
  return calculateDailyStreak_(completedDates);
}

function calculateDailyStreak_(completedDates) {
  var set = {};
  completedDates.forEach(function (date) {
    set[date] = true;
  });

  var cursor = today_();
  if (!set[cursor]) {
    cursor = shiftDate_(cursor, -1);
  }

  var streak = 0;
  while (set[cursor]) {
    streak += 1;
    cursor = shiftDate_(cursor, -1);
  }
  return streak;
}

function calculateWeeklyStreak_(completedDates) {
  var weeks = {};
  completedDates.forEach(function (date) {
    weeks[startOfWeek_(date)] = true;
  });

  var cursor = startOfWeek_(today_());
  if (!weeks[cursor]) {
    cursor = shiftDate_(cursor, -7);
  }

  var streak = 0;
  while (weeks[cursor]) {
    streak += 1;
    cursor = shiftDate_(cursor, -7);
  }
  return streak;
}

function weekDates_(weekStart) {
  var dates = [];
  for (var i = 0; i < 7; i++) {
    dates.push(shiftDate_(weekStart, i));
  }
  return dates;
}

function buildWeeklyOverview_(habits, logs, weekStart) {
  var dates = weekDates_(weekStart);
  return habits.map(function (habit) {
    return {
      habit_id: habit.habit_id,
      name: habit.name,
      days: dates.map(function (date) {
        var log = logs.filter(function (entry) {
          return String(entry.habit_id) === String(habit.habit_id) && entry.log_date === date;
        })[0];
        return {
          date: date,
          completed: Boolean(log && log.completed)
        };
      })
    };
  });
}

function buildMonthlyCalendar_(habits, logs, month) {
  var dates = monthDates_(month);
  return {
    month: month,
    days: dates.map(function (date) {
      var dayLogs = logs.filter(function (log) {
        return log.log_date === date && log.completed;
      });
      return {
        date: date,
        completedCount: dayLogs.length,
        habitCount: habits.length
      };
    }),
    habits: habits.map(function (habit) {
      return {
        habit_id: habit.habit_id,
        name: habit.name,
        days: dates.map(function (date) {
          var log = logs.filter(function (entry) {
            return String(entry.habit_id) === String(habit.habit_id) && entry.log_date === date;
          })[0];
          return {
            date: date,
            completed: Boolean(log && log.completed)
          };
        })
      };
    })
  };
}
