-- AcerttaPay M5-C: additive MariaDB-only schema for pairing authorization.
-- Execute ONLY by an authorized database administrator in a new/tested MariaDB
-- deployment when the full multi-node runtime is ready. NOT a SQLite migration.
-- Never execute in acerttapay_m4_stage: that schema is a historical snapshot.
-- The application does not execute CREATE DATABASE, CREATE USER or GRANT.
CREATE TABLE app_instance_pairing_windows (
  singleton_id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  window_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  opened_by BIGINT NOT NULL,
  opened_at_ms BIGINT NOT NULL,
  expires_at_ms BIGINT NOT NULL,
  state VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  CONSTRAINT chk_pairing_singleton CHECK (singleton_id = 1),
  CONSTRAINT chk_pairing_window_times CHECK (expires_at_ms > opened_at_ms)
) ENGINE=InnoDB;

CREATE TABLE app_instance_pairing_requests (
  request_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  window_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  destination_origin VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  public_key_der_b64 VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  key_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  challenge_hex CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  requested_at_ms BIGINT NOT NULL,
  expires_at_ms BIGINT NOT NULL,
  proof_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  state VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  decided_by BIGINT NULL,
  decided_at_ms BIGINT NULL,
  INDEX idx_pairing_window_state(window_id,state,expires_at_ms),
  CONSTRAINT chk_pairing_request_times CHECK (expires_at_ms > requested_at_ms),
  CONSTRAINT chk_pairing_attempts CHECK (proof_attempts <= 3)
) ENGINE=InnoDB;
