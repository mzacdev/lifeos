var JOURNAL_MOODS = ['Happy', 'Productive', 'Neutral', 'Tired', 'Stressed', 'Motivated'];

function getJournalData(filters) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();

    filters = filters || {};
    return withDataCacheMode_(filters, function () {
      return loadJournalData_(filters);
    });
  } catch (error) {
    return handleError_(error);
  }
}

function loadJournalData_(filters) {
    var query = sanitizeText_(filters.query, 120).toLowerCase();
    var mood = sanitizeText_(filters.mood, 40);
    var month = isValidMonthKey_(filters.month) ? filters.month : monthKey_(today_());

    var entries = readSheetObjects_(SHEETS.JOURNAL).map(decorateJournal_);
    var monthEntries = entries.filter(function (entry) {
      return monthKey_(entry.date) === month;
    });

    var visible = entries.filter(function (entry) {
      if (mood && entry.mood !== mood) {
        return false;
      }
      if (filters.monthOnly && monthKey_(entry.date) !== month) {
        return false;
      }
      if (!query) {
        return true;
      }
      var haystack = (entry.title + ' ' + entry.content + ' ' + entry.mood).toLowerCase();
      return haystack.indexOf(query) !== -1;
    }).sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date)) || String(b.updated_at).localeCompare(String(a.updated_at));
    });

    return ok_('Journal loaded.', {
      month: month,
      entries: visible,
      overview: buildJournalOverview_(monthEntries, month)
    });
}

function createJournalEntry(payload) {
  try {
    assertAuthorized_();
    var entry = withLock_(function () {
      initializeDatabase_();
      var data = validateJournalPayload_(payload, false);
      var now = nowIso_();
      var record = {
        journal_id: newId_('journal'),
        date: data.date,
        mood: data.mood,
        title: data.title,
        content: data.content,
        created_at: now,
        updated_at: now
      };
      appendRecord_(SHEETS.JOURNAL, record);
      return decorateJournal_(record);
    });
    return ok_('Journal entry created successfully.', entry);
  } catch (error) {
    return handleError_(error);
  }
}

function updateJournalEntry(payload) {
  try {
    assertAuthorized_();
    var entry = withLock_(function () {
      initializeDatabase_();
      var data = validateJournalPayload_(payload, true);
      var existing = findRecordById_(SHEETS.JOURNAL, 'journal_id', data.journal_id);
      if (!existing) {
        throw new Error('Journal entry not found.');
      }
      return decorateJournal_(updateRecordById_(SHEETS.JOURNAL, 'journal_id', data.journal_id, {
        date: data.date,
        mood: data.mood,
        title: data.title,
        content: data.content,
        updated_at: nowIso_()
      }));
    });
    return ok_('Journal entry updated successfully.', entry);
  } catch (error) {
    return handleError_(error);
  }
}

function deleteJournalEntry(journalId) {
  try {
    assertAuthorized_();
    withLock_(function () {
      initializeDatabase_();
      var id = sanitizeText_(journalId, 80);
      if (!id) {
        throw new Error('Journal ID is required.');
      }
      deleteRecordById_(SHEETS.JOURNAL, 'journal_id', id);
    });
    return ok_('Journal entry deleted successfully.', { journal_id: journalId });
  } catch (error) {
    return handleError_(error);
  }
}

function validateJournalPayload_(payload, requireId) {
  payload = payload || {};
  var journalId = sanitizeText_(payload.journal_id, 80);
  var date = normalizeIsoDate_(payload.date) || today_();
  var mood = sanitizeText_(payload.mood, 40) || 'Neutral';
  var title = sanitizeText_(payload.title, 120);
  var content = sanitizeText_(payload.content, 8000);

  if (requireId && !journalId) {
    throw new Error('Journal ID is required.');
  }
  if (!isIsoDate_(date)) {
    throw new Error('Date must use YYYY-MM-DD.');
  }
  if (JOURNAL_MOODS.indexOf(mood) === -1) {
    throw new Error('Choose a valid mood.');
  }
  if (!title) {
    throw new Error('Journal title is required.');
  }
  if (!content) {
    throw new Error('Journal content is required.');
  }

  return {
    journal_id: journalId,
    date: date,
    mood: mood,
    title: title,
    content: content
  };
}

function decorateJournal_(entry) {
  return {
    journal_id: entry.journal_id,
    date: normalizeIsoDate_(entry.date),
    mood: entry.mood || 'Neutral',
    title: entry.title || '',
    content: entry.content || '',
    created_at: entry.created_at || '',
    updated_at: entry.updated_at || ''
  };
}

function buildJournalOverview_(entries, month) {
  var moodCounts = {};
  JOURNAL_MOODS.forEach(function (mood) {
    moodCounts[mood] = 0;
  });

  var days = {};
  var moodsByDate = {};
  entries.forEach(function (entry) {
    moodCounts[entry.mood] = (moodCounts[entry.mood] || 0) + 1;
    days[entry.date] = (days[entry.date] || 0) + 1;
    var current = moodsByDate[entry.date];
    if (!current || String(entry.updated_at || entry.created_at || '') >= String(current.stamp || '')) {
      moodsByDate[entry.date] = {
        mood: entry.mood || 'Neutral',
        stamp: entry.updated_at || entry.created_at || ''
      };
    }
  });

  return {
    month: month,
    totalEntries: entries.length,
    daysWritten: Object.keys(days).length,
    moods: JOURNAL_MOODS.map(function (mood) {
      return { label: mood, value: moodCounts[mood] || 0 };
    }),
    days: monthDates_(month).map(function (date) {
      return {
        date: date,
        count: days[date] || 0,
        mood: moodsByDate[date] ? moodsByDate[date].mood : ''
      };
    })
  };
}
