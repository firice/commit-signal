const API_BASE = 'https://api.github.com';

export class ApiError extends Error {
  constructor(message, status, headers, payload) { super(message); this.name = 'ApiError'; this.status = status; this.headers = headers; this.payload = payload; }
}

export function createGitHubClient({ getToken, onRate, getSignal }) {
  const cache = new Map();
  async function request(path, options = {}) {
    const method = options.method || 'GET';
    const cached = method === 'GET' ? cache.get(path) : null;
    if (cached && Date.now() - cached.time < 5 * 60 * 1000) return cached.value;
    const headers = new Headers(options.headers || {});
    // 只用 CORS 安全列表内的请求头，未带 Token 时浏览器不会发预检，
    // 代理或边缘节点掐掉 OPTIONS 也不会影响查询。API 默认用当前稳定版本。
    headers.set('Accept', 'application/vnd.github+json');
    const token = getToken?.();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    let body = options.body;
    if (body && typeof body !== 'string') { headers.set('Content-Type', 'application/json'); body = JSON.stringify(body); }
    const response = await fetch(path.startsWith('http') ? path : `${API_BASE}${path}`, { ...options, method, headers, body, signal: getSignal?.() });
    const rate = { remaining: numberHeader(response.headers, 'x-ratelimit-remaining'), limit: numberHeader(response.headers, 'x-ratelimit-limit'), reset: numberHeader(response.headers, 'x-ratelimit-reset') };
    if (rate.remaining !== null || rate.limit !== null || rate.reset !== null) onRate?.(rate);
    let payload = null;
    if (response.status !== 204) { const text = await response.text(); if (text) { try { payload = JSON.parse(text); } catch { payload = { message: text }; } } }
    if (!response.ok && response.status !== 304) throw new ApiError(payload?.message || `GitHub API 返回 HTTP ${response.status}`, response.status, response.headers, payload);
    const value = { data: payload, headers: response.headers, response };
    if (method === 'GET') cache.set(path, { time: Date.now(), value });
    return value;
  }
  return { request, clear: () => cache.clear() };
}

function numberHeader(headers, name) { const value = headers.get(name); return value === null ? null : Number(value); }

export function parseRepo(value) {
  let input = String(value || '').trim().replace(/^git\+/, '');
  if (!input) throw new Error('请输入 GitHub 仓库地址或 owner/repo。');
  if (!/^https?:\/\//i.test(input)) input = `https://github.com/${input.replace(/^github\.com\//i, '')}`;
  let url; try { url = new URL(input); } catch { throw new Error('仓库格式无法识别，请使用 https://github.com/owner/repo。'); }
  if (url.hostname.toLowerCase() !== 'github.com') throw new Error('目前只支持 github.com 的公开仓库。');
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) throw new Error('仓库地址缺少 owner 或 repo。');
  const owner = decodeURIComponent(parts[0]); const repo = decodeURIComponent(parts[1]).replace(/\.git$/i, '');
  return { owner, repo, fullName: `${owner}/${repo}`, url: `https://github.com/${owner}/${repo}` };
}

export function parseUser(value) {
  let input = String(value || '').trim().replace(/^@/, '');
  if (/^https?:\/\//i.test(input) || input.startsWith('github.com/')) { try { input = new URL(input.startsWith('http') ? input : `https://${input}`).pathname.split('/').filter(Boolean)[0] || ''; } catch { input = ''; } }
  if (!input || !/^[a-zA-Z0-9-]+$/.test(input)) throw new Error('请输入有效的 GitHub 用户名。');
  return input;
}

export function createCollector() {
  const records = new Map(); const commitIds = new Set(); let scanned = 0; let occurrences = 0;
  function addEmail(raw, details = {}) {
    const email = String(raw || '').trim(); if (!isEmail(email)) return false;
    const key = email.toLowerCase(); let record = records.get(key);
    if (!record) { record = { email, key, count: 0, occurrences: 0, commitIds: new Set(), authors: new Set(), sources: new Set(), links: new Set(), lastDate: null, noreply: isNoreply(email) }; records.set(key, record); }
    const commitId = details.commitId || `${details.source || 'source'}:${record.occurrences}`;
    if (!record.commitIds.has(commitId)) { record.commitIds.add(commitId); record.count += 1; commitIds.add(commitId); }
    record.occurrences += 1; occurrences += 1;
    if (details.author) record.authors.add(details.author); if (details.source) record.sources.add(details.source); if (details.url) record.links.add(details.url);
    if (details.date && (!record.lastDate || new Date(details.date) > new Date(record.lastDate))) record.lastDate = details.date;
    return true;
  }
  function addCommit(item, source, fallbackId, extra = {}) {
    scanned += 1; const nested = item?.commit || item || {}; const author = nested.author || item?.author || {}; const committer = nested.committer || item?.committer || {};
    const id = item?.sha || item?.oid || item?.id || fallbackId; const url = item?.html_url || item?.url || extra.url || '';
    const authorName = item?.author?.login || author.user?.login || author.name || ''; const committerName = item?.committer?.login || committer.user?.login || committer.name || '';
    addEmail(author.email, { commitId: `${source}:${id}`, source, author: authorName, date: author.date || nested.authoredDate || extra.date, url });
    addEmail(committer.email, { commitId: `${source}:${id}`, source, author: committerName, date: committer.date || nested.committedDate || extra.date, url });
  }
  function finish(meta = {}) {
    const result = [...records.values()].map((record) => ({ ...record, authors: [...record.authors], sources: [...record.sources], links: [...record.links], commitIds: undefined })).sort((a, b) => b.count - a.count || String(b.lastDate || '').localeCompare(String(a.lastDate || '')) || a.email.localeCompare(b.email));
    return { ...meta, records: result, scanned, totalCommits: commitIds.size, occurrences, totalEmails: result.length, noreplyCount: result.filter((record) => record.noreply).length, generatedAt: new Date().toISOString() };
  }
  return { addCommit, addEmail, finish };
}

export function isEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
export function isNoreply(value) { return /@(?:users\.)?noreply\.github\.com$/i.test(value); }
export function clamp(value, min, max) { return Math.min(max, Math.max(min, Number(value) || min)); }
export function sourceName(value) { return ({ repo: '仓库提交', events: '公开事件', search: '提交搜索', prs: 'PR 提交', graphql: 'GraphQL 历史' }[value] || value); }
export function formatNumber(value) { return new Intl.NumberFormat('zh-CN').format(Number(value) || 0); }
export function formatDate(value) { if (!value) return '—'; const date = new Date(value); return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(date); }
export function formatReset(value) { return value ? formatDate(Number(value) * 1000) : '稍后'; }
export function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
export function apiErrorMessage(error, rate, hasToken) {
  if (error?.name === 'AbortError') return '查询已取消。';
  if (error instanceof TypeError) return '浏览器没有拿到响应：CORS 预检被代理、扩展或网络拦截，也可能是连接中断。关掉代理后重试，或换一个网络。';
  if (!(error instanceof ApiError)) return error?.message || '查询失败，请稍后重试。';
  const remaining = error.headers?.get?.('x-ratelimit-remaining'); const reset = error.headers?.get?.('x-ratelimit-reset');
  if (error.status === 404) return '资源不存在，或仓库/用户为私有且当前 Token 无权访问。';
  if (error.status === 401) return 'Token 无效或已过期，请检查后重新保存。';
  if (error.status === 403 && (remaining === '0' || rate?.remaining === 0)) return `GitHub API 已限流，预计 ${formatReset(reset || rate?.reset)} 重置。${hasToken ? '' : '保存 Token 可提高 REST 配额。'}`;
  if (error.status === 403) return `GitHub 拒绝了请求：${error.message}。可能是权限不足或次级限流。`;
  if (error.status === 422) return `GitHub 参数校验失败：${error.message}`; if (error.status === 429) return `GitHub 暂时繁忙，请稍后重试。`;
  return `GitHub API ${error.status}：${error.message}`;
}