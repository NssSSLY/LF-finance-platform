"""Append the frontend interaction requirements to V1.3, preserving the original."""
from pathlib import Path
from datetime import date
from docx import Document
from docx.shared import Pt
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
import hashlib, json

root=Path(__file__).resolve().parents[1]
docs=root/'docs'
source=docs/'公司财务业务一体化系统_开发与前端页面流程完整规范_V1.3.docx'
target=docs/'公司财务业务一体化系统_开发与前端页面流程完整规范_V1.4.docx'
content='''# 45 前端查询交互与个人表头配置

本章在V1.3的95个业务页面基础上，补充查询区布局、列表分页、个人工作台与表头配置规则。该规则适用于全部业务列表；可编辑单据明细保持在表单中维护。2026年11月4日的前端版本使用浏览器本地数据及个人设置，以下服务端接口、数据表和跨设备恢复要求供后端开发实施。

## 45.1 查询区与侧栏适配

查询条件采用受控宽度，普通输入及选择框默认180px，日期区间默认280px，保持日期文本和清空入口完整可见。小屏按实际可用宽度收缩，禁止撑宽整个页面。长选项在输入框内省略，通过下拉列表查看完整内容。

按钮优先同排展示，业务操作在前，查询、重置在最右侧，顺序固定为业务操作、查询、重置。全部内容无法同排时，查询和重置保留在查询条件所在行的右侧，业务按钮另起一行靠右排列；单行仍容不下的业务按钮继续换行。手机端允许查询按钮独立换行，但仍保持查询、重置的顺序及右对齐。

左侧菜单展开和折叠只改变主区可用宽度，不按比例拉长查询框或已配置的表格列。允许自然换行和表格内部横向滚动；禁止内容溢出、控件覆盖和大幅拉伸。面包屑及页面标签承担位置提示，列表顶部不再重复展示页面大标题和需求说明。

## 45.2 分页滚动与个人工作台

所有业务列表默认每页10条，可选20、50、100条。查询条件、排序或每页条数变更时回到第一页；金额合计及记录总数针对完整查询结果计算。正式后端必须先筛选、排序，再分页，禁止只对当前页重新排列后冒充全量排序。

桌面端固定导航、页签、主列表表头和分页区，表格内容独立滚动。短屏或查询项较多时，主内容区补充滚动，分页区按实际高度保留空间。弹窗固定标题和底部按钮，仅中间表单滚动；抽屉详情采用相同原则。只读详情表随所在表单滚动，避免额外嵌套纵向滚动区；长可编辑明细可保留独立滚动。

个人工作台保留待我处理、我发起的报销、本人待支付、本人已完成四个统计卡片。下方分为待办提醒、常用功能、我发起的和最近访问模块。待办按事项跳转原业务单；不将不同单据强制拼成同一业务表。常用功能优先取当前账号点击频率最高的6个有权限菜单，最近访问显示5个入口；无历史记录时提供初始常用菜单。待办和发起记录支持分页。普通员工不因工作台获得管理看板或其他数据权限。

## 45.3 表头交互与排序

支持排序的文本、编号、状态、日期、数量、金额等字段在表头显示升降序三角。点击按升序、降序、取消排序循环，当前顺序应有明确标识。金额按十进制真实值比较，禁止将格式化字符串按字符大小排序或因JavaScript浮点数丢失分币精度；空值统一置后，相同值按稳定业务主键补充排序。

表头列分隔线可拖动调整宽度。普通数据列宽范围80至800px；列宽即时应用并自动保存。列宽以像素记录，切换侧栏或窗口宽度时保持，容器不足时横向滚动，不强行压缩用户设置。

分页栏旁提供表头设置入口，支持字段显隐、列宽编辑、拖动或上下移动列顺序、左侧固定、右侧固定和取消固定。固定列按左右分组放置，并保持组内顺序。选择列和操作列为系统列，必须可见，分别位于两侧并锁定位置；至少保留一个普通数据列。可见列不改变原始数据内容、导出业务范围或数据权限。

设置窗口中的更改在点击保存设置后生效；取消不写入。恢复默认重置列顺序、列宽、显隐、固定位置和默认排序，点击保存后持久化。拖动列宽和点击表头排序分别即时保存。存储失败须显示失败，不能提示已经保存。排序字段被隐藏或删除后，清除该排序。

## 45.4 账号范围与表格标识

个性化设置按租户、当前登录账号及稳定tableKey隔离。同页多个列表、业务页的子类型和详情表应使用不同tableKey。禁止以显示名称、页签标题、临时DOM编号或当前URL查询参数作为表格标识。每列使用稳定columnKey，改名或调整代码中的展示顺序不应改变该标识。

前端当前标识示例为UI-015.projects.list、UI-031.expenses.list、UI-034.ledger.receivable及UI-034.ledger.payable。专用页面列在源码中显式声明col.01等稳定键；通用页面使用其已定版字段键field-0等。接入正式业务字段时建立显式映射，保持既有键或提供迁移，不得因为修改展示文字而生成新键。

当前原型将个人设置保存在lingfei-personal-table-layouts-v1，按账号和表格分开。生产环境以服务端为准，浏览器只可缓存当前会话账号的已授权设置；同一账号在其他设备登录时恢复相同配置。退出账号须清理内存中的个人偏好引用，不能将前一账号设置显示给后一账号。

## 45.5 元数据与接口约定

| 接口 | 行为 |
| --- | --- |
| GET /api/ui/tables/{tableKey} | 返回当前账号获准字段及默认布局，包含schemaVersion、columnKey、标题、数据类型、默认宽度、排序许可和固定限制 |
| GET /api/me/table-preferences/{tableKey} | 读取当前账号的个人布局，返回revision、schemaVersion、columns及sort；无个人设置时返回默认布局 |
| PUT /api/me/table-preferences/{tableKey} | 校验并保存个人布局，携带expectedRevision以处理并发修改，响应返回归一化布局和新revision |
| DELETE /api/me/table-preferences/{tableKey} | 删除当前账号的该表格配置并恢复默认，不影响其他表格或账号 |

保存请求包括schemaVersion、expectedRevision、columns和sort。columns按期望顺序排列，每项为columnKey、widthPx、visible及fixed，fixed只允许none、left、right。sort为空或包含columnKey和direction，direction只允许asc、desc。正式接口与当前浏览器布局对象之间由前端适配，不能直接将本地存储内容当成可信服务端参数。

保存请求示例（列项节选）：{"schemaVersion": 1, "expectedRevision": 0, "columns": [{"columnKey": "col.04", "widthPx": 150, "visible": true, "fixed": "left"}], "sort": {"columnKey": "col.04", "direction": "desc"}}。正式请求应包含该表格全部已授权列，包括未显示的列。

后端从会话获取tenant_id和user_id，禁止由请求体指定其他账号。每次读写都校验tableKey及字段权限，限制列数量、重复键、宽度、固定位置、系统列和可见数据列。未知字段拒绝写入并提示刷新元数据；无权限字段不返回，个人布局不得扩大数据查询或下载权限。

revision不一致时返回409并附最新版本，前端提示重新加载设置后再保存，不能静默覆盖另一设备的修改。非法布局返回明确字段错误；失败时保留未提交草稿。新增字段采用默认配置，已删除字段在读取时剔除；只有明确不兼容的schemaVersion才重建布局，不能无条件清空全部个人设置。

## 45.6 存储与业务列表对接

建议建立user_table_preferences，包含tenant_id、user_id、table_key、schema_version、layout_json、revision、created_at及updated_at，并对tenant_id、user_id、table_key设置唯一约束。PostgreSQL中layout_json可用JSONB。保存采用数据库事务和revision条件更新，禁止读出后无条件覆盖。

业务列表接口统一接收page、pageSize、sortField及sortOrder，返回items、total、page和pageSize。page至少为1，pageSize只允许10、20、50、100。sortField应由columnKey映射为服务端白名单字段，sortOrder只允许asc或desc，禁止拼接任意客户端字段进入ORDER BY。表头布局接口与业务数据查询接口分离，隐藏列不能绕过敏感字段权限。

正式登录后先加载授权元数据及个人布局，再提交首次业务查询。保存排序应同时更新个人偏好和业务查询参数；恢复默认应重新查询第一页。数据库已有个人配置时不能被浏览器旧缓存覆盖；仅在服务端无配置且经过同等校验时迁入该账号现有本地设置，并通过版本或迁移标记保证幂等。

## 45.7 验收要求

在1280、1440、1920px窗口及侧栏展开、折叠状态下，确认查询和重置顺序固定且靠右，其他操作在其前方或另起一行靠右；普通控件和日期控件不随剩余空间大幅拉伸。390px手机端不得产生整个页面的横向溢出。

使用超过100条的记录验证四档分页，以及全量排序后跨页查看、金额精度、空值置后和同值稳定性。拖动列宽、调整列顺序、显隐和固定后刷新页面，设置必须恢复；取消不写入，恢复默认可保存。切换账号或其他表格不得串用配置，固定系统列不得隐藏，至少一个普通数据列可见。

后端联调须补测跨设备恢复、租户及账号越权、字段权限收回、元数据新增删除、并发409冲突、网络或存储失败、默认布局恢复和本地缓存迁移。浏览器本地原型通过不代表这些服务端能力已完成。
'''

doc=Document(source)
source_hash=hashlib.sha256(source.read_bytes()).hexdigest()
for p in doc.paragraphs[:24]:
    if '规范 · V1.3' in p.text:
        for run in p.runs: run.text=run.text.replace('V1.3','V1.4')
    elif p.text.startswith('V1.3更新：'):
        p.text='V1.4更新：补充查询区布局、统一分页与滚动、个人工作台及账号级表头设置；新增第45章。V1.3技术栈、钉钉开发细则及原95页业务定义保留。'
    elif p.text.startswith('编制日期：'):
        p.text='编制日期：2026年11月4日'
    elif '0–44章' in p.text or '0—44章' in p.text:
        p.text=p.text.replace('44章','45章')
for table in doc.tables:
    for row in table.rows:
        for cell in row.cells:
            if 'V1.3变更记录见44.8' in cell.text.replace(' ', ''):
                cell.text='45. 前端查询交互与个人表头配置'
                for p in cell.paragraphs:
                    for run in p.runs:run.font.size=Pt(9)
doc.add_page_break()
lines=content.strip().splitlines()
i=0
while i<len(lines):
    line=lines[i].strip()
    if not line:i+=1;continue
    if line.startswith('|'):
        rows=[]
        while i<len(lines) and lines[i].strip().startswith('|'):
            row=[c.strip() for c in lines[i].strip().strip('|').split('|')]
            if not all(set(c)<=set('- :') for c in row):rows.append(row)
            i+=1
        table=doc.add_table(rows=len(rows),cols=len(rows[0]))
        table.style='Table Grid'
        for r,row in enumerate(rows):
            for c,value in enumerate(row):
                cell=table.cell(r,c);cell.text=value
                for p in cell.paragraphs:
                    p.paragraph_format.space_after=Pt(5)
                    for run in p.runs:run.font.size=Pt(10);run.bold=r==0
        header=OxmlElement('w:tblHeader');table.rows[0]._tr.get_or_add_trPr().append(header)
        continue
    if line.startswith('## '):doc.add_heading(line[3:],level=2)
    elif line.startswith('# '):doc.add_heading(line[2:],level=1)
    else:
        p=doc.add_paragraph(line)
        p.paragraph_format.space_after=Pt(7)
        for run in p.runs:
            run.font.size=Pt(10.5)
            run.font.name='Microsoft YaHei'
            run._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'),'微软雅黑')
    i+=1
doc.core_properties.title='公司财务业务一体化系统开发与前端页面流程完整规范 V1.4'
doc.save(target)
md=docs/'公司财务业务一体化系统_V1.4_前端查询与个人表头规范.md'
md.write_text(content,encoding='utf-8')
assert hashlib.sha256(source.read_bytes()).hexdigest()==source_hash
check=Document(target)
assert len(check.tables)==len(Document(source).tables)+1
assert all(h in '\n'.join(p.text for p in check.paragraphs) for h in ['45.1 查询区与侧栏适配','45.7 验收要求'])
(docs/'v14-document-validation.json').write_text(json.dumps({'source':source.name,'source_sha256':source_hash,'output':target.name,'paragraphs':len(check.paragraphs),'tables':len(check.tables),'original_preserved':True,'added_chapter':45,'visual_render_verified':False},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(target)
