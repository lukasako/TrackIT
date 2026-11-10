CREATE TABLE trackit.roles (
    id UUID PRIMARY KEY,
    name VARCHAR(32) NOT NULL UNIQUE,
    description VARCHAR(255),
    CONSTRAINT roles_name_check CHECK (name IN ('ADMIN', 'IT_SUPPORT', 'HR', 'MANAGER', 'EMPLOYEE'))
);

INSERT INTO trackit.roles (id, name, description) VALUES
    ('00000000-0000-0000-0000-000000000001', 'ADMIN', 'Administrador'),
    ('00000000-0000-0000-0000-000000000002', 'IT_SUPPORT', 'Soporte IT'),
    ('00000000-0000-0000-0000-000000000003', 'HR', 'Recursos Humanos'),
    ('00000000-0000-0000-0000-000000000004', 'MANAGER', 'Manager'),
    ('00000000-0000-0000-0000-000000000005', 'EMPLOYEE', 'Empleado');

REVOKE ALL ON TABLE trackit.flyway_schema_history FROM trackit_app;
