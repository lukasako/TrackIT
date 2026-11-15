ALTER TABLE trackit.requests ADD COLUMN approval_requested_by_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT;
ALTER TABLE trackit.requests DROP CONSTRAINT request_type_flow_check;
ALTER TABLE trackit.requests DROP CONSTRAINT request_approval_manager_check;
ALTER TABLE trackit.requests ADD CONSTRAINT request_approval_manager_check CHECK (
    approval_manager_id IS NULL OR ((type IN ('ASSET_CHANGE','NEW_ASSET') OR approval_requested_by_user_id IS NOT NULL) AND approval_manager_id <> requested_by_user_id)
);
ALTER TABLE trackit.requests ADD CONSTRAINT request_type_flow_check CHECK (
    (type IN ('SUPPORT','ACCESS_REQUEST') AND approval_requested_by_user_id IS NULL
        AND status NOT IN ('PENDING_APPROVAL','APPROVED','REJECTED') AND approved_by_user_id IS NULL AND approval_manager_id IS NULL)
    OR ((type IN ('ASSET_CHANGE','NEW_ASSET') AND approval_requested_by_user_id IS NULL
            OR type IN ('SUPPORT','ACCESS_REQUEST') AND approval_requested_by_user_id IS NOT NULL AND approval_manager_id IS NOT NULL)
        AND status <> 'SUBMITTED'
        AND (status NOT IN ('APPROVED','IN_PROGRESS','WAITING_USER','RESOLVED','CLOSED') OR approved_by_user_id IS NOT NULL)
        AND (status <> 'PENDING_APPROVAL' OR approved_by_user_id IS NULL))
);
