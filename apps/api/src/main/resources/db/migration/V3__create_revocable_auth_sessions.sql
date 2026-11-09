CREATE TABLE trackit.auth_sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    client_type VARCHAR(16) NOT NULL CHECK (client_type IN ('WEB', 'MOBILE')),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT auth_sessions_dates_check CHECK (expires_at > created_at AND (revoked_at IS NULL OR revoked_at >= created_at))
);
CREATE INDEX auth_sessions_user_idx ON trackit.auth_sessions(user_id);

CREATE TABLE trackit.auth_refresh_tokens (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES trackit.auth_sessions(id) ON DELETE RESTRICT,
    token_hash VARCHAR(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    CONSTRAINT auth_refresh_tokens_dates_check CHECK (expires_at > created_at AND (used_at IS NULL OR used_at >= created_at))
);
CREATE INDEX auth_refresh_tokens_session_idx ON trackit.auth_refresh_tokens(session_id);

CREATE FUNCTION trackit.revoke_sessions_on_credentials_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN
        UPDATE trackit.auth_sessions
        SET revoked_at = GREATEST(clock_timestamp(), created_at)
        WHERE user_id = NEW.id AND revoked_at IS NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER users_revoke_auth_sessions
AFTER UPDATE OF status, password_hash ON trackit.users
FOR EACH ROW EXECUTE FUNCTION trackit.revoke_sessions_on_credentials_change();
