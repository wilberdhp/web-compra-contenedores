-- ============================================================
-- Fase 3 — Índices de búsqueda de texto (criterio: filtros sin scans completos)
-- Los índices basePrice/slug ya quedaron en 0001 (schema actualizado);
-- esta migración agrega los GIN de FTS de forma idempotente.
-- ============================================================

-- Búsqueda de texto (RF-06): GIN sobre tsvector para que `search` de Prisma
-- use índice en lugar de seq scan. Config 'english' coincide con el que
-- genera Prisma (fullTextSearchPostgres) por columna.
CREATE INDEX IF NOT EXISTS "Product_name_fts_idx" ON "Product" USING gin (to_tsvector('english', "name"));
CREATE INDEX IF NOT EXISTS "Product_sku_fts_idx" ON "Product" USING gin (to_tsvector('english', "sku"));
CREATE INDEX IF NOT EXISTS "Product_description_fts_idx" ON "Product" USING gin (to_tsvector('english', "description"));
