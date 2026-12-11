# Deployment Guide for Credit Management Platform (Cloudflare KV + R2)

## Architecture

- **Frontend**: Cloudflare Pages (`public/` directory)
- **Backend API**: Cloudflare Workers (`workers/api/index.js`) with HMAC-SHA256 Token Auth
- **Database**: Cloudflare KV (`KV` binding)
- **File Storage**: Cloudflare R2 (`R2` binding)

## Deployment Steps

### 1. Create KV Namespace & R2 Bucket

```bash
wrangler kv:namespace create "CREDIT_KV"
wrangler r2 bucket create credit-management-files
```

Copy the KV `id` into `wrangler.toml` (`[[kv_namespaces]]`).

### 2. Set Secrets (Recommended)

```bash
wrangler secret put API_PASSWORD
wrangler secret put JWT_SECRET
```

### 3. Deploy Worker

```bash
wrangler deploy
```

### 4. Deploy Pages

```bash
wrangler pages deploy public --project-name=credit-management
```

### 5. Initialize Sample Data

After logging in (default password `admin123` if `API_PASSWORD` secret is not set), call `POST /init` with your Bearer token or use the browser console: `await API.init()`.
