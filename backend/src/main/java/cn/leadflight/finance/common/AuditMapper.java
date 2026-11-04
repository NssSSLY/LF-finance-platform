package cn.leadflight.finance.common;

import org.apache.ibatis.annotations.*;

@Mapper
public interface AuditMapper {
  @Insert(
      "INSERT INTO audit_event(tenant_id,user_id,action,resource_type,resource_id,details)"
          + " VALUES(#{tenant},#{user},#{action},#{type},#{id},CAST(#{details} AS jsonb))")
  void append(
      @Param("tenant") String tenant,
      @Param("user") String user,
      @Param("action") String action,
      @Param("type") String type,
      @Param("id") String id,
      @Param("details") String details);
}
