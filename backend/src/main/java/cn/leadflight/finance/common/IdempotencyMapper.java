package cn.leadflight.finance.common;

import java.util.*;
import org.apache.ibatis.annotations.*;

@Mapper
public interface IdempotencyMapper {
  @Insert(
      "INSERT INTO api_idempotency(tenant_id,user_id,request_key,request_hash)"
          + " VALUES(#{tenant},#{user},#{key},#{hash}) ON CONFLICT DO NOTHING")
  void reserve(
      @Param("tenant") String tenant,
      @Param("user") String user,
      @Param("key") String key,
      @Param("hash") String hash);

  @Select(
      "SELECT request_hash AS hash,resource_id AS id FROM api_idempotency WHERE tenant_id=#{tenant}"
          + " AND user_id=#{user} AND request_key=#{key} FOR UPDATE")
  Map<String, Object> token(
      @Param("tenant") String tenant, @Param("user") String user, @Param("key") String key);

  @Update(
      "UPDATE api_idempotency SET resource_id=#{id} WHERE tenant_id=#{tenant} AND user_id=#{user}"
          + " AND request_key=#{key}")
  void complete(
      @Param("tenant") String tenant,
      @Param("user") String user,
      @Param("key") String key,
      @Param("id") String id);
}
