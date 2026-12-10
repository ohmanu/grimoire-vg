-- La caja de PS3 tiene su propio formato (con la cabecera de plástico): los ejemplares que se
-- guardaron con el Blu-ray genérico pasan a él.
UPDATE `items` SET `box_format_id` = 'bluray-ps3' WHERE `platform` = 'ps3' AND `box_format_id` = 'bluray';
