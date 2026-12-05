CREATE TABLE `games` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`sort_title` text NOT NULL,
	`original_title` text,
	`igdb_id` integer,
	`summary` text,
	`storyline` text,
	`genres` text DEFAULT '[]' NOT NULL,
	`themes` text DEFAULT '[]' NOT NULL,
	`modes` text DEFAULT '[]' NOT NULL,
	`perspectives` text DEFAULT '[]' NOT NULL,
	`franchise` text,
	`series` text,
	`developers` text DEFAULT '[]' NOT NULL,
	`publishers` text DEFAULT '[]' NOT NULL,
	`first_release_date` text,
	`rating` real,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `games_igdb_id_unique` ON `games` (`igdb_id`);--> statement-breakpoint
CREATE INDEX `games_sort_title_idx` ON `games` (`sort_title`);--> statement-breakpoint
CREATE TABLE `item_sigils` (
	`item_id` integer NOT NULL,
	`sigil_id` integer NOT NULL,
	PRIMARY KEY(`item_id`, `sigil_id`),
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sigil_id`) REFERENCES `sigils`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `item_sigils_sigil_idx` ON `item_sigils` (`sigil_id`);--> statement-breakpoint
CREATE TABLE `items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`registry_no` integer NOT NULL,
	`game_id` integer NOT NULL,
	`platform` text NOT NULL,
	`region` text,
	`edition` text,
	`release_date` text,
	`barcode` text,
	`product_code` text,
	`age_rating` text,
	`languages` text DEFAULT '[]' NOT NULL,
	`box_format_id` text,
	`width_mm` real,
	`height_mm` real,
	`spine_mm` real,
	`completeness` text,
	`condition` text,
	`acquired_at` text,
	`acquired_price_cents` integer,
	`acquired_currency` text,
	`acquired_from` text,
	`status` text DEFAULT 'backlog' NOT NULL,
	`playtime_h` real,
	`personal_rating` integer,
	`notes` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `items_registry_no_unique` ON `items` (`registry_no`);--> statement-breakpoint
CREATE INDEX `items_game_idx` ON `items` (`game_id`);--> statement-breakpoint
CREATE INDEX `items_platform_idx` ON `items` (`platform`);--> statement-breakpoint
CREATE TABLE `media` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_id` integer,
	`game_id` integer,
	`kind` text NOT NULL,
	`path` text NOT NULL,
	`width` integer,
	`height` integer,
	`region` text,
	`source` text,
	`source_url` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `media_item_idx` ON `media` (`item_id`);--> statement-breakpoint
CREATE INDEX `media_game_idx` ON `media` (`game_id`);--> statement-breakpoint
CREATE TABLE `play_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_id` integer NOT NULL,
	`started_at` text,
	`finished_at` text,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `play_logs_item_idx` ON `play_logs` (`item_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sigils` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`glyph` text NOT NULL,
	`color` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sigils_name_unique` ON `sigils` (`name`);