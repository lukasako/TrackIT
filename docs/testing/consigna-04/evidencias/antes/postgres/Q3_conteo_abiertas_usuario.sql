EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT count(*) FROM trackit.asset_assignments WHERE user_id='4278c11b-16c6-390a-2757-92624986ab3e' AND returned_at IS NULL;
