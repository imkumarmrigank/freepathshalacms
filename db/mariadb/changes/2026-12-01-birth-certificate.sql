-- Birth certificate: its number and a scan or photo of it. Both optional, so the
-- app running before this change is unaffected. Apply BEFORE deploying the code.
ALTER TABLE `students`
  ADD COLUMN `birth_certificate_number` VARCHAR(100) NULL,
  ADD COLUMN `birth_certificate_media_id` BIGINT NULL,
  ADD CONSTRAINT `students_birth_certificate_media_id_fkey`
    FOREIGN KEY (`birth_certificate_media_id`) REFERENCES `media` (`id`)
    ON DELETE SET NULL ON UPDATE NO ACTION;
