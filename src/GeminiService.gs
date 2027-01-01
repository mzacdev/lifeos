var GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
var GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';

function getGeminiStatus() {
  try {
    assertAuthorized_();
    var config = getGeminiConfig_();
    return ok_('Gemini configuration checked.', {
      configured: Boolean(config.apiKey),
      modelConfigured: Boolean(config.model),
      model: config.model
    });
  } catch (error) {
    return handleError_(error);
  }
}

function askGemini(payload) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();

    payload = payload || {};
    var prompt = sanitizeText_(payload.prompt, 2000);
    if (!prompt) {
      throw new Error('Enter a question for the assistant.');
    }

    var config = getGeminiConfig_();
    if (!config.apiKey) {
      throw new Error('Gemini API key is not configured in Script Properties.');
    }

    var context = buildGeminiContext_(prompt);
    var answer = callGemini_(config, prompt, context);

    return ok_('Assistant response ready.', {
      prompt: prompt,
      answer: answer,
      model: config.model,
      usedData: context.usedData
    });
  } catch (error) {
    return handleError_(error);
  }
}

function getGeminiConfig_() {
  var props = PropertiesService.getScriptProperties();
  return {
    apiKey: props.getProperty(APP.PROP_GEMINI_API_KEY) || '',
    model: props.getProperty(APP.PROP_GEMINI_MODEL) || GEMINI_DEFAULT_MODEL
  };
}

function buildGeminiContext_(prompt) {
  var text = String(prompt || '').toLowerCase();
  var usedData = [];
  var context = {
    today: today_(),
    timezone: APP.TIMEZONE,
    currency: APP.CURRENCY
  };

  var wantsTasks = matchesAny_(text, ['task', 'priorit', 'plan', 'tomorrow', 'today', 'productiv', 'week', 'deadline']);
  var wantsHabits = matchesAny_(text, ['habit', 'streak', 'missed', 'consisten', 'productiv', 'week']);
  var wantsExpenses = matchesAny_(text, ['expense', 'spend', 'money', 'financ', 'income', 'budget', 'balance']);
  var wantsJournal = matchesAny_(text, ['journal', 'mood', 'reflect', 'feel']);

  if (!wantsTasks && !wantsHabits && !wantsExpenses && !wantsJournal) {
    wantsTasks = true;
    wantsHabits = true;
    wantsExpenses = true;
  }

  if (wantsTasks) {
    context.tasks = summarizeTasksForAi_();
    usedData.push('tasks');
  }
  if (wantsHabits) {
    context.habits = summarizeHabitsForAi_();
    usedData.push('habits');
  }
  if (wantsExpenses) {
    context.finance = summarizeFinanceForAi_();
    usedData.push('expenses');
  }
  if (wantsJournal) {
    context.journal = summarizeJournalForAi_();
    usedData.push('journal');
  }

  return {
    usedData: usedData,
    payload: context
  };
}

function summarizeTasksForAi_() {
  var tasks = readSheetObjects_(SHEETS.TASKS);
  return {
    total: tasks.length,
    pending: tasks.filter(function (task) { return String(task.status) !== 'Completed'; }).length,
    completed: tasks.filter(function (task) { return String(task.status) === 'Completed'; }).length,
    overdue: tasks.filter(function (task) {
      var due = normalizeIsoDate_(task.due_date);
      return due && String(task.status) !== 'Completed' && due < today_();
    }).map(function (task) {
      return { title: task.title, priority: task.priority, due_date: normalizeIsoDate_(task.due_date), status: task.status };
    }).slice(0, 12),
    open: tasks.filter(function (task) {
      return String(task.status) !== 'Completed';
    }).map(function (task) {
      return {
        title: task.title,
        priority: task.priority,
        due_date: normalizeIsoDate_(task.due_date),
        status: task.status
      };
    }).slice(0, 20)
  };
}

function summarizeHabitsForAi_() {
  var habits = readSheetObjects_(SHEETS.HABITS).filter(function (habit) {
    return isTruthy_(habit.is_active) || String(habit.is_active) === '';
  });
  var logs = readSheetObjects_(SHEETS.HABIT_LOGS);
  var weekStart = startOfWeek_(today_());

  return habits.slice(0, 20).map(function (habit) {
    var habitLogs = logs.filter(function (log) {
      return String(log.habit_id) === String(habit.habit_id);
    });
    var weekCompleted = habitLogs.filter(function (log) {
      var date = normalizeIsoDate_(log.log_date);
      return date >= weekStart && date <= today_() && isTruthy_(log.completed);
    }).length;
    return {
      name: habit.name,
      category: habit.category,
      frequency: habit.target_frequency,
      completedThisWeek: weekCompleted
    };
  });
}

function summarizeFinanceForAi_() {
  var month = monthKey_(today_());
  var rows = readSheetObjects_(SHEETS.EXPENSES).filter(function (entry) {
    return monthKey_(entry.date) === month;
  });
  var income = 0;
  var expenses = 0;
  var byCategory = {};

  rows.forEach(function (entry) {
    var amount = toNumber_(entry.amount);
    if (String(entry.type) === 'Income') {
      income += amount;
    } else {
      expenses += amount;
      var category = entry.category || 'Other';
      byCategory[category] = (byCategory[category] || 0) + amount;
    }
  });

  return {
    month: month,
    income: income,
    expenses: expenses,
    balance: income - expenses,
    byCategory: byCategory,
    recent: rows.slice(-8).map(function (entry) {
      return {
        date: normalizeIsoDate_(entry.date),
        type: entry.type,
        category: entry.category,
        amount: toNumber_(entry.amount),
        description: entry.description
      };
    })
  };
}

function summarizeJournalForAi_() {
  return readSheetObjects_(SHEETS.JOURNAL)
    .sort(function (a, b) {
      return String(normalizeIsoDate_(b.date)).localeCompare(String(normalizeIsoDate_(a.date)));
    })
    .slice(0, 5)
    .map(function (entry) {
      return {
        date: normalizeIsoDate_(entry.date),
        mood: entry.mood,
        title: entry.title
      };
    });
}

function callGemini_(config, prompt, context) {
  var url = GEMINI_API_BASE + encodeURIComponent(config.model) + ':generateContent';
  var body = {
    systemInstruction: {
      parts: [{
        text: [
          'You are LifeOS, a personal productivity assistant.',
          'Use only the provided LifeOS data. Do not invent tasks, habits, money figures, or journal entries.',
          'If data is missing, say so clearly.',
          'Give practical, concise advice.',
          'Never claim that you changed any records. The user must confirm any database change in the app.'
        ].join(' ')
      }]
    },
    contents: [{
      role: 'user',
      parts: [{
        text: 'User request:\n' + prompt + '\n\nLifeOS data:\n' + JSON.stringify(context.payload)
      }]
    }],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 1024
    }
  };

  var response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': config.apiKey
    },
    payload: JSON.stringify(body),
    muteHttpExceptions: true
  });

  var status = response.getResponseCode();
  var raw = response.getContentText();
  var parsed = {};
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    parsed = {};
  }

  if (status === 429) {
    throw new Error('Gemini quota limit reached. Try again later.');
  }
  if (status === 401 || status === 403) {
    throw new Error('Gemini rejected the API key. Check Script Properties.');
  }
  if (status < 200 || status >= 300) {
    var apiMessage = parsed.error && parsed.error.message ? parsed.error.message : 'Gemini request failed.';
    throw new Error(apiMessage);
  }

  var text = extractGeminiText_(parsed);
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return text;
}

function extractGeminiText_(parsed) {
  var candidates = parsed && parsed.candidates ? parsed.candidates : [];
  if (!candidates.length || !candidates[0].content || !candidates[0].content.parts) {
    return '';
  }
  return candidates[0].content.parts.map(function (part) {
    return part.text || '';
  }).join('\n').trim();
}

function matchesAny_(text, terms) {
  for (var i = 0; i < terms.length; i++) {
    if (text.indexOf(terms[i]) !== -1) {
      return true;
    }
  }
  return false;
}
