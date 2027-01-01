var AI_LOG_MAX_ROWS_ = 400;
var AI_LOG_ANSWER_MAX_ = 4000;
var AI_LOG_ACTIONS_MAX_ = 20000;

function getAiLogs() {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    var rows = readAiLogs_();
    var logs = rows.slice().reverse().slice(0, 30).map(publicAiLog_);
    return ok_('AI logs loaded.', {
      logs: logs,
      stats: summarizeAiLogs_(rows)
    });
  } catch (error) {
    return handleError_(error);
  }
}

function cancelPromptProposal(payload) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    payload = payload || {};
    var proposalId = sanitizeText_(payload.proposalId, 80);
    if (proposalId) {
      removePromptProposal_(proposalId);
      markAiPromptOutcome_(proposalId, 'cancelled');
    }
    logAiEvent_({
      source: 'assistant',
      event: 'cancel',
      prompt: sanitizeText_(payload.prompt, 2000),
      kind: 'cancel',
      answer: 'Proposed changes discarded.',
      proposalId: proposalId,
      geminiCalled: false,
      outcome: 'cancelled'
    });
    return ok_('Proposed changes discarded.', { proposalId: proposalId });
  } catch (error) {
    return handleError_(error);
  }
}

function logLocalAssistantAction(payload) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    payload = payload || {};
    logAiEvent_({
      source: 'assistant',
      event: 'local',
      prompt: sanitizeText_(payload.prompt, 2000),
      kind: 'local',
      answer: sanitizeText_(payload.answer, AI_LOG_ANSWER_MAX_) || 'Google action opened without Gemini.',
      geminiCalled: false,
      outcome: 'local'
    });
    return ok_('Local assistant action logged.', { geminiCalled: false });
  } catch (error) {
    return handleError_(error);
  }
}

function readAiLogs_() {
  try {
    return readSheetObjects_(SHEETS.AI_LOGS);
  } catch (error) {
    return [];
  }
}

function publicAiLog_(row) {
  var labels = [];
  try {
    var actions = row.actions_json ? JSON.parse(row.actions_json) : [];
    labels = (actions || []).map(function (action) {
      return action.label || '';
    }).filter(Boolean);
  } catch (error) {
    labels = [];
  }
  return {
    logId: row.log_id,
    createdAt: row.created_at,
    source: row.source,
    event: row.event,
    prompt: row.prompt,
    kind: row.kind,
    answer: sanitizeText_(row.answer, 280),
    labels: labels,
    geminiCalled: isTruthy_(row.gemini_called),
    reusedFrom: row.reused_from || '',
    outcome: row.outcome,
    model: row.model
  };
}

function summarizeAiLogs_(rows) {
  var stats = {
    total: rows.length,
    prompts: 0,
    geminiCalls: 0,
    reused: 0,
    confirmed: 0,
    cancelled: 0
  };
  rows.forEach(function (row) {
    if (String(row.event) === 'prompt' || String(row.event) === 'insight') {
      stats.prompts += 1;
    }
    if (isTruthy_(row.gemini_called)) {
      stats.geminiCalls += 1;
    }
    if (String(row.reused_from || '')) {
      stats.reused += 1;
    }
    if (String(row.event) === 'apply' && String(row.outcome) === 'applied') {
      stats.confirmed += 1;
    }
    if (String(row.event) === 'cancel') {
      stats.cancelled += 1;
    }
  });
  return stats;
}

function normalizePromptKey_(prompt) {
  return sanitizeText_(prompt, 2000).toLowerCase().replace(/\s+/g, ' ');
}

function fingerprintAiContext_(payload) {
  return sha256Hex_(JSON.stringify(payload || {}));
}

function sha256Hex_(text) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text || ''), Utilities.Charset.UTF_8);
  return digest.map(function (byte) {
    var value = byte < 0 ? byte + 256 : byte;
    var hex = value.toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

function findReusableAiLog_(promptKey, fingerprint, source) {
  var rows = readAiLogs_();
  for (var i = rows.length - 1; i >= 0; i--) {
    var row = rows[i];
    if (String(row.prompt_key) !== String(promptKey)) {
      continue;
    }
    if (String(row.fingerprint) !== String(fingerprint)) {
      continue;
    }
    if (source && String(row.source) !== String(source)) {
      continue;
    }
    if (String(row.event) !== 'prompt' && String(row.event) !== 'insight') {
      continue;
    }
    var kind = String(row.kind || '');
    if (kind === 'error' || kind === 'cancel' || kind === 'apply') {
      continue;
    }
    if (String(row.outcome) === 'applied' || String(row.outcome) === 'failed') {
      continue;
    }
    if (!sanitizeText_(row.answer, AI_LOG_ANSWER_MAX_) && kind !== 'write') {
      continue;
    }
    return row;
  }
  return null;
}

function recentConfirmedActionsForAi_() {
  var rows = readAiLogs_();
  var recent = [];
  for (var i = rows.length - 1; i >= 0 && recent.length < 5; i--) {
    var row = rows[i];
    if (String(row.event) !== 'apply' || String(row.outcome) !== 'applied') {
      continue;
    }
    recent.push({
      prompt: sanitizeText_(row.prompt, 180),
      result: sanitizeText_(row.answer, 180)
    });
  }
  return recent;
}

function reuseStoredWriteProposal_(log) {
  var actions = [];
  try {
    actions = log.actions_json ? JSON.parse(log.actions_json) : [];
  } catch (error) {
    return null;
  }
  if (!actions.length) {
    return null;
  }
  var ready = [];
  try {
    for (var i = 0; i < actions.length; i++) {
      var checked = revalidateStoredAction_(actions[i]);
      ready.push({
        module: actions[i].module,
        action: actions[i].action,
        payload: checked.payload,
        label: actions[i].label || checked.label,
        destructive: Boolean(actions[i].destructive)
      });
    }
  } catch (error) {
    return null;
  }
  var proposal = {
    proposalId: newId_('proposal'),
    answer: sanitizeText_(log.answer, AI_LOG_ANSWER_MAX_) || 'Review these proposed changes.',
    actions: ready,
    destructive: ready.some(function (action) {
      return action.destructive;
    })
  };
  return proposal;
}

function logAiEvent_(entry) {
  try {
    ensureAiLogSheet_();
    var record = {
      log_id: newId_('ailog'),
      created_at: nowIso_(),
      source: sanitizeText_(entry.source, 40) || 'assistant',
      event: sanitizeText_(entry.event, 40) || 'prompt',
      prompt: sanitizeText_(entry.prompt, 2000),
      prompt_key: sanitizeText_(entry.promptKey || normalizePromptKey_(entry.prompt), 2000),
      fingerprint: sanitizeText_(entry.fingerprint, 80),
      kind: sanitizeText_(entry.kind, 40),
      answer: sanitizeText_(entry.answer, AI_LOG_ANSWER_MAX_),
      actions_json: sanitizeText_(entry.actionsJson, AI_LOG_ACTIONS_MAX_),
      proposal_id: sanitizeText_(entry.proposalId, 80),
      gemini_called: entry.geminiCalled ? 'true' : 'false',
      reused_from: sanitizeText_(entry.reusedFrom, 80),
      outcome: sanitizeText_(entry.outcome, 40),
      model: sanitizeText_(entry.model, 80),
      used_data: sanitizeText_(entry.usedData, 120)
    };
    withLock_(function () {
      appendAiLogRecord_(record);
      pruneAiLogs_();
    });
    return record.log_id;
  } catch (error) {
    return '';
  }
}

function markAiPromptOutcome_(proposalId, outcome) {
  if (!proposalId) {
    return;
  }
  try {
    var rows = readAiLogs_();
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i].proposal_id) === String(proposalId) && String(rows[i].event) === 'prompt') {
        updateAiLogOutcome_(rows[i], outcome);
        return;
      }
    }
  } catch (error) {
    // Outcome tracking is diagnostic only.
  }
}

function updateAiLogOutcome_(row, outcome) {
  var headers = SCHEMA.AI_LOGS;
  var next = {};
  headers.forEach(function (header) {
    next[header] = header === 'outcome' ? outcome : row[header];
  });
  var values = headers.map(function (header) {
    return next[header] === undefined ? '' : next[header];
  });
  withLock_(function () {
    getSheet_(SHEETS.AI_LOGS).getRange(row._row, 1, 1, headers.length).setValues([values]);
  });
}

function ensureAiLogSheet_() {
  var spreadsheet = getSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(SHEETS.AI_LOGS);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEETS.AI_LOGS);
  }
  ensureHeaders_(sheet, SCHEMA.AI_LOGS);
}

function appendAiLogRecord_(record) {
  var headers = SCHEMA.AI_LOGS;
  var sheet = getSheet_(SHEETS.AI_LOGS);
  var row = headers.map(function (header) {
    return record[header] === undefined ? '' : record[header];
  });
  sheet.appendRow(row);
  return record;
}

function pruneAiLogs_() {
  var sheet = getSheet_(SHEETS.AI_LOGS);
  var lastRow = sheet.getLastRow();
  var extra = lastRow - 1 - AI_LOG_MAX_ROWS_;
  if (extra > 0) {
    sheet.deleteRows(2, extra);
  }
}
