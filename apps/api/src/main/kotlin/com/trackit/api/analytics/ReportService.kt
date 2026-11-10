package com.trackit.api.analytics

import com.trackit.api.exception.ApiFailure
import com.trackit.api.identity.PageResponse
import com.trackit.api.identity.RoleName
import com.trackit.api.inventory.inventoryPage
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset

@Service
@Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
class ReportService(private val jdbc:JdbcTemplate,private val queries:AnalyticsQueries,private val clock:Clock) {
    fun list(actorId:java.util.UUID,kind:ReportKind,filter:ReportFilter,page:Int,size:Int):PageResponse<Map<String,Any?>> {
        val query=queries.report(queries.actor(actorId),kind,filter)
        inventoryPage(page,size,"createdAt","desc",mapOf("createdAt" to "createdAt"))
        val count=count(query)
        val rows=jdbc.query("select ${query.select} from ${query.from} where ${query.where} order by ${query.order} limit ? offset ?",::map,*(query.args+listOf(size,page.toLong()*size)).toTypedArray())
        return PageResponse(rows,page,size,count,((count+size-1)/size).toInt())
    }
    fun export(actorId:java.util.UUID,kind:ReportKind,filter:ReportFilter):ByteArray {
        val actor=queries.actor(actorId)
        if(actor.role !in setOf(RoleName.ADMIN,RoleName.IT_SUPPORT)) throw ApiFailure(403,"FORBIDDEN","No tenés permisos para exportar información.")
        if(kind !in setOf(ReportKind.ASSETS,ReportKind.ASSIGNMENTS)) throw ApiFailure(400,"EXPORT_NOT_SUPPORTED","La exportación del MVP comprende inventario y asignaciones.")
        val query=queries.report(actor,kind,filter);val count=count(query)
        if(count>10000) throw ApiFailure(413,"EXPORT_TOO_LARGE","La exportación supera 10000 registros. Aplicá filtros para reducirla.")
        if(count==0L) throw ApiFailure(404,"NO_EXPORT_RESULTS","No hay resultados para exportar con esos filtros.")
        val rows=jdbc.query("select ${query.select} from ${query.from} where ${query.where} order by ${query.order}",::map,*query.args.toTypedArray())
        val fields=if(kind==ReportKind.ASSETS) linkedMapOf("code" to "Código","name" to "Activo","category" to "Categoría","status" to "Estado","condition" to "Condición","assignee" to "Usuario asignado","location" to "Ubicación") else linkedMapOf("asset" to "Activo","userName" to "Usuario","assignedAt" to "Fecha de asignación","status" to "Estado","returnedAt" to "Fecha de devolución","assignedCondition" to "Condición de entrega","returnedCondition" to "Condición de devolución")
        val text=buildString {
            append('\uFEFF');append(fields.values.joinToString(",",transform=::csv));append("\r\n")
            rows.forEach { row -> append(fields.keys.joinToString(",") { csv(row[it]?.toString().orEmpty()) });append("\r\n") }
        }
        return text.toByteArray(Charsets.UTF_8)
    }
    fun exportFilename(kind:ReportKind)="track-it-${kind.name.lowercase()}-${LocalDate.ofInstant(clock.instant(),ZoneOffset.UTC)}.csv"
    private fun count(query:ReportQuery)=requireNotNull(jdbc.queryForObject("select count(*) from ${query.from} where ${query.where}",Long::class.java,*query.args.toTypedArray()))
    private fun map(r:ResultSet,row:Int):Map<String,Any?> = (1..r.metaData.columnCount).associate { index ->
        r.metaData.getColumnLabel(index) to when(val value=r.getObject(index)) { is java.sql.Timestamp -> value.toInstant();else -> value }
    }
    internal fun csv(value:String):String {
        val first=value.dropWhile { it.isWhitespace() || it.isISOControl() || it=='\uFEFF' }.firstOrNull()
        val safe=if(first in listOf('=','+','-','@') || value.firstOrNull() in listOf('\t','\r','\n')) "'$value" else value
        return "\"${safe.replace("\"","\"\"")}\""
    }
}
