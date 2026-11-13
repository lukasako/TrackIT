CREATE TABLE trackit.email_deliveries (
    id UUID PRIMARY KEY,
    notification_id UUID NOT NULL UNIQUE REFERENCES trackit.notifications(id) ON DELETE CASCADE,
    recipient_email VARCHAR(160) NOT NULL,
    status VARCHAR(16) NOT NULL CHECK(status IN ('PENDING','SENDING','SENT','FAILED','CANCELLED','UNKNOWN')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 8),
    next_attempt_at TIMESTAMPTZ NOT NULL,
    lease_id UUID,
    locked_until TIMESTAMPTZ,
    last_error VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ,
    CHECK((status='SENT') = (sent_at IS NOT NULL)),
    CHECK((status='SENDING' AND lease_id IS NOT NULL AND locked_until IS NOT NULL) OR (status<>'SENDING' AND lease_id IS NULL AND locked_until IS NULL))
);
CREATE INDEX email_due_idx ON trackit.email_deliveries(next_attempt_at,id) WHERE status IN ('PENDING','SENDING');
CREATE TABLE trackit.email_budgets (
    bucket VARCHAR(32) PRIMARY KEY,
    attempts INTEGER NOT NULL CHECK(attempts>=0)
);
