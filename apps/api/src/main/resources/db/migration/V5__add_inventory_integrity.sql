CREATE SEQUENCE trackit.asset_code_sequence;

SELECT setval('trackit.asset_code_sequence',
    GREATEST(COALESCE(MAX(substring(asset_tag FROM 5)::BIGINT), 0) + 1, 1), false)
FROM trackit.assets
WHERE asset_tag ~ '^AST-[0-9]{1,18}$';

CREATE FUNCTION trackit.check_assignment_asset_status() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    current_status VARCHAR(32);
BEGIN
    IF NEW.returned_at IS NULL AND (TG_OP = 'INSERT'
        OR NEW.asset_id IS DISTINCT FROM OLD.asset_id OR OLD.returned_at IS NOT NULL) THEN
        SELECT status INTO current_status FROM trackit.assets WHERE id = NEW.asset_id FOR UPDATE;
        IF current_status IS NOT NULL AND current_status <> 'ACTIVE' THEN
            RAISE EXCEPTION 'Asset is not available for a new assignment' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER asset_assignments_status_check
BEFORE INSERT OR UPDATE OF asset_id, returned_at ON trackit.asset_assignments
FOR EACH ROW EXECUTE FUNCTION trackit.check_assignment_asset_status();
