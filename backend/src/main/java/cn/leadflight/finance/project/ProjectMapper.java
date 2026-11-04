package cn.leadflight.finance.project;

import cn.leadflight.finance.identity.ActorService.Actor;
import cn.leadflight.finance.project.ProjectModels.*;
import java.util.*;
import org.apache.ibatis.annotations.*;

@Mapper
public interface ProjectMapper {
  @Select(
      "SELECT coalesce(sum(amount),0)::numeric(30,2)::text FROM project_material_cost WHERE"
          + " tenant_id=#{tenant} AND project_id=#{project}")
  String materialCost(@Param("tenant") String tenant, @Param("project") String project);

  List<Row> list(@Param("a") Actor actor, @Param("q") Query query, @Param("offset") int offset);

  long count(@Param("a") Actor actor, @Param("q") Query query);

  Map<String, Object> summary(@Param("a") Actor actor, @Param("review") boolean review);

  List<Row> tasks(
      @Param("a") Actor actor,
      @Param("review") boolean review,
      @Param("write") boolean write,
      @Param("limit") int limit,
      @Param("offset") int offset);

  long taskCount(
      @Param("a") Actor actor, @Param("review") boolean review, @Param("write") boolean write);

  Row find(@Param("a") Actor actor, @Param("id") String id, @Param("lock") boolean lock);

  @Select("SELECT user_id FROM project_member WHERE project_id=#{id} ORDER BY user_id")
  List<String> members(String id);

  void insert(Map<String, Object> row);

  int update(Map<String, Object> row);

  @Update(
      "UPDATE project SET"
          + " status=#{status},submitted_by=#{submitted},reviewed_by=#{reviewer},review_note=#{note},revision=revision+1,updated_at=now()"
          + " WHERE tenant_id=#{tenant} AND id=#{id} AND revision=#{revision}")
  int transition(
      @Param("tenant") String tenant,
      @Param("id") String id,
      @Param("revision") long revision,
      @Param("status") String status,
      @Param("submitted") String submitted,
      @Param("reviewer") String reviewer,
      @Param("note") String note);

  @Delete("DELETE FROM project_member WHERE project_id=#{id}")
  void clearMembers(String id);

  @Insert(
      "INSERT INTO project_member(tenant_id,project_id,user_id)"
          + " VALUES(#{tenant},#{project},#{user})")
  void addMember(
      @Param("tenant") String tenant, @Param("project") String project, @Param("user") String user);
}
