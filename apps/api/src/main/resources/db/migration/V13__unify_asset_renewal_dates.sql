ALTER TABLE trackit.asset_renewals
    ALTER COLUMN recorded_by_user_id DROP NOT NULL,
    ADD COLUMN legacy BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN cancelled_at TIMESTAMPTZ,
    ADD COLUMN cancelled_by_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    ADD CONSTRAINT renewal_author_check CHECK(recorded_by_user_id IS NOT NULL OR legacy),
    ADD CONSTRAINT renewal_cancel_check CHECK(
        (cancelled_at IS NULL AND cancelled_by_user_id IS NULL)
        OR (cancelled_at IS NOT NULL AND cancelled_at>=created_at AND renewed_at IS NULL
            AND (cancelled_by_user_id IS NOT NULL OR legacy))
    );
DROP INDEX trackit.asset_renewal_pending_idx;
DROP INDEX trackit.asset_renewal_due_idx;
CREATE UNIQUE INDEX asset_renewal_pending_idx ON trackit.asset_renewals(asset_id)
    WHERE renewed_at IS NULL AND cancelled_at IS NULL;
CREATE INDEX asset_renewal_due_idx ON trackit.asset_renewals(due_date)
    WHERE renewed_at IS NULL AND cancelled_at IS NULL;

INSERT INTO trackit.asset_renewals(id,asset_id,due_date,legacy,created_at,cancelled_at)
SELECT gen_random_uuid(),a.id,a.renewal_date,TRUE,statement_timestamp(),
    CASE WHEN EXISTS(SELECT 1 FROM trackit.asset_renewals p WHERE p.asset_id=a.id
        AND p.renewed_at IS NULL AND p.cancelled_at IS NULL) THEN statement_timestamp() END
FROM trackit.assets a
WHERE a.renewal_date IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM trackit.asset_renewals r WHERE r.asset_id=a.id AND r.due_date=a.renewal_date
);
UPDATE trackit.assets a SET renewal_date=(
    SELECT r.due_date FROM trackit.asset_renewals r WHERE r.asset_id=a.id
        AND r.renewed_at IS NULL AND r.cancelled_at IS NULL
);

CREATE FUNCTION trackit.lock_renewal_asset() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='UPDATE' AND NEW.asset_id<>OLD.asset_id THEN
        RAISE EXCEPTION 'A renewal cannot change its asset' USING ERRCODE='23514';
    END IF;
    IF TG_OP='DELETE' THEN
        PERFORM id FROM trackit.assets WHERE id=OLD.asset_id FOR UPDATE;
        RETURN OLD;
    END IF;
    PERFORM id FROM trackit.assets WHERE id=NEW.asset_id FOR UPDATE;
    RETURN NEW;
END;
$$;
CREATE TRIGGER renewal_asset_lock BEFORE INSERT OR UPDATE OR DELETE ON trackit.asset_renewals
FOR EACH ROW EXECUTE FUNCTION trackit.lock_renewal_asset();
CREATE FUNCTION trackit.project_asset_renewal_date() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    target UUID;
    next_date DATE;
BEGIN
    IF TG_OP='DELETE' THEN target=OLD.asset_id; ELSE target=NEW.asset_id; END IF;
    SELECT due_date INTO next_date FROM trackit.asset_renewals
        WHERE asset_id=target AND renewed_at IS NULL AND cancelled_at IS NULL;
    UPDATE trackit.assets SET renewal_date=next_date,updated_at=GREATEST(updated_at,clock_timestamp())
        WHERE id=target AND renewal_date IS DISTINCT FROM next_date;
    RETURN NULL;
END;
$$;
CREATE TRIGGER renewal_date_projection AFTER INSERT OR UPDATE OR DELETE ON trackit.asset_renewals
FOR EACH ROW EXECUTE FUNCTION trackit.project_asset_renewal_date();
CREATE FUNCTION trackit.check_asset_renewal_projection() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE expected DATE;
BEGIN
    SELECT due_date INTO expected FROM trackit.asset_renewals
        WHERE asset_id=NEW.id AND renewed_at IS NULL AND cancelled_at IS NULL;
    IF NEW.renewal_date IS DISTINCT FROM expected THEN
        RAISE EXCEPTION 'Renewal date must be changed through the renewal record' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER asset_renewal_projection_check BEFORE INSERT OR UPDATE OF renewal_date ON trackit.assets
FOR EACH ROW EXECUTE FUNCTION trackit.check_asset_renewal_projection();
