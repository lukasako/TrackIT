package com.trackit.api.shipments

import jakarta.persistence.LockModeType
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.domain.Specification
import org.springframework.data.jpa.repository.*
import org.springframework.data.repository.query.Param
import java.util.UUID

interface ShipmentRepository : JpaRepository<Shipment, UUID>, JpaSpecificationExecutor<Shipment> {
    @EntityGraph(attributePaths = ["user", "origin", "destination", "request"])
    override fun findAll(spec: Specification<Shipment>, pageable: Pageable): Page<Shipment>
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Shipment s where s.id=:id")
    fun findLockedById(@Param("id") id: UUID): Shipment?
}
interface ShipmentAssetRepository : JpaRepository<ShipmentAsset, UUID> {
    @EntityGraph(attributePaths = ["asset"])
    fun findByShipment_IdOrderByCreatedAtAscIdAsc(shipmentId: UUID): List<ShipmentAsset>
    @EntityGraph(attributePaths = ["asset"])
    fun findByShipment_IdIn(shipmentIds: Collection<UUID>): List<ShipmentAsset>
}
interface ShipmentReceiptRepository : JpaRepository<ShipmentReceipt, UUID> {
    @EntityGraph(attributePaths = ["recordedBy"])
    fun findByShipment_IdOrderByReceivedAtAscIdAsc(shipmentId: UUID, pageable: Pageable): Page<ShipmentReceipt>
}
interface ShipmentReceiptItemRepository : JpaRepository<ShipmentReceiptItem, UUID> {
    @EntityGraph(attributePaths = ["shipmentAsset", "shipmentAsset.asset"])
    fun findByShipmentId(shipmentId: UUID): List<ShipmentReceiptItem>
    fun findByShipmentIdIn(shipmentIds: Collection<UUID>): List<ShipmentReceiptItem>
    @EntityGraph(attributePaths = ["shipmentAsset", "shipmentAsset.asset"])
    fun findByReceipt_IdIn(receiptIds: Collection<UUID>): List<ShipmentReceiptItem>
}
interface LifecycleShipmentRepository : JpaRepository<LifecycleShipment, UUID> {
    fun findByShipment_Id(shipmentId: UUID): List<LifecycleShipment>
    fun findByLifecycle_Id(lifecycleId: UUID, pageable: Pageable): Page<LifecycleShipment>
}
