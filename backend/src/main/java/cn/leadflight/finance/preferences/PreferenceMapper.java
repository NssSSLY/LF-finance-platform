package cn.leadflight.finance.preferences;

import org.apache.ibatis.annotations.*;

@Mapper
public interface PreferenceMapper {
  record Stored(String layout, int schemaVersion, long revision) {}

  @Select(
      "SELECT layout_json::text AS layout,schema_version,revision FROM user_table_preference WHERE"
          + " tenant_id=#{tenant} AND user_id=#{user} AND table_key=#{key}")
  Stored get(@Param("tenant") String tenant, @Param("user") String user, @Param("key") String key);

  @Insert(
      "INSERT INTO"
          + " user_table_preference(tenant_id,user_id,table_key,schema_version,layout_json,revision)"
          + " VALUES(#{tenant},#{user},#{key},1,CAST(#{defaults} AS jsonb),0) ON CONFLICT DO"
          + " NOTHING")
  void reserve(
      @Param("tenant") String tenant,
      @Param("user") String user,
      @Param("key") String key,
      @Param("defaults") String defaults);

  @Select(
      "SELECT layout_json::text AS layout,schema_version,revision FROM user_table_preference WHERE"
          + " tenant_id=#{tenant} AND user_id=#{user} AND table_key=#{key} FOR UPDATE")
  Stored lock(@Param("tenant") String tenant, @Param("user") String user, @Param("key") String key);

  @Update(
      "UPDATE user_table_preference SET layout_json=CAST(#{layout} AS"
          + " jsonb),schema_version=1,revision=revision+1,updated_at=now() WHERE"
          + " tenant_id=#{tenant} AND user_id=#{user} AND table_key=#{key} AND"
          + " revision=#{revision}")
  int update(
      @Param("tenant") String tenant,
      @Param("user") String user,
      @Param("key") String key,
      @Param("layout") String layout,
      @Param("revision") long revision);
}
