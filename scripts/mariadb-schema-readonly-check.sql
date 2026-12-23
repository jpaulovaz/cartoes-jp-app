-- E04-A scratch ONLY. Read-only INFORMATION_SCHEMA introspection; never changes tables.
-- Run after trial DDL against the disposable acerttapay_e04_scratch schema.
SELECT 'tables' AS metric, COUNT(*) AS observed, 93 AS candidate_target
FROM information_schema.TABLES
WHERE TABLE_SCHEMA='acerttapay_e04_scratch' AND TABLE_TYPE='BASE TABLE'
UNION ALL
SELECT 'columns_including_2_generated', COUNT(*), 1018
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA='acerttapay_e04_scratch'
UNION ALL
SELECT 'foreign_key_constraints', COUNT(*), 85
FROM information_schema.TABLE_CONSTRAINTS
WHERE TABLE_SCHEMA='acerttapay_e04_scratch' AND CONSTRAINT_TYPE='FOREIGN KEY'
UNION ALL
SELECT 'check_constraints', COUNT(*), 38
FROM information_schema.TABLE_CONSTRAINTS
WHERE TABLE_SCHEMA='acerttapay_e04_scratch' AND CONSTRAINT_TYPE='CHECK'
UNION ALL
SELECT 'triggers_NOT_YET_IMPLEMENTED', COUNT(*), 0
FROM information_schema.TRIGGERS
WHERE TRIGGER_SCHEMA='acerttapay_e04_scratch';
