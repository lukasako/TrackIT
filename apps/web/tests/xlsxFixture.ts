import { execFileSync } from 'node:child_process';
export function workbook(rows: string[][]): Buffer {
  return execFileSync('python3', ['-c', `
import json,sys,io,zipfile,xml.etree.ElementTree as E
rows=json.load(sys.stdin)
ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
root=E.Element('worksheet',xmlns=ns);data=E.SubElement(root,'sheetData')
for index,values in enumerate(rows,1):
 row=E.SubElement(data,'row',r=str(index))
 for column,value in enumerate(values):
  cell=E.SubElement(row,'c',r=chr(65+column)+str(index),t='inlineStr')
  E.SubElement(E.SubElement(cell,'is'),'t').text=value
out=io.BytesIO()
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
 z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
 z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
 z.writestr('xl/workbook.xml','<workbook xmlns="'+ns+'" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Activos" sheetId="1" r:id="rId1"/></sheets></workbook>')
 z.writestr('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
 z.writestr('xl/worksheets/sheet1.xml',E.tostring(root))
sys.stdout.buffer.write(out.getvalue())
`], { input: JSON.stringify(rows) });
}
