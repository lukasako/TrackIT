package com.trackit.api.exception

import jakarta.servlet.http.HttpServletResponse
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.dao.ConcurrencyFailureException
import org.springframework.web.method.annotation.HandlerMethodValidationException
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException
import org.springframework.web.HttpRequestMethodNotSupportedException
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.security.access.AccessDeniedException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import tools.jackson.databind.ObjectMapper

class ApiFailure(val status: Int, val code: String, message: String) : RuntimeException(message)
class ApiError(val code: String, val message: String, val fields: Map<String, String> = emptyMap())

fun unauthorized(): ApiFailure = ApiFailure(401, "UNAUTHENTICATED", "Credenciales o sesión inválidas.")

@RestControllerAdvice
class ApiExceptionHandler(private val securityEvents: com.trackit.api.security.SecurityEvents) {
    @ExceptionHandler(org.springframework.web.server.ResponseStatusException::class)
    fun responseStatus(exception: org.springframework.web.server.ResponseStatusException): ResponseEntity<ApiError> =
        ApiErrorResponses.response(exception.statusCode.value(),exception.javaClass.name)

    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException::class, org.springframework.web.servlet.NoHandlerFoundException::class)
    fun notFound(): ResponseEntity<ApiError> = ApiErrorResponses.response(404)

    @ExceptionHandler(Exception::class)
    fun unexpected(exception: Exception): ResponseEntity<ApiError> =
        if(exception is org.springframework.web.ErrorResponse) ApiErrorResponses.response(exception.statusCode.value(),exception.javaClass.name)
        else ApiErrorResponses.response(500,exception.javaClass.name)

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException::class)
    fun uploadTooLarge(): ResponseEntity<ApiError> = ResponseEntity.status(413).body(ApiError("UPLOAD_TOO_LARGE", "El archivo supera el límite de carga permitido."))

    @ExceptionHandler(org.springframework.web.multipart.support.MissingServletRequestPartException::class, org.springframework.web.bind.MissingServletRequestParameterException::class)
    fun missingPart(): ResponseEntity<ApiError> = ResponseEntity.badRequest().body(ApiError("MISSING_UPLOAD_PART", "Completá el archivo y los parámetros requeridos."))

    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException::class)
    fun unsupportedMedia(): ResponseEntity<ApiError> = ResponseEntity.status(415).body(ApiError("UNSUPPORTED_MEDIA_TYPE", "El formato de la solicitud no está admitido."))

    @ExceptionHandler(ApiFailure::class)
    fun failure(exception: ApiFailure): ResponseEntity<ApiError> {
        if(exception.status in setOf(401,403,429)) securityEvents.record(when(exception.status) { 401 -> "AUTHENTICATION_FAILED"; 403 -> "AUTHORIZATION_DENIED"; else -> "RATE_LIMIT_DENIED" })
        val response = ResponseEntity.status(exception.status)
        if (exception.status == 429) response.header("Retry-After", "300")
        return response.body(ApiError(exception.code, exception.message ?: "No se pudo completar la operación."))
    }

    @ExceptionHandler(MethodArgumentNotValidException::class)
    fun validation(exception: MethodArgumentNotValidException): ResponseEntity<ApiError> = ResponseEntity.badRequest().body(
        ApiError("VALIDATION_ERROR", "Revisá los datos ingresados.",
            exception.bindingResult.fieldErrors.associate { it.field to "Valor inválido." })
    )

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun invalidJson(): ResponseEntity<ApiError> = ResponseEntity.badRequest()
        .body(ApiError("INVALID_JSON", "El contenido de la solicitud es inválido."))

    @ExceptionHandler(HandlerMethodValidationException::class, MethodArgumentTypeMismatchException::class)
    fun invalidParameter(): ResponseEntity<ApiError> = ResponseEntity.badRequest()
        .body(ApiError("INVALID_PARAMETER", "Revisá los filtros, identificadores y parámetros de paginación."))

    @ExceptionHandler(DataIntegrityViolationException::class)
    fun conflict(): ResponseEntity<ApiError> = ResponseEntity.status(409)
        .body(ApiError("DATA_CONFLICT", "Los datos entran en conflicto con un registro o relación existente."))

    @ExceptionHandler(ConcurrencyFailureException::class)
    fun concurrentUpdate(): ResponseEntity<ApiError> = ResponseEntity.status(409)
        .body(ApiError("CONCURRENT_UPDATE", "La operación no pudo completarse por un cambio concurrente. Volvé a consultar el registro."))

    @ExceptionHandler(HttpRequestMethodNotSupportedException::class)
    fun unsupportedMethod(): ResponseEntity<ApiError> = ResponseEntity.status(405)
        .body(ApiError("METHOD_NOT_ALLOWED", "La operación solicitada no está disponible."))

    @ExceptionHandler(AccessDeniedException::class)
    fun forbidden(): ResponseEntity<ApiError> {
        securityEvents.record("AUTHORIZATION_DENIED")
        return ResponseEntity.status(403).body(ApiError("FORBIDDEN", "No tenés permisos para esta operación."))
    }
}

fun writeSecurityError(response: HttpServletResponse, mapper: ObjectMapper, status: Int) {
    response.status = status
    response.contentType = "application/json"
    response.characterEncoding = "UTF-8"
    response.setHeader("Cache-Control", "no-store")
    if (status == 401) response.setHeader("WWW-Authenticate", "Bearer")
    val error = if (status == 401) ApiError("UNAUTHENTICATED", "Credenciales o sesión inválidas.")
        else ApiError("FORBIDDEN", "No tenés permisos para esta operación.")
    response.outputStream.write(mapper.writeValueAsBytes(error))
}
