CREATE SEQUENCE trackit.request_code_sequence;

ALTER TABLE trackit.requests
    ADD COLUMN code VARCHAR(80),
    ADD COLUMN priority VARCHAR(32) NOT NULL DEFAULT 'MEDIUM'
        CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
    ADD COLUMN approval_manager_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    ADD COLUMN rejection_reason TEXT;

WITH numbered AS (
    SELECT id, row_number() OVER (ORDER BY created_at, id)::TEXT AS number
    FROM trackit.requests
)
UPDATE trackit.requests r
SET code = 'SOL-' || CASE WHEN length(n.number) < 4 THEN lpad(n.number, 4, '0') ELSE n.number END
FROM numbered n WHERE n.id = r.id;

SELECT setval('trackit.request_code_sequence', GREATEST((SELECT count(*) + 1 FROM trackit.requests), 1), false);

UPDATE trackit.requests r SET approval_manager_id = COALESCE(
    r.approved_by_user_id,
    (SELECT a.user_id FROM trackit.audit_logs a WHERE a.entity_type = 'REQUEST' AND a.entity_id = r.id
        AND a.action = 'REQUEST_REJECTED' ORDER BY a.created_at DESC, a.id DESC LIMIT 1),
    (SELECT u.manager_id FROM trackit.users u WHERE u.id = r.requested_by_user_id)
) WHERE r.type IN ('ASSET_CHANGE', 'NEW_ASSET');

UPDATE trackit.requests r SET rejection_reason = (
    SELECT min(c.message) FROM trackit.request_comments c
    WHERE c.request_id = r.id AND c.created_at = r.updated_at
        AND c.user_id = (SELECT a.user_id FROM trackit.audit_logs a
            WHERE a.entity_type = 'REQUEST' AND a.entity_id = r.id AND a.action = 'REQUEST_REJECTED'
            ORDER BY a.created_at DESC, a.id DESC LIMIT 1)
    HAVING count(*) = 1
) WHERE r.status = 'REJECTED';

ALTER TABLE trackit.requests
    ALTER COLUMN code SET NOT NULL,
    ADD CONSTRAINT requests_code_unique UNIQUE(code),
    ADD CONSTRAINT requests_code_check CHECK (btrim(code) <> ''),
    ADD CONSTRAINT request_approval_manager_check CHECK (
        approval_manager_id IS NULL OR (type IN ('ASSET_CHANGE', 'NEW_ASSET') AND approval_manager_id <> requested_by_user_id)
    ),
    ADD CONSTRAINT request_rejection_reason_check CHECK (
        rejection_reason IS NULL OR (status = 'REJECTED' AND btrim(rejection_reason) <> '')
    );
CREATE INDEX request_approval_manager_status_idx ON trackit.requests(approval_manager_id, status);

CREATE TABLE trackit.request_items (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL REFERENCES trackit.requests(id) ON DELETE RESTRICT,
    category_id UUID NOT NULL REFERENCES trackit.asset_categories(id) ON DELETE RESTRICT,
    description TEXT NOT NULL CHECK (btrim(description) <> ''),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
    position INTEGER NOT NULL CHECK (position >= 0),
    UNIQUE(request_id, position)
);
CREATE INDEX request_item_category_idx ON trackit.request_items(category_id);

CREATE FUNCTION trackit.check_request_item_type() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    request_type VARCHAR(32);
BEGIN
    SELECT type INTO request_type FROM trackit.requests WHERE id = NEW.request_id;
    IF request_type IS NOT NULL AND request_type NOT IN ('ASSET_CHANGE', 'NEW_ASSET') THEN
        RAISE EXCEPTION 'Requested equipment must follow an asset approval flow' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER request_item_type_check BEFORE INSERT OR UPDATE ON trackit.request_items
FOR EACH ROW EXECUTE FUNCTION trackit.check_request_item_type();
