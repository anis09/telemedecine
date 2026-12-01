import StockItem from "../../models/StockItem";
import StockMovement from "../../models/StockMovement";

const stockIndexesMigration = {
  id: "20261201180000-stock-indexes",
  describe: "ensure stock item and movement indexes explicitly",
  async up() {
    await StockItem.createIndexes();
    await StockMovement.createIndexes();
  },
  async down() {
    throw new Error(
      "Rollback is not automatic: index rollback could reject existing writes or remove performance safeguards. Restore only from a reviewed DB plan."
    );
  },
};

export default stockIndexesMigration;
