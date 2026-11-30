PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_evidence` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`finding_id` integer NOT NULL,
	`message_a_id` integer NOT NULL,
	`message_b_id` integer NOT NULL,
	FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`message_a_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`message_b_id`) REFERENCES `messages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Old evidence hung on a pair signal of the latest snapshot; it moves to the finding of the group holding both participants
INSERT INTO `__new_evidence`("id", "finding_id", "message_a_id", "message_b_id")
SELECT `evidence`.`id`, `findings`.`id`, `evidence`.`message_a_id`, `evidence`.`message_b_id`
FROM `evidence`
JOIN `pair_signals` ON `pair_signals`.`id` = `evidence`.`pair_signal_id`
JOIN `snapshot_groups` ON `snapshot_groups`.`snapshot_id` = `pair_signals`.`snapshot_id`
JOIN `group_members` AS `member_a`
  ON `member_a`.`snapshot_group_id` = `snapshot_groups`.`id`
  AND `member_a`.`participant_id` = `pair_signals`.`participant_a_id`
JOIN `group_members` AS `member_b`
  ON `member_b`.`snapshot_group_id` = `snapshot_groups`.`id`
  AND `member_b`.`participant_id` = `pair_signals`.`participant_b_id`
JOIN `findings` ON `findings`.`snapshot_group_id` = `snapshot_groups`.`id`;--> statement-breakpoint
DROP TABLE `evidence`;--> statement-breakpoint
ALTER TABLE `__new_evidence` RENAME TO `evidence`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `evidence_finding_id_message_a_id_message_b_id_unique` ON `evidence` (`finding_id`,`message_a_id`,`message_b_id`);