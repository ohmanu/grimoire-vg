-- El lomo de PS5 mide lo mismo que el de PS4 (14 mm): los ejemplares guardados con el formato
-- de 12 mm pasan al Blu-ray estándar.
UPDATE `items` SET `box_format_id` = 'bluray' WHERE `platform` = 'ps5' AND `box_format_id` = 'bluray-game';
