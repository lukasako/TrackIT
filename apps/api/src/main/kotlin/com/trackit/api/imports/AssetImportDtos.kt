package com.trackit.api.imports

import com.trackit.api.inventory.AssetCondition
import com.trackit.api.inventory.AssetStatus
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

data class ImportIssue(val field:String,val code:String,val message:String)
data class ImportAssetData(val name:String,val model:String,val condition:AssetCondition,val status:AssetStatus,
    val categoryId:UUID,val locationId:UUID,val serialNumber:String?,val ram:String?,val storage:String?,val notes:String?)
data class ImportRow(val rowNumber:Int,val values:Map<String,String>,val data:ImportAssetData?,val errors:List<ImportIssue>)
data class ImportPreview(val id:UUID,val status:String,val createdAt:Instant,val expiresAt:Instant,val totalRows:Int,
    val validRows:Int,val invalidRows:Int,val rows:List<ImportRow>)
class ConfirmImportInput(@field:NotEmpty @field:Size(max=1000) val selectedRows:List<Int?>)
data class ImportedAsset(val rowNumber:Int,val assetId:UUID,val code:String)
data class ImportRejectedRow(val rowNumber:Int,val errors:List<ImportIssue>)
data class ImportResult(val id:UUID,val importedCount:Int,val skippedCount:Int,val assets:List<ImportedAsset>,val rejectedRows:List<ImportRejectedRow>)
data class ParsedImportRow(val rowNumber:Int,val values:Map<String,String>,val errors:List<ImportIssue>)

data class ImportBatchSummary(val id:UUID,val status:String,val createdAt:Instant,val expiresAt:Instant,val totalRows:Int,val validRows:Int,val importedCount:Int?)
