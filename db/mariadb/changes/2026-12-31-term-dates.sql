-- Each term's start and end, as set by an administrator. A new table only.
-- Apply before the code.
CREATE TABLE IF NOT EXISTS `session_terms` (
  `session_id` BIGINT NOT NULL,
  `term_no` INT NOT NULL,
  `start_date` DATE NOT NULL,
  `end_date` DATE NOT NULL,
  `updated_by` BIGINT,
  `updated_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`session_id`, `term_no`),
  CONSTRAINT `session_terms_no_check` CHECK (`term_no` IN (1, 2, 3)),
  CONSTRAINT `session_terms_order_check` CHECK (`end_date` >= `start_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
