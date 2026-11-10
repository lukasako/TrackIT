package com.trackit.api.shipments

import com.trackit.api.exception.ApiFailure
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.stereotype.Component
import java.util.UUID

@Component
class ShipmentReservationGuard(private val jdbc: JdbcTemplate) {
    fun requireFree(assetId: UUID) {
        if (jdbc.queryForObject("select trackit.asset_reserved_in_shipment(?)", Boolean::class.java, assetId) == true) {
            throw ApiFailure(409, "ASSET_RESERVED", "El activo está pendiente de recepción en un envío.")
        }
    }
    fun requireNoOpenForUser(userId: UUID) {
        if (jdbc.queryForObject("select count(*) from trackit.shipments where user_id=? and status not in ('DELIVERED','CANCELLED')", Long::class.java, userId) != 0L) {
            throw ApiFailure(409, "PENDING_SHIPMENTS", "Finalizá o cancelá los envíos pendientes antes de cerrar el egreso.")
        }
    }
    fun requireNoOpenForRequest(id: UUID) {
        if (jdbc.queryForObject("select count(*) from trackit.shipments where request_id=? and status not in ('DELIVERED','CANCELLED')", Long::class.java, id) != 0L) {
            throw ApiFailure(409, "PENDING_SHIPMENTS", "La solicitud todavía tiene envíos pendientes.")
        }
    }
    fun requireNoFulfillmentForCancellation(id: UUID) {
        if (jdbc.queryForObject("select count(*) from trackit.shipments where request_id=? and status <> 'CANCELLED'", Long::class.java, id) != 0L) {
            throw ApiFailure(409, "REQUEST_HAS_SHIPMENTS", "La solicitud ya tiene logística iniciada; coordiná su tratamiento con Soporte.")
        }
    }
    fun requireNoOpenForLifecycle(id: UUID) {
        if (jdbc.queryForObject("select count(*) from trackit.lifecycle_shipments l join trackit.shipments s on s.id=l.shipment_id where l.lifecycle_id=? and s.status not in ('DELIVERED','CANCELLED')", Long::class.java, id) != 0L) {
            throw ApiFailure(409, "PENDING_SHIPMENTS", "El proceso todavía tiene envíos pendientes.")
        }
    }
}
