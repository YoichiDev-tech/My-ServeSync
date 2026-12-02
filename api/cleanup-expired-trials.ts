import express, { Request, Response, NextFunction } from "express";
import { getSupabaseAdmin } from "./_lib/supabaseAdmin";

export const app = express();

app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed." });
  }
  next();
});

app.use((req: Request, res: Response, next: NextFunction) => {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.authorization;

  if (!secret || authHeader !== `Bearer ${secret}`) {
    return res.status(401).json({ success: false, error: "Unauthorized." });
  }
  next();
});

app.use(async (_req: Request, res: Response) => {
  const admin = getSupabaseAdmin();
  const nowIso = new Date().toISOString();

  const { data: expired, error: queryError } = await admin
    .from("profiles")
    .select("id")
    .eq("subscription_status", "trialing")
    .lt("trial_ends_at", nowIso);

  if (queryError) {
    return res.status(500).json({ success: false, error: "Could not query expired trials." });
  }

  const ids = (expired ?? []).map((row: { id: string }) => row.id);
  if (ids.length === 0) {
    return res.status(200).json({ success: true, expired: 0 });
  }

  const { error: updateError } = await admin
    .from("profiles")
    .update({ subscription_status: "expired", updated_at: nowIso })
    .in("id", ids)
    .eq("subscription_status", "trialing");

  if (updateError) {
    return res.status(500).json({ success: false, error: "Could not expire trial subscriptions." });
  }

  return res.status(200).json({ success: true, expired: ids.length });
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  return res.status(500).json({ success: false, error: "Internal server error." });
});

export default function handler(req: any, res: any) {
  return app(req, res);
}
