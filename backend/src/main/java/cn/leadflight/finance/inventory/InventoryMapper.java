package cn.leadflight.finance.inventory;

import cn.leadflight.finance.identity.ActorService.Actor;
import cn.leadflight.finance.inventory.InventoryModels.*;
import java.math.*;
import java.time.*;
import java.util.*;
import org.apache.ibatis.annotations.*;

@Mapper
public interface InventoryMapper {
  @SelectProvider(type = InventorySql.class, method = "list")
  List<Map<String, Object>> list(
      @Param("a") Actor a,
      @Param("allWarehouses") boolean all,
      @Param("view") String view,
      @Param("q") Query q,
      @Param("limit") int limit,
      @Param("offset") int offset);

  @SelectProvider(type = InventorySql.class, method = "count")
  long count(
      @Param("a") Actor a,
      @Param("allWarehouses") boolean all,
      @Param("view") String view,
      @Param("q") Query q);

  @SelectProvider(type = InventorySql.class, method = "warehouseAccess")
  int warehouseAccess(
      @Param("a") Actor a, @Param("allWarehouses") boolean all, @Param("id") String id);

  @SelectProvider(type = InventorySql.class, method = "options")
  List<Map<String, Object>> options(
      @Param("a") Actor a,
      @Param("allWarehouses") boolean all,
      @Param("kind") String kind,
      @Param("keyword") String keyword);

  @Select(
      "SELECT id,tenant_id,code,name,category,unit,kind,enabled,revision FROM inventory_material"
          + " WHERE tenant_id=#{tenant} AND id=#{id}")
  Material material(@Param("tenant") String tenant, @Param("id") String id);

  @Select(
      "<script>SELECT"
          + " id,tenant_id,legal_entity_id,code,name,warehouse_type,project_id,manager_id,enabled,frozen,last_posting_date,revision"
          + " FROM inventory_warehouse WHERE tenant_id=#{tenant} AND id=#{id}<if test='lock'> FOR"
          + " UPDATE</if></script>")
  Warehouse warehouse(
      @Param("tenant") String tenant, @Param("id") String id, @Param("lock") boolean lock);

  @Select("SELECT user_id FROM inventory_warehouse_user WHERE warehouse_id=#{id} ORDER BY user_id")
  List<String> warehouseUsers(String id);

  @Insert(
      "INSERT INTO inventory_material(id,tenant_id,code,name,category,unit,kind,enabled)"
          + " VALUES(#{id},#{tenant},#{c.code},#{c.name},#{c.category},#{c.unit},#{c.kind},#{c.enabled})")
  void insertMaterial(
      @Param("tenant") String tenant, @Param("id") String id, @Param("c") MaterialCommand c);

  @Select(
      "SELECT count(*) FROM inventory_document_line WHERE tenant_id=#{tenant} AND"
          + " material_id=#{id}")
  long materialUsed(@Param("tenant") String tenant, @Param("id") String id);

  @Select(
      "SELECT count(*) FROM inventory_document_line l JOIN inventory_document d ON"
          + " d.id=l.document_id WHERE l.tenant_id=#{tenant} AND l.material_id=#{id} AND d.status"
          + " NOT IN('POSTED','CANCELLED')")
  long materialOpen(@Param("tenant") String tenant, @Param("id") String id);

  @Select(
      "SELECT count(*) FROM inventory_balance WHERE tenant_id=#{tenant} AND material_id=#{id} AND"
          + " quantity<>0")
  long materialStock(@Param("tenant") String tenant, @Param("id") String id);

  @Update(
      "UPDATE inventory_material SET"
          + " name=#{c.name},code=#{c.code},category=#{c.category},unit=#{c.unit},kind=#{c.kind},enabled=#{c.enabled},revision=revision+1,updated_at=now()"
          + " WHERE tenant_id=#{tenant} AND id=#{id} AND revision=#{c.expectedRevision}")
  int updateMaterial(
      @Param("tenant") String tenant, @Param("id") String id, @Param("c") MaterialCommand c);

  @Insert(
      "INSERT INTO"
          + " inventory_warehouse(id,tenant_id,legal_entity_id,code,name,warehouse_type,project_id,manager_id,enabled,frozen)"
          + " VALUES(#{id},#{tenant},#{c.entityId},#{c.code},#{c.name},#{c.warehouseType},#{project},#{c.managerId},#{c.enabled},#{c.frozen})")
  void insertWarehouse(
      @Param("tenant") String tenant,
      @Param("id") String id,
      @Param("c") WarehouseCommand c,
      @Param("project") String project);

  @Update(
      "UPDATE inventory_warehouse SET"
          + " name=#{c.name},manager_id=#{c.managerId},enabled=#{c.enabled},frozen=#{c.frozen},revision=revision+1,updated_at=now()"
          + " WHERE tenant_id=#{tenant} AND id=#{id} AND revision=#{c.expectedRevision}")
  int updateWarehouse(
      @Param("tenant") String tenant, @Param("id") String id, @Param("c") WarehouseCommand c);

  @Delete("DELETE FROM inventory_warehouse_user WHERE warehouse_id=#{id}")
  void clearWarehouseUsers(String id);

  @Insert(
      "INSERT INTO inventory_warehouse_user(tenant_id,warehouse_id,user_id)"
          + " VALUES(#{tenant},#{warehouse},#{user})")
  void warehouseUser(
      @Param("tenant") String tenant, @Param("warehouse") String wh, @Param("user") String user);

  @Select(
      "SELECT count(*) FROM inventory_balance WHERE warehouse_id=#{id} AND (quantity<>0 OR"
          + " reserved<>0)")
  long warehouseStock(String id);

  @Select(
      "SELECT count(*) FROM inventory_document WHERE warehouse_id=#{id} AND status NOT"
          + " IN('POSTED','CANCELLED')")
  long warehouseOpen(String id);

  @Select(
      "<script>SELECT"
          + " id,tenant_id,code,document_type,warehouse_id,project_id,original_document_id,business_date,source_reference,recipient,purpose,status,creator_id,submitted_by,reviewer_id,posted_by,review_note,total_amount,revision"
          + " FROM inventory_document WHERE tenant_id=#{tenant} AND id=#{id}<if test='lock'> FOR"
          + " UPDATE</if></script>")
  Document document(
      @Param("tenant") String tenant, @Param("id") String id, @Param("lock") boolean lock);

  @Select(
      "SELECT"
          + " id,tenant_id,document_id,material_id,batch,quantity,unit_price,amount,source_line_id,returned_quantity,return_reserved_quantity,returned_amount"
          + " FROM inventory_document_line WHERE document_id=#{id} ORDER BY material_id,batch,id")
  List<Line> lines(String id);

  @Select(
      "<script>SELECT"
          + " id,tenant_id,document_id,material_id,batch,quantity,unit_price,amount,source_line_id,returned_quantity,return_reserved_quantity,returned_amount"
          + " FROM inventory_document_line WHERE tenant_id=#{tenant} AND id=#{id}<if test='lock'>"
          + " FOR UPDATE</if></script>")
  Line line(@Param("tenant") String tenant, @Param("id") String id, @Param("lock") boolean lock);

  @Insert(
      "INSERT INTO"
          + " inventory_document(id,tenant_id,code,document_type,warehouse_id,project_id,original_document_id,business_date,source_reference,recipient,purpose,status,creator_id,total_amount)"
          + " VALUES(#{id},#{tenant},#{code},#{c.documentType},#{c.warehouseId},#{project},#{original},#{c.businessDate},#{c.sourceReference},#{c.recipient},#{c.purpose},'DRAFT',#{creator},#{amount})")
  void insertDocument(Map<String, Object> values);

  @Update(
      "UPDATE inventory_document SET"
          + " project_id=#{project},original_document_id=#{original},business_date=#{c.businessDate},source_reference=#{c.sourceReference},recipient=#{c.recipient},purpose=#{c.purpose},total_amount=#{amount},revision=revision+1,updated_at=now()"
          + " WHERE tenant_id=#{tenant} AND id=#{id} AND revision=#{c.expectedRevision}")
  int updateDocument(Map<String, Object> values);

  @Insert(
      "INSERT INTO"
          + " inventory_document_line(id,tenant_id,document_id,material_id,batch,quantity,unit_price,amount,source_line_id)"
          + " VALUES(#{id},#{tenant},#{document},#{material},#{batch},#{quantity},#{price},#{amount},#{source})")
  void insertLine(Map<String, Object> values);

  @Delete("DELETE FROM inventory_document_line WHERE document_id=#{id}")
  void clearLines(String id);

  @Update(
      "UPDATE inventory_document SET"
          + " status=#{status},submitted_by=#{submitted},reviewer_id=#{reviewer},review_note=#{note},posted_by=#{poster},total_amount=#{amount},posted_at=CASE"
          + " WHEN #{status}='POSTED' THEN now() ELSE posted_at"
          + " END,revision=revision+1,updated_at=now() WHERE id=#{id} AND tenant_id=#{tenant} AND"
          + " revision=#{revision}")
  int transition(Map<String, Object> values);

  @Insert(
      "INSERT INTO inventory_balance(id,tenant_id,warehouse_id,material_id,batch)"
          + " VALUES(#{id},#{tenant},#{warehouse},#{material},#{batch}) ON"
          + " CONFLICT(warehouse_id,material_id,batch) DO NOTHING")
  void reserveBalance(
      @Param("id") String id,
      @Param("tenant") String tenant,
      @Param("warehouse") String wh,
      @Param("material") String material,
      @Param("batch") String batch);

  @Select(
      "SELECT id,quantity,reserved,amount,revision FROM inventory_balance WHERE"
          + " warehouse_id=#{warehouse} AND material_id=#{material} AND batch=#{batch} FOR UPDATE")
  Balance balance(
      @Param("warehouse") String wh,
      @Param("material") String material,
      @Param("batch") String batch);

  @Update(
      "UPDATE inventory_balance SET"
          + " quantity=#{quantity},reserved=#{reserved},amount=#{amount},revision=revision+1 WHERE"
          + " id=#{id} AND revision=#{revision}")
  int updateBalance(
      @Param("id") String id,
      @Param("revision") long rev,
      @Param("quantity") BigDecimal qty,
      @Param("reserved") BigDecimal reserved,
      @Param("amount") BigDecimal amount);

  @Update(
      "UPDATE inventory_document_line SET"
          + " returned_quantity=#{returned},return_reserved_quantity=#{reserved},returned_amount=#{amount}"
          + " WHERE id=#{id}")
  void returnProgress(
      @Param("id") String id,
      @Param("returned") BigDecimal returned,
      @Param("reserved") BigDecimal reserved,
      @Param("amount") BigDecimal amount);

  @Update("UPDATE inventory_document_line SET amount=#{amount},unit_price=#{price} WHERE id=#{id}")
  void priceLine(
      @Param("id") String id, @Param("amount") BigDecimal amount, @Param("price") BigDecimal price);

  @Insert(
      "INSERT INTO"
          + " inventory_movement(id,tenant_id,document_id,line_id,balance_id,quantity_delta,amount_delta,quantity_after,amount_after,operator_id)"
          + " VALUES(#{id},#{tenant},#{document},#{line},#{balance},#{quantity},#{amount},#{afterQuantity},#{afterAmount},#{operator})")
  void movement(Map<String, Object> values);

  @Insert(
      "INSERT INTO"
          + " project_material_cost(id,tenant_id,project_id,movement_id,document_id,amount,business_date)"
          + " VALUES(#{id},#{tenant},#{project},#{movement},#{document},#{amount},#{date})")
  void cost(Map<String, Object> values);

  @Update("UPDATE inventory_warehouse SET last_posting_date=#{date} WHERE id=#{id}")
  void postedDate(@Param("id") String id, @Param("date") LocalDate date);

  @Select(
      "SELECT coalesce(sum(amount),0)::numeric(30,2)::text FROM project_material_cost WHERE"
          + " tenant_id=#{tenant} AND project_id=#{project}")
  String projectCost(@Param("tenant") String tenant, @Param("project") String project);
}
