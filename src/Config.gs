var APP = {
  NAME: 'LifeOS',
  VERSION: '1.0.0',
  TIMEZONE: 'Asia/Kuala_Lumpur',
  CURRENCY: 'MYR',
  CURRENCY_SYMBOL: 'RM',
  SPREADSHEET_NAME: 'LifeOS_Database',
  SCHEMA_VERSION: '1',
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
  SETTINGS: 'SETTINGS'
};

var SCHEMA = {
  TASKS: ['task_id', 'title', 'description', 'priority', 'due_date', 'status', 'created_at', 'updated_at'],
  HABITS: ['habit_id', 'name', 'category', 'target_frequency', 'description', 'is_active', 'created_at'],
  HABIT_LOGS: ['log_id', 'habit_id', 'log_date', 'completed', 'created_at'],
  EXPENSES: ['expense_id', 'date', 'category', 'description', 'amount', 'type', 'created_at'],
  JOURNAL: ['journal_id', 'date', 'mood', 'title', 'content', 'created_at', 'updated_at'],
  SETTINGS: ['key', 'value']
};
