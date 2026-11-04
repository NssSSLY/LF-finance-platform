package cn.leadflight.finance.identity;

import java.util.*;
import org.apache.ibatis.annotations.*;

@Mapper
public interface IdentityMapper {
  record Account(
      String id,
      String tenantId,
      String username,
      String passwordHash,
      String name,
      String department,
      boolean enabled,
      boolean allProjects) {}

  @Select(
      "SELECT id,tenant_id,username,password_hash,name,department,enabled,all_projects FROM"
          + " app_user WHERE username=#{username}")
  Account account(String username);

  @Select("SELECT permission FROM user_permission WHERE user_id=#{id}")
  Set<String> permissions(String id);

  @Select(
      "SELECT ue.legal_entity_id FROM user_entity ue JOIN legal_entity e ON e.id=ue.legal_entity_id"
          + " AND e.tenant_id=ue.tenant_id WHERE ue.user_id=#{id} AND e.enabled=true")
  Set<String> entities(String id);

  @Select(
      "SELECT e.id,e.name FROM legal_entity e JOIN user_entity u ON u.legal_entity_id=e.id AND"
          + " u.tenant_id=e.tenant_id WHERE u.user_id=#{id} AND e.enabled=true ORDER BY e.id")
  List<Map<String, Object>> entityOptions(String id);

  @Select(
      "SELECT id,name,department FROM app_user WHERE tenant_id=#{tenant} AND enabled=true ORDER BY"
          + " name")
  List<Map<String, Object>> people(String tenant);

  @Select(
      "SELECT COUNT(*) FROM user_entity ue JOIN app_user u ON u.id=ue.user_id WHERE"
          + " ue.tenant_id=#{tenant} AND ue.user_id=#{user} AND ue.legal_entity_id=#{entity} AND"
          + " u.enabled=true")
  int allowedPerson(
      @Param("tenant") String tenant, @Param("user") String user, @Param("entity") String entity);
}
