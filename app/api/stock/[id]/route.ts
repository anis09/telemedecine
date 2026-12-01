import { Types } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { requireApprovedDoctor } from "@/lib/doctor-auth";
import { fail, json, serverError } from "@/lib/http";
import StockItem from "@/models/StockItem";
import StockMovement from "@/models/StockMovement";
import { toStockItemDTO } from "@/lib/dto";
import { csrfProtection, getCsrfTokenFromCookie } from "@/lib/csrf";
import {
  runMongoTransaction,
  TransactionNotSupportedError,
} from "@/lib/mongo-transactions";

/** GET /api/stock/[id] */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApprovedDoctor(req);
  if (auth.error) return auth.error;
  const { user } = auth;
  const { id } = await params;

  if (!Types.ObjectId.isValid(id)) return fail(400, "Identifiant invalide.");

  try {
    await connectDB();
    const item = await StockItem.findOne({ _id: id, doctorId: user.id })
      .populate("medicationId")
      .lean();

    if (!item) return fail(404, "Article de stock introuvable.");

    return json(toStockItemDTO(item));
  } catch (e) {
    return serverError(e);
  }
}

/**
 * PATCH /api/stock/[id]
 * Modifie la quantité, le seuil d'alerte, l'emplacement, les lots, ou applique un mouvement.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireApprovedDoctor(req);
  if (auth.error) return auth.error;
  const { user } = auth;
  const { id } = await params;

  if (!Types.ObjectId.isValid(id)) return fail(400, "Identifiant invalide.");

  try {
    const body = await req.json();
    await connectDB();
    return await runMongoTransaction(async (session) => {
      const stockItem = await StockItem.findOne({ _id: id, doctorId: user.id }).session(session);
      if (!stockItem) return fail(404, "Article de stock introuvable.");
      if (stockItem.isActive === false) return fail(409, "Cet article de stock est archivé.");

    if (body.action) {
      const action = body.action as "IN" | "OUT" | "ADJUSTMENT" | "EXPIRED";
      const movementQty = Math.max(0, Number(body.movementQuantity) || 0);
      const reason = body.reason?.trim() || "";
      const batchNum = body.batchNumber?.trim();

      if (action === "IN") {
        if (movementQty <= 0) return fail(400, "La quantité ajoutée doit être supérieure à 0.");
        stockItem.quantity += movementQty;
        if (batchNum) {
          const batch = stockItem.batches.find(
            (b) => b.batchNumber.toLowerCase() === batchNum.toLowerCase()
          );
          if (batch) batch.quantity += movementQty;
          else stockItem.batches.push({ batchNumber: batchNum, quantity: movementQty });
        }
      } else if (action === "OUT" || action === "EXPIRED") {
        if (movementQty <= 0) return fail(400, "La quantité retirée doit être supérieure à 0.");
        if (movementQty > stockItem.quantity) {
          return fail(400, `Quantité insuffisante en stock (${stockItem.quantity} disponibles).`);
        }
        stockItem.quantity -= movementQty;
        if (batchNum) {
          const batch = stockItem.batches.find(
            (b) => b.batchNumber.toLowerCase() === batchNum.toLowerCase()
          );
          if (batch) {
            batch.quantity = Math.max(0, batch.quantity - movementQty);
          }
        }
      } else if (action === "ADJUSTMENT") {
        const newQty = Math.max(0, Number(body.movementQuantity) || 0);
        stockItem.quantity = newQty;
      }

      await StockMovement.create([{
        stockItemId: stockItem._id,
        doctorId: user.id,
        type: action,
        quantity: movementQty,
        batchNumber: batchNum || undefined,
        reason: reason || (action === "IN" ? "Réapprovisionnement" : action === "OUT" ? "Utilisation" : action === "EXPIRED" ? "Produit périmé" : "Inventaire"),
        createdBy: user.id,
      }], { session });
    }

    if (body.lowStockThreshold !== undefined) {
      stockItem.lowStockThreshold = Math.max(0, Number(body.lowStockThreshold));
    }

    if (body.location !== undefined) {
      stockItem.location = String(body.location).trim();
    }

    if (body.unit !== undefined) {
      stockItem.unit = String(body.unit).trim();
    }

    if (body.quantity !== undefined && !body.action) {
      const newQty = Math.max(0, Number(body.quantity));
      const delta = newQty - stockItem.quantity;
      if (delta !== 0) {
        await StockMovement.create([{
          stockItemId: stockItem._id,
          doctorId: user.id,
          type: "ADJUSTMENT",
          quantity: Math.abs(delta),
          reason: body.reason?.trim() || "Ajustement d'inventaire",
          createdBy: user.id,
        }], { session });
      }
      stockItem.quantity = newQty;
    }

    if (Array.isArray(body.batches)) {
      stockItem.batches = body.batches.map((b: {
        batchNumber?: unknown;
        quantity?: unknown;
        expiresAt?: unknown;
      }) => ({
        batchNumber: String(b.batchNumber || "Lot").trim(),
        quantity: Math.max(0, Number(b.quantity) || 0),
        expiresAt:
          typeof b.expiresAt === "string" ||
          typeof b.expiresAt === "number" ||
          b.expiresAt instanceof Date
            ? new Date(b.expiresAt)
            : undefined,
      }));
    }

      await stockItem.save({ session });
      await stockItem.populate("medicationId");

      return json(toStockItemDTO(stockItem.toObject()));
    });
  } catch (e) {
    if (e instanceof TransactionNotSupportedError) {
      return fail(503, e.message);
    }
    return serverError(e);
  }
}

/** DELETE /api/stock/[id] */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  // CSRF protection pour opération authentifiée et mutante
  const sessionToken = getCsrfTokenFromCookie(req);
  const csrf = csrfProtection(req, sessionToken);
  if (!csrf.valid) return csrf.response!;

  const auth = await requireApprovedDoctor(req);
  if (auth.error) return auth.error;
  const { user } = auth;
  const { id } = await params;

  if (!Types.ObjectId.isValid(id)) return fail(400, "Identifiant invalide.");

  try {
    await connectDB();
    const item = await StockItem.findOne({ _id: id, doctorId: user.id });
    if (!item) return fail(404, "Article introuvable.");
    if (item.isActive !== false) {
      item.isActive = false;
      await item.save();
    }

    return json({ success: true, message: "Article archivé; son historique est conservé." });
  } catch (e) {
    return serverError(e);
  }
}
