package com.trackit.api.imports

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.PageResponse
import com.trackit.api.identity.IdentityWriteLock
import com.trackit.api.inventory.*
import com.trackit.api.traceability.AuditEntityType
import jakarta.validation.Validator
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.ObjectMapper
import java.sql.Timestamp
import java.time.Clock
import java.time.Instant
import java.util.Locale
import java.util.UUID

@Service
class AssetImportService(private val jdbc:JdbcTemplate,private val excel:ExcelInventoryFile,private val access:InventoryAccess,
    private val lock:IdentityWriteLock,private val assets:AssetService,private val validator:Validator,
    private val trace:InventoryTrace,private val mapper:ObjectMapper,private val clock:Clock, transactionManager:org.springframework.transaction.PlatformTransactionManager) {
    @Transactional(readOnly=true)
    fun list(actorId:UUID,page:Int,size:Int):PageResponse<ImportBatchSummary> {
        access.manager(actorId)
        inventoryPage(page,size,"createdAt","desc",mapOf("createdAt" to "createdAt"))
        val total=requireNotNull(jdbc.queryForObject("select count(*) from trackit.asset_import_batches where user_id=?",Long::class.java,actorId))
        val rows=jdbc.query("select *,case when status='COMPLETED' then cardinality(selected_rows) end imported_count from trackit.asset_import_batches where user_id=? order by created_at desc,id desc limit ? offset ?",{r,_ ->
            ImportBatchSummary(r.getObject("id",UUID::class.java),r.getString("status"),r.getTimestamp("created_at").toInstant(),r.getTimestamp("expires_at").toInstant(),r.getInt("total_rows"),r.getInt("valid_rows"),(r.getObject("imported_count") as? Number)?.toInt())
        },actorId,size,page.toLong()*size)
        return PageResponse(rows,page,size,total,((total+size-1)/size).toInt())
    }
    @Transactional(readOnly=true)
    fun template(actorId:UUID):ByteArray { access.manager(actorId);return excel.template() }
    private val transactions=org.springframework.transaction.support.TransactionTemplate(transactionManager)
    fun preview(actorId:UUID,bytes:ByteArray,filename:String?,categoryId:UUID?,locationId:UUID?):ImportPreview {
        transactions.execute { access.manager(actorId); Unit }
        if(jdbc.queryForObject("select count(*) from trackit.asset_import_batches where user_id=? and status='PREVIEW' and expires_at>now()",Long::class.java,actorId)!!>=10) throw ApiFailure(409,"TOO_MANY_PREVIEWS","Tenés diez lotes pendientes. Descartá uno antes de cargar otro.")
        val parsed=excel.parse(bytes,filename)
        val duplicates=parsed.mapNotNull { it.values["serie"]?.takeIf(String::isNotBlank)?.lowercase(Locale.ROOT) }.groupingBy { it }.eachCount().filterValues { it>1 }.keys
        val rows=parsed.map { resolve(it,categoryId,locationId,duplicates) }
        return requireNotNull(transactions.execute {
        jdbc.execute("set local lock_timeout = '3s'")
        access.manager(actorId,true)
        val id=UUID.randomUUID();val now=clock.instant();val expiry=now.plusSeconds(86400)
        jdbc.update("delete from trackit.asset_import_batches where user_id=? and status='PREVIEW' and expires_at<=?",actorId,Timestamp.from(now))
        val pending=requireNotNull(jdbc.queryForObject("select count(*) from trackit.asset_import_batches where user_id=? and status='PREVIEW'",Long::class.java,actorId))
        if(pending>=10) throw ApiFailure(409,"TOO_MANY_PREVIEWS","Tenés diez lotes pendientes. Descartá uno antes de cargar otro.")
        jdbc.update("insert into trackit.asset_import_batches(id,user_id,status,payload,total_rows,valid_rows,created_at,expires_at) values (?,?,'PREVIEW',?::jsonb,?,?,?,?)",id,actorId,mapper.writeValueAsString(rows),rows.size,rows.count { it.errors.isEmpty() },Timestamp.from(now),Timestamp.from(expiry))
        ImportPreview(id,"PREVIEW",now,expiry,rows.size,rows.count { it.errors.isEmpty() },rows.count { it.errors.isNotEmpty() },rows)
        })
    }
    @Transactional(readOnly=true)
    fun review(actorId:UUID,id:UUID):ImportPreview {
        access.manager(actorId)
        val batch=batch(actorId,id,false)
        if(batch.status!="PREVIEW") throw ApiFailure(409,"IMPORT_COMPLETED","El lote ya fue confirmado; consultá su resultado.")
        live(batch)
        return ImportPreview(id,batch.status,batch.createdAt,batch.expiresAt,batch.total,batch.valid,batch.total-batch.valid,mapper.readValue(batch.payload,Array<ImportRow>::class.java).toList())
    }
    @Transactional
    fun confirm(actorId:UUID,id:UUID,selected:List<Int?>):ImportResult {
        lock.acquire();val actor=access.manager(actorId,true);val batch=batch(actorId,id,true)
        val rows=selected.filterNotNull().sorted()
        if(rows.isEmpty() || rows.size>1000 || rows.size!=selected.size || rows.distinct().size!=rows.size || rows.any { it<2 }) throw ApiFailure(400,"INVALID_IMPORT_SELECTION","Seleccioná filas diferentes de la vista previa.")
        if(batch.status=="COMPLETED") {
            if(batch.selected!=mapper.writeValueAsString(rows)) throw ApiFailure(409,"IMPORT_ALREADY_CONFIRMED","Ese lote ya fue confirmado con otra selección.")
            val result=mapper.readValue(batch.result,Array<ImportedAsset>::class.java).toList()
            return ImportResult(id,result.size,batch.total-result.size,result,mapper.readValue(batch.skipped,Array<ImportRejectedRow>::class.java).toList())
        }
        live(batch)
        val preview=mapper.readValue(batch.payload,Array<ImportRow>::class.java).associateBy { it.rowNumber }
        val chosen=rows.map { row -> preview[row]?.takeIf { it.errors.isEmpty() && it.data!=null } ?: throw ApiFailure(400,"INVALID_IMPORT_SELECTION","La selección incluye una fila inexistente o con errores.") }
        chosen.forEach { row ->
            val data=requireNotNull(row.data)
            val issues=validate(data)
            if(issues.isNotEmpty()) throw ApiFailure(409,"IMPORT_STALE","La fila ${row.rowNumber} ya no es válida. Generá una nueva vista previa.")
        }
        val imported=chosen.map { row ->
            val data=requireNotNull(row.data)
            val asset=assets.create(actorId,input(data))
            trace.record(actor,AuditEntityType.ASSET,asset.id,"ASSET_IMPORTED",null,mapOf("batchId" to id,"rowNumber" to row.rowNumber))
            ImportedAsset(row.rowNumber,asset.id,asset.code)
        }
        val rejected=preview.values.filter { it.rowNumber !in rows }.sortedBy { it.rowNumber }.map {
            ImportRejectedRow(it.rowNumber,it.errors.ifEmpty { listOf(ImportIssue("fila","NOT_SELECTED","La fila válida no fue seleccionada para importar.")) })
        }
        jdbc.update { connection ->
            connection.prepareStatement("update trackit.asset_import_batches set status='COMPLETED',payload='[]'::jsonb,selected_rows=?,result=?::jsonb,completed_at=?,skipped=?::jsonb where id=?").apply {
                setArray(1,connection.createArrayOf("integer",rows.toTypedArray()))
                setString(2,mapper.writeValueAsString(imported));setTimestamp(3,Timestamp.from(maxOf(clock.instant(),batch.createdAt)));setString(4,mapper.writeValueAsString(rejected));setObject(5,id)
            }
        }
        return ImportResult(id,imported.size,batch.total-imported.size,imported,rejected)
    }
    @Transactional
    fun discard(actorId:UUID,id:UUID) {
        lock.acquire();access.manager(actorId,true);val batch=batch(actorId,id,true)
        if(batch.status!="PREVIEW") throw ApiFailure(409,"IMPORT_COMPLETED","Un lote confirmado conserva su resultado.")
        jdbc.update("delete from trackit.asset_import_batches where id=?",id)
    }
    @Transactional(readOnly=true)
    fun result(actorId:UUID,id:UUID):ImportResult {
        access.manager(actorId);val batch=batch(actorId,id,false)
        if(batch.status!="COMPLETED") throw ApiFailure(409,"IMPORT_NOT_CONFIRMED","El lote todavía no fue confirmado.")
        val rows=mapper.readValue(batch.result,Array<ImportedAsset>::class.java).toList()
        return ImportResult(id,rows.size,batch.total-rows.size,rows,mapper.readValue(batch.skipped,Array<ImportRejectedRow>::class.java).toList())
    }
    private fun resolve(row:ParsedImportRow,defaultCategory:UUID?,defaultLocation:UUID?,duplicates:Set<String>):ImportRow {
        val issues=row.errors.toMutableList();val values=row.values
        fun reference(field:String,fallback:UUID?,category:Boolean):UUID? {
            val raw=values[field]?.takeIf(String::isNotBlank)
            val table=if(category) "asset_categories" else "locations"
            val active=if(category) "active" else "status='ACTIVE' and type in ('OFFICE','WAREHOUSE')"
            if(raw==null) { if(fallback==null) issues.add(ImportIssue(field,"REQUIRED","Elegí un valor para el archivo o completá la celda."));return fallback }
            val id=runCatching { UUID.fromString(raw) }.getOrNull()
            val matches=if(id!=null) jdbc.query("select id from trackit.$table where id=? and $active",{r,_ -> r.getObject(1,UUID::class.java)},id)
                else jdbc.query("select id from trackit.$table where lower(btrim(name))=? and $active",{r,_ -> r.getObject(1,UUID::class.java)},raw.lowercase(Locale.ROOT))
            if(matches.size!=1) issues.add(ImportIssue(field,if(matches.size>1) "AMBIGUOUS_REFERENCE" else "INVALID_REFERENCE",if(matches.size>1) "El nombre es ambiguo; usá el UUID." else "El registro debe existir y estar activo."))
            return matches.singleOrNull()
        }
        fun <T> enumeration(field:String,default:T?,options:Array<T>,name:(T)->String):T? {
            val text=values[field]?.takeIf(String::isNotBlank)?.uppercase(Locale.ROOT)
            val result=if(text==null) default else options.firstOrNull { name(it)==text }
            if(result==null) issues.add(ImportIssue(field,if(text==null) "REQUIRED" else "INVALID_VALUE","Completá un valor válido de la plantilla."))
            return result
        }
        val category=reference("categoria",defaultCategory,true);val location=reference("sede",defaultLocation,false)
        val condition=enumeration("condicion",null,AssetCondition.entries.toTypedArray()) { it.name }
        val status=enumeration("estado",AssetStatus.ACTIVE,AssetStatus.entries.toTypedArray()) { it.name }
        val data=if(category!=null && location!=null && condition!=null && status!=null) ImportAssetData(values["nombre"].orEmpty(),values["modelo"].orEmpty(),condition,status,category,location,values["serie"]?.takeIf(String::isNotBlank),values["ram"]?.takeIf(String::isNotBlank),values["almacenamiento"]?.takeIf(String::isNotBlank),values["comentarios"]?.takeIf(String::isNotBlank)) else null
        if(data!=null) issues.addAll(validate(data)) else listOf("nombre","modelo").forEach { if(values[it].isNullOrBlank()) issues.add(ImportIssue(it,"REQUIRED","Completá la celda obligatoria.")) }
        if(values["serie"]?.lowercase(Locale.ROOT) in duplicates) issues.add(ImportIssue("serie","DUPLICATE_SERIAL","La serie se repite dentro del Excel."))
        return ImportRow(row.rowNumber,values,data,issues.distinctBy { it.field to it.code })
    }
    private fun validate(data:ImportAssetData):List<ImportIssue> {
        val issues=validator.validate(input(data)).map { ImportIssue(mapOf("name" to "nombre","model" to "modelo","condition" to "condicion","status" to "estado","categoryId" to "categoria","locationId" to "sede","serialNumber" to "serie","storage" to "almacenamiento","notes" to "comentarios")[it.propertyPath.toString()] ?: it.propertyPath.toString(),"INVALID_VALUE","El valor no cumple el formato o tamaño permitido.") }.toMutableList()
        listOf("nombre" to data.name,"modelo" to data.model,"serie" to data.serialNumber,"ram" to data.ram,"almacenamiento" to data.storage,"comentarios" to data.notes).forEach { (field,value) ->
            try { inventoryText(value,field=="comentarios") } catch(e:ApiFailure) { issues.add(ImportIssue(field,"INVALID_TEXT","El texto contiene caracteres no permitidos.")) }
        }
        if(jdbc.queryForObject("select count(*) from trackit.asset_categories where id=? and active",Long::class.java,data.categoryId)!=1L) issues.add(ImportIssue("categoria","INVALID_REFERENCE","La categoría debe existir y estar activa."))
        if(jdbc.queryForObject("select count(*) from trackit.locations where id=? and status='ACTIVE' and type in ('OFFICE','WAREHOUSE')",Long::class.java,data.locationId)!=1L) issues.add(ImportIssue("sede","INVALID_REFERENCE","La sede debe existir y estar activa."))
        data.serialNumber?.let { serial -> if(jdbc.queryForObject("select count(*) from trackit.assets where lower(btrim(serial_number))=?",Long::class.java,serial.trim().lowercase(Locale.ROOT))!=0L) issues.add(ImportIssue("serie","SERIAL_EXISTS","La serie ya está registrada en inventario.")) }
        return issues
    }
    private fun input(d:ImportAssetData)=AssetInput(name=d.name,model=d.model,categoryId=d.categoryId,condition=d.condition,status=d.status,serialNumber=d.serialNumber,ram=d.ram,storage=d.storage,notes=d.notes,locationId=d.locationId)
    private fun batch(user:UUID,id:UUID,write:Boolean):Batch = jdbc.query("select *,array_to_json(selected_rows)::text selection from trackit.asset_import_batches where id=? and user_id=?${if(write) " for update" else ""}",{r,_ -> Batch(r.getString("status"),r.getString("payload"),r.getInt("total_rows"),r.getInt("valid_rows"),r.getTimestamp("created_at").toInstant(),r.getTimestamp("expires_at").toInstant(),r.getString("selection"),r.getString("result"),r.getString("skipped"))},id,user).firstOrNull() ?: throw ApiFailure(404,"NOT_FOUND","Lote de importación no encontrado.")
    private fun live(batch:Batch) { if(!batch.expiresAt.isAfter(clock.instant())) throw ApiFailure(410,"IMPORT_EXPIRED","La vista previa venció; volvé a cargar el archivo.") }
    private data class Batch(val status:String,val payload:String,val total:Int,val valid:Int,val createdAt:Instant,val expiresAt:Instant,val selected:String,val result:String,val skipped:String)
}
