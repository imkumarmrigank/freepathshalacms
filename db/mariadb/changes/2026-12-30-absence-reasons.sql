-- Lets an absence be recorded as Marriage, Festival or Family emergency, so a
-- planned absence carries the same reason onto the register. Only widens the
-- rule; every value allowed before is still allowed. Apply before the code.
ALTER TABLE `student_attendance`
  DROP CONSTRAINT `student_attendance_reason_check`,
  ADD CONSTRAINT `student_attendance_reason_check` CHECK (
    `reason` IS NULL
    OR `status` = 'absent' AND `reason` IN ('Sick','Didn\'t wake up','Distance issue','Parents allowed it',
       'Siblings responsibility','Visiting Hometown','Need Followup','Parents not aware','Drop',
       'Marriage','Festival','Family emergency')
    OR `status` = 'leave' AND `reason` IN ('Approved leave','Festival','Marriage'));
