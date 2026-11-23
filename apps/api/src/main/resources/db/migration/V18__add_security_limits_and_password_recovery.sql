CREATE TABLE trackit.security_rate_limits (
    key_hash VARCHAR(64) NOT NULL,
    window_start BIGINT NOT NULL,
    attempts INTEGER NOT NULL CHECK (attempts >= 0),
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (key_hash, window_start)
);
CREATE INDEX security_rate_expiry_idx ON trackit.security_rate_limits(expires_at);
CREATE TABLE trackit.password_resets (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    requested_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    requested_role VARCHAR(32) NOT NULL,
    recipient_email VARCHAR(160) NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    token_ciphertext TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    CHECK (expires_at > created_at AND (consumed_at IS NULL OR consumed_at >= created_at)),
    CHECK (consumed_at IS NULL OR token_ciphertext IS NULL)
);
CREATE INDEX password_reset_user_idx ON trackit.password_resets(user_id);
ALTER TABLE trackit.email_deliveries
    ALTER COLUMN notification_id DROP NOT NULL,
    ADD COLUMN password_reset_id UUID UNIQUE REFERENCES trackit.password_resets(id) ON DELETE CASCADE,
    ADD CONSTRAINT email_source_check CHECK ((notification_id IS NOT NULL) <> (password_reset_id IS NOT NULL));
CREATE FUNCTION trackit.invalidate_password_resets() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    UPDATE trackit.password_resets SET consumed_at=greatest(now(),created_at),token_ciphertext=NULL WHERE user_id=NEW.id AND consumed_at IS NULL;
    RETURN NEW;
END;
$$;
CREATE TRIGGER invalidate_resets_on_user_change AFTER UPDATE OF password_hash,email,status ON trackit.users
FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash OR OLD.email IS DISTINCT FROM NEW.email OR OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION trackit.invalidate_password_resets();
CREATE FUNCTION trackit.invalidate_password_resets_on_role_change() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    UPDATE trackit.password_resets SET consumed_at=greatest(now(),created_at),token_ciphertext=NULL WHERE user_id=NEW.user_id AND consumed_at IS NULL;
    RETURN NEW;
END;
$$;
CREATE TRIGGER invalidate_resets_on_role_change AFTER UPDATE OF role_id ON trackit.user_roles
FOR EACH ROW WHEN (OLD.role_id IS DISTINCT FROM NEW.role_id) EXECUTE FUNCTION trackit.invalidate_password_resets_on_role_change();
