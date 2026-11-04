package cn.leadflight.finance.preferences;

import cn.leadflight.finance.common.*;
import cn.leadflight.finance.identity.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
public class PreferenceService {
  public record ColumnLayout(
      @NotBlank String columnKey,
      @Min(30) @Max(800) int widthPx,
      boolean visible,
      @NotNull @Pattern(regexp = "none|left|right") String fixed) {}

  public record Sort(
      @NotBlank String columnKey, @NotNull @Pattern(regexp = "asc|desc") String direction) {}

  public record Payload(
      @Min(1) int schemaVersion,
      @Min(0) long expectedRevision,
      @NotEmpty @Size(max = 100) List<@NotNull @Valid ColumnLayout> columns,
      @Valid Sort sort) {}

  public record View(
      String tableKey, int schemaVersion, long revision, List<ColumnLayout> columns, Sort sort) {}

  private final PreferenceMapper mapper;
  private final TableCatalog catalog;
  private final ActorService actors;
  private final AuditMapper audit;
  private final JsonMapper json;

  public PreferenceService(
      PreferenceMapper mapper,
      TableCatalog catalog,
      ActorService actors,
      AuditMapper audit,
      JsonMapper json) {
    this.mapper = mapper;
    this.catalog = catalog;
    this.actors = actors;
    this.audit = audit;
    this.json = json;
  }

  private View defaults(TableCatalog.Definition definition) {
    return new View(
        definition.tableKey(),
        definition.schemaVersion(),
        0,
        definition.columns().stream()
            .map(c -> new ColumnLayout(c.columnKey(), c.widthPx(), true, c.fixed()))
            .toList(),
        null);
  }

  public View get(String key) {
    var a = actors.current();
    var def = catalog.get(a, key);
    var stored = mapper.get(a.tenantId(), a.userId(), key);
    if (stored == null) return defaults(def);
    var saved = json.readValue(stored.layout(), View.class);
    var columns = reconcile(def, saved.columns());
    var sort = saved.sort();
    // Removed, hidden, or no-longer-sortable fields must not prevent an account from opening a
    // table.
    if (sort != null) {
      final var oldSort = sort;
      if (def.columns().stream()
              .noneMatch(c -> c.columnKey().equals(oldSort.columnKey()) && c.sortable())
          || columns.stream()
              .noneMatch(c -> c.columnKey().equals(oldSort.columnKey()) && c.visible()))
        sort = null;
    }
    return normalize(
        def, new Payload(def.schemaVersion(), stored.revision(), columns, sort), stored.revision());
  }

  private List<ColumnLayout> reconcile(TableCatalog.Definition d, List<ColumnLayout> old) {
    var result = new ArrayList<ColumnLayout>();
    var known = new HashMap<String, TableCatalog.Column>();
    for (var c : d.columns()) known.put(c.columnKey(), c);
    for (var c : old) {
      var current = known.get(c.columnKey());
      if (current != null && result.stream().noneMatch(x -> x.columnKey().equals(c.columnKey()))) {
        result.add(
            current.locked()
                ? new ColumnLayout(current.columnKey(), current.widthPx(), true, current.fixed())
                : new ColumnLayout(
                    c.columnKey(),
                    Math.max(80, Math.min(800, c.widthPx())),
                    c.visible(),
                    "left".equals(c.fixed()) || "right".equals(c.fixed()) ? c.fixed() : "none"));
      }
    }
    for (var c : defaults(d).columns())
      if (result.stream().noneMatch(x -> x.columnKey().equals(c.columnKey()))) result.add(c);
    if (result.stream().noneMatch(c -> c.visible() && !known.get(c.columnKey()).locked())) {
      for (int i = 0; i < result.size(); i++) {
        var c = result.get(i);
        if (!known.get(c.columnKey()).locked()) {
          result.set(i, new ColumnLayout(c.columnKey(), c.widthPx(), true, c.fixed()));
          break;
        }
      }
    }
    return result;
  }

  private View normalize(TableCatalog.Definition d, Payload p, long revision) {
    if (p.schemaVersion() != d.schemaVersion()) throw ApiException.conflict("字段版本已更新，请重新加载表头设置");
    var known = new HashMap<String, TableCatalog.Column>();
    for (var c : d.columns()) known.put(c.columnKey(), c);
    if (p.columns().size() != known.size()
        || p.columns().stream().map(ColumnLayout::columnKey).distinct().count() != known.size())
      throw ApiException.bad("列字段重复或缺失，请重新加载字段定义");
    boolean visible = false;
    for (var c : p.columns()) {
      var s = known.get(c.columnKey());
      if (s == null) throw ApiException.bad("未知或无权限的列字段");
      if (s.locked()) {
        if (!c.visible() || c.widthPx() != s.widthPx() || !c.fixed().equals(s.fixed()))
          throw ApiException.bad("系统操作列不可隐藏或改动");
      } else {
        if (c.widthPx() < 80 || c.widthPx() > 800) throw ApiException.bad("数据列宽度范围为80到800");
        visible |= c.visible();
      }
    }
    if (!visible) throw ApiException.bad("至少保留一个数据列");
    Sort sort = p.sort();
    if (sort != null) {
      var column = known.get(sort.columnKey());
      if (column == null
          || !column.sortable()
          || p.columns().stream()
              .noneMatch(c -> c.columnKey().equals(sort.columnKey()) && c.visible()))
        throw ApiException.bad("排序字段不可用");
    }
    var ordered = new ArrayList<>(p.columns());
    ordered.sort(
        Comparator.comparingInt(
            c ->
                known.get(c.columnKey()).locked()
                    ? 4
                    : c.fixed().equals("left") ? 0 : c.fixed().equals("right") ? 3 : 1));
    return new View(d.tableKey(), d.schemaVersion(), revision, ordered, sort);
  }

  @Transactional
  public View save(String key, Payload payload) {
    var a = actors.current();
    var def = catalog.get(a, key);
    var valid = normalize(def, payload, payload.expectedRevision() + 1);
    mapper.reserve(a.tenantId(), a.userId(), key, json.writeValueAsString(defaults(def)));
    var current = mapper.lock(a.tenantId(), a.userId(), key);
    if (current.revision() != payload.expectedRevision())
      throw new ApiException(409, "PREFERENCE_CONFLICT", "表头已在其他页面或设备更新，请重新加载后保存", get(key));
    if (mapper.update(
            a.tenantId(), a.userId(), key, json.writeValueAsString(valid), current.revision())
        != 1) throw ApiException.conflict("表头设置版本已变化");
    audit.append(
        a.tenantId(),
        a.userId(),
        "TABLE_PREFERENCES_SAVED",
        "table",
        key,
        json.writeValueAsString(Map.of("revision", valid.revision())));
    return valid;
  }

  @Transactional
  public View reset(String key, long expected) {
    var a = actors.current();
    var def = catalog.get(a, key);
    var d = defaults(def);
    var current = mapper.get(a.tenantId(), a.userId(), key);
    if (current == null) {
      if (expected != 0) throw ApiException.conflict("表头设置版本已变化");
      return d;
    }
    return save(key, new Payload(d.schemaVersion(), expected, d.columns(), null));
  }
}
