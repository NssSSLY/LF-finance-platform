package cn.leadflight.finance.project;

import cn.leadflight.finance.common.*;
import cn.leadflight.finance.identity.*;
import cn.leadflight.finance.identity.ActorService.Actor;
import cn.leadflight.finance.project.ProjectModels.*;
import java.math.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
public class ProjectService {
  private final ProjectMapper mapper;
  private final IdempotencyMapper idempotency;
  private final ActorService actors;
  private final IdentityMapper identities;
  private final AuditMapper audit;
  private final JsonMapper json;

  public ProjectService(
      ProjectMapper mapper,
      IdempotencyMapper idempotency,
      ActorService actors,
      IdentityMapper identities,
      AuditMapper audit,
      JsonMapper json) {
    this.mapper = mapper;
    this.idempotency = idempotency;
    this.actors = actors;
    this.identities = identities;
    this.audit = audit;
    this.json = json;
  }

  private static final Map<String, String> LABELS =
      Map.of("DRAFT", "草稿", "PENDING", "审批中", "RETURNED", "已驳回", "ACTIVE", "进行中", "PAUSED", "已暂停");

  public Map<String, Object> summary() {
    var a = actors.current();
    a.require("project.read");
    if (a.entityIds().isEmpty())
      return Map.of("createdCount", 0, "draftCount", 0, "reviewCount", 0, "budgetAmount", "0.00");
    return mapper.summary(a, a.permissions().contains("project.approve"));
  }

  public Page<Dto> tasks(int page, int size) {
    var a = actors.current();
    a.require("project.read");
    if (page < 1 || page > 1000000 || !List.of(10, 20, 50, 100).contains(size))
      throw ApiException.bad("分页参数不正确");
    if (a.entityIds().isEmpty()) return new Page<>(List.of(), 0, page, size);
    var review = a.permissions().contains("project.approve");
    var write = a.permissions().contains("project.write");
    return new Page<>(
        mapper.tasks(a, review, write, size, (page - 1) * size).stream().map(this::dto).toList(),
        mapper.taskCount(a, review, write),
        page,
        size);
  }

  public Page<Dto> list(Query input) {
    var a = actors.current();
    a.require("project.read");
    if (a.entityIds().isEmpty()) return new Page<>(List.of(), 0, input.number(), input.size());
    var q = validatedQuery(input, a);
    return new Page<>(
        mapper.list(a, q, (q.number() - 1) * q.size()).stream().map(this::dto).toList(),
        mapper.count(a, q),
        q.number(),
        q.size());
  }

  private Query validatedQuery(Query q, Actor a) {
    if (q.number() < 1 || q.number() > 1_000_000 || !List.of(10, 20, 50, 100).contains(q.size()))
      throw ApiException.bad("分页参数不正确");
    if (q.keyword() != null && q.keyword().length() > 160) throw ApiException.bad("查询内容过长");
    if (q.entityId() != null && !q.entityId().isBlank()) a.requireEntity(q.entityId());
    if (q.from() != null && q.to() != null && q.from().isAfter(q.to()))
      throw ApiException.bad("日期范围不正确");
    String status = q.status();
    if (status != null && !status.isBlank()) {
      status =
          LABELS.containsKey(status)
              ? status
              : LABELS.entrySet().stream()
                  .filter(e -> e.getValue().equals(q.status()))
                  .map(Map.Entry::getKey)
                  .findFirst()
                  .orElseThrow(() -> ApiException.bad("项目状态不正确"));
    }
    String sort = q.sortField() == null ? "updatedAt" : q.sortField();
    if (!Set.of(
            "name",
            "code",
            "owner",
            "startDate",
            "budget",
            "estimatedProfit",
            "status",
            "updatedAt")
        .contains(sort)) throw ApiException.bad("不支持的排序字段");
    String order = q.sortOrder() == null ? "desc" : q.sortOrder();
    if (!Set.of("asc", "desc").contains(order)) throw ApiException.bad("排序方向不正确");
    return new Query(
        q.number(),
        q.size(),
        q.keyword(),
        q.entityId(),
        q.ownerId(),
        q.category(),
        status,
        q.from(),
        q.to(),
        sort,
        order);
  }

  public Dto find(String id) {
    var a = actors.current();
    a.require("project.read");
    return dto(requireRow(a, id, false));
  }

  private Row requireRow(Actor a, String id, boolean lock) {
    if (a.entityIds().isEmpty()) throw new ApiException(404, "NOT_FOUND", "项目不存在或不可访问");
    var row = mapper.find(a, id, lock);
    if (row == null) throw new ApiException(404, "NOT_FOUND", "项目不存在或不可访问");
    return row;
  }

  private BigDecimal money(String value) {
    try {
      return new BigDecimal(value == null || value.isBlank() ? "0" : value)
          .setScale(2, RoundingMode.UNNECESSARY);
    } catch (Exception e) {
      throw ApiException.bad("金额最多保留两位小数");
    }
  }

  private Map<String, Object> values(Actor a, Command c) {
    a.requireEntity(c.entityId());
    if (c.endDate().isBefore(c.startDate())) throw ApiException.bad("结束日期不能早于开始日期");
    if (identities.allowedPerson(a.tenantId(), c.ownerId(), c.entityId()) != 1)
      throw ApiException.bad("负责人未获该法人授权");
    for (var id : c.members() == null ? List.<String>of() : c.members())
      if (identities.allowedPerson(a.tenantId(), id, c.entityId()) != 1)
        throw ApiException.bad("项目成员未获该法人授权");
    var m = new HashMap<String, Object>();
    m.put("tenantId", a.tenantId());
    m.put("entityId", c.entityId());
    m.put("name", c.name().trim());
    m.put(
        "code",
        c.code() == null || c.code().isBlank()
            ? "PRJ-"
                + LocalDate.now().toString().replace("-", "")
                + "-"
                + UUID.randomUUID().toString().substring(0, 8).toUpperCase()
            : c.code().trim());
    m.put("customer", c.customer() == null ? "" : c.customer().trim());
    m.put("ownerId", c.ownerId());
    m.put("category", c.category() == null ? "" : c.category());
    m.put("description", c.description() == null ? "" : c.description());
    m.put("budget", money(c.budget()));
    m.put("estimatedRevenue", money(c.estimatedRevenue()));
    m.put("estimatedCost", money(c.estimatedCost()));
    m.put("startDate", c.startDate());
    m.put("endDate", c.endDate());
    return m;
  }

  private void members(Actor a, String id, Command c, String creator) {
    var ids = new LinkedHashSet<>(c.members() == null ? List.of() : c.members());
    ids.add(creator);
    ids.add(c.ownerId());
    mapper.clearMembers(id);
    for (String user : ids) mapper.addMember(a.tenantId(), id, user);
  }

  @Transactional
  public Dto create(Command c, String key) {
    var a = actors.current();
    a.require("project.write");
    if (key == null || !key.matches("[A-Za-z0-9:_-]{8,100}"))
      throw ApiException.bad("请提供有效的Idempotency-Key");
    var fields = values(a, c);
    String hash;
    try {
      hash =
          HexFormat.of()
              .formatHex(
                  MessageDigest.getInstance("SHA-256")
                      .digest(json.writeValueAsString(c).getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
    idempotency.reserve(a.tenantId(), a.userId(), key, hash);
    var token = idempotency.token(a.tenantId(), a.userId(), key);
    if (!hash.equals(token.get("hash"))) throw ApiException.conflict("幂等键已用于不同请求");
    if (token.get("id") != null) return dto(requireRow(a, token.get("id").toString(), false));
    var id = UUID.randomUUID().toString();
    fields.put("id", id);
    fields.put("creatorId", a.userId());
    mapper.insert(fields);
    members(a, id, c, a.userId());
    idempotency.complete(a.tenantId(), a.userId(), key, id);
    audit.append(a.tenantId(), a.userId(), "PROJECT_CREATED", "project", id, "{}");
    return dto(requireRow(a, id, false));
  }

  @Transactional
  public Dto update(String id, Command c) {
    var a = actors.current();
    a.require("project.write");
    var p = requireRow(a, id, true);
    checkVersion(p, c.expectedRevision());
    if (!Set.of("DRAFT", "RETURNED").contains(p.status()))
      throw ApiException.conflict("仅草稿或退回项目可编辑");
    if (!a.allProjects() && !p.creatorId().equals(a.userId())) throw ApiException.forbidden();
    if (!p.legalEntityId().equals(c.entityId())) throw ApiException.bad("项目法人建立后不可变更");
    var fields = values(a, c);
    fields.put("id", id);
    fields.put("revision", p.revision());
    if (mapper.update(fields) != 1) throw ApiException.conflict("项目已更新，请重新查询");
    members(a, id, c, p.creatorId());
    audit.append(a.tenantId(), a.userId(), "PROJECT_UPDATED", "project", id, "{}");
    return dto(requireRow(a, id, false));
  }

  private void checkVersion(Row row, Long expected) {
    if (expected == null || expected != row.revision())
      throw ApiException.conflict("项目已被其他人员更新，请重新查询");
  }

  @Transactional
  public Dto action(String id, Action c) {
    var a = actors.current();
    boolean review = Set.of("approve", "reject").contains(c.action());
    a.require(review ? "project.approve" : "project.write");
    var p = requireRow(a, id, true);
    checkVersion(p, c.expectedRevision());
    String status = p.status(),
        submitted = p.submittedBy(),
        reviewer = p.reviewedBy(),
        note = c.note() == null ? "" : c.note().trim();
    switch (c.action()) {
      case "submit" -> {
        if (!Set.of("DRAFT", "RETURNED").contains(status)) throw ApiException.conflict("当前状态不能送审");
        if (!a.allProjects() && !p.creatorId().equals(a.userId())) throw ApiException.forbidden();
        if (p.budget().signum() <= 0 || p.customer().isBlank() || p.category().isBlank())
          throw ApiException.bad("送审前请补齐客户、项目类型和有效预算");
        status = "PENDING";
        submitted = a.userId();
        reviewer = null;
        note = "";
      }
      case "withdraw" -> {
        if (!status.equals("PENDING")) throw ApiException.conflict("仅审批中的项目可撤回");
        if (!a.userId().equals(p.creatorId()) && !a.userId().equals(p.submittedBy()))
          throw ApiException.forbidden();
        status = "DRAFT";
      }
      case "approve", "reject" -> {
        if (!status.equals("PENDING")) throw ApiException.conflict("项目不处于审批中");
        if (a.userId().equals(p.creatorId()) || a.userId().equals(p.submittedBy()))
          throw ApiException.forbidden();
        if (note.length() < 2) throw ApiException.bad("请填写审核意见");
        status = c.action().equals("approve") ? "ACTIVE" : "RETURNED";
        reviewer = a.userId();
      }
      case "pause" -> {
        if (!a.allProjects()
            && !a.userId().equals(p.creatorId())
            && !a.userId().equals(p.ownerId())) throw ApiException.forbidden();
        if (!status.equals("ACTIVE")) throw ApiException.conflict("仅进行中的项目可暂停");
        status = "PAUSED";
      }
      case "resume" -> {
        if (!a.allProjects()
            && !a.userId().equals(p.creatorId())
            && !a.userId().equals(p.ownerId())) throw ApiException.forbidden();
        if (!status.equals("PAUSED")) throw ApiException.conflict("仅暂停项目可恢复");
        status = "ACTIVE";
      }
      default -> throw ApiException.bad("不支持的项目动作");
    }
    if (mapper.transition(a.tenantId(), id, p.revision(), status, submitted, reviewer, note) != 1)
      throw ApiException.conflict("项目版本已变化");
    audit.append(
        a.tenantId(),
        a.userId(),
        "PROJECT_" + c.action().toUpperCase(),
        "project",
        id,
        json.writeValueAsString(Map.of("from", p.status(), "to", status)));
    return dto(requireRow(a, id, false));
  }

  private Dto dto(Row p) {
    return new Dto(
        p.id(),
        p.legalEntityId(),
        p.code(),
        p.name(),
        p.customer(),
        p.ownerId(),
        p.ownerName(),
        p.category(),
        p.description(),
        LABELS.get(p.status()),
        p.budget().toPlainString(),
        p.estimatedRevenue().toPlainString(),
        p.estimatedCost().toPlainString(),
        p.startDate(),
        p.endDate(),
        p.creatorId(),
        p.submittedBy(),
        p.reviewNote(),
        p.revision(),
        p.createdAt(),
        p.updatedAt(),
        mapper.members(p.id()),
        "0.00",
        "0.00",
        "0.00",
        mapper.materialCost(p.tenantId(), p.id()),
        0,
        "blue");
  }
}
