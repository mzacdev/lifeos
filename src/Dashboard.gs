function getDashboardData(filters) {
  try {
    assertAuthorized_();
    withLock_(function () {
      initializeDatabase_();
    });

    var range = normalizeDashboardFilters_(filters || {});
    var tasks = readSheetObjects_(SHEETS.TASKS);
    var habits = readSheetObjects_(SHEETS.HABITS);
    var habitLogs = readSheetObjects_(SHEETS.HABIT_LOGS);
    var expenses = readSheetObjects_(SHEETS.EXPENSES);
    var journal = readSheetObjects_(SHEETS.JOURNAL);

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

    return ok_('Dashboard loaded.', {
      range: range,
      stats: {
        totalTasks: totalTasks,
        completedTasks: completedTasks,
        pendingTasks: pendingTasks,
        habitCompletionRate: habitRate,
        todayExpenses: todayExpenses,
        monthlyExpenses: monthlyExpenses,
        monthlyIncome: monthlyIncome,
        monthlyBalance: monthlyIncome - monthlyExpenses
      },
      charts: {
        tasks: [
          { label: 'Completed', value: completedTasks },
          { label: 'Pending', value: pendingTasks }
        ],
        finance: [
          { label: 'Income', value: monthlyIncome },
          { label: 'Expenses', value: monthlyExpenses }
        ]
      },
      upcomingDeadlines: upcoming,
      recentActivities: recent
    });
  } catch (error) {
    return handleError_(error);
  }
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
