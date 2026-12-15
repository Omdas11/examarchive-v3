// Legacy alias; AI Notes generation was removed 2026-12-15, so this
// returns 410 like the canonical notify-completion endpoint.
export { POST } from "@/app/api/ai/notify-completion/route";
