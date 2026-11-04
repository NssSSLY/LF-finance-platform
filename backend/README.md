# 领飞财务协同后端

当前已实现登录、权限与法人/项目数据范围、项目立项及审批、个人工作台、个人表头配置，以及仓储9个页面的采购入库、实际耗用、原单退料、库存与项目物料成本。钉钉排到其他业务模块之后。仓储接口和限制见 `docs/仓储出入库_实现与接口说明.md`，最新验证见 `docs/inventory-verification.json`。

## 本机启动

在项目根目录依次双击 `启动后端.cmd`、`启动联调前端.cmd`，访问 http://127.0.0.1:5174 。原有 `启动前端.cmd` 仍在 5173 提供全部95页本地预览。

首次准备运行环境可执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\prepare-backend-tools.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backend.ps1
```

运行工具位于项目 `.tools`；数据库位于 `.runtime/pgdata`；随机密码保存在 `.runtime/backend-secrets.json`，登录密码取 `bootstrapPassword`。不要删除或提交该文件，已有数据库缺少凭据时脚本会停止，而不会重置数据库。三个本机账号：

| 账号 | 用途 | 数据与操作范围 |
|---|---|---|
| admin | 本机管理员 | 两个法人、全部项目，建立/编辑/审核；不能审核本人创建或送审的项目 |
| reviewer | 独立复核员 | 两个法人、全部项目，项目/仓储查询与独立审核，无库存过账权限 |
| member | 经办人 | 科技公司、本人创建或参与的项目，建立/编辑本人草稿、获授权仓库出入库申请；无审核和库存过账权限 |

这些账号仅在 `local`/`test` 初始化时建立，三个账号使用本机随机初始密码。默认 `BOOTSTRAP_ENABLED=false`，非本机环境不会自动建立三个演示账号。非本机环境显式启用初始化时仅创建 admin；目前尚未实现用户/密码管理界面。

关闭后端窗口或按 Ctrl+C 可停止后端。PostgreSQL 是项目独立实例（127.0.0.1:55432），不改动系统数据库服务。为兼容 Windows 中文目录，本机脚本建立经过目标校验的临时目录联接，实际文件仍位于此项目内。

## 技术与结构

- Java 21、Spring Boot 4.1.2、Spring Security、MyBatis 4.1.0、PostgreSQL 18.6、Flyway。
- `identity`：账号加载、会话、权限与数据范围；`project`：项目查询与状态流转；`preferences`：表格定义和账号偏好；`common`：错误与事务审计。
- SQL 放在 Mapper 与版本化数据库迁移中。项目金额使用 `BigDecimal` / `numeric(20,2)`；接口金额为字符串，避免浏览器大金额精度损失。
- 身份、租户、法人和权限均由服务端会话及数据库获得；请求体不接受 `userId`、`tenantId` 等身份替代字段。
- Session Cookie 使用 HttpOnly、SameSite=Lax，默认 Secure。仅本机启动脚本关闭 Secure 以支持本地 HTTP；写请求保留 CSRF 校验。部署应使用 HTTPS 与同域反向代理。
- 项目写入、成员、状态与审计在同一数据库事务中提交；更新必须携带 `expectedRevision`，并发冲突返回409。

版本兼容依据：[Spring Boot](https://docs.spring.io/spring-boot/system-requirements.html)、[MyBatis Spring Boot Starter](https://mybatis.org/spring-boot-starter/mybatis-spring-boot-autoconfigure/)。运行工具来自 [Eclipse Adoptium](https://adoptium.net/)、[Apache Maven](https://maven.apache.org/)、[PostgreSQL Windows 二进制下载](https://www.enterprisedb.com/download-postgresql-binaries)。JDK/Maven 下载脚本核对官方校验和；PostgreSQL 从 EDB 官方 HTTPS 地址下载。

## 验证

使用独立的 `lingfei_test` 数据库，测试脚本会核验服务端 test 标识及数据库名后才写入。不会写入本机开发库 `lingfei`。

```powershell
# 终端1：独立测试后端
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backend.ps1 -Action TestServer -Port 18080
# 终端2：实际HTTP接口检查（包含测试库夹具）
node .\scripts\test-backend.mjs
# 终端3：浏览器联调测试服务
cd .\web-admin
$env:VITE_BACKEND_ENABLED='true'
$env:VITE_BACKEND_PROXY_TARGET='http://127.0.0.1:18080'
npm run dev -- --port 5175
# 终端4：浏览器测试
cd .\web-admin
npx playwright test -c playwright.backend.config.ts
```

接口检查覆盖权限隔离、CSRF、金额精度、幂等、独立审核、事务回滚、数据库分页排序和表头配置并发。结果写入 `.runtime/backend-test-result.json`。当前 Maven 执行编译及打包，接口验证使用上述 Node HTTP 测试，并非 JUnit 测试。测试与开发实例可以同时运行；修改代码后请停止对应 Java 实例再重新构建，不要在运行中替换其 JAR。

完整接口与后续范围见 `docs/后端开发进度与接口说明.md`。

本批验证结果已记录在 `docs/backend-verification.json`：113项真实HTTP接口检查、49项前端单元测试、25项原预览浏览器检查（含95页遍历）、4项后端联调浏览器检查均通过；项目和表头配置已验证在服务重启后保留。重启验证可在接口检查后执行 `node scripts/test-backend.mjs --checkpoint`，停止并重启测试服务，再执行 `node scripts/test-backend.mjs --verify-persistence`。这些结果只覆盖本机首批功能，不代表其余财务模块或生产验收完成。

## 仓储验证与迁移

`node scripts/test-inventory.mjs` 在专用测试库验证213项检查，`--checkpoint` / `--verify-persistence` 核对重启后的库存、流水、成本及表头。仓储新增Flyway V2，开发库升级前备份 `.runtime/before-inventory-v2.dump`，并校验原项目、账号、表头数据指纹不变。前端联调现开放11页；测试夹具没有导入开发库。

重复启动会检测并复用当前端口的运行实例；如需重新编译，先关闭运行中的后端窗口。启动脚本会检查JAR占用，避免Windows下覆盖正在使用的程序包。
