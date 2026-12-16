-- A teacher asks for a child to move up a class in the middle of the session;
-- the centre manager or the office approves or declines it.
CREATE TABLE promotion_requests (
  id BIGINT NOT NULL AUTO_INCREMENT,
  enrollment_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  session_id BIGINT NOT NULL,
  center_id BIGINT NOT NULL,
  from_class_level_id BIGINT NOT NULL,
  to_class_level_id BIGINT NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  requested_by BIGINT NULL,
  requested_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  decided_by BIGINT NULL,
  decided_at TIMESTAMP(6) NULL,
  decision_note TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_promotion_requests_open (status, center_id),
  KEY idx_promotion_requests_enrollment (enrollment_id, status),
  CONSTRAINT promotion_requests_enrollment_fk FOREIGN KEY (enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE,
  CONSTRAINT promotion_requests_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT promotion_requests_status_check CHECK ((status IN ('pending', 'approved', 'declined')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
