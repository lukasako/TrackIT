ALTER TABLE trackit.asset_categories
    ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN updated_at TIMESTAMPTZ;

UPDATE trackit.asset_categories SET updated_at = created_at;

ALTER TABLE trackit.asset_categories
    ALTER COLUMN updated_at SET NOT NULL,
    ALTER COLUMN updated_at SET DEFAULT CURRENT_TIMESTAMP,
    ADD CONSTRAINT asset_categories_dates_check CHECK (updated_at >= created_at);
