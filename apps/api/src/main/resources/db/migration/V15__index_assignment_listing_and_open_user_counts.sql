CREATE INDEX asset_assignments_date_id_idx
    ON trackit.asset_assignments(assigned_at DESC, id DESC);

CREATE INDEX asset_assignments_open_user_idx
    ON trackit.asset_assignments(user_id)
    WHERE returned_at IS NULL;
