CREATE TABLE trackit.employee_lifecycles (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    type VARCHAR(32) NOT NULL CHECK (type IN ('ONBOARDING', 'OFFBOARDING')),
    status VARCHAR(32) NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    start_date DATE NOT NULL,
    target_date DATE NOT NULL CHECK (target_date >= start_date),
    notes TEXT,
    created_by_user_id UUID NOT NULL REFERENCES trackit.users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL CHECK (updated_at >= created_at),
    completed_at TIMESTAMPTZ,
    CONSTRAINT lifecycle_completion_check CHECK (
        (status = 'COMPLETED' AND completed_at IS NOT NULL AND completed_at >= created_at)
        OR (status <> 'COMPLETED' AND completed_at IS NULL)
    )
);
CREATE UNIQUE INDEX lifecycle_one_open_type_unique ON trackit.employee_lifecycles(user_id, type) WHERE status = 'IN_PROGRESS';
CREATE INDEX lifecycle_user_created_idx ON trackit.employee_lifecycles(user_id, created_at, id);
CREATE INDEX lifecycle_status_target_idx ON trackit.employee_lifecycles(status, target_date);

CREATE TABLE trackit.lifecycle_tasks (
    id UUID PRIMARY KEY,
    lifecycle_id UUID NOT NULL REFERENCES trackit.employee_lifecycles(id) ON DELETE RESTRICT,
    code VARCHAR(40) NOT NULL CHECK (btrim(code) <> ''),
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    description TEXT,
    required BOOLEAN NOT NULL,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    position INTEGER NOT NULL CHECK (position >= 0),
    completed_by_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    completed_at TIMESTAMPTZ,
    UNIQUE(lifecycle_id, code),
    CONSTRAINT lifecycle_task_completion_check CHECK (
        (completed AND completed_by_user_id IS NOT NULL AND completed_at IS NOT NULL)
        OR (NOT completed AND completed_by_user_id IS NULL AND completed_at IS NULL)
    )
);
CREATE INDEX lifecycle_task_order_idx ON trackit.lifecycle_tasks(lifecycle_id, position, id);

CREATE TABLE trackit.lifecycle_assignments (
    id UUID PRIMARY KEY,
    lifecycle_id UUID NOT NULL REFERENCES trackit.employee_lifecycles(id) ON DELETE RESTRICT,
    assignment_id UUID NOT NULL REFERENCES trackit.asset_assignments(id) ON DELETE RESTRICT,
    UNIQUE(lifecycle_id, assignment_id)
);
CREATE INDEX lifecycle_assignment_assignment_idx ON trackit.lifecycle_assignments(assignment_id);

CREATE TABLE trackit.lifecycle_asset_requirements (
    id UUID PRIMARY KEY,
    lifecycle_id UUID NOT NULL REFERENCES trackit.employee_lifecycles(id) ON DELETE RESTRICT,
    category_id UUID NOT NULL REFERENCES trackit.asset_categories(id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    description TEXT,
    UNIQUE(lifecycle_id, category_id)
);
CREATE INDEX lifecycle_requirement_category_idx ON trackit.lifecycle_asset_requirements(category_id);

CREATE FUNCTION trackit.check_lifecycle_assignment_user() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    lifecycle_user UUID;
    assignment_user UUID;
BEGIN
    SELECT user_id INTO lifecycle_user FROM trackit.employee_lifecycles WHERE id = NEW.lifecycle_id;
    SELECT user_id INTO assignment_user FROM trackit.asset_assignments WHERE id = NEW.assignment_id;
    IF lifecycle_user IS NOT NULL AND assignment_user IS NOT NULL AND lifecycle_user <> assignment_user THEN
        RAISE EXCEPTION 'Assignment and lifecycle must belong to the same user' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER lifecycle_assignment_user_check BEFORE INSERT OR UPDATE ON trackit.lifecycle_assignments
FOR EACH ROW EXECUTE FUNCTION trackit.check_lifecycle_assignment_user();
