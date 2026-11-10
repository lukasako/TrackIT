CREATE TABLE trackit.locations (
    id UUID PRIMARY KEY,
    name VARCHAR(160) NOT NULL CHECK (btrim(name) <> ''),
    type VARCHAR(32) NOT NULL CHECK (type IN ('OFFICE', 'WAREHOUSE', 'HOME')),
    country VARCHAR(80) NOT NULL,
    province VARCHAR(80) NOT NULL,
    city VARCHAR(80) NOT NULL,
    address VARCHAR(160) NOT NULL,
    postal_code VARCHAR(20),
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    status VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT locations_coordinates_check CHECK (
        (latitude IS NULL AND longitude IS NULL)
        OR (latitude IS NOT NULL AND longitude IS NOT NULL
            AND latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
    )
);

CREATE TABLE trackit.users (
    id UUID PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL CHECK (btrim(first_name) <> ''),
    last_name VARCHAR(100) NOT NULL CHECK (btrim(last_name) <> ''),
    email VARCHAR(160) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL CHECK (btrim(password_hash) <> ''),
    phone VARCHAR(40),
    employee_id VARCHAR(80),
    status VARCHAR(32) NOT NULL CHECK (status IN ('ACTIVE', 'INACTIVE')),
    manager_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    location_id UUID REFERENCES trackit.locations(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT users_email_normalization_check CHECK (email = lower(btrim(email)) AND email <> ''),
    CONSTRAINT users_manager_check CHECK (manager_id IS NULL OR manager_id <> id),
    CONSTRAINT users_dates_check CHECK (updated_at >= created_at)
);

CREATE INDEX users_manager_idx ON trackit.users(manager_id);
CREATE INDEX users_location_idx ON trackit.users(location_id);

CREATE TABLE trackit.user_roles (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES trackit.users(id) ON DELETE RESTRICT,
    role_id UUID NOT NULL REFERENCES trackit.roles(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX user_roles_role_idx ON trackit.user_roles(role_id);

CREATE TABLE trackit.asset_categories (
    id UUID PRIMARY KEY,
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX asset_categories_name_unique ON trackit.asset_categories(lower(btrim(name)));

CREATE TABLE trackit.assets (
    id UUID PRIMARY KEY,
    asset_tag VARCHAR(80) NOT NULL UNIQUE CHECK (btrim(asset_tag) <> ''),
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    model VARCHAR(120) NOT NULL CHECK (btrim(model) <> ''),
    serial_number VARCHAR(100),
    renewal_date DATE,
    ram VARCHAR(40),
    storage VARCHAR(60),
    status VARCHAR(32) NOT NULL CHECK (status IN ('ACTIVE', 'INACTIVE', 'LOST')),
    condition VARCHAR(32) NOT NULL CHECK (condition IN ('NEW', 'GOOD', 'FAIR', 'POOR')),
    comments TEXT,
    category_id UUID NOT NULL REFERENCES trackit.asset_categories(id) ON DELETE RESTRICT,
    location_id UUID NOT NULL REFERENCES trackit.locations(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT assets_serial_number_check CHECK (serial_number IS NULL OR btrim(serial_number) <> ''),
    CONSTRAINT assets_dates_check CHECK (updated_at >= created_at)
);

CREATE UNIQUE INDEX assets_serial_number_unique ON trackit.assets(lower(btrim(serial_number)))
    WHERE serial_number IS NOT NULL;
CREATE INDEX assets_category_status_idx ON trackit.assets(category_id, status);
CREATE INDEX assets_location_idx ON trackit.assets(location_id);
CREATE INDEX assets_renewal_date_idx ON trackit.assets(renewal_date) WHERE renewal_date IS NOT NULL;

CREATE TABLE trackit.asset_assignments (
    id UUID PRIMARY KEY,
    asset_id UUID NOT NULL REFERENCES trackit.assets(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    assigned_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    assigned_at TIMESTAMPTZ NOT NULL,
    assigned_condition VARCHAR(32) NOT NULL CHECK (assigned_condition IN ('NEW', 'GOOD', 'FAIR', 'POOR')),
    returned_at TIMESTAMPTZ,
    returned_condition VARCHAR(32) CHECK (returned_condition IN ('NEW', 'GOOD', 'FAIR', 'POOR')),
    returned_by_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    return_comments TEXT,
    comments TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT asset_assignments_dates_check CHECK (returned_at IS NULL OR returned_at >= assigned_at),
    CONSTRAINT asset_assignments_return_check CHECK (
        (returned_at IS NULL AND returned_condition IS NULL AND returned_by_user_id IS NULL AND return_comments IS NULL)
        OR (returned_at IS NOT NULL AND returned_condition IS NOT NULL AND returned_by_user_id IS NOT NULL)
    )
);

CREATE UNIQUE INDEX asset_assignments_one_active_unique ON trackit.asset_assignments(asset_id)
    WHERE returned_at IS NULL;
CREATE INDEX asset_assignments_user_date_idx ON trackit.asset_assignments(user_id, assigned_at DESC);
CREATE INDEX asset_assignments_asset_date_idx ON trackit.asset_assignments(asset_id, assigned_at DESC);

CREATE TABLE trackit.asset_documents (
    id UUID PRIMARY KEY,
    asset_id UUID NOT NULL REFERENCES trackit.assets(id) ON DELETE RESTRICT,
    file_name VARCHAR(255) NOT NULL CHECK (btrim(file_name) <> ''),
    file_url TEXT NOT NULL CHECK (btrim(file_url) <> ''),
    document_type VARCHAR(32) NOT NULL CHECK (document_type IN ('INVOICE', 'PHOTO', 'WARRANTY', 'OTHER')),
    uploaded_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX asset_documents_asset_idx ON trackit.asset_documents(asset_id);

CREATE TABLE trackit.audit_logs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    entity_type VARCHAR(32) NOT NULL CHECK (entity_type IN ('USER', 'ASSET', 'ASSET_CATEGORY', 'REQUEST', 'SHIPMENT', 'EMPLOYEE_LIFECYCLE')),
    entity_id UUID NOT NULL,
    action VARCHAR(80) NOT NULL CHECK (btrim(action) <> ''),
    old_value TEXT,
    new_value TEXT,
    result VARCHAR(32) NOT NULL CHECK (btrim(result) <> ''),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX audit_logs_resource_date_idx ON trackit.audit_logs(entity_type, entity_id, created_at, id);
REVOKE UPDATE, DELETE, TRUNCATE ON trackit.audit_logs FROM trackit_app;
