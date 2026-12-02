import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

const selectExpiredMock = vi.fn();
const updateMock = vi.fn();
const updateInMock = vi.fn();
const updateEqMock = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          lt: selectExpiredMock,
        })),
      })),
      update: updateMock,
    })),
  })),
}));

const { app } = await import("./cleanup-expired-trials");

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  process.env = {
    ...ORIGINAL_ENV,
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test_service_role_key",
    CRON_SECRET: "test_cron_secret",
  };

  selectExpiredMock.mockReset();
  updateMock.mockReset();
  updateInMock.mockReset();
  updateEqMock.mockReset();

  updateMock.mockReturnValue({ in: updateInMock });
  updateInMock.mockReturnValue({ eq: updateEqMock });
  updateEqMock.mockResolvedValue({ error: null });
});

function sweep(secret: string | null = "test_cron_secret") {
  const req = request(app).get("/api/cleanup-expired-trials");
  if (secret) req.set("Authorization", `Bearer ${secret}`);
  return req.send();
}

describe("authorization", () => {
  it("rejects requests without the cron secret", async () => {
    const res = await sweep(null);
    expect(res.status).toBe(401);
  });

  it("rejects requests with the wrong secret", async () => {
    const res = await sweep("wrong-secret");
    expect(res.status).toBe(401);
  });
});

describe("sweep behaviour", () => {
  it("marks every expired trial as expired without deleting customer accounts", async () => {
    selectExpiredMock.mockResolvedValueOnce({
      data: [{ id: "user-1" }, { id: "user-2" }],
      error: null,
    });

    const res = await sweep();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, expired: 2 });
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ subscription_status: "expired" }));
    expect(updateInMock).toHaveBeenCalledWith("id", ["user-1", "user-2"]);
    expect(updateEqMock).toHaveBeenCalledWith("subscription_status", "trialing");
  });

  it("returns expired: 0 when nothing has expired", async () => {
    selectExpiredMock.mockResolvedValueOnce({ data: [], error: null });
    const res = await sweep();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, expired: 0 });
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("returns 500 when expiring profiles fails", async () => {
    selectExpiredMock.mockResolvedValueOnce({
      data: [{ id: "user-1" }],
      error: null,
    });
    updateEqMock.mockResolvedValueOnce({ error: { message: "db down" } });

    const res = await sweep();
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it("returns 500 when the query itself fails", async () => {
    selectExpiredMock.mockResolvedValueOnce({ data: null, error: { message: "db down" } });
    const res = await sweep();
    expect(res.status).toBe(500);
  });
});
