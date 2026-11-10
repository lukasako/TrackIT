ALTER TABLE trackit.asset_categories ADD COLUMN minimum_stock INTEGER NOT NULL DEFAULT 0 CHECK (minimum_stock BETWEEN 0 AND 100000);
CREATE TABLE trackit.asset_renewals (
    id UUID PRIMARY KEY,
    asset_id UUID NOT NULL REFERENCES trackit.assets(id) ON DELETE RESTRICT,
    due_date DATE NOT NULL,
    renewed_at TIMESTAMPTZ,
    recorded_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    completed_by_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    CHECK ((renewed_at IS NULL AND completed_by_user_id IS NULL) OR (renewed_at IS NOT NULL AND renewed_at >= created_at AND completed_by_user_id IS NOT NULL))
);
CREATE UNIQUE INDEX asset_renewal_pending_idx ON trackit.asset_renewals(asset_id) WHERE renewed_at IS NULL;
CREATE INDEX asset_renewal_due_idx ON trackit.asset_renewals(due_date) WHERE renewed_at IS NULL;
CREATE TABLE trackit.alerts (
    id UUID PRIMARY KEY,
    kind VARCHAR(64) NOT NULL,
    resource_type VARCHAR(32) NOT NULL CHECK(resource_type IN ('ASSET','ASSET_CATEGORY','REQUEST','SHIPMENT','EMPLOYEE_LIFECYCLE')),
    resource_id UUID NOT NULL,
    related_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    severity VARCHAR(16) NOT NULL CHECK(severity IN ('CRITICAL','HIGH','MEDIUM','LOW')),
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    reference VARCHAR(80) NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    resolved_at TIMESTAMPTZ CHECK(resolved_at >= created_at)
);
CREATE UNIQUE INDEX alert_active_resource_idx ON trackit.alerts(kind,resource_id) WHERE resolved_at IS NULL;
CREATE INDEX alert_scope_date_idx ON trackit.alerts(related_user_id,created_at,id);
CREATE TABLE trackit.alert_acknowledgements (
    id UUID PRIMARY KEY,
    alert_id UUID NOT NULL REFERENCES trackit.alerts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE CASCADE,
    acknowledged_at TIMESTAMPTZ NOT NULL,
    UNIQUE(alert_id,user_id)
);
CREATE TABLE trackit.notifications (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    title VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(32) NOT NULL CHECK(type IN ('REQUEST','SHIPMENT','ASSET','SYSTEM')),
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL,
    read_at TIMESTAMPTZ,
    resource_type VARCHAR(32) CHECK(resource_type IN ('ASSET','ASSET_CATEGORY','REQUEST','SHIPMENT','EMPLOYEE_LIFECYCLE')),
    resource_id UUID,
    related_code VARCHAR(80),
    CHECK((is_read AND read_at IS NOT NULL AND read_at >= created_at) OR (NOT is_read AND read_at IS NULL)),
    CHECK((resource_type IS NULL) = (resource_id IS NULL))
);
CREATE INDEX notification_owner_date_idx ON trackit.notifications(user_id,created_at DESC,id);
CREATE INDEX notification_unread_idx ON trackit.notifications(user_id) WHERE NOT is_read;
CREATE TABLE trackit.device_tokens (
    id UUID PRIMARY KEY,
    installation_id UUID NOT NULL UNIQUE,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    session_id UUID NOT NULL REFERENCES trackit.auth_sessions(id) ON DELETE RESTRICT,
    platform VARCHAR(16) NOT NULL CHECK(platform IN ('ANDROID','IOS')),
    token_ciphertext TEXT NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    revision UUID NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL CHECK(updated_at >= created_at)
);
CREATE INDEX device_owner_session_idx ON trackit.device_tokens(user_id,session_id) WHERE enabled;
CREATE TABLE trackit.push_deliveries (
    id UUID PRIMARY KEY,
    notification_id UUID NOT NULL REFERENCES trackit.notifications(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES trackit.device_tokens(id) ON DELETE CASCADE,
    device_revision UUID NOT NULL,
    status VARCHAR(16) NOT NULL CHECK(status IN ('PENDING','SENDING','SENT','FAILED','CANCELLED')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 8),
    next_attempt_at TIMESTAMPTZ NOT NULL,
    lease_id UUID,
    locked_until TIMESTAMPTZ,
    last_error VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ,
    UNIQUE(notification_id,device_id),
    CHECK((status='SENT') = (sent_at IS NOT NULL)),
    CHECK((status='SENDING' AND lease_id IS NOT NULL AND locked_until IS NOT NULL) OR (status<>'SENDING' AND lease_id IS NULL AND locked_until IS NULL))
);
CREATE INDEX push_due_idx ON trackit.push_deliveries(next_attempt_at,id) WHERE status IN ('PENDING','SENDING');
