package com.trackit.api.imports

import com.trackit.api.exception.ApiFailure
import org.apache.poi.ss.usermodel.CellType
import org.apache.poi.ss.usermodel.DataFormatter
import org.apache.poi.ss.usermodel.IndexedColors
import org.apache.poi.ss.util.CellRangeAddressList
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.springframework.stereotype.Component
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.text.Normalizer
import java.util.Locale
import java.util.zip.ZipInputStream

@Component
class ExcelInventoryFile {
    val columns=listOf("nombre","modelo","condicion","categoria","sede","serie","ram","almacenamiento","estado","comentarios")
    fun parse(bytes:ByteArray,filename:String?):List<ParsedImportRow> {
        if(bytes.isEmpty()) invalid("El archivo está vacío.")
        if(bytes.size>5*1024*1024) throw ApiFailure(413,"IMPORT_TOO_LARGE","El Excel no puede superar 5 MiB.")
        if(filename?.lowercase(Locale.ROOT)?.endsWith(".xlsx")!=true || bytes.size<4 || bytes[0]!=0x50.toByte() || bytes[1]!=0x4b.toByte()) invalid("Usá un archivo Excel .xlsx.")
        checkArchive(bytes)
        try {
            XSSFWorkbook(ByteArrayInputStream(bytes)).use { book ->
                if(book.isMacroEnabled || book.externalLinksTable.isNotEmpty()) invalid("El archivo no admite macros ni vínculos a otros libros.")
                val sheet=book.getSheet("Activos") ?: book.getSheetAt(0)
                if(book.isSheetHidden(book.getSheetIndex(sheet)) || book.isSheetVeryHidden(book.getSheetIndex(sheet))) invalid("La hoja de activos debe estar visible.")
                if(sheet.lastRowNum>1000) throw ApiFailure(413,"TOO_MANY_IMPORT_ROWS","Se admiten hasta 1000 filas de activos.")
                val header=sheet.getRow(0) ?: invalid("Falta la fila de encabezados.")
                if(header.lastCellNum>columns.size) invalid("Hay columnas no reconocidas en la plantilla.")
                val names=(0 until header.lastCellNum.toInt()).map { index ->
                    val cell=header.getCell(index) ?: invalid("Hay encabezados vacíos.")
                    if(cell.cellType!=CellType.STRING) invalid("Los encabezados deben ser texto.")
                    normalize(cell.stringCellValue)
                }
                if(names.distinct().size!=names.size || names.any { it !in columns } || !names.containsAll(listOf("nombre","modelo","condicion"))) invalid("La plantilla necesita encabezados únicos: nombre, modelo y condicion son obligatorios.")
                val formatter=DataFormatter(Locale.ROOT)
                val rows=(1..sheet.lastRowNum).mapNotNull { index ->
                    val row=sheet.getRow(index) ?: return@mapNotNull null
                    val values=linkedMapOf<String,String>();val issues=mutableListOf<ImportIssue>()
                    if(row.lastCellNum>names.size && (names.size until row.lastCellNum.toInt()).any { row.getCell(it)?.cellType?.let { type -> type!=CellType.BLANK }==true }) issues.add(ImportIssue("fila","EXTRA_CELLS","Hay datos fuera de las columnas de la plantilla."))
                    names.forEachIndexed { column,name ->
                        val cell=row.getCell(column)
                        if(cell!=null) when(cell.cellType) {
                            CellType.STRING -> values[name]=cell.stringCellValue.trim()
                            CellType.FORMULA -> issues.add(ImportIssue(name,"FORMULA_NOT_ALLOWED","Ingresá un valor, no una fórmula."))
                            CellType.ERROR,CellType.BOOLEAN -> issues.add(ImportIssue(name,"INVALID_CELL","El tipo de celda no es válido."))
                            CellType.NUMERIC -> if(name=="serie") issues.add(ImportIssue(name,"SERIAL_MUST_BE_TEXT","La serie debe estar guardada como texto para conservar sus dígitos.")) else values[name]=formatter.formatCellValue(cell).trim()
                            else -> values[name]=formatter.formatCellValue(cell).trim()
                        }
                    }
                    values.keys.toList().forEach { field ->
                        if(requireNotNull(values[field]).length>1000) {
                            values[field]=requireNotNull(values[field]).take(1001)
                            issues.add(ImportIssue(field,"CELL_TOO_LONG","La celda supera el tamaño permitido."))
                        }
                    }
                    if(issues.isEmpty() && values.values.all { it.isBlank() }) null else ParsedImportRow(index+1,values,issues)
                }
                if(rows.isEmpty()) invalid("El Excel no contiene activos para revisar.")
                return rows
            }
        } catch(e:ApiFailure) { throw e } catch(e:Exception) { invalid("El libro no es un .xlsx válido o excede los límites de lectura.") }
    }
    fun template():ByteArray {
        XSSFWorkbook().use { book ->
            val sheet=book.createSheet("Activos");sheet.createFreezePane(0,1)
            val required=book.createCellStyle();val font=book.createFont();font.bold=true;font.color=IndexedColors.DARK_RED.index;required.setFont(font)
            val optional=book.createCellStyle();val other=book.createFont();other.bold=true;other.color=IndexedColors.DARK_BLUE.index;optional.setFont(other)
            val text=book.createCellStyle();text.dataFormat=book.createDataFormat().getFormat("@")
            val header=sheet.createRow(0)
            columns.forEachIndexed { i,name -> header.createCell(i).also { it.setCellValue(name);it.cellStyle=if(i<3) required else optional };sheet.setColumnWidth(i,if(name=="comentarios") 40*256 else 24*256);sheet.setDefaultColumnStyle(i,text) }
            val helper=sheet.dataValidationHelper
            listOf(2 to arrayOf("NEW","GOOD","FAIR","POOR"),8 to arrayOf("ACTIVE","INACTIVE","LOST")).forEach { (column,values) ->
                val validation=helper.createValidation(helper.createExplicitListConstraint(values),CellRangeAddressList(1,1000,column,column));validation.showErrorBox=true;sheet.addValidationData(validation)
            }
            val instructions=book.createSheet("Instrucciones")
            listOf("Una fila por activo. Hasta 1000 filas y 5 MiB. No usar fórmulas ni macros.","Obligatorios: nombre, modelo y condicion. El código se genera al confirmar.","condicion: NEW, GOOD, FAIR o POOR. estado vacío: ACTIVE.","categoria y sede: UUID o nombre exacto de un registro activo. Vacíos: se usan los elegidos al cargar.","sede debe ser OFFICE o WAREHOUSE. Los nombres ambiguos requieren UUID.","serie es texto y opcional. No repetir una serie dentro del Excel ni en el inventario.","RAM, almacenamiento y comentarios son opcionales.","La vista previa no crea activos. Luego seleccioná las filas válidas y confirmá.").forEachIndexed { i,line -> instructions.createRow(i).createCell(0).setCellValue(line) }
            instructions.setColumnWidth(0,120*256)
            return ByteArrayOutputStream().also(book::write).toByteArray()
        }
    }
    private fun checkArchive(bytes:ByteArray) {
        try {
            val names=mutableSetOf<String>();var total=0L;var entries=0;var elements=0;var cells=0;var strings=0
            ZipInputStream(ByteArrayInputStream(bytes)).use { zip ->
                while(true) {
                    val entry=zip.nextEntry ?: break
                    val name=entry.name.lowercase(Locale.ROOT)
                    if(++entries>1000 || !names.add(name) || name.startsWith("/") || name.split('/').contains("..") || name.contains("vbaproject") || name.contains("externallinks/") || name.contains("embeddings/")) invalid("El libro contiene elementos no admitidos.")
                    val xml=if(name.endsWith(".xml") || name.endsWith(".rels")) ByteArrayOutputStream() else null
                    var size=0L;val buffer=ByteArray(8192)
                    while(true) {
                        val read=zip.read(buffer);if(read<0) break
                        size+=read;total+=read
                        xml?.write(buffer,0,read)
                        if(size>10*1024*1024 || total>25*1024*1024) throw ApiFailure(413,"IMPORT_ARCHIVE_TOO_LARGE","El contenido expandido del Excel supera el límite permitido.")
                    }
                    if(xml!=null) {
                        val factory=javax.xml.parsers.SAXParserFactory.newInstance();factory.isNamespaceAware=true
                        factory.setFeature(javax.xml.XMLConstants.FEATURE_SECURE_PROCESSING,true)
                        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true)
                        factory.setFeature("http://xml.org/sax/features/external-general-entities",false)
                        factory.setFeature("http://xml.org/sax/features/external-parameter-entities",false)
                        val parser=factory.newSAXParser()
                        parser.setProperty(javax.xml.XMLConstants.ACCESS_EXTERNAL_DTD,"")
                        parser.setProperty(javax.xml.XMLConstants.ACCESS_EXTERNAL_SCHEMA,"")
                        parser.parse(ByteArrayInputStream(xml.toByteArray()),object:org.xml.sax.helpers.DefaultHandler() {
                            private var depth=0
                            override fun startElement(uri:String?,localName:String?,qName:String?,attributes:org.xml.sax.Attributes) {
                                if(++elements>100000 || ++depth>64 || attributes.length>32) tooComplex()
                                if(name.startsWith("xl/worksheets/") && localName=="row" && attributes.getValue("r")?.toIntOrNull()?.let { it>1001 || it<1 }==true) throw ApiFailure(413,"TOO_MANY_IMPORT_ROWS","Se admiten hasta 1000 filas de activos.")
                                if(name.startsWith("xl/worksheets/") && localName=="c" && ++cells>12000) tooComplex()
                                if(name=="xl/sharedstrings.xml" && localName=="si" && ++strings>11000) tooComplex()
                            }
                            override fun endElement(uri:String?,localName:String?,qName:String?) { depth-- }
                            private fun tooComplex():Nothing=throw ApiFailure(413,"IMPORT_STRUCTURE_TOO_LARGE","La estructura del Excel supera los límites permitidos.")
                        })
                    }
                    zip.closeEntry()
                }
            }
            if("[content_types].xml" !in names || "xl/workbook.xml" !in names) invalid("El archivo no contiene un libro Excel compatible.")
        } catch(e:ApiFailure) { throw e } catch(e:Exception) { invalid("No se pudo leer la estructura del Excel.") }
    }
    private fun normalize(value:String)=Normalizer.normalize(value.trim().lowercase(Locale.ROOT),Normalizer.Form.NFD).replace(Regex("\\p{M}+"),"")
    private fun invalid(message:String):Nothing=throw ApiFailure(400,"INVALID_WORKBOOK",message)
}
