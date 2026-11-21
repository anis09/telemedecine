import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import DoctorProfile from "@/models/DoctorProfile";
import Appointment from "@/models/Appointment";
import { connectDB } from "@/lib/mongodb";
import { getCurrentUser } from "@/lib/auth";
import { ACTIVE_CODES } from "@/lib/appointments";
import { getScheduleOf, slotsForDate } from "@/lib/schedule";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  try {
    const { id } = await params;
    if (!Types.ObjectId.isValid(id))
      return NextResponse.json({ error: "Médecin invalide" }, { status: 400 });

    const date = new URL(request.url).searchParams.get("date");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date))
      return NextResponse.json({ error: "Date invalide" }, { status: 400 });

    await connectDB();
    const profile = await DoctorProfile.findOne({
      userId: id,
      verificationStatus: "APPROVED",
      verified: true,
    }).lean();
    if (!profile) return NextResponse.json({ error: "Médecin introuvable" }, { status: 404 });

    const schedule = getScheduleOf(profile);
    const slots = slotsForDate(schedule, date);
    const occupied = await Appointment.find({
      doctorId: id,
      date,
      status: { $in: ACTIVE_CODES },
    }).select("time status").lean();
    const occupiedTimes = new Set(occupied.map((appointment) => appointment.time));

    return NextResponse.json({
      date,
      slotMinutes: schedule.slotMinutes,
      slots: slots.map((time) => ({
        time,
        state: occupiedTimes.has(time) ? "BOOKED" : "AVAILABLE",
        disabled: occupiedTimes.has(time),
      })),
    });
  } catch (error) {
    console.error("GET doctor availability error:", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
