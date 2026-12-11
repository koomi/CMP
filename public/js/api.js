const cf = {
    API_BASE: window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'http://localhost:8787'
        : 'https://credit-management-api.koo.workers.dev'
};

function getAuthToken() {
    return sessionStorage.getItem('auth_token') || '';
}

async function apiRequest(endpoint, options = {}) {
    const url = cf.API_BASE + endpoint;
    const token = getAuthToken();
    const headers = {
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        ...(options.headers || {}),
    };

    const response = await fetch(url, { ...options, headers });

    if (response.status === 401 && endpoint !== '/auth/login') {
        sessionStorage.removeItem('auth_token');
        const overlay = document.getElementById('loginOverlay');
        if (overlay) overlay.classList.add('active');
    }

    if (!response.ok) {
        const error = await response.json().catch(() => ({ error: 'Request failed' }));
        throw new Error(error.error || `HTTP ${response.status}`);
    }

    return response.json();
}

const API = {
    async init() {
        return apiRequest('/init', { method: 'POST' });
    },

    async login(password) {
        return apiRequest('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ password }),
        });
    },

    async changePassword(currentPassword, newPassword) {
        return apiRequest('/auth/change-password', {
            method: 'POST',
            body: JSON.stringify({ currentPassword, newPassword }),
        });
    },

    async getProjects(params = {}) {
        const query = new URLSearchParams(params).toString();
        return apiRequest('/projects' + (query ? `?${query}` : ''));
    },

    async createProject(project) {
        return apiRequest('/projects', {
            method: 'POST',
            body: JSON.stringify(project),
        });
    },

    async updateProject(id, project) {
        return apiRequest(`/projects/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(project),
        });
    },

    async deleteProject(id) {
        return apiRequest(`/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async getCustomers() {
        return apiRequest('/customers');
    },

    async createCustomer(customer) {
        return apiRequest('/customers', {
            method: 'POST',
            body: JSON.stringify(customer),
        });
    },

    async updateCustomer(customerNo, customer) {
        return apiRequest(`/customers/${encodeURIComponent(customerNo)}`, {
            method: 'PUT',
            body: JSON.stringify(customer),
        });
    },

    async deleteCustomer(customerNo) {
        return apiRequest(`/customers/${encodeURIComponent(customerNo)}`, { method: 'DELETE' });
    },

    async getDeposits() {
        return apiRequest('/deposits');
    },

    async createDeposit(deposit) {
        return apiRequest('/deposits', {
            method: 'POST',
            body: JSON.stringify(deposit),
        });
    },

    async updateDeposit(id, deposit) {
        return apiRequest(`/deposits/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(deposit),
        });
    },

    async deleteDeposit(id) {
        return apiRequest(`/deposits/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async getTasks(params = {}) {
        const query = new URLSearchParams(params).toString();
        return apiRequest('/tasks' + (query ? `?${query}` : ''));
    },

    async createTask(task) {
        return apiRequest('/tasks', {
            method: 'POST',
            body: JSON.stringify(task),
        });
    },

    async updateTask(id, task) {
        return apiRequest(`/tasks/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify(task),
        });
    },

    async deleteTask(id) {
        return apiRequest(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async toggleTask(id) {
        return apiRequest(`/tasks/${encodeURIComponent(id)}/toggle`, { method: 'PUT' });
    },

    async getOptions() {
        return apiRequest('/options');
    },

    async updateOption(key, value) {
        return apiRequest('/options', {
            method: 'PUT',
            body: JSON.stringify({ key, value }),
        });
    },

    async getSettings() {
        return apiRequest('/settings');
    },

    async saveSettings(settings) {
        return apiRequest('/settings', {
            method: 'PUT',
            body: JSON.stringify(settings),
        });
    },

    async clearAllData() {
        return apiRequest('/data/clear', { method: 'POST' });
    },

    async uploadFile(file, projectId = 'common') {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('projectId', projectId);
        return apiRequest('/files/upload', {
            method: 'POST',
            body: formData,
        });
    },

    async downloadFile(key, filename) {
        const token = getAuthToken();
        const response = await fetch(`${cf.API_BASE}/files/${encodeURIComponent(key)}`, {
            headers: token ? { 'Authorization': `Bearer ${token}` } : {},
        });
        if (!response.ok) throw new Error('下载失败');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || key.split('/').pop();
        a.click();
        URL.revokeObjectURL(url);
    },

    async deleteFile(key) {
        return apiRequest(`/files/${encodeURIComponent(key)}`, { method: 'DELETE' });
    },
};
