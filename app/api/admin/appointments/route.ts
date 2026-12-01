import { NextRequest } from "next/server";
import Appointment from "@/models/Appointment";
import { connectDB } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/doctor-auth";
import { json, serverError } from "@/lib/http";
import { toAppointmentDTO } from "@/lib/dto";
import type { AppointmentDoc } from "@/models/Appointment";

type WithId<T> = T & { _id: unknown; createdAt?: Date; updatedAt?: Date };

/**
 * GET /api/admin/appointments
 * Liste tous les rendez-vous avec filtres (admin uniquement).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const doctorId = searchParams.get("doctorId");
  const patientId = searchParams.get("patientId");
  const specialty = searchParams.get("specialty");
  const dateFrom = searchParams.get("dateFrom");
  const dateTo = searchParams.get("dateTo");
  const q = searchParams.get("q")?.trim();
  const page = Math.max(parseInt(searchParams.get("page") ?? "1", 10), 1);
  const limit = Math.min(Math.max(parseInt(searchParams.get("limit") ?? "20", 10), 1), 100);

  try {
    await connectDB();

    const filter: Record<string, unknown> = {};
    if (status && ["PENDING", "ACCEPTED", "REFUSED", "CANCELLED", "DONE"].includes(status)) {
      filter.status = status;
    }
    if (doctorId) filter.doctorId = doctorId;
    if (patientId) filter.patientId = patientId;
    if (specialty) filter.specialty = { $regex: specialty, $options: "i" };
    if (dateFrom || dateTo) {
      const dateFilter: Record<string, unknown> = {};
      if (dateFrom) dateFilter.$gte = dateFrom;
      if (dateTo) dateFilter.$lte = dateTo;
      filter.date = dateFilter;
    }
    if (q) {
      filter.$or = [
        { patientName: { $regex: q, $options: "i" } },
        { doctorName: { $regex: q, $options: "i" } },
        { specialty: { $regex: q, $options: "i" } },
      ];
    }

    const [appointments, total] = await Promise.all([
      Appointment.find(filter)
        .sort({ date: -1, time: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Appointment.countDocuments(filter),
    ]);

    return json({
      items: (appointments as unknown as WithId<AppointmentDoc>[]).map(toAppointmentDTO),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (e) {
    return serverError(e);
  }
}
