// The JSON answers every game's API gives: never cached, and an error is always {error: {code, message}}.

export const json = (body: unknown, status = 200, extra: Record<string, string> = {}): Response => Response.json(body, { status, headers: { "cache-control": "no-store", ...extra } });
export const fail = (status: number, code: string, message: string, extra: Record<string, string> = {}): Response => json({ error: { code, message } }, status, extra);
