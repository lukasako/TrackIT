ALTER TABLE trackit.asset_assignments
    ADD COLUMN closure_reason VARCHAR(32) CHECK (closure_reason IN ('ASSET_INACTIVE', 'ASSET_LOST')),
    DROP CONSTRAINT asset_assignments_return_check,
    ADD CONSTRAINT asset_assignments_return_check CHECK (
        (returned_at IS NULL AND returned_condition IS NULL AND returned_by_user_id IS NULL AND return_comments IS NULL AND closure_reason IS NULL)
        OR (returned_at IS NOT NULL AND returned_by_user_id IS NOT NULL AND
            ((closure_reason IS NULL AND returned_condition IS NOT NULL)
             OR (closure_reason IS NOT NULL AND returned_condition IS NULL)))
    );
