export function razorpayKeyModeAllowed(keyId: string, liveEnabled: boolean) {
  return keyId.startsWith('rzp_test_') || (keyId.startsWith('rzp_live_') && liveEnabled);
}
