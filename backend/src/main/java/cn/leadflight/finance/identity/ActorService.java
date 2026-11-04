package cn.leadflight.finance.identity;

import cn.leadflight.finance.common.ApiException;
import java.util.*;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

@Service
public class ActorService {
  public record Actor(
      String tenantId,
      String userId,
      String username,
      String name,
      String department,
      Set<String> entityIds,
      Set<String> permissions,
      boolean allProjects) {
    public void require(String permission) {
      if (!permissions.contains(permission)) throw ApiException.forbidden();
    }

    public void requireEntity(String id) {
      if (!entityIds.contains(id)) throw ApiException.forbidden();
    }
  }

  private final IdentityMapper mapper;

  public ActorService(IdentityMapper mapper) {
    this.mapper = mapper;
  }

  public Actor current() {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth == null || !auth.isAuthenticated() || auth.getName().equals("anonymousUser"))
      throw new ApiException(401, "UNAUTHENTICATED", "请先登录");
    var a = mapper.account(auth.getName());
    if (a == null || !a.enabled()) throw new ApiException(401, "ACCOUNT_DISABLED", "账号已停用或会话已失效");
    return new Actor(
        a.tenantId(),
        a.id(),
        a.username(),
        a.name(),
        a.department(),
        mapper.entities(a.id()),
        mapper.permissions(a.id()),
        a.allProjects());
  }

  public Map<String, Object> profile() {
    var a = current();
    return Map.of(
        "id",
        a.userId(),
        "username",
        a.username(),
        "name",
        a.name(),
        "department",
        a.department(),
        "entityIds",
        a.entityIds(),
        "permissions",
        a.permissions(),
        "enabled",
        true,
        "allProjects",
        a.allProjects(),
        "pages",
        a.permissions().contains("inventory.read")
            ? List.of(
                "UI-002", "UI-015", "UI-065", "UI-067", "UI-071", "UI-073", "UI-077", "UI-078",
                "UI-082", "UI-089", "UI-090")
            : List.of("UI-002", "UI-015"));
  }

  public Map<String, Object> bootstrap() {
    var a = current();
    return Map.of(
        "entities",
        mapper.entityOptions(a.userId()),
        "people",
        mapper.people(a.tenantId()),
        "projectTypes",
        List.of("系统集成", "软件开发", "设备交付", "技术服务"));
  }
}
