-- E04-B scratch ONLY. Read-only introspection after installing trigger candidates.
-- Run against acerttapay_e04_scratch; no writes, no connections to production.
SELECT 'tables' AS metric, COUNT(*) AS observed, 93 AS candidate_target
FROM information_schema.TABLES
WHERE TABLE_SCHEMA='acerttapay_e04_scratch' AND TABLE_TYPE='BASE TABLE'
UNION ALL
SELECT 'columns_including_2_generated',COUNT(*),1018
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='acerttapay_e04_scratch'
UNION ALL
SELECT 'foreign_key_constraints',COUNT(*),85
FROM information_schema.TABLE_CONSTRAINTS
WHERE TABLE_SCHEMA='acerttapay_e04_scratch' AND CONSTRAINT_TYPE='FOREIGN KEY'
UNION ALL
SELECT 'check_constraints',COUNT(*),38
FROM information_schema.TABLE_CONSTRAINTS
WHERE TABLE_SCHEMA='acerttapay_e04_scratch' AND CONSTRAINT_TYPE='CHECK'
UNION ALL
SELECT 'protection_triggers',COUNT(*),3
FROM information_schema.TRIGGERS
WHERE TRIGGER_SCHEMA='acerttapay_e04_scratch';

SELECT TRIGGER_NAME, EVENT_MANIPULATION, EVENT_OBJECT_TABLE, ACTION_TIMING
FROM information_schema.TRIGGERS
WHERE TRIGGER_SCHEMA='acerttapay_e04_scratch'
ORDER BY TRIGGER_NAME;

SELECT COLLATION_NAME, CHARACTER_SET_NAME
FROM information_schema.COLLATIONS
WHERE COLLATION_NAME IN ('utf8mb4_bin','utf8mb4_nopad_bin')
ORDER BY COLLATION_NAME;
