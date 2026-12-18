-- Teachers who may work at more than one centre. users.center_id stays their
-- home centre; each row here is one more. Adds a table, changes nothing.
CREATE TABLE IF NOT EXISTS `user_centers` (
  `user_id` BIGINT NOT NULL,
  `center_id` BIGINT NOT NULL,
  `added_by` BIGINT NULL,
  `added_at` TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`user_id`, `center_id`),
  KEY `user_centers_center_id_idx` (`center_id`),
  CONSTRAINT `user_centers_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `user_centers_center_fk` FOREIGN KEY (`center_id`) REFERENCES `centers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
