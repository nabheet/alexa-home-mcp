import type { AlexaRemoteOptions } from "alexa-remote2";
import AlexaRemote from "alexa-remote2";
import { loadSession, saveSession } from "./session.ts";
import type { Settings } from "./settings.ts";

interface AuthIo {
  out: (line: string) => void;
}

const defaultIo: AuthIo = {
  out: (line) => process.stdout.write(`${line}\n`),
};

function proxyUrlFromMessage(message: string): string | null {
  const match = /https?:\/\/[^\s]+/.exec(message);
  return match ? match[0] : null;
}

export async function runAuth(settings: Settings, io: AuthIo = defaultIo): Promise<void> {
  const remote = new AlexaRemote();
  const options: AlexaRemoteOptions = {
    proxyOnly: true,
    proxyOwnIp: "127.0.0.1",
    proxyPort: settings.loginPort,
    proxyListenBind: "127.0.0.1",
    amazonPage: settings.storefront,
    acceptLanguage: settings.locale,
    amazonPageProxyLanguage: settings.locale.replace("-", "_"),
    cookieRefreshInterval: 0,
    usePushConnection: false,
    bluetooth: false,
    notifications: false,
  };

  let printedUrl = false;
  let savePromise: Promise<void> = Promise.resolve();
  let saveError: unknown = null;
  let savedThisRun = false;
  remote.on("cookie", () => {
    const registration: unknown = remote.cookieData;
    savePromise = savePromise
      .then(() => saveSession(settings.dataDir, registration))
      .then(
        () => {
          saveError = null;
          savedThisRun = true;
        },
        (error: unknown) => {
          saveError = error;
        },
      );
  });

  try {
    await new Promise<void>((resolve, reject) => {
      remote.init(options, (error) => {
        if (error) {
          const message = error.message ?? "";
          const url = proxyUrlFromMessage(message);
          if (url && !printedUrl && /Please open/i.test(message)) {
            printedUrl = true;
            io.out(
              `Open this URL in your browser to sign in to Amazon:\n${url}\nWaiting for sign-in...`,
            );
            return;
          }
          if (printedUrl && /Please open/i.test(message)) {
            return;
          }
          reject(new Error(`Sign-in failed: ${message}`));
          return;
        }
        void savePromise.then(async () => {
          try {
            if (saveError) {
              throw saveError instanceof Error
                ? saveError
                : new Error("Could not save the session.");
            }
            if (!savedThisRun) {
              throw new Error("Session was not saved.");
            }
            const session = await loadSession(settings.dataDir);
            if (!session) {
              throw new Error("Session was not saved.");
            }
            resolve();
          } catch (saveFailure) {
            reject(saveFailure);
          }
        });
      });
    });
    io.out("Signed in. Session saved.");
  } finally {
    remote.stop();
  }
}
