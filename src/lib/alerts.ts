/** The device's own notifications, for when another tab or app is in front. They need the app to still be open. */
export type AlertState = "unsupported" | "default" | "granted" | "denied";
export const alertState = (): AlertState => (typeof window === "undefined" || !("Notification" in window) ? "unsupported" : Notification.permission);

export async function alertDevice(title: string, body: string) {
  if (alertState() !== "granted" || document.visibilityState === "visible") return;
  const options = { body, icon: "/icon-owld-round-192.png", tag: title };
  try {
    // Phones only allow these through the offline worker.
    const worker = await navigator.serviceWorker?.getRegistration();
    if (worker) await worker.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // The bell still has it.
  }
}
