-- The computer teacher: a new staff role, and its courses, registers, tests and centre visits,
-- laid out exactly like the sports tables. Everything here only adds; no sports data is touched.

ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK ((role IN ('super_admin', 'admin', 'mentor', 'center_manager', 'teacher', 'backup_teacher', 'auditor', 'sports_teacher', 'computer_teacher', 'misc_teacher', 'store_manager', 'rider')));

CREATE TABLE computer_courses (
  id BIGINT NOT NULL AUTO_INCREMENT,
  center_id BIGINT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by BIGINT,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY uq_computer_courses_centre_name (center_id, name),
  CONSTRAINT computer_courses_center_fk FOREIGN KEY (center_id) REFERENCES centers (id) ON DELETE CASCADE,
  CONSTRAINT computer_courses_created_by_fk FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE computer_students (
  id BIGINT NOT NULL AUTO_INCREMENT,
  course_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  joined_on DATE NOT NULL DEFAULT (CURDATE()),
  left_on DATE,
  added_by BIGINT,
  is_special TINYINT(1) NOT NULL DEFAULT 0,
  speciality TEXT,
  special_level TEXT,
  special_marked_by BIGINT,
  special_marked_at TIMESTAMP(6) NULL DEFAULT NULL,
  remarks TEXT,
  remarks_updated_at TIMESTAMP(6) NULL DEFAULT NULL,
  remarks_by BIGINT,
  PRIMARY KEY (id),
  UNIQUE KEY computer_students_course_student_key (course_id, student_id),
  KEY idx_computer_students_student (student_id),
  CONSTRAINT computer_students_course_fk FOREIGN KEY (course_id) REFERENCES computer_courses (id) ON DELETE CASCADE,
  CONSTRAINT computer_students_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT computer_students_added_by_fk FOREIGN KEY (added_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT computer_students_special_by_fk FOREIGN KEY (special_marked_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT computer_students_remarks_by_fk FOREIGN KEY (remarks_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT computer_students_special_level_check CHECK (((special_level IS NULL) OR (special_level IN ('centre', 'district', 'state', 'national'))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE computer_attendance (
  id BIGINT NOT NULL AUTO_INCREMENT,
  course_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  att_date DATE NOT NULL,
  status TEXT NOT NULL,
  marked_by BIGINT,
  marked_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY computer_attendance_course_student_date_key (course_id, student_id, att_date),
  KEY idx_computer_att_day (course_id, att_date),
  CONSTRAINT computer_attendance_course_fk FOREIGN KEY (course_id) REFERENCES computer_courses (id) ON DELETE CASCADE,
  CONSTRAINT computer_attendance_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT computer_attendance_marked_by_fk FOREIGN KEY (marked_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT computer_attendance_status_check CHECK ((status IN ('present', 'absent')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE computer_tests (
  id BIGINT NOT NULL AUTO_INCREMENT,
  course_id BIGINT NOT NULL,
  title TEXT NOT NULL,
  test_date DATE NOT NULL DEFAULT (CURDATE()),
  max_marks DECIMAL(6,2) NOT NULL,
  created_by BIGINT,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  KEY idx_computer_tests_course (course_id, test_date),
  CONSTRAINT computer_tests_course_fk FOREIGN KEY (course_id) REFERENCES computer_courses (id) ON DELETE CASCADE,
  CONSTRAINT computer_tests_created_by_fk FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT computer_tests_max_marks_check CHECK ((max_marks > (0)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE computer_marks (
  id BIGINT NOT NULL AUTO_INCREMENT,
  test_id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  marks DECIMAL(6,2),
  is_absent TINYINT(1) NOT NULL DEFAULT 0,
  remarks TEXT,
  marked_by BIGINT,
  marked_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (id),
  UNIQUE KEY computer_marks_test_student_key (test_id, student_id),
  CONSTRAINT computer_marks_test_fk FOREIGN KEY (test_id) REFERENCES computer_tests (id) ON DELETE CASCADE,
  CONSTRAINT computer_marks_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT computer_marks_marked_by_fk FOREIGN KEY (marked_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT computer_marks_absent CHECK ((NOT (is_absent AND (marks IS NOT NULL)))),
  CONSTRAINT computer_marks_marks_check CHECK (((marks IS NULL) OR (marks >= (0))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE computer_visits (
  id BIGINT NOT NULL AUTO_INCREMENT,
  user_id BIGINT NOT NULL,
  center_id BIGINT NOT NULL,
  visit_date DATE NOT NULL,
  check_in_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  check_in_lat DOUBLE,
  check_in_lng DOUBLE,
  check_in_distance_m INT,
  check_in_accuracy_m INT,
  check_out_at TIMESTAMP(6) NULL DEFAULT NULL,
  check_out_lat DOUBLE,
  check_out_lng DOUBLE,
  check_out_distance_m INT,
  worked_minutes INT,
  courses_covered JSON NOT NULL DEFAULT '[]',
  children_count INT,
  activities TEXT,
  highlights TEXT,
  issues TEXT,
  report_submitted_at TIMESTAMP(6) NULL DEFAULT NULL,
  closed_late TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  _u_uq_computer_visit_open TINYINT AS (CASE WHEN (report_submitted_at IS NULL) THEN 1 END) VIRTUAL INVISIBLE,
  PRIMARY KEY (id),
  KEY idx_computer_visits_centre (center_id, visit_date),
  KEY idx_computer_visits_day (visit_date, user_id),
  UNIQUE KEY uq_computer_visit_open (user_id, _u_uq_computer_visit_open),
  CONSTRAINT computer_visits_center_fk FOREIGN KEY (center_id) REFERENCES centers (id) ON DELETE CASCADE,
  CONSTRAINT computer_visits_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT computer_visit_report CHECK (((report_submitted_at IS NULL) OR (activities IS NOT NULL))),
  CONSTRAINT computer_visits_children_count_check CHECK (((children_count IS NULL) OR (children_count >= 0)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
