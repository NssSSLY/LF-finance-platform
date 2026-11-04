import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// Writes are allowed only against the dedicated local test database.
const root = fileURLToPath(new URL('../', import.meta.url));
const base = 'http://127.0.0.1:18080';
const secrets = JSON.parse(readFileSync(path.join(root, '.runtime/backend-secrets.json'), 'utf8').replace(/^\uFEFF/, ''));
const health = await fetch(base + '/api/health').then(r => r.json());
assert.equal(health.profile, 'test');
assert.equal(health.database, 'lingfei_test');
const run = 'it' + randomUUID().replaceAll('-', '').slice(0, 12);
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; };
function sql(query) {
  return execFileSync(path.join(root, '.tools/postgresql18/pgsql/bin/psql.exe'),
    ['-X', '-h', '127.0.0.1', '-p', '55432', '-U', 'lingfei_app', '-d', 'lingfei_test', '-v', 'ON_ERROR_STOP=1', '-tA', '-c', query],
    { encoding: 'utf8', env: { ...process.env, PGPASSWORD: secrets.dbPassword, PGCLIENTENCODING: 'UTF8' } }).trim();
}
check(sql('SELECT current_database()') === 'lingfei_test', 'SQL database guard');
class Client {
  cookies = new Map(); csrf;
  async call(url, method = 'GET', body, expected = 200, headers = {}, useCsrf = true) {
    if (!['GET','HEAD'].includes(method) && useCsrf && !this.csrf) this.csrf = await this.call('/api/auth/csrf');
    const h = { Cookie: [...this.cookies].map(([k,v]) => `${k}=${v}`).join('; '), ...headers };
    if (useCsrf && this.csrf) h[this.csrf.headerName] = this.csrf.token;
    let payload;
    if (body instanceof URLSearchParams) { h['Content-Type'] = 'application/x-www-form-urlencoded'; payload = body.toString(); }
    else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + url, { method, headers: h, body: payload, redirect: 'manual' });
    for (const cookie of res.headers.getSetCookie()) { const pair = cookie.split(';')[0]; const i = pair.indexOf('='); this.cookies.set(pair.slice(0,i), pair.slice(i+1)); }
    const data = await res.json().catch(() => ({}));
    assert.equal(res.status, expected, `${method} ${url}: ${JSON.stringify(data)}`); checks++;
    return data;
  }
  async login(username = 'admin', password = secrets.bootstrapPassword, expected = 200) {
    await this.call('/api/auth/login', 'POST', new URLSearchParams({username,password}), expected);
    this.csrf = undefined;
    if (expected === 200) this.csrf = await this.call('/api/auth/csrf');
    return this;
  }
}
if (process.argv.includes('--checkpoint') || process.argv.includes('--verify-persistence')) {
  const account=await new Client().login();
  const snapshotFile=path.join(root,'.runtime/backend-persistence.json');
  if(process.argv.includes('--checkpoint')) {
    const previous=JSON.parse(readFileSync(path.join(root,'.runtime/backend-test-result.json'),'utf8'));
    const project=await account.call(`/api/projects/${previous.projectId}`);
    const preferences=await account.call('/api/me/table-preferences/UI-015.projects.list');
    writeFileSync(snapshotFile,JSON.stringify({createdAt:new Date().toISOString(),project,preferences},null,2));
    console.log('Persistence checkpoint saved in the dedicated test database.');
  } else {
    const snapshot=JSON.parse(readFileSync(snapshotFile,'utf8'));
    assert.deepEqual(await account.call(`/api/projects/${snapshot.project.id}`),snapshot.project);
    assert.deepEqual(await account.call('/api/me/table-preferences/UI-015.projects.list'),snapshot.preferences);
    const previous=JSON.parse(readFileSync(path.join(root,'.runtime/backend-test-result.json'),'utf8'));
    previous.serverRestartPersistenceVerifiedAt=new Date().toISOString();
    writeFileSync(path.join(root,'.runtime/backend-test-result.json'),JSON.stringify(previous,null,2));
    console.log('Server restart persistence verified: project and account table layout are unchanged.');
  }
  await account.call('/api/auth/logout','POST');
  process.exit(0);
}
const anonymous = new Client();
await anonymous.call('/api/projects', 'GET', undefined, 401);
await anonymous.call('/api/auth/login', 'POST', new URLSearchParams({username:'admin',password:'bad'}), 403, {}, false);
await anonymous.login('admin','bad',401);
const admin = await new Client().login();
const member = await new Client().login('member');
const reviewer = await new Client().login('reviewer');
check((await member.call('/api/auth/me', 'GET', undefined, 200, {'X-User-Id':'u-platform','X-Tenant-Id':'other'})).id === 'u-member', 'forged actor headers ignored');
check((await member.call('/api/bootstrap')).entities.length === 1, 'entity authorization');
const payload = (extra = {}) => ({ code: `${run}-main`, name: `${run} 项目`, entityId:'lf-tech', ownerId:'u-member', customer:'接口验证客户', category:'软件开发', description:'独立测试库验证记录', startDate:'2026-11-01', endDate:'2026-12-31', budget:'9007199254740993.01', estimatedRevenue:'9007199254740993.03', estimatedCost:'0.02', members:['u-member'], ...extra });
const key = `${run}-create`;
let project = await member.call('/api/projects','POST',payload(),200,{'Idempotency-Key':key});
check(project.budget === '9007199254740993.01', 'decimal precision across JSON and database');
check(project.status === '草稿' && project.revision === 1, 'new draft');
check((await member.call('/api/projects','POST',payload(),200,{'Idempotency-Key':key})).id === project.id, 'idempotent replay');
await member.call('/api/projects','POST',payload({name:'different'}),409,{'Idempotency-Key':key});
await member.call('/api/projects','POST',payload(),409,{'Idempotency-Key':`${run}-duplicate`});
check(sql(`SELECT count(*) FROM api_idempotency WHERE request_key='${run}-duplicate'`) === '0', 'failed create rolls back idempotency reservation');
await member.call('/api/projects','POST',payload({code:`${run}-badentity`,entityId:'lf-engineering'}),403,{'Idempotency-Key':`${run}-entity`});
await member.call('/api/projects','POST',payload({budget:'1.001'}),400,{'Idempotency-Key':`${run}-money`});
await member.call('/api/projects','POST',payload({endDate:'2026-01-01'}),400,{'Idempotency-Key':`${run}-date`});
await member.call('/api/projects','POST',{...payload(),tenantId:'forged'},400,{'Idempotency-Key':`${run}-forged`});
await member.call('/api/projects','POST',payload(),403,{},false);
const concurrent = await Promise.all([0,1].map(() => member.call('/api/projects','POST',payload({code:`${run}-parallel`}),200,{'Idempotency-Key':`${run}-parallel`})));
check(concurrent[0].id === concurrent[1].id, 'concurrent duplicate create');
const update = payload({name:`${run} 修改`,expectedRevision:project.revision});
const changes = await Promise.all([0,1].map(async () => {
  try { return await member.call(`/api/projects/${project.id}`,'PUT',update,200); }
  catch (error) { if (error.actual === 409) { checks++; return null; } throw error; }
}));
check(changes.filter(Boolean).length === 1, 'optimistic lock allows only one editor');
project = changes.find(Boolean);
const action = (client, type, expected=200, note='审核通过') => client.call(`/api/projects/${project.id}/actions`,'POST',{action:type,expectedRevision:project.revision,note},expected);
project = await action(member,'submit');
await action(admin,'approve',400,'');
await action(member,'approve',403);
// A creator with approval permission is still forbidden from approving their own submission.
sql("INSERT INTO user_permission(user_id,permission) VALUES('u-member','project.approve') ON CONFLICT DO NOTHING");
await action(member,'approve',403);
sql("DELETE FROM user_permission WHERE user_id='u-member' AND permission='project.approve'");
project = await action(reviewer,'approve');
check(project.status === '进行中', 'independent approval');
await member.call(`/api/projects/${project.id}`,'PUT',payload({expectedRevision:project.revision}),409);
project = await action(member,'pause');
check(project.status === '已暂停', 'pause');
project = await action(member,'resume');
check(project.status === '进行中', 'resume');
check(Number(sql(`SELECT count(*) FROM audit_event WHERE resource_id='${project.id}'`)) === 6, 'atomic project audit chain');
let returned=await admin.call(`/api/projects/${concurrent[0].id}/actions`,'POST',{action:'submit',expectedRevision:concurrent[0].revision});
await admin.call(`/api/projects/${returned.id}/actions`,'POST',{action:'approve',expectedRevision:returned.revision,note:'不能自审'},403);
returned=await reviewer.call(`/api/projects/${returned.id}/actions`,'POST',{action:'reject',expectedRevision:returned.revision,note:'请补充资料'});
check(returned.status==='已驳回','independent return');
returned=await member.call(`/api/projects/${returned.id}/actions`,'POST',{action:'submit',expectedRevision:returned.revision});
returned=await member.call(`/api/projects/${returned.id}/actions`,'POST',{action:'withdraw',expectedRevision:returned.revision});
check(returned.status==='草稿','resubmit and withdraw');
await reviewer.call('/api/projects','POST',payload({code:`${run}-readonly`}),403,{'Idempotency-Key':`${run}-readonly`});

// Scope fixtures use a separate tenant, another legal entity, and an unassigned project.
sql(`INSERT INTO tenant(id,name) VALUES('${run}','test');
INSERT INTO legal_entity(id,tenant_id,name) VALUES('${run}','${run}','test');
INSERT INTO app_user(id,tenant_id,username,password_hash,name,department,all_projects) SELECT '${run}','${run}','${run}',password_hash,'other','test',true FROM app_user WHERE username='admin';
INSERT INTO user_permission VALUES('${run}','project.read');
INSERT INTO user_entity VALUES('${run}','${run}','${run}');
INSERT INTO project(id,tenant_id,legal_entity_id,code,name,owner_id,status,budget,estimated_revenue,estimated_cost,start_date,end_date,creator_id) VALUES('${run}-foreign','${run}','${run}','foreign','foreign','${run}','DRAFT',1,1,0,'2026-01-01','2026-12-31','${run}');
INSERT INTO project(id,tenant_id,legal_entity_id,code,name,owner_id,status,budget,estimated_revenue,estimated_cost,start_date,end_date,creator_id)
SELECT '${run}-sort-'||i,'lingfei','lf-tech','${run}-sort-'||i,'${run}-sort-'||i,'u-platform','DRAFT',i+0.01,i+0.03,0.02,'2026-01-01','2026-12-31','u-platform' FROM generate_series(1,125) i;
INSERT INTO project(id,tenant_id,legal_entity_id,code,name,owner_id,status,budget,estimated_revenue,estimated_cost,start_date,end_date,creator_id) VALUES('${run}-engineering','lingfei','lf-engineering','${run}-engineering','other entity','u-platform','DRAFT',1,1,0,'2026-01-01','2026-12-31','u-platform');`);
const other = await new Client().login(run);
await admin.call(`/api/projects/${run}-foreign`,'GET',undefined,404);
await member.call(`/api/projects/${run}-engineering`,'GET',undefined,404);
await member.call(`/api/projects/${run}-sort-1`,'GET',undefined,404);
await member.call('/api/projects?entityId=lf-engineering','GET',undefined,403);
await other.call(`/api/projects/${project.id}`,'GET',undefined,404);
check((await other.call('/api/projects')).total === 1, 'cross tenant list isolation');
const query = `/api/projects?keyword=${run}-sort-&sortField=budget&sortOrder=desc`;
const sorted = await admin.call(query);
check(sorted.total === 125 && sorted.items.length === 10, 'default server pagination');
check(sorted.items[0].budget === '125.01' && sorted.items[9].budget === '116.01', 'full result sort before pagination');
for (const size of [20,50,100]) check((await admin.call(query+`&pageSize=${size}`)).items.length === size, `page size ${size}`);
const last = await admin.call(query+'&page=13');
check(last.items.length === 5 && last.items.at(-1).budget === '1.01', 'last page and stable total');
await admin.call('/api/projects?sortField=budget;DROP%20TABLE%20project','GET',undefined,400);
await admin.call('/api/projects?pageSize=11','GET',undefined,400);
await admin.call('/api/projects?from=2026-12-01&to=2026-01-01','GET',undefined,400);
check((await admin.call(`/api/projects?keyword=${run}-sort-&from=2027-01-01`)).total === 0, 'date overlap filter');
check(typeof (await member.call('/api/projects/summary')).budgetAmount === 'string', 'money remains a string in personal summary');
check((await member.call('/api/projects/tasks')).items.every(p=>p.creatorId==='u-member'), 'personal task scope');

const prefUrl = '/api/me/table-preferences/UI-015.projects.list';
const metadata = await admin.call('/api/ui/tables/UI-015.projects.list');
check(metadata.columns.length === 9, 'server table metadata');
let prefs = await admin.call(prefUrl);
if(prefs.revision===0) prefs=await admin.call(prefUrl,'PUT',{schemaVersion:1,expectedRevision:0,columns:prefs.columns,sort:null});
const historical={...prefs,schemaVersion:0,columns:[...prefs.columns.filter(c=>c.columnKey!=='col.02').map(c=>c.columnKey==='col.09'?{...c,visible:false,widthPx:99,fixed:'left'}:c),{columnKey:'removed.field',widthPx:150,visible:true,fixed:'none'}],sort:{columnKey:'removed.field',direction:'desc'}};
sql(`UPDATE user_table_preference SET layout_json='${JSON.stringify(historical).replaceAll("'","''")}'::jsonb,schema_version=0 WHERE tenant_id='lingfei' AND user_id='u-platform' AND table_key='UI-015.projects.list'`);
prefs=await admin.call(prefUrl);
check(prefs.columns.some(c=>c.columnKey==='col.02')&&!prefs.columns.some(c=>c.columnKey==='removed.field')&&prefs.sort===null,'table schema upgrade removes old fields and supplies defaults');
check(prefs.columns.find(c=>c.columnKey==='col.09').visible&&prefs.columns.find(c=>c.columnKey==='col.09').fixed==='right','protected column restored from old metadata');
const saveBody = (p, width=264) => ({schemaVersion:p.schemaVersion,expectedRevision:p.revision,columns:p.columns.map(c=>({...c,widthPx:c.columnKey==='col.01'?width:c.widthPx})),sort:{columnKey:'col.04',direction:'desc'}});
prefs = await admin.call(prefUrl,'PUT',saveBody(prefs));
check((await admin.call(prefUrl)).columns.find(c=>c.columnKey==='col.01').widthPx===264, 'preference saved to account');
check((await other.call(prefUrl)).revision === 0, 'preference account and tenant isolation');
const conflict = await Promise.all([270,280].map(async width => {
  try { return await admin.call(prefUrl,'PUT',saveBody(prefs,width),200); }
  catch(error) { if(error.actual===409) {checks++; return null;} throw error; }
}));
check(conflict.filter(Boolean).length === 1, 'preference concurrent CAS');
prefs = conflict.find(Boolean);
const badLocked = saveBody(prefs); badLocked.columns.find(c=>c.columnKey==='col.09').visible=false;
await admin.call(prefUrl,'PUT',badLocked,400);
await admin.call(prefUrl,'PUT',saveBody(prefs,801),400);
await admin.call(prefUrl,'PUT',{...saveBody(prefs),userId:'u-reviewer'},400);
await admin.call('/api/me/table-preferences/not-implemented','GET',undefined,404);
const reset = await admin.call(prefUrl+`?expectedRevision=${prefs.revision}`,'DELETE');
check(reset.revision===prefs.revision+1 && reset.sort===null, 'reset preserves monotonic revision');
check((await admin.call(prefUrl)).columns.find(c=>c.columnKey==='col.01').widthPx===240, 'reset restores defaults');
const retained = await admin.call(prefUrl,'PUT',saveBody(reset,288));
sql("UPDATE app_user SET enabled=false WHERE id='u-member'");
try { await member.call('/api/projects','GET',undefined,401); } finally { sql("UPDATE app_user SET enabled=true WHERE id='u-member'"); }
await admin.call('/api/auth/logout','POST');
await admin.call('/api/auth/me','GET',undefined,401);
const report = {verifiedAt:new Date().toISOString(),checks,base,database:'lingfei_test',projectId:project.id,preferenceRevision:retained.revision,run,coverage:['session login/logout','CSRF','tenant/entity/project isolation','dynamic disabled account','decimal precision','create idempotency and concurrent replay','project CAS and independent approval','transactional audit/rollback','server sort and pagination 10/20/50/100','personal table metadata/preferences and concurrent CAS'],limitations:['Local PostgreSQL and HTTP only','No DingTalk or live external service','Other finance modules not implemented']};
writeFileSync(path.join(root,'.runtime/backend-test-result.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({result:'passed',checks,database:'lingfei_test',report:'.runtime/backend-test-result.json'}));
