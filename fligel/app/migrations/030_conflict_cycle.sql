-- Ручная отметка действует до исчезновения пересечения из полного календаря.
ALTER TABLE sync_conflicts ADD COLUMN cleared_at timestamptz;
