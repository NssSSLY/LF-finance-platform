package cn.leadflight.finance.inventory;

import cn.leadflight.finance.common.*;
import cn.leadflight.finance.identity.*;
import cn.leadflight.finance.identity.ActorService.Actor;
import cn.leadflight.finance.inventory.InventoryModels.*;
import cn.leadflight.finance.project.ProjectMapper;
import cn.leadflight.finance.project.ProjectModels;
import java.math.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
public class InventoryService {
  private final InventoryMapper db;
  private final ActorService actors;
  private final IdentityMapper people;
  private final ProjectMapper projects;
  private final IdempotencyMapper idem;
  private final AuditMapper audit;
  private final JsonMapper json;

  public InventoryService(
      InventoryMapper db,
      ActorService actors,
      IdentityMapper people,
      ProjectMapper projects,
      IdempotencyMapper idem,
      AuditMapper audit,
      JsonMapper json) {
    this.db = db;
    this.actors = actors;
    this.people = people;
    this.projects = projects;
    this.idem = idem;
    this.audit = audit;
    this.json = json;
  }

  private static String id() {
    return UUID.randomUUID().toString();
  }

  private static String nullable(String s) {
    return s == null || s.isBlank() ? null : s.trim();
  }

  private boolean all(Actor a) {
    return a.permissions().contains("inventory.all");
  }

  private Actor read() {
    var a = actors.current();
    a.require("inventory.read");
    return a;
  }

  private void version(long actual, Long expected) {
    if (expected == null || actual != expected) throw ApiException.conflict("记录已更新，请刷新后重试");
  }

  private void log(Actor a, String action, String type, String id, Object details) {
    audit.append(a.tenantId(), a.userId(), action, type, id, json.writeValueAsString(details));
  }

  private ProjectModels.Row project(Actor a, String projectId, String entity, boolean active) {
    if (projectId == null) throw ApiException.bad("请选择关联项目");
    if (a.entityIds().isEmpty()) throw ApiException.forbidden();
    var p = projects.find(a, projectId, false);
    if (p == null) throw new ApiException(404, "PROJECT_NOT_FOUND", "项目不存在或无访问权限");
    if (!p.legalEntityId().equals(entity)) throw ApiException.bad("仓库与项目法人必须一致");
    if (active && !p.status().equals("ACTIVE")) throw ApiException.conflict("项目未在进行中，不能办理新的耗用出库");
    return p;
  }

  private Warehouse warehouse(Actor a, String warehouseId, boolean lock) {
    if (a.entityIds().isEmpty() || db.warehouseAccess(a, all(a), warehouseId) == 0)
      throw new ApiException(404, "WAREHOUSE_NOT_FOUND", "仓库不存在或未获授权");
    var w = db.warehouse(a.tenantId(), warehouseId, lock);
    if (w == null) throw new ApiException(404, "WAREHOUSE_NOT_FOUND", "仓库不存在");
    return w;
  }

  private Material material(Actor a, String materialId) {
    var m = db.material(a.tenantId(), materialId);
    if (m == null) throw ApiException.bad("物料不存在或不在当前企业");
    return m;
  }

  private Document document(Actor a, String documentId, boolean lock) {
    var d = db.document(a.tenantId(), documentId, lock);
    if (d == null) throw new ApiException(404, "NOT_FOUND", "仓储单据不存在或无访问权限");
    var w = warehouse(a, d.warehouseId(), false);
    if (d.projectId() != null) project(a, d.projectId(), w.legalEntityId(), false);
    return d;
  }

  private void writable(Actor a, Document d) {
    a.require("inventory.write");
    if (!d.creatorId().equals(a.userId()) && !a.permissions().contains("inventory.manage"))
      throw ApiException.forbidden();
  }

  private void availableWarehouse(Warehouse w) {
    if (!w.enabled()) throw ApiException.conflict("仓库已停用");
    if (w.frozen()) throw ApiException.conflict("仓库已冻结，禁止库存预留及出入库过账");
  }

  public ProjectModels.Page<Map<String, Object>> list(String view, Query q) {
    var a = read();
    if (q.number() < 1 || q.number() > 1000000 || !List.of(10, 20, 50, 100).contains(q.size()))
      throw ApiException.bad("分页参数不正确");
    if (q.asOf() != null && q.asOf().isAfter(LocalDate.now(ZoneId.of("Asia/Shanghai"))))
      throw ApiException.bad("库存截止日期不能晚于今天");
    if (q.keyword() != null && q.keyword().length() > 160) throw ApiException.bad("查询内容过长");
    if (q.from() != null && q.to() != null && q.from().isAfter(q.to()))
      throw ApiException.bad("日期范围不正确");
    if (q.entityId() != null && !q.entityId().isBlank()) a.requireEntity(q.entityId());
    if (q.sortField() != null && !InventorySql.sortable(view, q.sortField()))
      throw ApiException.bad("排序字段不可用");
    if (q.sortOrder() != null && !Set.of("asc", "desc").contains(q.sortOrder()))
      throw ApiException.bad("排序方向不正确");
    if (a.entityIds().isEmpty())
      return new ProjectModels.Page<>(List.of(), 0, q.number(), q.size());
    return new ProjectModels.Page<>(
        db.list(a, all(a), view, q, q.size(), (q.number() - 1) * q.size()),
        db.count(a, all(a), view, q),
        q.number(),
        q.size());
  }

  public Object options(String kind, String keyword) {
    var a = read();
    if (a.entityIds().isEmpty()) return List.of();
    if (keyword.length() > 160) throw ApiException.bad("查询内容过长");
    return db.options(a, all(a), kind, keyword);
  }

  public Object materialDetail(String materialId) {
    return material(read(), materialId);
  }

  public Map<String, Object> warehouseDetail(String warehouseId) {
    var a = read();
    var w = warehouse(a, warehouseId, false);
    var result = new HashMap<String, Object>();
    result.put("warehouse", w);
    result.put("userIds", db.warehouseUsers(w.id()));
    return result;
  }

  @Transactional
  public Object saveMaterial(String materialId, MaterialCommand c) {
    c =
        new MaterialCommand(
            c.code().trim(),
            c.name().trim(),
            c.category().trim(),
            c.unit().trim(),
            c.kind(),
            c.enabled(),
            c.expectedRevision());
    var a = read();
    a.require("inventory.manage");
    if (materialId == null) {
      materialId = id();
      db.insertMaterial(a.tenantId(), materialId, c);
    } else {
      var old = material(a, materialId);
      version(old.revision(), c.expectedRevision());
      if (!old.code().equals(c.code())
          || !old.unit().equals(c.unit())
          || !old.kind().equals(c.kind())) throw ApiException.bad("物料编码、基础单位及物料性质建立后不可变更");
      if (!c.enabled()
          && (db.materialStock(a.tenantId(), materialId) > 0
              || db.materialOpen(a.tenantId(), materialId) > 0))
        throw ApiException.conflict("存在库存或未结单据，不能停用物料");
      if (db.updateMaterial(a.tenantId(), materialId, c) != 1)
        throw ApiException.conflict("物料已被其他人员更新");
    }
    log(a, "MATERIAL_SAVED", "material", materialId, Map.of("code", c.code()));
    return material(a, materialId);
  }

  private void warehouseUsers(Actor a, String warehouseId, WarehouseCommand c) {
    var users = new LinkedHashSet<>(c.userIds());
    users.add(c.managerId());
    for (var user : users)
      if (people.allowedPerson(a.tenantId(), user, c.entityId()) != 1)
        throw ApiException.bad("仓管或授权人员未获该法人授权");
    db.clearWarehouseUsers(warehouseId);
    for (var user : users) db.warehouseUser(a.tenantId(), warehouseId, user);
  }

  @Transactional
  public Object saveWarehouse(String warehouseId, WarehouseCommand c) {
    var a = read();
    a.require("inventory.manage");
    a.requireEntity(c.entityId());
    String projectId = nullable(c.projectId());
    if (c.warehouseType().equals("PROJECT")) project(a, projectId, c.entityId(), true);
    else if (projectId != null) throw ApiException.bad("公司仓不能绑定项目");
    if (people.allowedPerson(a.tenantId(), c.managerId(), c.entityId()) != 1)
      throw ApiException.bad("仓管未获该法人授权");
    if (warehouseId == null) {
      warehouseId = id();
      db.insertWarehouse(a.tenantId(), warehouseId, c, projectId);
    } else {
      var old = warehouse(a, warehouseId, true);
      version(old.revision(), c.expectedRevision());
      if (!old.code().equals(c.code())
          || !old.legalEntityId().equals(c.entityId())
          || !old.warehouseType().equals(c.warehouseType())
          || !Objects.equals(old.projectId(), projectId))
        throw ApiException.bad("仓库编码、法人、类型和所属项目建立后不可变更");
      if (!c.enabled() && (db.warehouseStock(warehouseId) > 0 || db.warehouseOpen(warehouseId) > 0))
        throw ApiException.conflict("仓库有库存或未结单据，不能停用");
      if (db.updateWarehouse(a.tenantId(), warehouseId, c) != 1)
        throw ApiException.conflict("仓库版本已变化");
    }
    warehouseUsers(a, warehouseId, c);
    log(
        a,
        "WAREHOUSE_SAVED",
        "warehouse",
        warehouseId,
        Map.of("code", c.code(), "frozen", c.frozen()));
    return warehouseDetail(warehouseId);
  }

  private record Prepared(
      DocumentCommand command,
      String projectId,
      String originalId,
      List<Map<String, Object>> lines,
      BigDecimal amount) {}

  private Prepared prepare(Actor a, DocumentCommand input, Warehouse w) {
    availableWarehouse(w);
    if (input.businessDate().isAfter(LocalDate.now(ZoneId.of("Asia/Shanghai"))))
      throw ApiException.bad("业务日期不能晚于今天");
    String type = input.documentType(),
        projectId = nullable(input.projectId()),
        originalId = nullable(input.originalDocumentId());
    Document original = null;
    if (type.equals("RETURN_IN")) {
      if (originalId == null) throw ApiException.bad("退料必须关联原耗用出库单");
      original = document(a, originalId, false);
      if (!original.documentType().equals("CONSUME_OUT")
          || !original.status().equals("POSTED")
          || !original.warehouseId().equals(w.id())) throw ApiException.bad("只能退回同一仓库已过账耗用单的原物料");
      projectId = original.projectId();
    } else if (originalId != null) throw ApiException.bad("该单据类型不能指定退料原单");
    if (w.projectId() != null) {
      if (projectId == null) projectId = w.projectId();
      if (!w.projectId().equals(projectId)) throw ApiException.bad("项目仓只能办理本项目物料");
    }
    if (type.equals("CONSUME_OUT")) {
      project(a, projectId, w.legalEntityId(), true);
      if (nullable(input.recipient()) == null) throw ApiException.bad("请填写实际领用人");
    } else if (projectId != null) project(a, projectId, w.legalEntityId(), false);
    if (type.equals("PURCHASE_IN") && nullable(input.sourceReference()) == null)
      throw ApiException.bad("请填写采购验收或分批收货来源号");
    var result = new ArrayList<Map<String, Object>>();
    var unique = new HashSet<String>();
    var total = BigDecimal.ZERO.setScale(2);
    for (var c : input.lines()) {
      var qty = new BigDecimal(c.quantity()).setScale(4, RoundingMode.UNNECESSARY);
      if (qty.signum() <= 0) throw ApiException.bad("物料数量必须大于零");
      String materialId = c.materialId(), batch = nullable(c.batch());
      Line source = null;
      if (type.equals("RETURN_IN")) {
        source = db.line(a.tenantId(), c.sourceLineId(), false);
        if (source == null || !source.documentId().equals(originalId))
          throw ApiException.bad("退料行不属于原出库单");
        materialId = source.materialId();
        batch = source.batch();
        if (qty.compareTo(
                source
                    .quantity()
                    .subtract(source.returnedQuantity())
                    .subtract(source.returnReservedQuantity()))
            > 0) throw ApiException.conflict("退料数量超过原单可退余量");
      } else if (nullable(c.sourceLineId()) != null) throw ApiException.bad("普通出入库不能引用退料来源行");
      var m = material(a, materialId);
      if (!m.enabled()) throw ApiException.bad("物料已停用");
      if (batch == null) throw ApiException.bad("请填写批次，避免混合不同来源成本");
      if (!unique.add(materialId + "::" + batch)) throw ApiException.bad("同一物料和批次请合并为一行");
      if (m.kind().equals("EQUIPMENT")) {
        if (qty.stripTrailingZeros().scale() > 0) throw ApiException.bad("设备数量必须为整数件");
        if (type.equals("CONSUME_OUT")) throw ApiException.bad("设备不能按耗材直接计项目成本，请走设备交付或借用流程");
      }
      BigDecimal price = BigDecimal.ZERO.setScale(6), amount = BigDecimal.ZERO.setScale(2);
      if (type.equals("PURCHASE_IN")) {
        if (c.unitPrice() == null || new BigDecimal(c.unitPrice()).signum() <= 0)
          throw ApiException.bad("请填写正数入库单位成本");
        price = new BigDecimal(c.unitPrice()).setScale(6, RoundingMode.UNNECESSARY);
        amount = qty.multiply(price).setScale(2, RoundingMode.HALF_UP);
      } else if (type.equals("RETURN_IN")) price = source.unitPrice();
      else if (c.unitPrice() != null && new BigDecimal(c.unitPrice()).signum() != 0)
        throw ApiException.bad("出库成本由库存自动计算，不能手工指定");
      var line = new HashMap<String, Object>();
      line.put("id", id());
      line.put("tenant", a.tenantId());
      line.put("material", materialId);
      line.put("batch", batch);
      line.put("quantity", qty);
      line.put("price", price);
      line.put("amount", amount);
      line.put("source", source == null ? null : source.id());
      result.add(line);
      total = total.add(amount);
    }
    var clean =
        new DocumentCommand(
            type,
            w.id(),
            projectId,
            originalId,
            input.businessDate(),
            input.sourceReference() == null ? "" : input.sourceReference().trim(),
            input.recipient() == null ? "" : input.recipient().trim(),
            input.purpose().trim(),
            input.lines(),
            input.expectedRevision());
    return new Prepared(clean, projectId, originalId, result, total);
  }

  private Map<String, Object> values(Actor a, String documentId, Prepared p) {
    var values = new HashMap<String, Object>();
    values.put("id", documentId);
    values.put("tenant", a.tenantId());
    values.put("c", p.command());
    values.put("project", p.projectId());
    values.put("original", p.originalId());
    values.put("amount", p.amount());
    values.put("creator", a.userId());
    return values;
  }

  private void writeLines(String documentId, Prepared p) {
    for (var line : p.lines()) {
      line.put("document", documentId);
      db.insertLine(line);
    }
  }

  @Transactional
  public Map<String, Object> create(DocumentCommand c, String key) {
    var a = read();
    a.require("inventory.write");
    if (key == null || !key.matches("[A-Za-z0-9:_-]{8,80}"))
      throw ApiException.bad("请提供有效的Idempotency-Key");
    var hash = hash(c);
    String requestKey = "inventory:" + key;
    idem.reserve(a.tenantId(), a.userId(), requestKey, hash);
    var token = idem.token(a.tenantId(), a.userId(), requestKey);
    if (!hash.equals(token.get("hash"))) throw ApiException.conflict("幂等键已用于另一份出入库请求");
    if (token.get("id") != null) return detail(token.get("id").toString());
    var w = warehouse(a, c.warehouseId(), true);
    var prepared = prepare(a, c, w);
    String documentId = id();
    var values = values(a, documentId, prepared);
    values.put(
        "code",
        (c.documentType().equals("PURCHASE_IN")
                ? "RK"
                : c.documentType().equals("RETURN_IN") ? "TL" : "CK")
            + "-"
            + LocalDate.now(ZoneId.of("Asia/Shanghai")).toString().replace("-", "")
            + "-"
            + id().substring(0, 8).toUpperCase());
    db.insertDocument(values);
    writeLines(documentId, prepared);
    idem.complete(a.tenantId(), a.userId(), requestKey, documentId);
    log(a, "INVENTORY_CREATED", "inventory-document", documentId, Map.of("type", c.documentType()));
    return detail(documentId);
  }

  private String hash(Object c) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256")
                  .digest(json.writeValueAsString(c).getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  @Transactional
  public Map<String, Object> update(String documentId, DocumentCommand c) {
    var a = read();
    var d = document(a, documentId, true);
    writable(a, d);
    version(d.revision(), c.expectedRevision());
    if (!Set.of("DRAFT", "RETURNED").contains(d.status()))
      throw ApiException.conflict("仅草稿或退回单据可编辑");
    if (!d.documentType().equals(c.documentType()) || !d.warehouseId().equals(c.warehouseId()))
      throw ApiException.bad("单据类型和仓库建立后不可变更");
    var p = prepare(a, c, warehouse(a, d.warehouseId(), true));
    if (db.updateDocument(values(a, documentId, p)) != 1) throw ApiException.conflict("仓储单据版本已变化");
    db.clearLines(documentId);
    writeLines(documentId, p);
    log(a, "INVENTORY_UPDATED", "inventory-document", documentId, Map.of());
    return detail(documentId);
  }

  private Map<String, Object> header(Document d) {
    var row = new HashMap<String, Object>();
    row.put("id", d.id());
    row.put("code", d.code());
    row.put("documentType", d.documentType());
    row.put("warehouseId", d.warehouseId());
    row.put("projectId", d.projectId());
    row.put("originalDocumentId", d.originalDocumentId());
    row.put("businessDate", d.businessDate());
    row.put("sourceReference", d.sourceReference());
    row.put("recipient", d.recipient());
    row.put("purpose", d.purpose());
    row.put("status", d.status());
    row.put("creatorId", d.creatorId());
    row.put("submittedBy", d.submittedBy());
    row.put("reviewerId", d.reviewerId());
    row.put("postedBy", d.postedBy());
    row.put("reviewNote", d.reviewNote());
    row.put("totalAmount", d.totalAmount().toPlainString());
    row.put("revision", d.revision());
    return row;
  }

  public Map<String, Object> detail(String documentId) {
    var a = read();
    var d = document(a, documentId, false);
    var out = new HashMap<String, Object>();
    out.put("document", header(d));
    out.put("warehouseName", warehouse(a, d.warehouseId(), false).name());
    out.put(
        "lines",
        db.lines(documentId).stream()
            .map(
                l -> {
                  var m = material(a, l.materialId());
                  var row = new HashMap<String, Object>();
                  row.put("id", l.id());
                  row.put("materialId", l.materialId());
                  row.put("materialName", m.name());
                  row.put("materialCode", m.code());
                  row.put("unit", m.unit());
                  row.put("kind", m.kind());
                  row.put("batch", l.batch());
                  row.put("quantity", l.quantity().toPlainString());
                  row.put("unitPrice", l.unitPrice().toPlainString());
                  row.put("amount", l.amount().toPlainString());
                  row.put("sourceLineId", l.sourceLineId());
                  row.put(
                      "returnable",
                      l.quantity()
                          .subtract(l.returnedQuantity())
                          .subtract(l.returnReservedQuantity())
                          .toPlainString());
                  row.put("returnedQuantity", l.returnedQuantity().toPlainString());
                  return row;
                })
            .toList());
    return out;
  }

  private Balance balance(Actor a, Warehouse w, Line l) {
    db.reserveBalance(id(), a.tenantId(), w.id(), l.materialId(), l.batch());
    return db.balance(w.id(), l.materialId(), l.batch());
  }

  private void change(Balance b, BigDecimal quantity, BigDecimal reserved, BigDecimal amount) {
    if (db.updateBalance(b.id(), b.revision(), quantity, reserved, amount) != 1)
      throw ApiException.conflict("库存已变化，请刷新后重试");
  }

  private void reservation(Actor a, Document d, Warehouse w, List<Line> lines, boolean reserve) {
    if (reserve) availableWarehouse(w);
    for (var l : lines) {
      if (d.documentType().equals("CONSUME_OUT")) {
        var b = balance(a, w, l);
        if (reserve && b.quantity().subtract(b.reserved()).compareTo(l.quantity()) < 0)
          throw ApiException.conflict("可用库存不足，无法批准本次出库");
        var next = reserve ? b.reserved().add(l.quantity()) : b.reserved().subtract(l.quantity());
        change(b, b.quantity(), next, b.amount());
      } else if (d.documentType().equals("RETURN_IN")) {
        var source = db.line(a.tenantId(), l.sourceLineId(), true);
        if (reserve
            && source
                    .quantity()
                    .subtract(source.returnedQuantity())
                    .subtract(source.returnReservedQuantity())
                    .compareTo(l.quantity())
                < 0) throw ApiException.conflict("其他退料单已占用原单可退量");
        db.returnProgress(
            source.id(),
            source.returnedQuantity(),
            reserve
                ? source.returnReservedQuantity().add(l.quantity())
                : source.returnReservedQuantity().subtract(l.quantity()),
            source.returnedAmount());
      }
    }
  }

  private BigDecimal post(Actor a, Document d, Warehouse w, List<Line> lines) {
    availableWarehouse(w);
    if (w.lastPostingDate() != null && d.businessDate().isBefore(w.lastPostingDate()))
      throw ApiException.conflict("业务日期早于该仓库最近过账日期，请先补正单据日期");
    if (d.documentType().equals("CONSUME_OUT")) project(a, d.projectId(), w.legalEntityId(), true);
    BigDecimal total = BigDecimal.ZERO.setScale(2);
    for (var l : lines) {
      var material = material(a, l.materialId());
      if (!material.enabled()) throw ApiException.conflict("物料已停用，不能过账");
      var b = balance(a, w, l);
      BigDecimal qty = l.quantity(),
          amount = l.amount(),
          nextQty,
          nextAmount,
          nextReserved = b.reserved();
      boolean out = d.documentType().equals("CONSUME_OUT");
      if (out) {
        if (b.reserved().compareTo(qty) < 0 || b.quantity().compareTo(qty) < 0)
          throw ApiException.conflict("已预留库存不足，禁止出库");
        amount =
            qty.compareTo(b.quantity()) == 0
                ? b.amount()
                : b.amount().multiply(qty).divide(b.quantity(), 2, RoundingMode.HALF_UP);
        nextQty = b.quantity().subtract(qty);
        nextAmount = b.amount().subtract(amount);
        nextReserved = b.reserved().subtract(qty);
      } else {
        if (d.documentType().equals("RETURN_IN")) {
          var source = db.line(a.tenantId(), l.sourceLineId(), true);
          if (source.returnReservedQuantity().compareTo(qty) < 0)
            throw ApiException.conflict("原单可退预留量已变化");
          var returned = source.returnedQuantity().add(qty);
          var cumulative =
              returned.compareTo(source.quantity()) == 0
                  ? source.amount()
                  : source
                      .amount()
                      .multiply(returned)
                      .divide(source.quantity(), 2, RoundingMode.HALF_UP);
          amount = cumulative.subtract(source.returnedAmount());
          db.returnProgress(
              source.id(), returned, source.returnReservedQuantity().subtract(qty), cumulative);
        }
        nextQty = b.quantity().add(qty);
        nextAmount = b.amount().add(amount);
      }
      change(b, nextQty, nextReserved, nextAmount);
      db.priceLine(
          l.id(),
          amount,
          d.documentType().equals("PURCHASE_IN")
              ? l.unitPrice()
              : amount.divide(qty, 6, RoundingMode.HALF_UP));
      String movementId = id();
      var event = new HashMap<String, Object>();
      event.put("id", movementId);
      event.put("tenant", a.tenantId());
      event.put("document", d.id());
      event.put("line", l.id());
      event.put("balance", b.id());
      event.put("quantity", out ? qty.negate() : qty);
      event.put("amount", out ? amount.negate() : amount);
      event.put("afterQuantity", nextQty);
      event.put("afterAmount", nextAmount);
      event.put("operator", a.userId());
      db.movement(event);
      if (!d.documentType().equals("PURCHASE_IN")) {
        var cost = new HashMap<String, Object>();
        cost.put("id", id());
        cost.put("tenant", a.tenantId());
        cost.put("project", d.projectId());
        cost.put("movement", movementId);
        cost.put("document", d.id());
        cost.put("amount", out ? amount : amount.negate());
        cost.put("date", d.businessDate());
        db.cost(cost);
      }
      total = total.add(amount);
    }
    db.postedDate(w.id(), d.businessDate());
    return total;
  }

  @Transactional
  public Map<String, Object> action(String documentId, Action c) {
    var a = read();
    var d = document(a, documentId, true);
    String action = c.action();
    boolean review = Set.of("approve", "reject", "revoke").contains(action);
    a.require(
        review
            ? "inventory.approve"
            : action.equals("post") ? "inventory.post" : "inventory.write");
    if (action.equals("post") && d.status().equals("POSTED")) return detail(documentId);
    version(d.revision(), c.expectedRevision());
    String status = d.status(),
        submitted = d.submittedBy(),
        reviewer = d.reviewerId(),
        poster = d.postedBy(),
        note = review ? (c.note() == null ? "" : c.note().trim()) : d.reviewNote();
    var amount = d.totalAmount();
    var w = warehouse(a, d.warehouseId(), true);
    var lines = db.lines(documentId);
    switch (action) {
      case "submit" -> {
        writable(a, d);
        if (!Set.of("DRAFT", "RETURNED").contains(status))
          throw ApiException.conflict("当前状态不能提交审核");
        availableWarehouse(w);
        status = "PENDING";
        submitted = a.userId();
        reviewer = null;
        note = "";
      }
      case "withdraw" -> {
        writable(a, d);
        if (!status.equals("PENDING")) throw ApiException.conflict("只能撤回待审核单据");
        status = "DRAFT";
      }
      case "cancel" -> {
        writable(a, d);
        if (!Set.of("DRAFT", "RETURNED").contains(status))
          throw ApiException.conflict("仅草稿或退回单可作废");
        status = "CANCELLED";
      }
      case "approve", "reject", "revoke" -> {
        if (a.userId().equals(d.creatorId()) || a.userId().equals(d.submittedBy()))
          throw ApiException.forbidden();
        if (note.length() < 2) throw ApiException.bad("请填写至少2个字符的审核意见");
        if (action.equals("revoke")) {
          if (!status.equals("APPROVED")) throw ApiException.conflict("只能撤销尚未过账的审批");
          reservation(a, d, w, lines, false);
          status = "RETURNED";
        } else {
          if (!status.equals("PENDING")) throw ApiException.conflict("单据不处于待审核状态");
          if (action.equals("approve")) {
            if (d.documentType().equals("CONSUME_OUT"))
              project(a, d.projectId(), w.legalEntityId(), true);
            reservation(a, d, w, lines, true);
            status = "APPROVED";
          } else status = "RETURNED";
        }
        reviewer = a.userId();
      }
      case "post" -> {
        if (!status.equals("APPROVED")) throw ApiException.conflict("单据未经独立审核，禁止出入库过账");
        amount = post(a, d, w, lines);
        status = "POSTED";
        poster = a.userId();
      }
      default -> throw ApiException.bad("不支持的仓储动作");
    }
    var changes = new HashMap<String, Object>();
    changes.put("id", d.id());
    changes.put("tenant", a.tenantId());
    changes.put("revision", d.revision());
    changes.put("status", status);
    changes.put("submitted", submitted);
    changes.put("reviewer", reviewer);
    changes.put("poster", poster);
    changes.put("note", note);
    changes.put("amount", amount);
    if (db.transition(changes) != 1) throw ApiException.conflict("仓储单据版本已变化");
    log(
        a,
        "INVENTORY_" + action.toUpperCase(),
        "inventory-document",
        documentId,
        Map.of("from", d.status(), "to", status, "amount", amount.toPlainString(), "note", note));
    return detail(documentId);
  }
}
