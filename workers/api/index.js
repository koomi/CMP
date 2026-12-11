const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...corsHeaders,
        },
    });
}

function errorResponse(message, status = 400) {
    return jsonResponse({ error: message }, status);
}

// ==========================================
// KV 数据访问辅助函数
// ==========================================
const KV_KEYS = {
    PROJECTS: 'data:projects',
    CUSTOMERS: 'data:customers',
    DEPOSITS: 'data:deposits',
    TASKS: 'data:tasks',
    OPTIONS: 'data:options',
    SYSTEM_SETTINGS: 'data:system_settings',
    AUTH_PASSWORD: 'auth:password',
};

async function kvGetJson(env, key, defaultValue = []) {
    const val = await env.KV.get(key, { type: 'json' });
    return val !== null ? val : defaultValue;
}

async function kvPutJson(env, key, data) {
    await env.KV.put(key, JSON.stringify(data));
}

// ==========================================
// HMAC-SHA256 Token 签发与校验
// ==========================================
async function getCryptoKey(secret) {
    const enc = new TextEncoder();
    return crypto.subtle.importKey(
        'raw',
        enc.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify']
    );
}

function base64UrlEncode(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    const binary = atob(str);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

async function signToken(payload, secret) {
    const key = await getCryptoKey(secret);
    const enc = new TextEncoder();
    const headerB64 = base64UrlEncode(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
    const payloadB64 = base64UrlEncode(enc.encode(JSON.stringify(payload)));
    const data = `${headerB64}.${payloadB64}`;
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
    return `${data}.${base64UrlEncode(sig)}`;
}

async function verifyToken(token, secret) {
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const [headerB64, payloadB64, sigB64] = parts;
        const key = await getCryptoKey(secret);
        const enc = new TextEncoder();
        const valid = await crypto.subtle.verify(
            'HMAC',
            key,
            base64UrlDecode(sigB64),
            enc.encode(`${headerB64}.${payloadB64}`)
        );
        if (!valid) return null;
        const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));
        if (payload.exp && Date.now() > payload.exp) return null;
        return payload;
    } catch {
        return null;
    }
}

function getSecret(env) {
    return env.JWT_SECRET || env.API_PASSWORD || env.DEFAULT_PASSWORD || 'credit-platform-secret-key-2026';
}

// ==========================================
// 路由器
// ==========================================
const Router = {
    routes: [],

    register(method, path, handler, options = {}) {
        const paramNames = [];
        const regexStr = path.replace(/:([a-zA-Z_]+)/g, (_, name) => {
            paramNames.push(name);
            return '([^/]+)';
        });
        const regex = new RegExp(`^${regexStr}$`);
        this.routes.push({ method, regex, paramNames, handler, public: !!options.public });
    },

    async handle(request, env) {
        const url = new URL(request.url);
        const method = request.method;
        const path = url.pathname;

        for (const route of this.routes) {
            const match = path.match(route.regex);
            if (route.method === method && match) {
                if (!route.public) {
                    const authHeader = request.headers.get('Authorization') || '';
                    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
                    if (!token) {
                        return errorResponse('未授权，请先登录', 401);
                    }
                    const payload = await verifyToken(token, getSecret(env));
                    if (!payload) {
                        return errorResponse('登录已过期或无效，请重新登录', 401);
                    }
                }

                const params = {};
                route.paramNames.forEach((name, i) => {
                    params[name] = decodeURIComponent(match[i + 1]);
                });
                url.params = params;
                return await route.handler(request, env, url);
            }
        }

        return errorResponse('Not Found', 404);
    }
};

// ==========================================
// 认证接口
// ==========================================
Router.register('POST', '/auth/login', async (req, env) => {
    try {
        const { password } = await req.json();
        const kvPassword = await env.KV.get(KV_KEYS.AUTH_PASSWORD);
        const storedPassword = kvPassword || env.API_PASSWORD || env.DEFAULT_PASSWORD || 'admin123';

        if (password === storedPassword) {
            const token = await signToken(
                { role: 'admin', exp: Date.now() + 7 * 24 * 60 * 60 * 1000 },
                getSecret(env)
            );
            return jsonResponse({ success: true, token });
        }
        return errorResponse('密码错误', 401);
    } catch {
        return errorResponse('请求格式错误', 400);
    }
}, { public: true });

Router.register('POST', '/auth/change-password', async (req, env) => {
    try {
        const { currentPassword, newPassword } = await req.json();
        if (!currentPassword || !newPassword || newPassword.length < 6) {
            return errorResponse('新密码长度不能少于 6 位');
        }
        const kvPassword = await env.KV.get(KV_KEYS.AUTH_PASSWORD);
        const storedPassword = kvPassword || env.API_PASSWORD || env.DEFAULT_PASSWORD || 'admin123';

        if (currentPassword !== storedPassword) {
            return errorResponse('当前密码不正确', 400);
        }

        await env.KV.put(KV_KEYS.AUTH_PASSWORD, newPassword);
        return jsonResponse({ success: true, message: '密码修改成功' });
    } catch {
        return errorResponse('修改密码失败');
    }
});

// ==========================================
// 初始化示例数据
// ==========================================
Router.register('POST', '/init', async (req, env) => {
    const existingProjects = await kvGetJson(env, KV_KEYS.PROJECTS, []);
    if (existingProjects.length > 0) {
        return jsonResponse({ message: 'Database already initialized' });
    }

    const sampleCustomers = [
        { customerNo: '20260001', name: '北京创新科技有限公司', accounts: ['6222021100012345678', '6222021100012345679'], type: 'enterprise', contact: '张总', phone: '13800138000', address: '北京市朝阳区建国路88号' },
        { customerNo: '20260002', name: '上海国际贸易集团', accounts: ['6222021100012345680'], type: 'enterprise', contact: '李经理', phone: '13800138001', address: '上海市浦东新区陆家嘴环路1000号' },
        { customerNo: '20260003', name: '深圳智能制造企业', accounts: ['6222021100012345681', '6222021100012345682'], type: 'enterprise', contact: '王总', phone: '13800138002', address: '深圳市南山区科技园南区高新南七道' },
        { customerNo: '20260004', name: '广州物流运输公司', accounts: ['6222021100012345683'], type: 'enterprise', contact: '刘总', phone: '13800138003', address: '广州市天河区珠江新城花城大道' },
        { customerNo: '20260005', name: '杭州电子商务有限公司', accounts: ['6222021100012345684', '6222021100012345685'], type: 'enterprise', contact: '陈总', phone: '13800138004', address: '杭州市滨江区网商路599号' },
        { customerNo: '20260016', name: '张三', accounts: ['6222021100012345699'], type: 'personal', contact: '张三', phone: '13900139000', address: '北京市海淀区中关村大街1号' },
        { customerNo: '20260017', name: '李四', accounts: ['6222021100012345700'], type: 'personal', contact: '李四', phone: '13900139001', address: '上海市静安区南京西路1788号' },
    ];

    const statuses = ['pending', 'processing', 'completed', 'rejected'];
    const stages = ['pre', 'mid', 'post'];
    const urgencies = ['normal', 'urgent', 'very_urgent'];
    const projectNames = ['流动资金贷款', '项目贷款', '设备采购贷款', '技术改造贷款', '研发项目贷款', '供应链金融', '信用贷款'];

    const sampleProjects = Array.from({ length: 12 }, (_, i) => {
        const cust = sampleCustomers[i % sampleCustomers.length];
        const status = statuses[i % statuses.length];
        const stage = status === 'completed' ? 'post' : stages[i % 3];
        const createdAt = new Date(Date.now() - (i * 12 + 5) * 24 * 60 * 60 * 1000).toISOString();
        const stageProgress = { pre: 0, mid: 0, post: 0 };
        if (stage === 'pre') stageProgress.pre = 40;
        else if (stage === 'mid') { stageProgress.pre = 100; stageProgress.mid = 50; }
        else { stageProgress.pre = 100; stageProgress.mid = 100; stageProgress.post = status === 'completed' ? 100 : 30; }

        return {
            id: `PRJ${String(2026001 + i).padStart(6, '0')}`,
            name: `${projectNames[i % projectNames.length]}-${cust.name}`,
            customerIds: [cust.customerNo],
            customerNames: [cust.name],
            customerType: cust.type,
            amount: (i + 2) * 1000000,
            term: [6, 12, 24, 36][i % 4],
            rate: (3.8 + (i % 5) * 0.25).toFixed(2),
            guaranteeType: ['credit', 'mortgage', 'pledge', 'guarantee'][i % 4],
            status,
            stage,
            urgency: urgencies[i % 3],
            stageProgress,
            remark: '',
            createdAt,
            endDate: status === 'completed' ? new Date().toISOString() : null,
            drawDate: stage !== 'pre' ? createdAt.split('T')[0] : '',
            postLoanTaskDates: [
                new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
                new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            ],
            tasks: [],
            attachments: [],
        };
    });

    const sampleDeposits = [
        { id: 'D001', customerId: '20260001', customerName: '北京创新科技有限公司', amount: 5000000, type: '定期', productName: '定期存款A款', date: '2025-01-15', rate: 2.1, ftpRate: 1.5, maturityDate: '2026-01-15' },
        { id: 'D002', customerId: '20260002', customerName: '上海国际贸易集团', amount: 8000000, type: '活期', productName: '活期结算账户', date: '2025-02-20', rate: 0.35, ftpRate: 0.2, maturityDate: '' },
        { id: 'D003', customerId: '20260003', customerName: '深圳智能制造企业', amount: 3000000, type: '定期', productName: '定期存款B款', date: '2025-03-10', rate: 2.25, ftpRate: 1.6, maturityDate: '2026-03-10' },
    ];

    const today = new Date();
    const sampleTasks = [
        { id: 'T001', title: '客户尽职调查', customerNo: '20260001', dueDate: new Date(today.getTime() + 3 * 86400000).toISOString().split('T')[0], completed: false },
        { id: 'T002', title: '资料收集与核实', customerNo: '20260001', dueDate: new Date(today.getTime() + 5 * 86400000).toISOString().split('T')[0], completed: false },
        { id: 'T003', title: '信用评估报告', customerNo: '20260002', dueDate: new Date(today.getTime() - 2 * 86400000).toISOString().split('T')[0], completed: false },
    ];

    await Promise.all([
        kvPutJson(env, KV_KEYS.CUSTOMERS, sampleCustomers),
        kvPutJson(env, KV_KEYS.PROJECTS, sampleProjects),
        kvPutJson(env, KV_KEYS.DEPOSITS, sampleDeposits),
        kvPutJson(env, KV_KEYS.TASKS, sampleTasks),
    ]);

    return jsonResponse({ message: 'KV database initialized with sample data' });
});

// ==========================================
// 选项与系统设置接口
// ==========================================
Router.register('GET', '/options', async (req, env) => {
    const options = await kvGetJson(env, KV_KEYS.OPTIONS, {});
    return jsonResponse(options);
});

Router.register('PUT', '/options', async (req, env) => {
    try {
        const { key, value } = await req.json();
        if (!key || value === undefined) {
            return errorResponse('Missing key or value');
        }
        const options = await kvGetJson(env, KV_KEYS.OPTIONS, {});
        options[key] = value;
        await kvPutJson(env, KV_KEYS.OPTIONS, options);
        return jsonResponse({ success: true });
    } catch {
        return errorResponse('Invalid request');
    }
});

Router.register('GET', '/settings', async (req, env) => {
    const settings = await kvGetJson(env, KV_KEYS.SYSTEM_SETTINGS, {
        defaultRate: 4.35,
        defaultTerm: '12',
        defaultGuaranteeType: 'credit',
    });
    return jsonResponse(settings);
});

Router.register('PUT', '/settings', async (req, env) => {
    try {
        const settings = await req.json();
        await kvPutJson(env, KV_KEYS.SYSTEM_SETTINGS, settings);
        return jsonResponse({ success: true });
    } catch {
        return errorResponse('Invalid request');
    }
});

// ==========================================
// 项目管理接口
// ==========================================
Router.register('GET', '/projects', async (req, env, url) => {
    let projects = await kvGetJson(env, KV_KEYS.PROJECTS, []);
    const status = url.searchParams.get('status');
    const stage = url.searchParams.get('stage');
    if (status) projects = projects.filter(p => p.status === status);
    if (stage) projects = projects.filter(p => p.stage === stage);
    projects.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return jsonResponse(projects);
});

Router.register('POST', '/projects', async (req, env) => {
    try {
        const project = await req.json();
        if (!project.id || !project.name) {
            return errorResponse('项目编号和名称不能为空');
        }
        const projects = await kvGetJson(env, KV_KEYS.PROJECTS, []);
        if (projects.some(p => p.id === project.id)) {
            return errorResponse('项目编号已存在', 409);
        }
        const normalized = {
            ...project,
            customerType: project.customerType || 'enterprise',
            attachments: project.attachments || [],
            tasks: project.tasks || [],
        };
        projects.unshift(normalized);
        await kvPutJson(env, KV_KEYS.PROJECTS, projects);
        return jsonResponse({ success: true, id: normalized.id });
    } catch (e) {
        return errorResponse('创建项目失败: ' + e.message);
    }
});

Router.register('PUT', '/projects/:id', async (req, env, url) => {
    try {
        const id = url.params.id;
        const project = await req.json();
        const projects = await kvGetJson(env, KV_KEYS.PROJECTS, []);
        const idx = projects.findIndex(p => p.id === id);
        if (idx === -1) return errorResponse('项目不存在', 404);

        projects[idx] = {
            ...projects[idx],
            ...project,
            id,
        };
        await kvPutJson(env, KV_KEYS.PROJECTS, projects);
        return jsonResponse({ success: true });
    } catch (e) {
        return errorResponse('更新项目失败: ' + e.message);
    }
});

Router.register('DELETE', '/projects/:id', async (req, env, url) => {
    const id = url.params.id;
    const projects = await kvGetJson(env, KV_KEYS.PROJECTS, []);
    const filtered = projects.filter(p => p.id !== id);
    await kvPutJson(env, KV_KEYS.PROJECTS, filtered);
    return jsonResponse({ success: true });
});

// ==========================================
// 客户管理接口
// ==========================================
Router.register('GET', '/customers', async (req, env) => {
    const customers = await kvGetJson(env, KV_KEYS.CUSTOMERS, []);
    customers.sort((a, b) => String(a.customerNo).localeCompare(String(b.customerNo)));
    return jsonResponse(customers);
});

Router.register('POST', '/customers', async (req, env) => {
    try {
        const customer = await req.json();
        if (!customer.customerNo || !customer.name) {
            return errorResponse('客户号和客户名称不能为空');
        }
        const customers = await kvGetJson(env, KV_KEYS.CUSTOMERS, []);
        if (customers.some(c => c.customerNo === customer.customerNo)) {
            return errorResponse('客户号已存在', 409);
        }
        customers.push(customer);
        await kvPutJson(env, KV_KEYS.CUSTOMERS, customers);
        return jsonResponse({ success: true, customerNo: customer.customerNo });
    } catch (e) {
        return errorResponse('创建客户失败: ' + e.message);
    }
});

Router.register('PUT', '/customers/:customerNo', async (req, env, url) => {
    try {
        const customerNo = url.params.customerNo;
        const customer = await req.json();
        const customers = await kvGetJson(env, KV_KEYS.CUSTOMERS, []);
        const idx = customers.findIndex(c => c.customerNo === customerNo);
        if (idx === -1) return errorResponse('客户不存在', 404);
        customers[idx] = { ...customers[idx], ...customer, customerNo };
        await kvPutJson(env, KV_KEYS.CUSTOMERS, customers);
        return jsonResponse({ success: true });
    } catch (e) {
        return errorResponse('更新客户失败: ' + e.message);
    }
});

Router.register('DELETE', '/customers/:customerNo', async (req, env, url) => {
    const customerNo = url.params.customerNo;
    const customers = await kvGetJson(env, KV_KEYS.CUSTOMERS, []);
    await kvPutJson(env, KV_KEYS.CUSTOMERS, customers.filter(c => c.customerNo !== customerNo));
    return jsonResponse({ success: true });
});

// ==========================================
// 存款管理接口
// ==========================================
Router.register('GET', '/deposits', async (req, env) => {
    const deposits = await kvGetJson(env, KV_KEYS.DEPOSITS, []);
    deposits.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    return jsonResponse(deposits);
});

Router.register('POST', '/deposits', async (req, env) => {
    try {
        const deposit = await req.json();
        if (!deposit.id || !deposit.customerId) {
            return errorResponse('存款编号和客户不能为空');
        }
        const deposits = await kvGetJson(env, KV_KEYS.DEPOSITS, []);
        if (deposits.some(d => d.id === deposit.id)) {
            return errorResponse('存款编号已存在', 409);
        }
        deposits.push(deposit);
        await kvPutJson(env, KV_KEYS.DEPOSITS, deposits);
        return jsonResponse({ success: true, id: deposit.id });
    } catch (e) {
        return errorResponse('创建存款失败: ' + e.message);
    }
});

Router.register('PUT', '/deposits/:id', async (req, env, url) => {
    try {
        const id = url.params.id;
        const deposit = await req.json();
        const deposits = await kvGetJson(env, KV_KEYS.DEPOSITS, []);
        const idx = deposits.findIndex(d => d.id === id);
        if (idx === -1) return errorResponse('存款记录不存在', 404);
        deposits[idx] = { ...deposits[idx], ...deposit, id };
        await kvPutJson(env, KV_KEYS.DEPOSITS, deposits);
        return jsonResponse({ success: true });
    } catch (e) {
        return errorResponse('更新存款失败: ' + e.message);
    }
});

Router.register('DELETE', '/deposits/:id', async (req, env, url) => {
    const id = url.params.id;
    const deposits = await kvGetJson(env, KV_KEYS.DEPOSITS, []);
    await kvPutJson(env, KV_KEYS.DEPOSITS, deposits.filter(d => d.id !== id));
    return jsonResponse({ success: true });
});

// ==========================================
// 待办任务接口
// ==========================================
Router.register('GET', '/tasks', async (req, env, url) => {
    let tasks = await kvGetJson(env, KV_KEYS.TASKS, []);
    const customerNo = url.searchParams.get('customerNo');
    const completed = url.searchParams.get('completed');
    if (customerNo) tasks = tasks.filter(t => t.customerNo === customerNo);
    if (completed !== null) tasks = tasks.filter(t => t.completed === (completed === 'true'));
    tasks.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    return jsonResponse(tasks);
});

Router.register('POST', '/tasks', async (req, env) => {
    try {
        const task = await req.json();
        if (!task.id || !task.title) return errorResponse('任务编号和标题不能为空');
        const tasks = await kvGetJson(env, KV_KEYS.TASKS, []);
        tasks.push({ ...task, completed: !!task.completed });
        await kvPutJson(env, KV_KEYS.TASKS, tasks);
        return jsonResponse({ success: true, id: task.id });
    } catch (e) {
        return errorResponse('创建任务失败: ' + e.message);
    }
});

Router.register('PUT', '/tasks/:id', async (req, env, url) => {
    try {
        const id = url.params.id;
        const task = await req.json();
        const tasks = await kvGetJson(env, KV_KEYS.TASKS, []);
        const idx = tasks.findIndex(t => t.id === id);
        if (idx === -1) return errorResponse('任务不存在', 404);
        tasks[idx] = { ...tasks[idx], ...task, id };
        await kvPutJson(env, KV_KEYS.TASKS, tasks);
        return jsonResponse({ success: true });
    } catch (e) {
        return errorResponse('更新任务失败: ' + e.message);
    }
});

Router.register('DELETE', '/tasks/:id', async (req, env, url) => {
    const id = url.params.id;
    const tasks = await kvGetJson(env, KV_KEYS.TASKS, []);
    await kvPutJson(env, KV_KEYS.TASKS, tasks.filter(t => t.id !== id));
    return jsonResponse({ success: true });
});

Router.register('PUT', '/tasks/:id/toggle', async (req, env, url) => {
    const id = url.params.id;
    const tasks = await kvGetJson(env, KV_KEYS.TASKS, []);
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return errorResponse('Task not found', 404);
    tasks[idx].completed = !tasks[idx].completed;
    await kvPutJson(env, KV_KEYS.TASKS, tasks);
    return jsonResponse({ success: true, completed: tasks[idx].completed });
});

// ==========================================
// 批量清空数据接口
// ==========================================
Router.register('POST', '/data/clear', async (req, env) => {
    await Promise.all([
        kvPutJson(env, KV_KEYS.PROJECTS, []),
        kvPutJson(env, KV_KEYS.CUSTOMERS, []),
        kvPutJson(env, KV_KEYS.DEPOSITS, []),
        kvPutJson(env, KV_KEYS.TASKS, []),
    ]);
    return jsonResponse({ success: true });
});

// ==========================================
// R2 附件存储接口
// ==========================================
Router.register('POST', '/files/upload', async (req, env) => {
    try {
        if (!env.R2) {
            return errorResponse('R2 存储未绑定，请检查 wrangler.toml 配置', 500);
        }
        const formData = await req.formData();
        const file = formData.get('file');
        const projectId = formData.get('projectId') || 'common';
        if (!file || typeof file === 'string') {
            return errorResponse('请选择要上传的文件');
        }
        const safeName = file.name.replace(/[^\w.\-\u4e00-\u9fa5]/g, '_');
        const key = `projects/${projectId}/${Date.now()}_${safeName}`;
        await env.R2.put(key, file.stream(), {
            httpMetadata: { contentType: file.type || 'application/octet-stream' },
            customMetadata: { originalName: encodeURIComponent(file.name), projectId },
        });

        const fileInfo = {
            key,
            name: file.name,
            size: file.size,
            type: file.type || 'application/octet-stream',
            uploadedAt: new Date().toISOString(),
        };

        // 如果关联了项目，同步写入项目的 attachments 列表
        if (projectId !== 'common') {
            const projects = await kvGetJson(env, KV_KEYS.PROJECTS, []);
            const idx = projects.findIndex(p => p.id === projectId);
            if (idx !== -1) {
                projects[idx].attachments = projects[idx].attachments || [];
                projects[idx].attachments.push(fileInfo);
                await kvPutJson(env, KV_KEYS.PROJECTS, projects);
            }
        }

        return jsonResponse({ success: true, file: fileInfo });
    } catch (e) {
        return errorResponse('文件上传失败: ' + e.message, 500);
    }
});

Router.register('GET', '/files/:key', async (req, env, url) => {
    if (!env.R2) return errorResponse('R2 存储未绑定', 500);
    const key = url.params.key;
    const object = await env.R2.get(key);
    if (!object) return errorResponse('文件不存在', 404);

    const headers = new Headers(corsHeaders);
    object.writeHttpMetadata(headers);
    const originalName = object.customMetadata?.originalName
        ? decodeURIComponent(object.customMetadata.originalName)
        : key.split('/').pop();
    headers.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(originalName)}`);
    return new Response(object.body, { headers });
});

Router.register('DELETE', '/files/:key', async (req, env, url) => {
    if (!env.R2) return errorResponse('R2 存储未绑定', 500);
    const key = url.params.key;
    await env.R2.delete(key);

    // 同步从关联项目中移除
    const projects = await kvGetJson(env, KV_KEYS.PROJECTS, []);
    let updated = false;
    for (const p of projects) {
        if (Array.isArray(p.attachments) && p.attachments.some(a => a.key === key)) {
            p.attachments = p.attachments.filter(a => a.key !== key);
            updated = true;
        }
    }
    if (updated) {
        await kvPutJson(env, KV_KEYS.PROJECTS, projects);
    }

    return jsonResponse({ success: true });
});

// ==========================================
// Worker 入口
// ==========================================
export default {
    async fetch(request, env) {
        if (request.method === 'OPTIONS') {
            return new Response(null, { headers: corsHeaders });
        }
        return Router.handle(request, env);
    }
};
