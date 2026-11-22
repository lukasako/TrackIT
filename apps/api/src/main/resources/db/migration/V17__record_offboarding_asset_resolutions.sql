ALTER TABLE trackit.lifecycle_assignments
    ADD COLUMN recovery_outcome VARCHAR(32),
    ADD COLUMN recovery_reason VARCHAR(1000),
    ADD COLUMN resolved_at TIMESTAMPTZ,
    ADD COLUMN resolved_by_user_id UUID REFERENCES trackit.users(id) ON DELETE RESTRICT,
    ADD COLUMN received_condition VARCHAR(32),
    ADD COLUMN received_location_id UUID REFERENCES trackit.locations(id) ON DELETE RESTRICT,
    ADD CONSTRAINT lifecycle_recovery_complete CHECK (
        (recovery_outcome IS NULL AND recovery_reason IS NULL AND resolved_at IS NULL AND resolved_by_user_id IS NULL AND received_condition IS NULL AND received_location_id IS NULL)
        OR (recovery_outcome IS NOT NULL AND recovery_outcome IN ('RECEIVED', 'LOSS_ACCEPTED') AND recovery_reason IS NOT NULL AND length(btrim(recovery_reason)) > 0 AND resolved_at IS NOT NULL AND resolved_by_user_id IS NOT NULL
            AND ((recovery_outcome = 'LOSS_ACCEPTED' AND received_condition IS NULL AND received_location_id IS NULL)
              OR (recovery_outcome = 'RECEIVED' AND received_condition IS NOT NULL AND received_condition IN ('NEW','GOOD','FAIR','POOR') AND received_location_id IS NOT NULL)))
    );
CREATE INDEX lifecycle_recovery_actor_idx ON trackit.lifecycle_assignments(resolved_by_user_id) WHERE resolved_by_user_id IS NOT NULL;
CREATE INDEX lifecycle_recovery_location_idx ON trackit.lifecycle_assignments(received_location_id) WHERE received_location_id IS NOT NULL;
UPDATE trackit.lifecycle_tasks t SET description = 'Registrar la devolución de los activos o documentar las pérdidas con confirmación de ADMIN/Soporte.'
FROM trackit.employee_lifecycles l WHERE t.lifecycle_id = l.id AND l.type = 'OFFBOARDING' AND l.status = 'IN_PROGRESS' AND t.code = 'assets';
