var APP = {
  NAME: 'LifeOS',
  VERSION: '2.2.0',
  TIMEZONE: 'Asia/Kuala_Lumpur',
  CURRENCY: 'MYR',
  CURRENCY_SYMBOL: 'RM',
  SPREADSHEET_NAME: 'LifeOS_Database',
  BACKUP_FOLDER_NAME: 'LifeOS_Backups',
  REPORTS_FOLDER_NAME: 'LifeOS_Reports',
  BACKUP_FILE_PREFIX: 'LifeOS_Database_Backup_',
  BACKUP_RETENTION: 10,
  SCHEMA_VERSION: '3',
  PROP_SPREADSHEET_ID: 'LIFEOS_SPREADSHEET_ID',
  PROP_OWNER_EMAIL: 'OWNER_EMAIL',
  PROP_GEMINI_API_KEY: 'GEMINI_API_KEY',
  PROP_GEMINI_MODEL: 'GEMINI_MODEL'
};

var SHEETS = {
  TASKS: 'TASKS',
  HABITS: 'HABITS',
  HABIT_LOGS: 'HABIT_LOGS',
  EXPENSES: 'EXPENSES',
  JOURNAL: 'JOURNAL',
  SETTINGS: 'SETTINGS',
  AI_LOGS: 'AI_LOGS'
};

var SCHEMA = {
  TASKS: ['task_id', 'title', 'description', 'priority', 'due_date', 'status', 'created_at', 'updated_at', 'calendar_event_id'],
  HABITS: ['habit_id', 'name', 'category', 'target_frequency', 'description', 'is_active', 'created_at'],
  HABIT_LOGS: ['log_id', 'habit_id', 'log_date', 'completed', 'created_at'],
  EXPENSES: ['expense_id', 'date', 'category', 'description', 'amount', 'type', 'created_at'],
  JOURNAL: ['journal_id', 'date', 'mood', 'title', 'content', 'created_at', 'updated_at'],
  SETTINGS: ['key', 'value'],
  AI_LOGS: ['log_id', 'created_at', 'source', 'event', 'prompt', 'prompt_key', 'fingerprint', 'kind', 'answer', 'actions_json', 'proposal_id', 'gemini_called', 'reused_from', 'outcome', 'model', 'used_data']
};

var SETTINGS_KEYS = {
  SCHEMA_VERSION: 'schema_version',
  TIMEZONE: 'timezone',
  CURRENCY: 'currency',
  INITIALIZED_AT: 'initialized_at',
  DRIVE_BACKUP_FOLDER_ID: 'drive_backup_folder_id',
  DRIVE_REPORTS_FOLDER_ID: 'drive_reports_folder_id',
  LAST_BACKUP_AT: 'last_backup_at',
  LAST_BACKUP_FILE_ID: 'last_backup_file_id',
  LAST_REPORT_MONTH: 'last_report_month',
  LAST_REPORT_FILE_ID: 'last_report_file_id',
  GMAIL_DAILY_REMINDERS: 'gmail_daily_reminders',
  GMAIL_WEEKLY_REPORT: 'gmail_weekly_report',
  DISPLAY_NAME: 'display_name'
};

var TRIGGERS = {
  DAILY_REMINDERS: 'runDailyReminderTrigger',
  WEEKLY_REPORT: 'runWeeklyReportTrigger'
};
