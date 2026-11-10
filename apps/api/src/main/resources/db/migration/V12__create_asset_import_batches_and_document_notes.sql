CREATE TABLE trackit.asset_import_batches (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    status VARCHAR(16) NOT NULL CHECK(status IN ('PREVIEW','COMPLETED')),
    payload JSONB NOT NULL CHECK(jsonb_typeof(payload)='array'),
    total_rows INTEGER NOT NULL CHECK(total_rows BETWEEN 1 AND 1000),
    valid_rows INTEGER NOT NULL CHECK(valid_rows BETWEEN 0 AND total_rows),
    selected_rows INTEGER[] NOT NULL DEFAULT '{}',
    result JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(result)='array'),
    skipped JSONB NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(skipped)='array'),
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL CHECK(expires_at>created_at),
    completed_at TIMESTAMPTZ,
    CHECK((status='PREVIEW' AND completed_at IS NULL AND cardinality(selected_rows)=0)
        OR (status='COMPLETED' AND completed_at IS NOT NULL AND completed_at>=created_at
            AND cardinality(selected_rows)>0 AND cardinality(selected_rows)<=valid_rows))
);
CREATE INDEX asset_import_owner_date_idx ON trackit.asset_import_batches(user_id,created_at,id);
CREATE INDEX asset_import_expiry_idx ON trackit.asset_import_batches(expires_at) WHERE status='PREVIEW';
ALTER TABLE trackit.asset_documents ADD COLUMN comments TEXT;
