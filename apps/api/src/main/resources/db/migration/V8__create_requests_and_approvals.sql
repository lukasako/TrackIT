CREATE TABLE trackit.requests (
    id UUID PRIMARY KEY,
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    description TEXT NOT NULL CHECK (btrim(description) <> ''),
    type VARCHAR(32) NOT NULL CHECK (type IN ('SUPPORT', 'ASSET_CHANGE', 'NEW_ASSET', 'ACCESS_REQUEST')),
    status VARCHAR(32) NOT NULL CHECK (status IN ('SUBMITTED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED', 'CANCELLED')),
    requested_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    approved_by_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    assigned_to_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    approval_date TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL CHECK (updated_at >= created_at),
    CONSTRAINT request_approval_pair_check CHECK (
        (approved_by_user_id IS NULL AND approval_date IS NULL)
        OR (approved_by_user_id IS NOT NULL AND approval_date IS NOT NULL AND approval_date >= created_at)
    ),
    CONSTRAINT request_self_approval_check CHECK (approved_by_user_id IS NULL OR approved_by_user_id <> requested_by_user_id),
    CONSTRAINT request_resolution_check CHECK (
        (status IN ('RESOLVED', 'CLOSED') AND resolved_at IS NOT NULL AND resolved_at >= created_at)
        OR (status NOT IN ('RESOLVED', 'CLOSED') AND resolved_at IS NULL)
    ),
    CONSTRAINT request_type_flow_check CHECK (
        (type IN ('SUPPORT', 'ACCESS_REQUEST') AND status NOT IN ('PENDING_APPROVAL', 'APPROVED', 'REJECTED') AND approved_by_user_id IS NULL)
        OR (type IN ('ASSET_CHANGE', 'NEW_ASSET') AND status <> 'SUBMITTED'
            AND (status NOT IN ('APPROVED', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED') OR approved_by_user_id IS NOT NULL))
    )
);
CREATE INDEX request_requester_date_idx ON trackit.requests(requested_by_user_id, created_at, id);
CREATE INDEX request_status_date_idx ON trackit.requests(status, created_at, id);
CREATE INDEX request_assignee_status_idx ON trackit.requests(assigned_to_user_id, status);

CREATE TABLE trackit.request_assets (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL REFERENCES trackit.requests(id) ON DELETE RESTRICT,
    asset_id UUID NOT NULL REFERENCES trackit.assets(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL,
    UNIQUE(request_id, asset_id)
);
CREATE INDEX request_asset_asset_idx ON trackit.request_assets(asset_id);

CREATE TABLE trackit.request_comments (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL REFERENCES trackit.requests(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    message TEXT NOT NULL CHECK (btrim(message) <> ''),
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX request_comment_order_idx ON trackit.request_comments(request_id, created_at, id);
