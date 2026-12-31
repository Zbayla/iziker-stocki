# How the numbers work

- **Stock** is the sum of all movements. Movements are never edited. Undo adds the opposite movement.
- **Average cost** is weighted by quantity and changes when stock comes in at a different price.
  A delivery that was undone has no effect on it. An empty price means unknown, not free.
- **Batches** with a use-by date leave in date order, earliest first.
- **Daily use** comes from the last 56 days. Today, waste and undone movements are left out.
- **Reserve** = service level factor × variation in daily use × square root of the delivery time.
- **Order at** = daily use during the delivery time + reserve, unless the item has its own minimum.
- **Suggested order** fills up to the target, minus what is already on its way, rounded up to whole packs.
- **Counts** compare with the stock at the moment each item was counted, so sales during a count do no harm.
- **What matters:** A items hold most of the value used, C items the least. X is steady use, Z is irregular.
