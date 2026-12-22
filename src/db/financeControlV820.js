'use strict';

// New financial control. Old monthly_finances tables are intentionally untouched.
function migrateFinanceControlV820(db) {
  if (!db || typeof db.exec !== 'function') throw new Error('DB_REQUIRED');
  db.exec(`
    CREATE TABLE IF NOT EXISTS fin_v2_oneoffs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('receipt', 'variable')),
      description TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      event_date TEXT NOT NULL,
      category_id INTEGER,
      bank_item_id TEXT,
      bank_account_id TEXT,
      note TEXT NOT NULL DEFAULT '',
      paid_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(category_id) REFERENCES purchase_categories(id)
    );
    CREATE INDEX IF NOT EXISTS idx_fin_v2_oneoffs_period ON fin_v2_oneoffs(user_id, kind, event_date);
    CREATE TABLE IF NOT EXISTS fin_v2_fixed_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      start_month TEXT NOT NULL,
      duration_months INTEGER CHECK(duration_months IS NULL OR (duration_months >= 1 AND duration_months <= 240)),
      ends_before TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_fin_v2_fixed_plans_owner ON fin_v2_fixed_plans(user_id,start_month,ends_before);
    CREATE TABLE IF NOT EXISTS fin_v2_fixed_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      effective_month TEXT NOT NULL,
      description TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
      day_of_month INTEGER NOT NULL CHECK(day_of_month BETWEEN 1 AND 31),
      category_id INTEGER,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(plan_id,effective_month),
      FOREIGN KEY(plan_id) REFERENCES fin_v2_fixed_plans(id),
      FOREIGN KEY(category_id) REFERENCES purchase_categories(id)
    );
    CREATE INDEX IF NOT EXISTS idx_fin_v2_fixed_versions_period ON fin_v2_fixed_versions(user_id,plan_id,effective_month);
    CREATE TABLE IF NOT EXISTS fin_v2_fixed_overrides (
      plan_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      month_key TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
      created_at TEXT NOT NULL,
      PRIMARY KEY(plan_id,month_key),
      FOREIGN KEY(plan_id) REFERENCES fin_v2_fixed_plans(id)
    );
    CREATE TABLE IF NOT EXISTS fin_v2_fixed_pauses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      start_month TEXT NOT NULL,
      ends_before TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(plan_id) REFERENCES fin_v2_fixed_plans(id)
    );
    CREATE INDEX IF NOT EXISTS idx_fin_v2_fixed_pauses_owner ON fin_v2_fixed_pauses(user_id,plan_id,start_month);
    CREATE TABLE IF NOT EXISTS fin_v2_fixed_payments (
      plan_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      month_key TEXT NOT NULL,
      paid_at TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
      due_date TEXT NOT NULL,
      description TEXT NOT NULL,
      category_id INTEGER,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      PRIMARY KEY(plan_id,month_key),
      FOREIGN KEY(plan_id) REFERENCES fin_v2_fixed_plans(id)
    );
    CREATE INDEX IF NOT EXISTS idx_fin_v2_fixed_payments_owner ON fin_v2_fixed_payments(user_id,plan_id,month_key);
  `);
}
module.exports = { migrateFinanceControlV820 };
