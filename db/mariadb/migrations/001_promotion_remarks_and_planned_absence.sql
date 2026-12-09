-- A teacher's say on whether a child moves up, with the reason in their own words.
ALTER TABLE enrollments
  ADD COLUMN promotion_remarks TEXT NULL,
  ADD COLUMN promotion_marked_by BIGINT NULL,
  ADD COLUMN promotion_marked_at TIMESTAMP(6) NULL;

-- A teacher tells us a child will be away from one date to another, and why.
CREATE TABLE student_absence_notes (
  id BIGINT NOT NULL AUTO_INCREMENT,
  student_id BIGINT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  created_by BIGINT NULL,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  cancelled_at TIMESTAMP(6) NULL,
  PRIMARY KEY (id),
  KEY idx_absence_notes_student (student_id, end_date),
  CONSTRAINT absence_notes_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT absence_notes_user_fk FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
