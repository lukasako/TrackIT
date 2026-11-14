import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';
const list = new Trend('assignments_all_ms', true);
const active = new Trend('assignments_active_ms', true);
const personal = new Trend('assignments_user_ms', true);
const errors = new Rate('business_response_invalid');
export const options = {
  scenarios: {consulta: {executor:'constant-vus', vus:10, duration:'30s', gracefulStop:'10s'}},
  summaryTrendStats:['avg','min','med','max','p(90)','p(95)'],
};
export function setup() {
  const response = http.post('http://api-test:8080/api/v1/auth/login',
    JSON.stringify({email:'tp4-admin@example.invalid',password:'TP4!Synthetic2026',clientType:'MOBILE'}),
    {headers:{'Content-Type':'application/json'},tags:{name:'autenticacion_previa'}});
  if (response.status !== 200) throw new Error('No se pudo autenticar la cuenta sintética');
  return {token:response.json('accessToken')};
}
function read(path, name, metric, token) {
  const response=http.get('http://api-test:8080'+path,{headers:{Authorization:'Bearer '+token},tags:{name}});
  metric.add(response.timings.duration);
  let valid=false;
  if(response.status===200) {
    const body=response.json();
    valid=Array.isArray(body.items) && body.items.length===20 && body.totalElements>0;
  }
  errors.add(!valid);
  check(response,{[name+' devuelve 200 y página de 20 movimientos']:()=>valid});
}
export default function(data) {
  read('/api/v1/assignments?size=20','asignaciones_globales',list,data.token);
  read('/api/v1/assignments?size=20&status=ACTIVE','asignaciones_abiertas',active,data.token);
  read('/api/v1/assignments?size=20&userId=4278c11b-16c6-390a-2757-92624986ab3e','asignaciones_por_usuario',personal,data.token);
  sleep(0.2);
}
export function handleSummary(data) {return {'/results/k6.json':JSON.stringify(data,null,2)};}
