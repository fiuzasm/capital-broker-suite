type Intent = { id: string; fingerprint: string };

export async function contactIntent(key: string, values: object, previous: Intent | null) {
  let stored = previous;
  try {
    const sessionValue = sessionStorage.getItem(key);
    if (sessionValue) stored = JSON.parse(sessionValue) as Intent;
  } catch {
    // The in-memory intention still covers retries while the form is mounted.
  }
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(values)),
  );
  const fingerprint = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const intent =
    stored?.fingerprint === fingerprint ? stored : { id: crypto.randomUUID(), fingerprint };
  try {
    // Keep the intention across a reload without persisting the contact details.
    sessionStorage.setItem(key, JSON.stringify(intent));
  } catch {
    // Storage can be disabled independently of the form.
  }
  return intent;
}

export function clearContactIntent(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // There is no persisted intention to remove in this browser.
  }
}
