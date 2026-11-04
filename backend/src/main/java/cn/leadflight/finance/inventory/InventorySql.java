package cn.leadflight.finance.inventory;

import cn.leadflight.finance.inventory.InventoryModels.Query;
import java.util.*;

/** SQL identifiers come only from this server-owned catalogue; all input values stay bound. */
public final class InventorySql {
  private static final String ASOF = "CAST(#{q.asOf} AS date)";
  private static final String BALANCE_SOURCE =
      "(SELECT b0.id,b0.warehouse_id,b0.material_id,b0.batch,CASE WHEN "
          + ASOF
          + " IS NULL OR "
          + ASOF
          + "&gt;=CURRENT_DATE THEN b0.quantity ELSE coalesce((SELECT sum(v.quantity_delta) FROM"
          + " inventory_movement v JOIN inventory_document d ON d.id=v.document_id WHERE"
          + " v.balance_id=b0.id AND d.business_date&lt;="
          + ASOF
          + "),0) END AS quantity,b0.reserved,CASE WHEN "
          + ASOF
          + " IS NULL OR "
          + ASOF
          + "&gt;=CURRENT_DATE THEN b0.amount ELSE coalesce((SELECT sum(v.amount_delta) FROM"
          + " inventory_movement v JOIN inventory_document d ON d.id=v.document_id WHERE"
          + " v.balance_id=b0.id AND d.business_date&lt;="
          + ASOF
          + "),0) END AS amount FROM inventory_balance b0 WHERE b0.tenant_id=#{a.tenantId}) b";
  public static final String PROJECT_SCOPE =
      "(#{a.allProjects} OR p.creator_id=#{a.userId} OR EXISTS(SELECT 1 FROM project_member pm"
          + " WHERE pm.project_id=p.id AND pm.tenant_id=p.tenant_id AND pm.user_id=#{a.userId}))";
  public static final String PROJECT_AUTH =
      "EXISTS(SELECT 1 FROM project p WHERE p.id=%s AND p.tenant_id=#{a.tenantId} AND "
          + PROJECT_SCOPE
          + ")";
  public static final String WAREHOUSE_SCOPE =
      "w.tenant_id=#{a.tenantId} AND w.legal_entity_id IN <foreach collection='a.entityIds'"
          + " item='e' open='(' separator=',' close=')'>#{e}</foreach> AND (#{allWarehouses} OR"
          + " w.manager_id=#{a.userId} OR EXISTS(SELECT 1 FROM inventory_warehouse_user wu WHERE"
          + " wu.warehouse_id=w.id AND wu.tenant_id=w.tenant_id AND wu.user_id=#{a.userId})) AND"
          + " (w.project_id IS NULL OR "
          + PROJECT_AUTH.formatted("w.project_id")
          + ")";
  private static final String WH_JOIN =
      " JOIN inventory_warehouse w ON w.id=d.warehouse_id AND w.tenant_id=d.tenant_id LEFT JOIN"
          + " project pr ON pr.id=d.project_id AND pr.tenant_id=d.tenant_id";
  private static final String MATERIAL_FIELDS =
      "m.id,m.code,m.name,m.category,m.unit,m.kind,m.enabled,m.revision,m.created_at AS"
          + " \"createdAt\",m.updated_at AS \"updatedAt\"";
  private static final String WAREHOUSE_FIELDS =
      "w.id,w.code,w.name,w.legal_entity_id AS \"entityId\",w.warehouse_type AS"
          + " \"warehouseType\",w.project_id AS \"projectId\",pr.name AS"
          + " \"projectName\",w.manager_id AS \"managerId\",u.name AS"
          + " \"managerName\",w.enabled,w.frozen,w.revision,w.updated_at AS \"updatedAt\"";
  private static final String DOCUMENT_FIELDS =
      "d.id,d.code,d.document_type AS \"documentType\",d.warehouse_id AS \"warehouseId\",w.name AS"
          + " \"warehouseName\",w.warehouse_type AS \"warehouseType\",w.legal_entity_id AS"
          + " \"entityId\",d.project_id AS \"projectId\",pr.name AS \"projectName\",d.business_date"
          + " AS \"businessDate\",d.source_reference AS"
          + " \"sourceReference\",d.recipient,d.purpose,d.status,d.creator_id AS"
          + " \"creatorId\",d.submitted_by AS \"submittedBy\",u.name AS"
          + " \"creatorName\",d.review_note AS \"reviewNote\",d.reviewer_id AS"
          + " \"reviewerId\",d.revision,d.total_amount::text AS"
          + " \"totalAmount\",d.original_document_id AS \"originalDocumentId\",d.updated_at AS"
          + " \"updatedAt\",d.posted_at AS \"postedAt\"";
  private static final String BALANCE_FIELDS =
      "b.id,w.id AS \"warehouseId\",w.name AS \"warehouseName\",w.legal_entity_id AS"
          + " \"entityId\",w.warehouse_type AS \"warehouseType\",pr.name AS \"projectName\",m.id AS"
          + " \"materialId\",m.name AS \"materialName\",m.code AS"
          + " \"materialCode\",m.unit,m.kind,b.batch,b.quantity::text AS quantity,(CASE WHEN "
          + ASOF
          + "&lt;CURRENT_DATE THEN NULL ELSE b.reserved END)::text"
          + " AS reserved,(CASE WHEN "
          + ASOF
          + "&lt;CURRENT_DATE THEN NULL WHEN w.frozen THEN b.quantity ELSE 0 END)::text AS"
          + " frozen,(CASE WHEN "
          + ASOF
          + "&lt;CURRENT_DATE THEN NULL WHEN w.frozen THEN 0 ELSE b.quantity-b.reserved END)::text"
          + " AS available,b.amount::text AS amount,(CASE WHEN b.quantity=0 THEN 0 ELSE"
          + " round(b.amount/b.quantity,6) END)::text AS \"unitCost\"";
  private static final String MOVEMENT_FIELDS =
      "v.id,d.id AS \"documentId\",d.code AS \"documentCode\",d.document_type AS"
          + " \"documentType\",d.business_date AS \"businessDate\",w.name AS"
          + " \"warehouseName\",pr.name AS \"projectName\",m.name AS \"materialName\",m.code AS"
          + " \"materialCode\",m.unit,b.batch,v.quantity_delta::text AS"
          + " quantity,v.amount_delta::text AS amount,v.quantity_after::text AS"
          + " \"quantityAfter\",v.amount_after::text AS \"amountAfter\",u.name AS"
          + " operator,v.created_at AS \"createdAt\"";

  private record Definition(
      String fields, String from, String where, Map<String, String> sorts, String stable) {}

  private static Definition definition(String view) {
    return switch (view) {
      case "materials" ->
          new Definition(
              MATERIAL_FIELDS,
              "inventory_material m",
              "m.tenant_id=#{a.tenantId}",
              Map.of(
                  "code",
                  "m.code",
                  "name",
                  "m.name",
                  "category",
                  "m.category",
                  "updatedAt",
                  "m.updated_at"),
              "m.id");
      case "warehouses" ->
          new Definition(
              WAREHOUSE_FIELDS,
              "inventory_warehouse w LEFT JOIN project pr ON pr.id=w.project_id AND"
                  + " pr.tenant_id=w.tenant_id JOIN app_user u ON u.id=w.manager_id",
              WAREHOUSE_SCOPE,
              Map.of(
                  "code",
                  "w.code",
                  "name",
                  "w.name",
                  "warehouseType",
                  "w.warehouse_type",
                  "updatedAt",
                  "w.updated_at"),
              "w.id");
      case "documents" ->
          new Definition(
              DOCUMENT_FIELDS,
              "inventory_document d" + WH_JOIN + " JOIN app_user u ON u.id=d.creator_id",
              WAREHOUSE_SCOPE
                  + " AND (d.project_id IS NULL OR "
                  + PROJECT_AUTH.formatted("d.project_id")
                  + ")",
              Map.of(
                  "code",
                  "d.code",
                  "businessDate",
                  "d.business_date",
                  "totalAmount",
                  "d.total_amount",
                  "status",
                  "d.status",
                  "updatedAt",
                  "d.updated_at"),
              "d.id");
      case "balances" ->
          new Definition(
              BALANCE_FIELDS,
              BALANCE_SOURCE
                  + " JOIN inventory_warehouse w ON w.id=b.warehouse_id JOIN"
                  + " inventory_material m ON m.id=b.material_id LEFT JOIN project pr ON"
                  + " pr.id=w.project_id",
              WAREHOUSE_SCOPE,
              Map.of(
                  "materialName",
                  "m.name",
                  "quantity",
                  "b.quantity",
                  "available",
                  "(CASE WHEN w.frozen THEN 0 ELSE b.quantity-b.reserved END)",
                  "amount",
                  "b.amount",
                  "batch",
                  "b.batch"),
              "b.id");
      case "movements" ->
          new Definition(
              MOVEMENT_FIELDS,
              "inventory_movement v JOIN inventory_document d ON d.id=v.document_id"
                  + WH_JOIN
                  + " JOIN inventory_balance b ON b.id=v.balance_id JOIN inventory_material m ON"
                  + " m.id=b.material_id JOIN app_user u ON u.id=v.operator_id",
              WAREHOUSE_SCOPE
                  + " AND (d.project_id IS NULL OR "
                  + PROJECT_AUTH.formatted("d.project_id")
                  + ")",
              Map.of(
                  "businessDate",
                  "d.business_date",
                  "createdAt",
                  "v.created_at",
                  "quantity",
                  "v.quantity_delta",
                  "amount",
                  "v.amount_delta"),
              "v.id");
      case "costs" ->
          new Definition(
              "c.id,c.project_id AS \"projectId\",pr.name AS \"projectName\",d.id AS"
                  + " \"documentId\",d.code AS \"documentCode\",d.document_type AS"
                  + " \"documentType\",c.business_date AS \"businessDate\",c.amount::text AS"
                  + " amount,m.name AS \"materialName\",w.name AS \"warehouseName\",c.created_at AS"
                  + " \"createdAt\"",
              "project_material_cost c JOIN inventory_movement v ON v.id=c.movement_id JOIN"
                  + " inventory_document d ON d.id=c.document_id"
                  + WH_JOIN
                  + " JOIN inventory_balance b ON b.id=v.balance_id JOIN inventory_material m ON"
                  + " m.id=b.material_id",
              WAREHOUSE_SCOPE + " AND " + PROJECT_AUTH.formatted("c.project_id"),
              Map.of(
                  "businessDate",
                  "c.business_date",
                  "amount",
                  "c.amount",
                  "createdAt",
                  "c.created_at"),
              "c.id");
      default -> throw new IllegalArgumentException("Unknown inventory view");
    };
  }

  public static boolean sortable(String view, String field) {
    return definition(view).sorts.containsKey(field);
  }

  private static String condition(String name, String expression) {
    return "<if test='q."
        + name
        + " != null and q."
        + name
        + " != &quot;&quot;'> AND "
        + expression
        + "=#{q."
        + name
        + "}</if>";
  }

  private static String filters(String view) {
    String f = "";
    if (!view.equals("materials"))
      f +=
          condition("entityId", "w.legal_entity_id")
              + condition("warehouseType", "w.warehouse_type");
    if (view.equals("warehouses")) {
      f += condition("type", "w.warehouse_type") + condition("projectId", "w.project_id");
    }
    if (List.of("documents", "movements", "costs").contains(view)) {
      f +=
          condition("warehouseId", "d.warehouse_id")
              + condition("projectId", "d.project_id")
              + condition("type", "d.document_type");
      f +=
          "<if test='q.from != null'> AND d.business_date &gt;= #{q.from}</if><if test='q.to !="
              + " null'> AND d.business_date &lt;= #{q.to}</if>";
    }
    if (view.equals("documents")) f += condition("status", "d.status");
    if (view.equals("materials") || view.equals("warehouses")) {
      String date = view.equals("materials") ? "m.updated_at" : "w.updated_at";
      f +=
          "<if test='q.from != null'> AND "
              + date
              + "::date &gt;= #{q.from}</if><if test='q.to != null'> AND "
              + date
              + "::date &lt;= #{q.to}</if>";
    }
    if (view.equals("balances"))
      f +=
          condition("warehouseId", "b.warehouse_id")
              + condition("projectId", "w.project_id")
              + condition("materialId", "b.material_id");
    if (view.equals("movements") || view.equals("costs"))
      f += condition("materialId", "b.material_id");
    String keyword =
        switch (view) {
          case "materials" -> "m.code||m.name";
          case "warehouses" -> "w.code||w.name";
          case "documents" -> "d.code||d.source_reference||d.recipient||d.purpose";
          default -> "m.code||m.name||w.name";
        };
    return f
        + "<if test='q.keyword != null and q.keyword != &quot;&quot;'> AND"
        + " POSITION(lower(#{q.keyword}) IN lower("
        + keyword
        + "))&gt;0</if>";
  }

  public static String list(Map<String, Object> args) {
    var view = (String) args.get("view");
    var d = definition(view);
    var q = (Query) args.get("q");
    String field =
        q.sortField() == null
            ? switch (view) {
              case "materials", "warehouses" -> "updatedAt";
              case "documents" -> "updatedAt";
              case "balances" -> "materialName";
              default -> "createdAt";
            }
            : q.sortField();
    String order = "asc".equals(q.sortOrder()) ? "ASC" : "DESC";
    return "<script>SELECT "
        + d.fields
        + " FROM "
        + d.from
        + " WHERE "
        + d.where
        + filters(view)
        + " ORDER BY "
        + d.sorts.get(field)
        + " "
        + order
        + " NULLS LAST,"
        + d.stable
        + " ASC LIMIT #{limit} OFFSET #{offset}</script>";
  }

  public static String count(Map<String, Object> args) {
    var view = (String) args.get("view");
    var d = definition(view);
    return "<script>SELECT count(*) FROM "
        + d.from
        + " WHERE "
        + d.where
        + filters(view)
        + "</script>";
  }

  public static String warehouseAccess() {
    return "<script>SELECT count(*) FROM inventory_warehouse w WHERE w.id=#{id} AND "
        + WAREHOUSE_SCOPE
        + "</script>";
  }

  public static String options(Map<String, Object> args) {
    String kind = (String) args.get("kind");
    return switch (kind) {
      case "projects" ->
          "<script>SELECT p.id,p.name,p.legal_entity_id AS \"entityId\",p.status FROM project p"
              + " WHERE p.tenant_id=#{a.tenantId} AND p.legal_entity_id IN <foreach"
              + " collection='a.entityIds' item='e' open='(' separator=',' close=')'>#{e}</foreach>"
              + " AND "
              + PROJECT_SCOPE
              + " AND POSITION(lower(#{keyword}) IN lower(p.code||p.name))&gt;0 ORDER BY p.name"
              + " LIMIT 100</script>";
      case "materials" ->
          "SELECT id,name,code,unit,kind FROM inventory_material WHERE tenant_id=#{a.tenantId} AND"
              + " enabled=true AND POSITION(lower(#{keyword}) IN lower(code||name))>0 ORDER BY name"
              + " LIMIT 100";
      case "warehouses" ->
          "<script>SELECT w.id,w.name,w.legal_entity_id AS \"entityId\",w.warehouse_type AS"
              + " \"warehouseType\",w.project_id AS \"projectId\" FROM inventory_warehouse w WHERE "
              + WAREHOUSE_SCOPE
              + " AND w.enabled=true AND POSITION(lower(#{keyword}) IN lower(w.code||w.name))&gt;0"
              + " ORDER BY w.name LIMIT 100</script>";
      default -> throw new IllegalArgumentException("Unknown option kind");
    };
  }
}
