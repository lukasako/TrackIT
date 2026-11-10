package com.trackit.api

import org.springframework.boot.autoconfigure.SpringBootApplication
import kotlin.system.exitProcess
import org.springframework.boot.runApplication

@SpringBootApplication
class TrackItApplication

fun main(args: Array<String>) {
    if (args.contentEquals(arrayOf("--migrate"))) exitProcess(MigrationCommand.execute())
    runApplication<TrackItApplication>(*args)
}
