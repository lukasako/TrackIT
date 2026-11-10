package com.trackit.api.exception

import jakarta.servlet.DispatcherType
import jakarta.servlet.RequestDispatcher
import jakarta.servlet.http.HttpServletRequest
import org.springframework.boot.webmvc.error.ErrorController
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
class ApiServletErrorController:ErrorController {
    @RequestMapping("\${server.error.path:/error}")
    fun error(request:HttpServletRequest):org.springframework.http.ResponseEntity<ApiError> {
        if(request.dispatcherType!=DispatcherType.ERROR) return ApiErrorResponses.response(404)
        val status=(request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE) as? Number)?.toInt() ?: 500
        return ApiErrorResponses.response(status)
    }
}
