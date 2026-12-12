/** Read a required env var lazily, with a readable error naming the missing key. */
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export function envOr(name: string, fallback: string): string {
  return process.env[name] || fallback;
}
