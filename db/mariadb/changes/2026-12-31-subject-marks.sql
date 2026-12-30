-- Subjects and marks set class by class, and optional subjects. Only adds; no
-- existing row changes. Apply before the code.
CREATE TABLE IF NOT EXISTS `exam_subject_settings` (
  `class_level_id` BIGINT NOT NULL,
  `test_kind` VARCHAR(12) NOT NULL,
  `subject` VARCHAR(60) NOT NULL,
  `optional` TINYINT(1) NOT NULL DEFAULT 0,
  `mode` VARCHAR(8) NOT NULL,
  `written_max` DECIMAL(6,2),
  `oral_max` DECIMAL(6,2),
  `pass_marks` DECIMAL(6,2),
  `updated_by` BIGINT,
  `updated_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`class_level_id`, `test_kind`, `subject`),
  CONSTRAINT `exam_subject_settings_kind_check` CHECK (`test_kind` IN ('monthly','promotional')),
  CONSTRAINT `exam_subject_settings_mode_check` CHECK (`mode` IN ('both','written','oral'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

ALTER TABLE `exams` ADD COLUMN IF NOT EXISTS `optional` TINYINT(1) NOT NULL DEFAULT 0;
