\set ON_ERROR_STOP on
-- Datos exclusivamente sintéticos para la base descartable trackit-tp4.
INSERT INTO trackit.users(id,first_name,last_name,email,password_hash,status,created_at,updated_at)
SELECT md5('tp4-user-'||g)::uuid,'TP4','Empleado '||g,'tp4-user-'||g||'@example.invalid',password_hash,'ACTIVE',now(),now()
FROM generate_series(1,50) g CROSS JOIN trackit.users u WHERE u.email='tp4-admin@example.invalid';
INSERT INTO trackit.user_roles(id,user_id,role_id,created_at)
SELECT md5('tp4-role-'||g)::uuid,md5('tp4-user-'||g)::uuid,r.id,now()
FROM generate_series(1,50) g CROSS JOIN trackit.roles r WHERE r.name='EMPLOYEE';
INSERT INTO trackit.locations(id,name,type,country,province,city,address,status,created_at)
VALUES(md5('tp4-location')::uuid,'Depósito sintético','WAREHOUSE','Prueba','Prueba','Prueba','Dirección sintética','ACTIVE',now());
INSERT INTO trackit.asset_categories(id,name,created_at) VALUES(md5('tp4-category')::uuid,'TP4 sintético',now());
INSERT INTO trackit.assets(id,asset_tag,name,model,status,condition,category_id,location_id,created_at,updated_at)
SELECT md5('tp4-asset-'||g)::uuid,'TP4-'||lpad(g::text,6,'0'),'Equipo sintético '||g,'Modelo TP4','ACTIVE','GOOD',
md5('tp4-category')::uuid,md5('tp4-location')::uuid,'2025-01-01','2025-01-01' FROM generate_series(1,10000) g;
INSERT INTO trackit.asset_assignments(id,asset_id,user_id,assigned_by_user_id,assigned_at,assigned_condition,
returned_at,returned_condition,returned_by_user_id,created_at)
SELECT md5('tp4-assignment-'||g||'-'||cycle)::uuid,md5('tp4-asset-'||g)::uuid,
md5('tp4-user-'||(1+g%50))::uuid,u.id,
'2026-01-01'::timestamptz+cycle*interval '10 days'+g*interval '1 second','GOOD',
CASE WHEN cycle<3 THEN '2026-01-02'::timestamptz+cycle*interval '10 days'+g*interval '1 second' END,
CASE WHEN cycle<3 THEN 'GOOD' END,CASE WHEN cycle<3 THEN u.id END,
'2026-01-01'::timestamptz+cycle*interval '10 days'+g*interval '1 second'
FROM generate_series(1,10000) g CROSS JOIN generate_series(1,3) cycle CROSS JOIN trackit.users u
WHERE u.email='tp4-admin@example.invalid';
ANALYZE trackit.users;
ANALYZE trackit.assets;
ANALYZE trackit.asset_assignments;
SELECT 'usuarios',count(*) FROM trackit.users UNION ALL SELECT 'activos',count(*) FROM trackit.assets
UNION ALL SELECT 'asignaciones',count(*) FROM trackit.asset_assignments
UNION ALL SELECT 'asignaciones_abiertas',count(*) FROM trackit.asset_assignments WHERE returned_at IS NULL;
