export function waitForConnectionClose(
  subscribe: (listener: (connection: string | undefined) => void) => void,
): Promise<void> {
  return new Promise((resolve) => {
    subscribe((connection) => {
      if (connection === "close") resolve();
    });
  });
}
