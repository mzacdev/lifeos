var PROMPT_PROPOSAL_TTL_ = 600;
var PROMPT_MAX_ACTIONS_ = 5;
var PROMPT_MODULES_ = ['tasks', 'habits', 'expenses', 'journal', 'calendar'];
var PROMPT_ACTIONS_ = ['create', 'update', 'delete', 'complete', 'archive'];

function interpretLifeOsPrompt(payload) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();

    payload = payload || {};
    var prompt = sanitizeText_(payload.prompt, 2000);
    if (!prompt) {
      throw new Error('Enter a question or a record change for the assistant.');
    }

    var config = getGeminiConfig_();
    if (!config.apiKey) {
      throw new Error('Gemini API key is not configured in Script Properties.');
    }

    var catalog = buildPromptCatalog_(prompt);
    var promptKey = normalizePromptKey_(prompt);
    var fingerprint = fingerprintAiContext_(catalog.payload);
    var reused = findReusableAiLog_(promptKey, fingerprint, 'assistant');
    if (reused) {
      var reusedResult = reuseAssistantLog_(reused, prompt, catalog, config, fingerprint);
      if (reusedResult) {
        return reusedResult;
      }
    }

    catalog.payload.recentConfirmed = recentConfirmedActionsForAi_();
    var parsed = callGeminiJson_(config, prompt, catalog.payload);
    var intent = sanitizeText_(parsed && parsed.intent, 20).toLowerCase();
    var answer = String(parsed && parsed.answer ? parsed.answer : '').trim();
    if (answer.length > 8000) {
      answer = answer.substring(0, 8000);
    }

    if (intent === 'advise' || intent === 'clarify' || !intent) {
      var adviseKind = intent === 'clarify' ? 'clarify' : 'advise';
      var adviseAnswer = answer || 'I need a clearer request before I can help.';
      logAiEvent_({
        source: 'assistant',
        event: 'prompt',
        prompt: prompt,
        promptKey: promptKey,
        fingerprint: fingerprint,
        kind: adviseKind,
        answer: adviseAnswer,
        geminiCalled: true,
        outcome: adviseKind,
        model: config.model,
        usedData: (catalog.usedData || []).join(',')
      });
      return ok_('Assistant response ready.', {
        kind: adviseKind,
        prompt: prompt,
        answer: adviseAnswer,
        usedData: catalog.usedData,
        model: config.model,
        reused: false,
        geminiCalled: true
      });
    }

    if (intent !== 'write') {
      var unclear = answer || 'Tell me whether you want advice or a record change.';
      logAiEvent_({
        source: 'assistant',
        event: 'prompt',
        prompt: prompt,
        promptKey: promptKey,
        fingerprint: fingerprint,
        kind: 'clarify',
        answer: unclear,
        geminiCalled: true,
        outcome: 'clarify',
        model: config.model,
        usedData: (catalog.usedData || []).join(',')
      });
      return ok_('Assistant needs a clearer request.', {
        kind: 'clarify',
        prompt: prompt,
        answer: unclear,
        usedData: catalog.usedData,
        model: config.model,
        reused: false,
        geminiCalled: true
      });
    }

    var proposal = buildValidatedProposal_(parsed.actions, answer);
    if (proposal.clarify) {
      logAiEvent_({
        source: 'assistant',
        event: 'prompt',
        prompt: prompt,
        promptKey: promptKey,
        fingerprint: fingerprint,
        kind: 'clarify',
        answer: proposal.clarify,
        geminiCalled: true,
        outcome: 'clarify',
        model: config.model,
        usedData: (catalog.usedData || []).join(',')
      });
      return ok_('Assistant needs a clearer request.', {
        kind: 'clarify',
        prompt: prompt,
        answer: proposal.clarify,
        usedData: catalog.usedData,
        model: config.model,
        reused: false,
        geminiCalled: true
      });
    }

    proposal.prompt = prompt;
    var logId = logAiEvent_({
      source: 'assistant',
      event: 'prompt',
      prompt: prompt,
      promptKey: promptKey,
      fingerprint: fingerprint,
      kind: 'write',
      answer: proposal.answer,
      actionsJson: JSON.stringify(proposal.actions),
      proposalId: proposal.proposalId,
      geminiCalled: true,
      outcome: 'pending',
      model: config.model,
      usedData: (catalog.usedData || []).join(',')
    });
    proposal.logId = logId;
    storePromptProposal_(proposal);
    return ok_('Review the proposed changes before confirming.', writeProposalResponse_(prompt, proposal, catalog, config, false));
  } catch (error) {
    logAiEvent_({
      source: 'assistant',
      event: 'prompt',
      prompt: payload && payload.prompt,
      kind: 'error',
      answer: error && error.message ? String(error.message) : 'Assistant request failed.',
      geminiCalled: true,
      outcome: 'failed'
    });
    return handleError_(error);
  }
}

function reuseAssistantLog_(log, prompt, catalog, config, fingerprint) {
  var kind = String(log.kind || '');
  if (kind === 'write') {
    var proposal = reuseStoredWriteProposal_(log);
    if (!proposal) {
      return null;
    }
    var logId = logAiEvent_({
      source: 'assistant',
      event: 'prompt',
      prompt: prompt,
      fingerprint: fingerprint,
      kind: 'write',
      answer: proposal.answer,
      actionsJson: JSON.stringify(proposal.actions),
      proposalId: proposal.proposalId,
      geminiCalled: false,
      reusedFrom: log.log_id,
      outcome: 'pending',
      model: config.model,
      usedData: (catalog.usedData || []).join(',')
    });
    proposal.prompt = prompt;
    proposal.logId = logId;
    storePromptProposal_(proposal);
    return ok_('Reused a previous proposal. Confirm before saving.', writeProposalResponse_(prompt, proposal, catalog, config, true));
  }

  var answer = sanitizeText_(log.answer, 8000) || 'I need a clearer request before I can help.';
  var reusedKind = kind === 'clarify' ? 'clarify' : 'advise';
  logAiEvent_({
    source: 'assistant',
    event: 'prompt',
    prompt: prompt,
    fingerprint: fingerprint,
    kind: reusedKind,
    answer: answer,
    geminiCalled: false,
    reusedFrom: log.log_id,
    outcome: reusedKind,
    model: config.model,
    usedData: (catalog.usedData || []).join(',')
  });
  return ok_('Reused a previous assistant response.', {
    kind: reusedKind,
    prompt: prompt,
    answer: answer,
    usedData: catalog.usedData,
    model: config.model,
    reused: true,
    geminiCalled: false
  });
}

function writeProposalResponse_(prompt, proposal, catalog, config, reused) {
  return {
    kind: 'write',
    prompt: prompt,
    answer: proposal.answer,
    proposalId: proposal.proposalId,
    actions: proposal.actions.map(function (action) {
      return {
        module: action.module,
        action: action.action,
        label: action.label,
        destructive: action.destructive
      };
    }),
    destructive: proposal.destructive,
    usedData: catalog.usedData,
    model: config.model,
    reused: Boolean(reused),
    geminiCalled: !reused
  };
}

function applyPromptProposal(payload) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();

    payload = payload || {};
    var proposalId = sanitizeText_(payload.proposalId, 80);
    if (!proposalId) {
      throw new Error('Proposal ID is required.');
    }

    var proposal = loadPromptProposal_(proposalId);
    if (!proposal || !proposal.actions || !proposal.actions.length) {
      throw new Error('That proposal expired. Ask again, then confirm.');
    }

    var ready = [];
    for (var i = 0; i < proposal.actions.length; i++) {
      ready.push(revalidateStoredAction_(proposal.actions[i]));
    }

    var saved = [];
    try {
      for (var j = 0; j < ready.length; j++) {
        saved.push(executeStoredAction_(ready[j]));
      }
    } catch (error) {
      removePromptProposal_(proposalId);
      if (saved.length) {
        markAiPromptOutcome_(proposalId, 'partial');
        logAiEvent_({
          source: 'assistant',
          event: 'apply',
          prompt: proposal.prompt || '',
          kind: 'apply',
          answer: saved.join('; '),
          proposalId: proposalId,
          geminiCalled: false,
          outcome: 'partial'
        });
        return ok_('Some changes were saved before an error stopped the rest.', {
          partial: true,
          saved: saved,
          message: error && error.message ? String(error.message) : 'A later change failed.'
        });
      }
      markAiPromptOutcome_(proposalId, 'failed');
      logAiEvent_({
        source: 'assistant',
        event: 'apply',
        prompt: proposal.prompt || '',
        kind: 'apply',
        answer: error && error.message ? String(error.message) : 'Unable to save the proposed changes.',
        proposalId: proposalId,
        geminiCalled: false,
        outcome: 'failed'
      });
      throw error;
    }

    removePromptProposal_(proposalId);
    markAiPromptOutcome_(proposalId, 'applied');
    logAiEvent_({
      source: 'assistant',
      event: 'apply',
      prompt: proposal.prompt || '',
      kind: 'apply',
      answer: saved.join('; '),
      proposalId: proposalId,
      geminiCalled: false,
      outcome: 'applied'
    });
    return ok_(saved.length === 1 ? saved[0] : saved.length + ' changes saved.', {
      partial: false,
      saved: saved
    });
  } catch (error) {
    return handleError_(error);
  }
}

function buildPromptCatalog_(prompt) {
  var route = routePromptModules_(prompt);
  var payload = {
    today: today_(),
    timezone: APP.TIMEZONE,
    currency: APP.CURRENCY,
    currencySymbol: APP.CURRENCY_SYMBOL
  };

  if (route.tasks) {
    payload.tasks = catalogTasks_();
  }
  if (route.habits) {
    payload.habits = catalogHabits_();
  }
  if (route.expenses) {
    payload.expenses = catalogExpenses_();
  }
  if (route.journal) {
    payload.journal = catalogJournal_(route.includeJournalContent);
  }
  if (route.calendar) {
    payload.calendar = catalogCalendar_();
  }

  return {
    usedData: route.usedData,
    payload: payload
  };
}

function routePromptModules_(prompt) {
  var text = String(prompt || '').toLowerCase();
  var tasks = matchesAny_(text, ['task', 'todo', 'deadline', 'priorit', 'due']);
  var habits = matchesAny_(text, ['habit', 'streak', 'check in', 'checked', 'check-in', 'gym', 'workout', 'exercise']);
  var expenses = matchesAny_(text, ['expense', 'spend', 'spent', 'money', 'financ', 'income', 'budget', 'balance', 'rm', 'paid', 'lunch', 'salary', 'bill']);
  var journal = matchesAny_(text, ['journal', 'mood', 'reflect', 'diary', 'feel']);
  var calendar = matchesAny_(text, ['event', 'meeting', 'calendar', 'appointment', 'schedule']);
  var usedData = [];

  if (!tasks && !habits && !expenses && !journal && !calendar) {
    tasks = true;
    habits = true;
    expenses = true;
    journal = true;
  }

  if (tasks) usedData.push('tasks');
  if (habits) usedData.push('habits');
  if (expenses) usedData.push('expenses');
  if (journal) usedData.push('journal');
  if (calendar) usedData.push('calendar');

  return {
    tasks: tasks,
    habits: habits,
    expenses: expenses,
    journal: journal,
    calendar: calendar,
    includeJournalContent: journal,
    usedData: usedData
  };
}

function catalogTasks_() {
  var tasks = readSheetObjects_(SHEETS.TASKS).map(decorateTask_);
  var open = [];
  var completed = [];
  tasks.forEach(function (task) {
    var row = {
      task_id: task.task_id,
      title: truncateCatalogText_(task.title, 80),
      priority: task.priority,
      due_date: task.due_date,
      status: task.status
    };
    if (task.status === 'Completed') {
      completed.push(row);
    } else {
      open.push(row);
    }
  });
  return open.slice(0, 25).concat(completed.slice(-5));
}

function catalogHabits_() {
  var logs = readSheetObjects_(SHEETS.HABIT_LOGS).map(decorateHabitLog_);
  var today = today_();
  return readSheetObjects_(SHEETS.HABITS).map(decorateHabit_).slice(0, 30).map(function (habit) {
    var todayLog = logs.filter(function (log) {
      return String(log.habit_id) === String(habit.habit_id) && log.log_date === today;
    })[0];
    return {
      habit_id: habit.habit_id,
      name: truncateCatalogText_(habit.name, 80),
      category: habit.category,
      target_frequency: habit.target_frequency,
      is_active: habit.is_active,
      completedToday: Boolean(todayLog && todayLog.completed)
    };
  });
}

function catalogExpenses_() {
  var month = monthKey_(today_());
  var rows = readSheetObjects_(SHEETS.EXPENSES).map(decorateExpense_);
  var current = rows.filter(function (entry) {
    return monthKey_(entry.date) === month;
  });
  var recent = rows.slice(-8);
  var seen = {};
  var catalog = [];
  current.concat(recent).forEach(function (entry) {
    if (seen[entry.expense_id] || catalog.length >= 40) {
      return;
    }
    seen[entry.expense_id] = true;
    catalog.push({
      expense_id: entry.expense_id,
      date: entry.date,
      type: entry.type,
      category: entry.category,
      amount: entry.amount,
      description: truncateCatalogText_(entry.description, 80)
    });
  });
  return catalog;
}

function catalogJournal_(includeContent) {
  return readSheetObjects_(SHEETS.JOURNAL)
    .map(decorateJournal_)
    .sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    })
    .slice(0, 10)
    .map(function (entry) {
      var row = {
        journal_id: entry.journal_id,
        date: entry.date,
        mood: entry.mood,
        title: truncateCatalogText_(entry.title, 80)
      };
      if (includeContent) {
        row.content = truncateCatalogText_(entry.content, 240);
      }
      return row;
    });
}

function catalogCalendar_() {
  try {
    requireService_(probeCalendar_, 'Calendar');
    var start = today_();
    var end = shiftDate_(start, 14);
    return {
      available: true,
      events: listCalendarEvents_(start, end).slice(0, 20).map(function (event) {
        return {
          event_id: event.event_id,
          title: truncateCatalogText_(event.title, 80),
          date: event.date,
          start_time: event.start_time,
          end_time: event.end_time,
          all_day: event.all_day
        };
      })
    };
  } catch (error) {
    return {
      available: false,
      events: [],
      message: integrationErrorMessage_(error, 'Calendar')
    };
  }
}

function truncateCatalogText_(value, maxLength) {
  return sanitizeText_(value, maxLength);
}

function buildValidatedProposal_(actions, answer) {
  if (!actions || !actions.length) {
    return { clarify: 'I could not find a record change in that prompt. Try naming the task, habit, expense, journal entry, or calendar event.' };
  }
  if (actions.length > PROMPT_MAX_ACTIONS_) {
    return { clarify: 'Please keep one prompt to 5 changes or fewer.' };
  }

  var normalized = [];
  for (var i = 0; i < actions.length; i++) {
    var result;
    try {
      result = normalizePromptAction_(actions[i]);
    } catch (error) {
      return { clarify: error && error.message ? String(error.message) : 'That change is not valid. Check the title, amount, date, or category.' };
    }
    if (result.clarify) {
      return result;
    }
    normalized.push(result.action);
  }

  var proposalId = newId_('proposal');
  return {
    proposalId: proposalId,
    answer: answer || 'Review these proposed changes.',
    actions: normalized,
    destructive: normalized.some(function (action) {
      return action.destructive;
    })
  };
}

function normalizePromptAction_(raw) {
  raw = raw || {};
  var moduleName = sanitizeText_(raw.module, 20).toLowerCase();
  var actionName = sanitizeText_(raw.action, 20).toLowerCase();
  if (PROMPT_MODULES_.indexOf(moduleName) === -1) {
    return { clarify: 'I can only change tasks, habits, expenses, journal entries, or calendar events.' };
  }
  if (PROMPT_ACTIONS_.indexOf(actionName) === -1) {
    return { clarify: 'I can create, update, complete, archive, or delete those records.' };
  }

  if (moduleName === 'tasks') {
    return normalizeTaskAction_(actionName, raw);
  }
  if (moduleName === 'habits') {
    return normalizeHabitAction_(actionName, raw);
  }
  if (moduleName === 'expenses') {
    return normalizeExpenseAction_(actionName, raw);
  }
  if (moduleName === 'calendar') {
    return normalizeCalendarAction_(actionName, raw);
  }
  return normalizeJournalAction_(actionName, raw);
}

function normalizeCalendarAction_(actionName, raw) {
  if (actionName !== 'create') {
    return { clarify: 'I can create calendar events from chat. Edit or delete events from the Calendar page.' };
  }

  var calendar = probeCalendar_();
  if (!calendar.available) {
    return { clarify: calendar.message || 'Calendar permission is required. Re-authorize LifeOS and try again.' };
  }

  var fields = normalizePromptFields_(raw.fields);
  var startTime = resolvePromptTime_(fields.start_time || fields.start);
  var endTime = resolvePromptTime_(fields.end_time || fields.end);
  if (startTime && !endTime) {
    endTime = addHourHm_(startTime);
  }
  if (!startTime && endTime) {
    return { clarify: 'Add a start time with the end time, or leave both empty for an all-day event.' };
  }

  var created;
  try {
    created = validateCalendarPayload_({
      title: fields.title || fields.name,
      description: fields.description,
      date: resolvePromptDate_(fields.date) || today_(),
      start_time: startTime,
      end_time: endTime
    }, false);
  } catch (error) {
    return { clarify: error && error.message ? String(error.message) : 'Tell me the event title and date.' };
  }

  var when = created.all_day
    ? created.date + ' · all day'
    : created.date + ' · ' + created.start_time + '-' + created.end_time;
  return storedAction_('calendar', 'create', created, 'Create event: ' + created.title + ' · ' + when, false);
}

function normalizeTaskAction_(actionName, raw) {
  var fields = normalizePromptFields_(raw.fields);
  if (actionName === 'create') {
    var created = validateTaskPayload_({
      title: fields.title,
      description: fields.description,
      priority: fields.priority,
      due_date: resolvePromptDate_(fields.due_date),
      status: fields.status
    }, false);
    return storedAction_('tasks', 'create', created, 'Create task: ' + created.title, false);
  }

  var task = resolveRecordMatch_(readSheetObjects_(SHEETS.TASKS).map(decorateTask_), raw.match, 'task_id', ['title']);
  if (task.clarify) {
    return task;
  }

  if (actionName === 'delete') {
    return storedAction_('tasks', 'delete', { task_id: task.record.task_id }, 'Delete task: ' + task.record.title, true);
  }

  var next = {
    task_id: task.record.task_id,
    title: fields.title || task.record.title,
    description: fields.description !== undefined ? fields.description : task.record.description,
    priority: fields.priority || task.record.priority,
    due_date: fields.due_date !== undefined ? resolvePromptDate_(fields.due_date) : task.record.due_date,
    status: actionName === 'complete' ? 'Completed' : (fields.status || task.record.status)
  };
  var updated = validateTaskPayload_(next, true);
  var label = actionName === 'complete'
    ? 'Complete task: ' + updated.title
    : 'Update task: ' + updated.title;
  return storedAction_('tasks', actionName === 'complete' ? 'complete' : 'update', updated, label, false);
}

function normalizeHabitAction_(actionName, raw) {
  var fields = normalizePromptFields_(raw.fields);
  if (actionName === 'create') {
    var created = validateHabitPayload_({
      name: fields.name || fields.title,
      category: mapHabitCategory_(fields.category),
      target_frequency: fields.target_frequency || fields.frequency,
      description: fields.description
    }, false);
    return storedAction_('habits', 'create', created, 'Create habit: ' + created.name, false);
  }

  var habit = resolveRecordMatch_(readSheetObjects_(SHEETS.HABITS).map(decorateHabit_), raw.match, 'habit_id', ['name']);
  if (habit.clarify) {
    return habit;
  }

  if (actionName === 'delete' || actionName === 'archive') {
    return storedAction_('habits', 'archive', { habit_id: habit.record.habit_id }, 'Archive habit: ' + habit.record.name, true);
  }
  if (actionName === 'complete') {
    if (!habit.record.is_active) {
      return { clarify: 'That habit is archived. Restore it on the Habits screen before checking in.' };
    }
    var logDate = resolvePromptDate_(fields.log_date || fields.date) || today_();
    if (!isIsoDate_(logDate)) {
      return { clarify: 'Use a YYYY-MM-DD date for the habit check-in.' };
    }
    if (logDate > today_()) {
      return { clarify: 'Habit check-in cannot use a future date.' };
    }
    var completed = fields.completed === undefined ? true : isTruthy_(fields.completed);
    var existing = findHabitLog_(habit.record.habit_id, logDate);
    var alreadyDone = Boolean(existing && isTruthy_(existing.completed));
    if (completed && alreadyDone) {
      return { clarify: habit.record.name + ' is already checked in for ' + logDate + '.' };
    }
    if (!completed && !alreadyDone) {
      return { clarify: habit.record.name + ' is not checked in for ' + logDate + '.' };
    }
    return storedAction_(
      'habits',
      'complete',
      { habit_id: habit.record.habit_id, log_date: logDate, completed: completed },
      (completed ? 'Check in habit: ' : 'Undo habit check-in: ') + habit.record.name + ' · ' + logDate,
      false
    );
  }

  var updated = validateHabitPayload_({
    habit_id: habit.record.habit_id,
    name: fields.name || fields.title || habit.record.name,
    category: mapHabitCategory_(fields.category || habit.record.category),
    target_frequency: fields.target_frequency || fields.frequency || habit.record.target_frequency,
    description: fields.description !== undefined ? fields.description : habit.record.description
  }, true);
  return storedAction_('habits', 'update', updated, 'Update habit: ' + updated.name, false);
}

function normalizeExpenseAction_(actionName, raw) {
  var fields = normalizePromptFields_(raw.fields);
  if (actionName === 'create') {
    var created = validateExpensePayload_({
      date: resolvePromptDate_(fields.date) || today_(),
      category: mapExpenseCategory_(fields.category, fields.description),
      description: fields.description || fields.title,
      amount: parsePromptAmount_(fields.amount),
      type: mapExpenseType_(fields.type)
    }, false);
    return storedAction_('expenses', 'create', created, created.type + ': ' + created.description + ' · RM ' + created.amount.toFixed(2), false);
  }

  var expense = resolveExpenseMatch_(raw.match, fields);
  if (expense.clarify) {
    return expense;
  }

  if (actionName === 'delete') {
    return storedAction_('expenses', 'delete', { expense_id: expense.record.expense_id }, 'Delete ' + expense.record.type.toLowerCase() + ': ' + expense.record.description, true);
  }
  if (actionName === 'complete' || actionName === 'archive') {
    return { clarify: 'Expenses can be created, updated, or deleted from a prompt.' };
  }

  var updated = validateExpensePayload_({
    expense_id: expense.record.expense_id,
    date: fields.date !== undefined ? resolvePromptDate_(fields.date) : expense.record.date,
    category: fields.category ? mapExpenseCategory_(fields.category, fields.description || expense.record.description) : expense.record.category,
    description: fields.description !== undefined ? fields.description : expense.record.description,
    amount: fields.amount !== undefined ? parsePromptAmount_(fields.amount) : expense.record.amount,
    type: fields.type ? mapExpenseType_(fields.type) : expense.record.type
  }, true);
  return storedAction_('expenses', 'update', updated, 'Update ' + updated.type.toLowerCase() + ': ' + updated.description, false);
}

function normalizeJournalAction_(actionName, raw) {
  var fields = normalizePromptFields_(raw.fields);
  if (actionName === 'create') {
    var created = validateJournalPayload_({
      date: resolvePromptDate_(fields.date) || today_(),
      mood: mapJournalMood_(fields.mood),
      title: fields.title,
      content: fields.content || fields.description
    }, false);
    return storedAction_('journal', 'create', created, 'Create journal: ' + created.title, false);
  }

  var entry = resolveRecordMatch_(readSheetObjects_(SHEETS.JOURNAL).map(decorateJournal_), raw.match, 'journal_id', ['title']);
  if (entry.clarify) {
    return entry;
  }

  if (actionName === 'delete') {
    return storedAction_('journal', 'delete', { journal_id: entry.record.journal_id }, 'Delete journal: ' + entry.record.title, true);
  }
  if (actionName === 'complete' || actionName === 'archive') {
    return { clarify: 'Journal entries can be created, updated, or deleted from a prompt.' };
  }

  var updated = validateJournalPayload_({
    journal_id: entry.record.journal_id,
    date: fields.date !== undefined ? resolvePromptDate_(fields.date) : entry.record.date,
    mood: fields.mood ? mapJournalMood_(fields.mood) : entry.record.mood,
    title: fields.title || entry.record.title,
    content: fields.content || fields.description || entry.record.content
  }, true);
  return storedAction_('journal', 'update', updated, 'Update journal: ' + updated.title, false);
}

function storedAction_(moduleName, actionName, payload, label, destructive) {
  return {
    action: {
      module: moduleName,
      action: actionName,
      payload: payload,
      label: label,
      destructive: destructive
    }
  };
}

function normalizePromptFields_(fields) {
  fields = fields || {};
  var next = {};
  Object.keys(fields).forEach(function (key) {
    next[key] = fields[key];
  });
  return next;
}

function resolveRecordMatch_(records, match, idField, nameFields) {
  match = match || {};
  var id = sanitizeText_(match[idField] || match.id, 80);
  if (id) {
    for (var i = 0; i < records.length; i++) {
      if (String(records[i][idField]) === id) {
        return { record: records[i] };
      }
    }
    return { clarify: 'I could not find that record. Try the exact name or ask me to list the matches.' };
  }

  var query = '';
  for (var n = 0; n < nameFields.length; n++) {
    query = sanitizeText_(match[nameFields[n]] || match.title || match.name || match.query, 120);
    if (query) {
      break;
    }
  }
  if (!query) {
    return { clarify: 'Tell me which record to change, using its name or a unique title.' };
  }

  var needle = query.toLowerCase();
  var matches = records.filter(function (record) {
    for (var f = 0; f < nameFields.length; f++) {
      if (String(record[nameFields[f]] || '').toLowerCase() === needle) {
        return true;
      }
    }
    return false;
  });
  if (!matches.length) {
    matches = records.filter(function (record) {
      for (var f = 0; f < nameFields.length; f++) {
        if (String(record[nameFields[f]] || '').toLowerCase().indexOf(needle) !== -1) {
          return true;
        }
      }
      return false;
    });
  }
  if (matches.length === 1) {
    return { record: matches[0] };
  }
  if (!matches.length) {
    return { clarify: 'I could not find "' + query + '". Use a unique name or create it first.' };
  }
  return { clarify: 'Several records match "' + query + '". Use a more specific name.' };
}

function resolveExpenseMatch_(match, fields) {
  match = match || {};
  var records = readSheetObjects_(SHEETS.EXPENSES).map(decorateExpense_);
  if (sanitizeText_(match.expense_id || match.id, 80)) {
    return resolveRecordMatch_(records, match, 'expense_id', ['description']);
  }

  var query = sanitizeText_(match.description || match.title || match.query || fields.description, 120).toLowerCase();
  var amount = match.amount !== undefined ? parsePromptAmount_(match.amount) : null;
  var date = match.date ? resolvePromptDate_(match.date) : '';
  var matches = records.filter(function (entry) {
    if (query && String(entry.description || '').toLowerCase().indexOf(query) === -1) {
      return false;
    }
    if (amount && Number(entry.amount) !== Number(amount)) {
      return false;
    }
    if (date && entry.date !== date) {
      return false;
    }
    return Boolean(query || amount || date);
  });

  if (matches.length === 1) {
    return { record: matches[0] };
  }
  if (!matches.length) {
    return { clarify: 'I could not find that transaction. Include the description, amount, or date.' };
  }
  return { clarify: 'Several transactions match. Include the amount or date so I can pick one.' };
}

function resolvePromptTime_(value) {
  var text = sanitizeText_(value, 20).toLowerCase().replace(/\./g, '');
  if (!text) {
    return '';
  }
  if (/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(text)) {
    return text.substring(0, 5);
  }
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) {
    return text;
  }
  var twelve = text.match(/^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)$/);
  if (!twelve) {
    return '';
  }
  var hour = Number(twelve[1]);
  var minute = twelve[2] || '00';
  if (hour < 1 || hour > 12) {
    return '';
  }
  if (twelve[3] === 'am') {
    hour = hour === 12 ? 0 : hour;
  } else if (hour !== 12) {
    hour += 12;
  }
  return ('0' + hour).slice(-2) + ':' + minute;
}

function addHourHm_(hhmm) {
  var parts = String(hhmm || '').split(':');
  var minutes = Number(parts[0]) * 60 + Number(parts[1] || 0) + 60;
  if (isNaN(minutes)) {
    return '';
  }
  if (minutes >= 24 * 60) {
    minutes = 23 * 60 + 59;
  }
  var hour = Math.floor(minutes / 60);
  var minute = minutes % 60;
  return ('0' + hour).slice(-2) + ':' + ('0' + minute).slice(-2);
}

function resolvePromptDate_(value) {
  var text = sanitizeText_(value, 40).toLowerCase();
  if (!text) {
    return '';
  }
  if (isIsoDate_(text)) {
    return text;
  }
  if (text === 'today') {
    return today_();
  }
  if (text === 'tomorrow') {
    return shiftDate_(today_(), 1);
  }
  if (text === 'yesterday') {
    return shiftDate_(today_(), -1);
  }
  var weekday = nextWeekdayIso_(text.replace(/^next\s+/, ''));
  if (weekday) {
    return weekday;
  }
  var normalized = normalizeIsoDate_(value);
  return isIsoDate_(normalized) ? normalized : '';
}

function nextWeekdayIso_(name) {
  var map = {
    sunday: 7,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6
  };
  var target = map[String(name || '').toLowerCase()];
  if (!target) {
    return '';
  }
  var current = Number(Utilities.formatDate(parseIsoDate_(today_()), APP.TIMEZONE, 'u'));
  return shiftDate_(today_(), (target - current + 7) % 7);
}

function parsePromptAmount_(value) {
  if (typeof value === 'number') {
    return value;
  }
  var text = String(value === null || value === undefined ? '' : value).replace(/[^0-9.]/g, '');
  return toNumber_(text);
}

function mapExpenseType_(value) {
  var text = sanitizeText_(value, 20).toLowerCase();
  if (text === 'income' || text === 'salary' || text === 'in') {
    return 'Income';
  }
  return 'Expense';
}

function mapExpenseCategory_(category, description) {
  var text = (sanitizeText_(category, 40) + ' ' + sanitizeText_(description, 80)).toLowerCase();
  var aliases = {
    Food: ['food', 'lunch', 'dinner', 'breakfast', 'meal', 'grocery', 'groceries', 'restaurant'],
    Transportation: ['transport', 'transportation', 'grab', 'taxi', 'petrol', 'fuel', 'parking', 'toll'],
    Shopping: ['shopping', 'shop', 'clothes', 'mall'],
    Bills: ['bill', 'bills', 'tnb', 'unifi', 'rent', 'utility', 'utilities'],
    Entertainment: ['entertainment', 'movie', 'game', 'netflix'],
    Health: ['health', 'clinic', 'pharmacy', 'doctor'],
    Education: ['education', 'book', 'course', 'tuition'],
    Other: ['other']
  };
  var keys = Object.keys(aliases);
  for (var i = 0; i < keys.length; i++) {
    if (EXPENSE_CATEGORIES.indexOf(sanitizeText_(category, 40)) !== -1 && sanitizeText_(category, 40) === keys[i]) {
      return keys[i];
    }
  }
  if (EXPENSE_CATEGORIES.indexOf(sanitizeText_(category, 40)) !== -1) {
    return sanitizeText_(category, 40);
  }
  for (var k = 0; k < keys.length; k++) {
    var terms = aliases[keys[k]];
    for (var t = 0; t < terms.length; t++) {
      if (text.indexOf(terms[t]) !== -1) {
        return keys[k];
      }
    }
  }
  return 'Other';
}

function mapHabitCategory_(category) {
  var value = sanitizeText_(category, 40);
  if (HABIT_CATEGORIES.indexOf(value) !== -1) {
    return value;
  }
  var text = value.toLowerCase();
  if (matchesAny_(text, ['health', 'sleep', 'water'])) return 'Health';
  if (matchesAny_(text, ['exercise', 'gym', 'run', 'workout'])) return 'Exercise';
  if (matchesAny_(text, ['learn', 'study', 'read'])) return 'Learning';
  if (matchesAny_(text, ['product', 'work', 'focus'])) return 'Productivity';
  if (matchesAny_(text, ['financ', 'money', 'save'])) return 'Financial';
  return 'Personal';
}

function mapJournalMood_(mood) {
  var value = sanitizeText_(mood, 40);
  if (JOURNAL_MOODS.indexOf(value) !== -1) {
    return value;
  }
  var text = value.toLowerCase();
  if (matchesAny_(text, ['happy', 'good', 'great'])) return 'Happy';
  if (matchesAny_(text, ['product'])) return 'Productive';
  if (matchesAny_(text, ['tired', 'sleep'])) return 'Tired';
  if (matchesAny_(text, ['stress', 'anxious'])) return 'Stressed';
  if (matchesAny_(text, ['motivat'])) return 'Motivated';
  return 'Neutral';
}

function revalidateStoredAction_(action) {
  action = action || {};
  if (action.module === 'tasks' && action.action === 'create') {
    return storedReady_('tasks', 'create', validateTaskPayload_(action.payload, false), action.label);
  }
  if (action.module === 'tasks' && (action.action === 'update' || action.action === 'complete')) {
    var task = findRecordById_(SHEETS.TASKS, 'task_id', action.payload.task_id);
    if (!task) {
      throw new Error('Task not found.');
    }
    return storedReady_('tasks', 'update', validateTaskPayload_(action.payload, true), action.label);
  }
  if (action.module === 'tasks' && action.action === 'delete') {
    if (!findRecordById_(SHEETS.TASKS, 'task_id', action.payload.task_id)) {
      throw new Error('Task not found.');
    }
    return storedReady_('tasks', 'delete', { task_id: action.payload.task_id }, action.label);
  }

  if (action.module === 'habits' && action.action === 'create') {
    return storedReady_('habits', 'create', validateHabitPayload_(action.payload, false), action.label);
  }
  if (action.module === 'habits' && action.action === 'update') {
    if (!findRecordById_(SHEETS.HABITS, 'habit_id', action.payload.habit_id)) {
      throw new Error('Habit not found.');
    }
    return storedReady_('habits', 'update', validateHabitPayload_(action.payload, true), action.label);
  }
  if (action.module === 'habits' && action.action === 'archive') {
    if (!findRecordById_(SHEETS.HABITS, 'habit_id', action.payload.habit_id)) {
      throw new Error('Habit not found.');
    }
    return storedReady_('habits', 'archive', { habit_id: action.payload.habit_id }, action.label);
  }
  if (action.module === 'habits' && action.action === 'complete') {
    var habit = findRecordById_(SHEETS.HABITS, 'habit_id', action.payload.habit_id);
    if (!habit) {
      throw new Error('Habit not found.');
    }
    var logDate = normalizeIsoDate_(action.payload.log_date) || today_();
    if (!isIsoDate_(logDate) || logDate > today_()) {
      throw new Error('Habit check-in date is no longer valid.');
    }
    return storedReady_('habits', 'complete', {
      habit_id: action.payload.habit_id,
      log_date: logDate,
      completed: action.payload.completed === undefined ? true : isTruthy_(action.payload.completed)
    }, action.label);
  }

  if (action.module === 'expenses' && action.action === 'create') {
    return storedReady_('expenses', 'create', validateExpensePayload_(action.payload, false), action.label);
  }
  if (action.module === 'expenses' && action.action === 'update') {
    if (!findRecordById_(SHEETS.EXPENSES, 'expense_id', action.payload.expense_id)) {
      throw new Error('Transaction not found.');
    }
    return storedReady_('expenses', 'update', validateExpensePayload_(action.payload, true), action.label);
  }
  if (action.module === 'expenses' && action.action === 'delete') {
    if (!findRecordById_(SHEETS.EXPENSES, 'expense_id', action.payload.expense_id)) {
      throw new Error('Transaction not found.');
    }
    return storedReady_('expenses', 'delete', { expense_id: action.payload.expense_id }, action.label);
  }

  if (action.module === 'journal' && action.action === 'create') {
    return storedReady_('journal', 'create', validateJournalPayload_(action.payload, false), action.label);
  }
  if (action.module === 'journal' && action.action === 'update') {
    if (!findRecordById_(SHEETS.JOURNAL, 'journal_id', action.payload.journal_id)) {
      throw new Error('Journal entry not found.');
    }
    return storedReady_('journal', 'update', validateJournalPayload_(action.payload, true), action.label);
  }
  if (action.module === 'journal' && action.action === 'delete') {
    if (!findRecordById_(SHEETS.JOURNAL, 'journal_id', action.payload.journal_id)) {
      throw new Error('Journal entry not found.');
    }
    return storedReady_('journal', 'delete', { journal_id: action.payload.journal_id }, action.label);
  }

  if (action.module === 'calendar' && action.action === 'create') {
    requireService_(probeCalendar_, 'Calendar');
    return storedReady_('calendar', 'create', validateCalendarPayload_(action.payload, false), action.label);
  }

  throw new Error('That proposal is no longer valid. Ask again, then confirm.');
}

function storedReady_(moduleName, actionName, payload, label) {
  return {
    module: moduleName,
    action: actionName,
    payload: payload,
    label: label
  };
}

function executeStoredAction_(action) {
  var result;
  if (action.module === 'tasks' && action.action === 'create') result = createTask(action.payload);
  else if (action.module === 'tasks' && action.action === 'update') result = updateTask(action.payload);
  else if (action.module === 'tasks' && action.action === 'delete') result = deleteTask(action.payload.task_id);
  else if (action.module === 'habits' && action.action === 'create') result = createHabit(action.payload);
  else if (action.module === 'habits' && action.action === 'update') result = updateHabit(action.payload);
  else if (action.module === 'habits' && action.action === 'archive') result = archiveHabit(action.payload.habit_id);
  else if (action.module === 'habits' && action.action === 'complete') result = toggleHabitLog(action.payload);
  else if (action.module === 'expenses' && action.action === 'create') result = createExpense(action.payload);
  else if (action.module === 'expenses' && action.action === 'update') result = updateExpense(action.payload);
  else if (action.module === 'expenses' && action.action === 'delete') result = deleteExpense(action.payload.expense_id);
  else if (action.module === 'journal' && action.action === 'create') result = createJournalEntry(action.payload);
  else if (action.module === 'journal' && action.action === 'update') result = updateJournalEntry(action.payload);
  else if (action.module === 'journal' && action.action === 'delete') result = deleteJournalEntry(action.payload.journal_id);
  else if (action.module === 'calendar' && action.action === 'create') result = createCalendarEvent(action.payload);
  else throw new Error('Unsupported proposal action.');

  if (!result || !result.success) {
    throw new Error((result && result.message) || 'Unable to save a proposed change.');
  }
  return action.label;
}

function proposalCacheKey_(proposalId) {
  return 'lifeos_prompt_' + proposalId;
}

function storePromptProposal_(proposal) {
  var raw = JSON.stringify({
    proposalId: proposal.proposalId,
    logId: proposal.logId || '',
    prompt: proposal.prompt || '',
    answer: proposal.answer,
    destructive: proposal.destructive,
    actions: proposal.actions
  });
  if (raw.length > 90000) {
    throw new Error('That proposal is too large to confirm. Try a smaller change.');
  }
  CacheService.getScriptCache().put(proposalCacheKey_(proposal.proposalId), raw, PROMPT_PROPOSAL_TTL_);
}

function loadPromptProposal_(proposalId) {
  try {
    var raw = CacheService.getScriptCache().get(proposalCacheKey_(proposalId));
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function removePromptProposal_(proposalId) {
  try {
    CacheService.getScriptCache().remove(proposalCacheKey_(proposalId));
  } catch (error) {
    // Apply already finished or failed closed.
  }
}
