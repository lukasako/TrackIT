package com.trackit.api

import org.flywaydb.core.Flyway

object MigrationCommand {
    fun execute(environment: Map<String, String> = System.getenv()): Int {
        val url = environment["DB_URL"]?.takeIf { it.startsWith("jdbc:postgresql:") }
        val password = environment["DB_MIGRATOR_PASSWORD"]?.takeIf { it.isNotBlank() }
        if (url == null || password == null) {
            System.err.println("Migración no ejecutada: faltan DB_URL PostgreSQL o DB_MIGRATOR_PASSWORD.")
            return 2
        }
        return try {
            val result = Flyway.configure()
                .dataSource(url, "trackit_migrator", password)
                .defaultSchema("trackit")
                .schemas("trackit")
                .createSchemas(false)
                .cleanDisabled(true)
                .validateMigrationNaming(true)
                .locations("classpath:db/migration")
                .load()
                .migrate()
            println("Migraciones completadas: ${result.migrationsExecuted}.")
            0
        } catch (failure: Exception) {
            System.err.println("Migración fallida (${failure.javaClass.simpleName}). La API no debe iniciarse hasta resolverla.")
            1
        }
    }
}
