"""Export specification fields without editing Word; use the current business menu routes."""
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import hashlib
import json
import re

root = Path(__file__).resolve().parents[1]
name = '公司财务业务一体化系统_开发与前端页面流程完整规范_V1.3.docx'
source = next((p for p in [root / 'docs' / name, root.parent / name] if p.is_file()), None)
if source is None:
    raise FileNotFoundError(name)
ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
with ZipFile(source) as archive:
    document = ET.fromstring(archive.read('word/document.xml'))
body = list(document.find('w:body', ns))
def text(element):
    return ''.join(t.text or '' for t in element.findall('.//w:t', ns)).strip()

routes = {
    'UI-001': '/boards/overview', 'UI-002': '/', 'UI-006': '/access',
    'UI-009': '/integrations/dingtalk', 'UI-015': '/projects',
    'UI-020': '/boards/projects', 'UI-031': '/expenses', 'UI-034': '/ledger',
    'UI-043': '/treasury', 'UI-059': '/reports', 'UI-073': '/inventory',
    'UI-094': '/settings',
}
related = {'UI-005': '/integrations/dingtalk', 'UI-016': '/projects',
           'UI-018': '/projects', 'UI-032': '/expenses', 'UI-036': '/ledger',
           'UI-038': '/ledger', 'UI-045': '/treasury', 'UI-077': '/inventory',
           'UI-078': '/inventory', 'UI-085': '/inventory', 'UI-086': '/inventory',
           'UI-087': '/inventory', 'UI-089': '/inventory', 'UI-095': '/settings'}
menu_path = root / 'docs' / 'business-menu.json'
business_pages = {p['id']: p for p in json.loads(menu_path.read_text(encoding='utf-8'))['pages']} if menu_path.is_file() else {}

def split_fields(value, slash=False):
    # Only split outside parentheses: annotations and enum lists must stay together.
    result, token, depth = [], '', 0
    for char in value:
        if char in '（(': depth += 1
        if char in '）)': depth = max(0, depth - 1)
        if depth == 0 and char in ('、，,；;' + ('/' if slash else '')):
            if token.strip(' 。.'): result.append(token.strip(' 。.'))
            token = ''
        else: token += char
    if token.strip(' 。.'): result.append(token.strip(' 。.'))
    return list(dict.fromkeys(result))

def form_fields(value):
    fields = []
    for section in re.split('[；;]', value):
        group, content = ('', section)
        if '：' in section: group, content = section.split('：', 1)
        for label in split_fields(content, slash=True):
            fields.append({'label': label, 'group': group.strip(), 'required': None})
    return fields

def actions(value):
    result, group = [], ''
    for section in re.split('[；;]', value):
        if '：' in section: group, section = section.split('：', 1)
        else: group = ''
        for item in split_fields(section):
            # Keep contextual labels (e.g. project/contract drill-down) together.
            if '/' in item and re.match(r'^(审核|通过|驳回|补件|导入|导出|恢复|重试|停用|启用|撤回|冲回)', item):
                labels = item.split('/')
            else: labels = [item]
            for label in labels:
                if label not in ('无', '只读'): result.append({'label': label, 'group': group.strip()})
    return result

pages, group = {}, '工作台与总览'
for index, element in enumerate(body):
    if not element.tag.endswith('}p'): continue
    value = text(element)
    section = re.match(r'^23\.\d+\s+(.+?)(?:（\d+页）)?$', value)
    if section: group = re.sub(r'（\d+页）$', '', section.group(1)).strip()
    match = re.match(r'^(UI-\d{3})\s+(.+)$', value)
    if not match or match.group(1) in pages: continue
    attributes = {}
    for following in body[index + 1:index + 20]:
        if following.tag.endswith('}p') and re.match(r'^UI-\d{3}', text(following)): break
        if following.tag.endswith('}tbl'):
            for row in following.findall('w:tr', ns):
                cells = [text(c) for c in row.findall('w:tc', ns)]
                if len(cells) >= 2: attributes[cells[0]] = cells[1]
            break
        if following.tag.endswith('}p'):
            line = re.sub(r'^[•·\s]+', '', text(following))
            aliases = {'查询与筛选字段': '查询筛选字段', '列表展示及指标': '列表/汇总展示字段',
                       '新建/编辑/详情字段': '新建/详情表单字段', '操作按钮': '可见操作按钮',
                       '状态校验和禁用规则': '业务校验/按钮限制', '页面联动与跳转': '关联页面/跳转',
                       '建议 API（研发定版前缀）': '建议服务端API', '关键验收点': '验收点'}
            if '：' in line:
                label, content = line.split('：', 1)
                if label in aliases: attributes[aliases[label]] = content.rstrip('。')
                if label == '界面形态与使用角色':
                    attributes['界面形态'] = content.split('；')[0]
                    attributes['使用角色'] = content.split('；')[-1].rstrip('。')
    page_id, title = match.groups()
    assert '查询筛选字段' in attributes, f'Missing definition table: {page_id}'
    filters = attributes.get('查询筛选字段', '')
    columns = attributes.get('列表/汇总展示字段', '')
    form = attributes.get('新建/详情表单字段', '')
    operations = attributes.get('可见操作按钮', '')
    # The warehouse/project/dictionary extension uses chapter 32 prose, rather than chapter 23 tables.
    num = int(page_id[3:])
    module = group if num < 65 else ('仓库与物料档案' if num <= 69 else '收货与库存' if num <= 74 else '项目领用与调拨' if num <= 84 else '盘点与仓储核算' if num <= 92 else '项目与字典配置')
    pages[page_id] = {
        'id': page_id, 'title': re.sub(r'（P[01]）$', '', title),
        'priority': 'P1' if 'P1' in title else 'P0', 'module': module,
        'roles': attributes.get('使用角色', ''), 'purpose': attributes.get('页面目标', ''),
        'filtersText': filters, 'columnsText': columns, 'formText': form,
        'actionsText': operations, 'rules': attributes.get('业务校验/按钮限制', ''),
        'links': attributes.get('关联页面/跳转', ''),
        'api': attributes.get('建议服务端API', ''),
        'acceptance': attributes.get('验收点', ''),
        'layout': attributes.get('界面形态', '列表 + 筛选 + 新建/详情表单'),
        'filters': split_fields(filters), 'columns': split_fields(columns),
        'form': form_fields(form), 'actions': actions(operations),
        'businessRoute': business_pages.get(page_id, {}).get('path') or routes.get(page_id) or related.get(page_id),
        'implementation': '本地业务交互' if page_id in routes else '本地列表与单据交互' if page_id in business_pages else '待配置业务菜单',
        # Legacy URLs remain redirects for previously saved bookmarks.
        'reviewRoute': '/requirements/' + page_id,
    }
assert len(pages) == 95, f'Expected 95 unique pages, got {len(pages)}'
items = sorted(pages.values(), key=lambda p: p['id'])
payload = {'source': source.name, 'source_sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
           'version': 'V1.3', 'pages': items}
target = root / 'web-admin' / 'src' / 'data' / 'page-specifications.json'
target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
catalogue = {**payload, 'pages': [{**{k: p[k] for k in ['id', 'title', 'module', 'priority', 'businessRoute', 'implementation']}, 'title': business_pages.get(p['id'], {}).get('title', p['title']), 'menus': [n['title'] for n in business_pages.get(p['id'], {}).get('parents', [])]} for p in items]}
(root / 'docs' / 'page-catalog.json').write_text(json.dumps(catalogue, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
summary = ['# 全功能页面清单', '', '95个业务页面已纳入系统分级菜单。最新菜单层级见 [系统菜单与业务页面](系统菜单与业务页面.md)，系统入口为 `/`。此文件保留原路径供旧链接使用。', '', '| 编号 | 页面 | 地址 | 当前范围 |', '| --- | --- | --- | --- |']
summary += [f"| {p['id']} | {business_pages.get(p['id'], {}).get('title', p['title'])} | {p['businessRoute']} | {p['implementation']} |" for p in items]
(root / 'docs' / '全功能页面确认清单.md').write_text('\n'.join(summary) + '\n', encoding='utf-8')
print(f'Exported {len(items)} pages in {len(set(p["module"] for p in items))} modules.')
print(f'Definitions: {sum(len(p["filters"]) for p in items)} filters, {sum(len(p["columns"]) for p in items)} columns, {sum(len(p["form"]) for p in items)} form fields, {sum(len(p["actions"]) for p in items)} actions.')
