var EXPENSE_TYPES = ['Income', 'Expense'];
var EXPENSE_CATEGORIES = ['Food', 'Transportation', 'Shopping', 'Bills', 'Entertainment', 'Health', 'Education', 'Other'];

function getExpenseTrackerData(filters) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();

    filters = filters || {};
    return withDataCacheMode_(filters, function () {
      return loadExpenseTrackerData_(filters);
    });
  } catch (error) {
    return handleError_(error);
  }
}

function loadExpenseTrackerData_(filters) {
    var month = isValidMonthKey_(filters.month) ? filters.month : monthKey_(today_());
    var query = sanitizeText_(filters.query, 120).toLowerCase();
    var type = sanitizeText_(filters.type, 20);
    var category = sanitizeText_(filters.category, 40);

    var records = readSheetObjects_(SHEETS.EXPENSES).map(decorateExpense_);
    var monthRecords = records.filter(function (entry) {
      return monthKey_(entry.date) === month;
    });

    var visible = monthRecords.filter(function (entry) {
      if (type && entry.type !== type) {
        return false;
      }
      if (category && entry.category !== category) {
        return false;
      }
      if (!query) {
        return true;
      }
      var haystack = (entry.description + ' ' + entry.category + ' ' + entry.type).toLowerCase();
      return haystack.indexOf(query) !== -1;
    }).sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });

    var income = sumExpenseType_(monthRecords, 'Income');
    var expenses = sumExpenseType_(monthRecords, 'Expense');

    return ok_('Expenses loaded.', {
      month: month,
      currency: APP.CURRENCY,
      currencySymbol: APP.CURRENCY_SYMBOL,
      records: visible,
      summary: {
        income: income,
        expenses: expenses,
        balance: income - expenses,
        todayExpenses: sumExpenseType_(records.filter(function (entry) {
          return entry.date === today_();
        }), 'Expense')
      },
      breakdown: buildExpenseBreakdown_(monthRecords),
      comparison: [
        { label: 'Income', value: income },
        { label: 'Expenses', value: expenses }
      ],
      dailyTrend: buildFinanceDaily_(monthRecords, month)
    });
}

function createExpense(payload) {
  try {
    assertAuthorized_();
    var record = withLock_(function () {
      initializeDatabase_();
      var data = validateExpensePayload_(payload, false);
      var entry = {
        expense_id: newId_('expense'),
        date: data.date,
        category: data.category,
        description: data.description,
        amount: data.amount,
        type: data.type,
        created_at: nowIso_()
      };
      appendRecord_(SHEETS.EXPENSES, entry);
      return decorateExpense_(entry);
    });
    return ok_('Transaction saved successfully.', record);
  } catch (error) {
    return handleError_(error);
  }
}

function updateExpense(payload) {
  try {
    assertAuthorized_();
    var record = withLock_(function () {
      initializeDatabase_();
      var data = validateExpensePayload_(payload, true);
      var existing = findRecordById_(SHEETS.EXPENSES, 'expense_id', data.expense_id);
      if (!existing) {
        throw new Error('Transaction not found.');
      }
      return decorateExpense_(updateRecordById_(SHEETS.EXPENSES, 'expense_id', data.expense_id, {
        date: data.date,
        category: data.category,
        description: data.description,
        amount: data.amount,
        type: data.type
      }));
    });
    return ok_('Transaction updated successfully.', record);
  } catch (error) {
    return handleError_(error);
  }
}

function deleteExpense(expenseId) {
  try {
    assertAuthorized_();
    withLock_(function () {
      initializeDatabase_();
      var id = sanitizeText_(expenseId, 80);
      if (!id) {
        throw new Error('Transaction ID is required.');
      }
      deleteRecordById_(SHEETS.EXPENSES, 'expense_id', id);
    });
    return ok_('Transaction deleted successfully.', { expense_id: expenseId });
  } catch (error) {
    return handleError_(error);
  }
}

function validateExpensePayload_(payload, requireId) {
  payload = payload || {};
  var expenseId = sanitizeText_(payload.expense_id, 80);
  var date = normalizeIsoDate_(payload.date) || today_();
  var category = sanitizeText_(payload.category, 40) || 'Other';
  var description = sanitizeText_(payload.description, 200);
  var amount = toNumber_(payload.amount);
  var type = sanitizeText_(payload.type, 20) || 'Expense';

  if (requireId && !expenseId) {
    throw new Error('Transaction ID is required.');
  }
  if (!isIsoDate_(date)) {
    throw new Error('Date must use YYYY-MM-DD.');
  }
  if (EXPENSE_CATEGORIES.indexOf(category) === -1) {
    throw new Error('Choose a valid category.');
  }
  if (EXPENSE_TYPES.indexOf(type) === -1) {
    throw new Error('Type must be Income or Expense.');
  }
  if (!(amount > 0)) {
    throw new Error('Amount must be greater than 0.');
  }

  return {
    expense_id: expenseId,
    date: date,
    category: category,
    description: description,
    amount: Math.round(amount * 100) / 100,
    type: type
  };
}

function decorateExpense_(entry) {
  return {
    expense_id: entry.expense_id,
    date: normalizeIsoDate_(entry.date),
    category: entry.category || 'Other',
    description: entry.description || '',
    amount: toNumber_(entry.amount),
    type: entry.type || 'Expense',
    created_at: entry.created_at || ''
  };
}

function sumExpenseType_(rows, type) {
  return rows.reduce(function (total, row) {
    if (String(row.type) !== type) {
      return total;
    }
    return total + toNumber_(row.amount);
  }, 0);
}

function buildFinanceDaily_(rows, month) {
  var dates = monthDates_(month);
  var incomeByDate = {};
  var expenseByDate = {};

  (rows || []).forEach(function (row) {
    var date = normalizeIsoDate_(row.date);
    if (!date || date.indexOf(month) !== 0) {
      return;
    }
    if (String(row.type) === 'Income') {
      incomeByDate[date] = (incomeByDate[date] || 0) + toNumber_(row.amount);
    } else if (String(row.type) === 'Expense') {
      expenseByDate[date] = (expenseByDate[date] || 0) + toNumber_(row.amount);
    }
  });

  return dates.map(function (date) {
    return {
      date: date,
      label: date.slice(8),
      income: Math.round((incomeByDate[date] || 0) * 100) / 100,
      expenses: Math.round((expenseByDate[date] || 0) * 100) / 100
    };
  });
}

function buildExpenseBreakdown_(rows) {
  var totals = {};
  EXPENSE_CATEGORIES.forEach(function (category) {
    totals[category] = 0;
  });

  rows.forEach(function (row) {
    if (row.type !== 'Expense') {
      return;
    }
    var category = EXPENSE_CATEGORIES.indexOf(row.category) === -1 ? 'Other' : row.category;
    totals[category] += toNumber_(row.amount);
  });

  return EXPENSE_CATEGORIES.map(function (category) {
    return { label: category, value: Math.round(totals[category] * 100) / 100 };
  }).filter(function (item) {
    return item.value > 0;
  });
}
