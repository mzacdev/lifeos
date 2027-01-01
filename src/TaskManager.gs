var TASK_STATUSES = ['Pending', 'In Progress', 'Completed'];
var TASK_PRIORITIES = ['Low', 'Medium', 'High'];

function getTasks(filters) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    filters = filters || {};
    return withDataCacheMode_(filters, function () {
      var tasks = readSheetObjects_(SHEETS.TASKS).map(decorateTask_);
      return ok_('Tasks loaded.', filterTasks_(tasks, filters));
    });
  } catch (error) {
    return handleError_(error);
  }
}

function createTask(payload) {
  try {
    assertAuthorized_();
    var task = withLock_(function () {
      initializeDatabase_();
      var data = validateTaskPayload_(payload, false);
      var now = nowIso_();
      var record = {
        task_id: newId_('task'),
        title: data.title,
        description: data.description,
        priority: data.priority,
        due_date: data.due_date,
        status: data.status,
        created_at: now,
        updated_at: now,
        calendar_event_id: ''
      };
      appendRecord_(SHEETS.TASKS, record);
      return decorateTask_(trySyncTaskDeadline_(record));
    });
    var createdMessage = task.due_date && task.calendar_event_id
      ? 'Task created and added to Calendar.'
      : 'Task created successfully.';
    return ok_(createdMessage, task);
  } catch (error) {
    return handleError_(error);
  }
}

function updateTask(payload) {
  try {
    assertAuthorized_();
    var task = withLock_(function () {
      initializeDatabase_();
      var data = validateTaskPayload_(payload, true);
      var existing = findRecordById_(SHEETS.TASKS, 'task_id', data.task_id);
      if (!existing) {
        throw new Error('Task not found.');
      }
      var updated = updateRecordById_(SHEETS.TASKS, 'task_id', data.task_id, {
        title: data.title,
        description: data.description,
        priority: data.priority,
        due_date: data.due_date,
        status: data.status,
        updated_at: nowIso_()
      });
      return decorateTask_(trySyncTaskDeadline_(updated));
    });
    var updatedMessage = task.due_date && task.calendar_event_id
      ? 'Task updated and Calendar synced.'
      : 'Task updated successfully.';
    return ok_(updatedMessage, task);
  } catch (error) {
    return handleError_(error);
  }
}

function deleteTask(taskId) {
  try {
    assertAuthorized_();
    withLock_(function () {
      initializeDatabase_();
      var id = sanitizeText_(taskId, 80);
      if (!id) {
        throw new Error('Task ID is required.');
      }
      var existing = findRecordById_(SHEETS.TASKS, 'task_id', id);
      if (!existing) {
        throw new Error('Task not found.');
      }
      var eventId = sanitizeText_(existing.calendar_event_id, 200);
      deleteRecordById_(SHEETS.TASKS, 'task_id', id);
      if (eventId) {
        tryDeleteLinkedCalendarEvent_(eventId);
      }
    });
    return ok_('Task deleted successfully.', { task_id: taskId });
  } catch (error) {
    return handleError_(error);
  }
}

function completeTask(taskId) {
  try {
    assertAuthorized_();
    var task = withLock_(function () {
      initializeDatabase_();
      var id = sanitizeText_(taskId, 80);
      if (!id) {
        throw new Error('Task ID is required.');
      }
      var existing = findRecordById_(SHEETS.TASKS, 'task_id', id);
      if (!existing) {
        throw new Error('Task not found.');
      }
      var updated = updateRecordById_(SHEETS.TASKS, 'task_id', id, {
        status: 'Completed',
        updated_at: nowIso_()
      });
      return decorateTask_(trySyncTaskDeadline_(updated, { onlyIfLinked: true }));
    });
    return ok_('Task marked as completed.', task);
  } catch (error) {
    return handleError_(error);
  }
}

function updateTaskPriority(taskId, priority) {
  try {
    assertAuthorized_();
    var task = withLock_(function () {
      initializeDatabase_();
      var id = sanitizeText_(taskId, 80);
      var nextPriority = sanitizeText_(priority, 20);
      if (!id) {
        throw new Error('Task ID is required.');
      }
      if (TASK_PRIORITIES.indexOf(nextPriority) === -1) {
        throw new Error('Priority must be Low, Medium, or High.');
      }
      var existing = findRecordById_(SHEETS.TASKS, 'task_id', id);
      if (!existing) {
        throw new Error('Task not found.');
      }
      var updated = updateRecordById_(SHEETS.TASKS, 'task_id', id, {
        priority: nextPriority,
        updated_at: nowIso_()
      });
      return decorateTask_(trySyncTaskDeadline_(updated, { onlyIfLinked: true }));
    });
    return ok_('Task priority updated.', task);
  } catch (error) {
    return handleError_(error);
  }
}

function validateTaskPayload_(payload, requireId) {
  payload = payload || {};
  var taskId = sanitizeText_(payload.task_id, 80);
  var title = sanitizeText_(payload.title, 120);
  var description = sanitizeText_(payload.description, 2000);
  var priority = sanitizeText_(payload.priority, 20) || 'Medium';
  var status = sanitizeText_(payload.status, 20) || 'Pending';
  var dueDate = sanitizeText_(payload.due_date, 20);

  if (requireId && !taskId) {
    throw new Error('Task ID is required.');
  }
  if (!title) {
    throw new Error('Task title is required.');
  }
  if (TASK_PRIORITIES.indexOf(priority) === -1) {
    throw new Error('Priority must be Low, Medium, or High.');
  }
  if (TASK_STATUSES.indexOf(status) === -1) {
    throw new Error('Status must be Pending, In Progress, or Completed.');
  }
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    throw new Error('Due date must use YYYY-MM-DD.');
  }

  return {
    task_id: taskId,
    title: title,
    description: description,
    priority: priority,
    status: status,
    due_date: dueDate
  };
}

function decorateTask_(task) {
  var dueDate = formatDate_(task.due_date);
  var status = String(task.status || 'Pending');
  var overdue = Boolean(dueDate && status !== 'Completed' && dueDate < today_());
  return {
    task_id: task.task_id,
    title: task.title,
    description: task.description || '',
    priority: task.priority || 'Medium',
    due_date: dueDate,
    status: status,
    created_at: task.created_at || '',
    updated_at: task.updated_at || '',
    calendar_event_id: task.calendar_event_id || '',
    overdue: overdue
  };
}

function filterTasks_(tasks, filters) {
  var query = sanitizeText_(filters.query, 120).toLowerCase();
  var status = sanitizeText_(filters.status, 20);
  var priority = sanitizeText_(filters.priority, 20);
  var overdueOnly = String(filters.overdueOnly) === 'true' || filters.overdueOnly === true;

  return tasks.filter(function (task) {
    if (status && task.status !== status) {
      return false;
    }
    if (priority && task.priority !== priority) {
      return false;
    }
    if (overdueOnly && !task.overdue) {
      return false;
    }
    if (!query) {
      return true;
    }
    var haystack = (task.title + ' ' + task.description).toLowerCase();
    return haystack.indexOf(query) !== -1;
  }).sort(function (a, b) {
    if (a.overdue !== b.overdue) {
      return a.overdue ? -1 : 1;
    }
    if (a.status === 'Completed' && b.status !== 'Completed') {
      return 1;
    }
    if (a.status !== 'Completed' && b.status === 'Completed') {
      return -1;
    }
    return String(a.due_date || '9999-99-99').localeCompare(String(b.due_date || '9999-99-99'));
  });
}
