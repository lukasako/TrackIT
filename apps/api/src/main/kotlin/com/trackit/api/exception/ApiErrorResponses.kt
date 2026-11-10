package com.trackit.api.exception

import org.slf4j.LoggerFactory
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import java.util.UUID

object ApiErrorResponses {
    private val logger=LoggerFactory.getLogger(ApiErrorResponses::class.java)
    fun response(status:Int,type:String?=null):ResponseEntity<ApiError> {
        val safeStatus=status.takeIf { it in 400..599 } ?: 500
        val error=when(safeStatus) {
            400 -> ApiError("INVALID_REQUEST","La solicitud es inválida.")
            401 -> ApiError("UNAUTHENTICATED","Credenciales o sesión inválidas.")
            403 -> ApiError("FORBIDDEN","No tenés permisos para esta operación.")
            404 -> ApiError("NOT_FOUND","Recurso no encontrado.")
            405 -> ApiError("METHOD_NOT_ALLOWED","La operación solicitada no está disponible.")
            413 -> ApiError("UPLOAD_TOO_LARGE","El contenido supera el límite permitido.")
            415 -> ApiError("UNSUPPORTED_MEDIA_TYPE","El formato de la solicitud no está admitido.")
            in 500..599 -> ApiError("INTERNAL_ERROR","No se pudo completar la operación. Intentá nuevamente más tarde.")
            else -> ApiError("REQUEST_FAILED","No se pudo completar la solicitud.")
        }
        val result=ResponseEntity.status(safeStatus).cacheControl(CacheControl.noStore()).contentType(MediaType.APPLICATION_JSON)
        if(safeStatus>=500) {
            val id=UUID.randomUUID().toString()
            logger.error("Error interno de tipo {}. Referencia {}.",type ?: "ServletDispatch",id)
            result.header("X-Request-ID",id)
        }
        if(safeStatus==401) result.header(HttpHeaders.WWW_AUTHENTICATE,"Bearer")
        return result.body(error)
    }
}
