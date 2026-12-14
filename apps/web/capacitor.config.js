const serverUrl = process.env.CAPACITOR_SERVER_URL;

if (serverUrl) {
  const parsedServerUrl = new URL(serverUrl);
  if (parsedServerUrl.protocol !== "https:" && parsedServerUrl.hostname !== "localhost") {
    throw new Error("CAPACITOR_SERVER_URL must use HTTPS outside localhost.");
  }
}

const config = {
  appId: "vn.giaphadongho.app",
  appName: "Gia phả dòng họ",
  webDir: "dist",
  ...(serverUrl ? { server: { url: serverUrl, cleartext: serverUrl.startsWith("http://") } } : {})
};

export default config;
