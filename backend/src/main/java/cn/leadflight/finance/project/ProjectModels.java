package cn.leadflight.finance.project;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;

public final class ProjectModels {
  public record Command(
      @Size(max = 80) String code,
      @NotBlank @Size(max = 160) String name,
      @NotNull String entityId,
      @NotBlank String ownerId,
      @Size(max = 160) String customer,
      @Size(max = 100) String category,
      @Size(max = 3000) String description,
      @NotNull LocalDate startDate,
      @NotNull LocalDate endDate,
      @NotNull @Pattern(regexp = "\\d{1,18}(\\.\\d{1,2})?") String budget,
      @Pattern(regexp = "\\d{1,18}(\\.\\d{1,2})?") String estimatedRevenue,
      @Pattern(regexp = "\\d{1,18}(\\.\\d{1,2})?") String estimatedCost,
      List<String> members,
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
      String ownerId,
      String category,
      String status,
      LocalDate from,
      LocalDate to,
      String sortField,
      String sortOrder) {
    public int number() {
      return page == null ? 1 : page;
    }

    public int size() {
      return pageSize == null ? 10 : pageSize;
    }
  }

  public record Row(
      String id,
      String tenantId,
      String legalEntityId,
      String code,
      String name,
      String customer,
      String ownerId,
      String ownerName,
      String category,
      String description,
      String status,
      BigDecimal budget,
      BigDecimal estimatedRevenue,
      BigDecimal estimatedCost,
      LocalDate startDate,
      LocalDate endDate,
      String creatorId,
      String submittedBy,
      String reviewedBy,
      String reviewNote,
      long revision,
      OffsetDateTime createdAt,
      OffsetDateTime updatedAt) {}

  public record Dto(
      String id,
      String entityId,
      String code,
      String name,
      String customer,
      String ownerId,
      String owner,
      String category,
      String description,
      String status,
      String budget,
      String estimatedRevenue,
      String estimatedCost,
      LocalDate startDate,
      LocalDate endDate,
      String creatorId,
      String submittedBy,
      String reviewNote,
      long revision,
      OffsetDateTime createdAt,
      OffsetDateTime updatedAt,
      List<String> members,
      String contractAmount,
      String revenue,
      String cost,
      String materialCost,
      int progress,
      String color) {}

  public record Page<T>(List<T> items, long total, int page, int pageSize) {}
}
