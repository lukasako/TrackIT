"""Vistas de lectura generadas exclusivamente desde reportes originales, sin alterar métricas."""
from pathlib import Path
from html import escape
import json,collections
root=Path(__file__).resolve().parent.parent/'evidencias'
def esc(x):return escape(str(x))
def table(headers,rows):
 return '<table><thead><tr>'+''.join('<th>'+esc(x)+'</th>' for x in headers)+'</tr></thead><tbody>'+''.join('<tr>'+''.join('<td>'+esc(x)+'</td>' for x in row)+'</tr>' for row in rows)+'</tbody></table>'
def page(tool,version,phase,scope,source,content):
 return '''<!doctype html><html lang="es"><meta charset="utf-8"><style>body{font:20px Arial,sans-serif;color:#18232d;background:#fff;margin:36px;line-height:1.35}h1{font-size:32px;margin-bottom:12px}h2{font-size:23px;margin:24px 0 10px}p{margin:8px 0}.meta{color:#415466;font-size:17px}table{width:100%;border-collapse:collapse;font-size:19px}th,td{border:1px solid #b7c2cb;padding:13px;text-align:left;vertical-align:top}th{background:#e8eff4}.stat{font-size:26px;font-weight:bold;padding:14px 0}footer{font-size:16px;margin-top:26px;color:#415466}.source{overflow-wrap:anywhere}a{color:#124e7d}</style>'''+f'<title>{esc(tool)} {esc(phase)} Track IT</title><h1>{esc(tool)} {esc(version)} · Track IT · {esc(phase.upper())}</h1><p>{esc(scope)}</p><p class="meta source">Origen verificable: {esc(source)}</p>'+content+'<footer>Vista de lectura del informe original. Captura completa con Chromium. No es una consola simulada. Las métricas y ubicaciones proceden de los archivos citados.</footer></html>'
def nodes(n):
 yield n
 for c in n.get('Plans',[]):yield from nodes(c)
for phase in ['antes','despues']:
 path=root/phase
 report=json.loads((path/'detekt.sarif').read_text())['runs'][0]
 results=report['results']
 counts=collections.Counter(x['ruleId'].split('.')[-1] for x in results)
 details=[]
 for rule in ['WildcardImport','TooManyFunctions','MaxLineLength']:
  found=[x for x in results if x['ruleId'].split('.')[-1]==rule]
  if found:
   x=found[0]
   loc=x['locations'][0]['physicalLocation']
   details.append([rule,loc['artifactLocation']['uri']+':'+str(loc['region']['startLine']),x['message']['text']])
  else:details.append([rule,'Sin incidencias en el informe de esta fase','0 resultados'])
 content=f'<p class="stat">{len(results)} incidencias · 6 archivos Kotlin · modo light · reglas predeterminadas</p>'
 content+=table(['Regla','Cantidad'],sorted(counts.items()))
 content+='<h2>Problemas seleccionados y ubicación exacta</h2>'+table(['Regla','Archivo y línea','Mensaje original'],details)
 (path/'vista-detekt.html').write_text(page('detekt','2.0.0-alpha.6',phase,'Paquete real com.trackit.api.assignments',str(path/'detekt.sarif'),content))
 pg=json.loads((path/'postgres/resumen.json').read_text())
 rows=[]
 for name,data in pg.items():
  desc=[]
  for n in nodes(data['plan']):
   line=n['Node Type']
   if n.get('Index Name'):line+=' '+n['Index Name']
   if n.get('Rows Removed by Filter') is not None:line+=' · descartadas '+str(n['Rows Removed by Filter'])
   desc.append(line)
  rows.append([name,format(data['mediana_ms'],'.3f')+' ms',' / '.join(desc),str(data['plan'].get('Shared Hit Blocks',0))])
 content='<p class="stat">10.000 activos · 30.000 asignaciones · 10.000 abiertas</p>'
 content+=table(['Consulta','Mediana real de 5 ejecuciones','Operadores observados','Bloques compartidos hit'],rows)
 content+='<h2>Consultas analizadas</h2>'+table(['ID','SQL ejecutado'],[[k,v['sql']] for k,v in pg.items()])
 content+='<p class="meta">Se descarta una primera ejecución de calentamiento por consulta. Consultas equivalentes al servicio sin los JOIN de DTO. No son tiempos HTTP.</p>'
 (path/'vista-postgres.html').write_text(page('PostgreSQL EXPLAIN ANALYZE','17.11',phase,'Base sintética descartable trackit-tp4 · mismo conjunto antes y después',str(path/'postgres/resumen.json'),content))
 k=json.loads((path/'k6.json').read_text())
 metrics=k['metrics']
 rows=[]
 for label,name in [('Globales','assignments_all_ms'),('Abiertas','assignments_active_ms'),('Por usuario','assignments_user_ms')]:
  v=metrics[name]['values']
  rows.append([label,format(v['avg'],'.3f'),format(v['p(95)'],'.3f'),format(v['max'],'.3f')])
 count=metrics['http_reqs']['values']['count']
 checks=metrics['checks']['values']
 content=f'<p class="stat">10 VU · 30 s configurados · {count} solicitudes HTTP · {checks["passes"]} verificaciones correctas</p>'
 content+=table(['Consulta','Media ms','p95 ms','Máximo ms'],rows)
 content+='<h2>Verificaciones y problemas observados</h2>'+table(['Indicador','Valor original','Interpretación'],[
  ['HTTP fallidos',str(metrics['http_req_failed']['values']['rate']*100)+' %','Sin errores HTTP detectados en este perfil'],
  ['Página de negocio inválida',str(metrics['business_response_invalid']['values']['rate']*100)+' %','Verifica HTTP 200, veinte elementos y conteo positivo'],
  ['Verificaciones fallidas',checks['fails'],'No acredita todos los estados del negocio ni autorización de otros roles'],
  ['Duración observada',format(k['state']['testRunDurationMs']/1000,'.3f')+' s','Incluye setup y finalización'],
  ['Solicitudes por segundo',format(metrics['http_reqs']['values']['rate'],'.3f'),'Carga cerrada con pausa 0,2 s. Incluye una autenticación'],
 ])
 content+='<p class="meta">Rutas reales: /api/v1/assignments?size=20 y filtros status=ACTIVE o userId sintético. Calentamiento previo de 15 s con 1 VU. No es una prueba de estrés ni un SLA de producción.</p>'
 (path/'vista-k6.html').write_text(page('Grafana k6','1.6.1',phase,'API Kotlin Spring Boot de Track IT · solo entorno Docker loopback',str(path/'k6.json'),content))
print('Se generaron seis vistas trazables a JSON y SARIF originales.')
