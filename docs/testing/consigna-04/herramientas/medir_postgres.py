"""EXPLAIN real de consultas equivalentes al listado del servicio, sin JOIN de DTO."""
import json,subprocess,sys,statistics,hashlib,uuid
from pathlib import Path
phase=sys.argv[1]
base=Path('docs/testing/consigna-04/evidencias')/phase/'postgres'
base.mkdir(parents=True,exist_ok=True)
user=str(uuid.UUID(hashlib.md5(b'tp4-user-1').hexdigest()))
queries={
 'Q1_listado_global': 'SELECT * FROM trackit.asset_assignments ORDER BY assigned_at DESC,id DESC LIMIT 20',
 'Q2_listado_abiertas': 'SELECT * FROM trackit.asset_assignments WHERE returned_at IS NULL ORDER BY assigned_at DESC,id DESC LIMIT 20',
 'Q3_conteo_abiertas_usuario': f"SELECT count(*) FROM trackit.asset_assignments WHERE user_id='{user}' AND returned_at IS NULL"
}
results={}
for name,sql in queries.items():
 (base/(name+'.sql')).write_text('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+sql+';\n')
 times=[]
 for repeat in range(6):
  cmd=['docker','compose','-p','trackit-tp4','-f','compose.test.yaml','-f','docs/testing/consigna-04/herramientas/compose.medicion.yaml','exec','-T','db-test','psql','-U','postgres','-d','trackit','-A','-t','-v','ON_ERROR_STOP=1','-c','EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+sql]
  output=subprocess.check_output(cmd,text=True)
  (base/f'{name}-{repeat}.json').write_text(output)
  data=json.loads(output)[0]
  if repeat:times.append(data['Execution Time'])
 results[name]={'sql':sql,'mediana_ms':statistics.median(times),'ejecuciones_ms':times,'plan':data['Plan']}
(base/'resumen.json').write_text(json.dumps(results,indent=2))
print(json.dumps({k:{'mediana_ms':v['mediana_ms'],'plan':v['plan']['Node Type']} for k,v in results.items()},indent=2))
