CREATE TABLE inventory_material (
 id varchar(64) PRIMARY KEY, tenant_id varchar(64) NOT NULL REFERENCES tenant(id),
 code varchar(80) NOT NULL, name varchar(160) NOT NULL, category varchar(100) NOT NULL,
 unit varchar(20) NOT NULL, kind varchar(20) NOT NULL CHECK(kind IN('CONSUMABLE','EQUIPMENT')),
 enabled boolean NOT NULL DEFAULT true, revision bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,code)
);
CREATE TABLE inventory_warehouse (
 id varchar(64) PRIMARY KEY, tenant_id varchar(64) NOT NULL REFERENCES tenant(id),
 legal_entity_id varchar(64) NOT NULL, code varchar(80) NOT NULL, name varchar(160) NOT NULL,
 warehouse_type varchar(20) NOT NULL CHECK(warehouse_type IN('COMPANY','PROJECT')),
 project_id varchar(64), manager_id varchar(64) NOT NULL,
 enabled boolean NOT NULL DEFAULT true, frozen boolean NOT NULL DEFAULT false,
 last_posting_date date, revision bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((warehouse_type='COMPANY' AND project_id IS NULL) OR (warehouse_type='PROJECT' AND project_id IS NOT NULL)),
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,code),
 FOREIGN KEY(tenant_id,legal_entity_id) REFERENCES legal_entity(tenant_id,id),
 FOREIGN KEY(tenant_id,project_id) REFERENCES project(tenant_id,id),
 FOREIGN KEY(tenant_id,manager_id) REFERENCES app_user(tenant_id,id)
);
CREATE TABLE inventory_warehouse_user (
 tenant_id varchar(64) NOT NULL, warehouse_id varchar(64) NOT NULL, user_id varchar(64) NOT NULL,
 PRIMARY KEY(warehouse_id,user_id),
 FOREIGN KEY(tenant_id,warehouse_id) REFERENCES inventory_warehouse(tenant_id,id),
 FOREIGN KEY(tenant_id,user_id) REFERENCES app_user(tenant_id,id)
);
CREATE TABLE inventory_document (
 id varchar(64) PRIMARY KEY, tenant_id varchar(64) NOT NULL REFERENCES tenant(id),
 code varchar(80) NOT NULL, document_type varchar(20) NOT NULL CHECK(document_type IN('PURCHASE_IN','CONSUME_OUT','RETURN_IN')),
 warehouse_id varchar(64) NOT NULL, project_id varchar(64), original_document_id varchar(64),
 business_date date NOT NULL, source_reference varchar(160) NOT NULL DEFAULT '', recipient varchar(100) NOT NULL DEFAULT '',
 purpose varchar(1000) NOT NULL, status varchar(20) NOT NULL CHECK(status IN('DRAFT','PENDING','RETURNED','APPROVED','POSTED','CANCELLED')),
 creator_id varchar(64) NOT NULL, submitted_by varchar(64), reviewer_id varchar(64), posted_by varchar(64), review_note varchar(1000) NOT NULL DEFAULT '',
 total_amount numeric(30,2) NOT NULL DEFAULT 0 CHECK(total_amount>=0), revision bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), posted_at timestamptz,
 UNIQUE(tenant_id,id), UNIQUE(tenant_id,code),
 FOREIGN KEY(tenant_id,warehouse_id) REFERENCES inventory_warehouse(tenant_id,id),
 FOREIGN KEY(tenant_id,project_id) REFERENCES project(tenant_id,id),
 FOREIGN KEY(tenant_id,original_document_id) REFERENCES inventory_document(tenant_id,id),
 FOREIGN KEY(tenant_id,creator_id) REFERENCES app_user(tenant_id,id),
 CHECK(document_type<>'CONSUME_OUT' OR project_id IS NOT NULL),
 CHECK((document_type='RETURN_IN')=(original_document_id IS NOT NULL))
);
CREATE UNIQUE INDEX inventory_purchase_source_unique ON inventory_document(tenant_id,warehouse_id,source_reference)
 WHERE document_type='PURCHASE_IN' AND status<>'CANCELLED';
CREATE INDEX inventory_document_scope_idx ON inventory_document(tenant_id,warehouse_id,status,business_date);
CREATE TABLE inventory_document_line (
 id varchar(64) PRIMARY KEY, tenant_id varchar(64) NOT NULL, document_id varchar(64) NOT NULL,
 material_id varchar(64) NOT NULL, batch varchar(80) NOT NULL,
 quantity numeric(24,4) NOT NULL CHECK(quantity>0), unit_price numeric(24,6) NOT NULL CHECK(unit_price>=0),
 amount numeric(30,2) NOT NULL CHECK(amount>=0), source_line_id varchar(64),
 returned_quantity numeric(24,4) NOT NULL DEFAULT 0 CHECK(returned_quantity>=0),
 return_reserved_quantity numeric(24,4) NOT NULL DEFAULT 0 CHECK(return_reserved_quantity>=0),
 returned_amount numeric(30,2) NOT NULL DEFAULT 0 CHECK(returned_amount>=0),
 CHECK(returned_quantity+return_reserved_quantity<=quantity), CHECK(returned_amount<=amount),
 UNIQUE(tenant_id,id), UNIQUE(document_id,material_id,batch),
 FOREIGN KEY(tenant_id,document_id) REFERENCES inventory_document(tenant_id,id),
 FOREIGN KEY(tenant_id,material_id) REFERENCES inventory_material(tenant_id,id),
 FOREIGN KEY(tenant_id,source_line_id) REFERENCES inventory_document_line(tenant_id,id)
);
CREATE TABLE inventory_balance (
 id varchar(64) PRIMARY KEY, tenant_id varchar(64) NOT NULL, warehouse_id varchar(64) NOT NULL,
 material_id varchar(64) NOT NULL, batch varchar(80) NOT NULL,
 quantity numeric(24,4) NOT NULL DEFAULT 0 CHECK(quantity>=0), reserved numeric(24,4) NOT NULL DEFAULT 0 CHECK(reserved>=0 AND reserved<=quantity),
 amount numeric(30,2) NOT NULL DEFAULT 0 CHECK(amount>=0), revision bigint NOT NULL DEFAULT 1,
 CHECK(quantity<>0 OR amount=0), UNIQUE(warehouse_id,material_id,batch), UNIQUE(tenant_id,id),
 FOREIGN KEY(tenant_id,warehouse_id) REFERENCES inventory_warehouse(tenant_id,id),
 FOREIGN KEY(tenant_id,material_id) REFERENCES inventory_material(tenant_id,id)
);
CREATE TABLE inventory_movement (
 id varchar(64) PRIMARY KEY, tenant_id varchar(64) NOT NULL, document_id varchar(64) NOT NULL,
 line_id varchar(64) NOT NULL UNIQUE, balance_id varchar(64) NOT NULL,
 quantity_delta numeric(24,4) NOT NULL CHECK(quantity_delta<>0), amount_delta numeric(30,2) NOT NULL,
 quantity_after numeric(24,4) NOT NULL CHECK(quantity_after>=0), amount_after numeric(30,2) NOT NULL CHECK(amount_after>=0),
 operator_id varchar(64) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,document_id) REFERENCES inventory_document(tenant_id,id),
 FOREIGN KEY(tenant_id,line_id) REFERENCES inventory_document_line(tenant_id,id),
 FOREIGN KEY(tenant_id,balance_id) REFERENCES inventory_balance(tenant_id,id),
 FOREIGN KEY(tenant_id,operator_id) REFERENCES app_user(tenant_id,id)
);
CREATE TABLE project_material_cost (
 id varchar(64) PRIMARY KEY, tenant_id varchar(64) NOT NULL, project_id varchar(64) NOT NULL,
 movement_id varchar(64) NOT NULL UNIQUE REFERENCES inventory_movement(id), document_id varchar(64) NOT NULL,
 amount numeric(30,2) NOT NULL, business_date date NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,project_id) REFERENCES project(tenant_id,id),
 FOREIGN KEY(tenant_id,document_id) REFERENCES inventory_document(tenant_id,id)
);
CREATE INDEX project_material_cost_scope_idx ON project_material_cost(tenant_id,project_id,business_date);

-- Existing local bootstrap accounts gain only the permissions for this released module.
INSERT INTO user_permission(user_id,permission)
 SELECT u.id,p.permission FROM app_user u CROSS JOIN (VALUES('inventory.read'),('inventory.write')) p(permission)
 WHERE u.tenant_id='lingfei' AND u.id IN('u-platform','u-member') ON CONFLICT DO NOTHING;
INSERT INTO user_permission(user_id,permission)
 SELECT u.id,p.permission FROM app_user u CROSS JOIN (VALUES('inventory.read'),('inventory.approve'),('inventory.all')) p(permission)
 WHERE u.tenant_id='lingfei' AND u.id IN('u-platform','u-reviewer') ON CONFLICT DO NOTHING;
INSERT INTO user_permission(user_id,permission)
 SELECT u.id,p.permission FROM app_user u CROSS JOIN (VALUES('inventory.manage'),('inventory.post')) p(permission)
 WHERE u.tenant_id='lingfei' AND u.id='u-platform' ON CONFLICT DO NOTHING;
