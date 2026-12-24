-- Versión por país de cada ejemplar. Los PAL (y los que no decían nada) pasan a PAL España.
ALTER TABLE `items` ADD `market` text NOT NULL DEFAULT 'pal-es';
--> statement-breakpoint
UPDATE `items` SET `market` = CASE `region`
  WHEN 'NTSC-U' THEN 'ntsc-us'
  WHEN 'NTSC-J' THEN 'ntsc-jp'
  WHEN 'NTSC-K' THEN 'ntsc-kr'
  WHEN 'NTSC-C' THEN 'ntsc-cn'
  WHEN 'region-free' THEN 'free'
  ELSE 'pal-es' END;
--> statement-breakpoint
UPDATE `items` SET `region` = 'PAL' WHERE `region` IS NULL;
--> statement-breakpoint
-- Tasaciones en céntimos de euro; value_cents null: se buscó y no hay precio fiable.
CREATE TABLE `valuations` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `item_id` integer NOT NULL REFERENCES `items`(`id`) ON DELETE CASCADE,
  `value_cents` integer,
  `low_cents` integer,
  `high_cents` integer,
  `confidence` text,
  `manual` integer DEFAULT 0 NOT NULL,
  `basis` text NOT NULL,
  `note` text DEFAULT '' NOT NULL,
  `sources` text DEFAULT '[]' NOT NULL,
  `created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `valuations_item_idx` ON `valuations` (`item_id`);
