package cn.leadflight.finance.inventory;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.*;
import java.time.*;
import java.util.*;

public final class InventoryModels {
  public record MaterialCommand(
      @NotBlank @Size(max = 80) String code,
      @NotBlank @Size(max = 160) String name,
      @NotBlank @Size(max = 100) String category,
      @NotBlank @Size(max = 20) String unit,
      @NotNull @Pattern(regexp = "CONSUMABLE|EQUIPMENT") String kind,
      boolean enabled,
      Long expectedRevision) {}

  public record WarehouseCommand(
      @NotBlank @Size(max = 80) String code,
      @NotBlank @Size(max = 160) String name,
      @NotBlank String entityId,
      @NotNull @Pattern(regexp = "COMPANY|PROJECT") String warehouseType,
      String projectId,
      @NotBlank String managerId,
      @NotNull @Size(max = 100) List<@NotBlank String> userIds,
      boolean enabled,
      boolean frozen,
      Long expectedRevision) {}

  public record LineCommand(
      String materialId,
      @Size(max = 80) String batch,
      @NotNull @Pattern(regexp = "\\d{1,12}(\\.\\d{1,4})?") String quantity,
      @Pattern(regexp = "\\d{1,12}(\\.\\d{1,6})?") String unitPrice,
      String sourceLineId) {}

  public record DocumentCommand(
      @NotNull @Pattern(regexp = "PURCHASE_IN|CONSUME_OUT|RETURN_IN") String documentType,
      @NotBlank String warehouseId,
      String projectId,
      String originalDocumentId,
      @NotNull LocalDate businessDate,
      @Size(max = 160) String sourceReference,
      @Size(max = 100) String recipient,
      @NotBlank @Size(max = 1000) String purpose,
      @NotEmpty @Size(max = 100) List<@NotNull @Valid LineCommand> lines,
      Long expectedRevision) {}

  public record Action(
      @NotBlank String action,
      @NotNull @Min(1) Long expectedRevision,
      @Size(max = 1000) String note) {}

  public record Query(
      Integer page,
      Integer pageSize,
      String keyword,
      String entityId,
      String warehouseId,
      String materialId,
      String projectId,
      String status,
      String type,
      LocalDate from,
      LocalDate to,
      String sortField,
      String sortOrder,
      String warehouseType,
      LocalDate asOf) {
    public int number() {
      return page == null ? 1 : page;
    }

    public int size() {
      return pageSize == null ? 10 : pageSize;
    }
  }

  public record Document(
      String id,
      String tenantId,
      String code,
      String documentType,
      String warehouseId,
      String projectId,
      String originalDocumentId,
      LocalDate businessDate,
      String sourceReference,
      String recipient,
      String purpose,
      String status,
      String creatorId,
      String submittedBy,
      String reviewerId,
      String postedBy,
      String reviewNote,
      BigDecimal totalAmount,
      long revision) {}

  public record Line(
      String id,
      String tenantId,
      String documentId,
      String materialId,
      String batch,
      BigDecimal quantity,
      BigDecimal unitPrice,
      BigDecimal amount,
      String sourceLineId,
      BigDecimal returnedQuantity,
      BigDecimal returnReservedQuantity,
      BigDecimal returnedAmount) {}

  public record Balance(
      String id, BigDecimal quantity, BigDecimal reserved, BigDecimal amount, long revision) {}

  public record Warehouse(
      String id,
      String tenantId,
      String legalEntityId,
      String code,
      String name,
      String warehouseType,
      String projectId,
      String managerId,
      boolean enabled,
      boolean frozen,
      LocalDate lastPostingDate,
      long revision) {}

  public record Material(
      String id,
      String tenantId,
      String code,
      String name,
      String category,
      String unit,
      String kind,
      boolean enabled,
      long revision) {}
}
