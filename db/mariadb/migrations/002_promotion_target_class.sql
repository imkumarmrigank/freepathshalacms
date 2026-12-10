-- The class a teacher chose for a child who is being promoted. NULL means the
-- next class in the ladder, as before.
ALTER TABLE enrollments
  ADD COLUMN promote_to_class_id BIGINT NULL,
  ADD CONSTRAINT enrollments_promote_to_fk FOREIGN KEY (promote_to_class_id)
    REFERENCES class_levels (id) ON DELETE SET NULL;
