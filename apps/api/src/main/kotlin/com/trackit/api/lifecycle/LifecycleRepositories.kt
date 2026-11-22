package com.trackit.api.lifecycle

import com.trackit.api.inventory.AssetStatus
import jakarta.persistence.LockModeType
import org.springframework.data.domain.Page
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.domain.Specification
import org.springframework.data.jpa.repository.*
import org.springframework.data.repository.query.Param
import java.util.UUID

interface EmployeeLifecycleRepository : JpaRepository<EmployeeLifecycle, UUID>, JpaSpecificationExecutor<EmployeeLifecycle> {
    @EntityGraph(attributePaths = ["user"])
    override fun findAll(spec: Specification<EmployeeLifecycle>, pageable: Pageable): Page<EmployeeLifecycle>
    fun existsByUser_IdAndTypeAndStatusAndIdNot(userId: UUID, type: LifecycleType, status: LifecycleStatus, id: UUID): Boolean
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select l from EmployeeLifecycle l where l.id = :id")
    fun findLockedById(@Param("id") id: UUID): EmployeeLifecycle?
}

interface LifecycleTaskRepository : JpaRepository<LifecycleTask, UUID> {
    fun findByLifecycle_IdOrderByPositionAscIdAsc(lifecycleId: UUID): List<LifecycleTask>
    fun findByLifecycle_IdIn(lifecycleIds: Collection<UUID>): List<LifecycleTask>
    fun findByIdAndLifecycle_Id(id: UUID, lifecycleId: UUID): LifecycleTask?
}

interface LifecycleAssignmentRepository : JpaRepository<LifecycleAssignment, UUID> {
    fun findByLifecycle_IdAndAssignment_Id(lifecycleId: UUID, assignmentId: UUID): LifecycleAssignment?
    fun countByLifecycle_Id(lifecycleId: UUID): Long
    @EntityGraph(attributePaths = ["assignment", "assignment.asset", "resolvedBy", "receivedLocation"])
    fun findByLifecycle_Id(lifecycleId: UUID): List<LifecycleAssignment>
    @Query("select a from AssetAssignment a where a.user.id = :userId and a.closureReason is not null and not exists (select l.id from LifecycleAssignment l where l.assignment = a and l.lifecycle.status = :completed and l.recoveryOutcome is not null)")
    fun unsettledClosures(@Param("userId") userId: UUID, @Param("completed") completed: LifecycleStatus): List<com.trackit.api.assignments.AssetAssignment>
    @EntityGraph(attributePaths = ["assignment", "assignment.asset"])
    fun findByLifecycle_Id(lifecycleId: UUID, pageable: Pageable): Page<LifecycleAssignment>
    @Query("select new com.trackit.api.lifecycle.CategoryFulfillment(a.assignment.asset.category.id, count(a)) from LifecycleAssignment a where a.lifecycle.id = :id and a.assignment.returnedAt is null and a.assignment.asset.status = :status group by a.assignment.asset.category.id")
    fun fulfillment(@Param("id") id: UUID, @Param("status") status: AssetStatus): List<CategoryFulfillment>
}

class CategoryFulfillment(val categoryId: UUID, val quantity: Long)

interface LifecycleAssetRequirementRepository : JpaRepository<LifecycleAssetRequirement, UUID> {
    @EntityGraph(attributePaths = ["category"])
    fun findByLifecycle_Id(lifecycleId: UUID): List<LifecycleAssetRequirement>
}
