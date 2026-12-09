export const pickupId = "019b0000-0000-7000-8000-000000000002";
export function tariffFixture(revision=1, feeMinor=1500) {
  return {revision,thresholdMinor:30000,feeMinor,pickupPoints:[{
    id:pickupId,name:"სატესტო საწყობი",address:"სატესტო მისამართი",hours:"10–18"
  }]};
}
