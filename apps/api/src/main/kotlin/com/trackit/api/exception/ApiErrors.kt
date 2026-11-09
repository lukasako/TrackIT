package com.trackit.api.exception

import jakarta.servlet.http.HttpServletResponse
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
class ApiExceptionHandler {
    @ExceptionHandler(ApiFailure::class)
    fun failure(exception: ApiFailure): ResponseEntity<ApiError> {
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

    @ExceptionHandler(AccessDeniedException::class)
    fun forbidden(): ResponseEntity<ApiError> = ResponseEntity.status(403)
        .body(ApiError("FORBIDDEN", "No tenés permisos para esta operación."))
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
