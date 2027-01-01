function getDashboardData(filters) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();

    filters = filters || {};
    return withDataCacheMode_(filters, function () {
      return loadDashboardData_(filters);
    });
  } catch (error) {
    return handleError_(error);
  }
}

function loadDashboardData_(filters) {
    var range = normalizeDashboardFilters_(filters || {});
    var cacheKey = dataCacheKey_('dash_' + today_() + '_' + range.startDate + '_' + range.endDate);
    if (!SKIP_DATA_CACHE_) {
      var cached = getCachedJson_(cacheKey);
      if (cached) {
        return ok_('Dashboard loaded.', cached);
      }
    }

    var tasks = readSheetObjects_(SHEETS.TASKS);
    var habits = readSheetObjects_(SHEETS.HABITS);
    var habitLogs = readSheetObjects_(SHEETS.HABIT_LOGS);
    var expenses = readSheetObjects_(SHEETS.EXPENSES);
    var journal = readSheetObjects_(SHEETS.JOURNAL);
    var decoratedTasks = tasks.map(decorateTask_);
    var habitDashboard = buildDashboardHabitData_(habits, habitLogs);

    var filteredTasks = tasks.filter(function (task) {
      return inDateRange_(task.due_date || task.created_at, range);
    });
    var filteredExpenses = expenses.filter(function (entry) {
      return inDateRange_(entry.date, range);
    });

    var today = today_();
    var month = monthKey_(today);

    var totalTasks = filteredTasks.length;
    var completedTasks = filteredTasks.filter(function (task) {
      return String(task.status) === 'Completed';
    }).length;
    var pendingTasks = filteredTasks.filter(function (task) {
      return String(task.status) !== 'Completed';
    }).length;
    var inProgressTasks = filteredTasks.filter(function (task) {
      return String(task.status) === 'In Progress';
    }).length;

    var todayExpenses = sumByType_(expenses.filter(function (entry) {
      return formatDate_(entry.date) === today;
    }), 'Expense');
    var monthlyExpenses = sumByType_(expenses.filter(function (entry) {
      return monthKey_(entry.date) === month;
    }), 'Expense');
    var monthlyIncome = sumByType_(expenses.filter(function (entry) {
      return monthKey_(entry.date) === month;
    }), 'Income');

    var habitRate = calculateHabitCompletionRate_(habits, habitLogs, range);
    var upcoming = tasks
      .filter(function (task) {
        return String(task.status) !== 'Completed' && !isBlank_(task.due_date);
      })
      .sort(function (a, b) {
        return String(a.due_date).localeCompare(String(b.due_date));
      })
      .slice(0, 6);

    var recent = buildRecentActivity_(tasks, expenses, journal).slice(0, 8);

    var payload = {
      range: range,
      stats: {
        totalTasks: totalTasks,
        completedTasks: completedTasks,
        pendingTasks: pendingTasks,
        inProgressTasks: inProgressTasks,
        habitCompletionRate: habitRate,
        todayExpenses: todayExpenses,
        monthlyExpenses: monthlyExpenses,
        monthlyIncome: monthlyIncome,
        monthlyBalance: monthlyIncome - monthlyExpenses
      },
      charts: {
        tasks: [
          { label: 'Completed', value: completedTasks },
          { label: 'In Progress', value: inProgressTasks },
          { label: 'Pending', value: pendingTasks - inProgressTasks }
        ],
        finance: [
          { label: 'Income', value: monthlyIncome },
          { label: 'Expenses', value: monthlyExpenses }
        ],
        financeDaily: buildFinanceDaily_(expenses, month),
        expenseCategories: buildExpenseBreakdown_(expenses.filter(function (entry) {
          return monthKey_(entry.date) === month;
        }))
      },
      upcomingDeadlines: upcoming,
      recentActivities: recent,
      tasks: decoratedTasks,
      habits: habitDashboard
    };
    if (!SKIP_DATA_CACHE_) {
      putCachedJson_(cacheKey, payload, DATA_CACHE_TTL_);
    }
    return ok_('Dashboard loaded.', payload);
}

function normalizeDashboardFilters_(filters) {
  var today = today_();
  var start = formatDate_(filters.startDate) || today.substring(0, 8) + '01';
  var end = formatDate_(filters.endDate) || today;
  return { startDate: start, endDate: end };
}

function inDateRange_(value, range) {
  var date = formatDate_(value);
  if (!date) {
    return true;
  }
  return date >= range.startDate && date <= range.endDate;
}

function sumByType_(rows, type) {
  return rows.reduce(function (total, row) {
    if (String(row.type) !== type) {
      return total;
    }
    return total + toNumber_(row.amount);
  }, 0);
}

function buildDashboardHabitData_(habits, logs) {
  var decoratedHabits = habits.map(decorateHabit_).filter(function (habit) {
    return habit.is_active;
  });
  var habitIds = decoratedHabits.map(function (habit) {
    return String(habit.habit_id);
  });
  var decoratedLogs = logs.map(decorateHabitLog_).filter(function (log) {
    return habitIds.indexOf(String(log.habit_id)) !== -1;
  });
  var month = monthKey_(today_());
  var weekStart = startOfWeek_(today_());
  var enriched = decoratedHabits.map(function (habit) {
    return enrichHabit_(habit, decoratedLogs, month);
  });

  return {
    today: today_(),
    month: month,
    weekStart: weekStart,
    weekDates: weekDates_(weekStart),
    habits: enriched,
    weekly: buildWeeklyOverview_(enriched, decoratedLogs, weekStart)
  };
}

function calculateHabitCompletionRate_(habits, logs, range) {
  var activeHabits = habits.filter(function (habit) {
    return String(habit.is_active).toLowerCase() !== 'false' && String(habit.is_active) !== '0';
  });
  if (!activeHabits.length) {
    return 0;
  }

  var relevantLogs = logs.filter(function (log) {
    return inDateRange_(log.log_date, range);
  });
  if (!relevantLogs.length) {
    return 0;
  }

  var completed = relevantLogs.filter(function (log) {
    return String(log.completed).toLowerCase() === 'true' || String(log.completed) === '1';
  }).length;

  return Math.round((completed / relevantLogs.length) * 100);
}

function buildRecentActivity_(tasks, expenses, journal) {
  var items = [];

  tasks.forEach(function (task) {
    items.push({
      type: 'Task',
      title: task.title || 'Untitled task',
      date: task.updated_at || task.created_at || '',
      meta: task.status || ''
    });
  });

  expenses.forEach(function (entry) {
    items.push({
      type: entry.type || 'Expense',
      title: entry.description || entry.category || 'Transaction',
      date: entry.created_at || entry.date || '',
      meta: APP.CURRENCY_SYMBOL + ' ' + toNumber_(entry.amount).toFixed(2)
    });
  });

  journal.forEach(function (entry) {
    items.push({
      type: 'Journal',
      title: entry.title || 'Journal entry',
      date: entry.updated_at || entry.created_at || entry.date || '',
      meta: entry.mood || ''
    });
  });

  return items.sort(function (a, b) {
    return String(b.date).localeCompare(String(a.date));
  });
}

function searchLifeOS(query) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    var needle = sanitizeText_(query, 80).toLowerCase();
    if (needle.length < 2) {
      return ok_('Type at least 2 characters to search.', { query: needle, results: [] });
    }

    var results = [];
    readSheetObjects_(SHEETS.TASKS).forEach(function (task) {
      var haystack = [task.title, task.description, task.priority, task.status].join(' ').toLowerCase();
      if (haystack.indexOf(needle) !== -1) {
        results.push({
          type: 'Task',
          view: 'tasks',
          id: task.task_id,
          title: task.title || 'Untitled task',
          meta: (task.status || 'Pending') + (task.due_date ? ' · ' + formatDate_(task.due_date) : '')
        });
      }
    });
    readSheetObjects_(SHEETS.HABITS).forEach(function (habit) {
      var haystack = [habit.name, habit.category, habit.description].join(' ').toLowerCase();
      if (haystack.indexOf(needle) !== -1) {
        results.push({
          type: 'Habit',
          view: 'habits',
          id: habit.habit_id,
          title: habit.name || 'Habit',
          meta: habit.category || 'Personal'
        });
      }
    });
    readSheetObjects_(SHEETS.EXPENSES).forEach(function (entry) {
      var haystack = [entry.description, entry.category, entry.type, entry.amount].join(' ').toLowerCase();
      if (haystack.indexOf(needle) !== -1) {
        results.push({
          type: entry.type || 'Expense',
          view: 'expenses',
          id: entry.expense_id,
          title: entry.description || entry.category || 'Transaction',
          meta: (entry.category || 'Other') + ' · ' + APP.CURRENCY_SYMBOL + ' ' + toNumber_(entry.amount).toFixed(2)
        });
      }
    });
    readSheetObjects_(SHEETS.JOURNAL).forEach(function (entry) {
      var haystack = [entry.title, entry.content, entry.mood].join(' ').toLowerCase();
      if (haystack.indexOf(needle) !== -1) {
        results.push({
          type: 'Journal',
          view: 'journal',
          id: entry.journal_id,
          title: entry.title || 'Journal entry',
          meta: (entry.mood || 'Neutral') + (entry.date ? ' · ' + formatDate_(entry.date) : '')
        });
      }
    });

    return ok_('Search complete.', {
      query: needle,
      results: results.slice(0, 12)
    });
  } catch (error) {
    return handleError_(error);
  }
}
