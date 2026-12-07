# Content Pulse Cloudflare Worker

24/7 edge cron (`*/30 * * * *`) that monitors live AI/MCP/agent releases and dispatches `content-factory-pulse` to GitHub Actions when a fresh breakout appears.

## Deploy

```bash
cd workers/content-pulse
npx wrangler login
npx wrangler secret put GITHUB_DISPATCH_TOKEN   # GitHub fine-grained PAT with Actions/Contents write on private 0xadityaa/Portfolio
npx wrangler deploy
```

Optional: create a KV namespace (`npx wrangler kv namespace create PULSE_KV`), uncomment the `kv_namespaces` block in `wrangler.toml`, and redeploy so seen HN IDs persist cleanly across edge isolates.
