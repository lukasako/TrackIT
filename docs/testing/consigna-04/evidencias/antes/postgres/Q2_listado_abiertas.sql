EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM trackit.asset_assignments WHERE returned_at IS NULL ORDER BY assigned_at DESC,id DESC LIMIT 20;
