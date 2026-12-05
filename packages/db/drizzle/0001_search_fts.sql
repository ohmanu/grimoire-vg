-- Índice de búsqueda de texto completo por ejemplar (rowid = items.id).
-- Lo mantiene la app (reindexItem) para no depender de triggers entre tablas.
-- remove_diacritics: «pokemon» encuentra «Pokémon».
CREATE VIRTUAL TABLE `item_search` USING fts5(
  title,
  original_title,
  companies,
  edition,
  notes,
  tokenize = 'unicode61 remove_diacritics 2'
);
