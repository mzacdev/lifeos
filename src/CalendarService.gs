function getCalendarData(filters) {
  try {
    assertAuthorized_();
    ensureDatabaseReady_();
    requireService_(probeCalendar_, 'Calendar');

    filters = filters || {};
    var startDate = normalizeIsoDate_(filters.startDate) || today_();
    var endDate = normalizeIsoDate_(filters.endDate) || shiftDate_(today_(), 7);
    if (!isIsoDate_(startDate) || !isIsoDate_(endDate)) {
      throw new Error('Calendar dates must use YYYY-MM-DD.');
    }
    if (endDate < startDate) {
      throw new Error('Calendar end date must be on or after the start date.');
    }

    var cacheKey = dataCacheKey_('cal_' + today_() + '_' + startDate + '_' + endDate);
    if (!shouldSkipDataCache_(filters)) {
      var cached = getCachedJson_(cacheKey);
      if (cached) {
        return ok_('Calendar loaded.', cached);
      }
    }

    var events = listCalendarEvents_(startDate, endDate);
    var todayEvents = events.filter(function (event) {
      return event.date === today_() || event.end_date === today_() || (event.date <= today_() && event.end_date >= today_());
    });
    var tomorrow = shiftDate_(today_(), 1);
    var upcomingEvents = events.filter(function (event) {
      var eventEnd = event.end_date || event.date;
      return event.date <= tomorrow && eventEnd >= today_();
    });

    var payload = {
      today: today_(),
      tomorrow: tomorrow,
      startDate: startDate,
      endDate: endDate,
      calendarName: CalendarApp.getDefaultCalendar().getName(),
      events: events,
      todayEvents: todayEvents,
      upcomingEvents: upcomingEvents
    };
    putCachedJson_(cacheKey, payload, 120);
    return ok_('Calendar loaded.', payload);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Calendar'));
  }
}

function createCalendarEvent(payload) {
  try {
    assertAuthorized_();
    var event = withLock_(function () {
      initializeDatabase_();
      requireService_(probeCalendar_, 'Calendar');
      var data = validateCalendarPayload_(payload, false);
      var created = decorateCalendarEvent_(writeCalendarEvent_(null, data));
      invalidateDataCache_();
      return created;
    });
    return ok_('Calendar event created.', event);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Calendar'));
  }
}

function updateCalendarEvent(payload) {
  try {
    assertAuthorized_();
    var event = withLock_(function () {
      initializeDatabase_();
      requireService_(probeCalendar_, 'Calendar');
      var data = validateCalendarPayload_(payload, true);
      var existing = findCalendarEvent_(data.event_id);
      if (!existing) {
        throw new Error('Calendar event not found.');
      }
      var updatedEvent = decorateCalendarEvent_(writeCalendarEvent_(existing, data));
      invalidateDataCache_();
      return updatedEvent;
    });
    return ok_('Calendar event updated.', event);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Calendar'));
  }
}

function deleteCalendarEvent(eventId) {
  try {
    assertAuthorized_();
    var deleted = withLock_(function () {
      initializeDatabase_();
      requireService_(probeCalendar_, 'Calendar');
      var id = sanitizeText_(eventId, 200);
      if (!id) {
        throw new Error('Calendar event ID is required.');
      }
      var existing = findCalendarEvent_(id);
      if (!existing) {
        throw new Error('Calendar event not found.');
      }
      var title = existing.getTitle() || 'Untitled event';
      existing.deleteEvent();
      clearTaskCalendarLinks_(id);
      invalidateDataCache_();
      return { event_id: id, title: title };
    });
    return ok_('Calendar event deleted.', deleted);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Calendar'));
  }
}

function syncTaskDeadline(taskId) {
  try {
    assertAuthorized_();
    var result = withLock_(function () {
      initializeDatabase_();
      requireService_(probeCalendar_, 'Calendar');

      var id = sanitizeText_(taskId, 80);
      if (!id) {
        throw new Error('Task ID is required.');
      }

      var task = findRecordById_(SHEETS.TASKS, 'task_id', id);
      if (!task) {
        throw new Error('Task not found.');
      }

      var dueDate = normalizeIsoDate_(task.due_date);
      if (!dueDate) {
        throw new Error('Set a deadline before adding this task to Calendar.');
      }

      var synced = syncTaskDeadlineRecord_(task);
      var calendarEvent = findCalendarEvent_(synced.calendar_event_id);
      return {
        task: decorateTask_(synced),
        event: calendarEvent ? decorateCalendarEvent_(calendarEvent) : null
      };
    });

    return ok_('Task deadline synced to Calendar.', result);
  } catch (error) {
    return handleError_(mapIntegrationError_(error, 'Calendar'));
  }
}

function trySyncTaskDeadline_(task, options) {
  options = options || {};
  try {
    var dueDate = normalizeIsoDate_(task && task.due_date);
    var linked = sanitizeText_(task && task.calendar_event_id, 200);
    if (!dueDate) {
      return linked ? unsyncTaskDeadlineRecord_(task) : task;
    }
    if (options.onlyIfLinked && !linked) {
      return task;
    }
    return syncTaskDeadlineRecord_(task);
  } catch (error) {
    return task;
  }
}

function syncTaskDeadlineRecord_(task) {
  var id = sanitizeText_(task && task.task_id, 80);
  if (!id) {
    throw new Error('Task ID is required.');
  }

  var dueDate = normalizeIsoDate_(task.due_date);
  if (!dueDate) {
    throw new Error('Set a deadline before adding this task to Calendar.');
  }

  requireService_(probeCalendar_, 'Calendar');
  var existing = findCalendarEvent_(task.calendar_event_id);
  var calendarEvent = writeCalendarEvent_(existing, buildTaskCalendarPayload_(task, dueDate));
  return updateRecordById_(SHEETS.TASKS, 'task_id', id, {
    calendar_event_id: calendarEvent.getId(),
    updated_at: nowIso_()
  });
}

function unsyncTaskDeadlineRecord_(task) {
  var id = sanitizeText_(task && task.task_id, 80);
  var eventId = sanitizeText_(task && task.calendar_event_id, 200);
  if (!id) {
    return task;
  }
  if (eventId) {
    tryDeleteLinkedCalendarEvent_(eventId);
  }
  if (!eventId && !task.calendar_event_id) {
    return task;
  }
  return updateRecordById_(SHEETS.TASKS, 'task_id', id, {
    calendar_event_id: '',
    updated_at: nowIso_()
  });
}

function buildTaskCalendarPayload_(task, dueDate) {
  var id = sanitizeText_(task.task_id, 80);
  return {
    title: 'Task: ' + sanitizeText_(task.title, 120),
    description: [
      sanitizeText_(task.description, 2000),
      'LifeOS task ' + id,
      'Priority: ' + (task.priority || 'Medium'),
      'Status: ' + (task.status || 'Pending')
    ].filter(function (line) {
      return Boolean(line);
    }).join('\n'),
    date: dueDate,
    start_time: '',
    end_time: '',
    all_day: true
  };
}

function listCalendarEvents_(startDate, endDate) {
  var calendar = CalendarApp.getDefaultCalendar();
  var events = calendar.getEvents(startOfDay_(startDate), startOfNextDay_(endDate));
  return events.map(decorateCalendarEvent_).sort(function (a, b) {
    return String(a.date + a.start_time).localeCompare(String(b.date + b.start_time));
  });
}

function getTodayCalendarEventsSafe_() {
  try {
    requireService_(probeCalendar_, 'Calendar');
    return {
      available: true,
      events: listCalendarEvents_(today_(), today_()),
      message: ''
    };
  } catch (error) {
    return {
      available: false,
      events: [],
      message: integrationErrorMessage_(error, 'Calendar')
    };
  }
}

function clearTaskCalendarLinks_(eventId) {
  var id = sanitizeText_(eventId, 200);
  if (!id) {
    return;
  }
  readSheetObjects_(SHEETS.TASKS).forEach(function (task) {
    if (String(task.calendar_event_id || '') !== id) {
      return;
    }
    updateRecordById_(SHEETS.TASKS, 'task_id', task.task_id, {
      calendar_event_id: '',
      updated_at: nowIso_()
    });
  });
}

function tryDeleteLinkedCalendarEvent_(eventId) {
  var id = sanitizeText_(eventId, 200);
  if (!id) {
    return false;
  }
  try {
    requireService_(probeCalendar_, 'Calendar');
    var existing = findCalendarEvent_(id);
    if (existing) {
      existing.deleteEvent();
      invalidateDataCache_();
    }
    return true;
  } catch (error) {
    return false;
  }
}

function findCalendarEvent_(eventId) {
  var id = sanitizeText_(eventId, 200);
  if (!id) {
    return null;
  }
  try {
    return CalendarApp.getEventById(id);
  } catch (error) {
    return null;
  }
}

function writeCalendarEvent_(existing, data) {
  var calendar = CalendarApp.getDefaultCalendar();
  var event = existing;

  if (!event) {
    if (data.all_day) {
      event = calendar.createAllDayEvent(data.title, parseIsoDate_(data.date), {
        description: data.description
      });
    } else {
      event = calendar.createEvent(
        data.title,
        parseDateTime_(data.date, data.start_time),
        parseDateTime_(data.date, data.end_time),
        { description: data.description }
      );
    }
    return event;
  }

  event.setTitle(data.title);
  event.setDescription(data.description || '');
  if (data.all_day) {
    event.setAllDayDate(parseIsoDate_(data.date));
  } else {
    event.setTime(parseDateTime_(data.date, data.start_time), parseDateTime_(data.date, data.end_time));
  }
  return event;
}

function validateCalendarPayload_(payload, requireId) {
  payload = payload || {};
  var eventId = sanitizeText_(payload.event_id, 200);
  var title = sanitizeText_(payload.title, 120);
  var description = sanitizeText_(payload.description, 2000);
  var date = normalizeIsoDate_(payload.date);
  var startTime = parseTimeHm_(payload.start_time);
  var endTime = parseTimeHm_(payload.end_time);
  var allDay = !startTime && !endTime;

  if (requireId && !eventId) {
    throw new Error('Calendar event ID is required.');
  }
  if (!title) {
    throw new Error('Event title is required.');
  }
  if (!isIsoDate_(date)) {
    throw new Error('Event date must use YYYY-MM-DD.');
  }
  if ((startTime && !endTime) || (!startTime && endTime)) {
    throw new Error('Timed events need both a start time and an end time.');
  }
  if (startTime && endTime && endTime <= startTime) {
    throw new Error('End time must be after the start time.');
  }

  return {
    event_id: eventId,
    title: title,
    description: description,
    date: date,
    start_time: startTime,
    end_time: endTime,
    all_day: allDay
  };
}

function decorateCalendarEvent_(event) {
  var allDay = event.isAllDayEvent();
  var start = event.getStartTime();
  var end = event.getEndTime();
  var startDate = formatDate_(start);
  var endDate = formatDate_(end);

  if (allDay && endDate && endDate > startDate) {
    endDate = shiftDate_(endDate, -1);
  }

  return {
    event_id: event.getId(),
    title: event.getTitle() || 'Untitled event',
    description: event.getDescription() || '',
    date: startDate,
    end_date: endDate || startDate,
    start_time: allDay ? '' : formatTime_(start),
    end_time: allDay ? '' : formatTime_(end),
    all_day: allDay,
    location: event.getLocation() || ''
  };
}
