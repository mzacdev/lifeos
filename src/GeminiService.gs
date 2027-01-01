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
    var promptKey = normalizePromptKey_(prompt);
    var fingerprint = fingerprintAiContext_(context.payload);
    if (!isTruthy_(payload.forceRefresh)) {
      var reused = findReusableAiLog_(promptKey, fingerprint, 'dashboard_insight');
      if (reused && sanitizeText_(reused.answer, 8000)) {
        logAiEvent_({
          source: 'dashboard_insight',
          event: 'insight',
          prompt: prompt,
          promptKey: promptKey,
          fingerprint: fingerprint,
          kind: 'insight',
          answer: reused.answer,
          geminiCalled: false,
          reusedFrom: reused.log_id,
          outcome: 'reused',
          model: config.model,
          usedData: (context.usedData || []).join(',')
        });
        return ok_('Assistant response ready.', {
          prompt: prompt,
          answer: reused.answer,
          model: config.model,
          usedData: context.usedData,
          reused: true,
          geminiCalled: false
        });
      }
    }

    var answer = callGemini_(config, prompt, context);
    logAiEvent_({
      source: 'dashboard_insight',
      event: 'insight',
      prompt: prompt,
      promptKey: promptKey,
      fingerprint: fingerprint,
      kind: 'insight',
      answer: answer,
      geminiCalled: true,
      outcome: 'advised',
      model: config.model,
      usedData: (context.usedData || []).join(',')
    });

    return ok_('Assistant response ready.', {
      prompt: prompt,
      answer: answer,
      model: config.model,
      usedData: context.usedData,
      reused: false,
      geminiCalled: true
    });
  } catch (error) {
    logAiEvent_({
      source: 'dashboard_insight',
      event: 'insight',
      prompt: payload && payload.prompt,
      kind: 'error',
      answer: error && error.message ? String(error.message) : 'Insight request failed.',
      geminiCalled: true,
      outcome: 'failed'
    });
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
  return requestGemini_(config, {
    systemText: [
      'You are LifeOS, a personal productivity assistant.',
      'Use only the provided LifeOS data. Do not invent tasks, habits, money figures, or journal entries.',
      'If data is missing, say so clearly.',
      'Give practical, concise advice.',
      'Never claim that you changed any records. The user must confirm any database change in the app.'
    ].join(' '),
    userText: 'User request:\n' + prompt + '\n\nLifeOS data:\n' + JSON.stringify(context.payload),
    temperature: 0.4,
    maxOutputTokens: 1024,
    jsonMode: false
  });
}

function callGeminiJson_(config, prompt, catalog) {
  var text = requestGemini_(config, {
    systemText: [
      'You are LifeOS. Return JSON only.',
      'intent must be advise, clarify, or write.',
      'Use advise for questions and put a concise markdown answer in answer.',
      'Use clarify when a write is vague, unmatched, or ambiguous, and explain what is missing in answer.',
      'Use write only for proposed Task, Habit, Expense, Journal, or Calendar event changes.',
      'A write may contain 1 to 5 actions. Each action needs module, action, and fields or match.',
      'Modules: tasks, habits, expenses, journal, calendar.',
      'Actions: create, update, delete, complete, archive. Calendar supports create only.',
      'For a calendar create, use module calendar, action create, and fields title, date, description, start_time, and end_time. Omit times for an all-day event. Times must be HH:mm.',
      'If a calendar create is missing the title or date, use clarify and ask for the missing details.',
      'For a habit check-in, use module habits and action complete. Match the habit and set fields.log_date. Use fields.completed false only to undo a check-in.',
      'Use only IDs from the catalog. Never invent IDs, amounts, or records.',
      'Dates must be YYYY-MM-DD. Resolve today, tomorrow, yesterday, and weekdays using the provided today value.',
      'Return only changed fields. Do not claim that any record was already changed.',
      'The user must confirm before LifeOS writes anything.',
      'If recentConfirmed is present, reuse the same mapping style for similar prompts.'
    ].join(' '),
    userText: 'User request:\n' + prompt + '\n\nLifeOS catalog:\n' + JSON.stringify(catalog),
    temperature: 0.2,
    maxOutputTokens: 768,
    jsonMode: true
  });
  return parseGeminiJson_(text);
}

function requestGemini_(config, options) {
  var url = GEMINI_API_BASE + encodeURIComponent(config.model) + ':generateContent';
  var generationConfig = {
    temperature: options.temperature,
    maxOutputTokens: options.maxOutputTokens
  };
  if (options.jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }

  var body = {
    systemInstruction: {
      parts: [{ text: options.systemText }]
    },
    contents: [{
      role: 'user',
      parts: [{ text: options.userText }]
    }],
    generationConfig: generationConfig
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

function parseGeminiJson_(text) {
  var raw = String(text || '').trim();
  if (raw.indexOf('```') === 0) {
    raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    var start = raw.indexOf('{');
    var end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(raw.substring(start, end + 1));
    }
    throw new Error('Gemini returned an unreadable proposal. Try a simpler prompt.');
  }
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
