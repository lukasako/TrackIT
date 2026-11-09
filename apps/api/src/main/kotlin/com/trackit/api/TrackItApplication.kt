package com.trackit.api

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class TrackItApplication

fun main(args: Array<String>) {
    runApplication<TrackItApplication>(*args)
}
