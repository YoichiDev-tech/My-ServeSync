import express, { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "./_lib/supabaseAdmin";

export const app = express();
app.use(express.json({ limit: "100kb" }));

function safeSecretMatch(received: string | undefined, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && parsed.getUTCDay() === 1;
}

app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== "POST") return res.status(405).json({ success: false, error: "Method not allowed." });
  next();
});

app.use(async (req: Request, res: Response) => {
  if (!safeSecretMatch(req.headers["x-servesync-webhook-secret"] as string | undefined, process.env.SCHEDULE_WEBHOOK_SECRET)) {
    return res.status(401).json({ success: false, error: "Invalid automation credentials." });
  }

  const { availability_ids: availabilityIds, user_id: userId, week_start_date: weekStartDate, schedule } = req.body ?? {};
  if (
    !Array.isArray(availabilityIds) || availabilityIds.length === 0 || availabilityIds.length > 500 ||
    !availabilityIds.every((id: unknown) => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) ||
    new Set(availabilityIds).size !== availabilityIds.length ||
    typeof userId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId) ||
    !validDate(weekStartDate) ||
    !Array.isArray(schedule) || schedule.length === 0 || schedule.length > 500
  ) {
    return res.status(400).json({ success: false, error: "Invalid generated schedule payload." });
  }

  const supabase = getSupabaseAdmin();
  const { data: account, error: accountError } = await supabase.auth.admin.getUserById(userId);
  if (accountError || !account.user) {
    return res.status(404).json({ success: false, error: "Schedule owner account was not found." });
  }

  const { data: submissions, error: availabilityError } = await supabase
    .from("staff_availability")
    .select("id, user_id, week_start_date")
    .in("id", availabilityIds)
    .eq("user_id", userId)
    .eq("week_start_date", weekStartDate);

  if (availabilityError || !submissions || submissions.length !== availabilityIds.length) {
    return res.status(404).json({ success: false, error: "Matching availability submissions were not found." });
  }

  const now = new Date().toISOString();
  const { error: scheduleError } = await supabase
    .from("generated_schedules")
    .upsert({
      user_id: userId,
      availability_ids: availabilityIds,
      week_start_date: weekStartDate,
      schedule,
      status: "draft",
      notification_sent_at: null,
      updated_at: now,
    }, { onConflict: "user_id,week_start_date" });

  if (scheduleError) {
    return res.status(500).json({ success: false, error: "Could not save the generated schedule." });
  }

  const { error: updateError } = await supabase.from("staff_availability")
    .update({ status: "generated", error_message: null })
    .in("id", availabilityIds)
    .eq("user_id", userId)
    .eq("week_start_date", weekStartDate);

  if (updateError) {
    return res.status(500).json({ success: false, error: "The draft was saved, but availability statuses could not be updated." });
  }

  return res.status(200).json({ success: true, message: "Generated schedule saved as a draft." });
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({ success: false, error: "Invalid JSON body." });
  }
  return res.status(500).json({ success: false, error: "Internal server error." });
});

export default function handler(req: any, res: any) {
  return app(req, res);
}
