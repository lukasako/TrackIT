// Ejecutar con Node y Playwright disponibles. No modifica valores de los informes.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../evidencias');
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1100},deviceScaleFactor:1});
for(const phase of ['antes','despues']) {
 for(const tool of ['detekt','postgres','k6']) {
  await page.goto('file://'+root+'/'+phase+'/vista-'+tool+'.html');
  await page.screenshot({path:root+'/capturas/'+tool+'-'+phase+'.png',fullPage:true});
 }
 await page.goto('file://'+root+'/'+phase+'/detekt.html');
 await page.screenshot({path:root+'/capturas/detekt-nativo-'+phase+'.png',fullPage:false});
}
await browser.close();
console.log('Ocho capturas de informes generadas.');
