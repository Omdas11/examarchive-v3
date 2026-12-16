-- MCP limits raised 1 RPM / 10 RPD -> 5 RPM / 100 RPD (Om, 2026-12-16).
-- Minute-window counters make the per-minute cap atomic in one upsert.
ALTER TABLE mcp_usage ADD COLUMN minute_start INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mcp_usage ADD COLUMN minute_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mcp_ip_usage ADD COLUMN minute_start INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mcp_ip_usage ADD COLUMN minute_count INTEGER NOT NULL DEFAULT 0;
