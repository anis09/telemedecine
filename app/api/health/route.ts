import mongoose from "mongoose";
import { NextResponse } from "next/server";

export async function GET() {
  const dbReady = mongoose.connection.readyState === 1;
  return NextResponse.json(
    {
      status: dbReady ? "ready" : "degraded",
      service: "rdv-sante",
      database: dbReady ? "connected" : "disconnected",
      timestamp: new Date().toISOString(),
    },
    { status: dbReady ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
