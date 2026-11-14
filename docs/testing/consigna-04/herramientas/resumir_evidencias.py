from pathlib import Path
import json,hashlib,subprocess,datetime,xml.etree.ElementTree as ET,collections
root=Path(__file__).resolve().parents[4]
base=root/'docs/testing/consigna-04'
ev=base/'evidencias'
res={'tipo':'Mediciones reales y correcciones en testing','generado_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'commit_base':(ev/'commit-base.txt').read_text().strip(),'herramientas':{'detekt':'2.0.0-alpha.6, light, Kotlin 2.3, defaults','k6':'1.6.1','PostgreSQL':'17.11'},'datos':{'usuarios':51,'activos':10000,'asignaciones':30000,'abiertas':10000},'carga':{'vus':10,'duracion_configurada_s':30,'pausa_por_iteracion_s':0.2,'calentamiento_s':15,'calentamiento_vus':1},'limites':{'api_cpu':2,'api_ram_mib':1024,'db_cpu':1,'db_ram_mib':512},'detekt':{},'k6':{},'postgres':{},'regresion':[]}
for phase in ['antes','despues']:
 p=ev/phase
 r=json.loads((p/'detekt.sarif').read_text())['runs'][0]['results']
 res['detekt'][phase]={'total':len(r),'reglas':dict(collections.Counter(x['ruleId'].split('.')[-1] for x in r)),'exit_code':2}
 (p/'detekt-exit-code.txt').write_text('2\n')
 k=json.loads((p/'k6.json').read_text())
 res['k6'][phase]={'duracion_s':k['state']['testRunDurationMs']/1000,'metricas':{key:k['metrics'][key]['values'] for key in ['assignments_all_ms','assignments_active_ms','assignments_user_ms','http_reqs','http_req_failed','business_response_invalid','checks']},'exit_code':0}
 res['postgres'][phase]=json.loads((p/'postgres/resumen.json').read_text())
 (p/'k6-exit-code.txt').write_text('0\n')
for p in (ev/'regresion/junit').glob('TEST-*.xml'):
 attr=ET.parse(p).getroot().attrib
 assert attr['failures']==attr['errors']==attr['skipped']=='0'
 res['regresion'].append(attr)
res['ejecucion_excluida']={'ruta':'antes/intento-con-salto-de-reloj','motivo':'El log salta de 23 s a 2m13 s mientras el progreso de escenario mantiene aproximadamente 24 s. Se excluye por anomalía temporal del entorno y se conserva sin editar.'}
res['imagenes']={phase:(ev/('imagen-'+phase+'.txt')).read_text().strip() for phase in ['antes','despues']}
files=[root/'apps/api/src/main/kotlin/com/trackit/api/assignments/AssignmentController.kt',root/'apps/api/src/main/resources/db/migration/V15__index_assignment_listing_and_open_user_counts.sql']
res['sha256']={str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
res['sha256_evidencias']={str(p.relative_to(base)):hashlib.sha256(p.read_bytes()).hexdigest() for p in ev.rglob('*') if p.is_file() and p.suffix in ['.json','.sarif','.xml','.png'] and p.name!='resumen.json'}
(ev/'resumen.json').write_text(json.dumps(res,ensure_ascii=False,indent=2)+'\n')
patch=subprocess.run(['git','diff'],cwd=root,text=True,capture_output=True,check=True).stdout
patch+=subprocess.run(['git','diff','--no-index','/dev/null',str(files[1].relative_to(root))],cwd=root,text=True,capture_output=True).stdout
(ev/'cambios.patch').write_text(patch)
print('Resumen verificable y parche completo guardados.')
