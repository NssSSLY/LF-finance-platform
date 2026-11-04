package cn.leadflight.finance.preferences;

import cn.leadflight.finance.common.ApiException;
import cn.leadflight.finance.identity.ActorService.Actor;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class TableCatalog {
  public record Column(
      String columnKey,
      String title,
      int widthPx,
      boolean sortable,
      String sortField,
      String fixed,
      boolean locked) {}

  public record Definition(String tableKey, int schemaVersion, List<Column> columns) {}

  public Definition get(Actor a, String key) {
    var inventory = inventoryDefinition(a, key);
    if (inventory != null) return inventory;
    a.require("project.read");
    if (!key.equals("UI-015.projects.list"))
      throw new ApiException(404, "TABLE_NOT_IMPLEMENTED", "该表格尚未接入服务端配置");
    return new Definition(
        key,
        1,
        List.of(
            new Column("col.01", "项目 / 客户", 240, true, "name", "none", false),
            new Column("col.02", "负责人", 90, true, "owner", "none", false),
            new Column("col.03", "项目周期", 188, true, "startDate", "none", false),
            new Column("col.04", "预算（元）", 135, true, "budget", "none", false),
            new Column("col.05", "合同额（元）", 135, false, "", "none", false),
            new Column("col.06", "预计毛利（元）", 140, true, "estimatedProfit", "none", false),
            new Column("col.07", "阶段", 110, true, "status", "none", false),
            new Column("col.08", "风险", 90, false, "", "none", false),
            new Column("col.09", "操作", 190, false, "", "right", true)));
  }

  private Column c(String key, String title, int width, boolean sortable) {
    return new Column(key, title, width, sortable, sortable ? key : "", "none", false);
  }

  private Column op(int width) {
    return new Column("operation", "操作", width, false, "", "right", true);
  }

  private Definition inventoryDefinition(Actor a, String key) {
    var views =
        Map.of(
            "UI-065.inventory.warehouses",
            "warehouses",
            "UI-067.inventory.materials",
            "materials",
            "UI-071.inventory.documents",
            "documents",
            "UI-077.inventory.documents",
            "documents",
            "UI-078.inventory.documents",
            "documents",
            "UI-082.inventory.documents",
            "documents",
            "UI-073.inventory.balances",
            "balances",
            "UI-089.inventory.movements",
            "movements",
            "UI-090.inventory.costs",
            "costs");
    String view = views.get(key);
    if (view == null) return null;
    a.require("inventory.read");
    List<Column> columns =
        switch (view) {
          case "warehouses" ->
              List.of(
                  c("code", "仓库编码", 140, true),
                  c("name", "仓库名称", 180, true),
                  c("warehouseType", "仓库类型", 110, true),
                  c("projectName", "所属项目", 180, false),
                  c("managerName", "仓管员", 110, false),
                  c("enabled", "启用状态", 100, false),
                  c("frozen", "冻结状态", 100, false),
                  c("updatedAt", "更新时间", 175, true),
                  op(120));
          case "materials" ->
              List.of(
                  c("code", "物料编码", 140, true),
                  c("name", "物料名称", 180, true),
                  c("category", "分类", 120, true),
                  c("unit", "基本单位", 90, false),
                  c("kind", "物料性质", 110, false),
                  c("enabled", "启用状态", 100, false),
                  c("updatedAt", "更新时间", 175, true),
                  op(120));
          case "documents" ->
              List.of(
                  c("code", "单据编号", 190, true),
                  c("businessDate", "业务日期", 120, true),
                  c("warehouseName", "仓库", 160, false),
                  c("projectName", "项目", 180, false),
                  c("recipient", "领用人", 100, false),
                  c("purpose", "用途 / 事由", 220, false),
                  c("totalAmount", "金额（元）", 140, true),
                  c("status", "状态", 100, true),
                  op(230));
          case "balances" ->
              List.of(
                  c("materialCode", "物料编码", 140, false),
                  c("materialName", "物料名称", 180, true),
                  c("warehouseName", "仓库", 160, false),
                  c("projectName", "项目", 180, false),
                  c("batch", "批次", 130, true),
                  c("quantity", "账面数量", 120, true),
                  c("reserved", "预留数量", 110, false),
                  c("frozen", "冻结数量", 110, false),
                  c("available", "可用数量", 120, true),
                  c("unit", "单位", 80, false),
                  c("unitCost", "单位成本（元）", 150, false),
                  c("amount", "库存金额（元）", 150, true),
                  op(90));
          case "movements" ->
              List.of(
                  c("businessDate", "业务日期", 120, true),
                  c("documentCode", "单据编号", 190, false),
                  c("documentType", "业务类型", 130, false),
                  c("warehouseName", "仓库", 160, false),
                  c("materialName", "物料名称", 180, false),
                  c("batch", "批次", 130, false),
                  c("quantity", "变动数量", 120, true),
                  c("amount", "变动金额（元）", 150, true),
                  c("quantityAfter", "过账后数量", 130, false),
                  c("amountAfter", "过账后金额（元）", 160, false),
                  c("projectName", "项目", 180, false),
                  c("operator", "过账人", 110, false),
                  c("createdAt", "过账时间", 175, true),
                  op(90));
          case "costs" ->
              List.of(
                  c("businessDate", "业务日期", 120, true),
                  c("projectName", "项目", 180, false),
                  c("documentCode", "来源单据", 190, false),
                  c("materialName", "物料名称", 180, false),
                  c("warehouseName", "来源仓库", 160, false),
                  c("documentType", "业务类型", 130, false),
                  c("amount", "物料成本（元）", 160, true),
                  op(90));
          default -> throw new IllegalStateException();
        };
    return new Definition(key, 1, columns);
  }
}
